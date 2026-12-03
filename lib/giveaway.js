// The founding giveaway: the rules and the register queries.
//
// The mechanic, as ruled: the giveaway opens Monday December 7,
// 2026. The first 100 homes are free: pick your spot, permanent,
// no card, no catch. The free 100 are standard homes: the ten
// Prestige homes are never giveaway homes, on any date, and a
// giveaway claim that names one is refused for that reason
// alone. A giveaway resident gets the global message
// sign free, whatever the home's price; every other level rule
// (links, the dress up kit, tries) follows the home's own level,
// the one its price carries. The count is real claims only: the
// seeded founding cast lives in code, never in the claims table,
// so the register count can never include them.
//
// The cap is enforced here, server side, at claim time, never in
// the browser: the claims route counts the giveaway claims in the
// register, asks the pure decision below, and writes the claim
// through a guarded insert that rechecks the count and takes the
// next slot number under a unique index, so two claims racing for
// the last home cannot both land. The stored tier_price stays
// truthful about the home's price; the giveaway marker (the flag
// and the slot) is stored beside it, separate.
//
// The public state (phase and count) is all the homepage reads.
// No emails, ever: the count query returns a number, nothing else.
//
// The pure rules at the top have no imports, so
// scripts/test-giveaway.mjs can exercise them directly. The
// queries below take the Neon sql client and are server only.

export const GIVEAWAY_TOTAL = 100;
export const GIVEAWAY_OPEN_DATE = "2026-12-07";
export const GIVEAWAY_TIME_ZONE = "America/Los_Angeles";

// The calendar date in Los Angeles for an instant, as YYYY-MM-DD.
// The giveaway opens at the start of December 7 in Los Angeles,
// not at UTC midnight: a claim at 11pm Pacific on December 6 is
// still the night before.
const LA_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: GIVEAWAY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function laDateString(date) {
  const parts = LA_FORMAT.formatToParts(date instanceof Date ? date : new Date(date));
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// Where the giveaway stands. The date speaks first: before
// December 7 in Los Angeles it has not opened, whatever the count
// says. From that morning on, the count decides: under the cap it
// is open, at the cap it is full, and full is final.
export function giveawayPhase(now, claimedCount) {
  if (laDateString(now) < GIVEAWAY_OPEN_DATE) return "before";
  if ((Number(claimedCount) || 0) >= GIVEAWAY_TOTAL) return "full";
  return "open";
}

// Is this home a giveaway home at all? The free 100 are
// standard homes. A Prestige home (plot.prestige names it, see
// lib/village.js) is never one, whatever the date or the count
// says: eligibility is a property of the home, not of the
// moment. A missing plot is not eligible either: a claim that
// cannot name its home has no giveaway to ask for.
export function giveawayEligibleForPlot(plot) {
  return Boolean(plot) && !plot.prestige;
}

// May this claim be a giveaway claim right now? The route maps
// the reason onto plain copy; the rule itself stays words free.
// A Prestige home is refused first, with the reason "prestige":
// it is not a giveaway home on any date, so that is the answer
// its claim always gets. One free home per email: an email that
// already holds a giveaway claim is refused with the reason
// "already" while the giveaway is open. The date and the cap
// still speak before "already", because they are the answer
// everyone needs; "already" only ever answers for a claim that
// would otherwise be allowed.
// The refusal is a refusal, not a silent fall back to the paid
// path: the claim was shaped (tier, link limits) against the
// giveaway level before the register opened, so the honest
// answer is a plain no that names the paid path, and the
// resident claims again at the normal price if they want it.
export function giveawayClaimDecision({ now, claimedCount, emailAlreadyHasGiveaway = false, plot = null }) {
  if (plot && !giveawayEligibleForPlot(plot)) return { ok: false, reason: "prestige" };
  const phase = giveawayPhase(now, claimedCount);
  if (phase === "before") return { ok: false, reason: "before" };
  if (phase === "full") return { ok: false, reason: "full" };
  if (emailAlreadyHasGiveaway) return { ok: false, reason: "already" };
  return { ok: true, reason: null };
}

// Does this claims register row count toward the giveaway cap?
// Only rows written as giveaway claims. Ordinary paid claims and
// gift claims never count, and the seeded founding cast is never
// a register row at all, so it can never count either.
export function countsTowardGiveawayCap(row) {
  return Boolean(row && row.giveaway === true);
}

export function countGiveawayClaims(rows) {
  return (Array.isArray(rows) ? rows : []).filter(countsTowardGiveawayCap).length;
}

// The level a giveaway claim on this home is written at. This
// only describes the level; whether the home may be a giveaway
// home at all is giveawayEligibleForPlot's call, and the
// decision above refuses a Prestige home before any level is
// written. The stored tier price is the home's own price,
// truthful in the register even though the resident paid
// nothing. The sign is
// included at every price: that is the giveaway's gift inside the
// gift. Everything else follows the home's normal level: a home
// at $5 and up carries the full set in its price, a cheaper home
// carries the basic set. Since the $5 floor every home on the
// map is at the line, so every giveaway home carries the full
// set; the below the line branch remains only for the rule's
// own honesty about stored prices.
export function giveawayLevelForPlot(plot) {
  const price = Number(plot?.price);
  const tierPrice = Number.isFinite(price) ? price : 0;
  return {
    tierPrice,
    signIncluded: true,
    fullTier: tierPrice >= 5,
  };
}

// Giveaway claims take slot numbers as they land, 1 through 100.
// The slot is stored on the claim under a unique index, which is
// what makes the cap race proof: two claims that both counted 99
// both reach for slot 100, and only one of them can have it.
export function nextGiveawaySlot(claimedCount) {
  return (Number(claimedCount) || 0) + 1;
}

// The giveaway fields a claim is stored with, beside its truthful
// tier price. Kept as one small shape so the route and the tests
// agree on what "recorded as a giveaway claim" means.
export function giveawayStoredFields({ plot, claimedCount }) {
  const level = giveawayLevelForPlot(plot);
  return {
    giveaway: true,
    tier_price: level.tierPrice,
    giveaway_slot: nextGiveawaySlot(claimedCount),
  };
}

// May the scheduled doorbell run fire at this moment? The
// cron wakes every morning and asks this (see
// app/api/mail/giveaway-open-scheduled). The answer is yes
// only while the giveaway stands open. Before opening day
// there is nothing to announce. Once the hundred are gone
// the letter's promise (one of the first 100 homes, free)
// would no longer be true, so a full village is a no as
// well; the manual admin run stays the backstop for that
// edge. This gate is the first lock; the once only marker on
// each consent row is the second, so even a yes here can
// only ever mail each person once.
export function scheduledDoorbellDecision({ now, claimedCount }) {
  const phase = giveawayPhase(now, claimedCount);
  return { fire: phase === "open", phase };
}

// The public state the homepage reads: the phase, the count, the
// cap, and the opening date. Nothing about any resident.
export function publicGiveawayState({ now, claimedCount }) {
  const claimed = Math.max(0, Number(claimedCount) || 0);
  return {
    phase: giveawayPhase(now, claimed),
    claimed,
    total: GIVEAWAY_TOTAL,
    opensOn: GIVEAWAY_OPEN_DATE,
  };
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.

// The giveaway count: giveaway claims in the register, nothing
// else. Real claims only, by construction (see the header).
export async function countGiveawayClaimsSql(sql) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM claims
    WHERE giveaway
  `;
  return rows[0]?.n || 0;
}

// Does this email already hold a giveaway claim? The one free
// home per email rule reads it at claim time. Giveaway claims
// are 'not_required' and never released, so a plain count of
// the email's giveaway rows is the whole truth.
export async function emailHasGiveawayClaimSql(sql, email) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM claims
    WHERE giveaway AND lower(email) = ${email}
  `;
  return (rows[0]?.n || 0) > 0;
}
