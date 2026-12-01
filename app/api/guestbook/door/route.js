// The guestbook door: a plot setting the resident owns.
//
// POST accepts { plotId, email, open }. The gate is the claim on
// the plot: the email must own it, the same email match the proof
// gate and the stitch tools run on. Closed means the plot takes
// no new stitches and the panel shows the closed line in place of
// the form. Open is the default: a plot with no settings row has
// its door open.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { ownerGateCheck, getClaimForPlot, setDoorOpen } from "../../../../lib/guestbook";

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
    return NextResponse.json({ error: "That plot does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "Enter the email you claimed with, so we know this plot is yours." },
      { status: 400 }
    );
  }

  if (typeof body?.open !== "boolean") {
    return NextResponse.json({ error: "Say whether the door is open or closed." }, { status: 400 });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const claim = await getClaimForPlot(sql, plotId);
    const gate = ownerGateCheck({ claim, email });
    if (!gate.ok) {
      return NextResponse.json(
        { error: "Only the resident of this plot can move their door. The email must match the email on their claim." },
        { status: 403 }
      );
    }

    await setDoorOpen(sql, plotId, body.open);
    return NextResponse.json({ plotId, guestbookOpen: body.open });
  } catch {
    return unavailable();
  }
}
