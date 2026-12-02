// Resident proof gate: approve a proof, or ask for one change.
//
// POST accepts {id, email, action: "approve" | "reroll"}. The email
// must match the render's row, that match is the whole credential
// (residents have no passwords in Feltville). The render must be
// sitting at proof_ready. This approval is the binding gate in the
// whole pipeline: generation is automated against the Feltville
// style bar, QA checks the standard, and then only the resident can
// move their puppet on. No admin approval sits in front of it.
//
// approve: status becomes approved; publishing it (an admin move to
//   live) follows as bookkeeping, not as another judgement call.
// reroll: the rerolls counter climbs and generation re-runs with
//   the same spec, so a fresh proof usually lands straight back at
//   proof_ready. Rerolls are limited by the claim's tier: a basic
//   claim gets 1, the full $5 tier gets 3. Preview renders with no
//   claim ride the basic limit. Past the limit the answer is a
//   plain 409, and extra changes become an admin handled exception.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { providerConfigured, generatePuppet } from "../../../../lib/renderProvider";
import { queueProofReadyMail } from "../../../../lib/mail";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BASIC_REROLL_LIMIT = 1;
const FULL_REROLL_LIMIT = 3;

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
    return NextResponse.json({ error: "A render id is required." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Enter the email you claimed with, so we know the proof is yours." },
      { status: 400 }
    );
  }
  if (action !== "approve" && action !== "reroll") {
    return NextResponse.json(
      { error: "Action must be approve or reroll." },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT id, claim_id, email, status, rerolls, photo_data, spec FROM renders WHERE id = ${id}
    `;
    if (!rows.length) {
      return NextResponse.json({ error: "That render does not exist." }, { status: 404 });
    }
    const render = rows[0];
    if (String(render.email || "").toLowerCase() !== email) {
      return NextResponse.json(
        { error: "That email does not match this puppet. Use the email you claimed with." },
        { status: 403 }
      );
    }
    if (render.status !== "proof_ready") {
      return NextResponse.json(
        { error: "This puppet is not waiting on a proof decision right now." },
        { status: 409 }
      );
    }

    if (action === "approve") {
      await sql`UPDATE renders SET status = 'approved', updated_at = now() WHERE id = ${id}`;
      if (render.claim_id !== null && render.claim_id !== undefined) {
        await sql`UPDATE claims SET render_status = 'approved' WHERE id = ${render.claim_id}`;
      }
      return NextResponse.json({ id, status: "approved", rerolls: render.rerolls });
    }

    // reroll: the limit rides the claim's tier.
    let limit = BASIC_REROLL_LIMIT;
    let claimName = null;
    let claimPlotId = null;
    if (render.claim_id !== null && render.claim_id !== undefined) {
      const claims = await sql`SELECT tier_price, resident_name, plot_id FROM claims WHERE id = ${render.claim_id}`;
      if (claims.length && Number(claims[0].tier_price) >= 5) limit = FULL_REROLL_LIMIT;
      if (claims.length) claimName = claims[0].resident_name || null;
      if (claims.length) claimPlotId = claims[0].plot_id || null;
    }
    if (Number(render.rerolls) >= limit) {
      return NextResponse.json(
        {
          error:
            limit === FULL_REROLL_LIMIT
              ? "That was the last fresh make on this home. The workshop will make this proof the one."
              : "A home on its own includes one fresh make. Make yourself at home includes three.",
          rerolls: render.rerolls,
          rerollLimit: limit,
        },
        { status: 409 }
      );
    }
    const next = Number(render.rerolls) + 1;
    await sql`
      UPDATE renders SET status = 'reroll_requested', rerolls = ${next}, updated_at = now()
      WHERE id = ${id}
    `;
    if (render.claim_id !== null && render.claim_id !== undefined) {
      await sql`UPDATE claims SET render_status = 'reroll_requested' WHERE id = ${render.claim_id}`;
    }

    // A re-roll re-runs generation with the same spec, the automated
    // path first. Success lands a fresh proof at proof_ready and
    // mirrors it onto the claim; failure records the reason and the
    // render waits at reroll_requested for the concierge fallback.
    let finalStatus = "reroll_requested";
    if (providerConfigured && render.photo_data) {
      const spec = render.spec && typeof render.spec === "object" ? render.spec : {};
      const gen = await generatePuppet({ photoData: render.photo_data, spec });
      if (gen.ok) {
        // A fresh proof is a fresh letter, under the same guard
        // as the first one: the update lands only on a row not
        // already at proof_ready (this one sits at
        // reroll_requested), and the letter is queued only when
        // the row moves. It rides out after this response.
        const moved = await sql`
          UPDATE renders SET status = 'proof_ready', result_data = ${gen.resultData}, provider_error = NULL, updated_at = now()
          WHERE id = ${id} AND status <> 'proof_ready'
          RETURNING id
        `;
        if (moved.length) {
          queueProofReadyMail({
            to: render.email,
            name: claimName,
            fromStatus: "reroll_requested",
            source: "reroll",
            plotId: claimPlotId,
            renderId: id,
          });
        }
        finalStatus = "proof_ready";
        if (render.claim_id !== null && render.claim_id !== undefined) {
          await sql`
            UPDATE claims SET render_status = 'proof_ready', puppet_image_url = ${gen.resultData}
            WHERE id = ${render.claim_id}
          `;
        }
      } else {
        await sql`UPDATE renders SET provider_error = ${gen.error}, updated_at = now() WHERE id = ${id}`;
      }
    }
    return NextResponse.json({ id, status: finalStatus, rerolls: next, rerollLimit: limit });
  } catch {
    return registerDown();
  }
}
