// Resident gate for a felted house: use the proof, try
// again, or go back to the village house.
//
// POST accepts { id, email, action: "approve" | "reroll" |
// "revert" }. The email must match the render's row, that
// match is the whole credential, the same trust pattern as
// the puppet proof gate. The resident's approval is the
// binding gate here too: generation runs against the house
// spec, and only the resident can stand the house up.
//
// approve: the proof becomes the plot's standing house. The
//   row goes live, and the plot's old live row, if one
//   stands, retires to approved in the same request, so a
//   plot never wears two houses.
// reroll: "try again". The make runs again on the same
//   photo. Proofs are capped at three per plot, counted
//   across every row the plot has had (lib/houseRender.js);
//   past the cap the answer is a plain 409.
// revert: the standing house comes down. The live row goes
//   back to approved, the plot wears its dealt village house
//   again, and the proof stays in the resident's history,
//   ready to stand again from a fresh approve if they ever
//   make a new proof the standing one.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { providerConfigured, generateHouse } from "../../../../lib/renderProvider";
import {
  HOUSE_PROOF_CAP_COPY,
  houseRenderIdFromParam,
  proofCapDecision,
  proofsUsedOf,
  ownerHouseRenderOf,
  getHouseRenderRow,
  getHouseRendersForPlot,
} from "../../../../lib/houseRender";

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

  const id = houseRenderIdFromParam(body?.id);
  const email = String(body?.email || "").trim().toLowerCase();
  const action = String(body?.action || "");

  if (id === null) {
    return NextResponse.json({ error: "A house render id is required." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Enter the email you claimed with, so we know the house is yours." },
      { status: 400 }
    );
  }
  if (action !== "approve" && action !== "reroll" && action !== "revert") {
    return NextResponse.json(
      { error: "Action must be approve, reroll, or revert." },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const row = await getHouseRenderRow(sql, id);
    if (!row) {
      return NextResponse.json({ error: "That house render does not exist." }, { status: 404 });
    }
    if (String(row.email || "").toLowerCase() !== email) {
      return NextResponse.json(
        { error: "That email does not match this house. Use the email you claimed with." },
        { status: 403 }
      );
    }

    if (action === "approve") {
      if (row.status !== "proof_ready") {
        return NextResponse.json(
          { error: "This house is not waiting on a decision right now." },
          { status: 409 }
        );
      }
      // The old standing house retires first, then this proof
      // stands: two statements, one request, and the reads
      // only ever take the newest live row besides.
      await sql`
        UPDATE house_renders SET status = 'approved', updated_at = now()
        WHERE plot_id = ${row.plot_id} AND status = 'live' AND id <> ${id}
      `;
      await sql`UPDATE house_renders SET status = 'live', updated_at = now() WHERE id = ${id}`;
      const after = await getHouseRenderRow(sql, id);
      return NextResponse.json({ id, status: "live", houseRender: ownerHouseRenderOf(after) });
    }

    if (action === "revert") {
      if (row.status !== "live") {
        return NextResponse.json(
          { error: "This house is not the one standing on the home right now." },
          { status: 409 }
        );
      }
      await sql`UPDATE house_renders SET status = 'approved', updated_at = now() WHERE id = ${id}`;
      const after = await getHouseRenderRow(sql, id);
      return NextResponse.json({ id, status: "approved", houseRender: ownerHouseRenderOf(after) });
    }

    // reroll: one more proof from the same photo, against the
    // plot's proof cap.
    if (row.status !== "proof_ready") {
      return NextResponse.json(
        { error: "This house is not waiting on a decision right now." },
        { status: 409 }
      );
    }
    const rows = await getHouseRendersForPlot(sql, row.plot_id);
    const cap = proofCapDecision({ proofsUsed: proofsUsedOf(rows) });
    if (!cap.allow) {
      return NextResponse.json(
        { error: HOUSE_PROOF_CAP_COPY, proofsUsed: cap.proofsUsed, proofsLeft: 0 },
        { status: 409 }
      );
    }
    await sql`
      UPDATE house_renders SET status = 'reroll_requested', updated_at = now()
      WHERE id = ${id}
    `;
    let finalStatus = "reroll_requested";
    if (providerConfigured && row.photo_data) {
      await sql`
        UPDATE house_renders SET provider_error = NULL, gen_step = 'started', updated_at = now()
        WHERE id = ${id}
      `;
      console.log(`[house-renders] id=${id} gen_step=started source=reroll`);
      let gen = null;
      try {
        gen = await generateHouse({ photoData: row.photo_data });
      } catch (err) {
        const message = `Generation threw: ${err?.message || "unknown error"}`;
        console.log(`[house-renders] id=${id} gen_step=threw error=${message}`);
        await sql`
          UPDATE house_renders SET provider_error = ${message}, gen_step = 'threw', updated_at = now()
          WHERE id = ${id}
        `;
      }
      if (gen?.ok) {
        await sql`
          UPDATE house_renders
          SET status = 'proof_ready', result_data = ${gen.resultData}, attempts = attempts + 1,
              provider_error = NULL, gen_step = 'proof_ready', updated_at = now()
          WHERE id = ${id}
        `;
        console.log(`[house-renders] id=${id} gen_step=proof_ready source=reroll`);
        finalStatus = "proof_ready";
      } else if (gen) {
        console.log(`[house-renders] id=${id} gen_step=provider_failed error=${gen.error}`);
        await sql`
          UPDATE house_renders SET provider_error = ${gen.error}, gen_step = 'provider_failed', updated_at = now()
          WHERE id = ${id}
        `;
      }
    }
    const after = await getHouseRenderRow(sql, id);
    const rowsAfter = await getHouseRendersForPlot(sql, row.plot_id);
    const capAfter = proofCapDecision({ proofsUsed: proofsUsedOf(rowsAfter) });
    return NextResponse.json({
      id,
      status: finalStatus,
      houseRender: ownerHouseRenderOf(after),
      proofsUsed: capAfter.proofsUsed,
      proofsLeft: capAfter.proofsLeft,
    });
  } catch {
    return registerDown();
  }
}
