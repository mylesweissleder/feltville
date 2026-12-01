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
  makeGiftToken,
  revealPathFor,
  giftBuilderPath,
  giftEligibility,
  giftClaimCheck,
  giftPriceForPlot,
  giftTierPrice,
  publicGift,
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

console.log(`test-gifts: all ${checks} checks passed`);
