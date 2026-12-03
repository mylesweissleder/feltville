// Unit checks for the return landing (lib/landing.js): the
// owner's news line with the newest stitch's first words,
// the street's state sentence, and the newest board entries,
// plus the shape of the home page that composes them (the
// experience first, every tool behind the Tend your home
// door, the stranger view untouched).
//
// Run with: node scripts/test-landing.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed.

import { readFileSync } from "node:fs";
import {
  firstWords,
  newestStitchSince,
  countStitchesSince,
  ownerNewsText,
  streetLine,
  latestBoardEntries,
} from "../lib/landing.js";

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

// --- firstWords -------------------------------------------------

eq("short stitch reads whole", firstWords("Lovely home, welcome in."), "Lovely home, welcome in.");
eq(
  "long stitch cuts at a word edge",
  firstWords("Welcome to the street, neighbor. Your sign made me laugh out loud."),
  "Welcome to the street, neighbor. Your sign made..."
);
eq("empty stitch has no words", firstWords(""), "");
eq("padding and gaps collapse", firstWords("  hello   there  "), "hello there");
eq("a custom cap holds", firstWords("one two three four", 2), "one two...");

// --- newestStitchSince / countStitchesSince ----------------------

const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
const note = (id, ms, body, extra = {}) => ({
  id,
  author_name: "A Neighbor",
  body,
  created_at: new Date(ms).toISOString(),
  ...extra,
});
const notes = [
  note(1, T0 - 1000, "Before the stamp."),
  note(2, T0, "Right at the stamp."),
  note(3, T0 + 1000, "The first new one."),
  note(4, T0 + 5000, "The newest one."),
  note(5, T0 + 9000, "Hidden news.", { hidden: true }),
];

eq("the newest stitch after the stamp wins", newestStitchSince(notes, T0)?.id, 4);
eq("a stitch at the stamp is not news", newestStitchSince([note(2, T0, "x")], T0), null);
eq("no new stitches is no stitch", newestStitchSince(notes, T0 + 10000), null);
eq("a bad moment is no stitch", newestStitchSince(notes, NaN), null);
eq("an empty book is no stitch", newestStitchSince([], T0), null);
eq("stitches since the stamp count", countStitchesSince(notes, T0), 2);
eq("stitches since a later stamp thin out", countStitchesSince(notes, T0 + 4000), 1);

// --- ownerNewsText ------------------------------------------------

eq("no news is the quiet line", ownerNewsText({}), "All quiet on your street.");
eq("bad counts are the quiet line", ownerNewsText({ stitches: -2, waves: NaN }), "All quiet on your street.");
eq(
  "counts alone read as they always have",
  ownerNewsText({ stitches: 1, waves: 2 }),
  "1 new stitch and 2 new waves since your last visit."
);
eq(
  "waves alone speak alone",
  ownerNewsText({ waves: 3 }),
  "3 new waves since your last visit."
);
eq(
  "the newest stitch lends its first words",
  ownerNewsText({
    stitches: 1,
    waves: 2,
    newestStitch: {
      author_name: "Ruth Rinaldi",
      body: "Welcome to the street, neighbor. Your sign made me laugh out loud.",
    },
  }),
  '1 new stitch and 2 new waves since your last visit. Newest stitch, from Ruth Rinaldi: "Welcome to the street, neighbor. Your sign made..."'
);
eq(
  "a stitch with no counted stitches lends nothing",
  ownerNewsText({ waves: 1, newestStitch: { author_name: "Ruth", body: "Hello there." } }),
  "1 new wave since your last visit."
);
eq(
  "an unnamed stitch still lends its words",
  ownerNewsText({ stitches: 2, newestStitch: { body: "Lovely home." } }),
  '2 new stitches since your last visit. Newest stitch: "Lovely home."'
);

// --- streetLine ----------------------------------------------------

eq(
  "a filling street counts its homes",
  streetLine({ street: "Boardwalk", claimed: 2, total: 9 }),
  "2 of 9 homes on Boardwalk have neighbors."
);
eq(
  "a full street says so",
  streetLine({ street: "Boardwalk", claimed: 9, total: 9 }),
  "Every home on Boardwalk has a neighbor."
);
eq(
  "an empty street waits",
  streetLine({ street: "Boardwalk", claimed: 0, total: 9 }),
  "No homes on Boardwalk have neighbors yet."
);
eq("an overcount clamps to full", streetLine({ street: "Boardwalk", claimed: 12, total: 9 }), "Every home on Boardwalk has a neighbor.");
eq("no street is no line", streetLine({ claimed: 1, total: 9 }), "");
eq("no homes is no line", streetLine({ street: "Boardwalk", claimed: 0, total: 0 }), "");

// --- latestBoardEntries --------------------------------------------

const resident = (over) => ({
  name: "A Neighbor",
  plotId: "harbour-1",
  globalMessage: null,
  signKind: null,
  seed: false,
  createdAt: null,
  ...over,
});
const board = [
  resident({ name: "Plain Sign", plotId: "p1", globalMessage: "Just saying hi." }),
  resident({ name: "Kind No Words", plotId: "p2", signKind: "ask", globalMessage: "  " }),
  resident({ name: "Old Ask", plotId: "p3", signKind: "ask", globalMessage: "a chess partner", createdAt: "2026-12-01T10:00:00.000Z" }),
  resident({ name: "New Give", plotId: "p4", signKind: "give", globalMessage: "guitar lessons", createdAt: "2026-12-03T09:00:00.000Z" }),
  resident({ name: "Mid Ask", plotId: "p5", signKind: "ask", globalMessage: "a book club", createdAt: "2026-12-02T10:00:00.000Z" }),
  resident({ name: "Cast Give", plotId: "p6", signKind: "give", globalMessage: "a walking buddy", seed: true }),
];

const latest = latestBoardEntries(board, 3);
eq("the board slice takes three", latest.length, 3);
eq("newest claim leads", latest[0].name, "New Give");
eq("then the next newest", latest[1].name, "Mid Ask");
eq("then the oldest claim", latest[2].name, "Old Ask");
eq("a plain sign never stands", latestBoardEntries(board, 10).some((e) => e.name === "Plain Sign"), false);
eq("a kind with no words never stands", latestBoardEntries(board, 10).some((e) => e.name === "Kind No Words"), false);
eq("cast follows the claims", latestBoardEntries(board, 10).at(-1).name, "Cast Give");
eq("the full read keeps every standing entry", latestBoardEntries(board, 10).length, 4);
eq("a zero limit is an empty slice", latestBoardEntries(board, 0).length, 0);
eq("no residents is an empty slice", latestBoardEntries(null).length, 0);
eq("an entry carries its kind", latest[0].kind, "give");

// --- the composed page ----------------------------------------------

const homeApp = readFileSync(new URL("../components/HomePageApp.js", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/ResidentCard.js", import.meta.url), "utf8");
const waves = readFileSync(new URL("../components/Waves.js", import.meta.url), "utf8");
const today = readFileSync(new URL("../components/VillageToday.js", import.meta.url), "utf8");
const landing = readFileSync(new URL("../lib/landing.js", import.meta.url), "utf8");

check("the home page passes the landing to the card", homeApp.includes("landing={isOwner}"));
check("the home page renders the village today for the owner", homeApp.includes("<VillageToday"));
check("the Tend your home door exists", homeApp.includes("Tend your home"));
check("the door starts closed", homeApp.includes("useState(false)") && homeApp.includes("aria-expanded={tendOpen}"));
check("Settling in moved into the home page, behind the door", homeApp.includes("<SettleIn"));
check("the deed still renders inside the door", homeApp.includes('className="deedWrap"'));
check("the Crew Studio still renders inside the door", homeApp.includes("<CrewShotPanel"));
check(
  "the door wraps Settling in before the deed",
  homeApp.indexOf("<SettleIn") > homeApp.indexOf("tendBody") &&
    homeApp.indexOf("<SettleIn") < homeApp.indexOf('className="deedWrap"')
);
check("the card keeps Settling in off the landing", card.includes("resident.dbClaim && !landing ? (\n        <SettleIn"));
check("the card keeps the old news line off the landing", card.includes("!landing ? <OwnerNewsLine"));
check("the landing news runs in the card", card.includes("<OwnerLandingNews"));
check("the landing news lives with the waves", waves.includes("export function OwnerLandingNews"));
check("the landing news moves the seen stamp", waves.includes("writeStamp(seenKey(plot.id), now)"));
check("the village today reads the board slice", today.includes("latestBoardEntries(residents, 3)"));
check("no em dash in the landing module", !landing.includes("—"));
check("no em dash in the village today", !today.includes("—"));

console.log(`test-landing: all ${checks} checks passed`);
