// Stripe Payment Links for Feltville Plot, created 2026-11-30 in the
// The Higher Tide Stripe account (acct_16ggW3G12OOdyGAs).
// Product: Feltville Plot, prod_Vj812HTaasuup0.
// One link per price point. Each link sells the product at that price,
// quantity fixed at 1, and collects the buyer's email (the deed address).
// Prestige price points ($100, $250, $500, $1,000) added 2026-11-30, same product.
export const PAYMENT_LINKS = {
  1: "https://buy.stripe.com/fZu6oH5U42xh1T4eaT8g007",
  3: "https://buy.stripe.com/aFaeVd5U47RBapA8Qz8g008",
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
  1: "price_1UhfkzG12OOdyGAs4r4ITPUr",
  3: "price_1UhflWG12OOdyGAsLwRb3ZoC",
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

export const CHECKOUT_PLACEHOLDER_NOTE =
  "Checkout opens Stripe in a new step. Your plot is recorded against the email you pay with, and your deed follows by email.";
