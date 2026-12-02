// Stitches: the guestbook, reimagined.
//
// A guestbook entry in Feltville is not a comment in a thread. It
// is a small felt patch stitched onto a line across the resident's
// plot, in the scene itself. One line, 140 letters at most, signed
// with a name. Neighbors sign from their own plot and carry their
// address; guests sign with a name and, if they like, a hometown.
//
// The rules, as ruled:
// - The published text filter is the gate, the same civility rules
//   as the signs (lib/village.js publishedTextIssue). No viewpoint
//   rules. A hard trip is refused with the stitch kit copy; a lone
//   mild word is starred and the stitch goes up, the same soft
//   exception the global message gets.
// - Resident notes and guest notes are both instant. The filter is
//   the gate, not a queue.
// - One stitch per person per plot per day, and one stitch per
//   person per hour across the whole village. A patch a day keeps
//   the line neighborly and keeps one voice from filling a fence.
// - The plot's resident can hide a stitch, pin one (one pin per
//   plot), or close their door. A closed door takes no new
//   stitches until it opens again.
// - Emails are identity, like everywhere in Feltville: they gate
//   the rate limits and the owner tools, and they are never
//   returned in any public shape.
//
// The pure rules at the top import only the village filter, so
// scripts/test-guestbook.mjs can exercise them directly. The
// queries below take the Neon sql client and are server only.

import { publishedTextIssue, starMildWords } from "./village.js";
import { claimOccupiesHome } from "./claimCaps.js";

export const NOTE_MAX = 140;
export const NOTES_PAGE_MAX = 50;
export const STITCH_KIT_COPY = "The stitch kit cannot sew that one. Try another way of saying it.";
export const DOOR_CLOSED_COPY = "Their door is closed right now.";

// The patch palette: the village felt tones, the same set the
// puppets wear (FELT_COLORS in lib/village.js), led by Village
// Rust. A stitch takes its color by its place in the list, so a
// line of patches reads as mixed felt scraps, not a uniform.
export const PATCH_COLORS = [
  "#b4552d",
  "#d9a441",
  "#7d9b76",
  "#5b8e99",
  "#a2678a",
  "#c44f4f",
  "#8a6fb8",
  "#4f7d5a",
  "#d97b8f",
  "#c96f4a",
];

export function patchColorFor(index) {
  const i = Number.isFinite(index) ? Math.abs(Math.floor(index)) : 0;
  return PATCH_COLORS[i % PATCH_COLORS.length];
}

// The body of a stitch, ready to store: trimmed, length checked,
// filter checked. A hard trip is refused with the stitch kit copy.
// A lone mild word is starred and let through, the soft exception
// the global message gets on signs.
export function prepareNoteBody(body) {
  const text = String(body || "").trim();
  if (!text) {
    return { ok: false, error: "Write a line first. A stitch needs a few words." };
  }
  if (text.length > NOTE_MAX) {
    return {
      ok: false,
      error: `A stitch is ${NOTE_MAX} letters at most. This one runs ${text.length}.`,
    };
  }
  const issue = publishedTextIssue(text);
  if (issue && !issue.mild) {
    return { ok: false, error: STITCH_KIT_COPY };
  }
  return { ok: true, body: issue ? starMildWords(text) : text };
}

// A public name (a guest's signing name, a guest hometown): any
// filter trip refuses it, the way a gift's giver name is refused.
// Names get no starring anywhere in the village.
export function checkPublicText(text, what) {
  const clean = String(text || "").trim();
  if (publishedTextIssue(clean)) {
    return { ok: false, error: `The stitch kit cannot sew that ${what}. Try another way of writing it.` };
  }
  return { ok: true, text: clean };
}

// Who is signing: a resident signing from their own claim carries
// the claim's name and hometown, and their plot id marks them as a
// neighbor wherever the stitch shows. A guest carries the name
// and hometown they typed. The route resolves the claim first;
// this shapes the answer either way.
export function resolveAuthorIdentity({ claim, name, hometown }) {
  if (claim) {
    return {
      authorName: claim.resident_name || "A neighbor",
      authorHometown: claim.hometown || null,
      authorPlotId: claim.plot_id || null,
    };
  }
  return {
    authorName: String(name || "").trim().slice(0, 40),
    authorHometown: String(hometown || "").trim().slice(0, 60) || null,
    authorPlotId: null,
  };
}

// The rate guards, as counts the route reads from the register:
// one stitch per person on one plot per day, one stitch per
// person per hour across the village. The route maps the reason
// onto the status code carried here.
export function rateGuardCheck({ notesOnPlotToday = 0, notesInVillageHour = 0 } = {}) {
  if (notesOnPlotToday >= 1) {
    return {
      ok: false,
      reason: "plot-day",
      status: 409,
      error: "You left a stitch on this home today. One a day keeps it neighborly. Come back tomorrow.",
    };
  }
  if (notesInVillageHour >= 1) {
    return {
      ok: false,
      reason: "village-hour",
      status: 429,
      error: "One stitch an hour, village wide. Slow down, visit a few homes, then stitch again.",
    };
  }
  return { ok: true, reason: null };
}

// The door: a plot setting the resident owns. Closed means no new
// stitches, and the panel shows the closed line in place of the
// form.
export function signingDoorCheck(doorOpen) {
  if (doorOpen) return { ok: true };
  return { ok: false, status: 403, error: DOOR_CLOSED_COPY };
}

// The owner gate for the moderate and door routes: the email must
// own the saved claim on the plot, the same email match the proof
// gate runs on. Case and spacing never matter.
export function ownerGateCheck({ claim, email }) {
  if (!claim) return { ok: false, reason: "no-claim" };
  const owner = String(claim.email || "").trim().toLowerCase();
  const given = String(email || "").trim().toLowerCase();
  if (!owner || !given || owner !== given) return { ok: false, reason: "not-owner" };
  return { ok: true, reason: null };
}

// The public shape of one stitch. Never an email, never a hidden
// flag: hidden stitches do not reach this shape at all.
export function publicNote(row) {
  if (!row) return null;
  return {
    id: row.id,
    author_name: row.author_name,
    author_plot_id: row.author_plot_id || null,
    author_hometown: row.author_hometown || null,
    body: row.body,
    pinned: Boolean(row.pinned),
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at || null,
  };
}

function noteTime(row) {
  const v = row?.created_at;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

// The display list for one plot, from raw register rows: hidden
// stitches are dropped, the pinned stitch leads, the rest run
// newest first, and the list caps at NOTES_PAGE_MAX.
export function publicNotesFrom(rows) {
  const visible = (Array.isArray(rows) ? rows : []).filter((r) => r && !r.hidden);
  visible.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const dt = noteTime(b) - noteTime(a);
    if (dt !== 0) return dt;
    return (b.id || 0) - (a.id || 0);
  });
  return visible.slice(0, NOTES_PAGE_MAX).map(publicNote);
}

// One pin per plot: pinning a stitch unpins whichever stitch held
// the pin. The route applies this plan to the register.
export function pinPlan(rows, noteId) {
  const unpin = (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.pinned && r.id !== noteId)
    .map((r) => r.id);
  return { pin: noteId, unpin };
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.

// The claim that owns this plot right now. A plot can carry
// old released rows beside its live claim (the register
// never deletes), so the owner is the row that still holds
// the home: a released claim's owner no longer moderates
// the door, and is no longer mailed its stitch alerts.
export async function getClaimForPlot(sql, plotId) {
  const rows = await sql`
    SELECT id, plot_id, email, resident_name, hometown, payment_status, created_at
    FROM claims
    WHERE plot_id = ${plotId}
    ORDER BY created_at DESC
  `;
  return rows.find((r) => claimOccupiesHome(r)) || null;
}

// Every stitch on a plot, hidden ones included: the public list is
// shaped from these rows by publicNotesFrom, and the owner tools
// read the same rows to plan a pin.
export async function listNotesForPlot(sql, plotId) {
  return sql`
    SELECT id, plot_id, author_name, author_plot_id, author_hometown, body, hidden, pinned, created_at
    FROM guestbook_notes
    WHERE plot_id = ${plotId}
    ORDER BY created_at DESC, id DESC
  `;
}

export async function countVisibleNotes(sql, plotId) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM guestbook_notes
    WHERE plot_id = ${plotId} AND hidden = false
  `;
  return rows[0]?.n || 0;
}

export async function countNotesOnPlotSince(sql, email, plotId, sinceIso) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM guestbook_notes
    WHERE author_email = ${email} AND plot_id = ${plotId} AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}

export async function countNotesSince(sql, email, sinceIso) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM guestbook_notes
    WHERE author_email = ${email} AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}

export async function insertNote(sql, { plotId, authorName, authorEmail, authorPlotId, authorHometown, body }) {
  const rows = await sql`
    INSERT INTO guestbook_notes (plot_id, author_name, author_email, author_plot_id, author_hometown, body)
    VALUES (${plotId}, ${authorName}, ${authorEmail}, ${authorPlotId}, ${authorHometown}, ${body})
    RETURNING id, plot_id, author_name, author_plot_id, author_hometown, body, hidden, pinned, created_at
  `;
  return rows[0] || null;
}

export async function getNoteById(sql, noteId) {
  const rows = await sql`
    SELECT id, plot_id, author_name, author_plot_id, author_hometown, body, hidden, pinned, created_at
    FROM guestbook_notes
    WHERE id = ${noteId}
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function setNoteHidden(sql, noteId, hidden) {
  const rows = await sql`
    UPDATE guestbook_notes
    SET hidden = ${hidden}
    WHERE id = ${noteId}
    RETURNING id, hidden, pinned
  `;
  return rows[0] || null;
}

export async function setNotePinned(sql, noteId, pinned) {
  const rows = await sql`
    UPDATE guestbook_notes
    SET pinned = ${pinned}
    WHERE id = ${noteId}
    RETURNING id, hidden, pinned
  `;
  return rows[0] || null;
}

// The door setting for a plot. No row means the default: open.
export async function getDoorOpen(sql, plotId) {
  const rows = await sql`
    SELECT guestbook_open
    FROM plot_settings
    WHERE plot_id = ${plotId}
    LIMIT 1
  `;
  if (!rows.length) return true;
  return Boolean(rows[0].guestbook_open);
}

export async function setDoorOpen(sql, plotId, open) {
  const rows = await sql`
    INSERT INTO plot_settings (plot_id, guestbook_open)
    VALUES (${plotId}, ${open})
    ON CONFLICT (plot_id) DO UPDATE SET guestbook_open = EXCLUDED.guestbook_open
    RETURNING plot_id, guestbook_open
  `;
  return rows[0] || null;
}
