// Unit checks for the page split's legacy addresses
// (lib/legacyRedirect.js): every link shape the old one page
// app put into the world still lands on the page that owns
// the job now, with its params intact.
//
// Run with: node scripts/test-split.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { legacyTargetFor } = await import("../lib/legacyRedirect.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

// A plain visit to / names nothing to move.
check("bare address stays", legacyTargetFor("", "") === null);
check("bare query stays", legacyTargetFor("?", "") === null);
check("unrelated params stay", legacyTargetFor("?ref=newsletter", "") === null);
check("a stray hash stays", legacyTargetFor("", "#top") === null);
check("a block alone stays", legacyTargetFor("?block=suburbs-maple", "") === null);
check("an invite alone stays", legacyTargetFor("?invite=tok123", "") === null);

// Proof letters: /?render=<id>#build lands on the Build page
// with the render id intact, hash or no hash.
check(
  "proof letter link",
  legacyTargetFor("?render=42", "#build") === "/build?render=42"
);
check("render without hash", legacyTargetFor("?render=7", "") === "/build?render=7");
check("the build anchor alone", legacyTargetFor("", "#build") === "/build");
check("the build anchor with a query", legacyTargetFor("?x=1", "#build") === "/build");

// Stripe's return: /?paid=1 lands on the Build page, where the
// claim panel and its promotion live.
check("paid return", legacyTargetFor("?paid=1", "") === "/build?paid=1");
check("paid zero is not a return", legacyTargetFor("?paid=0", "") === null);

// Gift reveals: the token and the gifted plot ride into the
// Build page's claim flow together.
check(
  "gift reveal link",
  legacyTargetFor("?gift=tok123&plot=downtown-1", "") === "/build?gift=tok123&plot=downtown-1"
);
check("gift without a plot", legacyTargetFor("?gift=tok123", "") === "/build?gift=tok123");

// Crew invites: a block invite and a plot invite both go to
// the Build page with the token intact.
check(
  "block invite",
  legacyTargetFor("?block=suburbs-maple&invite=tok123", "") === "/build?block=suburbs-maple&invite=tok123"
);
check(
  "plot invite",
  legacyTargetFor("?plot=harbour-34&invite=tok123", "") === "/build?plot=harbour-34&invite=tok123"
);

// Visits: a bare plot and a near link go to The Village page,
// where the map opens on the home.
check("plot visit", legacyTargetFor("?plot=harbour-34", "") === "/village?plot=harbour-34");
check("near visit", legacyTargetFor("?near=harbour-34", "") === "/village?near=harbour-34");

// The order is the meaning: a gift beats its plot, and an
// invite beats a bare plot.
check(
  "gift beats plot",
  legacyTargetFor("?plot=downtown-1&gift=tok123", "") === "/build?gift=tok123&plot=downtown-1"
);
check(
  "invite beats bare plot",
  legacyTargetFor("?plot=harbour-34&invite=tok123", "") !== "/village?plot=harbour-34"
);

// Values are carried, not trusted: anything odd is encoded
// into the new address, never dropped or split.
check(
  "values are encoded",
  legacyTargetFor("?near=a b&c", "") === "/village?near=a%20b"
);
check("no leading question mark needed", legacyTargetFor("plot=harbour-34", "") === "/village?plot=harbour-34");
check("missing inputs stay", legacyTargetFor(null, null) === null);

console.log(`test-split: all ${checks} checks passed`);
