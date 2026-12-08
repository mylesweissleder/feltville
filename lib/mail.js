// The outbox: Feltville's side of the mailbox.
//
// The letters go out through here (the words live in
// lib/mailTemplates.js): the deed welcome when a home is
// claimed, the stitch alert when a visible stitch lands on a
// claimed home, the proof ready letter when the workshop
// finishes a puppet, the weekly roundup that carries the
// waves, the giveaway open letter the doorbell list asked
// for (sent by the shared run below, fired by its admin
// trigger or by the morning cron), and the ops alert that
// tells the workshop itself when a Crew Shot cannot be
// made. Sending runs through
// Resend, from hello@feltville.com: replies to that address
// forward to Myles's Gmail through ImprovMX, so a resident who
// answers a letter lands in a real inbox and the loop closes.
//
// The rules of the house, applied to mail:
// - sendMail never throws. A letter that cannot go out is a
//   row in mail_log (or a line in the server console when there
//   is no register to write to), never a failed claim or a
//   lost stitch. The fire points call the queue helpers and
//   move on; the send happens after the response, through
//   Next's after(), with a plain floating promise as fallback.
// - No key in the environment means no send is attempted:
//   status skipped_no_key. No register means the outbox stays
//   quiet too: skipped_no_db, noted in the console (there is
//   no table to write that row to, by definition).
// - Every attempted send that reaches the register writes its
//   mail_log row: kind, recipient, subject, provider id, and
//   how it went.
//
// This module is server only: routes and other server code
// import it, nothing here reaches the client bundle, and the
// test suite exercises the pure templates module instead.

import { after } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "./db.js";
import { welcomeMail, stitchAlertMail, proofReadyMail, proofReadyDecision, consentUrl, giveawayOpenMail, crewFailureAlertMail, handleClaimedMail, digestWindow, digestForOwner, digestMail, digestScheduledDecision, homeNudgeKind, homeNudgeMail, houseNudgeDue, houseChoiceMail } from "./mailTemplates.js";
import { ensureConsentAsked, listOptIns, giveawayAlertStanding, markGiveawayAlertSent, listConsents, digestEligible, countOptIns } from "./consents.js";
import { listParties, digestPartyLines } from "./parties.js";
import { listHandles } from "./handles.js";
import { suggestionForHome, weekIndexFor } from "./homeSuggestions.js";
import { claimOccupiesHome } from "./claimCaps.js";
import { getLiveHouseImagesByPlot } from "./houseRender.js";

const RESEND_URL = "https://api.resend.com/emails";
export const MAIL_FROM = "Feltville <hello@feltville.com>";
const SEND_TIMEOUT_MS = 10000;

export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY);
}

async function logMailRow(sql, { kind, recipient, subject, status, providerId, error }) {
  await sql`
    INSERT INTO mail_log (kind, recipient, subject, provider_id, status, error)
    VALUES (${kind}, ${recipient}, ${subject}, ${providerId}, ${status}, ${error})
  `;
}

// Send one letter. Returns { status, providerId } and never
// throws: sent, failed (the provider said no, or the call
// itself failed), skipped_no_key, or skipped_no_db. headers,
// when given, ride to the provider untouched: the digest
// passes its List-Unsubscribe there, built from the same one
// tap address the letter itself prints.
export async function sendMail({ kind = "mail", to, subject, text, html = null, headers = null } = {}) {
  const recipient = String(to || "").trim();
  const key = process.env.RESEND_API_KEY;
  let status = null;
  let providerId = null;
  let error = null;

  if (!key) {
    status = "skipped_no_key";
  } else if (!getSql()) {
    // Nowhere to log, and the outbox runs where the register
    // runs. The console line is the record here.
    console.log(`[mail] skipped_no_db: ${kind} to ${recipient} (${subject})`);
    return { status: "skipped_no_db", providerId: null };
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      const res = await fetch(RESEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: MAIL_FROM,
          to: [recipient],
          subject,
          text,
          ...(html ? { html } : {}),
          ...(headers ? { headers } : {}),
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.id) {
        status = "sent";
        providerId = String(data.id);
      } else {
        status = "failed";
        error = String((data && (data.message || data.name)) || `Resend answered ${res.status}`).slice(0, 300);
      }
    } catch (err) {
      status = "failed";
      error = String(err?.name === "AbortError" ? "The send timed out." : err?.message || err).slice(0, 300);
    } finally {
      clearTimeout(timer);
    }
  }

  const sql = getSql();
  if (sql) {
    try {
      await ensureSchema();
      await logMailRow(sql, { kind, recipient, subject, status, providerId, error });
    } catch {
      // The log is a record, never a gate: a letter already
      // sent does not become a failure because its row failed.
    }
  } else {
    console.log(`[mail] ${status}: ${kind} to ${recipient} (${subject})`);
  }
  return { status, providerId };
}

// Run a send after the response has gone out, so a slow or
// failing letter never delays the claim or the stitch it rides
// on. after() is the mechanism inside a request; outside one
// (a script, a test) the plain promise is the fallback. The
// callback swallows everything: mail is a courtesy, not a step.
function runAfterResponse(fn) {
  const safe = async () => {
    try {
      await fn();
    } catch {
      // Already handled inside sendMail; nothing reaches here
      // in practice, and nothing may escape if it does.
    }
  };
  try {
    after(safe);
  } catch {
    safe();
  }
}

// Fire the deed welcome for one fresh claim. The caller hands
// over the claim's facts (see welcomeMail in the templates
// module) and does not wait: the letter is built and sent
// after the claim response, and any failure is the mail_log's
// business, never the claim's.
//
// The welcome is also where the Gazette is asked for, and
// where the Society list is asked for. Before the letter is
// written, the resident's consent rows are readied
// (lib/consents.js): born 'asked' with their one tap tokens,
// or the standing rows when they were asked before, their
// statuses never touched by the asking. The letter then
// carries the asks with their yes links. No register, no row,
// no ask: the welcome never prints a link that cannot work.
export function queueWelcomeMail(input) {
  try {
    runAfterResponse(async () => {
      let gazetteAskUrl = null;
      let societyAskUrl = null;
      const sql = getSql();
      if (sql) {
        try {
          await ensureSchema();
          const row = await ensureConsentAsked(sql, {
            email: input?.to,
            kind: "gazette",
            source: "welcome",
          });
          if (row && row.token) gazetteAskUrl = consentUrl(row.token, "in");
          const societyRow = await ensureConsentAsked(sql, {
            email: input?.to,
            kind: "society",
            source: "welcome",
          });
          if (societyRow && societyRow.token) societyAskUrl = consentUrl(societyRow.token, "in");
        } catch {
          // The asks are a courtesy on top of the welcome: a
          // consent row that cannot be readied costs the ask,
          // never the letter.
        }
      }
      const mail = welcomeMail({ ...input, gazetteAskUrl, societyAskUrl });
      await sendMail({ kind: "welcome", ...mail });
    });
  } catch {
    // A letter that cannot even be queued is dropped, not
    // raised: the claim it rode on already succeeded.
  }
}

// Fire the stitch alert for one fresh stitch. Same contract
// as the welcome: build now, send after the response, never
// throw into the stitch's request.
export function queueStitchAlertMail(input) {
  try {
    const mail = stitchAlertMail(input);
    runAfterResponse(() => sendMail({ kind: "stitch_alert", ...mail }));
  } catch {
    // Dropped, not raised, for the same reason as above.
  }
}

// Fire the name on the door letter for a first handle claim.
// Same contract as the stitch alert: build now, send after
// the response, never throw into the handle's request. The
// route calls this only when the resident held no handle
// before, so the letter arrives exactly once per resident.
export function queueHandleMail(input) {
  try {
    const mail = handleClaimedMail(input);
    runAfterResponse(() => sendMail({ kind: "handle_claimed", ...mail }));
  } catch {
    // Dropped, not raised: the name is saved either way.
  }
}

// Fire the proof ready letter for one finished puppet. The
// caller reports the status change it just wrote (fromStatus,
// and the source: "auto" for a fresh puppetize, "reroll" for a
// re-roll's fresh proof); the decision in the templates module
// is the guard, and the routes write the transition itself
// conditionally, so a doubled write never reaches this helper
// with a change to report. The admin PATCH never calls here:
// admin granted proofs earn no letter, by the same decision.
// The caller also hands over where the proof waits (the claim's
// plot for a claim render, the render's own id for a preview),
// so the letter's one link lands on the proof itself.
export function queueProofReadyMail({ to, name, fromStatus, source, plotId, renderId } = {}) {
  try {
    const decision = proofReadyDecision({ fromStatus, toStatus: "proof_ready", source });
    if (!decision.send) return;
    const mail = proofReadyMail({ to, name, plotId, renderId });
    runAfterResponse(() => sendMail({ kind: "proof_ready", ...mail }));
  } catch {
    // Dropped, not raised: the proof is saved either way.
  }
}

// The doorbell run itself, shared by the manual admin
// trigger (POST /api/mail/giveaway-open) and the scheduled
// one (POST or GET /api/mail/giveaway-open-scheduled). Every
// opted in address on the doorbell list that has not been
// mailed yet gets the giveaway open letter, once: the sent
// marker is stamped only when the provider confirms the
// send, and the stamp itself is guarded on the marker still
// being empty (lib/consents.js), so any later run, manual or
// scheduled, mails nothing new and says so in its counts.
// A send the provider refuses is left unmarked, honestly:
// it was never mailed, and a later run may try it again.
// Returns the run's counts; throws only on a register
// failure, which the routes answer as a 503.
export async function runGiveawayOpenMail() {
  if (!dbConfigured) {
    return { listed: 0, mailed: 0, alreadyMailed: 0, dbConnected: false };
  }
  await ensureSchema();
  const sql = getSql();

  const rows = await listOptIns(sql, "giveaway_alert");
  const standing = giveawayAlertStanding(rows);

  let mailed = 0;
  for (const row of rows) {
    if (row.alert_sent_at) continue; // Mailed by an earlier run.
    const mail = giveawayOpenMail({
      to: row.email,
      stopUrl: row.token ? consentUrl(row.token, "out") : null,
    });
    const result = await sendMail({ kind: "giveaway_open", ...mail });
    if (result.status === "sent") {
      // The stamp lands only on a confirmed send, and only
      // if no other run stamped it first; either way, this
      // yes has now been mailed its one email.
      await markGiveawayAlertSent(sql, row.id);
      mailed++;
    }
  }

  return {
    listed: standing.listed,
    mailed,
    alreadyMailed: standing.alreadyMailed,
    dbConnected: true,
  };
}

// Fire the ops alert for one failed Crew Shot compose. The
// letter goes to the workshop's own inbox (hello@feltville.com,
// which forwards to Myles) and is logged in mail_log under
// the kind 'ops_alert', like every other letter. Same
// contract as the other queue helpers: built now, sent after
// the response, never thrown into the order's request. The
// order row already carries the provider error for the
// workshop queue; this letter is how a human hears about it
// without watching the queue.
export function queueCrewFailureAlert(input) {
  try {
    const mail = crewFailureAlertMail(input);
    runAfterResponse(() => sendMail({ kind: "ops_alert", ...mail }));
  } catch {
    // Dropped, not raised: the order itself is already saved
    // with its error on the row.
  }
}

// ----------------------------------------------------------------
// Digest register queries. These take the Neon sql client from
// lib/db.js. The grouping and the news decisions are the pure
// functions in lib/mailTemplates.js; these just read rows.

export async function getLastDigestRun(sql) {
  const rows = await sql`
    SELECT id, window_start, window_end, owners_mailed, created_at
    FROM digest_runs
    ORDER BY id DESC
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function recordDigestRun(sql, { windowStartIso, windowEndIso, ownersMailed }) {
  const rows = await sql`
    INSERT INTO digest_runs (window_start, window_end, owners_mailed)
    VALUES (${windowStartIso}, ${windowEndIso}, ${ownersMailed})
    RETURNING id, window_start, window_end, owners_mailed, created_at
  `;
  return rows[0] || null;
}

// Every real claim that still holds its home, oldest first:
// the digest groups them by owner email, and each owner's
// earliest claim is the home their permanent link lands on.
// A released claim (lib/claimCaps.js) is not an owner any
// more: its home opened up again, and its old owner is not
// mailed news about a street they no longer live on.
export async function listClaimsForDigest(sql) {
  const rows = await sql`
    SELECT id, plot_id, email, resident_name, payment_status, created_at,
      is_main, links, embed_url, message, sign_kind, bio, render_status, puppet_image_url
    FROM claims
    ORDER BY created_at ASC, id ASC
  `;
  return rows.filter((r) => claimOccupiesHome(r));
}

// House picks by plot, for the suggestion engine: a home
// whose resident never picked a door or a roof gets the
// settle-in suggestion, and the picks live on plot_settings,
// not on the claim.
export async function listHousePicksForDigest(sql) {
  const rows = await sql`
    SELECT plot_id, house_picks FROM plot_settings WHERE house_picks IS NOT NULL
  `;
  return new Map(rows.map((r) => [r.plot_id, r.house_picks]));
}

// Visible stitches inside a window, newest first. Hidden
// stitches are not news and are never selected.
export async function listStitchesInWindow(sql, sinceIso, untilIso) {
  return sql`
    SELECT plot_id, author_name, author_email, body, created_at
    FROM guestbook_notes
    WHERE hidden = false AND created_at > ${sinceIso} AND created_at <= ${untilIso}
    ORDER BY created_at DESC, id DESC
  `;
}

// Waves inside a window. The waver's email rides along only
// so the digest can leave an owner's own waves out of their
// news; it never reaches a letter.
export async function listWavesInWindow(sql, sinceIso, untilIso) {
  return sql`
    SELECT plot_id, waver_email, created_at
    FROM waves
    WHERE created_at > ${sinceIso} AND created_at <= ${untilIso}
    ORDER BY created_at DESC, id DESC
  `;
}

// ----------------------------------------------------------------
// The weekly roundup run, shared by the admin trigger
// (POST /api/mail/digest) and the Sunday cron
// (/api/mail/digest-scheduled). One letter per owner:
// their news when there is news, a quiet line when there is
// not, the village's new neighbors, any party lines, and
// one small thing for their home (lib/homeSuggestions.js),
// which is the point of the letter (Myles, 2026-12-07:
// retention, bring people back to their page with something
// to do there). Consents bind the run: an opted out owner
// is skipped whole, and every letter carries its own one
// tap stop link plus the List-Unsubscribe header.
//
// The scheduled caller passes scheduled: true and gets the
// stand-down when the last run is less than six days old,
// so the cron and a manual run can never mail the same week
// twice. A failed send still lets the watermark move (the
// run is recorded whole); that is the known limit of the
// one-watermark design, accepted when the digest was built.
export async function runWeeklyDigest({ scheduled = false } = {}) {
  if (!dbConfigured) {
    return { fired: false, ownersMailed: 0, skipped: 0, gazetteOptIns: 0, dbConnected: false };
  }
  await ensureSchema();
  const sql = getSql();

  const nowMs = Date.now();
  const last = await getLastDigestRun(sql);
  const lastEndMs = last ? new Date(last.window_end).getTime() : null;
  if (scheduled && !digestScheduledDecision({ lastEndMs, nowMs }).fire) {
    return {
      fired: false,
      ownersMailed: 0,
      skipped: 0,
      gazetteOptIns: await countOptIns(sql, "gazette").catch(() => 0),
      windowStart: last.window_start,
      windowEnd: last.window_end,
      dbConnected: true,
    };
  }
  const { sinceMs, untilMs } = digestWindow({ lastEndMs, nowMs });
  const sinceIso = new Date(sinceMs).toISOString();
  const untilIso = new Date(untilMs).toISOString();

  const [claims, stitches, waves, handleRows, consentRows, housePicks] = await Promise.all([
    listClaimsForDigest(sql),
    listStitchesInWindow(sql, sinceIso, untilIso),
    listWavesInWindow(sql, sinceIso, untilIso),
    listHandles(sql).catch(() => []),
    listConsents(sql).catch(() => []),
    listHousePicksForDigest(sql).catch(() => new Map()),
  ]);
  const handleByEmail = new Map(handleRows.map((h) => [h.email, h.handle]));
  const partyRows = await listParties(sql).catch(() => []);
  const partyLines = digestPartyLines(partyRows, { sinceMs, untilMs });
  const consentByEmail = new Map(
    consentRows.filter((c) => c.kind === "gazette").map((c) => [c.email, c])
  );
  // New neighbors this week: homes claimed inside the window.
  // Village news every letter may carry, the heartbeat line.
  const newNeighbors = claims.filter((c) => {
    const t = c.created_at ? new Date(c.created_at).getTime() : 0;
    return t > sinceMs && t <= untilMs;
  }).length;
  const weekIndex = weekIndexFor(untilMs);

  const owners = new Map();
  for (const claim of claims) {
    const email = String(claim.email || "").trim().toLowerCase();
    if (!email) continue;
    if (!owners.has(email)) {
      owners.set(email, { email, name: claim.resident_name, firstPlotId: claim.plot_id, plotIds: [], claimRows: [] });
    }
    const owner = owners.get(email);
    owner.plotIds.push(claim.plot_id);
    owner.claimRows.push(claim);
  }

  let ownersMailed = 0;
  let skipped = 0;
  for (const owner of owners.values()) {
    if (!digestEligible(consentByEmail.get(owner.email) || null)) {
      skipped++;
      continue;
    }
    const found = digestForOwner({
      ownerEmail: owner.email,
      plotIds: owner.plotIds,
      stitches,
      waves,
      sinceMs,
      untilMs,
    });
    const news = found || { stitchCount: 0, waveCount: 0, stitches: [] };
    // The suggestion is read off the main home (the earliest
    // claim when no main is marked): the home their link
    // lands on is the home the letter sends them back to.
    const mainClaim = owner.claimRows.find((c) => c.is_main) || owner.claimRows[0];
    const suggestion = suggestionForHome({
      claim: mainClaim,
      housePicks: housePicks.get(mainClaim.plot_id) || null,
      weekIndex,
    });
    let unsubscribeUrl = null;
    try {
      const row =
        consentByEmail.get(owner.email) ||
        (await ensureConsentAsked(sql, { email: owner.email, kind: "gazette", source: "roundup" }));
      if (row && row.token) unsubscribeUrl = consentUrl(row.token, "out");
    } catch {
      skipped++;
      continue;
    }
    if (!unsubscribeUrl) {
      skipped++;
      continue;
    }
    const mail = digestMail({
      to: owner.email,
      name: owner.name,
      plotId: owner.firstPlotId,
      handle: handleByEmail.get(owner.email) || null,
      news: { ...news, homeCount: owner.plotIds.length },
      unsubscribeUrl,
      partyLines,
      suggestion,
      newNeighbors,
    });
    const result = await sendMail({
      kind: "digest",
      ...mail,
      headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
    });
    if (result.status === "sent") ownersMailed++;
    else skipped++;
  }

  await recordDigestRun(sql, { windowStartIso: sinceIso, windowEndIso: untilIso, ownersMailed });
  const gazetteOptIns = await countOptIns(sql, "gazette").catch(() => 0);
  return {
    fired: true,
    ownersMailed,
    skipped,
    gazetteOptIns,
    windowStart: sinceIso,
    windowEnd: untilIso,
    dbConnected: true,
  };
}

// ----------------------------------------------------------------
// The home nudge run (daily cron at
// /api/mail/home-nudge-scheduled): one letter, once, to a
// resident whose home is still unfinished a few days after
// the claim (the decision and the words live in
// lib/mailTemplates.js: homeNudgeKind, homeNudgeMail). The
// mail log is the memory: a resident who has a sent
// home_nudge row is never nudged again, whatever changes.
// The consent rules are the roundup's: an opted out resident
// is skipped whole, and the letter carries its stop link.
export async function runHomeNudges() {
  if (!dbConfigured) {
    return { nudged: 0, skipped: 0, dbConnected: false };
  }
  await ensureSchema();
  const sql = getSql();
  const nowMs = Date.now();

  const claims = (await listClaimsForDigest(sql)).filter((c) => c.is_main);
  const sentRows = await sql`
    SELECT DISTINCT recipient FROM mail_log WHERE kind = 'home_nudge' AND status = 'sent'
  `;
  const alreadySent = new Set(sentRows.map((r) => String(r.recipient || "").trim().toLowerCase()));
  const [handleRows, consentRows] = await Promise.all([
    listHandles(sql).catch(() => []),
    listConsents(sql).catch(() => []),
  ]);
  const handleByEmail = new Map(handleRows.map((h) => [h.email, h.handle]));
  const consentByEmail = new Map(
    consentRows.filter((c) => c.kind === "gazette").map((c) => [c.email, c])
  );

  let nudged = 0;
  let skipped = 0;
  for (const claim of claims) {
    const email = String(claim.email || "").trim().toLowerCase();
    if (!email || alreadySent.has(email)) continue;
    const kind = homeNudgeKind({ claim, nowMs });
    if (!kind) continue;
    if (!digestEligible(consentByEmail.get(email) || null)) {
      skipped++;
      continue;
    }
    let unsubscribeUrl = null;
    try {
      const row =
        consentByEmail.get(email) ||
        (await ensureConsentAsked(sql, { email, kind: "gazette", source: "home_nudge" }));
      if (row && row.token) unsubscribeUrl = consentUrl(row.token, "out");
    } catch {
      skipped++;
      continue;
    }
    if (!unsubscribeUrl) {
      skipped++;
      continue;
    }
    const mail = homeNudgeMail({
      to: email,
      name: claim.resident_name,
      plotId: claim.plot_id,
      handle: handleByEmail.get(email) || null,
      kind,
      unsubscribeUrl,
    });
    const result = await sendMail({
      kind: "home_nudge",
      ...mail,
      headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
    });
    if (result.status === "sent") nudged++;
    else skipped++;
  }
  return { nudged, skipped, dbConnected: true };
}

// The house letter run: the second knock in the same arc,
// fired by the same daily cron. A resident whose face is on
// and whose home is settled, but whose house is still the
// plain dealt one, gets one letter presenting the fork:
// ready-made picks or a custom house from a photo (the
// decision and the words are houseNudgeDue and
// houseChoiceMail in lib/mailTemplates.js). Deduped on its
// own mail log kind, so it never repeats and never collides
// with the first letter.
export async function runHouseNudges() {
  if (!dbConfigured) {
    return { nudged: 0, skipped: 0, dbConnected: false };
  }
  await ensureSchema();
  const sql = getSql();
  const nowMs = Date.now();

  const claims = (await listClaimsForDigest(sql)).filter((c) => c.is_main);
  const sentRows = await sql`
    SELECT DISTINCT recipient FROM mail_log WHERE kind = 'house_nudge' AND status = 'sent'
  `;
  const alreadySent = new Set(sentRows.map((r) => String(r.recipient || "").trim().toLowerCase()));
  const [handleRows, consentRows, picksByPlot, houseByPlot] = await Promise.all([
    listHandles(sql).catch(() => []),
    listConsents(sql).catch(() => []),
    listHousePicksForDigest(sql).catch(() => new Map()),
    getLiveHouseImagesByPlot(sql).catch(() => new Map()),
  ]);
  const handleByEmail = new Map(handleRows.map((h) => [h.email, h.handle]));
  const consentByEmail = new Map(
    consentRows.filter((c) => c.kind === "gazette").map((c) => [c.email, c])
  );

  let nudged = 0;
  let skipped = 0;
  for (const claim of claims) {
    const email = String(claim.email || "").trim().toLowerCase();
    if (!email || alreadySent.has(email)) continue;
    const claimView = { ...claim, house_image_url: houseByPlot.get(claim.plot_id) || null };
    if (!houseNudgeDue({ claim: claimView, housePicks: picksByPlot.get(claim.plot_id) || null, nowMs })) continue;
    if (!digestEligible(consentByEmail.get(email) || null)) {
      skipped++;
      continue;
    }
    let unsubscribeUrl = null;
    try {
      const row =
        consentByEmail.get(email) ||
        (await ensureConsentAsked(sql, { email, kind: "gazette", source: "house_nudge" }));
      if (row && row.token) unsubscribeUrl = consentUrl(row.token, "out");
    } catch {
      skipped++;
      continue;
    }
    if (!unsubscribeUrl) {
      skipped++;
      continue;
    }
    const mail = houseChoiceMail({
      to: email,
      name: claim.resident_name,
      plotId: claim.plot_id,
      handle: handleByEmail.get(email) || null,
      unsubscribeUrl,
    });
    const result = await sendMail({
      kind: "house_nudge",
      ...mail,
      headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
    });
    if (result.status === "sent") nudged++;
    else skipped++;
  }
  return { nudged, skipped, dbConnected: true };
}
