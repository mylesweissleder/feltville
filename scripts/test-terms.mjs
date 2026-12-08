// Unit checks for the active agreement (lib/terms.js) and
// the bolstered legal surfaces: the Terms page's
// responsibility and report sections, and the /report page's
// three doors.
//
// Run with: node scripts/test-terms.mjs

import { readFileSync } from "node:fs";
import { TERMS_VERSION, termsAcceptanceIssue } from "../lib/terms.js";

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}
function eq(name, got, want) {
  check(`${name} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`, got === want);
}

eq("the version is a date", /^\d{4}-\d{2}-\d{2}$/.test(TERMS_VERSION), true);
eq("a ticked box passes the gate", termsAcceptanceIssue({ termsAccepted: true }), null);
check("no box, no claim", typeof termsAcceptanceIssue({}) === "string");
check("an unticked box fails", typeof termsAcceptanceIssue({ termsAccepted: false }) === "string");
check("a truthy string is not a tick", typeof termsAcceptanceIssue({ termsAccepted: "yes" }) === "string");
check("a null body fails clean", typeof termsAcceptanceIssue(null) === "string");

const terms = readFileSync(new URL("../app/terms/page.js", import.meta.url), "utf8");
check("the terms carry the report anchor", terms.includes('id="report"'));
check("the terms name the 48 hour intimate image line", terms.includes("within 48 hours"));
check("the terms name the child safety duty", terms.includes("National Center for Missing and Exploited Children"));
check("the terms carry the responsibility line", terms.includes("you are responsible for them"));
check("the terms carry the agreement record line", terms.includes("we keep that agreement with your claim"));
check("the terms are dated with the version", terms.includes("December 7, 2026"));

const report = readFileSync(new URL("../app/report/page.js", import.meta.url), "utf8");
eq("the report page has three doors", (report.match(/mailto:hello@feltville\.com/g) || []).length, 3);
check("the report page carries the intimate image door", report.includes("subject=Intimate%20image"));
check("the report page carries the copyright door", report.includes("subject=Copyright%20note"));
check("the report page repeats the 48 hour promise", report.includes("within 48 hours"));

const route = readFileSync(new URL("../app/api/claims/route.js", import.meta.url), "utf8");
check("the claims route runs the gate", route.includes("termsAcceptanceIssue(body)"));
eq("both inserts record the version", (route.match(/TERMS_VERSION/g) || []).length >= 3, true);
check("both inserts stamp the moment", (route.match(/terms_accepted_at/g) || []).length >= 2);

const build = readFileSync(new URL("../components/BuildApp.js", import.meta.url), "utf8");
eq("both claim panels carry the checkbox", (build.match(/termsCheck/g) || []).length >= 2, true);
check("the claim buttons wait for the tick", build.includes("disabled={claimBusy || !termsAgreed}"));

console.log(`test-terms: all ${checks} checks passed`);
