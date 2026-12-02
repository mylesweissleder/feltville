// The Crew Shot compose: the server side run that turns a
// saved crew order into a proof, or records why it could not.
//
// This mirrors the single puppet generation block in the
// renders route step for step: a gen_step checkpoint is
// written to the order row BEFORE the provider call
// ('started'), then 'proof_ready' when the picture lands, or
// 'provider_failed' / 'threw' with the reason kept on the
// row. An order stuck at 'started' died inside the provider
// call; an order with no gen_step never entered the run. On
// any failure the order waits in the workshop queue for the
// concierge fallback, exactly like a single render.
//
// A failure is never silent, though: every path that writes
// a provider_error also fires the ops alert (the default
// alerter queues the letter in lib/mail.js, kind
// 'ops_alert', to hello@feltville.com), so a human hears
// about a paid picture that did not get made. The success
// path sends nothing.
//
// Server only: this module imports the render provider,
// whose world is bytes and buffers. The client bundle reads
// its rules from lib/crew.js and never comes here.

import { providerConfigured, generateCrewShot } from "./renderProvider";
import { resolveCrewResidents } from "./crew";

// The default alerter: queue the ops alert through the
// outbox. Imported lazily so this module's static imports
// stay the provider and the rules (the test suite drives the
// failure paths with an injected alerter and never loads the
// outbox). The alert is a courtesy on top of the record: the
// order row already carries the error, so a failure to queue
// the letter is dropped, never raised into the order's run.
async function alertCrewFailure(info) {
  try {
    const { queueCrewFailureAlert } = await import("./mail.js");
    queueCrewFailureAlert(info);
  } catch {
    // Dropped, not raised: the queue row is the record.
  }
}

// Tell the workshop about one failed compose. crewSize is
// the order's own member count, the size the alert names.
async function notifyFailure(alert, order, error) {
  const crewSize = Array.isArray(order.member_plot_ids) ? order.member_plot_ids.length : 0;
  try {
    await alert({ orderId: order.id, crewSize, error });
  } catch {
    // Same rule as the alerter itself: the row already
    // carries the error, the letter is how a human hears.
  }
}

// Run generation for one order row (the full row from
// lib/crew.js, member_plot_ids included). Returns the order's
// status after the run: 'proof_ready' when a fresh proof is
// on the row, or the status the order was left in when
// generation could not run or did not land.
//
// deps is the test seam: an injected generate stands in for
// the provider (and for its configured gate), and an
// injected alert stands in for the outbox. The routes call
// with no deps and get the real thing.
export async function runCrewGeneration(sql, order, deps = {}) {
  if (!order) return null;
  const generate = deps.generate || generateCrewShot;
  if (!deps.generate && !providerConfigured) return order.status;
  const alert = deps.alert || alertCrewFailure;

  const byPlot = await resolveCrewResidents(sql, order.member_plot_ids);
  const images = (Array.isArray(order.member_plot_ids) ? order.member_plot_ids : [])
    .map((id) => byPlot[id]?.puppetImageUrl)
    .filter(Boolean);
  if (images.length < 2) {
    const message = "The crew no longer has two finished puppets to compose from.";
    await sql`
      UPDATE crew_orders
      SET provider_error = ${message}, gen_step = 'provider_failed', updated_at = now()
      WHERE id = ${order.id}
    `;
    console.log(`[crew] id=${order.id} gen_step=provider_failed error=missing-puppets`);
    await notifyFailure(alert, order, message);
    return order.status;
  }

  await sql`
    UPDATE crew_orders
    SET provider_error = NULL, gen_step = 'started', updated_at = now()
    WHERE id = ${order.id}
  `;
  console.log(`[crew] id=${order.id} gen_step=started members=${images.length}`);

  let gen = null;
  try {
    gen = await generate({ puppetImages: images });
  } catch (err) {
    const message = `Crew generation threw: ${err?.message || "unknown error"}`;
    console.log(`[crew] id=${order.id} gen_step=threw error=${message}`);
    await sql`
      UPDATE crew_orders SET provider_error = ${message}, gen_step = 'threw', updated_at = now()
      WHERE id = ${order.id}
    `;
    await notifyFailure(alert, order, message);
    return order.status;
  }

  if (gen?.ok) {
    await sql`
      UPDATE crew_orders
      SET status = 'proof_ready', result_data = ${gen.resultData}, result_url = NULL,
          provider_error = NULL, gen_step = 'proof_ready', updated_at = now()
      WHERE id = ${order.id}
    `;
    console.log(`[crew] id=${order.id} gen_step=proof_ready`);
    return "proof_ready";
  }
  if (gen) {
    console.log(`[crew] id=${order.id} gen_step=provider_failed error=${gen.error}`);
    await sql`
      UPDATE crew_orders SET provider_error = ${gen.error}, gen_step = 'provider_failed', updated_at = now()
      WHERE id = ${order.id}
    `;
    await notifyFailure(alert, order, gen.error);
  }
  return order.status;
}
