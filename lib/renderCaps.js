// Render caps: the guardrails on free previews and on the extra
// proofs the workshop grants by hand.
//
// Why these exist: a puppet render costs real money (about six
// cents of provider spend each) and the one free preview per email
// rule used to live only in the browser. Anyone calling the
// renders API directly could farm paid previews for any email,
// forever. These caps are the server side of that rule.
//
// The caps bind free previews only: renders with no claim. A
// render attached to a claim is a paying resident's puppet, and
// its re-rolls are governed by the approve route's tier limits
// instead. The per IP cap is a backstop for the per email one, so
// rotating emails from one connection still runs out.
//
// The admin cap (audit item 9) bounds the other uncapped spend:
// the extra proofs the workshop grants past a resident's tier
// limit, handed out through the renders PATCH route. Ten per
// render row, and every grant is logged by the route.
//
// The pure rules at the top have no imports, so
// scripts/test-render-caps.mjs can exercise them directly. The
// routes do the counting in SQL and hand the counts here.

export const PREVIEW_EMAIL_LIMIT = 3;
export const PREVIEW_IP_LIMIT = 10;
export const ADMIN_REROLL_LIMIT = 10;

// Does this renders row count against the free preview email cap?
// Two kinds of rows never count. Claim renders are exempt (paying
// residents, see above). And a row whose provider call failed
// outright never counts: provider_error is set on the row when
// generation answered with an error or the call threw, and an
// outage must never lock a real person out of their preview.
export function countsTowardPreviewEmailCap(row) {
  if (!row) return false;
  if (row.claim_id !== null && row.claim_id !== undefined) return false;
  if (row.provider_error) return false;
  return true;
}

// The pure cap decision for a new no-claim render. emailCount is
// the email's counted previews in the last 24 hours (rows filtered
// by countsTowardPreviewEmailCap). ipCount is the connection's
// no-claim renders in the last hour, or null when the request
// carried no source address to count, in which case the backstop
// stays silent. The email reason is reported first: it is the
// answer the person at that email needs.
export function previewCapDecision({
  emailCount,
  ipCount,
  emailLimit = PREVIEW_EMAIL_LIMIT,
  ipLimit = PREVIEW_IP_LIMIT,
}) {
  if (Number(emailCount) >= emailLimit) return { allow: false, reason: "email" };
  if (ipCount !== null && ipCount !== undefined && Number(ipCount) >= ipLimit) {
    return { allow: false, reason: "ip" };
  }
  return { allow: true, reason: null };
}

// May the workshop grant one more admin proof on this render row?
// adminRerolls is the row's running count of admin granted proofs.
export function adminRerollDecision({ adminRerolls, limit = ADMIN_REROLL_LIMIT }) {
  const used = Number(adminRerolls) || 0;
  if (used >= limit) return { allow: false, adminRerolls: used };
  return { allow: true, adminRerolls: used };
}
