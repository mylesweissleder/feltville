// Face assignment. Standing rule (Myles, 2026-12-01): NO DUPLICATE
// FACES. Two different named residents never show the same face in
// the same view. The library in lib/facesData.js holds more approved
// faces (43) than the founding cast has members (40), so the cast
// mapping is unique by construction: seeded residents are ordered by
// a stable FNV-1a hash of plot id plus name and dealt faces 0, 1, 2,
// ... in that order. Same inputs, same faces, every visit, on the
// server and the client alike, with no randomness per render.
//
// Later residents (saved claims) normally carry their own rendered
// puppet and never reach for a library face. If one does, it is
// placed greedily: its hash face if nobody holds it, else the next
// globally free face, else the old adjacency rule (never repeat the
// face next door when a free one exists).
import { FACE_COUNT } from "./facesData";

export function faceHash(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const NEAR = 52;

// Assign faces to a list of residents: [{ id, name, plotId, seed }].
// Returns a plain object { residentId: faceIdx }. Seeded residents
// are guaranteed pairwise-distinct faces while the cast size stays
// at or under FACE_COUNT.
export function assignFaces(residents, plotById) {
  const assigned = {};
  const plotOf = {};
  const place = (r, idx) => {
    assigned[r.id] = idx;
    plotOf[r.id] = r.plotId;
  };
  const nearFaces = (r) => {
    const sp = plotById[r.plotId];
    const set = new Set();
    if (!sp) return set;
    for (const otherId of Object.keys(assigned)) {
      if (otherId === r.id) continue;
      const op = plotById[plotOf[otherId]];
      if (op && Math.hypot(op.x - sp.x, op.y - sp.y) < NEAR) set.add(assigned[otherId]);
    }
    return set;
  };
  const stepFree = (from, avoid) => {
    for (let k = 1; k < FACE_COUNT; k++) {
      const cand = (from + k) % FACE_COUNT;
      if (!avoid.has(cand)) return cand;
    }
    return from;
  };

  const seeded = residents.filter((r) => r.seed);
  const rest = residents.filter((r) => !r.seed);

  // The cast: deterministic hash order, one distinct face each.
  const keyed = seeded
    .map((r) => ({ r, h: faceHash(`${r.plotId}|${r.name}`) }))
    .sort((a, b) => a.h - b.h || (a.r.id < b.r.id ? -1 : a.r.id > b.r.id ? 1 : 0));
  keyed.forEach(({ r }, i) => place(r, i % FACE_COUNT));

  // Anyone else: prefer a face nobody holds, then a face no
  // neighbor holds, then the hash face.
  for (const r of rest) {
    const start = faceHash(`${r.plotId}|${r.name}`) % FACE_COUNT;
    const used = new Set(Object.values(assigned));
    let idx = start;
    if (used.has(idx)) {
      const free = stepFree(start, used);
      if (!used.has(free)) {
        idx = free;
      } else {
        const near = nearFaces(r);
        if (near.has(idx)) idx = stepFree(start, near);
      }
    }
    place(r, idx);
  }
  return assigned;
}
