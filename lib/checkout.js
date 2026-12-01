// Stripe Payment Links for Feltville Plot, created 2026-11-30 in the
// The Higher Tide Stripe account (acct_16ggW3G12OOdyGAs).
// Product: Feltville Plot, prod_Vj812HTaasuup0.
// One link per price point. Each link sells the product at that price,
// quantity fixed at 1, and collects the buyer's email (the deed address).
// Prestige price points ($100, $250, $500, $1,000) still need links.
export const PAYMENT_LINKS = {
  1: "https://buy.stripe.com/fZu6oH5U42xh1T4eaT8g007",
  3: "https://buy.stripe.com/aFaeVd5U47RBapA8Qz8g008",
  5: "https://buy.stripe.com/5kQbJ182cefZ7doaYH8g009",
  10: "https://buy.stripe.com/6oU4gzbeo5Jt1T45En8g00a",
  15: "https://buy.stripe.com/dRm9ATbeo3BlgNY4Aj8g00b",
  25: "https://buy.stripe.com/14AcN5gyI5Jt1T4gj18g00c",
};

export const PRICE_IDS = {
  1: "price_1UhfkzG12OOdyGAs4r4ITPUr",
  3: "price_1UhflWG12OOdyGAsLwRb3ZoC",
  5: "price_1UhfllG12OOdyGAsz6yJVf2m",
  10: "price_1UhflwG12OOdyGAsRnndrUya",
  15: "price_1Uhfm7G12OOdyGAsxFg7I8n8",
  25: "price_1UhfmIG12OOdyGAshJi5TIEz",
};

export function checkoutUrlFor(price) {
  return PAYMENT_LINKS[price] || null;
}

export const CHECKOUT_PLACEHOLDER_NOTE =
  "Checkout opens Stripe in a new step. Your plot is recorded against the email you pay with, and your deed follows by email.";
