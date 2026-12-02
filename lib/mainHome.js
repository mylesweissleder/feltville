// Second homes: one main home, plus second homes.
//
// A resident is one person (one claim email), and a person can
// hold more than one home: live next to family on one street,
// keep a place next to friends across town. The village needs
// to know which home is THE home: the one their puppet and
// their handle live at. That is the main home. Every other
// live claim of theirs is a second home.
//
// The rule, as ruled (2026-12-02):
// - Every resident has exactly one main home among their live
//   claims. Live is the claim caps word (lib/claimCaps.js): a
//   claim that still holds its home. A released claim is never
//   main and never counts.
// - An explicit flag wins: claims.is_main, set when the first
//   claim is written and moved by the owner's switch.
// - With no flag in play (claims written before the ladder, or
//   a flagged main that has since been released), main falls
//   to the earliest live claim, the same order the register
//   reads everywhere: created_at, then id.
// - The switch writes clear, then set: every claim of the
//   email loses the flag, then the target takes it. Between
//   the two writes the fallback above still reads exactly one
//   main (the earliest live claim), so no moment, and no
//   action, leaves a person with zero or two mains as the
//   village reads it. The partial unique index on the flag
//   (lib/db.js) is the register's backstop against two flags
//   ever standing at once.
//
// The pure rules at the top import only the claim caps rule,
// so scripts/test-main-home.mjs can exercise them directly.
// The queries below take the Neon sql client and are server
// only.

import { claimOccupiesHome } from "./claimCaps.js";

// The person's claims that still hold their homes, in register
// order (created_at, then id). A released claim holds nothing:
// it is not main, not a second home, not counted at all.
export function liveClaimsOf(claims, now = Date.now()) {
  const rows = (Array.isArray(claims) ? claims : []).filter((c) => c && claimOccupiesHome(c, now));
  return rows.sort((a, b) => {
    const ta = a.created_at ? String(a.created_at) : "";
    const tb = b.created_at ? String(b.created_at) : "";
    if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
    if (ta && !tb) return -1;
    if (!ta && tb) return 1;
    return (Number(a.id) || 0) - (Number(b.id) || 0);
  });
}

// The main claim among a person's claims, or null when they
// hold no live home. A flagged live claim wins; several flags
// (which the write paths never produce) read as the earliest
// flagged. No flag reads as the earliest live claim.
export function mainClaimOf(claims, now = Date.now()) {
  const live = liveClaimsOf(claims, now);
  if (!live.length) return null;
  return live.find((c) => c.is_main) || live[0];
}

// Is this claim the person's main home? Compared by id when
// both rows carry one, else by plot, so a freshly built claim
// shape and a register row agree.
export function isMainClaim(claim, claims, now = Date.now()) {
  if (!claim) return false;
  const main = mainClaimOf(claims, now);
  if (!main) return false;
  if (claim.id != null && main.id != null) return Number(claim.id) === Number(main.id);
  return Boolean(claim.plot_id) && claim.plot_id === main.plot_id;
}

// Is this claim one of the person's second homes: live, theirs,
// and not the main one.
export function isSecondHome(claim, claims, now = Date.now()) {
  if (!claim || !claimOccupiesHome(claim, now)) return false;
  return !isMainClaim(claim, claims, now);
}

// The per claim answer every surface reads: for each live claim
// in the list, is it the main home, and which plot is the main
// home. Returns a Map keyed by claim id (falling back to plot
// id for rows without one). Released claims are absent: they
// hold nothing and wear no badge.
export function mainHomeByClaimId(claims, now = Date.now()) {
  const live = liveClaimsOf(claims, now);
  const main = mainClaimOf(live, now);
  const out = new Map();
  for (const c of live) {
    out.set(c.id != null ? c.id : c.plot_id, {
      isMain: main != null && (c === main || (c.id != null && main.id != null && Number(c.id) === Number(main.id))),
      mainPlotId: main ? main.plot_id : null,
      homeCount: live.length,
    });
  }
  return out;
}

// Should a claim being written now be born flagged main? Yes
// when it is the person's first live claim: their first home
// is their main home until they say otherwise. A person whose
// earlier claims all released starts over the same way.
export function claimBornMain({ liveCountBefore }) {
  return (Number(liveCountBefore) || 0) === 0;
}

// The switch, decided before it is written: the target must be
// one of the person's live claims. Switching to the home that
// is already main is a no-op success, so a double tap or a
// stale panel never errors. The plan names the one claim that
// takes the flag; the write clears the rest before it sets.
export function mainSwitchPlan({ claims, targetClaimId = null, targetPlotId = null, now = Date.now() } = {}) {
  const live = liveClaimsOf(claims, now);
  if (!live.length) return { ok: false, reason: "no-live-claims", setClaimId: null, alreadyMain: false };
  const target =
    live.find((c) => targetClaimId != null && c.id != null && Number(c.id) === Number(targetClaimId)) ||
    live.find((c) => targetPlotId && c.plot_id === targetPlotId) ||
    null;
  if (!target) return { ok: false, reason: "not-a-live-claim", setClaimId: null, alreadyMain: false };
  const main = mainClaimOf(live, now);
  const alreadyMain = main != null && target === main;
  return { ok: true, reason: null, setClaimId: target.id != null ? target.id : null, alreadyMain };
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from
// lib/db.js. Emails are identity and stay server side, as
// everywhere in the register.

// Every claim under one email, oldest first, with the fields
// the main home rule reads: the flag, the payment state (for
// the live rule), and the plot.
export async function getClaimsForMainHome(sql, email) {
  return sql`
    SELECT id, plot_id, is_main, payment_status, created_at
    FROM claims
    WHERE lower(email) = ${email}
    ORDER BY created_at ASC, id ASC
  `;
}

// The person's main claim row, by the shared rule.
export async function getMainClaimForEmail(sql, email, now = Date.now()) {
  const rows = await getClaimsForMainHome(sql, email);
  return mainClaimOf(rows, now);
}

// Move the flag: clear every claim under the email first,
// then set the target. Two statements, in that order, so the
// partial unique index never sees two flagged rows mid write;
// between them the shared rule's fallback (earliest live
// claim) still names exactly one main. The caller gates first
// (the owner gate on the target's claim, and the switch plan
// against the live claims).
export async function applyMainHomeSwitch(sql, { email, claimId }) {
  await sql`
    UPDATE claims
    SET is_main = false
    WHERE lower(email) = ${email} AND is_main
  `;
  const rows = await sql`
    UPDATE claims
    SET is_main = true
    WHERE id = ${claimId} AND lower(email) = ${email}
    RETURNING id, plot_id, is_main
  `;
  return rows[0] || null;
}
