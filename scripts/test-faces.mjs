// Unit checks for the no-duplicate-faces rule (Myles, 2026-12-01):
// every founding cast resident gets a face no other cast resident
// has, the mapping is stable across calls, and the library is big
// enough to cover the cast.
//
// Run with: node scripts/test-faces.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { RESIDENTS, PLOT_BY_ID } = await import("../lib/village.js");
const { assignFaces, faceHash } = await import("../lib/faces.js");
const { FACES, FACE_COUNT } = await import("../lib/facesData.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

const cast = RESIDENTS.filter((r) => r.seed);
check("cast is the full founding cast", cast.length === 40);
check("library covers the cast", FACE_COUNT >= cast.length);
check("FACES array matches FACE_COUNT", FACES.length === FACE_COUNT);
check("every face is a webp data URI", FACES.every((f) => f.startsWith("data:image/webp;base64,")));
check("every face URI is distinct", new Set(FACES).size === FACE_COUNT);
check("faceHash is stable", faceHash("suburbs-6|Oscar Fielding") === faceHash("suburbs-6|Oscar Fielding"));

const assigned = assignFaces(RESIDENTS, PLOT_BY_ID);
check("every cast resident is assigned a face", cast.every((r) => Number.isInteger(assigned[r.id])));
check(
  "every assigned face is in range",
  cast.every((r) => assigned[r.id] >= 0 && assigned[r.id] < FACE_COUNT)
);

const castFaces = cast.map((r) => assigned[r.id]);
check(
  `all ${cast.length} cast faces are distinct (got ${new Set(castFaces).size})`,
  new Set(castFaces).size === cast.length
);

// The pair from the screenshot that set the rule.
const ruth = cast.find((r) => r.name === "Ruth Rinaldi");
const kenji = cast.find((r) => r.name === "Kenji Mercer");
check("Ruth Rinaldi and Kenji Mercer exist in the cast", Boolean(ruth && kenji));
check("Ruth and Kenji no longer share a face", assigned[ruth.id] !== assigned[kenji.id]);

// Stability: a second run over the same inputs is identical.
const again = assignFaces(RESIDENTS, PLOT_BY_ID);
check(
  "assignment is deterministic across calls",
  cast.every((r) => again[r.id] === assigned[r.id])
);

// Input order does not matter for the cast mapping.
const shuffled = assignFaces([...RESIDENTS].reverse(), PLOT_BY_ID);
check(
  "assignment does not depend on input order",
  cast.every((r) => shuffled[r.id] === assigned[r.id])
);

console.log("Cast face assignments:");
for (const r of cast) {
  console.log(`  ${r.id}\t${r.name}\t${r.plotId}\tface-${String(assigned[r.id] + 1).padStart(2, "0")}`);
}
console.log(`test-faces: ${checks} checks passed. Library ${FACE_COUNT} faces, cast ${cast.length}, all distinct.`);
