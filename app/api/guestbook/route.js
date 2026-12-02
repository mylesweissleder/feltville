// Stitches API: the guestbook register.
//
// GET ?plotId= returns the plot's public stitches: the pinned one
// first, then newest first, at most 50, plus the true count of
// visible stitches and whether the resident's door is open. No
// emails, no hidden stitches, ever. With no register configured
// the answer is an empty, open guestbook, so the village stands.
//
// POST leaves a stitch: { plotId, name, email, body, hometown?,
// authorPlotId? }. The published text filter is the gate, the
// same civility rules as the signs. A resident signing from their
// own claim passes authorPlotId, and the stitch takes the claim's
// name and hometown; a guest signs with the name they typed.
// Rate guards: one stitch per person on one plot per day (409),
// one stitch per person per hour across the village (429). A
// closed door refuses new stitches with a 403.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import {
  prepareNoteBody,
  checkPublicText,
  resolveAuthorIdentity,
  rateGuardCheck,
  signingDoorCheck,
  publicNote,
  publicNotesFrom,
  getClaimForPlot,
  listNotesForPlot,
  countVisibleNotes,
  countNotesOnPlotSince,
  countNotesSince,
  insertNote,
  getDoorOpen,
} from "../../../lib/guestbook";
import { handlesByPlotId, getHandleForEmail } from "../../../lib/handles";
import { stitchAlertDecision } from "../../../lib/mailTemplates";
import { queueStitchAlertMail } from "../../../lib/mail";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function GET(request) {
  const plotId = new URL(request.url).searchParams.get("plotId") || "";
  if (!PLOT_BY_ID[plotId]) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }
  if (!dbConfigured) {
    return NextResponse.json({ notes: [], count: 0, doorOpen: true, dbConnected: false });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const [rows, count, doorOpen] = await Promise.all([
      listNotesForPlot(sql, plotId),
      countVisibleNotes(sql, plotId),
      getDoorOpen(sql, plotId),
    ]);
    // A stitch signed by a resident who holds a handle carries
    // the handle as its signature: the join runs through the
    // author's plot to their claim's handle, server side, and
    // only the handle (public by design) joins the note.
    const byPlot = await handlesByPlotId(sql).catch(() => new Map());
    const notes = publicNotesFrom(rows).map((n) => ({
      ...n,
      author_handle: n.author_plot_id ? byPlot.get(n.author_plot_id) || null : null,
    }));
    return NextResponse.json({
      notes,
      count,
      doorOpen,
      dbConnected: true,
    });
  } catch {
    // A database hiccup must never take the village down with it.
    return NextResponse.json({ notes: [], count: 0, doorOpen: true, dbConnected: false });
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That stitch could not be read." }, { status: 400 });
  }

  const plotId = String(body?.plotId || "");
  if (!PLOT_BY_ID[plotId]) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed to leave a stitch. It is never shown. It is how we count one stitch a day." },
      { status: 400 }
    );
  }

  const prepared = prepareNoteBody(body?.body);
  if (!prepared.ok) {
    return NextResponse.json({ error: prepared.error, field: "body" }, { status: 400 });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    // The door first: a closed door takes no new stitches, whoever
    // is knocking.
    const door = signingDoorCheck(await getDoorOpen(sql, plotId));
    if (!door.ok) {
      return NextResponse.json({ error: door.error }, { status: door.status });
    }

    // Who is signing. A resident signing from their own claim
    // carries the claim's name and hometown; the claim must exist.
    // Without one, this is a guest stitch and the typed name has
    // to stand on its own.
    let claim = null;
    const authorPlotId = String(body?.authorPlotId || "");
    if (authorPlotId && PLOT_BY_ID[authorPlotId]) {
      claim = await getClaimForPlot(sql, authorPlotId);
    }
    if (!claim) {
      const nameCheck = checkPublicText(body?.name, "name");
      if (!nameCheck.ok) {
        return NextResponse.json({ error: nameCheck.error, field: "name" }, { status: 400 });
      }
      if (!nameCheck.text) {
        return NextResponse.json(
          { error: "Sign your stitch with your name, so the neighbour knows who stopped by.", field: "name" },
          { status: 400 }
        );
      }
      const hometownRaw = String(body?.hometown || "").trim();
      if (hometownRaw) {
        const townCheck = checkPublicText(hometownRaw, "hometown");
        if (!townCheck.ok) {
          return NextResponse.json({ error: townCheck.error, field: "hometown" }, { status: 400 });
        }
      }
    }
    const identity = resolveAuthorIdentity({
      claim,
      name: body?.name,
      hometown: body?.hometown,
    });

    // The rate guards: one stitch on this plot today, one stitch
    // anywhere in the last hour.
    const now = Date.now();
    const [onPlotToday, inVillageHour] = await Promise.all([
      countNotesOnPlotSince(sql, email, plotId, new Date(now - 24 * 3600 * 1000).toISOString()),
      countNotesSince(sql, email, new Date(now - 3600 * 1000).toISOString()),
    ]);
    const guard = rateGuardCheck({ notesOnPlotToday: onPlotToday, notesInVillageHour: inVillageHour });
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const row = await insertNote(sql, {
      plotId,
      authorName: identity.authorName,
      authorEmail: email,
      authorPlotId: identity.authorPlotId,
      authorHometown: identity.authorHometown,
      body: prepared.body,
    });

    // The stitch alert rides out after this response, when the
    // home has a real owner who is not the author (the decision
    // is the templates module's; cast homes have no claim and
    // never alert). Its own try wraps it: a mail failure is the
    // mail_log's business and never fails the stitch.
    try {
      const ownerClaim = await getClaimForPlot(sql, plotId);
      const decision = stitchAlertDecision({ claim: ownerClaim, authorEmail: email, note: row });
      if (decision.send) {
        // The author as the village shows them: their @handle
        // when they hold one (a resident author carries their
        // claim, resolved above), else the name on the stitch.
        let authorDisplay = identity.authorName;
        if (claim) {
          const authorHandle = await getHandleForEmail(sql, claim.email).catch(() => null);
          if (authorHandle?.handle) authorDisplay = `@${authorHandle.handle}`;
        }
        const ownerHandle = await getHandleForEmail(sql, ownerClaim.email).catch(() => null);
        queueStitchAlertMail({
          to: ownerClaim.email,
          ownerName: ownerClaim.resident_name,
          plotId,
          handle: ownerHandle?.handle || null,
          stitchBody: row.body,
          authorDisplay,
        });
      }
    } catch {
      // The stitch is saved; the letter is a courtesy on top.
    }

    return NextResponse.json({ note: publicNote(row) }, { status: 201 });
  } catch {
    return unavailable();
  }
}
