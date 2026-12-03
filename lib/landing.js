// The return landing: what a resident meets when they come
// back to their own home page.
//
// The ruling behind it (Myles, 2026-12-03): a returning
// resident should land in the experience, not in the
// infrastructure. A resident returns to the world and visits
// the tools; the tools do not greet them. So the owner's home
// page opens on the scene, the news, their home as the world
// sees it, and a light slice of the village today, and every
// panel that tends the home waits behind one door.
//
// This module holds only the landing's wording rules, pure,
// so the client and the tests read them the same way: the
// owner's news line (an upgrade of the counts-only line in
// lib/waves.js: the same counts, plus the newest stitch's
// first words, and a quiet line when there is no news), the
// street's state in one sentence, and the newest entries on
// the Asks and gives board.

import { cleanSignKind } from "./signKind.js";

// The opening words of a stitch, for the news line: the
// first few words, cut clean at a word edge with an ellipsis
// when the stitch runs longer. A stitch is short already
// (140 characters at most), so this is a taste, not a summary.
export function firstWords(text, maxWords = 8) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, maxWords).join(" ")}...`;
}

function noteTime(note) {
  const v = note?.created_at;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

// The newest stitch on a home since a moment, from the
// public notes the page already loaded (the guestbook's
// public shape: hidden stitches never reach it). A note at
// exactly the moment is not news; one just after it is.
export function newestStitchSince(notes, sinceMs) {
  if (!Number.isFinite(sinceMs)) return null;
  let best = null;
  let bestTime = sinceMs;
  for (const n of Array.isArray(notes) ? notes : []) {
    if (!n || n.hidden) continue;
    const t = noteTime(n);
    if (t > bestTime) {
      best = n;
      bestTime = t;
    }
  }
  return best;
}

// How many of the loaded notes landed since a moment: the
// news line's stitch count when the register's own count
// could not be read, counted from the page's own data.
export function countStitchesSince(notes, sinceMs) {
  if (!Number.isFinite(sinceMs)) return 0;
  return (Array.isArray(notes) ? notes : []).filter(
    (n) => n && !n.hidden && noteTime(n) > sinceMs
  ).length;
}

function counted(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// The owner's news, in one warm line. With news, the counts
// speak first, the way they always have, and the newest
// stitch lends its opening words so the owner can feel what
// landed, not just count it. With no news at all, the line
// is the quiet one: the street is as they left it.
export function ownerNewsText({ stitches = 0, waves = 0, newestStitch = null } = {}) {
  const s = Math.max(0, Math.floor(stitches) || 0);
  const w = Math.max(0, Math.floor(waves) || 0);
  if (!s && !w) return "All quiet on your street.";
  const parts = [];
  if (s) parts.push(counted(s, "new stitch", "new stitches"));
  if (w) parts.push(counted(w, "new wave", "new waves"));
  let line = `${parts.join(" and ")} since your last visit.`;
  const words = newestStitch ? firstWords(newestStitch.body) : "";
  if (s && words) {
    const who = String(newestStitch.author_name || "").trim();
    line += who
      ? ` Newest stitch, from ${who}: "${words}"`
      : ` Newest stitch: "${words}"`;
  }
  return line;
}

// The street's state, in one sentence: how many of the
// block's homes have a resident in them. The block is one
// street in one zone; the count reads the merged residents
// (real claims and the founding cast alike), the way the
// map reads them.
export function streetLine({ street = "", claimed = 0, total = 0 } = {}) {
  const name = String(street || "").trim();
  const t = Math.max(0, Math.floor(total) || 0);
  const c = Math.min(t, Math.max(0, Math.floor(claimed) || 0));
  if (!name || !t) return "";
  if (c >= t) return `Every home on ${name} has a neighbor.`;
  if (c === 0) return `No homes on ${name} have neighbors yet.`;
  return `${c} of ${t} homes on ${name} have neighbors.`;
}

// The newest entries on the Asks and gives board, for the
// village today slice: the same rule as the board itself
// (a kind AND words, or the resident does not stand here),
// read newest first. A real claim carries the moment it
// landed; the founding cast carries none, so cast entries
// follow the claims in board order. Two or three entries is
// a taste of the board, with the whole board one page away.
export function latestBoardEntries(residents, limit = 3) {
  const cap = Math.max(0, Math.floor(limit) || 0);
  if (!cap) return [];
  const entries = [];
  for (const r of Array.isArray(residents) ? residents : []) {
    if (!r) continue;
    const kind = cleanSignKind(r.signKind);
    const text = String(r.globalMessage || "").trim();
    if (!kind || !text || !r.plotId) continue;
    const t = r.createdAt ? new Date(r.createdAt).getTime() : NaN;
    entries.push({
      kind,
      text,
      name: String(r.name || "").trim() || "A neighbor",
      plotId: r.plotId,
      seed: Boolean(r.seed),
      at: Number.isFinite(t) ? t : null,
    });
  }
  const dated = entries.filter((e) => e.at !== null).sort((a, b) => b.at - a.at);
  const undated = entries.filter((e) => e.at === null);
  return [...dated, ...undated].slice(0, cap);
}
