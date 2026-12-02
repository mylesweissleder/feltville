// The party wall API: one shared guestbook for the street.
//
// GET ?blockId= returns the block's latest party's wall: the
// notes (newest first, at most 50), the true count, and
// whether the wall still takes notes. The wall is readable
// forever; it takes notes only during the party week.
//
// POST leaves a note on the wall: { blockId, name, email,
// body, hometown?, authorPlotId? }. The rules are the
// stitches' rules, honestly fitted (lib/guestbook.js): the
// published text filter is the gate, a resident signing from
// their own claim carries their address, a guest signs with
// the name they typed, and the rate guards are one note per
// person on this wall per day (409) and one per person per
// hour across the party walls (429). A wall has no single
// owner, so there is no door and no moderation here: the
// filter is the gate, the way it is for stitches. Emails
// are identity only and never returned.

import { NextResponse } from "next/server";
import { BLOCK_BY_ID, PLOT_BY_ID } from "../../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import {
  prepareNoteBody,
  checkPublicText,
  resolveAuthorIdentity,
  rateGuardCheck,
  publicNote,
  publicNotesFrom,
  getClaimForPlot,
} from "../../../../lib/guestbook";
import { handlesByPlotId } from "../../../../lib/handles";
import {
  getLatestPartyForBlock,
  publicParty,
  partyWallOpenAt,
  PARTY_WALL_CLOSED_COPY,
  listWallNotes,
  countWallNotesOnPartySince,
  countWallNotesSince,
  insertWallNote,
} from "../../../../lib/parties";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function GET(request) {
  const blockId = new URL(request.url).searchParams.get("blockId") || "";
  if (!BLOCK_BY_ID[blockId]) {
    return NextResponse.json({ error: "That street does not exist in Feltville." }, { status: 400 });
  }
  if (!dbConfigured) {
    return NextResponse.json({ party: null, notes: [], count: 0, wallOpen: false, dbConnected: false });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const party = await getLatestPartyForBlock(sql, blockId);
    if (!party) {
      return NextResponse.json({ party: null, notes: [], count: 0, wallOpen: false, dbConnected: true });
    }
    const rows = await listWallNotes(sql, party.id);
    const byPlot = await handlesByPlotId(sql).catch(() => new Map());
    const notes = publicNotesFrom(rows).map((n) => ({
      ...n,
      author_handle: n.author_plot_id ? byPlot.get(n.author_plot_id) || null : null,
    }));
    const nowMs = Date.now();
    return NextResponse.json({
      party: publicParty(party, nowMs),
      notes,
      count: rows.filter((r) => !r.hidden).length,
      wallOpen: partyWallOpenAt(party, nowMs),
      dbConnected: true,
    });
  } catch {
    return NextResponse.json({ party: null, notes: [], count: 0, wallOpen: false, dbConnected: false });
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That note could not be read." }, { status: 400 });
  }

  const blockId = String(body?.blockId || "");
  if (!BLOCK_BY_ID[blockId]) {
    return NextResponse.json({ error: "That street does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed to leave a note. It is never shown. It is how we count one note a day." },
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

    const party = await getLatestPartyForBlock(sql, blockId);
    if (!party) {
      return NextResponse.json(
        { error: "This street has not had a block party yet." },
        { status: 404 }
      );
    }
    // The week's end is the wall's only door: while the
    // party runs the wall takes notes, after it the wall is
    // read only, for good.
    if (!partyWallOpenAt(party, Date.now())) {
      return NextResponse.json({ error: PARTY_WALL_CLOSED_COPY }, { status: 403 });
    }

    // Who is signing, the guestbook's own reading: a
    // resident signing from their claim carries the claim's
    // name and hometown; a guest's typed name stands alone.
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
          { error: "Sign your note with your name, so the street knows who stopped by.", field: "name" },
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

    // The rate guards, counted on the wall: one note on
    // this wall today, one note on any wall in the hour.
    const now = Date.now();
    const [onWallToday, onWallsHour] = await Promise.all([
      countWallNotesOnPartySince(sql, email, party.id, new Date(now - 24 * 3600 * 1000).toISOString()),
      countWallNotesSince(sql, email, new Date(now - 3600 * 1000).toISOString()),
    ]);
    const guard = rateGuardCheck({ notesOnPlotToday: onWallToday, notesInVillageHour: onWallsHour });
    if (!guard.ok) {
      return NextResponse.json(
        {
          error:
            guard.reason === "plot-day"
              ? "You left a note on this wall today. One a day keeps it neighborly. Come back tomorrow."
              : guard.error,
        },
        { status: guard.status }
      );
    }

    const row = await insertWallNote(sql, {
      partyId: party.id,
      blockId,
      authorName: identity.authorName,
      authorEmail: email,
      authorPlotId: identity.authorPlotId,
      authorHometown: identity.authorHometown,
      body: prepared.body,
    });

    return NextResponse.json({ note: publicNote(row) }, { status: 201 });
  } catch {
    return unavailable();
  }
}
