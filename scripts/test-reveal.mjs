// Unit checks for the Builder step 2 reveal decision
// (lib/reveal.js): the photo path shows the visitor's own
// photo, the parts path shows the stand-in, and a photo path
// with no photo yet shows neither.
//
// Run with: node scripts/test-reveal.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { revealKindFor } = await import("../lib/reveal.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

// The photo path with an uploaded photo shows the photo.
check(
  "photo path with a photo shows the photo",
  revealKindFor({ usePhoto: true, photoUrl: "blob:photo-1" }) === "photo"
);
check(
  "photo path with a data url photo shows the photo",
  revealKindFor({ usePhoto: true, photoUrl: "data:image/jpeg;base64,AAAA" }) === "photo"
);

// The photo path before any upload shows nothing of anyone.
check(
  "photo path with no photo yet shows none",
  revealKindFor({ usePhoto: true, photoUrl: "" }) === "none"
);
check(
  "photo path with a missing photo url shows none",
  revealKindFor({ usePhoto: true }) === "none"
);

// The parts path shows the stand-in, even if a photo was
// uploaded earlier and then set aside for parts.
check(
  "parts path shows the stand-in",
  revealKindFor({ usePhoto: false, photoUrl: "" }) === "standin"
);
check(
  "parts path with an old photo still shows the stand-in",
  revealKindFor({ usePhoto: false, photoUrl: "blob:photo-1" }) === "standin"
);

// Empty and missing drafts fail safe to the stand-in, the
// parts look, never to a stranger presented as the visitor
// on a photo path.
check("null draft shows the stand-in", revealKindFor(null) === "standin");
check("empty draft shows the stand-in", revealKindFor({}) === "standin");
check("undefined draft shows the stand-in", revealKindFor(undefined) === "standin");

console.log(`test-reveal: all ${checks} checks passed`);
