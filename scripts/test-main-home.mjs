// Unit checks for second homes (ruled 2026-12-02): one person
// (one claim email) can hold more than one home, and exactly
// one of them is their main home, the one their puppet and
// handle live at. One pure helper (lib/mainHome.js) decides it
// for the claims register, the handle resolution, the resident
// card, and the Directory alike:
//
// - a flagged claim (claims.is_main) is main;
// - with no flag, the earliest live claim is main;
// - a released claim is never main and never counts, and a
//   released flagged main hands the title to the earliest
//   remaining live claim;
// - a claim being written is born flagged when it is the
//   person's first live claim, on every path in (paid, gift,
//   giveaway), and not otherwise;
// - the switch plan takes a live claim of the person's and
//   names it the next flag holder, and switching to the home
//   that is already main is a quiet no-op.
//
// Run with: node scripts/test-main-home.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const {
  liveClaimsOf,
  mainClaimOf,
  isMainClaim,
  isSecondHome,
  mainHomeByClaimId,
  claimBornMain,
  mainSwitchPlan,
} = await import("../lib/mainHome.js");
const { plotIdForHandleEmail } = await import("../lib/handles.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

const NOW = Date.now();
const day = 24 * 3600 * 1000;
const ago = (ms) => new Date(NOW - ms).toISOString();

// Claim fixtures, register shaped. Paid claims stay live
// forever; an awaiting claim is live inside its 7 days.
const claim = (over) => ({
  id: 1,
  plot_id: "suburbs-2",
  is_main: false,
  payment_status: "paid",
  created_at: ago(30 * day),
  ...over,
});

// --- The live rule ---------------------------------------------------

check(
  "a stored released claim is not live",
  liveClaimsOf([claim({ payment_status: "released" })], NOW).length === 0
);
check(
  "a stale awaiting claim reads released, sweep or no sweep",
  liveClaimsOf([claim({ payment_status: "awaiting", created_at: ago(8 * day) })], NOW).length === 0
);
check(
  "a fresh awaiting claim is live",
  liveClaimsOf([claim({ payment_status: "awaiting", created_at: ago(1 * day) })], NOW).length === 1
);
check(
  "a paid claim is live however old",
  liveClaimsOf([claim({ payment_status: "paid", created_at: ago(90 * day) })], NOW).length === 1
);
check(
  "a not_required claim (giveaway, gift) is live however old",
  liveClaimsOf([claim({ payment_status: "not_required", created_at: ago(90 * day) })], NOW).length === 1
);

// --- One claim is trivially main -------------------------------------

const solo = claim({ id: 7, plot_id: "farms-3" });
check("a person with one claim: it is main", mainClaimOf([solo], NOW)?.plot_id === "farms-3");
check("a person with one claim: isMainClaim agrees", isMainClaim(solo, [solo], NOW) === true);
check("a person with one claim: it is not a second home", isSecondHome(solo, [solo], NOW) === false);
check("no claims: no main", mainClaimOf([], NOW) === null);
check("no live claims: no main", mainClaimOf([claim({ payment_status: "released" })], NOW) === null);

// --- First claim main, second claim not ------------------------------

const first = claim({ id: 1, plot_id: "suburbs-2", is_main: true, created_at: ago(20 * day) });
const second = claim({ id: 2, plot_id: "harbour-4", is_main: false, created_at: ago(2 * day) });
check("the flagged first claim is main", mainClaimOf([first, second], NOW)?.id === 1);
check("the second claim is not main", isMainClaim(second, [first, second], NOW) === false);
check("the second claim is a second home", isSecondHome(second, [first, second], NOW) === true);
check("the main claim is not a second home", isSecondHome(first, [first, second], NOW) === false);
check(
  "list order does not decide main",
  mainClaimOf([second, first], NOW)?.id === 1
);

// --- No flag: the earliest live claim is main ------------------------

const unflaggedOld = claim({ id: 3, plot_id: "forest-1", created_at: ago(25 * day) });
const unflaggedNew = claim({ id: 4, plot_id: "downtown-6", created_at: ago(3 * day) });
check(
  "pre-ladder claims, no flag anywhere: earliest live is main",
  mainClaimOf([unflaggedNew, unflaggedOld], NOW)?.id === 3
);
check(
  "pre-ladder claims: the later one is a second home",
  isSecondHome(unflaggedNew, [unflaggedOld, unflaggedNew], NOW) === true
);

// --- A released claim is never main ----------------------------------

const releasedFirst = claim({
  id: 5,
  plot_id: "barstow-2",
  is_main: true,
  payment_status: "awaiting",
  created_at: ago(10 * day),
});
const remaining = claim({ id: 6, plot_id: "overlook-5", created_at: ago(9 * day) });
check(
  "a flagged main that released hands main to the earliest remaining live claim",
  mainClaimOf([releasedFirst, remaining], NOW)?.id === 6
);
check(
  "the released claim itself is not a second home either",
  isSecondHome(releasedFirst, [releasedFirst, remaining], NOW) === false
);
const releasedEarliest = claim({ id: 8, plot_id: "lantern-2", payment_status: "released", created_at: ago(40 * day) });
check(
  "an unflagged released earliest claim is skipped",
  mainClaimOf([releasedEarliest, unflaggedNew], NOW)?.id === 4
);

// --- The per claim answer surfaces read ------------------------------

const byClaim = mainHomeByClaimId([first, second], NOW);
check("the map names the main claim", byClaim.get(1)?.isMain === true);
check("the map names the second claim", byClaim.get(2)?.isMain === false);
check("the map points a second home at the main plot", byClaim.get(2)?.mainPlotId === "suburbs-2");
check("the map points the main home at itself", byClaim.get(1)?.mainPlotId === "suburbs-2");
check("the map counts both homes", byClaim.get(1)?.homeCount === 2 && byClaim.get(2)?.homeCount === 2);
check(
  "released claims are absent from the map",
  mainHomeByClaimId([releasedFirst, remaining], NOW).has(5) === false
);
check(
  "the map falls back when the flagged main released",
  mainHomeByClaimId([releasedFirst, remaining], NOW).get(6)?.isMain === true
);

// --- Born main: the first live claim, on every path ------------------
// The claims route applies this one decision to the paid
// insert, the gift recipient's claim (which rides the same
// insert), and the guarded giveaway insert alike.

check("a first live claim is born main", claimBornMain({ liveCountBefore: 0 }) === true);
check("a second claim is not born main", claimBornMain({ liveCountBefore: 1 }) === false);
check("a tenth claim is not born main", claimBornMain({ liveCountBefore: 9 }) === false);
check(
  "a claim after every earlier claim released is born main again",
  claimBornMain({ liveCountBefore: 0 }) === true
);

// A gift recipient's first claim is their main, and a giveaway
// claim after it is their second home: walk the two arrivals
// through the same decisions the route makes.
{
  const giftClaim = claim({ id: 11, plot_id: "farms-7", payment_status: "not_required", created_at: ago(5 * day) });
  giftClaim.is_main = claimBornMain({ liveCountBefore: 0 });
  check("a gift recipient's first claim is born flagged main", giftClaim.is_main === true);
  const giveawayClaim = claim({ id: 12, plot_id: "suburbs-9", payment_status: "not_required", created_at: ago(1 * day) });
  giveawayClaim.is_main = claimBornMain({ liveCountBefore: 1 });
  check("a later giveaway claim is not born main", giveawayClaim.is_main === false);
  check(
    "the gift claim stays main over the giveaway claim",
    mainClaimOf([giveawayClaim, giftClaim], NOW)?.id === 11
  );
  check(
    "the giveaway claim reads as the second home",
    isSecondHome(giveawayClaim, [giftClaim, giveawayClaim], NOW) === true
  );
}

// --- The switch --------------------------------------------------------

{
  const plan = mainSwitchPlan({ claims: [first, second], targetClaimId: 2, now: NOW });
  check("the switch to a live second home is allowed", plan.ok === true);
  check("the switch names the target as the flag holder", plan.setClaimId === 2);
  check("the switch to a second home is not a no-op", plan.alreadyMain === false);

  // The register after the write: the flag moved, and only
  // the flag.
  const after = [
    { ...first, is_main: false },
    { ...second, is_main: true },
  ];
  check("after the switch, the target is main", mainClaimOf(after, NOW)?.id === 2);
  check("after the switch, the old main is a second home", isSecondHome(after[0], after, NOW) === true);
  check(
    "after the switch, exactly one main stands",
    after.filter((c) => isMainClaim(c, after, NOW)).length === 1
  );

  const noop = mainSwitchPlan({ claims: after, targetClaimId: 2, now: NOW });
  check("switching to the home that is already main is a quiet success", noop.ok === true && noop.alreadyMain === true);

  const byPlot = mainSwitchPlan({ claims: [first, second], targetPlotId: "harbour-4", now: NOW });
  check("the switch can be aimed by plot", byPlot.ok === true && byPlot.setClaimId === 2);

  const releasedTarget = mainSwitchPlan({ claims: [first, releasedFirst], targetClaimId: 5, now: NOW });
  check("a released claim cannot be switched to", releasedTarget.ok === false);

  const stranger = mainSwitchPlan({ claims: [first, second], targetClaimId: 99, now: NOW });
  check("a claim the person does not hold cannot be switched to", stranger.ok === false);

  const none = mainSwitchPlan({ claims: [releasedFirst], targetClaimId: 5, now: NOW });
  check("a person with no live claims has nothing to switch", none.ok === false);
}

// --- The handle follows the main home ---------------------------------
// plotIdForHandleEmail takes the register client; a stub shaped
// like the Neon tagged template answers with fixture rows, so
// the resolution runs end to end over the claims the helper
// reads.

function fakeSql(rows) {
  return async () => rows;
}

{
  const rows = [
    { id: 1, plot_id: "suburbs-2", tier_price: 5, giveaway: false, is_main: true, payment_status: "paid", created_at: ago(20 * day) },
    { id: 2, plot_id: "harbour-4", tier_price: 3, giveaway: false, is_main: false, payment_status: "paid", created_at: ago(2 * day) },
  ];
  check(
    "the handle lands on the flagged main home",
    (await plotIdForHandleEmail(fakeSql(rows), "a@example.com")) === "suburbs-2"
  );
  const switched = rows.map((r) => ({ ...r, is_main: r.id === 2 }));
  check(
    "after a switch, the handle lands on the new main home",
    (await plotIdForHandleEmail(fakeSql(switched), "a@example.com")) === "harbour-4"
  );
  const unflagged = rows.map((r) => ({ ...r, is_main: false }));
  check(
    "with no flag, the handle lands on the earliest live claim",
    (await plotIdForHandleEmail(fakeSql(unflagged), "a@example.com")) === "suburbs-2"
  );
  const mainGone = [
    { ...rows[0], payment_status: "released" },
    { ...rows[1], is_main: false },
  ];
  check(
    "when the flagged main is released, the handle lands on the remaining live claim",
    (await plotIdForHandleEmail(fakeSql(mainGone), "a@example.com")) === "harbour-4"
  );
  check(
    "a person with no claims has no handle landing",
    (await plotIdForHandleEmail(fakeSql([]), "a@example.com")) === null
  );
}

console.log(`test-main-home: all ${checks} checks passed`);
