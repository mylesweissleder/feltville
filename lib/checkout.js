// PLACEHOLDER: Stripe Payment Links are not connected yet.
// The Stripe connector needs reauthorization before real Payment Links
// can be created for the plot tiers. Until then every value here is
// null, the claim flow shows a clearly marked placeholder, and no
// charge of any kind is made.
//
// When the links exist, fill in one Payment Link URL per price point:
// export const PAYMENT_LINKS = {
//   1: "https://buy.stripe.com/...",
//   3: "https://buy.stripe.com/...",
//   5: "https://buy.stripe.com/...",
//   10: "https://buy.stripe.com/...",
//   15: "https://buy.stripe.com/...",
//   25: "https://buy.stripe.com/...",
// };
export const PAYMENT_LINKS = {
  1: null,
  3: null,
  5: null,
  10: null,
  15: null,
  25: null,
};

export function checkoutUrlFor(price) {
  return PAYMENT_LINKS[price] || null;
}

export const CHECKOUT_PLACEHOLDER_NOTE =
  "Payments are not live yet. This is a placeholder checkout step, no card is taken and no charge is made. Claiming here reserves nothing until payments open.";
