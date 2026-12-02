// Unit checks for the Builder stand-in face: the traits table
// covers the whole library, and the matcher (lib/faceMatch.js)
// sends fixed parts picks to the face a person would expect,
// the same face every time.
//
// Run with: node scripts/test-face-match.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { FACE_COUNT } = await import("../lib/facesData.js");
const { FACE_TRAITS } = await import("../lib/faceTraits.js");
const { matchFace, scoreFace } = await import("../lib/faceMatch.js");
const { FELT_COLORS, HAIR_STYLES, HAIR_COLORS } = await import("../lib/village.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

// The traits table covers the library, one entry per face, and
// every entry carries the full field set with known values.
check("traits table covers every face", FACE_TRAITS.length === FACE_COUNT && FACE_COUNT === 43);
const SKINS = ["light", "tan", "medium", "brown", "deep"];
const HAIR_COLORS_KNOWN = ["black", "brown", "auburn", "red", "blonde", "gray", "white", "purple", "pink", "blue", "covered", "none"];
const HAIR_STYLES_KNOWN = ["curls", "buns", "bun", "bob", "short", "buzz", "long", "braids", "locs", "afro", "ponytail", "mohawk", "pixie", "waves", "covered", "bald"];
const FACIAL_HAIR = ["none", "stubble", "mustache", "beard", "mustache and goatee"];
const HATS = ["none", "knit cap", "flat cap", "turban", "hijab", "bowler", "headwrap"];
const AGES = ["young", "young adult", "adult", "older"];
check(
  "every face has honest, in-vocabulary traits",
  FACE_TRAITS.every(
    (t) =>
      SKINS.includes(t.skin) &&
      HAIR_COLORS_KNOWN.includes(t.hairColor) &&
      HAIR_STYLES_KNOWN.includes(t.hairStyle) &&
      FACIAL_HAIR.includes(t.facialHair) &&
      typeof t.glasses === "boolean" &&
      HATS.includes(t.hat) &&
      AGES.includes(t.age) &&
      (t.gender === "feminine" || t.gender === "masculine")
  )
);

// Fixed picks land on the face a person would point at.
check(
  "rust curls pick the copper curls (face-06)",
  matchFace({ felt: "#e0b184", hair: "curls", hairColor: "#b5541e" }) === 5
);
check(
  "black buzz pick takes the only buzz cut (face-29)",
  matchFace({ felt: "#c96f4a", hair: "buzz", hairColor: "#222222" }) === 28
);
check(
  "gray bob pick takes the gray bob (face-39)",
  matchFace({ felt: "#d9a441", hair: "bob", hairColor: "#c9c9c9" }) === 38
);
check(
  "gray bun pick takes the gray bun (face-05)",
  matchFace({ felt: "#e0b184", hair: "bun", hairColor: "#c9c9c9" }) === 4
);
check(
  "mohawk pick takes the only mohawk (face-40)",
  matchFace({ felt: "#8a6fb8", hair: "mohawk felt", hairColor: "#5a3a6e" }) === 39
);

// Determinism: same picks, same face, twice over.
const probe = { felt: "#5b8e99", hair: "waves", hairColor: "#7a4a21" };
check("matcher is deterministic", matchFace(probe) === matchFace({ ...probe }));

// Every combination the chips can produce lands on a real face.
let allValid = true;
for (const felt of FELT_COLORS) {
  for (const hair of HAIR_STYLES) {
    for (const hairColor of HAIR_COLORS) {
      const idx = matchFace({ felt, hair, hairColor });
      if (!(idx >= 0 && idx < FACE_COUNT)) allValid = false;
    }
  }
}
check("every chip combination matches a library face", allValid);

// A perfect trait match outscores a plain miss on the same face.
const copper = FACE_TRAITS[5];
check(
  "score rewards the matching look",
  scoreFace(copper, { felt: "#e0b184", hair: "curls", hairColor: "#b5541e" }) >
    scoreFace(copper, { felt: "#e0b184", hair: "bob", hairColor: "#222222" })
);

console.log(`test-face-match: all ${checks} checks passed`);
