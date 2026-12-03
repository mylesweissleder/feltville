// Unit checks for the founding giveaway: the pure rules in
// lib/giveaway.js that gate the first 100 free homes.
//
// Run with: node scripts/test-giveaway.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { PLOTS, PLOT_BY_ID, cleanMessage, publishedTextIssue } from "../lib/village.js";
import {
  GIVEAWAY_TOTAL,
  GIVEAWAY_OPEN_DATE,
  GIVEAWAY_TIME_ZONE,
  laDateString,
  giveawayPhase,
  giveawayEligibleForPlot,
  giveawayClaimDecision,
  countsTowardGiveawayCap,
  countGiveawayClaims,
  giveawayLevelForPlot,
  nextGiveawaySlot,
  giveawayStoredFields,
  publicGiveawayState,
  scheduledDoorbellDecision,
} from "../lib/giveaway.js";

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

// ---- The ruled numbers.
eq("the giveaway is 100 homes", GIVEAWAY_TOTAL, 100);
eq("it opens December 7, 2026", GIVEAWAY_OPEN_DATE, "2026-12-07");
eq("the opening is read on Los Angeles time", GIVEAWAY_TIME_ZONE, "America/Los_Angeles");

// ---- The Los Angeles calendar: the opening is the start of
// December 7 in Los Angeles, not UTC midnight. December is PST
// (UTC-8), so the line falls at 08:00 UTC.
{
  eq("one second before LA midnight is still December 6", laDateString(new Date("2026-12-07T07:59:59Z")), "2026-12-06");
  eq("LA midnight opens December 7", laDateString(new Date("2026-12-07T08:00:00Z")), "2026-12-07");
  eq("late on December 7 in LA is still December 7", laDateString(new Date("2026-12-08T07:59:59Z")), "2026-12-07");
  eq("December 8 starts at the next LA midnight", laDateString(new Date("2026-12-08T08:00:00Z")), "2026-12-08");
  // Daylight time reads the same way: June is PDT (UTC-7), so the
  // line falls at 07:00 UTC there.
  eq("summer: one second before LA midnight", laDateString(new Date("2026-06-15T06:59:59Z")), "2026-06-14");
  eq("summer: LA midnight", laDateString(new Date("2026-06-15T07:00:00Z")), "2026-06-15");
}

const BEFORE = new Date("2026-12-06T20:00:00Z"); // December 6, noon in LA.
const OPENING = new Date("2026-12-07T08:00:00Z"); // December 7, LA midnight.
const LATER = new Date("2026-12-20T17:00:00Z"); // December 20, morning in LA.

// ---- Closed before December 7, whatever the count says.
{
  eq("before opening the phase is before", giveawayPhase(BEFORE, 0), "before");
  eq("before opening even an empty register is before", giveawayPhase(new Date("2026-11-30T12:00:00Z"), 0), "before");
  const d = giveawayClaimDecision({ now: BEFORE, claimedCount: 0 });
  check("a claim before opening is refused", !d.ok);
  eq("the refusal reason is before", d.reason, "before");
  check(
    "a claim the night before in LA is refused even though UTC says the 7th",
    !giveawayClaimDecision({ now: new Date("2026-12-07T07:59:59Z"), claimedCount: 0 }).ok
  );
}

// ---- Open from December 7 while homes last.
{
  eq("at LA midnight on the 7th the phase is open", giveawayPhase(OPENING, 0), "open");
  check("the first claim is allowed", giveawayClaimDecision({ now: OPENING, claimedCount: 0 }).ok);
  eq("an allowed decision has no reason", giveawayClaimDecision({ now: OPENING, claimedCount: 0 }).reason, null);
  eq("still open weeks later under the cap", giveawayPhase(LATER, 42), "open");
}

// ---- The cap at exactly 100.
{
  check("the 100th claim is allowed", giveawayClaimDecision({ now: LATER, claimedCount: 99 }).ok);
  eq("at 99 the phase is still open", giveawayPhase(LATER, 99), "open");
  const d = giveawayClaimDecision({ now: LATER, claimedCount: 100 });
  check("the 101st claim is refused", !d.ok);
  eq("the refusal reason is full", d.reason, "full");
  eq("at 100 the phase is full", giveawayPhase(LATER, 100), "full");
  eq("past the cap the phase stays full", giveawayPhase(LATER, 140), "full");
  check("past the cap claims stay refused", !giveawayClaimDecision({ now: LATER, claimedCount: 140 }).ok);

  // Slots: the claim that takes the last home takes slot 100,
  // and a slot never runs past the cap while a claim is allowed.
  eq("the first claim takes slot 1", nextGiveawaySlot(0), 1);
  eq("the last claim takes slot 100", nextGiveawaySlot(99), GIVEAWAY_TOTAL);
  check(
    "every allowed claim's slot fits under the cap",
    [0, 1, 50, 98, 99].every(
      (n) => giveawayClaimDecision({ now: LATER, claimedCount: n }).ok && nextGiveawaySlot(n) <= GIVEAWAY_TOTAL
    )
  );
}

// ---- The scheduled doorbell run: the morning cron fires
// only while the giveaway stands open. Before opening day a
// call mails nothing, because the decision says no; on the
// morning itself it says yes; once the hundred are gone it
// says no again, because the letter's promise would no
// longer be true.
{
  const before = scheduledDoorbellDecision({ now: BEFORE, claimedCount: 0 });
  check("the cron does not fire before opening day", !before.fire);
  eq("the cron's closed answer names the phase", before.phase, "before");
  check(
    "the cron does not fire the night before in LA either",
    !scheduledDoorbellDecision({ now: new Date("2026-12-07T07:59:59Z"), claimedCount: 0 }).fire
  );

  const morning = scheduledDoorbellDecision({ now: OPENING, claimedCount: 0 });
  check("the cron fires on opening morning", morning.fire);
  eq("the cron's open answer names the phase", morning.phase, "open");
  check(
    "the cron still fires weeks later while homes last",
    scheduledDoorbellDecision({ now: LATER, claimedCount: 42 }).fire
  );

  const full = scheduledDoorbellDecision({ now: LATER, claimedCount: 100 });
  check("the cron does not fire once the hundred are gone", !full.fire);
  eq("the cron's full answer names the phase", full.phase, "full");
}

// ---- The count is real giveaway claims only. The founding cast
// never counts: cast residents live in code and are never claims
// register rows, so the register count is built from rows flagged
// as giveaway claims, and ordinary claims and gift claims in the
// same register never swell it.
{
  check("a giveaway row counts", countsTowardGiveawayCap({ giveaway: true }));
  check("a paid row does not count", !countsTowardGiveawayCap({ giveaway: false }));
  check("a row with no flag does not count", !countsTowardGiveawayCap({}));
  check("a gift row does not count", !countsTowardGiveawayCap({ giveaway: false, gift_giver_name: "Sam" }));
  check("no row does not count", !countsTowardGiveawayCap(null));

  const register = [
    ...Array.from({ length: 60 }, () => ({ giveaway: true })),
    ...Array.from({ length: 40 }, () => ({ giveaway: false })),
    ...Array.from({ length: 25 }, () => ({ giveaway: false, gift_giver_name: "A friend" })),
  ];
  eq("60 giveaway among 125 register rows counts as 60", countGiveawayClaims(register), 60);
  eq(
    "and the giveaway is still open on those 60",
    giveawayPhase(LATER, countGiveawayClaims(register)),
    "open"
  );

  const fullRegister = Array.from({ length: 100 }, () => ({ giveaway: true }));
  eq("100 giveaway rows count as 100", countGiveawayClaims(fullRegister), 100);
  eq("and the phase reads full", giveawayPhase(LATER, countGiveawayClaims(fullRegister)), "full");
  eq("a non array counts as zero", countGiveawayClaims(null), 0);
}

// ---- The level a giveaway claim is written at: the sign is
// included at any price, the stored tier price stays truthful
// about the home, and the rest follows the home's normal level.
// Since the $5 floor (2026-12-02), the cheapest home on the
// map sits at $5, so every real giveaway home carries the
// full level. The rule itself still reads the home's price:
// a home under the line would keep the basic level, which is
// what the stored rows from before the floor rely on.
{
  const cheapestPlot = PLOT_BY_ID["barstow-1"];
  eq("the cheapest test plot sits at the $5 floor", cheapestPlot.price, 5);
  eq("no home on the map is priced under the floor", Math.min(...PLOTS.map((p) => p.price)), 5);
  const floor = giveawayLevelForPlot(cheapestPlot);
  eq("a floor home stores its true price", floor.tierPrice, 5);
  check("the sign is included on a floor home", floor.signIncluded);
  check("a floor home carries the full level, as its price does", floor.fullTier);

  const below = giveawayLevelForPlot({ price: 3 });
  eq("the rule stores a below floor price truthfully", below.tierPrice, 3);
  check("the sign is included below the floor too", below.signIncluded);
  check("a home under the line keeps its basic level for the rest", !below.fullTier);

  const five = giveawayLevelForPlot(PLOT_BY_ID["downtown-38"]);
  eq("the test plot is a $5 home", five.tierPrice, 5);
  check("the sign is included on a $5 home", five.signIncluded);
  check("a $5 home carries the full level, as its price does", five.fullTier);

  // The level function reads the Castle's price as truthfully
  // as any home's: the level is arithmetic, nothing more.
  // Whether the Castle may be claimed free at all is the
  // decision's business, and it may not: the Prestige section
  // further down pins that refusal.
  const castle = PLOT_BY_ID["overlook-2"];
  eq("the test plot is the $1,000 Castle", castle.price, 1000);
  const prestige = giveawayLevelForPlot(castle);
  eq("the Castle stores its true price", prestige.tierPrice, 1000);
  check("the sign is included on the Castle", prestige.signIncluded);
  check("the Castle carries the full level", prestige.fullTier);

  check(
    "the sign is included at every price on the map",
    PLOTS.every((p) => giveawayLevelForPlot(p).signIncluded)
  );
  check(
    "every home stores its own true price",
    PLOTS.every((p) => giveawayLevelForPlot(p).tierPrice === p.price)
  );
  check(
    "the full level line sits at $5 for every home",
    PLOTS.every((p) => giveawayLevelForPlot(p).fullTier === (p.price >= 5))
  );
}

// ---- What gets stored: the giveaway marker rides beside the
// truthful tier price, with the next slot.
{
  const fields = giveawayStoredFields({ plot: PLOT_BY_ID["barstow-1"], claimedCount: 41 });
  eq("the marker is set", fields.giveaway, true);
  eq("the stored price is the home's price, not zero", fields.tier_price, 5);
  eq("the stored slot is the next one", fields.giveaway_slot, 42);

  const last = giveawayStoredFields({ plot: PLOT_BY_ID["overlook-1"], claimedCount: 99 });
  eq("the last claim stores slot 100", last.giveaway_slot, 100);
  eq("the last claim still stores the true price", last.tier_price, 25);
}

// ---- The public state the homepage reads.
{
  const before = publicGiveawayState({ now: BEFORE, claimedCount: 0 });
  eq("before opening the public phase is before", before.phase, "before");
  eq("the public state carries the cap", before.total, 100);
  eq("the public state carries the opening date", before.opensOn, "2026-12-07");
  eq("the public state carries the count", before.claimed, 0);

  const open = publicGiveawayState({ now: LATER, claimedCount: 12 });
  eq("the public phase opens", open.phase, "open");
  eq("the public count reads through", open.claimed, 12);

  const full = publicGiveawayState({ now: LATER, claimedCount: 100 });
  eq("the public phase closes at the cap", full.phase, "full");
}

// ---- Prestige homes are never giveaway homes. The free 100
// are standard homes; the ten Prestige homes stand outside the
// giveaway on any date, at any count, for any buyer. The
// refusal carries its own reason, "prestige", and it speaks
// first: eligibility is a property of the home, not of the
// moment, so neither the date, nor the cap, nor the one per
// email rule ever gets to answer for a Prestige home.
{
  const prestigePlots = PLOTS.filter((p) => p.prestige);
  eq("the map holds exactly ten Prestige homes", prestigePlots.length, 10);

  check("a standard home is a giveaway home", giveawayEligibleForPlot(PLOT_BY_ID["barstow-1"]));
  check("no home at all is not a giveaway home", !giveawayEligibleForPlot(null));
  check("a missing home is not a giveaway home", !giveawayEligibleForPlot(undefined));

  for (const plot of prestigePlots) {
    check(`${plot.prestige} is not a giveaway home`, !giveawayEligibleForPlot(plot));
    const d = giveawayClaimDecision({ now: LATER, claimedCount: 0, plot });
    check(`a giveaway claim on ${plot.prestige} is refused while open`, !d.ok);
    eq(`the refusal for ${plot.prestige} is the prestige reason`, d.reason, "prestige");
  }

  const castle = PLOT_BY_ID["overlook-2"];
  eq(
    "a Prestige home is refused before opening too: prestige speaks first",
    giveawayClaimDecision({ now: BEFORE, claimedCount: 0, plot: castle }).reason,
    "prestige"
  );
  eq(
    "a Prestige home is refused once the giveaway is full too",
    giveawayClaimDecision({ now: LATER, claimedCount: 100, plot: castle }).reason,
    "prestige"
  );
  eq(
    "a Prestige home is refused even for an email that already holds a free home",
    giveawayClaimDecision({ now: LATER, claimedCount: 10, emailAlreadyHasGiveaway: true, plot: castle }).reason,
    "prestige"
  );

  check(
    "every standard home on the map may still be claimed free while open",
    PLOTS.filter((p) => !p.prestige).every((p) =>
      giveawayClaimDecision({ now: LATER, claimedCount: 0, plot: p }).ok
    )
  );
  check(
    "a standard home named in the decision changes nothing",
    giveawayClaimDecision({ now: LATER, claimedCount: 3, plot: PLOT_BY_ID["barstow-1"] }).ok ===
      giveawayClaimDecision({ now: LATER, claimedCount: 3 }).ok
  );
}

// ---- One free home per email: an email that already holds
// a giveaway claim cannot take a second one while the
// giveaway is open. The refusal is its own reason, and the
// date and the cap still speak first: before opening, and
// once full, those are the answers everyone gets.
{
  const open = giveawayClaimDecision({ now: LATER, claimedCount: 10, emailAlreadyHasGiveaway: false });
  check("an email with no giveaway claim may claim while open", open.ok);

  const second = giveawayClaimDecision({ now: LATER, claimedCount: 10, emailAlreadyHasGiveaway: true });
  check("an email that already holds a giveaway claim is refused a second", !second.ok);
  eq("the refusal reason is already", second.reason, "already");

  eq(
    "before opening, before is still the answer, holder or not",
    giveawayClaimDecision({ now: BEFORE, claimedCount: 0, emailAlreadyHasGiveaway: true }).reason,
    "before"
  );
  eq(
    "once full, full is still the answer, holder or not",
    giveawayClaimDecision({ now: LATER, claimedCount: 100, emailAlreadyHasGiveaway: true }).reason,
    "full"
  );
  eq(
    "the flag defaults to no: a decision that never heard of it still opens",
    giveawayClaimDecision({ now: LATER, claimedCount: 3 }).ok,
    true
  );
}

// ---- The normal paid path is untouched by all of this: the
// giveaway rules only ever answer for giveaway claims, and a
// claim that does not ask for the giveaway is none of its
// business. These checks pin the shape the claims route relies
// on: the decision is a function of the date, the giveaway
// count, and the home's Prestige standing alone, never of
// the buyer.
{
  check(
    "the decision ignores the buyer: an email field changes nothing",
    giveawayClaimDecision({ now: LATER, claimedCount: 3 }).ok ===
      giveawayClaimDecision({ now: LATER, claimedCount: 3, email: "a@b.c" }).ok
  );
  check(
    "the decision reads the home only for its Prestige standing",
    giveawayClaimDecision({ now: LATER, claimedCount: 3, plot: PLOT_BY_ID["overlook-2"] }).reason ===
      "prestige" && giveawayClaimDecision({ now: LATER, claimedCount: 3, plot: PLOT_BY_ID["barstow-1"] }).ok
  );
  check(
    "paid claims never carry the marker",
    giveawayStoredFields({ plot: PLOT_BY_ID["barstow-1"], claimedCount: 0 }).giveaway === true &&
      countsTowardGiveawayCap({ giveaway: false, tier_price: 1 }) === false
  );
}

// ---- The giveaway sign, captured in the claim panel: the
// panel offers the field while the giveaway is open, and what
// the claim writes is the typed sign passed through the same
// cleaning and the same painter the rest of the village uses.
// A clean sign is written as typed; one mild word is starred
// and the sign still goes up; a hard trip (contact info, a
// banned word) is refused by the painter, never written.
{
  const sign = "Be kind, it travels.";
  eq("a clean giveaway sign passes the painter", publishedTextIssue(sign), null);
  eq("a clean giveaway sign is written as typed", cleanMessage(sign), sign);

  const mild = publishedTextIssue("damn good neighbours");
  check("one mild word is only borderline", Boolean(mild) && mild.mild === true);
  eq("a mild sign is starred and still written", cleanMessage("damn good neighbours"), "*** good neighbours");

  const contact = publishedTextIssue("call me at 555-123-4567");
  check("contact info on a sign is a hard trip", Boolean(contact) && contact.mild === false);
  const hard = publishedTextIssue("this sign is shit");
  check("a banned word on a sign is a hard trip", Boolean(hard) && hard.mild === false);

  eq("an empty sign writes no sign", cleanMessage(""), "");
  eq("a blank sign writes no sign", cleanMessage("   "), "");
}

console.log(`test-giveaway: all ${checks} checks passed`);
