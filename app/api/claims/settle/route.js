// Settling in API: what a resident adds to their home after the
// claim (the sign, the links, the song or video card, the dress
// up, the bio), moved out of the builder by the funnel flip.
//
// POST accepts { plotId, email, message?, signKind?, links?, embedUrl?,
// puppet?, bio?, house? }. The gate is the claim on the plot: the email must
// own it, the same email match the Stitches door and the proof
// gate run (ownerGateCheck in lib/guestbook.js). The level rules
// are the claim's own, read off its stored tier_price and
// giveaway flag by lib/settle.js: nothing here loosens a rule
// the claims route enforces, and the same filter, clamping, and
// allowlist functions clean what is written.
//
// GET is the owner door's check, and nothing more: given a plot
// and an email, it answers { owner: true } when the email owns
// the live claim on the plot, { owner: false } when it does not.
// It returns no claim and no email, ever: the home page asks it
// so an owner who arrives on a new browser can open their own
// Settling in and deed, the way the proof gate already asks
// about a render. A wrong email is a plain false, not an error.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { ownerGateCheck } from "../../../../lib/guestbook";
import {
  validateSettlePatch,
  settleUpdatesForRow,
  updateClaimSettled,
  getClaimRowForSettle,
  setHousePicks,
} from "../../../../lib/settle";
import { getHandleForEmail } from "../../../../lib/handles";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

function publicClaim(r, handle, housePicks = null) {
  return {
    id: r.id,
    plot_id: r.plot_id,
    house_picks: housePicks,
    resident_name: r.resident_name,
    hometown: r.hometown,
    country: r.country,
    message: r.message,
    sign_kind: r.sign_kind || null,
    bio: r.bio || null,
    tier_price: r.tier_price,
    links: Array.isArray(r.links) ? r.links : [],
    embed_url: r.embed_url || null,
    puppet: r.puppet || null,
    status: r.status,
    gift_giver_name: r.gift_giver_name || null,
    giveaway: Boolean(r.giveaway),
    render_status: r.render_status || "none",
    puppet_image_url: r.puppet_image_url || null,
    handle: handle || null,
    created_at: r.created_at,
  };
}

export async function GET(request) {
  if (!dbConfigured) return unavailable();
  const params = new URL(request.url).searchParams;
  const plotId = String(params.get("plotId") || "");
  if (!PLOT_BY_ID[plotId]) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }
  const email = String(params.get("email") || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json({ owner: false });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const claim = await getClaimRowForSettle(sql, plotId);
    const gate = ownerGateCheck({ claim, email });
    return NextResponse.json({ owner: gate.ok });
  } catch {
    return unavailable();
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That change could not be read." }, { status: 400 });
  }

  const plotId = String(body?.plotId || "");
  if (!PLOT_BY_ID[plotId]) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "Enter the email you claimed with, so we know this home is yours." },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const claim = await getClaimRowForSettle(sql, plotId);
    const gate = ownerGateCheck({ claim, email });
    if (!gate.ok) {
      return NextResponse.json(
        { error: "Only the resident of this home can settle it in. The email must match the email on their claim." },
        { status: 403 }
      );
    }

    const patch = {};
    for (const key of ["message", "signKind", "links", "embedUrl", "puppet", "bio", "house"]) {
      if (Object.prototype.hasOwnProperty.call(body, key)) patch[key] = body[key];
    }
    const verdict = validateSettlePatch({ claim, patch });
    if (!verdict.ok) {
      return NextResponse.json(
        { error: verdict.error, field: verdict.field },
        { status: 400 }
      );
    }

    const full = settleUpdatesForRow(claim, verdict.updates);
    const updated = await updateClaimSettled(sql, claim.id, full);
    if (!updated) return unavailable();
    // The house picks ride beside the claim, in plot_settings:
    // written only when the patch carried them, echoed back on
    // the returned claim so the scene can redraw at once.
    let housePicks = null;
    if (verdict.updates.house !== undefined) {
      const row = await setHousePicks(sql, plotId, verdict.updates.house);
      housePicks = row?.house_picks || verdict.updates.house;
    }
    const handleRow = await getHandleForEmail(sql, email);
    return NextResponse.json({
      claim: publicClaim(updated, handleRow?.handle || null, housePicks),
    });
  } catch {
    return unavailable();
  }
}
