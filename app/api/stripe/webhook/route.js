// The Stripe webhook: POST /api/stripe/webhook, and the
// admin read on GET.
//
// Stripe's Payment Links are generic per price: a completed
// checkout names an email, an amount, and a moment, never a
// home. So this route does not pretend a payment arrives
// addressed. It verifies the delivery is really Stripe's
// (the v1 signature over the raw body, checked by hand in
// lib/payments.js), records the event once (the event id is
// unique, so a redelivery changes nothing twice), and runs
// the reconciliation sweep: a payment settles a claim only
// when exactly one awaiting claim fits its email, its
// amount, and the window around its moment. Anything else
// stays recorded and open, for a human to reconcile.
//
// Posture, matching the rest of the register: with no
// STRIPE_WEBHOOK_SECRET set, POST answers 503 and nothing
// is trusted; a bad signature answers 400; and when the
// register itself cannot be reached, POST answers 503 so
// Stripe retries rather than the event being lost.
//
// GET is the human's window: behind the same admin gate as
// the digest trigger (x-admin-token against
// RENDER_ADMIN_TOKEN), it lists recent events with their
// match state and counts the awaiting claims by age.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import {
  verifyStripeSignature,
  extractPayment,
  recordStripeEvent,
  getStripeEvent,
  updateStripeEventMatch,
  reconcilePayments,
  listRecentStripeEvents,
  listAwaitingClaims,
  awaitingAgeCounts,
} from "../../../../lib/payments";

export const dynamic = "force-dynamic";

function adminGate(request) {
  const token = process.env.RENDER_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json(
      { error: "Stripe admin is not configured." },
      { status: 503 }
    );
  }
  if (request.headers.get("x-admin-token") !== token) {
    return NextResponse.json({ error: "Admin token required." }, { status: 401 });
  }
  return null;
}

export async function POST(request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Stripe webhook is not configured." },
      { status: 503 }
    );
  }

  // The signature covers the body exactly as received, so
  // the raw text is read before anything parses it.
  const rawBody = await request.text();
  const check = verifyStripeSignature({
    rawBody,
    header: request.headers.get("stripe-signature"),
    secret,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!check.ok) {
    return NextResponse.json(
      { error: "Signature verification failed." },
      { status: 400 }
    );
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "That event could not be read." }, { status: 400 });
  }
  if (!event || typeof event.id !== "string" || typeof event.type !== "string") {
    return NextResponse.json({ error: "That event could not be read." }, { status: 400 });
  }

  if (!dbConfigured) {
    // A 503 sends Stripe away to retry, which is the honest
    // answer when there is no register to record into.
    return NextResponse.json(
      { error: "The village register is not available right now." },
      { status: 503 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const payment = extractPayment(event);
    const recorded = await recordStripeEvent(sql, {
      eventId: event.id,
      type: event.type,
      payment,
    });
    if (!recorded) {
      // Already in the register: a redelivery of an event
      // we have, and nothing changes the second time.
      return NextResponse.json({ received: true, duplicate: true });
    }
    if (!payment) {
      return NextResponse.json({ received: true, match: "ignored" });
    }
    if (!payment.email) {
      // A payment with no buyer email can never be matched
      // by the only key matching has; say so on its row.
      await updateStripeEventMatch(sql, {
        eventId: event.id,
        matchState: "unmatched",
        note: "No buyer email on the payment. It cannot be matched by email.",
      });
      return NextResponse.json({ received: true, match: "unmatched" });
    }

    await reconcilePayments(sql);
    const row = await getStripeEvent(sql, event.id);
    return NextResponse.json({
      received: true,
      match: row ? row.match_state : "unmatched",
      claimId: row ? row.matched_claim_id : null,
    });
  } catch {
    // Recording failed somewhere: a 503 asks Stripe to
    // deliver again later, when the register is back.
    return NextResponse.json(
      { error: "The payment could not be recorded right now." },
      { status: 503 }
    );
  }
}

export async function GET(request) {
  const gate = adminGate(request);
  if (gate) return gate;

  if (!dbConfigured) {
    return NextResponse.json({
      events: [],
      awaiting: { total: 0, underDay: 0, days1to7: 0, overDays7: 0 },
      dbConnected: false,
    });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const [events, awaiting] = await Promise.all([
      listRecentStripeEvents(sql, 50),
      listAwaitingClaims(sql),
    ]);
    return NextResponse.json({
      events: events.map((e) => ({
        eventId: e.event_id,
        type: e.type,
        email: e.email,
        amountCents: e.amount_cents,
        currency: e.currency,
        eventCreated: e.event_created,
        matchState: e.match_state,
        matchedClaimId: e.matched_claim_id,
        note: e.note,
        receivedAt: e.received_at,
      })),
      awaiting: awaitingAgeCounts(awaiting, Date.now()),
      dbConnected: true,
    });
  } catch {
    return NextResponse.json(
      { error: "The payment register could not be read right now." },
      { status: 503 }
    );
  }
}
