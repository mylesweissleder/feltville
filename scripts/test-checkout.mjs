// Unit checks for the pay step (lib/checkout.js): the Stripe
// link a claim is offered, the amount that link charges, and
// the note that stands beside it. The stranger pass caught the
// panel printing the checkout address as raw text and a note
// that said two false things (the home is saved under the
// email you pay with; your deed comes by email). These checks
// pin the honest shape: a real link, an amount that is the
// amount the link charges, and a note that tells the truth.
//
// Run with: node scripts/test-checkout.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { PAYMENT_LINKS, PRICE_IDS, checkoutUrlFor, payStepFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout.js";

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

// ---- The links themselves: one per price point, and the
// amount in the key is the amount the link sells at. Since
// the $5 floor (2026-12-02), the price points are the home
// prices themselves: $5 and up. The $1, $3, and $7 links are
// gone from the table: no home is priced under $5, and the
// $7 total the level add-on used to charge no longer exists.
{
  for (const [price, url] of Object.entries(PAYMENT_LINKS)) {
    check(`the $${price} link is a Stripe address`, String(url).startsWith("https://buy.stripe.com/"));
    eq(`checkoutUrlFor reads the $${price} link back`, checkoutUrlFor(Number(price)), url);
    eq(`the $${price} price id rides beside its link`, typeof PRICE_IDS[price], "string");
  }
  eq("the link table starts at the $5 floor", Math.min(...Object.keys(PAYMENT_LINKS).map(Number)), 5);
  eq("there is no $1 link anymore", checkoutUrlFor(1), null);
  eq("there is no $3 link anymore", checkoutUrlFor(3), null);
  eq("there is no $7 link anymore", checkoutUrlFor(7), null);
  eq("there is no $1 price id anymore", PRICE_IDS[1], undefined);
  eq("there is no $3 price id anymore", PRICE_IDS[3], undefined);
  eq("there is no $7 price id anymore", PRICE_IDS[7], undefined);
  eq("a price with no link reads null", checkoutUrlFor(2), null);
  eq("a nonsense price reads null", checkoutUrlFor("abc"), null);
}

// ---- The pay step: the link for the home's own price, and
// the amount that link charges. A claim costs its home's
// price, full stop: the step takes the home's price and
// nothing else, so no total from the old add-on world can
// be offered or charged.
{
  const plain = payStepFor(5);
  eq("a $5 home pays at the $5 link", plain.url, PAYMENT_LINKS[5]);
  eq("and the amount is $5", plain.amount, 5);

  const street = payStepFor(25);
  eq("a $25 home pays at the $25 link", street.url, PAYMENT_LINKS[25]);
  eq("and the amount is $25", street.amount, 25);

  const castle = payStepFor(1000);
  eq("the Castle pays at the $1,000 link", castle.url, PAYMENT_LINKS[1000]);
  eq("and the amount is $1,000", castle.amount, 1000);

  eq("a $1 price has no pay step anymore", payStepFor(1), null);
  eq("a $3 price has no pay step anymore", payStepFor(3), null);
  eq("a $7 total has no pay step anymore", payStepFor(7), null);
  eq("a free home has no pay step", payStepFor(0), null);
  eq("no price at all has no pay step", payStepFor(), null);
  eq("a nonsense price has no pay step", payStepFor("abc"), null);
}

// ---- The note beside the pay step: every word true. The
// claim is saved under the email typed in the panel; paying
// is its own step at Stripe; the deed lives on the site; the
// welcome letter carries the link to the home.
{
  excludes("the note never says the pay email saves the home", CHECKOUT_PLACEHOLDER_NOTE, "email you pay with");
  excludes("the note never promises a deed by email", CHECKOUT_PLACEHOLDER_NOTE, "deed comes by email");
  includes("the note names the panel email as the saving one", CHECKOUT_PLACEHOLDER_NOTE, "email you type in this panel");
  includes("the note puts paying at Stripe as its own step", CHECKOUT_PLACEHOLDER_NOTE, "its own step, at Stripe");
  includes("the note keeps the deed on the site", CHECKOUT_PLACEHOLDER_NOTE, "Your deed lives on this site");
  includes(
    "the note says the welcome letter carries the home link",
    CHECKOUT_PLACEHOLDER_NOTE,
    "your welcome letter carries the link to your home"
  );
  includes(
    "the note tells the unpaid release truth",
    CHECKOUT_PLACEHOLDER_NOTE,
    "If the payment never lands, the home opens up again after 7 days."
  );
  excludes("the note has no em dash", CHECKOUT_PLACEHOLDER_NOTE, "—");
}

console.log(`test-checkout: all ${checks} checks passed`);
