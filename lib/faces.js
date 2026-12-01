// Face assignment, ported from the prototype. Each resident gets one
// of the approved felt faces from lib/facesData.js, chosen by a
// stable FNV-1a hash of plot id plus name, then adjacency passes move
// any face that would repeat on a neighbouring plot (within 52 map
// units) where an alternative is free. Same inputs, same faces, every
// visit, on the server and the client alike.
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
// Seeded residents are assigned first, with the prototype's three
// adjacency passes among themselves, so the founding cast keeps the
// faces the prototype gave them. Later residents (saved claims) are
// then placed greedily against everyone already placed, so a new
// neighbour never repeats the face next door when a free one exists.
// Returns a plain object { residentId: faceIdx }.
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
  const stepFree = (r, from, near) => {
    for (let k = 1; k < FACE_COUNT; k++) {
      const cand = (from + k) % FACE_COUNT;
      if (!near.has(cand)) return cand;
    }
    return from;
  };

  const seeded = residents.filter((r) => r.seed);
  const rest = residents.filter((r) => !r.seed);

  for (const r of seeded) place(r, faceHash(`${r.plotId}|${r.name}`) % FACE_COUNT);
  for (let pass = 0; pass < 3; pass++) {
    for (const r of seeded) {
      const near = nearFaces(r);
      if (near.has(assigned[r.id])) place(r, stepFree(r, assigned[r.id], near));
    }
  }
  for (const r of rest) {
    const start = faceHash(`${r.plotId}|${r.name}`) % FACE_COUNT;
    const near = nearFaces(r);
    place(r, near.has(start) ? stepFree(r, start, near) : start);
  }
  return assigned;
}
