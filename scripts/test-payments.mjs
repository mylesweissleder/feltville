// Unit checks for the payment gate (lib/payments.js): the
// hand rolled Stripe signature check, the payment read out
// of an event, and the matcher that ties a payment to a
// claim by email, amount, and window alone. The stranger
// pass found a claim path that never checked payment at
// all; these checks pin the gate that replaced it, and pin
// its honesty: one fit settles, several fits settle none,
// and a giveaway or gift claim is never matched.
//
// Run with: node scripts/test-payments.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { createHmac } from "node:crypto";
import {
  PAYMENT_STATUSES,
  MATCH_CLAIM_OLDER_MS,
  MATCH_CLAIM_NEWER_MS,
  paymentStatusForClaim,
  isPaidPathClaim,
  expectedAmountCentsForClaim,
  parseStripeSignatureHeader,
  verifyStripeSignature,
  extractPayment,
  claimMatchesPayment,
  matchPaymentToClaims,
  awaitingAgeCounts,
} from "../lib/payments.js";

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

const SECRET = "whsec_test_secret_for_checks";
const NOW_S = 1765000000; // a fixed moment, so the checks never age
const NOW_MS = NOW_S * 1000;

function signHeader(rawBody, secret, ts) {
  const v1 = createHmac("sha256", secret).update(`${ts}.${rawBody}`, "utf8").digest("hex");
  return `t=${ts},v1=${v1}`;
}

// ---- The signature check, Stripe's recipe by hand.
{
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const good = signHeader(body, SECRET, NOW_S);
  eq("a valid signature verifies", verifyStripeSignature({ rawBody: body, header: good, secret: SECRET, nowSeconds: NOW_S }).ok, true);

  const tampered = verifyStripeSignature({ rawBody: body + " ", header: good, secret: SECRET, nowSeconds: NOW_S });
  eq("a tampered body is refused", tampered.ok, false);
  eq("and the reason is a mismatch", tampered.reason, "mismatch");

  const wrongSecret = verifyStripeSignature({ rawBody: body, header: good, secret: "whsec_other", nowSeconds: NOW_S });
  eq("the wrong secret is refused", wrongSecret.ok, false);
  eq("as a mismatch", wrongSecret.reason, "mismatch");

  const stale = verifyStripeSignature({
    rawBody: body,
    header: signHeader(body, SECRET, NOW_S - 3600),
    secret: SECRET,
    nowSeconds: NOW_S,
  });
  eq("an hour old timestamp is refused", stale.ok, false);
  eq("as stale", stale.reason, "stale-timestamp");

  const fresh = verifyStripeSignature({
    rawBody: body,
    header: signHeader(body, SECRET, NOW_S - 299),
    secret: SECRET,
    nowSeconds: NOW_S,
  });
  eq("a timestamp inside the five minute tolerance verifies", fresh.ok, true);

  eq("a missing header is malformed", verifyStripeSignature({ rawBody: body, header: null, secret: SECRET, nowSeconds: NOW_S }).reason, "malformed-header");
  eq("a header with no v1 is malformed", verifyStripeSignature({ rawBody: body, header: `t=${NOW_S}`, secret: SECRET, nowSeconds: NOW_S }).reason, "malformed-header");
  eq("no secret configured reads no-secret", verifyStripeSignature({ rawBody: body, header: good, secret: "", nowSeconds: NOW_S }).reason, "no-secret");

  // Stripe may offer several v1 values (a secret rotation);
  // any one of them matching is a good signature.
  const v1 = createHmac("sha256", SECRET).update(`${NOW_S}.${body}`, "utf8").digest("hex");
  const multi = `t=${NOW_S},v1=${"0".repeat(64)},v1=${v1}`;
  eq("one good v1 among several verifies", verifyStripeSignature({ rawBody: body, header: multi, secret: SECRET, nowSeconds: NOW_S }).ok, true);

  const parsed = parseStripeSignatureHeader(good);
  eq("the header parses its timestamp", parsed.timestamp, NOW_S);
  eq("and carries one signature", parsed.signatures.length, 1);
}

// ---- Reading a payment out of an event.
{
  const session = (over) => ({
    id: "evt_s",
    type: "checkout.session.completed",
    created: NOW_S,
    data: {
      object: {
        payment_status: "paid",
        customer_details: { email: "buyer@example.com" },
        amount_total: 500,
        currency: "usd",
        ...over,
      },
    },
  });
  const p = extractPayment(session({}));
  eq("a paid session reads its email", p.email, "buyer@example.com");
  eq("and its amount in cents", p.amountCents, 500);
  eq("and its moment", p.createdMs, NOW_MS);

  eq("a session completed but unpaid reads no payment", extractPayment(session({ payment_status: "unpaid" })), null);
  eq(
    "the buyer email falls back to the session's own field",
    extractPayment(session({ customer_details: null, customer_email: "second@example.com" })).email,
    "second@example.com"
  );

  const asyncEvent = session({});
  asyncEvent.type = "checkout.session.async_payment_succeeded";
  delete asyncEvent.data.object.payment_status;
  eq("an async success reads a payment without asking its status", extractPayment(asyncEvent).amountCents, 500);

  const pi = extractPayment({
    id: "evt_pi",
    type: "payment_intent.succeeded",
    created: NOW_S,
    data: { object: { receipt_email: "receipt@example.com", amount_received: 300, currency: "usd" } },
  });
  eq("a payment intent reads its receipt email", pi.email, "receipt@example.com");
  eq("and the amount it received", pi.amountCents, 300);

  const piBare = extractPayment({
    id: "evt_pi2",
    type: "payment_intent.succeeded",
    created: NOW_S,
    data: { object: { amount_received: 300, currency: "usd" } },
  });
  eq("a payment intent with no email still reads, with none to match", piBare.email, null);

  eq("an unrelated event reads no payment", extractPayment({ id: "evt_x", type: "customer.created", created: NOW_S, data: { object: {} } }), null);
  eq("a malformed event reads no payment", extractPayment(null), null);
  eq("an event with no object reads no payment", extractPayment({ id: "evt_y", type: "checkout.session.completed", created: NOW_S }), null);
}

// ---- The state vocabulary and the birth state of a claim.
{
  eq("the vocabulary is the three states", JSON.stringify(PAYMENT_STATUSES), JSON.stringify(["awaiting", "paid", "not_required"]));
  eq("a plain claim is born awaiting", paymentStatusForClaim({}), "awaiting");
  eq("a gift recipient is born not_required", paymentStatusForClaim({ gift: true }), "not_required");
  eq("a giveaway claim is born not_required", paymentStatusForClaim({ giveaway: true }), "not_required");
  eq("gift wins over giveaway, as everywhere", paymentStatusForClaim({ gift: true, giveaway: true }), "not_required");
}

// ---- The expected amount: what the pay button charges.
// Since the $5 floor, the button charges the home's own
// price and nothing else, so the expected amount is the
// home's price in cents, whatever a stored tier price says:
// a row written by the old add-on world (a stored 7 from a
// $3 home taken at the $5 level) still expects its home's
// price, because that is the only button the deed can show.
{
  eq("a $5 home expects 500", expectedAmountCentsForClaim({ plot_id: "downtown-38", tier_price: 5 }), 500);
  eq("a Forest home sits at the $5 floor and expects 500", expectedAmountCentsForClaim({ plot_id: "forest-1", tier_price: 5 }), 500);
  eq(
    "a stored tier price from the add-on world does not move the expected amount off the home's price",
    expectedAmountCentsForClaim({ plot_id: "forest-1", tier_price: 7 }),
    500
  );
  eq(
    "a Barstow home sits at the $5 floor and expects 500",
    expectedAmountCentsForClaim({ plot_id: "barstow-1", tier_price: 5 }),
    500
  );
  eq("the Castle expects its thousand", expectedAmountCentsForClaim({ plot_id: "overlook-2", tier_price: 1000 }), 100000);
  eq("an unknown home expects nothing", expectedAmountCentsForClaim({ plot_id: "nowhere-1", tier_price: 5 }), null);
  eq("no claim expects nothing", expectedAmountCentsForClaim(null), null);
}

// ---- The matcher.
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
function claim(over = {}) {
  return {
    id: 1,
    plot_id: "downtown-38",
    email: "buyer@example.com",
    tier_price: 5,
    giveaway: false,
    gift_giver_name: null,
    payment_status: "awaiting",
    payment_event_id: null,
    created_at: new Date(NOW_MS - HOUR).toISOString(),
    ...over,
  };
}
function payment(over = {}) {
  return { email: "buyer@example.com", amountCents: 500, currency: "usd", createdMs: NOW_MS, ...over };
}

{
  eq("an exact fit matches", matchPaymentToClaims(payment(), [claim()]).state, "matched");
  eq("and names the claim", matchPaymentToClaims(payment(), [claim()]).claim.id, 1);
  eq(
    "the email matches case-insensitively, Stripe's typing against the register's",
    matchPaymentToClaims(payment({ email: "Buyer@Example.COM" }), [claim()]).state,
    "matched"
  );
  eq(
    "a claim stored with capitals matches too",
    matchPaymentToClaims(payment(), [claim({ email: "BUYER@example.com" })]).state,
    "matched"
  );
  eq("a different email does not match", matchPaymentToClaims(payment({ email: "other@example.com" }), [claim()]).state, "unmatched");
  eq("an amount one cent off does not match", matchPaymentToClaims(payment({ amountCents: 501 }), [claim()]).state, "unmatched");
  eq("a payment with no email matches nothing", matchPaymentToClaims(payment({ email: null }), [claim()]).state, "unmatched");

  // The window: a claim up to seven days older than the
  // payment, or up to one hour newer, and no further.
  eq("a claim six days before its payment matches", matchPaymentToClaims(payment(), [claim({ created_at: new Date(NOW_MS - 6 * DAY).toISOString() })]).state, "matched");
  eq("a claim exactly seven days before still matches", matchPaymentToClaims(payment(), [claim({ created_at: new Date(NOW_MS - MATCH_CLAIM_OLDER_MS).toISOString() })]).state, "matched");
  eq("a claim eight days before does not match", matchPaymentToClaims(payment(), [claim({ created_at: new Date(NOW_MS - 8 * DAY).toISOString() })]).state, "unmatched");
  eq("a claim half an hour after its payment matches (pay first, claim second)", matchPaymentToClaims(payment(), [claim({ created_at: new Date(NOW_MS + 30 * 60 * 1000).toISOString() })]).state, "matched");
  eq("a claim exactly one hour after still matches", matchPaymentToClaims(payment(), [claim({ created_at: new Date(NOW_MS + MATCH_CLAIM_NEWER_MS).toISOString() })]).state, "matched");
  eq("a claim two hours after does not match", matchPaymentToClaims(payment(), [claim({ created_at: new Date(NOW_MS + 2 * HOUR).toISOString() })]).state, "unmatched");

  // Several fits: the machine picks none.
  const two = matchPaymentToClaims(payment(), [
    claim({ id: 1, plot_id: "downtown-38" }),
    claim({ id: 2, plot_id: "downtown-39", created_at: new Date(NOW_MS - 2 * HOUR).toISOString() }),
  ]);
  eq("two fits are ambiguous", two.state, "ambiguous");
  eq("and ambiguous names no claim", two.claim, null);
  eq("and keeps both candidates for the human", two.candidates.length, 2);

  // Idempotency: once paid, the same payment settles
  // nothing again, and its twin event reads as a duplicate.
  const paidClaim = claim({ payment_status: "paid", payment_event_id: "evt_first" });
  eq(
    "the same event against its own paid claim settles nothing",
    matchPaymentToClaims(payment(), [paidClaim], { eventId: "evt_first" }).state,
    "unmatched"
  );
  eq(
    "a second event for the same purchase reads as a duplicate",
    matchPaymentToClaims(payment(), [paidClaim], { eventId: "evt_twin" }).state,
    "duplicate"
  );

  // Giveaway and gift claims never match, even wearing the
  // legacy 'awaiting' the old rows default to.
  eq("a giveaway claim never matches", matchPaymentToClaims(payment(), [claim({ giveaway: true })]).state, "unmatched");
  eq("a gift recipient claim never matches", matchPaymentToClaims(payment(), [claim({ gift_giver_name: "A Giver" })]).state, "unmatched");
  eq("a not_required claim never matches", matchPaymentToClaims(payment(), [claim({ payment_status: "not_required" })]).state, "unmatched");
  check("isPaidPathClaim agrees on the plain claim", isPaidPathClaim(claim()));
  check("isPaidPathClaim refuses the giveaway claim", !isPaidPathClaim(claim({ giveaway: true })));
  check("claimMatchesPayment is the single fit test", claimMatchesPayment(claim(), payment()));
}

// ---- The admin read's age buckets.
{
  const counts = awaitingAgeCounts(
    [
      claim({ id: 1, created_at: new Date(NOW_MS - HOUR).toISOString() }),
      claim({ id: 2, created_at: new Date(NOW_MS - 3 * DAY).toISOString() }),
      claim({ id: 3, created_at: new Date(NOW_MS - 30 * DAY).toISOString() }),
      claim({ id: 4, giveaway: true, created_at: new Date(NOW_MS - HOUR).toISOString() }),
    ],
    NOW_MS
  );
  eq("three paid path claims are awaiting (the giveaway row is not counted)", counts.total, 3);
  eq("one is under a day old", counts.underDay, 1);
  eq("one is one to seven days old", counts.days1to7, 1);
  eq("one is over seven days old", counts.overDays7, 1);
}

console.log(`test-payments: all ${checks} checks passed`);
