// The terms of record: one version string for the Terms
// page and for the claim register, so a claim can always be
// tied to the exact words its resident agreed to.
//
// A claim is an active agreement (Myles, 2026-12-07): the
// Builder's claim panel carries a checkbox, the claim does
// not save until it is ticked, the server refuses a claim
// without it, and the register keeps the moment and the
// version on the claim row itself (claims.terms_accepted_at,
// claims.terms_version). Bump the version whenever the Terms
// page changes in substance, and set the page's "Last
// updated" line to the same date.

export const TERMS_VERSION = "2026-12-07";

// The gate, pure so the suites can hold it: a claim body
// either carries an explicit agreement or it does not save.
export function termsAcceptanceIssue(body) {
  if (body && body.termsAccepted === true) return null;
  return "Tick the box to agree to the Terms and Privacy Policy, so we can save your claim.";
}
