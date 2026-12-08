// Unit checks for the weekly roundup's suggestion engine
// (lib/homeSuggestions.js) and the roundup letter's new
// blocks (lib/mailTemplates.js digestMail, plus the
// scheduled stand-down in digestScheduledDecision).
//
// Run with: node scripts/test-suggestions.mjs

import { missingForHome, suggestionForHome, SUGGESTION_LINES, FUN_LINES } from "../lib/homeSuggestions.js";
import { digestMail, digestScheduledDecision } from "../lib/mailTemplates.js";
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

const bareClaim = {
  render_status: "none",
  puppet_image_url: null,
  links: [],
  message: "",
  sign_kind: null,
  embed_url: null,
  bio: null,
};
const fullClaim = {
  render_status: "live",
  puppet_image_url: "data:image/png;base64,xx",
  links: [{ label: "Site", url: "https://example.com", featured: true }],
  message: "Chess on Tuesdays",
  sign_kind: "ask",
  embed_url: "https://youtube.com/watch?v=x",
  bio: "Here for the view.",
};
const fullPicks = { door: "berry" };

eq("a bare home is missing its puppet first", missingForHome({ claim: bareClaim, housePicks: null })[0], "puppet");
check("a bare home misses links, sign, embed, bio, house", ["links", "sign", "embed", "bio", "house"].every((k) => missingForHome({ claim: bareClaim, housePicks: null }).includes(k)));
eq("a full home misses nothing", missingForHome({ claim: fullClaim, housePicks: fullPicks }).length, 0);
check("a full home without a featured link misses featured", missingForHome({ claim: { ...fullClaim, links: [{ label: "Site", url: "https://example.com" }] }, housePicks: fullPicks }).includes("featured"));
check("a signed home without a kind misses askgive", missingForHome({ claim: { ...fullClaim, sign_kind: null }, housePicks: fullPicks }).includes("askgive"));

// Rotation: the same gaps, different weeks, different picks.
const gapClaim = { ...fullClaim, links: [], message: "", sign_kind: null, embed_url: null, bio: null };
const picks = new Set();
for (let w = 0; w < 7; w++) picks.add(suggestionForHome({ claim: gapClaim, housePicks: null, weekIndex: w }).key);
check("the pick rotates across weeks", picks.size >= 4);
// The puppet pin: a missing puppet holds the slot every week.
for (let w = 0; w < 7; w++) {
  eq(`week ${w} still leads with the puppet`, suggestionForHome({ claim: bareClaim, housePicks: null, weekIndex: w }).key, "puppet");
}
eq(
  "the same week always picks the same thing",
  suggestionForHome({ claim: bareClaim, housePicks: null, weekIndex: 3 }).key,
  suggestionForHome({ claim: bareClaim, housePicks: null, weekIndex: 3 }).key
);
const fun = suggestionForHome({ claim: fullClaim, housePicks: fullPicks, weekIndex: 0 });
check("a settled home gets a fun one", FUN_LINES.includes(fun.line));

// Every line passes the village's own text filter: the
// roundup never mails a word the sign painter would block.
for (const line of [...Object.values(SUGGESTION_LINES), ...FUN_LINES]) {
  eq("a suggestion line passes the text filter", publishedTextIssue(line), null);
}

// The letter: suggestion block, quiet line, neighbors line.
const quiet = digestMail({
  to: "a@b.co",
  name: "Sam",
  plotId: "downtown-29",
  news: { stitchCount: 0, waveCount: 0, stitches: [], homeCount: 1 },
  suggestion: { key: "links", line: SUGGESTION_LINES.links },
  newNeighbors: 2,
  unsubscribeUrl: "https://www.feltville.com/api/consent?t=x&a=out",
});
check("a quiet letter says the week was quiet", quiet.text.includes("A quiet week on your street."));
check("a quiet letter carries the suggestion", quiet.text.includes("One small thing for your home:") && quiet.text.includes("no links yet"));
check("a quiet letter counts the new neighbors", quiet.text.includes("2 new neighbors moved in this week"));
const busy = digestMail({
  to: "a@b.co",
  name: "Sam",
  plotId: "downtown-29",
  news: { stitchCount: 1, waveCount: 2, stitches: [], homeCount: 1 },
  suggestion: { key: "embed", line: SUGGESTION_LINES.embed },
});
check("a news letter keeps its counts line", busy.text.includes("1 new stitch and 2 new waves"));
check("a news letter carries the suggestion too", busy.text.includes("One small thing for your home:"));

// The scheduled stand-down.
eq("no run yet fires", digestScheduledDecision({ lastEndMs: null, nowMs: 1000 }).fire, true);
eq("a three day old run stands down", digestScheduledDecision({ lastEndMs: 0 + 1, nowMs: 3 * 24 * 3600 * 1000 }).fire, false);
eq("a seven day old run fires", digestScheduledDecision({ lastEndMs: 1, nowMs: 7 * 24 * 3600 * 1000 }).fire, true);

console.log(`test-suggestions: all ${checks} checks passed`);
