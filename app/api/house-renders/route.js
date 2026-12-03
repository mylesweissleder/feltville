// Your own house API: the house maker.
//
// A resident at the $5 level sends a photo of a house they
// love; the workshop felts it through the same provider as the
// puppets (lib/renderProvider.js) and the proof lands on the
// row, usually inside this request. The resident's approval at
// the approve route is the binding gate, exactly as it is for
// puppets; nobody else judges the house.
//
// POST (owner): { plotId, email, photoData }. The gates run in
//   order, before any provider spend: the plot is real and not
//   a Prestige property, a live claim holds it, the email owns
//   that claim, and the owner stands at the $5 level on some
//   live claim of theirs (lib/houseRender.js). Then the plain
//   limits: one proof already waiting is decided first, three
//   proofs per plot is the cap, and one connection can only
//   start so many makes in an hour.
// GET (public proof): ?id=<render id> with no email returns
//   the felted house and its status only, picked field by
//   field from a column limited read (lib/houseRender.js).
//   The photo and the owner's email are never in that shape
//   or that query: the same discipline as the puppet proof
//   read, so a proof link shows the house first.
// GET (owner): ?id=<render id>&email=<email> returns that
//   render's owner shape, email checked against the row.
// GET (panel): ?plotId=<plot id>&email=<email> returns the
//   settling in panel's whole state for the plot: the latest
//   render, the standing house, and the proof count, behind
//   the same owner gate as the create.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { providerConfigured, generateHouse } from "../../../lib/renderProvider";
import { getClaimRowForSettle } from "../../../lib/settle";
import {
  HOUSE_PROOF_CAP_COPY,
  HOUSE_PROOF_WAITING_COPY,
  HOUSE_LEVEL_COPY,
  HOUSE_PRESTIGE_COPY,
  houseGateDecision,
  houseIpDecision,
  houseRenderIdFromParam,
  proofCapDecision,
  proofsUsedOf,
  publicHouseProofOf,
  ownerHouseRenderOf,
  getClaimsForHouseGate,
  getHouseRendersForPlot,
  getHouseRenderRow,
  countHouseRendersFromIp,
} from "../../../lib/houseRender";

export const dynamic = "force-dynamic";
// Generation runs inside the POST request, like the puppets;
// a make takes under a minute, so the route gets the window.
export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The photo cap, the puppet workshop's own: about 1.5 MB of
// photo becomes roughly 2 MB of base64 text. The panel shrinks
// photos on a canvas before sending, like the builder does.
const MAX_PHOTO_DATA_LENGTH = 2_000_000;

const IP_CAP_COPY =
  "Too many house makes have come from this connection in the last hour. Wait a bit and try again.";
const NOT_OWNER_COPY =
  "Only the resident of this home can ask the house maker. The email must match the email on their claim.";

// The source connection, for the per connection backstop: the
// renders route's own read (x-forwarded-for first entry, then
// x-real-ip; absent both, there is nothing to count).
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

// Run the workshop on one row: the provider call, with the
// gen_step checkpoints written around it the way the puppet
// renders write them, so a failure always leaves evidence on
// the row. A landed proof is the only thing that climbs the
// attempts counter: a failed make never spends a proof.
// Returns the row's status after the attempt.
async function runHouseGeneration(sql, row) {
  const id = row.id;
  if (!providerConfigured) return row.status;
  await sql`
    UPDATE house_renders
    SET provider_error = NULL, gen_step = 'started', updated_at = now()
    WHERE id = ${id}
  `;
  console.log(`[house-renders] id=${id} gen_step=started`);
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
    return row.status;
  }
  if (gen?.ok) {
    await sql`
      UPDATE house_renders
      SET status = 'proof_ready', result_data = ${gen.resultData}, attempts = attempts + 1,
          provider_error = NULL, gen_step = 'proof_ready', updated_at = now()
      WHERE id = ${id}
    `;
    console.log(`[house-renders] id=${id} gen_step=proof_ready`);
    return "proof_ready";
  }
  if (gen) {
    console.log(`[house-renders] id=${id} gen_step=provider_failed error=${gen.error}`);
    await sql`
      UPDATE house_renders SET provider_error = ${gen.error}, gen_step = 'provider_failed', updated_at = now()
      WHERE id = ${id}
    `;
  }
  return row.status;
}

// The panel's state for one plot, behind the owner gate: the
// latest render in its owner shape, the standing house (the
// live row, if one stands), and the proof count. Shared by
// the panel GET here and nothing else; the approve route
// answers for its own actions.
async function panelState(sql, plotId) {
  const rows = await getHouseRendersForPlot(sql, plotId);
  const latest = rows[0] || null;
  const live = rows.find((r) => r.status === "live") || null;
  const proofsUsed = proofsUsedOf(rows);
  const cap = proofCapDecision({ proofsUsed });
  return {
    houseRender: latest ? ownerHouseRenderOf(latest) : null,
    live: live ? ownerHouseRenderOf(live) : null,
    proofsUsed,
    proofsLeft: cap.proofsLeft,
  };
}

export async function POST(request) {
  if (!dbConfigured) return registerDown();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That house request could not be read." }, { status: 400 });
  }

  const plotId = String(body?.plotId || "");
  const plot = PLOT_BY_ID[plotId];
  if (!plot) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed. It is how we know the house is yours." },
      { status: 400 }
    );
  }

  const photoData = typeof body?.photoData === "string" ? body.photoData : "";
  if (!photoData.startsWith("data:image/") || !photoData.includes(",")) {
    return NextResponse.json(
      { error: "A photo is needed to make your house. Upload one and try again." },
      { status: 400 }
    );
  }
  if (photoData.length > MAX_PHOTO_DATA_LENGTH) {
    return NextResponse.json(
      { error: "That photo is too large for the workshop. Pick one under about 1.5 MB." },
      { status: 400 }
    );
  }

  const sourceIp = sourceIpOf(request);

  try {
    await ensureSchema();
    const sql = getSql();

    // The gate, one pure decision over the register's facts:
    // not Prestige, a live claim holds the home, the email
    // owns it, and the owner stands at the $5 level.
    const claim = await getClaimRowForSettle(sql, plotId);
    const claims = await getClaimsForHouseGate(sql, email);
    const gate = houseGateDecision({ plot, claim, email, claims });
    if (!gate.ok) {
      if (gate.reason === "prestige") {
        return NextResponse.json({ error: HOUSE_PRESTIGE_COPY }, { status: 400 });
      }
      if (gate.reason === "level") {
        return NextResponse.json({ error: HOUSE_LEVEL_COPY }, { status: 403 });
      }
      return NextResponse.json({ error: NOT_OWNER_COPY }, { status: 403 });
    }

    const rows = await getHouseRendersForPlot(sql, plotId);
    if (rows.some((r) => r.status === "proof_ready")) {
      return NextResponse.json({ error: HOUSE_PROOF_WAITING_COPY }, { status: 409 });
    }
    const cap = proofCapDecision({ proofsUsed: proofsUsedOf(rows) });
    if (!cap.allow) {
      return NextResponse.json({ error: HOUSE_PROOF_CAP_COPY }, { status: 409 });
    }
    if (sourceIp) {
      const ipCount = await countHouseRendersFromIp(sql, sourceIp);
      if (!houseIpDecision({ ipCount }).allow) {
        console.log(`[house-renders] make denied reason=ip ip_count=${ipCount}`);
        return NextResponse.json({ error: IP_CAP_COPY }, { status: 429 });
      }
    }

    const inserted = await sql`
      INSERT INTO house_renders (plot_id, email, photo_data, status, source_ip)
      VALUES (${plotId}, ${email}, ${photoData}, 'queued', ${sourceIp})
      RETURNING id, status
    `;
    const row = { id: inserted[0].id, status: inserted[0].status, photo_data: photoData };
    const status = await runHouseGeneration(sql, row);
    const state = await panelState(sql, plotId);
    return NextResponse.json({ id: row.id, status, ...state }, { status: 201 });
  } catch {
    return registerDown();
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  const idRaw = url.searchParams.get("id");
  const plotId = url.searchParams.get("plotId") || "";
  const email = (url.searchParams.get("email") || "").trim().toLowerCase();

  // Panel read: the settling in panel's state for one plot,
  // behind the owner gate. A wrong email reads as not the
  // resident, never as the plot's facts.
  if (plotId) {
    if (!PLOT_BY_ID[plotId]) {
      return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Enter the email you claimed with, so we know this home is yours." },
        { status: 400 }
      );
    }
    if (!dbConfigured) return registerDown();
    try {
      await ensureSchema();
      const sql = getSql();
      const claim = await getClaimRowForSettle(sql, plotId);
      const claims = await getClaimsForHouseGate(sql, email);
      const gate = houseGateDecision({ plot: PLOT_BY_ID[plotId], claim, email, claims });
      if (!gate.ok) {
        if (gate.reason === "level") {
          // The panel still opens for a resident under the
          // level: it shows the gate note, not an error wall.
          return NextResponse.json({ level: false, houseRender: null, live: null, proofsUsed: 0, proofsLeft: 0 });
        }
        return NextResponse.json({ error: NOT_OWNER_COPY }, { status: 403 });
      }
      const state = await panelState(sql, plotId);
      return NextResponse.json({ level: true, ...state });
    } catch {
      return registerDown();
    }
  }

  const id = houseRenderIdFromParam(idRaw);

  // Owner read: one render, for its own resident, the email
  // checked against the row exactly like the approve route.
  if (id && email) {
    if (!dbConfigured) return registerDown();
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
      return NextResponse.json({ houseRender: ownerHouseRenderOf(row) });
    } catch {
      return registerDown();
    }
  }

  // Public proof read: an id and no email. The felted house
  // and its status, picked field by field from a column
  // limited query: the photo, the owner's email, and every
  // other column stay off this path entirely.
  if (idRaw !== null) {
    if (!id) {
      return NextResponse.json({ error: "A house render id is required." }, { status: 400 });
    }
    if (!dbConfigured) return registerDown();
    try {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, status, result_data
        FROM house_renders WHERE id = ${id}
      `;
      if (!rows.length) {
        return NextResponse.json({ error: "That house render does not exist." }, { status: 404 });
      }
      return NextResponse.json({ houseRender: publicHouseProofOf(rows[0]) });
    } catch {
      return registerDown();
    }
  }

  return NextResponse.json({ error: "A house render id or a plot id is required." }, { status: 400 });
}
