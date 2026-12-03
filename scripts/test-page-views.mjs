// Unit checks for the hit counter (lib/pageViews.js): the
// address hash, the one hour window, and the line the home
// page wears.
//
// Run with: node scripts/test-page-views.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed.

import {
  VIEW_WINDOW_MS,
  hashSourceIp,
  shouldCountView,
  visitedLine,
} from "../lib/pageViews.js";

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}
function eq(name, a, b) {
  check(`${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, a === b);
}

const HOUR = 3600 * 1000;
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0); // Dec 8 2026, noon UTC.
const row = (ipHash, agoMs) => ({
  ip_hash: ipHash,
  created_at: new Date(NOW - agoMs).toISOString(),
});

// The window is one hour, no more and no less.
eq("the window is one hour", VIEW_WINDOW_MS, HOUR);

// The hash: one way, steady, and never the address itself.
eq("no address hashes to null", hashSourceIp(""), null);
eq("a blank address hashes to null", hashSourceIp("   "), null);
eq("a missing address hashes to null", hashSourceIp(undefined), null);
eq("a missing address hashes to null (null)", hashSourceIp(null), null);
const h1 = hashSourceIp("203.0.113.7");
check("a real address hashes to a string", typeof h1 === "string");
check("the hash is a sha256 hex shape", /^[0-9a-f]{64}$/.test(h1));
check("the hash never shows the address", !h1.includes("203.0.113.7"));
eq("the same address hashes the same", hashSourceIp("203.0.113.7"), h1);
eq("padding does not change the hash", hashSourceIp("  203.0.113.7  "), h1);
check(
  "two addresses hash apart",
  hashSourceIp("203.0.113.8") !== h1
);
eq(
  "an IPv6 address hashes the same in either case",
  hashSourceIp("FE80::1"),
  hashSourceIp("fe80::1")
);

// The window rule: one count per visitor per home per hour.
const me = hashSourceIp("203.0.113.7");
const neighbour = hashSourceIp("198.51.100.3");
eq("a first visit counts", shouldCountView([], me, NOW), true);
eq(
  "a visit half an hour after the same visitor does not count",
  shouldCountView([row(me, 30 * 60 * 1000)], me, NOW),
  false
);
eq(
  "a visit one minute inside the hour does not count",
  shouldCountView([row(me, 59 * 60 * 1000)], me, NOW),
  false
);
eq(
  "a visit at exactly the hour mark counts again",
  shouldCountView([row(me, HOUR)], me, NOW),
  true
);
eq(
  "a visit past the hour counts again",
  shouldCountView([row(me, HOUR + 60 * 1000)], me, NOW),
  true
);
eq(
  "a neighbour's visit inside the hour does not block mine",
  shouldCountView([row(neighbour, 5 * 60 * 1000)], me, NOW),
  true
);
eq(
  "one matching row among others still windows me",
  shouldCountView([row(neighbour, 5 * 60 * 1000), row(me, 10 * 60 * 1000)], me, NOW),
  false
);
eq(
  "a visit with no hash counts (nothing to window it by)",
  shouldCountView([row(me, 5 * 60 * 1000)], null, NOW),
  true
);
eq(
  "rows carried as Date objects read the same",
  shouldCountView([{ ip_hash: me, created_at: new Date(NOW - 1000) }], me, NOW),
  false
);
eq("a missing row list counts", shouldCountView(null, me, NOW), true);
eq("junk rows never window anyone", shouldCountView([null, {}, { ip_hash: me }], me, NOW), true);

// The line: silent at zero, plain at one and up.
eq("zero visits wear no line", visitedLine(0), "");
eq("a negative count wears no line", visitedLine(-3), "");
eq("a missing count wears no line", visitedLine(undefined), "");
eq("one visit is singular", visitedLine(1), "Visited 1 time");
eq("two visits are plural", visitedLine(2), "Visited 2 times");
eq("twelve visits read plainly", visitedLine(12), "Visited 12 times");
eq("a part count floors", visitedLine(1.9), "Visited 1 time");

console.log(`test-page-views: all ${checks} checks passed`);
