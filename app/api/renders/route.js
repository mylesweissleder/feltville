// Renders API: the puppet workshop.
//
// Generation is automated first: when OPENAI_API_KEY is set, POST
// generates the puppet inside the request (lib/renderProvider.js)
// and the render usually lands at proof_ready straight away. The
// concierge queue is the fallback: with no key, or when a call
// fails, the render stays queued with the failure recorded on the
// row, and a person works it through the admin endpoints. Nobody
// named Myles is a step in this flow: the style bar lives in the
// provider prompt, QA checks against that standard, and the binding
// gate is the resident approving their own proof.
//
// POST (public): a resident sends a photo plus their puppet spec.
// GET (resident): ?id=<render id>&email=<email> returns that
//   render's status and generated proof, email checked against the
//   row, the same pattern as the approve route.
// GET (admin): lists the renders waiting on the workshop (queued,
//   proof_ready, reroll_requested), photo included. Admin means the
//   x-admin-token header matches RENDER_ADMIN_TOKEN.
// PATCH (admin): moves a render to proof_ready (with a resultUrl),
//   approved, or live, and handles the exceptions the automated
//   flow cannot: prestige renders, crew shots, extra re-rolls. When
//   a render goes live and belongs to a claim, the claim takes the
//   image as its puppet portrait and its render_status follows.
//
// When RENDER_ADMIN_TOKEN is not set, admin GET and PATCH answer
// 503: the workshop door stays shut until the token exists.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { providerConfigured, generatePuppet } from "../../../lib/renderProvider";
import { publishedTextIssue, SIGN_PAINTER_COPY } from "../../../lib/village";

export const dynamic = "force-dynamic";
// Automated generation runs inside the POST request at v1 scale;
// renders take under a minute, so the route gets the full window.
export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The photo rides in as a base64 data URL. A photo of about 1.5 MB
// becomes roughly 2 MB of base64 text; that is the cap. The builder
// also shrinks photos on a canvas before sending, so real uploads
// land well under it.
const MAX_PHOTO_DATA_LENGTH = 2_000_000;

const SPEC_FIELDS = ["outfit", "prop", "pose", "freeText", "felt", "hair", "hairColour"];
const ADMIN_STATUSES = ["proof_ready", "approved", "live"];

function registerDown() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

function adminGate(request) {
  const token = process.env.RENDER_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json(
      { error: "Render admin is not configured." },
      { status: 503 }
    );
  }
  if (request.headers.get("x-admin-token") !== token) {
    return NextResponse.json({ error: "Admin token required." }, { status: 401 });
  }
  return null;
}

function cleanSpec(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const spec = {};
  for (const field of SPEC_FIELDS) {
    const value = raw[field];
    if (typeof value === "string" && value.trim()) {
      spec[field] = value.trim().slice(0, field === "freeText" ? 90 : 60);
    }
  }
  return spec;
}

export async function POST(request) {
  if (!dbConfigured) return registerDown();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That render request could not be read." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed so your proof can find its way back to you." },
      { status: 400 }
    );
  }

  const photoData = typeof body?.photoData === "string" ? body.photoData : "";
  if (!photoData.startsWith("data:image/") || !photoData.includes(",")) {
    return NextResponse.json(
      { error: "A photo is needed to puppetize you. Upload one and try again." },
      { status: 400 }
    );
  }
  if (photoData.length > MAX_PHOTO_DATA_LENGTH) {
    return NextResponse.json(
      { error: "That photo is too large for the workshop. Pick one under about 1.5 MB." },
      { status: 400 }
    );
  }

  const spec = cleanSpec(body?.spec);
  // The spec's free text line is published text (it flavours the
  // render and can surface with the puppet), so it passes the same
  // filter as the sign. A trip is the same friendly 400.
  if (spec.freeText && publishedTextIssue(spec.freeText)) {
    return NextResponse.json({ error: SIGN_PAINTER_COPY, field: "freeText" }, { status: 400 });
  }
  const claimIdRaw = body?.claimId;
  const claimId = Number.isInteger(claimIdRaw) && claimIdRaw > 0 ? claimIdRaw : null;

  try {
    await ensureSchema();
    const sql = getSql();

    if (claimId !== null) {
      const claims = await sql`SELECT id, email FROM claims WHERE id = ${claimId}`;
      if (!claims.length) {
        return NextResponse.json({ error: "That claim does not exist in the register." }, { status: 400 });
      }
      if (String(claims[0].email || "").toLowerCase() !== email) {
        return NextResponse.json(
          { error: "That email does not match the claim. Use the email you claimed with." },
          { status: 403 }
        );
      }
    }

    const rows = await sql`
      INSERT INTO renders (claim_id, email, photo_data, spec, status)
      VALUES (${claimId}, ${email}, ${photoData}, ${JSON.stringify(spec)}::jsonb, 'queued')
      RETURNING id, status
    `;
    const renderId = rows[0].id;
    if (claimId !== null) {
      await sql`UPDATE claims SET render_status = 'queued' WHERE id = ${claimId}`;
    }

    // Automated generation, first path. On success the proof is on
    // the row and mirrored onto the claim (at v1 the claim carries
    // the data URL as its puppet image; Blob storage replaces that
    // when volume demands). On failure the row stays queued for the
    // concierge fallback, with the reason recorded for the admin.
    //
    // Every step writes a gen_step checkpoint to the row BEFORE the
    // next step runs, so a failure always leaves evidence on the row
    // itself: 'started' is written before the provider call, then
    // 'proof_ready', 'provider_failed' (provider answered with an
    // error), or 'threw' (the call raised). A row stuck at 'started'
    // died inside the provider call; a row with no gen_step never
    // entered this block. Console lines mirror the same steps into
    // the Vercel function logs.
    let status = "queued";
    if (providerConfigured) {
      await sql`
        UPDATE renders
        SET provider_error = NULL, result_url = NULL, gen_step = 'started', updated_at = now()
        WHERE id = ${renderId}
      `;
      console.log(`[renders] id=${renderId} gen_step=started`);
      let gen = null;
      try {
        gen = await generatePuppet({ photoData, spec });
      } catch (err) {
        const message = `Generation threw: ${err?.message || "unknown error"}`;
        console.log(`[renders] id=${renderId} gen_step=threw error=${message}`);
        await sql`
          UPDATE renders SET provider_error = ${message}, gen_step = 'threw', updated_at = now()
          WHERE id = ${renderId}
        `;
      }
      if (gen?.ok) {
        await sql`
          UPDATE renders SET status = 'proof_ready', result_data = ${gen.resultData}, provider_error = NULL, gen_step = 'proof_ready', updated_at = now()
          WHERE id = ${renderId}
        `;
        console.log(`[renders] id=${renderId} gen_step=proof_ready`);
        status = "proof_ready";
        if (claimId !== null) {
          await sql`
            UPDATE claims SET render_status = 'proof_ready', puppet_image_url = ${gen.resultData}
            WHERE id = ${claimId}
          `;
        }
      } else if (gen) {
        console.log(`[renders] id=${renderId} gen_step=provider_failed error=${gen.error}`);
        await sql`
          UPDATE renders SET provider_error = ${gen.error}, gen_step = 'provider_failed', updated_at = now()
          WHERE id = ${renderId}
        `;
      }
    }
    return NextResponse.json({ id: renderId, status, provider: providerConfigured ? "on" : "off" }, { status: 201 });
  } catch {
    return registerDown();
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  const residentId = url.searchParams.get("id");
  const residentEmail = (url.searchParams.get("email") || "").trim().toLowerCase();

  // Resident read: one render, for its own resident, email checked
  // against the row exactly like the approve route. This is how the
  // proof panel fetches the generated proof (result_data). The
  // photo itself is never returned here.
  if (residentId && residentEmail) {
    if (!dbConfigured) return registerDown();
    const id = Number(residentId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A render id is required." }, { status: 400 });
    }
    try {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, email, status, result_url, result_data, rerolls, provider_error, gen_step, updated_at
        FROM renders WHERE id = ${id}
      `;
      if (!rows.length) {
        return NextResponse.json({ error: "That render does not exist." }, { status: 404 });
      }
      const r = rows[0];
      if (String(r.email || "").toLowerCase() !== residentEmail) {
        return NextResponse.json(
          { error: "That email does not match this puppet. Use the email you claimed with." },
          { status: 403 }
        );
      }
      return NextResponse.json({
        render: {
          id: r.id,
          status: r.status,
          result_url: r.result_url || null,
          result_data: r.result_data || null,
          rerolls: r.rerolls,
          // The resident's own render, so the generation trail is
          // theirs to read: gen_step says where generation got to,
          // provider_error says why it fell back, if it did.
          provider_error: r.provider_error || null,
          gen_step: r.gen_step || null,
          updated_at: r.updated_at,
        },
      });
    } catch {
      return registerDown();
    }
  }

  const gate = adminGate(request);
  if (gate) return gate;
  if (!dbConfigured) return registerDown();
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT id, claim_id, email, photo_data, spec, status, result_url, rerolls, created_at, updated_at
      FROM renders
      WHERE status IN ('queued', 'proof_ready', 'reroll_requested')
      ORDER BY created_at ASC
    `;
    return NextResponse.json({ renders: rows });
  } catch {
    return registerDown();
  }
}

export async function PATCH(request) {
  const gate = adminGate(request);
  if (gate) return gate;
  if (!dbConfigured) return registerDown();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That update could not be read." }, { status: 400 });
  }

  const id = Number.isInteger(body?.id) ? body.id : null;
  const status = String(body?.status || "");
  const resultUrl =
    typeof body?.resultUrl === "string" && body.resultUrl.trim()
      ? body.resultUrl.trim().slice(0, 1000)
      : null;

  if (id === null) {
    return NextResponse.json({ error: "A render id is required." }, { status: 400 });
  }
  if (!ADMIN_STATUSES.includes(status)) {
    return NextResponse.json(
      { error: "Status must be proof_ready, approved, or live." },
      { status: 400 }
    );
  }
  if (status === "proof_ready" && !resultUrl) {
    return NextResponse.json(
      { error: "A proof needs a resultUrl, the proof image." },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const existing = await sql`SELECT id, claim_id, result_url, result_data FROM renders WHERE id = ${id}`;
    if (!existing.length) {
      return NextResponse.json({ error: "That render does not exist." }, { status: 404 });
    }
    // An automated render carries its image in result_data rather
    // than result_url; going live can use either as the portrait.
    const finalUrl = resultUrl || existing[0].result_url || existing[0].result_data;
    if (status === "live" && !finalUrl) {
      return NextResponse.json(
        { error: "A live render needs a resultUrl, the finished puppet image." },
        { status: 400 }
      );
    }
    const rows = resultUrl
      ? await sql`
          UPDATE renders
          SET status = ${status}, result_url = ${resultUrl}, updated_at = now()
          WHERE id = ${id}
          RETURNING id, claim_id, status, result_url, rerolls
        `
      : await sql`
          UPDATE renders
          SET status = ${status}, updated_at = now()
          WHERE id = ${id}
          RETURNING id, claim_id, status, result_url, rerolls
        `;
    const render = rows[0];
    if (render.claim_id !== null && render.claim_id !== undefined) {
      if (status === "live") {
        await sql`
          UPDATE claims SET render_status = 'live', puppet_image_url = ${finalUrl}
          WHERE id = ${render.claim_id}
        `;
      } else {
        await sql`UPDATE claims SET render_status = ${status} WHERE id = ${render.claim_id}`;
      }
    }
    return NextResponse.json({ render });
  } catch {
    return registerDown();
  }
}
