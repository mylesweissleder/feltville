// Unit checks for gifts: the pure rules in lib/gifts.js and the
// village data they stand on.
//
// Run with: node scripts/test-gifts.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { PLOTS, PLOT_BY_ID, RESIDENT_BY_PLOT } from "../lib/village.js";
import { checkoutUrlFor } from "../lib/checkout.js";
import {
  GIFT_PRICE,
  GIFT_STATUSES,
  GIFT_GIVER_LIMIT,
  GIFT_WAIT_MS,
  makeGiftToken,
  revealPathFor,
  giftBuilderPath,
  giftEligibility,
  giftClaimCheck,
  giftPriceForPlot,
  giftTierPrice,
  publicGift,
  isGiftReleased,
  isGiftWaiting,
  countOpenGifts,
  giftCapCheck,
} from "../lib/gifts.js";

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

// ---- The price and the pay link: the flat gift price is $5,
// paid by the giver through the existing $5 Stripe Payment Link.
// Plots above $5 gift at their own price instead; that branch is
// checked in full at the end of this file.
eq("gift price is the full tier price", GIFT_PRICE, 5);
check("a $5 payment link exists for the giver", typeof checkoutUrlFor(GIFT_PRICE) === "string");
check("gift statuses are bought then claimed", GIFT_STATUSES.join(",") === "bought,claimed");

// ---- Tokens: 24 url safe characters, and different every time.
{
  const a = makeGiftToken();
  const b = makeGiftToken();
  eq("token is 24 chars", a.length, 24);
  check("token is url safe", /^[A-Za-z0-9_-]+$/.test(a));
  check("tokens differ", a !== b);
  eq("reveal path shape", revealPathFor("tok123"), "/gift/tok123");
  eq(
    "builder path carries token and plot",
    giftBuilderPath({ token: "tok123", plot_id: "downtown-1" }),
    "/?gift=tok123&plot=downtown-1"
  );
}

// ---- One gift per plot: the eligibility gates, in order. A
// seeded plot and a claimed plot are simply gone; an unclaimed
// gift means the plot is already spoken for.
{
  check(
    "an open plot can be gifted",
    giftEligibility({ isSeeded: false, isClaimed: false, hasUnclaimedGift: false }).ok
  );
  eq(
    "a seeded plot cannot be gifted",
    giftEligibility({ isSeeded: true, isClaimed: false, hasUnclaimedGift: false }).reason,
    "seeded"
  );
  eq(
    "a claimed plot cannot be gifted",
    giftEligibility({ isSeeded: false, isClaimed: true, hasUnclaimedGift: false }).reason,
    "claimed"
  );
  eq(
    "a plot with an unclaimed gift cannot be gifted again",
    giftEligibility({ isSeeded: false, isClaimed: false, hasUnclaimedGift: true }).reason,
    "gifted"
  );
  eq(
    "seeded is reported before gifted",
    giftEligibility({ isSeeded: true, isClaimed: false, hasUnclaimedGift: true }).reason,
    "seeded"
  );
  // Against the real village: every seeded plot refuses, and the
  // open plots are exactly the ones a giver can pick.
  let openCount = 0;
  for (const p of PLOTS) {
    const seeded = Boolean(RESIDENT_BY_PLOT[p.id]);
    const check2 = giftEligibility({ isSeeded: seeded, isClaimed: false, hasUnclaimedGift: false });
    if (seeded) check(`seeded plot ${p.id} refuses a gift`, !check2.ok);
    else {
      check(`open plot ${p.id} accepts a gift`, check2.ok);
      openCount++;
    }
  }
  check("the village has open plots to gift", openCount > 0);
}

// ---- The recipient claim check: the token must find a real gift,
// for this exact plot, still waiting. A passing check is what lets
// the claim be written under the recipient's email at the gift's
// stored price tier (giftTierPrice, checked below).
{
  const gift = { id: 1, plot_id: "downtown-1", status: "bought", giver_name: "Sam" };
  check("a waiting gift for this plot passes", giftClaimCheck({ gift, plotId: "downtown-1" }).ok);
  eq("no gift is not found", giftClaimCheck({ gift: null, plotId: "downtown-1" }).reason, "not-found");
  eq(
    "a gift for another plot is the wrong plot",
    giftClaimCheck({ gift, plotId: "harbour-2" }).reason,
    "wrong-plot"
  );
  eq(
    "a claimed gift cannot claim again",
    giftClaimCheck({ gift: { ...gift, status: "claimed" }, plotId: "downtown-1" }).reason,
    "already-claimed"
  );
  eq(
    "wrong plot is reported before already claimed",
    giftClaimCheck({ gift: { ...gift, status: "claimed" }, plotId: "harbour-2" }).reason,
    "wrong-plot"
  );
}

// ---- The public shape: what the reveal page and the arrival
// banner may see. No email, no token, ever.
{
  const row = {
    id: 7,
    plot_id: PLOTS.find((p) => !RESIDENT_BY_PLOT[p.id]).id,
    giver_email: "giver@example.com",
    giver_name: "Sam",
    token: "sekret-token-value",
    status: "bought",
  };
  const pub = publicGift(row, PLOT_BY_ID[row.plot_id]);
  eq("public gift keeps the plot", pub.plot_id, row.plot_id);
  eq("public gift keeps the giver name", pub.giver_name, "Sam");
  eq("public gift keeps the status", pub.status, "bought");
  check("public gift has an address", typeof pub.address === "string" && pub.address.length > 0);
  check("public gift never carries an email", !("giver_email" in pub) && !("email" in pub));
  check("public gift never carries the token", !("token" in pub));
  check("public gift never carries the giver email value", !JSON.stringify(pub).includes("giver@example.com"));
  eq("a missing gift stays missing", publicGift(null, null), null);
  eq(
    "a nameless giver reads as a friend",
    publicGift({ ...row, giver_name: "" }, PLOT_BY_ID[row.plot_id]).giver_name,
    "A friend"
  );
}

// ---- Gift price eligibility: the flat $5 covers plots priced $5
// and under. Above $5 the gift costs the plot's own price, so a
// Prestige home can never be gifted for $5. The recipient's claim
// then takes its tier from the price stored on the gift row.
{
  eq("a $1 plot gifts at the flat price", giftPriceForPlot({ price: 1 }), 5);
  eq("a $3 plot gifts at the flat price", giftPriceForPlot({ price: 3 }), 5);
  eq("a $5 plot gifts at the flat price", giftPriceForPlot({ price: 5 }), 5);
  eq("a $10 plot gifts at its own price", giftPriceForPlot({ price: 10 }), 10);
  eq("a $15 plot gifts at its own price", giftPriceForPlot({ price: 15 }), 15);
  eq("a $25 plot gifts at its own price", giftPriceForPlot({ price: 25 }), 25);
  eq("a $100 plot gifts at its own price", giftPriceForPlot({ price: 100 }), 100);
  eq("a $250 plot gifts at its own price", giftPriceForPlot({ price: 250 }), 250);
  eq("a $500 plot gifts at its own price", giftPriceForPlot({ price: 500 }), 500);
  eq("the Castle gifts at its own price", giftPriceForPlot({ price: 1000 }), 1000);
  eq("a missing plot falls back to the flat price", giftPriceForPlot(null), GIFT_PRICE);
  // Against the real village: every plot's gift price is the rule
  // applied to its own price, and every gift price has a live
  // Stripe Payment Link, because plot prices are the link prices.
  for (const p of PLOTS) {
    eq(`plot ${p.id} gift price follows its price`, giftPriceForPlot(p), Math.max(GIFT_PRICE, p.price));
    check(
      `plot ${p.id} gift price has a payment link`,
      typeof checkoutUrlFor(giftPriceForPlot(p)) === "string"
    );
    if (p.prestige) {
      eq(`prestige plot ${p.id} gifts at its prestige price`, giftPriceForPlot(p), p.price);
    }
  }
  // The stored price is the claim tier. Rows written before the
  // price column existed carry no price and derive the flat $5
  // they were made under.
  eq("a flat gift claims at tier $5", giftTierPrice({ price: 5 }), 5);
  eq("a $10 gift claims at tier $10", giftTierPrice({ price: 10 }), 10);
  eq("a $25 gift claims at tier $25", giftTierPrice({ price: 25 }), 25);
  eq("a Prestige gift keeps its tier", giftTierPrice({ price: 1000 }), 1000);
  eq("a gift with no stored price derives the flat price", giftTierPrice({}), GIFT_PRICE);
  eq("a gift with a null price derives the flat price", giftTierPrice({ price: null }), GIFT_PRICE);
  eq("a missing gift derives the flat price", giftTierPrice(null), GIFT_PRICE);
}

// ---- The 7 day wait and the release: a gift nobody
// claims in a week lets go of its home. A claimed gift is
// immune forever, and a released gift's token stops
// claiming, with its own refusal reason.
{
  const HOUR_MS = 3600 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  const NOW = 1765000000 * 1000; // a fixed moment, so the checks never age
  const iso = (ms) => new Date(ms).toISOString();
  const waiting = (over = {}) => ({
    id: 1,
    plot_id: "downtown-1",
    status: "bought",
    giver_name: "Sam",
    created_at: iso(NOW - HOUR_MS),
    released_at: null,
    ...over,
  });

  eq("a gift waits 7 days", GIFT_WAIT_MS, 7 * DAY_MS);
  check("a fresh gift is waiting", isGiftWaiting(waiting(), NOW));
  check("a fresh gift is not released", !isGiftReleased(waiting(), NOW));
  check("a gift at 6 days is still waiting", isGiftWaiting(waiting({ created_at: iso(NOW - 6 * DAY_MS) }), NOW));
  check(
    "a gift one tick inside 7 days is still waiting",
    isGiftWaiting(waiting({ created_at: iso(NOW - GIFT_WAIT_MS + 1) }), NOW)
  );
  check("a gift at 7 days is released", isGiftReleased(waiting({ created_at: iso(NOW - 7 * DAY_MS) }), NOW));
  check("a gift at 7 days is no longer waiting", !isGiftWaiting(waiting({ created_at: iso(NOW - 7 * DAY_MS) }), NOW));
  check(
    "a stamped gift is released whatever its age",
    isGiftReleased(waiting({ released_at: iso(NOW - HOUR_MS) }), NOW)
  );
  check(
    "a claimed gift is never released, however old",
    !isGiftReleased(waiting({ status: "claimed", created_at: iso(NOW - 90 * DAY_MS) }), NOW)
  );
  check("a claimed gift is not waiting either, it is done", !isGiftWaiting(waiting({ status: "claimed" }), NOW));
  check("a gift with no creation moment cannot be aged out", !isGiftReleased({ status: "bought" }, NOW));
  check("no gift is not released", !isGiftReleased(null, NOW));

  // The claim check: a released token is refused as
  // released, never as claimed, and a claimed gift keeps
  // its own answer.
  check(
    "a waiting gift still passes the claim check",
    giftClaimCheck({ gift: waiting(), plotId: "downtown-1", now: NOW }).ok
  );
  eq(
    "a stale gift's token is refused as released",
    giftClaimCheck({ gift: waiting({ created_at: iso(NOW - 8 * DAY_MS) }), plotId: "downtown-1", now: NOW }).reason,
    "released"
  );
  eq(
    "a stamped gift's token is refused as released",
    giftClaimCheck({ gift: waiting({ released_at: iso(NOW - HOUR_MS) }), plotId: "downtown-1", now: NOW }).reason,
    "released"
  );
  eq(
    "a claimed gift still reads already claimed, not released",
    giftClaimCheck({
      gift: waiting({ status: "claimed", created_at: iso(NOW - 90 * DAY_MS) }),
      plotId: "downtown-1",
      now: NOW,
    }).reason,
    "already-claimed"
  );
  eq(
    "wrong plot is still reported before released",
    giftClaimCheck({ gift: waiting({ created_at: iso(NOW - 8 * DAY_MS) }), plotId: "harbour-2", now: NOW }).reason,
    "wrong-plot"
  );

  // The public shape never presents a released gift as
  // still holding its home. (publicGift reads the clock
  // itself, so these two rows are dated from the real now.)
  eq(
    "a released gift reads released in public",
    publicGift(waiting({ created_at: new Date(Date.now() - 30 * DAY_MS).toISOString() }), PLOT_BY_ID["downtown-1"]).status,
    "released"
  );
  eq(
    "a waiting gift still reads bought in public",
    publicGift(waiting({ created_at: new Date(Date.now() - HOUR_MS).toISOString() }), PLOT_BY_ID["downtown-1"]).status,
    "bought"
  );

  // The giver cap: at most 10 gifts waiting at once.
  // Claimed and released gifts stop counting.
  eq("one giver can have at most 10 gifts waiting", GIFT_GIVER_LIMIT, 10);
  const nineOpen = Array.from({ length: 9 }, (_, i) => waiting({ id: i + 1 }));
  eq("9 waiting gifts count as 9", countOpenGifts(nineOpen, NOW), 9);
  check("the 10th gift is allowed (9 waiting)", giftCapCheck({ openCount: countOpenGifts(nineOpen, NOW) }).ok);
  const tenOpen = [...nineOpen, waiting({ id: 10 })];
  eq("10 waiting gifts count as 10", countOpenGifts(tenOpen, NOW), 10);
  const eleventh = giftCapCheck({ openCount: countOpenGifts(tenOpen, NOW) });
  check("the 11th gift is refused (10 waiting)", !eleventh.ok);
  eq("the refusal reason is the cap", eleventh.reason, "cap");
  const mixedBag = [
    ...nineOpen,
    waiting({ id: 20, status: "claimed", created_at: iso(NOW - 2 * DAY_MS) }),
    waiting({ id: 21, created_at: iso(NOW - 30 * DAY_MS) }), // released by age
    waiting({ id: 22, released_at: iso(NOW - HOUR_MS) }), // released by stamp
  ];
  eq("claimed and released gifts stop counting toward the cap", countOpenGifts(mixedBag, NOW), 9);
  check("so a giver with 9 waiting plus history may give again", giftCapCheck({ openCount: countOpenGifts(mixedBag, NOW) }).ok);
  eq("a non array counts as zero open gifts", countOpenGifts(null, NOW), 0);
}

console.log(`test-gifts: all ${checks} checks passed`);
