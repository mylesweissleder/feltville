// Unit checks for the founder's welcome: the pure rules in
// lib/founderWelcome.js (the note bank and the pick). The
// database half (leaveFounderWelcome) rides the same
// insertNote and insertWave the guestbook and waves suites
// already pin down.
//
// Run with: node scripts/test-founder-welcome.mjs

import { publishedTextIssue } from "../lib/village.js";
import { NOTE_MAX } from "../lib/guestbook.js";
import {
  FOUNDER_WELCOME,
  WELCOME_NOTES,
  FIRST_ON_STREET_NOTES,
  pickFounderWelcome,
  welcomeNotesClean,
} from "../lib/founderWelcome.js";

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

eq("the founder is Myles at 8 Boardwalk", FOUNDER_WELCOME.plotId, "harbour-30");
check("the general bank holds at least six wordings", WELCOME_NOTES.length >= 6);
check("the first-on-street bank holds at least two wordings", FIRST_ON_STREET_NOTES.length >= 2);

const all = [...WELCOME_NOTES, ...FIRST_ON_STREET_NOTES];
eq("no wording repeats anywhere in the bank", new Set(all).size, all.length);
for (const note of all) {
  check(`a note fits a stitch (${note.length} <= ${NOTE_MAX})`, note.length <= NOTE_MAX);
  eq("a note passes the published text filter", publishedTextIssue(note), null);
  check("a note signs as Myles", note.includes("Myles"));
}
check("the bank as a whole is clean", welcomeNotesClean());

// The pick: stable for a claim, varied across claims, and
// the first-on-street bank only ever serves a first settler.
eq(
  "the same claim always gets the same note",
  pickFounderWelcome({ claimId: 7 }),
  pickFounderWelcome({ claimId: 7 })
);
const seen = new Set();
for (let id = 0; id < WELCOME_NOTES.length; id++) seen.add(pickFounderWelcome({ claimId: id }));
eq("walking claim ids walks the whole general bank", seen.size, WELCOME_NOTES.length);
for (let id = 0; id < 12; id++) {
  check("a first settler is always served from the street bank", FIRST_ON_STREET_NOTES.includes(pickFounderWelcome({ firstOnStreet: true, claimId: id })));
  check("a later settler is never served a first-on-street line", !FIRST_ON_STREET_NOTES.includes(pickFounderWelcome({ firstOnStreet: false, claimId: id })));
}

console.log(`test-founder-welcome: all ${checks} checks passed`);
