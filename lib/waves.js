// Waves: a one tap, wordless hello on a home.
//
// A stitch takes words. A wave takes none: you stop by, you
// wave, the home feels it. Half the signs on the map already
// say it ("Wave at everyone on this street"), so the wave is
// the village's own gesture, made into the lightest mechanic
// it has. The home shows its wave count and, when the waver is
// a resident who holds a handle, their @name.
//
// The rules:
// - One wave per identity per home per rolling 24 hours. The
//   identity is the waver's email when they give one (a
//   resident waving from their own browser), else the source
//   connection. A second wave inside the window is not an
//   error and never a second row: the register just hands back
//   the counts, the way a second wave back at a neighbour is
//   still friendly.
// - The door rules waves the way it rules stitches: a closed
//   door takes no new waves, with the same closed line.
// - Cast homes can be waved at, the way they can be stitched.
// - Emails and connections are identity only, like everywhere
//   in Feltville: they gate the window and are never returned
//   in any public shape. The handle snapshot on a wave is
//   public by design; it is the name on the waver's door.
//
// The owner signal rides the same register: counts of waves
// and stitches on a home since a moment, so a returning owner
// can be told what is new since their last visit. The wording
// of that line is a pure function here too.
//
// The pure rules at the top import only the guestbook door, so
// scripts/test-waves.mjs can exercise them directly. The
// queries below take the Neon sql client and are server only.

import { signingDoorCheck, DOOR_CLOSED_COPY } from "./guestbook.js";

export const WAVE_WINDOW_MS = 24 * 3600 * 1000;
export const WAVE_WEEK_MS = 7 * WAVE_WINDOW_MS;
export const RECENT_WAVERS_MAX = 3;
export { DOOR_CLOSED_COPY };

// The door: the same plot setting the stitches read. Closed
// means no new waves land, and the refusal is the closed
// door line itself.
export function waveDoorCheck(doorOpen) {
  return signingDoorCheck(doorOpen);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Who is waving, for the window's sake: the email when a valid
// one is given, else the source connection, else nobody the
// register can count (a wave with no identity still lands; it
// just cannot be windowed). An email shaped wave and a
// connection shaped wave are different identities even from
// the same browser: the rule reads the identity the wave
// arrived with, nothing more.
export function waveIdentity({ email, sourceIp } = {}) {
  const clean = String(email || "").trim().toLowerCase();
  if (EMAIL_RE.test(clean) && clean.length <= 120) {
    return { kind: "email", key: clean };
  }
  const ip = String(sourceIp || "").trim();
  if (ip) return { kind: "ip", key: ip.slice(0, 64) };
  return { kind: "anon", key: null };
}

// The window: has this identity already waved at this home in
// the last 24 hours? A yes is not a refusal. The wave is
// already counted, and the answer is the counts with the
// already flag set, so the button can settle.
export function waveWindowCheck({ wavesInWindow = 0 } = {}) {
  if (wavesInWindow >= 1) return { ok: true, already: true };
  return { ok: true, already: false };
}

function rowTime(row) {
  const v = row?.created_at;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

// Rows strictly after a moment: the window, the week, and
// the since counts all read time the same way, so a wave at
// exactly the boundary is outside, one just inside counts.
export function countRowsAfter(rows, sinceMs) {
  if (!Number.isFinite(sinceMs)) return 0;
  return (Array.isArray(rows) ? rows : []).filter((r) => rowTime(r) > sinceMs).length;
}

// The public counts for one home, from its raw wave rows:
// every wave ever, the waves in the last seven days, and up
// to three distinct waver handles, most recent first. Rows
// carry no emails and no connections by the time they reach
// this shape (the list query never selects them).
export function waveCountsFrom(rows, now = Date.now()) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const week = countRowsAfter(list, now - WAVE_WEEK_MS);
  const byRecent = [...list].sort((a, b) => rowTime(b) - rowTime(a) || (b.id || 0) - (a.id || 0));
  const seen = new Set();
  const recentWavers = [];
  for (const r of byRecent) {
    const h = r.waver_handle ? String(r.waver_handle) : "";
    if (!h || seen.has(h)) continue;
    seen.add(h);
    recentWavers.push(h);
    if (recentWavers.length >= RECENT_WAVERS_MAX) break;
  }
  return { total: list.length, week, recentWavers };
}

// The ?since= value on the counts route: an ISO moment, read
// as a millisecond timestamp. Anything else is no moment at
// all, and the route answers without the since counts.
export function parseSinceParam(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : null;
}

function counted(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// The owner's news line, or null when there is no news: the
// panel shows nothing at all on a quiet return. Stitches and
// waves each name themselves, and a lone kind speaks alone.
export function newsLine({ stitches = 0, waves = 0 } = {}) {
  const s = Math.max(0, Math.floor(stitches) || 0);
  const w = Math.max(0, Math.floor(waves) || 0);
  if (!s && !w) return null;
  const parts = [];
  if (s) parts.push(counted(s, "new stitch", "new stitches"));
  if (w) parts.push(counted(w, "new wave", "new waves"));
  return `${parts.join(" and ")} since your last visit.`;
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.

export async function insertWave(sql, { plotId, waverEmail, waverHandle, sourceIp }) {
  const rows = await sql`
    INSERT INTO waves (plot_id, waver_email, waver_handle, source_ip)
    VALUES (${plotId}, ${waverEmail}, ${waverHandle}, ${sourceIp})
    RETURNING id, plot_id, waver_handle, created_at
  `;
  return rows[0] || null;
}

// Every wave on a home, in the only shape the public counts
// read: the handle snapshot and the moment. Identity columns
// never leave the register.
export async function listWavesForPlot(sql, plotId) {
  return sql`
    SELECT id, waver_handle, created_at
    FROM waves
    WHERE plot_id = ${plotId}
    ORDER BY created_at DESC, id DESC
  `;
}

// How many waves one identity has landed on one home since a
// moment. An email identity counts its email waves; a
// connection identity counts the anonymous waves from that
// connection, the ones that arrived with no email.
export async function countWavesByIdentitySince(sql, { plotId, identity, sinceIso }) {
  if (!identity || !identity.key) return 0;
  if (identity.kind === "email") {
    const rows = await sql`
      SELECT COUNT(*)::int AS n
      FROM waves
      WHERE plot_id = ${plotId} AND waver_email = ${identity.key} AND created_at > ${sinceIso}
    `;
    return rows[0]?.n || 0;
  }
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM waves
    WHERE plot_id = ${plotId} AND waver_email IS NULL AND source_ip = ${identity.key} AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}

// Waves on a home since a moment: half of the owner's news.
export async function countWavesForPlotSince(sql, plotId, sinceIso) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM waves
    WHERE plot_id = ${plotId} AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}

// Stitches on a home since a moment, the other half of the
// owner's news: a direct read of the guestbook register, one
// query beside the waves count. Hidden stitches do not count;
// news is what a visitor to the home would see.
export async function countStitchesForPlotSince(sql, plotId, sinceIso) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM guestbook_notes
    WHERE plot_id = ${plotId} AND hidden = false AND created_at > ${sinceIso}
  `;
  return rows[0]?.n || 0;
}
