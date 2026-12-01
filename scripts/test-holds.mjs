// Unit checks for block holds: the pure rules in lib/holds.js and
// the block grouping in lib/village.js they stand on.
//
// Run with: node scripts/test-holds.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { PLOTS, BLOCKS, BLOCK_BY_ID, BLOCK_BY_PLOT, RESIDENT_BY_PLOT, blockIdOf } from "../lib/village.js";
import {
  HOLD_DAYS,
  MIN_BLOCK_CLAIMS,
  makeHoldToken,
  isHoldActive,
  holdDaysLeft,
  holdEligibility,
  openPlotIds,
  invitePathFor,
} from "../lib/holds.js";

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

// ---- The block grouping: one definition, every plot in one block.
eq("block count is the street count", BLOCKS.length, 27);
{
  const seen = new Set();
  for (const p of PLOTS) {
    check(`plot ${p.id} has a block name`, typeof p.block === "string" && p.block.length > 0);
    eq(`plot ${p.id} block id matches its block`, BLOCK_BY_PLOT[p.id], blockIdOf(p));
    check(`plot ${p.id} listed once`, !seen.has(p.id));
    seen.add(p.id);
  }
  eq("every plot in exactly one block", seen.size, PLOTS.length);
  let grouped = 0;
  for (const b of BLOCKS) {
    grouped += b.plotIds.length;
    eq(`block ${b.id} name is its street name`, b.name, b.street);
    for (const pid of b.plotIds) {
      eq(`block ${b.id} owns ${pid}`, BLOCK_BY_PLOT[pid], b.id);
    }
  }
  eq("blocks cover all plots", grouped, PLOTS.length);
  const court = BLOCK_BY_ID["suburbs:Clover Court"];
  check("Clover Court block exists", Boolean(court));
  eq("Clover Court keeps its name", court.name, "Clover Court");
  // Clover Court was fully seeded under the 175 cast; since the
  // 2026-11-30 thin to 40 it is not. The rule that check stood for
  // is checked directly: a block with no open plots can never
  // start a hold, because there is nothing left to hold.
  check(
    "a fully taken Clover Court has no open plots to hold",
    openPlotIds(court, new Set(court.plotIds)).length === 0
  );
}

// ---- Tokens: long enough, url safe, and different every time.
{
  const a = makeHoldToken();
  const b = makeHoldToken();
  check("token is at least 16 chars", a.length >= 16);
  check("token is url safe", /^[A-Za-z0-9_-]+$/.test(a));
  check("tokens differ", a !== b);
  eq(
    "invite path shape",
    invitePathFor("suburbs:Clover Court", "tok123"),
    "/?block=suburbs%3AClover%20Court&invite=tok123"
  );
}

// ---- Active and days left: lazy expiry, release wins.
{
  const now = Date.parse("2026-12-01T00:00:00Z");
  const live = { released_at: null, expires_at: "2026-12-15T00:00:00Z" };
  const expired = { released_at: null, expires_at: "2026-11-30T23:59:59Z" };
  const released = { released_at: "2026-12-01T00:00:00Z", expires_at: "2026-12-15T00:00:00Z" };
  check("unreleased and unexpired is active", isHoldActive(live, now));
  check("expired is not active", !isHoldActive(expired, now));
  check("released is not active even before expiry", !isHoldActive(released, now));
  check("null hold is not active", !isHoldActive(null, now));
  eq("days left rounds up", holdDaysLeft(live, now), 14);
  eq("days left in the last hour is 1", holdDaysLeft({ released_at: null, expires_at: "2026-12-01T00:30:00Z" }, now), 1);
  eq("days left after expiry is 0", holdDaysLeft(expired, now), 0);
  eq("hold length constant", HOLD_DAYS, 14);
}

// ---- Eligibility: the three gates, in order.
{
  eq("minimum claims constant", MIN_BLOCK_CLAIMS, 3);
  eq(
    "active hold blocks first",
    holdEligibility({ realClaimCount: 5, creatorOwnsOne: true, hasActiveHold: true }).reason,
    "active"
  );
  eq(
    "non owner is refused",
    holdEligibility({ realClaimCount: 5, creatorOwnsOne: false, hasActiveHold: false }).reason,
    "not-owner"
  );
  eq(
    "two claims is too few",
    holdEligibility({ realClaimCount: 2, creatorOwnsOne: true, hasActiveHold: false }).reason,
    "too-few"
  );
  check(
    "three claims and ownership passes",
    holdEligibility({ realClaimCount: 3, creatorOwnsOne: true, hasActiveHold: false }).ok
  );
  check(
    "more claims also passes",
    holdEligibility({ realClaimCount: 9, creatorOwnsOne: true, hasActiveHold: false }).ok
  );
}

// ---- Open plots of a block: taken means seeded or claimed.
{
  const block = BLOCKS.find((b) => b.plotIds.length >= 5);
  const seededTaken = new Set(block.plotIds.filter((pid) => RESIDENT_BY_PLOT[pid]));
  const open = openPlotIds(block, seededTaken);
  eq("open plus seeded equals the block", open.length + seededTaken.size, block.plotIds.length);
  check("no seeded plot is open", open.every((pid) => !RESIDENT_BY_PLOT[pid]));
  const oneClaim = new Set([...seededTaken, open[0]]);
  eq("a claim closes its plot", openPlotIds(block, oneClaim).length, open.length - 1);
  eq("a full block has nothing held", openPlotIds(block, new Set(block.plotIds)).length, 0);
  check("openPlotIds also takes an array", Array.isArray(openPlotIds(block, [...seededTaken])));
}

console.log(`test-holds: all ${checks} checks passed`);
