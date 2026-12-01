// Stitches, owner tools: hide, unhide, pin, unpin.
//
// POST accepts { plotId, email, noteId, action }. The gate is the
// claim on the plot: the email must own it, the same email match
// the proof gate runs on. A hidden stitch leaves every public
// list at once. A plot carries one pin: pinning a stitch unpins
// the one that held it, and pinning also unhides, since a pinned
// stitch nobody can see helps no one.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import {
  ownerGateCheck,
  pinPlan,
  getClaimForPlot,
  listNotesForPlot,
  getNoteById,
  setNoteHidden,
  setNotePinned,
} from "../../../../lib/guestbook";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACTIONS = ["hide", "unhide", "pin", "unpin"];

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

  const noteId = Number.isInteger(body?.noteId) ? body.noteId : null;
  if (noteId === null) {
    return NextResponse.json({ error: "A stitch id is required." }, { status: 400 });
  }

  const action = String(body?.action || "");
  if (!ACTIONS.includes(action)) {
    return NextResponse.json({ error: "Action must be hide, unhide, pin, or unpin." }, { status: 400 });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const claim = await getClaimForPlot(sql, plotId);
    const gate = ownerGateCheck({ claim, email });
    if (!gate.ok) {
      return NextResponse.json(
        { error: "Only the resident of this home can do that. The email must match the email on their claim." },
        { status: 403 }
      );
    }

    const note = await getNoteById(sql, noteId);
    if (!note || note.plot_id !== plotId) {
      return NextResponse.json({ error: "That stitch is not on this home." }, { status: 404 });
    }

    let updated = null;
    if (action === "hide") {
      updated = await setNoteHidden(sql, noteId, true);
    } else if (action === "unhide") {
      updated = await setNoteHidden(sql, noteId, false);
    } else if (action === "unpin") {
      updated = await setNotePinned(sql, noteId, false);
    } else {
      // pin: one pin per plot, and a pinned stitch is a shown one.
      const rows = await listNotesForPlot(sql, plotId);
      const plan = pinPlan(rows, noteId);
      for (const otherId of plan.unpin) {
        await setNotePinned(sql, otherId, false);
      }
      if (note.hidden) await setNoteHidden(sql, noteId, false);
      updated = await setNotePinned(sql, noteId, true);
    }

    return NextResponse.json({
      note: updated
        ? { id: updated.id, hidden: Boolean(updated.hidden), pinned: Boolean(updated.pinned) }
        : { id: noteId },
    });
  } catch {
    return unavailable();
  }
}
