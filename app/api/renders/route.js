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
//   Renders with no claim are free previews and are capped server
//   side (lib/renderCaps.js): per email per day, per connection
//   per hour, counted before the row exists so a denial costs no
//   provider spend. Claim renders are never capped here.
// GET (resident): ?id=<render id>&email=<email> returns that
//   render's status and generated proof, email checked against the
//   row, the same pattern as the approve route.
// GET (public proof): ?id=<render id> with no email returns the
//   proof view only (lib/proofView.js): the generated puppet image
//   and its status, so the proof ready letter's link can show the
//   puppet first, before any email is typed. The photo, the
//   owner's email, and the spec are never in that shape.
// GET (resident, by email): ?email=<email> with no id returns
//   that email's newest unattached preview render in the same
//   public proof shape, or null. The claim panel's puppet guard
//   reads it before a claim can proceed with the parts spec.
// GET (admin): lists the renders waiting on the workshop (queued,
//   proof_ready, reroll_requested), photo included. Admin means the
//   x-admin-token header matches RENDER_ADMIN_TOKEN.
// PATCH (admin): moves a render to proof_ready (with a resultUrl),
//   approved, or live, and handles the exceptions the automated
//   flow cannot: prestige renders, crew shots, extra re-rolls.
//   Moving a render to proof_ready with a fresh image is an admin
//   granted extra proof; those are capped per render row and every
//   admin action is logged with the running count. When
//   a render goes live and belongs to a claim, the claim takes the
//   image as its puppet portrait and its render_status follows.
//
// When RENDER_ADMIN_TOKEN is not set, admin GET and PATCH answer
// 503: the workshop door stays shut until the token exists.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { providerConfigured, generatePuppet } from "../../../lib/renderProvider";
import { queueProofReadyMail } from "../../../lib/mail";
import { publicProofOf } from "../../../lib/proofView";
import { publishedTextIssue, SIGN_PAINTER_COPY } from "../../../lib/village";
import {
  ADMIN_REROLL_LIMIT,
  previewCapDecision,
  adminRerollDecision,
} from "../../../lib/renderCaps";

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

// Free preview caps (lib/renderCaps.js): the words a capped
// visitor reads. A claim makes the puppet for real, so both lines
// point there.
const PREVIEW_CAP_EMAIL_COPY =
  "That email has had its free previews for today. Claim a home and your puppet gets made for real.";
const PREVIEW_CAP_IP_COPY =
  "Too many free previews have come from this connection in the last hour. Wait a bit and try again, or claim a home and your puppet gets made for real.";

// The source connection, for the per IP preview backstop. Vercel
// passes the client address in x-forwarded-for, first entry first;
// x-real-ip is the fallback. Absent both, there is no address to
// count and the backstop simply does not apply.
function sourceIpOf(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return null;
}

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
      { error: "A valid email is needed. It is how we know the puppet is yours." },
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
  // The spec's free text line is published text (it flavors the
  // render and can surface with the puppet), so it passes the same
  // filter as the sign. A trip is the same friendly 400.
  if (spec.freeText && publishedTextIssue(spec.freeText)) {
    return NextResponse.json({ error: SIGN_PAINTER_COPY, field: "freeText" }, { status: 400 });
  }
  const claimIdRaw = body?.claimId;
  const claimId = Number.isInteger(claimIdRaw) && claimIdRaw > 0 ? claimIdRaw : null;
  const sourceIp = sourceIpOf(request);

  try {
    await ensureSchema();
    const sql = getSql();

    let claimName = null;
    let claimPlotId = null;
    if (claimId !== null) {
      const claims = await sql`SELECT id, email, resident_name, plot_id FROM claims WHERE id = ${claimId}`;
      if (!claims.length) {
        return NextResponse.json({ error: "That claim does not exist in the register." }, { status: 400 });
      }
      if (String(claims[0].email || "").toLowerCase() !== email) {
        return NextResponse.json(
          { error: "That email does not match the claim. Use the email you claimed with." },
          { status: 403 }
        );
      }
      claimName = claims[0].resident_name || null;
      claimPlotId = claims[0].plot_id || null;
    }

    // Free preview caps (lib/renderCaps.js): a render with no
    // claim is a free preview, and previews cost real provider
    // money. The browser rule alone could be walked around by
    // calling this route directly, so the counts are checked here,
    // before the row exists and before any provider call: a denial
    // creates nothing and spends nothing. Rows whose provider call
    // failed outright do not count against the email, so an outage
    // never locks a real person out. Claim renders skip all of
    // this; the approve route's tier limits govern them.
    if (claimId === null) {
      const emailRows = await sql`
        SELECT count(*)::int AS n FROM renders
        WHERE email = ${email}
          AND claim_id IS NULL
          AND provider_error IS NULL
          AND created_at > now() - interval '24 hours'
      `;
      let ipCount = null;
      if (sourceIp) {
        const ipRows = await sql`
          SELECT count(*)::int AS n FROM renders
          WHERE source_ip = ${sourceIp}
            AND claim_id IS NULL
            AND created_at > now() - interval '1 hour'
        `;
        ipCount = ipRows[0].n;
      }
      const decision = previewCapDecision({ emailCount: emailRows[0].n, ipCount });
      if (!decision.allow) {
        console.log(
          `[renders] preview denied reason=${decision.reason} email_count=${emailRows[0].n} ip_count=${ipCount}`
        );
        return NextResponse.json(
          { error: decision.reason === "ip" ? PREVIEW_CAP_IP_COPY : PREVIEW_CAP_EMAIL_COPY },
          { status: 429 }
        );
      }
    }

    const rows = await sql`
      INSERT INTO renders (claim_id, email, photo_data, spec, status, source_ip)
      VALUES (${claimId}, ${email}, ${photoData}, ${JSON.stringify(spec)}::jsonb, 'queued', ${sourceIp})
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
        // The status change itself is the proof letter's guard:
        // the update only lands on a row not already sitting at
        // proof_ready, and the letter is queued only when a row
        // comes back, so a doubled write can never mail twice
        // (the decision rules live in lib/mailTemplates.js). The
        // letter rides out after this response, and a mail
        // failure never touches the render.
        const moved = await sql`
          UPDATE renders SET status = 'proof_ready', result_data = ${gen.resultData}, provider_error = NULL, gen_step = 'proof_ready', updated_at = now()
          WHERE id = ${renderId} AND status <> 'proof_ready'
          RETURNING id
        `;
        if (moved.length) {
          queueProofReadyMail({
            to: email,
            name: claimName,
            fromStatus: "queued",
            source: "auto",
            plotId: claimPlotId,
            renderId,
          });
        }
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

  // Public proof read: an id and no email. This is the door the
  // proof ready letter's link walks through: the generated puppet
  // and its status, picked field by field (lib/proofView.js). The
  // puppet is the picture that becomes the resident's public
  // portrait; the original photo, the owner's email, and the spec
  // stay off this path entirely. Acting on the proof still takes
  // the owner's email, at the approve route.
  if (residentId) {
    const id = Number(residentId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A render id is required." }, { status: 400 });
    }
    if (!dbConfigured) return registerDown();
    try {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, status, result_url, result_data
        FROM renders WHERE id = ${id}
      `;
      if (!rows.length) {
        return NextResponse.json({ error: "That render does not exist." }, { status: 404 });
      }
      return NextResponse.json({ render: publicProofOf(rows[0]) });
    } catch {
      return registerDown();
    }
  }

  // Resident read by email, one row: the email's newest preview
  // render that no claim has taken yet, in a state the claim
  // panel's puppet guard (lib/claimGuard.js) acts on. This is
  // how the panel learns that a photo puppet is waiting before
  // a claim proceeds with the parts spec. The shape is the
  // public proof shape (lib/proofView.js): the proof image and
  // its status. The original photo and the spec are never in
  // it, and the email is the query, never part of the answer.
  if (residentEmail) {
    if (!dbConfigured) return registerDown();
    if (!EMAIL_RE.test(residentEmail) || residentEmail.length > 120) {
      return NextResponse.json({ error: "A valid email is needed." }, { status: 400 });
    }
    try {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, status, result_url, result_data
        FROM renders
        WHERE email = ${residentEmail}
          AND claim_id IS NULL
          AND status IN ('queued', 'proof_ready', 'approved', 'reroll_requested')
        ORDER BY created_at DESC
        LIMIT 1
      `;
      return NextResponse.json({ render: rows.length ? publicProofOf(rows[0]) : null });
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
    const existing = await sql`SELECT id, claim_id, result_url, result_data, admin_rerolls FROM renders WHERE id = ${id}`;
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
    // Admin granted proofs (lib/renderCaps.js): moving a render
    // to proof_ready takes a fresh resultUrl, a new proof made by
    // hand. That is how the workshop grants an extra proof past
    // the resident tier limits, the exception the approve route
    // sends people here for. The kindness is capped per render
    // row, and the grant is counted on the row before it happens.
    const adminUsed = Number(existing[0].admin_rerolls) || 0;
    let adminNext = adminUsed;
    if (status === "proof_ready") {
      const decision = adminRerollDecision({ adminRerolls: adminUsed });
      if (!decision.allow) {
        console.log(
          `[renders-admin] id=${id} action=proof_ready denied admin_rerolls=${adminUsed} cap=${ADMIN_REROLL_LIMIT}`
        );
        return NextResponse.json(
          { error: "That puppet has had its ten extra proofs from the workshop. The last proof stands." },
          { status: 409 }
        );
      }
      adminNext = adminUsed + 1;
    }
    const rows = resultUrl
      ? await sql`
          UPDATE renders
          SET status = ${status}, result_url = ${resultUrl}, admin_rerolls = ${adminNext}, updated_at = now()
          WHERE id = ${id}
          RETURNING id, claim_id, status, result_url, rerolls, admin_rerolls
        `
      : await sql`
          UPDATE renders
          SET status = ${status}, admin_rerolls = ${adminNext}, updated_at = now()
          WHERE id = ${id}
          RETURNING id, claim_id, status, result_url, rerolls, admin_rerolls
        `;
    const render = rows[0];
    // Every admin action lands in the function logs with the
    // running count of granted proofs, so the spend has a trail.
    console.log(`[renders-admin] id=${id} action=${status} admin_rerolls=${render.admin_rerolls}`);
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
