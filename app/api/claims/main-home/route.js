// The main home switch: moving day between a resident's own
// homes (lib/mainHome.js).
//
// POST accepts { plotId, email }. The gate is the claim on the
// plot: the email must own it, the same email match the settle
// route and the Stitches door run (ownerGateCheck in
// lib/guestbook.js), and the claim must still hold its home.
// The switch then moves the is_main flag in the register:
// every other claim under the email loses it, this one takes
// it, and the handle, the Directory badge, and the card lines
// all follow on the next read, because they all read the one
// rule. Switching to the home that is already main is a quiet
// success, never an error.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { ownerGateCheck } from "../../../../lib/guestbook";
import { getClaimRowForSettle } from "../../../../lib/settle";
import { applyMainHomeSwitch, getClaimsForMainHome, mainSwitchPlan } from "../../../../lib/mainHome";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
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

    // The owner gate, on the claim that still holds this home:
    // a released claim's old owner moves nothing.
    const claim = await getClaimRowForSettle(sql, plotId);
    const gate = ownerGateCheck({ claim, email });
    if (!gate.ok) {
      return NextResponse.json(
        { error: "Only the resident of this home can make it their main home. The email must match the email on their claim." },
        { status: 403 }
      );
    }

    const claims = await getClaimsForMainHome(sql, email);
    const plan = mainSwitchPlan({ claims, targetClaimId: claim.id, targetPlotId: plotId });
    if (!plan.ok) {
      return NextResponse.json(
        { error: "This home is not one of your live homes, so it cannot become your main home." },
        { status: 409 }
      );
    }
    if (!plan.alreadyMain) {
      await applyMainHomeSwitch(sql, { email, claimId: claim.id });
    }
    return NextResponse.json({ ok: true, mainPlotId: plotId, alreadyMain: plan.alreadyMain });
  } catch {
    return unavailable();
  }
}
