// Payments: the Stripe webhook gate, and the matching that
// ties a payment to the home it paid for.
//
// The honest problem this module is built around: the ten
// Stripe Payment Links are generic per price. A completed
// checkout carries no plot id, no claim id, nothing that
// names a home. All a payment proves is that an email paid
// an amount at a time. So a claim is marked paid only when
// exactly one awaiting claim fits that email, that amount,
// and a sane window around that time. When none fits, or
// more than one fits, the payment is recorded and left for
// a human to reconcile by hand: the machine never guesses
// with someone's home.
//
// The vocabulary on a claim (claims.payment_status):
// - 'awaiting': a paid path claim, saved at confirm, whose
//   payment has not been matched yet. The deed keeps its
//   pay button; the home is lived in but not yet paid for.
// - 'paid': a completed Stripe payment matched this claim.
// - 'not_required': no payment is expected from the claimer:
//   founding giveaway claims, and gift recipients (the
//   giver's payment is the gift flow's own business and is
//   not tracked here).
// A fourth state lives outside this gate's vocabulary:
// 'released', written by the unpaid release in
// lib/claimCaps.js when an 'awaiting' claim's 7 days run
// out. The matcher never sees one: it only ever reads
// 'awaiting' and 'paid' rows, the sweep below runs before
// every matching pass, and isPaidPathClaim refuses any
// status but 'awaiting'. A payment that arrives for a
// released claim is recorded unmatched, for a human.
// Rows written before this column existed read 'awaiting'
// by default, the column's own default; the matcher still
// never touches a giveaway or gift claim, whatever its
// status says (see isPaidPathClaim).
//
// The pure rules (signature check, payment extraction, the
// matcher) sit at the top and are unit tested by
// scripts/test-payments.mjs. The register reads and writes
// take the Neon sql client from lib/db.js, the way
// lib/consents.js and lib/handles.js carry their own
// queries. This module is server only: the webhook secret
// and the register never reach the client bundle.

import { createHmac, timingSafeEqual } from "node:crypto";
import { PLOT_BY_ID } from "./village.js";
import { payStepFor } from "./checkout.js";
import { releaseStaleUnpaidClaims } from "./claimCaps.js";

export const PAYMENT_STATUSES = ["awaiting", "paid", "not_required"];

// The match window, around the payment's moment. A claim
// may be up to seven days OLDER than the payment: the deed
// flow is claim first, pay from the deed when you get to
// it, and a week is a fair allowance for getting to it. A
// claim may be up to one hour NEWER than the payment: the
// panel flow is pay at Stripe first, then come back and
// claim, and an hour covers the tab left open, the coffee,
// the slow return. Anything wider would start tying
// payments to homes they did not buy.
export const MATCH_CLAIM_OLDER_MS = 7 * 24 * 3600 * 1000;
export const MATCH_CLAIM_NEWER_MS = 3600 * 1000;

// Stripe's own signature tolerance: a webhook whose
// timestamp sits more than five minutes from now is
// treated as a replay and refused.
export const SIGNATURE_TOLERANCE_SECONDS = 300;

// ----------------------------------------------------------------
// The state a fresh claim is born with.

// Gift recipients and giveaway claims owe nothing: their
// payment_status is 'not_required' from the first write.
// Every other claim is a paid path claim and starts
// 'awaiting'. (Mirrors welcomeKindForClaim's reading: a
// gift is never a giveaway claim, and either flag settles
// it.)
export function paymentStatusForClaim({ gift = false, giveaway = false } = {}) {
  if (gift || giveaway) return "not_required";
  return "awaiting";
}

// Whether a claim row is a paid path claim the matcher may
// touch. The status must be 'awaiting', and the row must
// not be a giveaway or a gift recipient claim, whatever
// its status says: rows from before the payment_status
// column read 'awaiting' by default, and a giveaway claim
// among them must still never be matched to a payment.
export function isPaidPathClaim(claim) {
  if (!claim) return false;
  if (claim.payment_status !== "awaiting") return false;
  if (claim.giveaway) return false;
  if (claim.gift_giver_name) return false;
  return true;
}

// ----------------------------------------------------------------
// The amount a claim expects to be paid.

// What the pay button for this claim actually charges, in
// cents: the pay step for the claim's stored tier total
// against its home's own price (lib/checkout.js payStepFor,
// the same helper the panel and the deed render from). A
// $3 home taken at the $5 level stores tier_price 7, and
// its button charges $7 at the $7 link, so $7 is what a
// payment must be to match it. Null when the claim names
// no home we know or no link exists for it: such a claim
// can never be matched by amount, which is the truth.
export function expectedAmountCentsForClaim(claim) {
  if (!claim) return null;
  const plot = PLOT_BY_ID[claim.plot_id];
  if (!plot) return null;
  const step = payStepFor({ total: claim.tier_price, plotPrice: plot.price });
  if (!step) return null;
  return Math.round(step.amount * 100);
}

// ----------------------------------------------------------------
// Stripe signature verification, by hand.
//
// Stripe signs each webhook delivery as
//   v1 = HMAC_SHA256(secret, "<timestamp>.<raw body>")
// and sends the timestamp and one or more signatures in
// the Stripe-Signature header: t=<ts>,v1=<hex>[,v1=<hex>].
// The check below is Stripe's own recipe: parse the
// header, refuse a timestamp outside the tolerance, and
// compare the computed signature against every offered
// v1 in constant time. The body must be the raw bytes as
// received; a parsed and restringified body will not
// verify, which is the point.

export function parseStripeSignatureHeader(header) {
  const text = String(header || "");
  if (!text) return null;
  let timestamp = null;
  const signatures = [];
  for (const part of text.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") timestamp = value;
    if (key === "v1" && value) signatures.push(value);
  }
  if (!timestamp || !signatures.length) return null;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return null;
  return { timestamp: ts, signatures };
}

export function verifyStripeSignature({
  rawBody,
  header,
  secret,
  nowSeconds,
  toleranceSeconds = SIGNATURE_TOLERANCE_SECONDS,
} = {}) {
  if (!secret) return { ok: false, reason: "no-secret" };
  const parsed = parseStripeSignatureHeader(header);
  if (!parsed) return { ok: false, reason: "malformed-header" };
  const now = Number.isFinite(nowSeconds) ? nowSeconds : Math.floor(Date.now() / 1000);
  if (Math.abs(now - parsed.timestamp) > toleranceSeconds) {
    return { ok: false, reason: "stale-timestamp" };
  }
  const signedPayload = `${parsed.timestamp}.${rawBody ?? ""}`;
  const expected = createHmac("sha256", String(secret)).update(signedPayload, "utf8").digest();
  const expectedHex = expected.toString("hex");
  for (const offered of parsed.signatures) {
    const offeredBuf = Buffer.from(offered, "utf8");
    const expectedBuf = Buffer.from(expectedHex, "utf8");
    if (offeredBuf.length === expectedBuf.length && timingSafeEqual(offeredBuf, expectedBuf)) {
      return { ok: true, reason: null };
    }
  }
  return { ok: false, reason: "mismatch" };
}

// ----------------------------------------------------------------
// Reading a payment out of an event.

// The completed payment an event carries, or null when the
// event is not one. Only three event kinds can carry a
// payment this gate trusts:
// - checkout.session.completed, when the session says the
//   payment is in (payment_status 'paid'; a session that
//   completed with an async method still unpaid is left
//   for its async success event, which Stripe sends when
//   the money lands).
// - checkout.session.async_payment_succeeded, paid by
//   definition.
// - payment_intent.succeeded, the fallback: it carries an
//   amount and sometimes a receipt email. When it carries
//   no email it can never match, and the caller records it
//   unmatched with that note; the session event for the
//   same purchase is the one that usually does the work.
// The summary kept is small on purpose: the buyer email,
// the amount in cents, the currency, and the event's own
// created moment. Card data is never in these payloads
// and would never be stored if it were.
export function extractPayment(event) {
  if (!event || typeof event !== "object") return null;
  const obj = event.data && typeof event.data === "object" ? event.data.object : null;
  if (!obj || typeof obj !== "object") return null;
  const createdMs = Number.isFinite(Number(event.created)) ? Number(event.created) * 1000 : null;

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (event.type === "checkout.session.completed") {
      const ps = String(obj.payment_status || "paid");
      if (ps !== "paid") return null;
    }
    const email = String(obj.customer_details?.email || obj.customer_email || "").trim() || null;
    const amount = Number(obj.amount_total);
    if (!Number.isFinite(amount)) return null;
    return {
      email,
      amountCents: Math.round(amount),
      currency: String(obj.currency || "").toLowerCase() || null,
      createdMs,
    };
  }

  if (event.type === "payment_intent.succeeded") {
    const email = String(obj.receipt_email || "").trim() || null;
    const amount = Number(obj.amount_received ?? obj.amount);
    if (!Number.isFinite(amount)) return null;
    return {
      email,
      amountCents: Math.round(amount),
      currency: String(obj.currency || "").toLowerCase() || null,
      createdMs,
    };
  }

  return null;
}

// ----------------------------------------------------------------
// The matcher.

// Whether one claim fits one payment: paid path, the same
// email read case-insensitively (the register stores claim
// emails lowercased, Stripe sends what the buyer typed),
// the expected amount equal to the paid amount to the
// cent, and the claim's moment inside the match window
// around the payment's moment. A payment with no email
// fits nothing.
export function claimMatchesPayment(claim, payment) {
  if (!payment || !payment.email) return false;
  if (!isPaidPathClaim(claim)) return false;
  const claimEmail = String(claim.email || "").trim().toLowerCase();
  if (!claimEmail || claimEmail !== String(payment.email).trim().toLowerCase()) return false;
  const expected = expectedAmountCentsForClaim(claim);
  if (expected === null || expected !== payment.amountCents) return false;
  const claimMs = claim.created_at ? new Date(claim.created_at).getTime() : NaN;
  const payMs = Number(payment.createdMs);
  if (!Number.isFinite(claimMs) || !Number.isFinite(payMs)) return false;
  return claimMs >= payMs - MATCH_CLAIM_OLDER_MS && claimMs <= payMs + MATCH_CLAIM_NEWER_MS;
}

// Decide what one payment does to a set of claims.
// - Exactly one awaiting fit: 'matched', that claim (the
//   earliest fit is the only fit, so there is nothing to
//   choose between).
// - Several awaiting fits: 'ambiguous', and NO claim is
//   named. Two homes the same email claimed at the same
//   price inside one window cannot be told apart by
//   anything the payment carries, so the machine picks
//   neither and a human reconciles.
// - No awaiting fit, but a claim already paid fits the
//   same email, amount, and window under a different
//   event: 'duplicate'. One purchase fires more than one
//   event kind (the session and its payment intent), and
//   the second arrival is the same money, not new money.
// - Otherwise 'unmatched'.
export function matchPaymentToClaims(payment, claims, { eventId = null } = {}) {
  const rows = Array.isArray(claims) ? claims : [];
  const fits = rows
    .filter((c) => claimMatchesPayment(c, payment))
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  if (fits.length === 1) return { state: "matched", claim: fits[0], candidates: fits };
  if (fits.length > 1) return { state: "ambiguous", claim: null, candidates: fits };

  const paidFits = rows.filter((c) => {
    if (!c || c.payment_status !== "paid") return false;
    if (c.giveaway || c.gift_giver_name) return false;
    if (eventId && c.payment_event_id && c.payment_event_id === eventId) return false;
    return claimMatchesPayment({ ...c, payment_status: "awaiting" }, payment);
  });
  if (paidFits.length) return { state: "duplicate", claim: paidFits[0], candidates: paidFits };
  return { state: "unmatched", claim: null, candidates: [] };
}

// ----------------------------------------------------------------
// The register: stripe_events and the claims it settles.

// One row per event Stripe sends, keyed on the event id:
// a redelivery writes nothing the second time, which is
// what makes the whole gate idempotent. The summary is
// the payment facts only (email, amount, currency, the
// event's created moment), never the payload whole.
export async function recordStripeEvent(sql, { eventId, type, payment }) {
  const rows = await sql`
    INSERT INTO stripe_events (event_id, type, email, amount_cents, currency, event_created, match_state)
    VALUES (
      ${eventId}, ${type},
      ${payment ? payment.email : null},
      ${payment ? payment.amountCents : null},
      ${payment ? payment.currency : null},
      ${payment && payment.createdMs ? new Date(payment.createdMs).toISOString() : null},
      ${payment ? "unmatched" : "ignored"}
    )
    ON CONFLICT (event_id) DO NOTHING
    RETURNING id
  `;
  return rows.length ? rows[0] : null;
}

export async function getStripeEvent(sql, eventId) {
  const rows = await sql`
    SELECT id, event_id, type, email, amount_cents, currency, event_created,
           match_state, matched_claim_id, note, received_at
    FROM stripe_events
    WHERE event_id = ${eventId}
    LIMIT 1
  `;
  return rows.length ? rows[0] : null;
}

export async function updateStripeEventMatch(sql, { eventId, matchState, matchedClaimId = null, note = null }) {
  await sql`
    UPDATE stripe_events
    SET match_state = ${matchState}, matched_claim_id = ${matchedClaimId}, note = ${note}
    WHERE event_id = ${eventId}
  `;
}

// The claims the matcher reads: every awaiting claim (the
// pure filter inside claimMatchesPayment does the fine
// work of excluding giveaway and gift rows), plus paid
// claims settled recently enough to recognize a duplicate
// event for the same purchase.
export async function listClaimsForMatching(sql) {
  const awaiting = await sql`
    SELECT id, plot_id, email, tier_price, giveaway, gift_giver_name,
           payment_status, payment_event_id, created_at
    FROM claims
    WHERE payment_status = 'awaiting'
    ORDER BY created_at ASC
  `;
  const paid = await sql`
    SELECT id, plot_id, email, tier_price, giveaway, gift_giver_name,
           payment_status, payment_event_id, created_at
    FROM claims
    WHERE payment_status = 'paid' AND payment_paid_at IS NOT NULL
      AND payment_paid_at > now() - interval '30 days'
    ORDER BY created_at ASC
  `;
  return [...awaiting, ...paid];
}

// Settle one claim. The status guard in the WHERE is the
// idempotency: a claim already paid (or never awaiting)
// is not written again, and the caller learns so from the
// empty answer.
export async function markClaimPaid(sql, { claimId, eventId, paidAtIso }) {
  const rows = await sql`
    UPDATE claims
    SET payment_status = 'paid', payment_event_id = ${eventId}, payment_paid_at = ${paidAtIso}
    WHERE id = ${claimId} AND payment_status = 'awaiting'
    RETURNING id
  `;
  return rows.length ? rows[0] : null;
}

// The reconciliation sweep, shared by the webhook (a new
// payment may settle a claim that is already waiting) and
// the claim write (a new claim may be the home an earlier
// payment was waiting for: the panel's own order is pay
// first, claim second). Every still open event (unmatched
// or ambiguous, carrying a payment) is put to the current
// claims; a unique fit settles, a paid fit reclassifies
// the event as the duplicate it is, and the rest stay
// open for the admin read and a human hand. Matched
// claims leave the pool as they settle, so two events in
// one sweep cannot settle the same home.
export async function reconcilePayments(sql) {
  // The unpaid release runs first, inside the sweep itself:
  // an 'awaiting' claim whose 7 days ran out is marked
  // 'released' before the pool is read, so the matcher can
  // never settle a home that has already opened up again.
  // A payment that fits only that claim then stays
  // unmatched, recorded for a human, exactly as it should.
  await releaseStaleUnpaidClaims(sql);
  const open = await sql`
    SELECT event_id, email, amount_cents, currency, event_created
    FROM stripe_events
    WHERE match_state IN ('unmatched', 'ambiguous')
      AND email IS NOT NULL AND amount_cents IS NOT NULL
    ORDER BY received_at ASC
  `;
  if (!open.length) return { matched: 0, duplicates: 0, stillOpen: 0 };
  let pool = await listClaimsForMatching(sql);
  let matched = 0;
  let duplicates = 0;
  let stillOpen = 0;
  for (const row of open) {
    const payment = {
      email: row.email,
      amountCents: row.amount_cents,
      currency: row.currency,
      createdMs: row.event_created ? new Date(row.event_created).getTime() : null,
    };
    const decision = matchPaymentToClaims(payment, pool, { eventId: row.event_id });
    if (decision.state === "matched") {
      const paidAtIso = payment.createdMs ? new Date(payment.createdMs).toISOString() : new Date().toISOString();
      const settled = await markClaimPaid(sql, { claimId: decision.claim.id, eventId: row.event_id, paidAtIso });
      if (settled) {
        await updateStripeEventMatch(sql, {
          eventId: row.event_id,
          matchState: "matched",
          matchedClaimId: decision.claim.id,
          note: null,
        });
        pool = pool.filter((c) => c.id !== decision.claim.id);
        pool.push({ ...decision.claim, payment_status: "paid", payment_event_id: row.event_id });
        matched++;
        continue;
      }
      stillOpen++;
      continue;
    }
    if (decision.state === "duplicate") {
      await updateStripeEventMatch(sql, {
        eventId: row.event_id,
        matchState: "duplicate",
        matchedClaimId: decision.claim.id,
        note: "The same purchase as an event already matched.",
      });
      duplicates++;
      continue;
    }
    if (decision.state === "ambiguous") {
      await updateStripeEventMatch(sql, {
        eventId: row.event_id,
        matchState: "ambiguous",
        matchedClaimId: null,
        note: `${decision.candidates.length} awaiting claims fit this payment. A human picks.`,
      });
    }
    stillOpen++;
  }
  return { matched, duplicates, stillOpen };
}

// The admin read's two halves: recent events with their
// match state, and the awaiting claims counted by age, so
// a human can see at a glance what needs a hand.
export async function listRecentStripeEvents(sql, limit = 50) {
  const rows = await sql`
    SELECT event_id, type, email, amount_cents, currency, event_created,
           match_state, matched_claim_id, note, received_at
    FROM stripe_events
    ORDER BY received_at DESC
    LIMIT ${limit}
  `;
  return rows;
}

export function awaitingAgeCounts(claims, nowMs) {
  const day = 24 * 3600 * 1000;
  const counts = { total: 0, underDay: 0, days1to7: 0, overDays7: 0 };
  for (const claim of Array.isArray(claims) ? claims : []) {
    if (!isPaidPathClaim(claim)) continue;
    counts.total++;
    const t = claim.created_at ? new Date(claim.created_at).getTime() : NaN;
    if (!Number.isFinite(t)) continue;
    const age = nowMs - t;
    if (age < day) counts.underDay++;
    else if (age < 7 * day) counts.days1to7++;
    else counts.overDays7++;
  }
  return counts;
}

export async function listAwaitingClaims(sql) {
  const rows = await sql`
    SELECT id, plot_id, email, tier_price, giveaway, gift_giver_name,
           payment_status, payment_event_id, created_at
    FROM claims
    WHERE payment_status = 'awaiting'
    ORDER BY created_at ASC
  `;
  return rows;
}
