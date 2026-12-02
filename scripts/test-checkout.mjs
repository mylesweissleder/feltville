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

import { PAYMENT_LINKS, checkoutUrlFor, payStepFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout.js";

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
// amount in the key is the amount the link sells at.
{
  for (const [price, url] of Object.entries(PAYMENT_LINKS)) {
    check(`the $${price} link is a Stripe address`, String(url).startsWith("https://buy.stripe.com/"));
    eq(`checkoutUrlFor reads the $${price} link back`, checkoutUrlFor(Number(price)), url);
  }
  eq("a price with no link reads null", checkoutUrlFor(7), null);
  eq("a nonsense price reads null", checkoutUrlFor("abc"), null);
}

// ---- The pay step: the link for what the claim costs, and
// the amount that link charges. A total with no link of its
// own falls back to the home's own price link, and the amount
// follows the link, never the wished for total: a $3 home at
// the $5 level totals $7, there is no $7 link, so the step
// offers the $3 link and says $3.
{
  const plain = payStepFor({ total: 5, plotPrice: 5 });
  eq("a $5 claim pays at the $5 link", plain.url, PAYMENT_LINKS[5]);
  eq("and the amount is $5", plain.amount, 5);

  const cheap = payStepFor({ total: 1, plotPrice: 1 });
  eq("a $1 claim pays at the $1 link", cheap.url, PAYMENT_LINKS[1]);
  eq("and the amount is $1", cheap.amount, 1);

  const castle = payStepFor({ total: 1000, plotPrice: 1000 });
  eq("the Castle pays at the $1,000 link", castle.url, PAYMENT_LINKS[1000]);
  eq("and the amount is $1,000", castle.amount, 1000);

  const upgraded = payStepFor({ total: 7, plotPrice: 3 });
  eq("a $7 total falls back to the home's $3 link", upgraded.url, PAYMENT_LINKS[3]);
  eq("and the amount is what that link charges", upgraded.amount, 3);

  const upgradedFive = payStepFor({ total: 5, plotPrice: 1 });
  eq("a $1 home at the $5 level totals $5 and has its link", upgradedFive.url, PAYMENT_LINKS[5]);
  eq("and the amount is $5", upgradedFive.amount, 5);

  eq("a free claim has no pay step", payStepFor({ total: 0, plotPrice: 0 }), null);
  eq("no facts at all has no pay step", payStepFor({}), null);
  eq("a nonsense total has no pay step", payStepFor({ total: "abc", plotPrice: "xyz" }), null);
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
  excludes("the note has no em dash", CHECKOUT_PLACEHOLDER_NOTE, "—");
}

console.log(`test-checkout: all ${checks} checks passed`);
