// Unit checks for the render caps: the pure rules in
// lib/renderCaps.js that guard free previews and admin granted
// proofs on the renders routes.
//
// Run with: node scripts/test-render-caps.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import {
  PREVIEW_EMAIL_LIMIT,
  PREVIEW_IP_LIMIT,
  ADMIN_REROLL_LIMIT,
  countsTowardPreviewEmailCap,
  previewCapDecision,
  adminRerollDecision,
} from "../lib/renderCaps.js";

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

// ---- The ruled numbers.
eq("email cap is 3 previews a day", PREVIEW_EMAIL_LIMIT, 3);
eq("ip cap is 10 previews an hour", PREVIEW_IP_LIMIT, 10);
eq("admin cap is 10 proofs a render", ADMIN_REROLL_LIMIT, 10);

// ---- Which rows count against the email cap.
{
  const preview = { claim_id: null, provider_error: null };
  const failed = { claim_id: null, provider_error: "The workshop machine is resting." };
  const claim = { claim_id: 7, provider_error: null };
  const failedClaim = { claim_id: 7, provider_error: "The workshop machine is resting." };
  check("a plain preview row counts", countsTowardPreviewEmailCap(preview));
  check("a failed preview row does not count", !countsTowardPreviewEmailCap(failed));
  check("a claim row does not count", !countsTowardPreviewEmailCap(claim));
  check("a failed claim row does not count", !countsTowardPreviewEmailCap(failedClaim));
  check("no row does not count", !countsTowardPreviewEmailCap(null));
  check("an empty error string still counts", countsTowardPreviewEmailCap({ claim_id: null, provider_error: "" }));

  const counted = (rows) => rows.filter(countsTowardPreviewEmailCap).length;
  eq("two good and three failed count as two", counted([preview, preview, failed, failed, failed]), 2);
  eq("claim rows never swell the count", counted([claim, claim, claim, claim, preview]), 1);
}

// ---- The email cap decision.
{
  const d = (emailCount, ipCount) => previewCapDecision({ emailCount, ipCount });
  check("no previews yet allows", d(0, 0).allow);
  eq("an allowed decision has no reason", d(0, 0).reason, null);
  check("one under the cap allows", d(PREVIEW_EMAIL_LIMIT - 1, 0).allow);
  check("at the cap denies", !d(PREVIEW_EMAIL_LIMIT, 0).allow);
  eq("at the cap the reason is email", d(PREVIEW_EMAIL_LIMIT, 0).reason, "email");
  check("over the cap denies", !d(PREVIEW_EMAIL_LIMIT + 5, 0).allow);
  eq("email is reported before ip when both are over", d(99, 99).reason, "email");

  // Failed renders excluded, end to end: an email with three
  // failed previews and two good ones is still under the cap, so
  // a provider outage cannot lock a real person out.
  const rows = [
    { claim_id: null, provider_error: null },
    { claim_id: null, provider_error: null },
    { claim_id: null, provider_error: "boom" },
    { claim_id: null, provider_error: "boom" },
    { claim_id: null, provider_error: "boom" },
  ];
  const emailCount = rows.filter(countsTowardPreviewEmailCap).length;
  check("failed previews leave room under the cap", previewCapDecision({ emailCount, ipCount: 0 }).allow);

  // Claim renders exempt, end to end: a resident with a pile of
  // claim renders and no previews is nowhere near the cap.
  const residentRows = [
    { claim_id: 3, provider_error: null },
    { claim_id: 4, provider_error: null },
    { claim_id: 5, provider_error: null },
    { claim_id: 6, provider_error: null },
    { claim_id: 7, provider_error: null },
    { claim_id: 8, provider_error: null },
  ];
  const residentCount = residentRows.filter(countsTowardPreviewEmailCap).length;
  eq("six claim renders count as zero previews", residentCount, 0);
  check("the claim heavy resident is allowed a preview", previewCapDecision({ emailCount: residentCount, ipCount: 0 }).allow);
}

// ---- The IP backstop, independent of the email cap.
{
  const d = (emailCount, ipCount) => previewCapDecision({ emailCount, ipCount });
  check("one under the ip cap allows", d(0, PREVIEW_IP_LIMIT - 1).allow);
  check("at the ip cap denies a fresh email", !d(0, PREVIEW_IP_LIMIT).allow);
  eq("at the ip cap the reason is ip", d(0, PREVIEW_IP_LIMIT).reason, "ip");
  check("over the ip cap denies", !d(1, PREVIEW_IP_LIMIT + 3).allow);
  check("no source address keeps the backstop silent", d(0, null).allow);
  check("an undefined ip count keeps the backstop silent", d(0, undefined).allow);
  check("the email cap still binds when the ip is silent", !d(PREVIEW_EMAIL_LIMIT, null).allow);
}

// ---- Custom limits are honoured.
{
  check(
    "a tighter email limit denies sooner",
    !previewCapDecision({ emailCount: 1, ipCount: 0, emailLimit: 1 }).allow
  );
  check(
    "a looser ip limit allows more",
    previewCapDecision({ emailCount: 0, ipCount: 10, ipLimit: 20 }).allow
  );
}

// ---- The admin proof cap.
{
  check("a fresh render takes an admin proof", adminRerollDecision({ adminRerolls: 0 }).allow);
  check("one under the admin cap allows", adminRerollDecision({ adminRerolls: ADMIN_REROLL_LIMIT - 1 }).allow);
  check("at the admin cap denies", !adminRerollDecision({ adminRerolls: ADMIN_REROLL_LIMIT }).allow);
  check("over the admin cap denies", !adminRerollDecision({ adminRerolls: ADMIN_REROLL_LIMIT + 2 }).allow);
  eq("the decision reports the running count", adminRerollDecision({ adminRerolls: 4 }).adminRerolls, 4);
  check("a missing count reads as zero", adminRerollDecision({ adminRerolls: undefined }).allow);
  check("a tighter admin limit denies sooner", !adminRerollDecision({ adminRerolls: 2, limit: 2 }).allow);
}

console.log(`test-render-caps: all ${checks} checks passed`);
