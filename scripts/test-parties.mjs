// Unit checks for block parties (lib/parties.js): when a
// street fills with real residents, it throws a party for a
// week. The founding cast never fills a block. The portrait
// is the prize: free, never awaiting a payment, made once
// from whoever is in after the opt out window. The wall
// takes notes during the week and only reads after it. The
// announcement letter goes once per resident per party.
//
// The sweep is walked whole against an in-memory register in
// the stubbed style of test-crew and test-mail: the outbox
// and the portrait maker are injected, so the full path
// (schedule, invite, announce, opt out, portray, approve)
// runs here with no network and no database. What only
// production can prove is the live compose and the real
// letter delivery, and the suite says so by construction:
// both are stubs here.
//
// Run with: node scripts/test-parties.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

import { BLOCKS, RESIDENT_BY_PLOT, blockCounts } from "../lib/village.js";
import { rateGuardCheck } from "../lib/guestbook.js";

// lib/parties.js imports its neighbors the Next way, without
// extensions, so it loads through the test loader.
const {
  PARTY_LENGTH_MS,
  PARTY_PORTRAIT_DELAY_MS,
  PARTY_GUARD_MS,
  partyWindow,
  partyPhaseAt,
  partyWallOpenAt,
  partyScheduleDecision,
  partyPortraitMembers,
  publicParty,
  digestPartyLines,
  partyWallUrl,
  partyOptOutUrl,
  runPartySweep,
  recordPartyOptOut,
  insertWallNote,
  listWallNotes,
  countWallNotesOnPartySince,
  countWallNotesSince,
} = await import("../lib/parties.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}
function eq(name, a, b) {
  check(`${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, a === b);
}
function includes(name, text, part) {
  check(`${name} (missing ${JSON.stringify(part)})`, String(text || "").includes(part));
}
function excludes(name, text, part) {
  check(`${name} (should not contain ${JSON.stringify(part)})`, !String(text || "").includes(part));
}

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 7, 15, 0, 0); // Dec 7 2026, the giveaway morning.

// A block no cast resident lives on, so fixture claims alone
// can fill it; and the block sizes the walk needs.
const emptyBlock = BLOCKS.find((b) => b.plotIds.every((id) => !RESIDENT_BY_PLOT[id]));
check("a cast free block exists for the walk", Boolean(emptyBlock));

// ---- The window: a week long, the portrait three days in.
{
  const w = partyWindow(T0);
  eq("the party starts at the fill moment", w.startsAtMs, T0);
  eq("the party runs a week", w.endsAtMs - w.startsAtMs, 7 * DAY);
  eq("the week is the named constant", PARTY_LENGTH_MS, 7 * DAY);
  eq("the portrait is made three days in", w.portraitAtMs - w.startsAtMs, 3 * DAY);
  eq("the portrait delay is the named constant", PARTY_PORTRAIT_DELAY_MS, 3 * DAY);
  eq("the season guard is ninety days", PARTY_GUARD_MS, 90 * DAY);
}

// ---- The phase and the wall: open during, closed after.
{
  const party = { starts_at: new Date(T0), ends_at: new Date(T0 + 7 * DAY) };
  eq("the party is live at its start", partyPhaseAt(party, T0), "live");
  eq("the party is live a breath before its end", partyPhaseAt(party, T0 + 7 * DAY - 1), "live");
  eq("the party has ended at its end", partyPhaseAt(party, T0 + 7 * DAY), "ended");
  eq("a garbled party has no phase", partyPhaseAt({ ends_at: "soup" }, T0), null);
  eq("no party has no phase", partyPhaseAt(null, T0), null);
  check("the wall takes notes during the week", partyWallOpenAt(party, T0 + DAY));
  check("the wall stops taking notes after the week", !partyWallOpenAt(party, T0 + 7 * DAY));
}

// ---- The trigger: cast never fills a block, real claims do.
{
  const byPlotFor = (block, shape) =>
    Object.fromEntries(block.plotIds.map((id) => [id, shape]));
  const castOnly = blockCounts(byPlotFor(emptyBlock, { seed: true, dbClaim: false }));
  const castCount = castOnly.find((c) => c.block.id === emptyBlock.id);
  eq("a block full of cast claims nobody", castCount.realClaimed, 0);
  check("a block full of cast is lived on", castCount.livedOn === emptyBlock.plotIds.length);
  check("a block full of cast never fills", !castCount.fullyClaimed);

  const realOnly = blockCounts(byPlotFor(emptyBlock, { seed: false, dbClaim: true }));
  const realCount = realOnly.find((c) => c.block.id === emptyBlock.id);
  check("a block full of real claims fills", realCount.fullyClaimed);

  check("an unfilled block schedules nothing", !partyScheduleDecision({ fullyClaimed: false, nowMs: T0 }).ok);
  eq("an unfilled block says why", partyScheduleDecision({ fullyClaimed: false, nowMs: T0 }).reason, "not-full");
  check("a first fill schedules", partyScheduleDecision({ fullyClaimed: true, lastPartyStartMs: null, nowMs: T0 }).ok);
  check(
    "a fill thirty days after the last party is inside the guard",
    !partyScheduleDecision({ fullyClaimed: true, lastPartyStartMs: T0, nowMs: T0 + 30 * DAY }).ok
  );
  eq(
    "the guard names itself",
    partyScheduleDecision({ fullyClaimed: true, lastPartyStartMs: T0, nowMs: T0 + 30 * DAY }).reason,
    "in-season-guard"
  );
  check(
    "a fill ninety one days after the last party schedules again",
    partyScheduleDecision({ fullyClaimed: true, lastPartyStartMs: T0, nowMs: T0 + 91 * DAY }).ok
  );
}

// ---- The portrait list: finished puppets in, opt outs and
// unfinished puppets out, and no picker size bounds.
{
  const plots = emptyBlock.plotIds;
  const claimsOnBlock = plots.map((plot_id, i) => ({ plot_id, email: `res${i}@example.com` }));
  const byPlot = {};
  plots.forEach((id, i) => {
    byPlot[id] = {
      plotId: id,
      name: `Resident ${i}`,
      address: `${i + 1} ${emptyBlock.name}`,
      seed: false,
      dbClaim: true,
      puppetImageUrl: "data:image/png;base64,AAAA",
    };
  });
  const all = partyPortraitMembers({ claimsOnBlock, byPlot, optedOutEmails: [] });
  eq("every finished resident is in", all.memberPlotIds.length, plots.length);
  check("the whole block beats the paid picker's cap", all.memberPlotIds.length > 8 || plots.length <= 8);
  eq("the snapshot names the plot", all.members[0].plotId, plots[0]);
  check("the snapshot carries no email", !("email" in all.members[0]));

  const opted = partyPortraitMembers({ claimsOnBlock, byPlot, optedOutEmails: ["RES0@example.com"] });
  eq("an opt out leaves exactly one out", opted.memberPlotIds.length, plots.length - 1);
  check("the opted out plot is the one missing", !opted.memberPlotIds.includes(plots[0]));

  const unfinished = { ...byPlot, [plots[1]]: { ...byPlot[plots[1]], puppetImageUrl: "" } };
  const some = partyPortraitMembers({ claimsOnBlock, byPlot: unfinished, optedOutEmails: [] });
  check("an unfinished puppet is left out", !some.memberPlotIds.includes(plots[1]));
  eq("the rest are still in", some.memberPlotIds.length, plots.length - 1);

  const castPlot = { ...byPlot, [plots[2]]: { ...byPlot[plots[2]], seed: true, dbClaim: false } };
  const noCast = partyPortraitMembers({ claimsOnBlock, byPlot: castPlot, optedOutEmails: [] });
  check("a cast face is never in a portrait", !noCast.memberPlotIds.includes(plots[2]));
}

// ---- The public shape: the street and the week, never an
// email or a token.
{
  const row = {
    id: 7,
    block_id: emptyBlock.id,
    block_name: emptyBlock.name,
    zone_id: emptyBlock.zoneId,
    starts_at: new Date(T0),
    ends_at: new Date(T0 + 7 * DAY),
    portrait_at: new Date(T0 + 3 * DAY),
    portrait_order_id: null,
  };
  const shape = publicParty(row, T0 + DAY);
  eq("the public party names its street", shape.street, emptyBlock.name);
  eq("the public party is live in its week", shape.phase, "live");
  eq("the public party has ended after it", publicParty(row, T0 + 8 * DAY).phase, "ended");
  const flat = JSON.stringify(shape);
  excludes("the public party carries no email mark", flat, "@");
  excludes("the public party carries no token word", flat, "token");
  eq("no party shapes to nothing", publicParty(null), null);
}

// ---- The roundup lines: the first party is named the first.
{
  const rows = [
    { id: 1, block_name: "Maple Loop", starts_at: new Date(T0) },
    { id: 2, block_name: "Clover Court", starts_at: new Date(T0 + 20 * DAY) },
  ];
  eq(
    "the first party in its window reads as the first",
    digestPartyLines(rows, { sinceMs: T0 - HOUR, untilMs: T0 + HOUR })[0],
    "Maple Loop held the first block party in Feltville."
  );
  eq(
    "a later party in its window reads plainly",
    digestPartyLines(rows, { sinceMs: T0 + 19 * DAY, untilMs: T0 + 21 * DAY })[0],
    "Clover Court held a block party."
  );
  eq(
    "a party outside the window earns no line",
    digestPartyLines(rows, { sinceMs: T0 + 2 * DAY, untilMs: T0 + 3 * DAY }).length,
    0
  );
  eq("no parties, no lines", digestPartyLines([], { sinceMs: 0, untilMs: T0 }).length, 0);
}

// ---- The links the letter and the map carry.
{
  includes("the wall link names the party page", partyWallUrl(emptyBlock.id), `/party?block=${encodeURIComponent(emptyBlock.id)}`);
  includes("the opt out link names its route", partyOptOutUrl("tok123"), "/api/parties/opt-out?t=tok123");
}

// ---- The in-memory register: the sweep's whole walk.
//
// Dispatches on the query markers lib/parties.js writes, and
// answers the crew resolver's per plot claims read and the
// compose's order updates the way test-crew's stub does.
function makeRegister({ claims, noPuppetPlots = new Set() }) {
  const store = { parties: [], invites: [], orders: [], notes: [] };
  let nextParty = 1;
  let nextInvite = 1;
  let nextOrder = 1;
  let nextNote = 1;
  const sql = async (strings, ...values) => {
    const text = strings.join(" ");
    if (text.includes("parties:sweep-claims")) return claims;
    if (text.includes("parties:latest-for-block")) {
      const rows = store.parties
        .filter((p) => p.block_id === values[0])
        .sort((a, b) => b.starts_at - a.starts_at || b.id - a.id);
      return rows.slice(0, 1);
    }
    if (text.includes("parties:insert")) {
      const [blockId, blockName, zoneId, startsIso, endsIso, portraitIso, , cutoffIso] = values;
      const blocked = store.parties.some(
        (p) => p.block_id === blockId && p.starts_at > new Date(cutoffIso)
      );
      if (blocked) return [];
      const row = {
        id: nextParty++,
        block_id: blockId,
        block_name: blockName,
        zone_id: zoneId,
        starts_at: new Date(startsIso),
        ends_at: new Date(endsIso),
        portrait_at: new Date(portraitIso),
        portrait_order_id: null,
        created_at: new Date(startsIso),
      };
      store.parties.push(row);
      return [row];
    }
    if (text.includes("invites:insert")) {
      const [partyId, email, token] = values;
      if (store.invites.some((i) => i.party_id === partyId && i.email === email)) return [];
      const row = {
        id: nextInvite++,
        party_id: partyId,
        email,
        token,
        announced_at: null,
        opted_out_at: null,
        created_at: new Date(),
      };
      store.invites.push(row);
      return [row];
    }
    if (text.includes("invites:unannounced")) {
      return store.invites
        .filter((i) => !i.announced_at)
        .map((i) => {
          const p = store.parties.find((x) => x.id === i.party_id);
          return { ...i, block_id: p.block_id, block_name: p.block_name, starts_at: p.starts_at, ends_at: p.ends_at, portrait_at: p.portrait_at };
        });
    }
    if (text.includes("invites:mark-announced")) {
      const inv = store.invites.find((i) => i.id === values[0]);
      if (!inv || inv.announced_at) return [];
      inv.announced_at = new Date();
      return [{ id: inv.id }];
    }
    if (text.includes("invites:by-token")) {
      const inv = store.invites.find((i) => i.token === values[0]);
      if (!inv) return [];
      const p = store.parties.find((x) => x.id === inv.party_id);
      return [{ ...inv, block_id: p.block_id, block_name: p.block_name }];
    }
    if (text.includes("invites:record-opt-out")) {
      const inv = store.invites.find((i) => i.id === values[0]);
      if (!inv || inv.opted_out_at) return [];
      inv.opted_out_at = new Date();
      return [{ id: inv.id, party_id: inv.party_id, email: inv.email, opted_out_at: inv.opted_out_at }];
    }
    if (text.includes("invites:opted-out-emails")) {
      return store.invites
        .filter((i) => i.party_id === values[0] && i.opted_out_at)
        .map((i) => ({ email: i.email }));
    }
    if (text.includes("parties:list")) {
      return store.parties.slice().sort((a, b) => a.starts_at - b.starts_at || a.id - b.id);
    }
    if (text.includes("parties:set-portrait")) {
      const [orderId, partyId] = values;
      const p = store.parties.find((x) => x.id === partyId);
      if (!p || p.portrait_order_id) return [];
      p.portrait_order_id = orderId;
      return [{ id: p.id }];
    }
    if (text.includes("parties:portrait-order")) {
      const [ordererEmail, ordererPlotId, memberJson, membersJson] = values;
      const row = {
        id: nextOrder++,
        orderer_email: ordererEmail,
        orderer_plot_id: ordererPlotId,
        member_plot_ids: JSON.parse(memberJson),
        members: JSON.parse(membersJson),
        status: "queued",
        rerolls: 0,
        price: 0,
        payment_status: "not_required",
        result_data: null,
        result_url: null,
        provider_error: null,
        gen_step: null,
        created_at: new Date(),
        updated_at: new Date(),
      };
      store.orders.push(row);
      return [row];
    }
    if (text.includes("FROM claims c")) {
      const plotId = values[0];
      return [
        {
          resident_name: `Resident of ${plotId}`,
          payment_status: "paid",
          created_at: new Date(T0),
          puppet_image: noPuppetPlots.has(plotId) ? null : "data:image/png;base64,AAAA",
        },
      ];
    }
    if (text.includes("UPDATE crew_orders")) {
      const order = store.orders.find((o) => o.id === values[values.length - 1]);
      if (order) {
        if (text.includes("gen_step = 'started'")) order.gen_step = "started";
        if (text.includes("gen_step = 'gathered'")) order.gen_step = "gathered";
        if (text.includes("status = 'proof_ready'")) {
          order.status = "proof_ready";
          order.result_data = values[0];
          order.gen_step = "done";
        }
        if (text.includes("status = 'approved'")) order.status = "approved";
        if (text.includes("provider_error")) order.provider_error = values[0];
      }
      return [];
    }
    if (text.includes("wall:insert")) {
      const [partyId, blockId, authorName, authorEmail, authorPlotId, authorHometown, body] = values;
      const row = {
        id: nextNote++,
        party_id: partyId,
        block_id: blockId,
        author_name: authorName,
        author_email: authorEmail,
        author_plot_id: authorPlotId,
        author_hometown: authorHometown,
        body,
        created_at: new Date(),
        hidden: false,
        pinned: false,
      };
      store.notes.push(row);
      return [row];
    }
    if (text.includes("wall:list")) {
      return store.notes
        .filter((n) => n.party_id === values[0])
        .sort((a, b) => b.created_at - a.created_at || b.id - a.id);
    }
    if (text.includes("wall:count-party")) {
      const [email, partyId, sinceIso] = values;
      return [{ n: store.notes.filter((n) => n.author_email === email && n.party_id === partyId && n.created_at > new Date(sinceIso)).length }];
    }
    if (text.includes("wall:count-all")) {
      const [email, sinceIso] = values;
      return [{ n: store.notes.filter((n) => n.author_email === email && n.created_at > new Date(sinceIso)).length }];
    }
    return [];
  };
  return { sql, store };
}

// ---- The walk: fill, party, letters once, opt out, portrait.
{
  const claims = emptyBlock.plotIds.map((plot_id, i) => ({
    id: i + 1,
    plot_id,
    email: `res${i}@example.com`,
    resident_name: `Resident ${i}`,
    payment_status: "paid",
    created_at: new Date(T0 + i * 1000),
  }));
  const { sql, store } = makeRegister({ claims });
  const sent = [];
  const alerts = [];
  const deps = {
    send: async (mail) => {
      sent.push(mail);
      return { status: "sent" };
    },
    generate: async () => ({ ok: true, resultData: "data:image/png;base64,BBBB" }),
    alert: async (info) => {
      alerts.push(info);
    },
  };

  // The fill moment: one party, one invite and one letter
  // per resident, and the letter is the announcement.
  const first = await runPartySweep(sql, { ...deps, nowMs: T0 });
  eq("the fill schedules the block's party", JSON.stringify(first.scheduled), JSON.stringify([emptyBlock.id]));
  eq("one party stands in the register", store.parties.length, 1);
  const party = store.parties[0];
  eq("the party runs a week from the fill", party.ends_at - party.starts_at, 7 * DAY);
  eq("the portrait is set three days in", party.portrait_at - party.starts_at, 3 * DAY);
  eq("one invite per resident", store.invites.length, emptyBlock.plotIds.length);
  eq("one letter per resident", first.announced, emptyBlock.plotIds.length);
  eq("the letters sent match the invites", sent.length, emptyBlock.plotIds.length);
  eq("the letter kind is the party announcement", sent[0].kind, "party_announce");
  eq("the letter subject is the plain one", sent[0].subject, "Your street is having a block party");
  includes("the letter carries its opt out link", sent[0].text, "/api/parties/opt-out?t=");
  check("every invite is stamped mailed", store.invites.every((i) => i.announced_at));

  // A second sweep over the same fill: nothing twice. Not
  // the party, not a letter.
  const second = await runPartySweep(sql, { ...deps, nowMs: T0 + HOUR });
  eq("a second sweep schedules nothing", second.scheduled.length, 0);
  eq("a second sweep mails nothing", second.announced, 0);
  eq("the register still holds one party", store.parties.length, 1);
  eq("no letter went twice", sent.length, emptyBlock.plotIds.length);

  // The opt out: recorded against the invite, idempotent,
  // and an unknown token changes nothing.
  const invite0 = store.invites.find((i) => i.email === "res0@example.com");
  const out = await recordPartyOptOut(sql, invite0.token);
  check("the opt out lands on the invite", Boolean(out && out.opted_out_at));
  const outAgain = await recordPartyOptOut(sql, invite0.token);
  check("a second tap reads the same standing", Boolean(outAgain && outAgain.opted_out_at));
  eq("an unknown token opts nobody out", await recordPartyOptOut(sql, "not-a-token"), null);

  // Before the portrait day: no order yet.
  const early = await runPartySweep(sql, { ...deps, nowMs: T0 + 2 * DAY });
  eq("no portrait before its day", early.portraitsMade, 0);
  eq("no order stands before its day", store.orders.length, 0);

  // On the portrait day: one free order, the opted out
  // resident left out, approved as it lands.
  const made = await runPartySweep(sql, { ...deps, nowMs: T0 + 3 * DAY });
  eq("the portrait is made on its day", made.portraitsMade, 1);
  eq("one portrait order stands", store.orders.length, 1);
  const order = store.orders[0];
  eq("the portrait costs nothing", order.price, 0);
  eq("the portrait never awaits a payment", order.payment_status, "not_required");
  eq("the party points at its portrait", party.portrait_order_id, order.id);
  check("the opted out resident is out of the picture", !order.member_plot_ids.includes(emptyBlock.plotIds[0]));
  eq("everyone else is in the picture", order.member_plot_ids.length, emptyBlock.plotIds.length - 1);
  eq("the made portrait is approved as the prize", order.status, "approved");
  eq("no failure alert fired", alerts.length, 0);

  // And never twice: a later sweep makes nothing new.
  const later = await runPartySweep(sql, { ...deps, nowMs: T0 + 5 * DAY });
  eq("the portrait is made once", later.portraitsMade, 0);
  eq("still one order", store.orders.length, 1);

  // The season guard at the register: thirty days on, the
  // same full block earns no second party; ninety one days
  // on, it does, and its residents are told again, because
  // it is a new party.
  const inGuard = await runPartySweep(sql, { ...deps, nowMs: T0 + 30 * DAY });
  eq("inside the guard, no second party", inGuard.scheduled.length, 0);
  eq("the register still holds one party at thirty days", store.parties.length, 1);
  const nextSeason = await runPartySweep(sql, { ...deps, nowMs: T0 + 91 * DAY });
  eq("after the guard, a new season parties again", nextSeason.scheduled.length, 1);
  eq("the register holds both parties", store.parties.length, 2);
  eq("the new party's letters went out", nextSeason.announced, emptyBlock.plotIds.length);
}

// ---- The wall register: notes land, list, and count under
// the stitches' rate rules.
{
  const { sql, store } = makeRegister({ claims: [] });
  const note = await insertWallNote(sql, {
    partyId: 3,
    blockId: emptyBlock.id,
    authorName: "Sam",
    authorEmail: "sam@example.com",
    authorPlotId: null,
    authorHometown: "Omaha",
    body: "Happy party week.",
  });
  check("a wall note lands", Boolean(note && note.id));
  const rows = await listWallNotes(sql, 3);
  eq("the wall lists its note", rows.length, 1);
  eq("a wall note is never hidden or pinned", rows[0].hidden === false && rows[0].pinned === false, true);
  const dayAgo = new Date(Date.now() - 24 * HOUR).toISOString();
  const hourAgo = new Date(Date.now() - HOUR).toISOString();
  eq("one note on this wall today", await countWallNotesOnPartySince(sql, "sam@example.com", 3, dayAgo), 1);
  eq("one note on the walls this hour", await countWallNotesSince(sql, "sam@example.com", hourAgo), 1);
  const dayGuard = rateGuardCheck({ notesOnPlotToday: 1, notesInVillageHour: 0 });
  check("a second note today is refused", !dayGuard.ok && dayGuard.reason === "plot-day" && dayGuard.status === 409);
  const hourGuard = rateGuardCheck({ notesOnPlotToday: 0, notesInVillageHour: 1 });
  check("a second note this hour is refused", !hourGuard.ok && hourGuard.status === 429);
  check("store kept the note server side only", store.notes.length === 1);
}

console.log(`test-parties: all ${checks} checks passed`);
