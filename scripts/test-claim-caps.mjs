// Unit checks for the claim caps and the unpaid release
// (lib/claimCaps.js): one email holds at most 10 live
// claims, one connection writes at most 20 claims an hour,
// and a paid path claim whose payment never lands lets go
// of its home after 7 days. The audit found the register
// holding homes forever for claims nobody paid for, with
// nothing stopping one person from claiming the whole
// map; these checks pin the guardrails that replaced
// that, and their honesty: paid and not_required claims
// are never released, a released claim stops occupying
// and stops counting everywhere occupancy is read, and
// the payment matcher never settles a released claim.
//
// Run with: node scripts/test-claim-caps.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { BLOCKS, blockCounts } from "../lib/village.js";
import { openPlotIds } from "../lib/holds.js";
import { matchPaymentToClaims, claimMatchesPayment } from "../lib/payments.js";
import {
  CLAIM_EMAIL_LIMIT,
  CLAIM_IP_LIMIT,
  UNPAID_RELEASE_MS,
  effectivePaymentStatus,
  isClaimReleased,
  claimOccupiesHome,
  countsTowardClaimCap,
  countLiveClaims,
  claimEmailCapDecision,
  claimIpCapDecision,
} from "../lib/claimCaps.js";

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
const DAY = 24 * HOUR;
const NOW_MS = 1765000000 * 1000; // a fixed moment, so the checks never age
const iso = (ms) => new Date(ms).toISOString();

function claim(over = {}) {
  return {
    id: 1,
    plot_id: "downtown-38",
    email: "buyer@example.com",
    tier_price: 5,
    giveaway: false,
    gift_giver_name: null,
    payment_status: "awaiting",
    payment_event_id: null,
    created_at: iso(NOW_MS - HOUR),
    ...over,
  };
}

// ---- The ruled numbers.
eq("one email holds at most 10 live claims", CLAIM_EMAIL_LIMIT, 10);
eq("one connection writes at most 20 claims an hour", CLAIM_IP_LIMIT, 20);
eq("an unpaid claim holds its home for 7 days", UNPAID_RELEASE_MS, 7 * DAY);

// ---- The release rule: an awaiting claim holds at 6
// days, releases at 7, and only ever an awaiting claim.
{
  const sixDays = claim({ created_at: iso(NOW_MS - 6 * DAY) });
  eq("awaiting at 6 days is still awaiting", effectivePaymentStatus(sixDays, NOW_MS), "awaiting");
  check("awaiting at 6 days is not released", !isClaimReleased(sixDays, NOW_MS));
  check("awaiting at 6 days still occupies its home", claimOccupiesHome(sixDays, NOW_MS));

  const justInside = claim({ created_at: iso(NOW_MS - UNPAID_RELEASE_MS + 1) });
  eq("awaiting one tick inside 7 days still holds", effectivePaymentStatus(justInside, NOW_MS), "awaiting");

  const sevenDays = claim({ created_at: iso(NOW_MS - 7 * DAY) });
  eq("awaiting at 7 days is released", effectivePaymentStatus(sevenDays, NOW_MS), "released");
  check("awaiting at 7 days no longer occupies", !claimOccupiesHome(sevenDays, NOW_MS));

  const longPast = claim({ created_at: iso(NOW_MS - 90 * DAY) });
  eq("awaiting at 90 days is released", effectivePaymentStatus(longPast, NOW_MS), "released");

  const paid = claim({ payment_status: "paid", created_at: iso(NOW_MS - 90 * DAY) });
  eq("a paid claim is never released", effectivePaymentStatus(paid, NOW_MS), "paid");
  check("a paid claim occupies forever", claimOccupiesHome(paid, NOW_MS));

  const free = claim({ payment_status: "not_required", created_at: iso(NOW_MS - 90 * DAY) });
  eq("a not_required claim is never released", effectivePaymentStatus(free, NOW_MS), "not_required");
  check("a giveaway or gift claim occupies forever", claimOccupiesHome(free, NOW_MS));

  const marked = claim({ payment_status: "released", created_at: iso(NOW_MS - HOUR) });
  eq("a row already marked released reads released", effectivePaymentStatus(marked, NOW_MS), "released");
  check("a marked released claim occupies nothing", !claimOccupiesHome(marked, NOW_MS));

  const legacy = { created_at: iso(NOW_MS - HOUR) };
  eq("a row with no state reads awaiting, the column default", effectivePaymentStatus(legacy, NOW_MS), "awaiting");
  check("no claim at all occupies nothing", !claimOccupiesHome(null, NOW_MS));
  check("no claim at all is not released, it is absent", !isClaimReleased(null, NOW_MS));
}

// ---- The email cap: live claims count, released claims
// stop counting, and the 10th claim is allowed while the
// 11th is refused.
{
  const rows = [
    ...Array.from({ length: 9 }, (_, i) => claim({ id: i + 1, created_at: iso(NOW_MS - (i + 1) * HOUR) })),
    claim({ id: 10, payment_status: "paid", created_at: iso(NOW_MS - 30 * DAY) }),
    claim({ id: 11, payment_status: "not_required", created_at: iso(NOW_MS - 30 * DAY) }),
    claim({ id: 12, created_at: iso(NOW_MS - 30 * DAY) }), // stale awaiting: released
    claim({ id: 13, payment_status: "released", created_at: iso(NOW_MS - HOUR) }),
  ];
  eq("9 awaiting + 1 paid + 1 not_required count as 11 live", countLiveClaims(rows.slice(0, 11), NOW_MS), 11);
  eq("released rows stop counting toward the cap", countLiveClaims(rows, NOW_MS), 11);
  check("a stale awaiting row does not count toward the cap", !countsTowardClaimCap(rows[11], NOW_MS));
  check("a marked released row does not count toward the cap", !countsTowardClaimCap(rows[12], NOW_MS));
  eq("a non array counts as zero", countLiveClaims(null, NOW_MS), 0);

  check("the 10th claim is allowed (9 live)", claimEmailCapDecision({ liveCount: 9 }).allow);
  const eleventh = claimEmailCapDecision({ liveCount: 10 });
  check("the 11th claim is refused (10 live)", !eleventh.allow);
  eq("the refusal reason is the email cap", eleventh.reason, "email-cap");
  check("an empty register allows", claimEmailCapDecision({ liveCount: 0 }).allow);
  check("a nonsense count reads as zero and allows", claimEmailCapDecision({ liveCount: "abc" }).allow);
}

// ---- The connection throttle: 20 writes in the hour is
// the line, and no address means no throttle.
{
  check("19 writes in the hour allows the 20th", claimIpCapDecision({ ipCount: 19 }).allow);
  const over = claimIpCapDecision({ ipCount: 20 });
  check("20 writes in the hour refuses the next", !over.allow);
  eq("the refusal reason is the connection cap", over.reason, "ip-cap");
  check("no source address means the throttle stays silent", claimIpCapDecision({ ipCount: null }).allow);
  check("an unread count stays silent too", claimIpCapDecision({ ipCount: undefined }).allow);
}

// ---- A released home is claimable by someone else: the
// taken set the village builds from live claims leaves
// the released plot open.
{
  const loop = BLOCKS.find((b) => b.name === "Maple Loop");
  check("the test block exists", Boolean(loop));
  const releasedPlot = loop.plotIds[0];
  const otherPlot = loop.plotIds[1];
  const register = [
    claim({ id: 1, plot_id: releasedPlot, created_at: iso(NOW_MS - 30 * DAY) }), // released
    claim({ id: 2, plot_id: otherPlot, payment_status: "paid", created_at: iso(NOW_MS - 30 * DAY) }),
  ];
  const taken = new Set(register.filter((r) => claimOccupiesHome(r, NOW_MS)).map((r) => r.plot_id));
  const open = openPlotIds(loop, taken);
  check("the released plot is open again", open.includes(releasedPlot));
  check("the paid plot stays taken", !open.includes(otherPlot));
}

// ---- The Census drops a released claim: street counts
// are built from whoever occupies, and a released claim
// is not an occupant, so it cannot make a street fully
// claimed or swell its real claim count.
{
  const loop = BLOCKS.find((b) => b.name === "Maple Loop");
  const buildResidents = (rows) => {
    const byPlot = {};
    for (const r of rows) {
      if (claimOccupiesHome(r, NOW_MS)) byPlot[r.plot_id] = { seed: false, dbClaim: true };
    }
    return byPlot;
  };
  const allLive = loop.plotIds.map((id, i) =>
    claim({ id: i + 1, plot_id: id, payment_status: "paid", created_at: iso(NOW_MS - 2 * DAY) })
  );
  const fullRow = blockCounts(buildResidents(allLive)).find((s) => s.block.name === "Maple Loop");
  eq("a block of live claims counts them all", fullRow.realClaimed, loop.plotIds.length);
  check("a block of live claims is fully claimed", fullRow.fullyClaimed);

  const oneStale = allLive.map((r, i) =>
    i === 0 ? claim({ id: r.id, plot_id: r.plot_id, created_at: iso(NOW_MS - 30 * DAY) }) : r
  );
  const staleRow = blockCounts(buildResidents(oneStale)).find((s) => s.block.name === "Maple Loop");
  eq("the released claim drops out of the street count", staleRow.realClaimed, loop.plotIds.length - 1);
  eq("and out of the lived on count", staleRow.livedOn, loop.plotIds.length - 1);
  check("a street with a released claim is not fully claimed", !staleRow.fullyClaimed);
}

// ---- The payment matcher never settles a released
// claim: a payment that fits it perfectly, email, amount,
// and window, is left unmatched for a human.
{
  const payment = { email: "buyer@example.com", amountCents: 500, currency: "usd", createdMs: NOW_MS };
  const released = claim({ payment_status: "released" });
  check("a released claim does not fit a payment", !claimMatchesPayment(released, payment));
  eq(
    "a payment for a released claim is unmatched",
    matchPaymentToClaims(payment, [released]).state,
    "unmatched"
  );
  const live = claim({ id: 2, plot_id: "downtown-39" });
  const mixed = matchPaymentToClaims(payment, [released, live]);
  eq("with a live fit beside it, the payment settles the live claim", mixed.state, "matched");
  eq("and names the live claim, never the released one", mixed.claim.id, 2);
}

console.log(`test-claim-caps: all ${checks} checks passed`);
