// Unit checks for the census rules: the founding cast's names and
// sign messages in lib/village.js, and the Founder computation
// that runs over real claims only.
//
// Run with: node scripts/test-census.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import {
  PLOTS,
  RESIDENTS,
  RESIDENT_BY_PLOT,
  GLOBAL_MESSAGES,
  publishedTextIssue,
  normalizeHometownKey,
  founderByResidentId,
} from "../lib/village.js";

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

const surnameOf = (r) => r.name.split(" ").slice(1).join(" ");

// ---- The cast itself: 40 strong, thinned from the 175 the first
// pass selected (ruled 2026-11-30). The prime seed caps and the
// Maple Loop carve out are the contract; the map did not change.
eq("the cast is 40", RESIDENTS.length, 40);
{
  const expected = {
    downtown: 5, suburbs: 13, farms: 4, forest: 3,
    overlook: 2, harbour: 4, lantern: 4, barstow: 5,
  };
  const perZone = {};
  for (const r of RESIDENTS) perZone[r.zoneId] = (perZone[r.zoneId] || 0) + 1;
  for (const [zone, n] of Object.entries(expected)) {
    eq(`cast on ${zone}`, perZone[zone] || 0, n);
  }
  check(
    "no prestige plot is seeded",
    PLOTS.filter((p) => p.prestige).every((p) => !RESIDENT_BY_PLOT[p.id])
  );
  check("every cast member is flagged seed", RESIDENTS.every((r) => r.seed === true));
  check(
    "every zone keeps some cast",
    Object.keys(expected).every((z) => (perZone[z] || 0) > 0)
  );
}

// ---- The Maple Loop carve out: the December plan stages this
// block as the first sellout on 10 cast and 2 open, the same plots
// the 175 cast held. The thin must not move a single one.
{
  const loop = PLOTS.filter((p) => p.zoneId === "suburbs" && p.block === "Maple Loop");
  eq("Maple Loop has 12 plots", loop.length, 12);
  const loopCast = loop.filter((p) => RESIDENT_BY_PLOT[p.id]);
  eq("Maple Loop keeps 10 cast", loopCast.length, 10);
  const loopOpen = loop.filter((p) => !RESIDENT_BY_PLOT[p.id]).map((p) => p.id).sort();
  eq(
    "Maple Loop open plots are the same two",
    JSON.stringify(loopOpen),
    JSON.stringify(["suburbs-10", "suburbs-2"])
  );
}

// ---- Surnames: the whole list is in play, roughly even, never a
// wall. The old generator reached only the first three surnames.
{
  const counts = {};
  for (const r of RESIDENTS) counts[surnameOf(r)] = (counts[surnameOf(r)] || 0) + 1;
  const values = Object.values(counts);
  eq("every cast member has a distinct surname", Object.keys(counts).length, RESIDENTS.length);
  check("no surname tops 2", Math.max(...values) <= 2);
  check("no surname is a wall of Harpers", (counts.Harper || 0) <= 2);
  let adjacent = 0;
  for (let i = 1; i < RESIDENTS.length; i++) {
    if (surnameOf(RESIDENTS[i]) === surnameOf(RESIDENTS[i - 1])) adjacent++;
  }
  eq("no two neighbours in list order share a surname", adjacent, 0);
  eq("every full name is unique", new Set(RESIDENTS.map((r) => r.name)).size, RESIDENTS.length);
}

// ---- Sign messages: a wide pool, every line clean under the
// published text filter, dealt so sign holders do not share lines.
{
  check("the message pool is at least 100", GLOBAL_MESSAGES.length >= 100);
  for (const m of GLOBAL_MESSAGES) {
    eq(`message passes the filter: ${m}`, publishedTextIssue(m), null);
  }
  const holders = RESIDENTS.filter((r) => r.hasSign && r.globalMessage);
  check("the cast has sign holders", holders.length >= 15);
  eq(
    "no two sign holders share a message",
    new Set(holders.map((r) => r.globalMessage)).size,
    holders.length
  );
}

// ---- Founder: real claims only, earliest claim per town, town
// names matched loosely. The cast can never hold the title.
{
  eq("normalise trims and folds case", normalizeHometownKey("  Omaha "), "omaha");
  eq("normalise folds inner spacing", normalizeHometownKey("Block   Island"), "block island");
  eq("normalise empty", normalizeHometownKey(""), "");

  const castOnly = founderByResidentId(RESIDENTS);
  eq("the founding cast holds no Founder titles", castOnly.size, 0);

  const claim = (id, hometown, createdAt, extra = {}) => ({
    id, hometown, seed: false, dbClaim: true, createdAt, ...extra,
  });
  const mixed = [
    ...RESIDENTS,
    claim("claim-late", "Omaha", "2026-12-02T09:00:00Z"),
    claim("claim-first", " omaha ", "2026-12-01T09:00:00Z"),
    claim("claim-shout", "OMAHA", "2026-12-03T09:00:00Z"),
    claim("claim-boise", "Boise", "2026-12-01T10:00:00Z"),
    claim("claim-preview", "Marfa", "2026-11-01T09:00:00Z", { dbClaim: false }),
  ];
  const founders = founderByResidentId(mixed);
  eq("one Founder per town", founders.size, 2);
  eq("the earliest Omaha claim is Founder", founders.get("claim-first"), "omaha");
  check("the later Omaha claims are not Founders", !founders.has("claim-late") && !founders.has("claim-shout"));
  eq("Boise's only claim is its Founder", founders.get("claim-boise"), "Boise");
  check("an unsaved preview claim is not a Founder", !founders.has("claim-preview"));
  check("no cast member is a Founder", RESIDENTS.every((r) => !founders.has(r.id)));

  // A real first buyer from a cast member's town still gets the
  // title: the cast never blocks it.
  const castTown = RESIDENTS[0].hometown;
  const withBuyer = founderByResidentId([
    ...RESIDENTS,
    claim("claim-buyer", castTown, "2026-12-01T09:00:00Z"),
  ]);
  eq("a real buyer takes Founder over the cast", withBuyer.get("claim-buyer"), castTown);
}

console.log(`test-census: all ${checks} checks passed`);
