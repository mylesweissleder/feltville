// Stripe Payment Links for the Feltville Home product, created 2026-11-30 in the
// The Higher Tide Stripe account (acct_16ggW3G12OOdyGAs).
// Product: Feltville Home (renamed from Feltville Plot 2026-12-01), prod_Vj812HTaasuup0.
// One link per price point. Each link sells the product at that price,
// quantity fixed at 1, and collects the buyer's email (the deed address).
// Prestige price points ($100, $250, $500, $1,000) added 2026-11-30, same product.
// The $7 price point added 2026-12-01, so a $3 home taken at the $5
// level (a $7 total) has a link of its own.
export const PAYMENT_LINKS = {
  1: "https://buy.stripe.com/fZu6oH5U42xh1T4eaT8g007",
  3: "https://buy.stripe.com/aFaeVd5U47RBapA8Qz8g008",
  5: "https://buy.stripe.com/5kQbJ182cefZ7doaYH8g009",
  7: "https://buy.stripe.com/4gMfZhfuEc7R9lwd6P8g00h",
  10: "https://buy.stripe.com/6oU4gzbeo5Jt1T45En8g00a",
  15: "https://buy.stripe.com/dRm9ATbeo3BlgNY4Aj8g00b",
  25: "https://buy.stripe.com/14AcN5gyI5Jt1T4gj18g00c",
  100: "https://buy.stripe.com/00w14n6Y86NxcxId6P8g00d",
  250: "https://buy.stripe.com/5kQ4gzeqA6NxeFQ5En8g00e",
  500: "https://buy.stripe.com/fZubJ1cisfk3fJU3wf8g00f",
  1000: "https://buy.stripe.com/28E7sL82c9ZJgNY0k38g00g",
};

export const PRICE_IDS = {
  1: "price_1UhfkzG12OOdyGAs4r4ITPUr",
  3: "price_1UhflWG12OOdyGAsLwRb3ZoC",
  5: "price_1UhfllG12OOdyGAsz6yJVf2m",
  7: "price_1Ui6iqG12OOdyGAsvRvTZ25F",
  10: "price_1UhflwG12OOdyGAsRnndrUya",
  15: "price_1Uhfm7G12OOdyGAsxFg7I8n8",
  25: "price_1UhfmIG12OOdyGAshJi5TIEz",
  100: "price_1Uhg2vG12OOdyGAsfOARgUdD",
  250: "price_1Uhg3HG12OOdyGAslI2fcqw0",
  500: "price_1Uhg3fG12OOdyGAsCWP6V36p",
  1000: "price_1Uhg48G12OOdyGAsiYRgx8IA",
};

export function checkoutUrlFor(price) {
  return PAYMENT_LINKS[price] || null;
}

// The pay step for a claim, as one honest shape: the Stripe link
// that exists for what this claim costs, and the amount that link
// actually charges. Payment Links exist per price point. A total
// with no link of its own falls back to the home's own price
// link. The amount reported is always the amount the link charges,
// never the total the panel wishes it charged: a button must not
// promise one price and take another.
export function payStepFor({ total, plotPrice } = {}) {
  const t = Number(total);
  if (Number.isFinite(t) && PAYMENT_LINKS[t]) return { url: PAYMENT_LINKS[t], amount: t };
  const p = Number(plotPrice);
  if (Number.isFinite(p) && PAYMENT_LINKS[p]) return { url: PAYMENT_LINKS[p], amount: p };
  return null;
}

// The words beside the pay step, and every one of them is true:
// the claim is saved under the email typed in the claim panel
// (not an email given later at Stripe), paying is its own step
// at Stripe and no payment is checked or taken on this site, the
// deed lives on this site, and the welcome letter carries the
// link to the home, not a deed. The last sentence is the unpaid
// release (lib/claimCaps.js): a claim whose payment never lands
// holds its home for 7 days, then the home opens again.
export const CHECKOUT_PLACEHOLDER_NOTE =
  "Paying is its own step, at Stripe, with the pay button. Your home is saved under the email you type in this panel. Your deed lives on this site, and your welcome letter carries the link to your home. If the payment never lands, the home opens up again after 7 days.";
