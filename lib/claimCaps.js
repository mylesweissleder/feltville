// Claim caps and the unpaid release: the guardrails that
// keep one person, or one connection, from quietly taking
// the whole village, and that give a home back when its
// payment never lands.
//
// Why these exist: the claims register used to write a
// claim at confirm and hold the home forever, paid or not.
// Nothing stopped one email from claiming every open home
// in an afternoon, and an 'awaiting' claim whose payment
// never arrived squatted its home for good. The caps bound
// how much one email and one connection can hold at once,
// and the release rule ends an unpaid claim's hold after
// 7 days: the row is marked 'released' (never deleted),
// the home opens again, and every reader that counts a
// claim as occupying a home stops counting it.
//
// The release is lazy, the way block holds expire: no
// cron, no sweeper job. The sweep below runs inside the
// requests that compute occupancy (the claims reads and
// writes, the holds and gifts gates, payment
// reconciliation), and the pure rules treat a stale
// 'awaiting' row as released even before any sweep has
// marked it, so no reader can be fooled by a row the
// sweep has not reached yet.
//
// Paid claims and 'not_required' claims (founding
// giveaway homes, gift recipients) are exempt forever:
// the release only ever ends a paid path claim still
// waiting on its payment.
//
// The pure rules at the top have no imports, so
// scripts/test-claim-caps.mjs can exercise them directly.
// The register helpers below take the Neon sql client and
// are server only.

export const CLAIM_EMAIL_LIMIT = 10;
export const CLAIM_IP_LIMIT = 20;
export const CLAIM_IP_WINDOW_MS = 3600 * 1000;
export const UNPAID_RELEASE_MS = 7 * 24 * 3600 * 1000;

function nowMsOf(now) {
  if (now instanceof Date) return now.getTime();
  const n = Number(now);
  return Number.isFinite(n) ? n : Date.now();
}

function createdMsOf(claim) {
  if (!claim || !claim.created_at) return NaN;
  return new Date(claim.created_at).getTime();
}

// The payment state a claim effectively stands in right
// now. A stored 'released' is released. A stored
// 'awaiting' whose 7 days have run out is released too,
// whether or not a sweep has marked the row yet. Every
// other stored state reads as itself; a row with no state
// at all reads 'awaiting', the column's own default.
export function effectivePaymentStatus(claim, now = Date.now()) {
  const status = (claim && claim.payment_status) || "awaiting";
  if (status === "released") return "released";
  if (status === "awaiting") {
    const created = createdMsOf(claim);
    if (Number.isFinite(created) && nowMsOf(now) - created >= UNPAID_RELEASE_MS) {
      return "released";
    }
  }
  return status;
}

export function isClaimReleased(claim, now = Date.now()) {
  return effectivePaymentStatus(claim, now) === "released";
}

// Does this claim hold its home right now? Everything
// that is not released occupies: paid, awaiting inside
// its 7 days, and not_required, forever.
export function claimOccupiesHome(claim, now = Date.now()) {
  if (!claim) return false;
  return !isClaimReleased(claim, now);
}

// Does this claim count against its email's live claim
// cap? Live means not released: paid, awaiting, and
// not_required all count, and a released claim stops
// counting the moment it lets go.
export function countsTowardClaimCap(claim, now = Date.now()) {
  return claimOccupiesHome(claim, now);
}

export function countLiveClaims(rows, now = Date.now()) {
  return (Array.isArray(rows) ? rows : []).filter((r) => countsTowardClaimCap(r, now)).length;
}

// The per email cap decision for a new claim. liveCount is
// the email's live claims in the register (rows filtered
// by countsTowardClaimCap). The route maps a refusal onto
// the plain copy; the rule itself stays words free.
export function claimEmailCapDecision({ liveCount, limit = CLAIM_EMAIL_LIMIT }) {
  if ((Number(liveCount) || 0) >= limit) return { allow: false, reason: "email-cap" };
  return { allow: true, reason: null };
}

// The per connection throttle decision for a new claim.
// ipCount is the connection's claim writes in the last
// hour, or null when the request carried no source
// address to count, in which case the throttle stays
// silent, the same posture as the preview caps.
export function claimIpCapDecision({ ipCount, limit = CLAIM_IP_LIMIT }) {
  if (ipCount === null || ipCount === undefined) return { allow: true, reason: null };
  if ((Number(ipCount) || 0) >= limit) return { allow: false, reason: "ip-cap" };
  return { allow: true, reason: null };
}

// ----------------------------------------------------------------
// Register helpers. These take the Neon sql client from
// lib/db.js.

// The lazy release sweep: mark every paid path claim
// whose 7 days ran out as 'released'. The status guard
// means only 'awaiting' rows ever move: paid and
// not_required rows are untouchable here, and a row
// already released is never written twice. Returns how
// many rows this sweep released.
export async function releaseStaleUnpaidClaims(sql, now = new Date()) {
  const cutoff = new Date(nowMsOf(now) - UNPAID_RELEASE_MS).toISOString();
  const rows = await sql`
    UPDATE claims
    SET payment_status = 'released'
    WHERE payment_status = 'awaiting' AND created_at <= ${cutoff}
    RETURNING id
  `;
  return rows.length;
}

// One email's live claim count, read for the cap check:
// the register rows for the email, counted by the pure
// rule, so a stale row the sweep has not reached still
// does not count.
export async function countLiveClaimsForEmail(sql, email, now = Date.now()) {
  const rows = await sql`
    SELECT payment_status, created_at
    FROM claims
    WHERE lower(email) = ${email}
  `;
  return countLiveClaims(rows, now);
}

// The connection's claim writes in the last hour, counted
// off the claims rows themselves (each write stores its
// source_ip, the way render rows do for the preview
// caps). Null when the request carried no source address.
export async function countClaimWritesForIp(sql, sourceIp) {
  if (!sourceIp) return null;
  const rows = await sql`
    SELECT count(*)::int AS n
    FROM claims
    WHERE source_ip = ${sourceIp}
      AND created_at > now() - interval '1 hour'
  `;
  return rows[0]?.n || 0;
}
