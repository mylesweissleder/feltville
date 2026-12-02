// The Crew Shot proof gate: approve the picture, or send
// it back for a remake.
//
// POST accepts {id, email, action: "approve" | "reroll"}.
// The email must match the order's row: the orderer is the
// only gate, exactly like a single puppet's proof. The order
// must be sitting at proof_ready.
//
// approve: the picture is finished. It hangs on the
//   orderer's home page and gets its own page at /crew/<id>.
// reroll: the remakes counter climbs and the compose re-runs
//   from the members' finished puppets, so a fresh proof
//   usually lands straight back at proof_ready. Two remakes
//   are included in the $10; past that the answer is a plain
//   409 and the last proof stands.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { providerConfigured } from "../../../../lib/renderProvider";
import {
  getCrewOrder,
  crewRerollDecision,
  crewOwnerDecision,
  CREW_REROLL_DONE_COPY,
  publicCrewOrder,
} from "../../../../lib/crew";
import { runCrewGeneration } from "../../../../lib/crewCompose";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function registerDown() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function POST(request) {
  if (!dbConfigured) return registerDown();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That answer could not be read." }, { status: 400 });
  }

  const id = Number.isInteger(body?.id) ? body.id : null;
  const email = String(body?.email || "").trim().toLowerCase();
  const action = String(body?.action || "");

  if (id === null) {
    return NextResponse.json({ error: "A Crew Shot order id is required." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Enter the email you ordered with, so we know the proof is yours." },
      { status: 400 }
    );
  }
  if (action !== "approve" && action !== "reroll") {
    return NextResponse.json({ error: "Action must be approve or reroll." }, { status: 400 });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const order = await getCrewOrder(sql, id);
    if (!order) {
      return NextResponse.json({ error: "That Crew Shot order does not exist." }, { status: 404 });
    }
    if (!crewOwnerDecision({ order, email }).ok) {
      return NextResponse.json(
        { error: "That email does not match this Crew Shot. Use the email you ordered with." },
        { status: 403 }
      );
    }
    if (order.status !== "proof_ready") {
      return NextResponse.json(
        { error: "This Crew Shot is not waiting on a proof decision right now." },
        { status: 409 }
      );
    }

    if (action === "approve") {
      await sql`UPDATE crew_orders SET status = 'approved', updated_at = now() WHERE id = ${id}`;
      const fresh = await getCrewOrder(sql, id);
      return NextResponse.json({ order: publicCrewOrder(fresh, { includeImage: true }) });
    }

    // reroll: two remakes ride with the $10.
    const decision = crewRerollDecision({ rerolls: order.rerolls });
    if (!decision.allow) {
      return NextResponse.json(
        { error: CREW_REROLL_DONE_COPY, rerolls: decision.used, rerollLimit: decision.limit },
        { status: 409 }
      );
    }
    const next = decision.used + 1;
    await sql`
      UPDATE crew_orders SET status = 'reroll_requested', rerolls = ${next}, updated_at = now()
      WHERE id = ${id}
    `;
    // The compose re-runs from the members' finished puppets,
    // the automated path first. Success lands a fresh proof at
    // proof_ready; failure records the reason and the order
    // waits at reroll_requested for the workshop queue.
    let finalStatus = "reroll_requested";
    if (providerConfigured) {
      const fresh = await getCrewOrder(sql, id);
      finalStatus = (await runCrewGeneration(sql, fresh)) || finalStatus;
    }
    const after = await getCrewOrder(sql, id);
    return NextResponse.json({
      order: publicCrewOrder(after, { includeImage: true }),
      status: finalStatus,
      rerolls: next,
      rerollLimit: decision.limit,
      rerollsLeft: decision.limit - next,
    });
  } catch {
    return registerDown();
  }
}
