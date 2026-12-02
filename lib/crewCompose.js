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
// Server only: this module imports the render provider,
// whose world is bytes and buffers. The client bundle reads
// its rules from lib/crew.js and never comes here.

import { providerConfigured, generateCrewShot } from "./renderProvider";
import { resolveCrewResidents } from "./crew";

// Run generation for one order row (the full row from
// lib/crew.js, member_plot_ids included). Returns the order's
// status after the run: 'proof_ready' when a fresh proof is
// on the row, or the status the order was left in when
// generation could not run or did not land.
export async function runCrewGeneration(sql, order) {
  if (!order) return null;
  if (!providerConfigured) return order.status;

  const byPlot = await resolveCrewResidents(sql, order.member_plot_ids);
  const images = (Array.isArray(order.member_plot_ids) ? order.member_plot_ids : [])
    .map((id) => byPlot[id]?.puppetImageUrl)
    .filter(Boolean);
  if (images.length < 2) {
    await sql`
      UPDATE crew_orders
      SET provider_error = 'The crew no longer has two finished puppets to compose from.', gen_step = 'provider_failed', updated_at = now()
      WHERE id = ${order.id}
    `;
    console.log(`[crew] id=${order.id} gen_step=provider_failed error=missing-puppets`);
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
    gen = await generateCrewShot({ puppetImages: images });
  } catch (err) {
    const message = `Crew generation threw: ${err?.message || "unknown error"}`;
    console.log(`[crew] id=${order.id} gen_step=threw error=${message}`);
    await sql`
      UPDATE crew_orders SET provider_error = ${message}, gen_step = 'threw', updated_at = now()
      WHERE id = ${order.id}
    `;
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
  }
  return order.status;
}
