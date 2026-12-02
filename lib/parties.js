// Block parties: when a street fills up, it celebrates.
//
// A block (one street in one zone, the grouping lib/village.js
// already reads) becomes fully claimed when REAL residents hold
// every home on it. The founding cast never counts, the same
// rule the Census takes in blockCounts: a street full of cast
// is lived on, not claimed, and throws no party. When a block
// fills, a party is scheduled for it:
//
// - The party runs a week. The map dresses the street, the
//   party wall opens, the Census names it, and the weekly
//   roundup carries it.
// - Every real resident of the block gets one announcement
//   letter (lib/mailTemplates.js partyAnnouncementMail). The
//   letter states the portrait date up front, and its one tap
//   opt out link leaves that resident out of the portrait
//   only, never out of the party, the wall, or their home.
// - The portrait is the prize: a Crew Shot of the block's
//   puppets, made free by the crew compose machinery three
//   days into the party (so there is time to opt out), from
//   whoever is in at that moment. It is made once.
// - One party per block per season, so it stays an event:
//   the guard below is 90 days from the last party's start
//   on that block.
//
// There is no cron in this app, so the party work is lazy,
// the way holds release and unpaid claims let go: the sweep
// (runPartySweep) runs when the parties list is read, and it
// schedules, announces, and makes portraits as they come
// due. Each step is guarded at the register, so two sweeps
// racing can never schedule twice, mail twice, or make the
// portrait twice.
//
// The pure rules sit at the top and are unit tested by
// scripts/test-parties.mjs. The register queries take the
// Neon sql client from lib/db.js. The sweep's outside
// reaches (the outbox, the crew compose) are deps with lazy
// defaults, the seam lib/crewCompose.js already uses, so
// the tests drive the whole sweep with stubs.

import { BLOCKS, BLOCK_BY_ID, RESIDENT_BY_PLOT, blockCounts } from "./village.js";
import { claimOccupiesHome } from "./claimCaps.js";
import { crewMemberIssue, crewMemberSnapshot, resolveCrewResidents } from "./crew.js";
import { makeConsentToken } from "./consents.js";
import { SITE_URL, partyAnnouncementMail } from "./mailTemplates.js";
import { runCrewGeneration } from "./crewCompose.js";

// ----------------------------------------------------------------
// The constants of the party.

export const PARTY_LENGTH_MS = 7 * 24 * 3600 * 1000;
// The portrait is made three days into the party: the
// announcement lands on day one, and a resident who wants
// out of the picture has real time to tap.
export const PARTY_PORTRAIT_DELAY_MS = 3 * 24 * 3600 * 1000;
// One party per block per season: no new party on a block
// until 90 days after the last one's start.
export const PARTY_GUARD_MS = 90 * 24 * 3600 * 1000;

export const PARTY_WALL_CLOSED_COPY = "The party week is over. The wall stays up to read.";

// ----------------------------------------------------------------
// Time helpers.

function timeMs(value) {
  if (value == null) return NaN;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(t) ? t : NaN;
}

function isoOf(ms) {
  return new Date(ms).toISOString();
}

// ----------------------------------------------------------------
// The pure rules.

// The week one party runs, from the moment its block filled:
// it starts at once, ends seven days later, and its portrait
// is made three days in.
export function partyWindow(startMs) {
  const start = Number.isFinite(startMs) ? startMs : Date.now();
  return {
    startsAtMs: start,
    endsAtMs: start + PARTY_LENGTH_MS,
    portraitAtMs: start + PARTY_PORTRAIT_DELAY_MS,
  };
}

// Where a party stands at a moment: live inside its week,
// ended after it. A party is born the moment its block
// fills, so there is no scheduled-but-not-started state.
export function partyPhaseAt(party, nowMs) {
  if (!party) return null;
  const end = timeMs(party.ends_at ?? party.endsAt);
  if (!Number.isFinite(end)) return null;
  return nowMs < end ? "live" : "ended";
}

// Whether the party wall takes new notes at a moment: while
// the party is live. After the week the wall stays readable
// and stops taking notes.
export function partyWallOpenAt(party, nowMs) {
  return partyPhaseAt(party, nowMs) === "live";
}

// Should this block's fill become a party? The decision is
// the trigger and the season guard, nothing else: the block
// must be fully claimed by real residents (the caller reads
// that from blockCounts, where cast never counts), and no
// party may have started on the block inside the guard.
export function partyScheduleDecision({ fullyClaimed = false, lastPartyStartMs = null, nowMs } = {}) {
  if (!fullyClaimed) return { ok: false, reason: "not-full" };
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (Number.isFinite(lastPartyStartMs) && now - lastPartyStartMs < PARTY_GUARD_MS) {
    return { ok: false, reason: "in-season-guard" };
  }
  return { ok: true, reason: null };
}

// Who is in the portrait, decided at the moment it is made:
// the block's real residents with finished puppets, minus
// anyone who opted out. claimsOnBlock carries each claim's
// plot and email; byPlot is the crew resolver's read of who
// lives where (lib/crew.js resolveCrewResidents), judged by
// the crew member rule itself. The paid picker's 2 to 8 size
// bounds do not apply here: the whole block is the crew, and
// the compose takes the count it is given. Fewer than two
// finished puppets makes no portrait at all, which the
// caller reads off the empty list.
export function partyPortraitMembers({ claimsOnBlock = [], byPlot = {}, optedOutEmails = [] } = {}) {
  const out = new Set(
    (Array.isArray(optedOutEmails) ? optedOutEmails : []).map((e) =>
      String(e || "").trim().toLowerCase()
    )
  );
  const emailByPlot = new Map();
  for (const c of Array.isArray(claimsOnBlock) ? claimsOnBlock : []) {
    if (c && c.plot_id && !emailByPlot.has(c.plot_id)) {
      emailByPlot.set(c.plot_id, String(c.email || "").trim().toLowerCase());
    }
  }
  const memberPlotIds = [];
  const members = [];
  for (const [plotId, resident] of Object.entries(byPlot || {})) {
    if (!emailByPlot.has(plotId)) continue;
    if (out.has(emailByPlot.get(plotId))) continue;
    if (crewMemberIssue(resident) !== null) continue;
    memberPlotIds.push(plotId);
    members.push(crewMemberSnapshot(resident));
  }
  return { memberPlotIds, members };
}

// One party as the world may see it: the street, the week,
// the portrait's order when there is one. Never an email,
// never a token: the residents' addresses stay in the
// invites table, server side, like every email in Feltville.
export function publicParty(row, nowMs = Date.now()) {
  if (!row) return null;
  return {
    id: row.id,
    blockId: row.block_id,
    blockName: row.block_name,
    street: row.block_name,
    zoneId: row.zone_id,
    startsAt: row.starts_at instanceof Date ? row.starts_at.toISOString() : row.starts_at || null,
    endsAt: row.ends_at instanceof Date ? row.ends_at.toISOString() : row.ends_at || null,
    portraitAt: row.portrait_at instanceof Date ? row.portrait_at.toISOString() : row.portrait_at || null,
    portraitOrderId: row.portrait_order_id || null,
    phase: partyPhaseAt(row, nowMs),
  };
}

// The roundup's party lines, computed from the whole party
// register: a party that started inside the digest window
// earns one line, and the first party the village ever held
// is named as the first. The digest route hands these to
// digestMail, which prints them under its street news head.
export function digestPartyLines(parties, { sinceMs, untilMs } = {}) {
  const rows = (Array.isArray(parties) ? parties : [])
    .filter((p) => p && Number.isFinite(timeMs(p.starts_at ?? p.startsAt)))
    .slice()
    .sort((a, b) => timeMs(a.starts_at ?? a.startsAt) - timeMs(b.starts_at ?? b.startsAt));
  if (!rows.length) return [];
  const firstId = rows[0].id;
  const lines = [];
  for (const p of rows) {
    const t = timeMs(p.starts_at ?? p.startsAt);
    if (!(t > sinceMs && t <= untilMs)) continue;
    const street = p.block_name || p.blockName || "One street";
    lines.push(
      p.id === firstId
        ? `${street} held the first block party in Feltville.`
        : `${street} held a block party.`
    );
  }
  return lines;
}

// Where the party wall lives, and where an opt out tap lands.
export function partyWallUrl(blockId) {
  return `${SITE_URL}/party?block=${encodeURIComponent(String(blockId || ""))}`;
}

export function partyOptOutUrl(token) {
  return `${SITE_URL}/api/parties/opt-out?t=${encodeURIComponent(String(token || ""))}`;
}

// ----------------------------------------------------------------
// The register. Each helper takes the sql client, like the
// digest queries in lib/mail.js. Query texts carry a short
// comment marker naming them, the way the test suite's stub
// register tells the queries apart.

// Every live claim, oldest first: the sweep's read of who
// really lives where. Released claims hold nothing and are
// filtered out by the occupancy rule.
export async function listLiveClaimsForParties(sql) {
  const rows = await sql`
    /* parties:sweep-claims */
    SELECT id, plot_id, email, resident_name, payment_status, created_at
    FROM claims
    ORDER BY created_at ASC, id ASC
  `;
  return rows.filter((r) => claimOccupiesHome(r));
}

export async function listParties(sql) {
  return sql`
    /* parties:list */
    SELECT id, block_id, block_name, zone_id, starts_at, ends_at, portrait_at, portrait_order_id, created_at
    FROM parties
    ORDER BY starts_at ASC, id ASC
  `;
}

export async function getLatestPartyForBlock(sql, blockId) {
  const rows = await sql`
    /* parties:latest-for-block */
    SELECT id, block_id, block_name, zone_id, starts_at, ends_at, portrait_at, portrait_order_id, created_at
    FROM parties
    WHERE block_id = ${blockId}
    ORDER BY starts_at DESC, id DESC
    LIMIT 1
  `;
  return rows[0] || null;
}

// The guarded insert: the season guard is rechecked as the
// row is written (no party on this block started after the
// cutoff), so two sweeps racing over the same fill write
// one party between them. Returns the row, or null when the
// guard closed at write time.
export async function insertPartyGuarded(sql, { block, startsAtIso, endsAtIso, portraitAtIso, guardCutoffIso }) {
  const rows = await sql`
    /* parties:insert */
    INSERT INTO parties (block_id, block_name, zone_id, starts_at, ends_at, portrait_at)
    SELECT ${block.id}, ${block.name}, ${block.zoneId}, ${startsAtIso}, ${endsAtIso}, ${portraitAtIso}
    WHERE NOT EXISTS (
      SELECT 1 FROM parties WHERE block_id = ${block.id} AND starts_at > ${guardCutoffIso}
    )
    RETURNING id, block_id, block_name, zone_id, starts_at, ends_at, portrait_at, portrait_order_id, created_at
  `;
  return rows[0] || null;
}

export async function insertPartyInvite(sql, { partyId, email, token }) {
  const rows = await sql`
    /* invites:insert */
    INSERT INTO party_invites (party_id, email, token)
    VALUES (${partyId}, ${email}, ${token})
    ON CONFLICT (party_id, email) DO NOTHING
    RETURNING id, party_id, email, token, announced_at, opted_out_at, created_at
  `;
  return rows[0] || null;
}

// The invites whose letter has not landed yet, with their
// party's facts riding along for the letter itself.
export async function listUnannouncedInvites(sql) {
  return sql`
    /* invites:unannounced */
    SELECT i.id, i.party_id, i.email, i.token, i.announced_at, i.opted_out_at,
           p.block_id, p.block_name, p.starts_at, p.ends_at, p.portrait_at
    FROM party_invites i
    JOIN parties p ON p.id = i.party_id
    WHERE i.announced_at IS NULL
    ORDER BY i.id ASC
  `;
}

// Stamp one invite mailed. The guard is the once only rule
// at the register: it lands only on a row whose marker is
// still empty, and the sweep calls it only on a confirmed
// send, so no resident is ever mailed the same party twice.
export async function markInviteAnnounced(sql, id) {
  const rows = await sql`
    /* invites:mark-announced */
    UPDATE party_invites
    SET announced_at = now()
    WHERE id = ${id} AND announced_at IS NULL
    RETURNING id
  `;
  return rows.length > 0;
}

export async function getInviteByToken(sql, token) {
  const rows = await sql`
    /* invites:by-token */
    SELECT i.id, i.party_id, i.email, i.token, i.announced_at, i.opted_out_at,
           p.block_id, p.block_name
    FROM party_invites i
    JOIN parties p ON p.id = i.party_id
    WHERE i.token = ${token}
    LIMIT 1
  `;
  return rows[0] || null;
}

// Record one opt out tap against the invite its token names.
// Idempotent: a second tap reads the row as it stands.
export async function recordPartyOptOut(sql, token) {
  const invite = await getInviteByToken(sql, token);
  if (!invite) return null;
  if (invite.opted_out_at) return invite;
  const rows = await sql`
    /* invites:record-opt-out */
    UPDATE party_invites
    SET opted_out_at = now()
    WHERE id = ${invite.id} AND opted_out_at IS NULL
    RETURNING id, party_id, email, opted_out_at
  `;
  if (rows[0]) return { ...invite, opted_out_at: rows[0].opted_out_at || new Date() };
  return getInviteByToken(sql, token);
}

export async function listOptedOutEmails(sql, partyId) {
  const rows = await sql`
    /* invites:opted-out-emails */
    SELECT email
    FROM party_invites
    WHERE party_id = ${partyId} AND opted_out_at IS NOT NULL
  `;
  return rows.map((r) => r.email);
}

// Link a party to its portrait order, once: the guard keeps
// a racing sweep's second order from replacing the first.
export async function setPartyPortraitOrder(sql, partyId, orderId) {
  const rows = await sql`
    /* parties:set-portrait */
    UPDATE parties
    SET portrait_order_id = ${orderId}
    WHERE id = ${partyId} AND portrait_order_id IS NULL
    RETURNING id
  `;
  return rows.length > 0;
}

// The portrait's order row: a crew order in every way the
// workshop reads one, except its price is nothing and its
// payment state is born 'not_required'. The prize is never
// 'awaiting' a payment that will never come. The nominal
// orderer is the block's earliest resident in the picture:
// the picture hangs on their home's Crew Wall too, under
// the usual conventions, beside the party page.
export async function insertPartyCrewOrder(sql, { ordererEmail, ordererPlotId, memberPlotIds, members }) {
  const rows = await sql`
    /* parties:portrait-order */
    INSERT INTO crew_orders (orderer_email, orderer_plot_id, member_plot_ids, members, status, price, payment_status)
    VALUES (
      ${ordererEmail}, ${ordererPlotId || null},
      ${JSON.stringify(memberPlotIds)}::jsonb, ${JSON.stringify(members)}::jsonb,
      'queued', 0, 'not_required'
    )
    RETURNING id, orderer_plot_id, member_plot_ids, members, status, rerolls, price,
              payment_status, result_data, result_url, provider_error, gen_step, created_at, updated_at
  `;
  return rows[0] || null;
}

// ----------------------------------------------------------------
// The party wall register. The wall's rows carry the shape
// the guestbook's public list already reads (hidden and
// pinned ride along as constants: a wall has no owner to
// hide or pin), so lib/guestbook.js shapes the public list.

export async function listWallNotes(sql, partyId) {
  return sql`
    /* wall:list */
    SELECT id, party_id, block_id, author_name, author_plot_id, author_hometown, body, created_at,
           false AS hidden, false AS pinned
    FROM party_wall_notes
    WHERE party_id = ${partyId}
    ORDER BY created_at DESC, id DESC
  `;
}

export async function countWallNotesOnPartySince(sql, email, partyId, sinceIso) {
  const rows = await sql`
    /* wall:count-party */
    SELECT COUNT(*)::int AS n
    FROM party_wall_notes
    WHERE author_email = ${email} AND party_id = ${partyId} AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}

export async function countWallNotesSince(sql, email, sinceIso) {
  const rows = await sql`
    /* wall:count-all */
    SELECT COUNT(*)::int AS n
    FROM party_wall_notes
    WHERE author_email = ${email} AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}

export async function insertWallNote(sql, { partyId, blockId, authorName, authorEmail, authorPlotId, authorHometown, body }) {
  const rows = await sql`
    /* wall:insert */
    INSERT INTO party_wall_notes (party_id, block_id, author_name, author_email, author_plot_id, author_hometown, body)
    VALUES (${partyId}, ${blockId}, ${authorName}, ${authorEmail}, ${authorPlotId}, ${authorHometown}, ${body})
    RETURNING id, party_id, block_id, author_name, author_plot_id, author_hometown, body, created_at,
              false AS hidden, false AS pinned
  `;
  return rows[0] || null;
}

// ----------------------------------------------------------------
// The sweep: schedule, announce, portray. Runs when the
// parties list is read (GET /api/parties), the app's lazy
// discipline. deps is the test seam: an injected send stands
// in for the outbox, an injected generate and alert pass
// through to the crew compose.

async function defaultSendMail(args) {
  const { sendMail } = await import("./mail.js");
  return sendMail(args);
}

export async function runPartySweep(sql, deps = {}) {
  const nowMs = Number.isFinite(deps.nowMs) ? deps.nowMs : Date.now();
  const send = deps.send || defaultSendMail;

  const claimRows = await listLiveClaimsForParties(sql);

  // The village as blockCounts reads it: the cast in their
  // shape, the live claims over them. A claim can never sit
  // on a cast plot (the claim route refuses it), so the two
  // never collide on a plot.
  const residentByPlot = {};
  for (const [plotId, r] of Object.entries(RESIDENT_BY_PLOT)) {
    residentByPlot[plotId] = { seed: true, dbClaim: false };
  }
  for (const c of claimRows) {
    residentByPlot[c.plot_id] = { seed: false, dbClaim: true };
  }
  const counts = blockCounts(residentByPlot);
  const claimsOnBlock = (block) =>
    claimRows.filter((c) => block.plotIds.includes(c.plot_id));

  // 1. Schedule: a block that just filled gets its party.
  const scheduled = [];
  for (const count of counts) {
    if (!count.fullyClaimed) continue;
    const last = await getLatestPartyForBlock(sql, count.block.id);
    const decision = partyScheduleDecision({
      fullyClaimed: count.fullyClaimed,
      lastPartyStartMs: last ? timeMs(last.starts_at) : null,
      nowMs,
    });
    if (!decision.ok) continue;
    const w = partyWindow(nowMs);
    const row = await insertPartyGuarded(sql, {
      block: count.block,
      startsAtIso: isoOf(w.startsAtMs),
      endsAtIso: isoOf(w.endsAtMs),
      portraitAtIso: isoOf(w.portraitAtMs),
      guardCutoffIso: isoOf(nowMs - PARTY_GUARD_MS),
    });
    if (!row) continue;
    scheduled.push(row);
    // One invite per resident: a person with two homes on
    // the block gets one letter, not two.
    const seen = new Set();
    for (const c of claimsOnBlock(count.block)) {
      const email = String(c.email || "").trim().toLowerCase();
      if (!email || seen.has(email)) continue;
      seen.add(email);
      await insertPartyInvite(sql, { partyId: row.id, email, token: makeConsentToken() });
    }
  }

  // 2. Announce: every invite whose letter has not landed
  // gets it now, once. The stamp lands only on a confirmed
  // send, so a refused send is tried again on a later sweep
  // and a sent one is never repeated.
  let announced = 0;
  const due = await listUnannouncedInvites(sql);
  for (const inv of due) {
    const block = BLOCK_BY_ID[inv.block_id];
    const own = block
      ? claimRows.find(
          (c) =>
            block.plotIds.includes(c.plot_id) &&
            String(c.email || "").trim().toLowerCase() === String(inv.email || "").trim().toLowerCase()
        )
      : null;
    const mail = partyAnnouncementMail({
      to: inv.email,
      name: own?.resident_name || null,
      street: inv.block_name,
      startsOn: inv.starts_at,
      endsOn: inv.ends_at,
      portraitOn: inv.portrait_at,
      optOutUrl: partyOptOutUrl(inv.token),
      wallUrl: partyWallUrl(inv.block_id),
    });
    const result = await send({ kind: "party_announce", ...mail });
    if (result?.status === "sent") {
      await markInviteAnnounced(sql, inv.id);
      announced++;
    }
  }

  // 3. Portray: a party whose portrait day has come and
  // whose portrait is not yet ordered gets it made, once,
  // from whoever is in at this moment.
  let portraitsMade = 0;
  const parties = await listParties(sql);
  for (const party of parties) {
    if (party.portrait_order_id) continue;
    if (nowMs < timeMs(party.portrait_at)) continue;
    const block = BLOCK_BY_ID[party.block_id];
    if (!block) continue;
    const byPlot = await resolveCrewResidents(sql, block.plotIds);
    const optedOutEmails = await listOptedOutEmails(sql, party.id);
    const onBlock = claimsOnBlock(block);
    const { memberPlotIds, members } = partyPortraitMembers({
      claimsOnBlock: onBlock,
      byPlot,
      optedOutEmails,
    });
    if (memberPlotIds.length < 2) continue;
    const ordererClaim = onBlock
      .filter((c) => memberPlotIds.includes(c.plot_id))
      .sort((a, b) => timeMs(a.created_at) - timeMs(b.created_at))[0];
    if (!ordererClaim) continue;
    const order = await insertPartyCrewOrder(sql, {
      ordererEmail: String(ordererClaim.email || "").trim().toLowerCase(),
      ordererPlotId: ordererClaim.plot_id,
      memberPlotIds,
      members,
    });
    if (!order) continue;
    const linked = await setPartyPortraitOrder(sql, party.id, order.id);
    if (!linked) continue;
    const status = await runCrewGeneration(sql, order, {
      generate: deps.generate,
      alert: deps.alert,
    });
    if (status === "proof_ready") {
      // The prize needs no gatekeeper: the residents' gate
      // was the opt out, exercised before the making. A made
      // portrait is approved as it lands, so it hangs on the
      // party page and the orderer's wall at once.
      await sql`
        UPDATE crew_orders
        SET status = 'approved', updated_at = now()
        WHERE id = ${order.id} AND status = 'proof_ready'
      `;
    }
    portraitsMade++;
  }

  return { scheduled: scheduled.map((p) => p.block_id), announced, portraitsMade };
}
