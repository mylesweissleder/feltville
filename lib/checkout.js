// Stripe Payment Links for the Feltville Home product, created 2026-11-30 in the
// The Higher Tide Stripe account (acct_16ggW3G12OOdyGAs).
// Product: Feltville Home (renamed from Feltville Plot 2026-12-01), prod_Vj812HTaasuup0.
// One link per price point. Each link sells the product at that price,
// quantity fixed at 1, and collects the buyer's email (the deed address).
// Prestige price points ($100, $250, $500, $1,000) added 2026-11-30, same product.
// The $5 floor (ruled 2026-12-02): every home starts at $5, so the
// $1 and $3 links have no home left to sell, and the $7 link, which
// existed only for the old level add-on total, has no total left to
// charge. All three stopped being referenced the night the floor
// landed; the links themselves still exist in Stripe, unused.
export const PAYMENT_LINKS = {
  5: "https://buy.stripe.com/5kQbJ182cefZ7doaYH8g009",
  10: "https://buy.stripe.com/6oU4gzbeo5Jt1T45En8g00a",
  15: "https://buy.stripe.com/dRm9ATbeo3BlgNY4Aj8g00b",
  25: "https://buy.stripe.com/14AcN5gyI5Jt1T4gj18g00c",
  100: "https://buy.stripe.com/00w14n6Y86NxcxId6P8g00d",
  250: "https://buy.stripe.com/5kQ4gzeqA6NxeFQ5En8g00e",
  500: "https://buy.stripe.com/fZubJ1cisfk3fJU3wf8g00f",
  1000: "https://buy.stripe.com/28E7sL82c9ZJgNY0k38g00g",
};

export const PRICE_IDS = {
  5: "price_1UhfllG12OOdyGAsz6yJVf2m",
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

// The pay step for a home, as one honest shape: the Stripe link
// for the home's own price, and the amount that link charges.
// Since the $5 floor, a claim costs its home's price, full stop:
// there is no level add-on and no other total a panel could wish
// for, so the step takes the home's price and nothing else. The
// amount reported is always the amount the link charges, never a
// number the panel made up: a button must not promise one price
// and take another. Null when the price names no link (a free
// home, a nonsense price): such a claim has no pay step.
export function payStepFor(plotPrice) {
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
