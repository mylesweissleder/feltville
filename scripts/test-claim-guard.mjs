// Unit checks for the claim panel's puppet guard
// (lib/claimGuard.js): a waiting photo puppet is surfaced
// before a claim can proceed with the parts spec, and the
// parts only path is left alone.
//
// Run with: node scripts/test-claim-guard.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { claimGuardFor } = await import("../lib/claimGuard.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

const render = (status) => ({ id: 7, status, result_url: null, result_data: "data:image/png;base64,AAAA" });

// A proof waiting on its maker's word is the proof state,
// photo or no photo in the current draft.
check("proof_ready render is the proof state", claimGuardFor({ hasPhoto: true, render: render("proof_ready") }) === "proof");
check("proof_ready render is the proof state without a draft photo", claimGuardFor({ hasPhoto: false, render: render("proof_ready") }) === "proof");

// A render still in the workshop is the making state.
check("queued render is the making state", claimGuardFor({ hasPhoto: true, render: render("queued") }) === "making");
check("reroll_requested render is the making state", claimGuardFor({ hasPhoto: false, render: render("reroll_requested") }) === "making");

// An approved render moves in with the claim on its own.
check("approved render is the approved state", claimGuardFor({ hasPhoto: true, render: render("approved") }) === "approved");
check("approved render is the approved state without a draft photo", claimGuardFor({ hasPhoto: false, render: render("approved") }) === "approved");

// A photo with no render ever made is the unmade state.
check("photo and no render is the unmade state", claimGuardFor({ hasPhoto: true, render: null }) === "unmade");
check("photo and no render is unmade even with an empty render shape", claimGuardFor({ hasPhoto: true, render: {} }) === "unmade");

// A render in a state the guard does not hold (a live one is
// already on a claim) falls back to the photo rule.
check("live render with a photo falls back to unmade", claimGuardFor({ hasPhoto: true, render: render("live") }) === "unmade");
check("live render without a photo is none", claimGuardFor({ hasPhoto: false, render: render("live") }) === "none");
check("junk status without a photo is none", claimGuardFor({ hasPhoto: false, render: render("mystery") }) === "none");

// The parts only path is untouched.
check("no photo and no render is none", claimGuardFor({ hasPhoto: false, render: null }) === "none");
check("no arguments is none", claimGuardFor() === "none");
check("empty inputs are none", claimGuardFor({}) === "none");

console.log(`test-claim-guard: all ${checks} checks passed`);
