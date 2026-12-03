// Page views: the hit counter on a home page.
//
// Every Geocities page wore one, and Feltville is the reboot:
// a small public count under the resident card that says how
// many times the home has been visited. It is a hit counter,
// not analytics. It counts page loads, the owner's own visits
// count like anyone's, and it keeps no names and no history
// beyond the count itself.
//
// The rules:
// - A visit counts when the home page itself loads on the
//   server (the /p/<plotId> page; a handle lands there too).
//   The share image and the API reads never count.
// - One visitor, one count an hour: a load is written only
//   when the same visitor has no counted visit on this home
//   in the last hour, so a refresh is not forty visits. A
//   visit with no address to tell it by still counts; it just
//   cannot be windowed, the way an anonymous wave lands.
// - The visitor's address is never stored. What the register
//   keeps is a one way hash of it, enough to tell two visits
//   apart inside the hour and useless for finding the address
//   again. The privacy policy's promises stay true.
// - The count shows only once it reaches one: "Visited 1
//   time", "Visited 12 times". At zero the page shows
//   nothing, so no home wears a zero.
//
// The pure rules at the top import nothing but the hash, so
// scripts/test-page-views.mjs can exercise them directly.
// The queries below take the Neon sql client and are server
// only.

import { createHash } from "node:crypto";

export const VIEW_WINDOW_MS = 3600 * 1000;

// The address, made one way: a SHA-256 of the trimmed,
// lowered address. The same address always hashes the same,
// two addresses hash apart, and the hash never reads back
// into the address. No address at all hashes to null, the
// register's way of saying this visit cannot be windowed.
export function hashSourceIp(sourceIp) {
  const ip = String(sourceIp || "").trim().toLowerCase();
  if (!ip) return null;
  return createHash("sha256").update(ip, "utf8").digest("hex");
}

function rowTime(row) {
  const v = row?.created_at;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

// The window: should this load be written as a new visit?
// Rows are the home's counted visits inside the window,
// already read from the register. A row from the same hash
// strictly inside the last hour means this visitor already
// counted; a row at exactly the hour mark is outside, the
// way every window in the village reads its edge. A visit
// with no hash counts: there is nothing to window it by.
export function shouldCountView(rows, ipHash, now = Date.now()) {
  if (!ipHash) return true;
  const since = now - VIEW_WINDOW_MS;
  const list = Array.isArray(rows) ? rows : [];
  return !list.some((r) => r && r.ip_hash === ipHash && rowTime(r) > since);
}

// The line the home page wears, or "" when there is nothing
// to show: a count under one is silence, never a zero.
export function visitedLine(count) {
  const n = Math.floor(Number(count) || 0);
  if (!Number.isFinite(n) || n < 1) return "";
  return `Visited ${n} ${n === 1 ? "time" : "times"}`;
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.

// The home's counted visits inside the window, newest first:
// the only rows the window rule needs to read.
export async function listRecentViewsForPlot(sql, plotId, sinceIso) {
  return sql`
    SELECT ip_hash, created_at
    FROM page_views
    WHERE plot_id = ${plotId} AND created_at > ${sinceIso}
    ORDER BY created_at DESC
  `;
}

export async function insertPageView(sql, { plotId, ipHash }) {
  const rows = await sql`
    INSERT INTO page_views (plot_id, ip_hash)
    VALUES (${plotId}, ${ipHash})
    RETURNING id, created_at
  `;
  return rows[0] || null;
}

// Every counted visit on a home, ever: the number the page
// wears. The count is the rows; nothing else is kept.
export async function countPageViews(sql, plotId) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n
    FROM page_views
    WHERE plot_id = ${plotId}
  `;
  return rows[0]?.n || 0;
}

// One page load, end to end: hash the address, read the
// window, write the visit when it counts, and hand back the
// home's new total for the page to wear.
export async function recordPageView(sql, { plotId, sourceIp, now = Date.now() }) {
  const ipHash = hashSourceIp(sourceIp);
  const sinceIso = new Date(now - VIEW_WINDOW_MS).toISOString();
  const recent = await listRecentViewsForPlot(sql, plotId, sinceIso);
  if (shouldCountView(recent, ipHash, now)) {
    await insertPageView(sql, { plotId, ipHash });
  }
  return countPageViews(sql, plotId);
}
