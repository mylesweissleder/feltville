// Unit checks for the home nudge (lib/mailTemplates.js:
// homeNudgeKind, homeNudgeMail): the one letter that prompts
// a resident to finish their home, a few days after the
// claim, and only once.
//
// Run with: node scripts/test-home-nudge.mjs

import { homeNudgeKind, homeNudgeMail, houseNudgeDue, houseChoiceMail } from "../lib/mailTemplates.js";
import { publishedTextIssue } from "../lib/village.js";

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

const DAY = 24 * 3600 * 1000;
const now = Date.parse("2026-12-11T12:00:00Z");
const claimAt = (days, extra = {}) => ({
  created_at: new Date(now - days * DAY).toISOString(),
  render_status: "none",
  puppet_image_url: null,
  message: "",
  bio: null,
  links: [],
  ...extra,
});

eq("a brand new claim is too young", homeNudgeKind({ claim: claimAt(1), nowMs: now }), null);
eq("day four with no puppet gets the face letter", homeNudgeKind({ claim: claimAt(4), nowMs: now }), "puppet");
eq("day twenty is archaeology", homeNudgeKind({ claim: claimAt(20), nowMs: now }), null);
eq(
  "a puppet and nothing else gets the tent letter",
  homeNudgeKind({ claim: claimAt(4, { render_status: "live", puppet_image_url: "data:x" }), nowMs: now }),
  "settle"
);
eq(
  "a puppet and a sign is a finished home",
  homeNudgeKind({ claim: claimAt(4, { render_status: "live", puppet_image_url: "data:x", message: "Hello" }), nowMs: now }),
  null
);
eq(
  "a puppet and one link is settled too",
  homeNudgeKind({
    claim: claimAt(4, { render_status: "live", puppet_image_url: "data:x", links: [{ label: "Site", url: "https://example.com" }] }),
    nowMs: now,
  }),
  null
);
eq("no claim, no nudge", homeNudgeKind({ claim: null, nowMs: now }), null);

const face = homeNudgeMail({ to: "a@b.co", name: "Andrew", plotId: "harbour-19", kind: "puppet", unsubscribeUrl: "https://www.feltville.com/api/consent?t=x&a=out" });
eq("the face letter subject", face.subject, "Your home is waiting for its face");
check("the face letter carries its stop link", face.text.includes("Stop the village letters"));
const tent = homeNudgeMail({ to: "a@b.co", name: "William", plotId: "downtown-29", kind: "settle" });
eq("the tent letter subject", tent.subject, "Your house is still a tent");
check("the tent letter names the three small fixes", tent.text.includes("Hang a sign"));
for (const line of [face.text, tent.text]) {
  eq("a nudge letter passes the text filter", publishedTextIssue(line.replace(/https:\/\/\S+/g, "")), null);
}

// The house letter: due only for a finished, settled home
// still wearing the plain dealt house, in the day 10 to 28
// window.
const settled = (days, extra = {}) =>
  claimAt(days, { render_status: "live", puppet_image_url: "data:x", message: "Hello", house_image_url: null, ...extra });
eq("a settled dealt house at day 12 is due", houseNudgeDue({ claim: settled(12), housePicks: null, nowMs: now }), true);
eq("day 5 is too soon for the house letter", houseNudgeDue({ claim: settled(5), housePicks: null, nowMs: now }), false);
eq("day 40 is too late", houseNudgeDue({ claim: settled(40), housePicks: null, nowMs: now }), false);
eq("picks already chosen, no letter", houseNudgeDue({ claim: settled(12), housePicks: { door: "berry" }, nowMs: now }), false);
eq("a custom house already stands, no letter", houseNudgeDue({ claim: settled(12, { house_image_url: "data:y" }), housePicks: null, nowMs: now }), false);
eq("no puppet yet, the face letter owns them first", houseNudgeDue({ claim: claimAt(12, { message: "Hi" }), housePicks: null, nowMs: now }), false);
eq("unsettled homes get the tent letter, not this one", houseNudgeDue({ claim: claimAt(12, { render_status: "live", puppet_image_url: "data:x", house_image_url: null }), housePicks: null, nowMs: now }), false);

const houseLetter = houseChoiceMail({ to: "a@b.co", name: "Myles", plotId: "harbour-30", handle: "myles", unsubscribeUrl: "https://www.feltville.com/api/consent?t=x&a=out" });
eq("the house letter subject", houseLetter.subject, "Your house could look more like you");
check("both buttons are in the letter", houseLetter.text.includes("Pick a ready-made house") && houseLetter.text.includes("Make mine from a photo"));
check("both buttons render in the html", houseLetter.html.includes(">Pick a ready-made house</a>") && houseLetter.html.includes(">Make mine from a photo</a>"));
eq("the house letter passes the text filter", publishedTextIssue(houseLetter.text.replace(/https:\/\/\S+/g, "")), null);

console.log(`test-home-nudge: all ${checks} checks passed`);
