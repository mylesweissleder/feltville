// Unit checks for Stitches: the pure rules in lib/guestbook.js.
//
// Run with: node scripts/test-guestbook.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { PLOTS, PLOT_BY_ID, RESIDENT_BY_PLOT, publishedTextIssue } from "../lib/village.js";
import {
  NOTE_MAX,
  NOTES_PAGE_MAX,
  STITCH_KIT_COPY,
  DOOR_CLOSED_COPY,
  PATCH_COLORS,
  patchColorFor,
  prepareNoteBody,
  checkPublicText,
  resolveAuthorIdentity,
  rateGuardCheck,
  signingDoorCheck,
  ownerGateCheck,
  publicNote,
  publicNotesFrom,
  pinPlan,
} from "../lib/guestbook.js";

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

// ---- The shape of the thing: a stitch is one short line, the
// list a plot shows caps at 50, and the door copy is the ruled
// line word for word.
eq("a stitch is 140 letters at most", NOTE_MAX, 140);
eq("a plot shows at most 50 stitches", NOTES_PAGE_MAX, 50);
eq("the closed door line is the ruled line", DOOR_CLOSED_COPY, "Their door is closed right now.");
check("the stitch kit copy names the kit", STITCH_KIT_COPY.startsWith("The stitch kit cannot sew that one."));

// ---- The filter is the gate: hard trips refuse with the stitch
// kit copy, the same civility rules as the signs. No viewpoint
// rules: a cause message passes clean.
{
  const slur = prepareNoteBody("you are a retard");
  check("a slur in the body is refused", !slur.ok);
  eq("a slur refusal carries the stitch kit copy", slur.error, STITCH_KIT_COPY);

  const profane = prepareNoteBody("what the fuck, neighbour");
  check("hard profanity is refused", !profane.ok);
  eq("a profanity refusal carries the stitch kit copy", profane.error, STITCH_KIT_COPY);

  const contact = prepareNoteBody("call me at 415 555 0132");
  check("contact info in the body is refused", !contact.ok);

  const site = prepareNoteBody("see my site at example.com");
  check("a web address in the body is refused", !site.ok);

  const cause = prepareNoteBody("Free Palestine. Peace for every street, here and there.");
  check("a cause message passes the filter", cause.ok);
  eq("a cause message is stored as written", cause.body, "Free Palestine. Peace for every street, here and there.");

  const kind = prepareNoteBody("Love the new curtains. Welcome to the street.");
  check("a plain kind note passes", kind.ok);
  eq("a plain kind note is stored as written", kind.body, "Love the new curtains. Welcome to the street.");

  // The soft exception, same as the global message: one mild word
  // is starred and the stitch goes up.
  const mild = prepareNoteBody("Damn, your garden looks good");
  check("a lone mild word is not refused", mild.ok);
  eq("a lone mild word is starred", mild.body, "***, your garden looks good");

  // Names get no starring: any trip in a name or a hometown
  // refuses the whole stitch.
  const badName = checkPublicText("shit", "name");
  check("a tripping name is refused", !badName.ok);
  check("a name refusal names the kit", badName.error.includes("stitch kit"));
  const goodName = checkPublicText("Sam Okafor", "name");
  check("a plain name passes", goodName.ok);
  const badTown = checkPublicText("porn town", "hometown");
  check("a tripping hometown is refused", !badTown.ok);
}

// ---- The length cap, enforced on the trimmed body.
{
  const atCap = prepareNoteBody("a".repeat(140));
  check("a body at the cap passes", atCap.ok);
  eq("a body at the cap keeps its length", atCap.body.length, 140);
  const overCap = prepareNoteBody("a".repeat(141));
  check("a body past the cap is refused", !overCap.ok);
  check("the cap refusal names the cap", overCap.error.includes("140"));
  const padded = prepareNoteBody(`  ${"a".repeat(140)}  `);
  check("padding does not count toward the cap", padded.ok);
  const empty = prepareNoteBody("   ");
  check("an empty body is refused", !empty.ok);
  const missing = prepareNoteBody(undefined);
  check("a missing body is refused", !missing.ok);
}

// ---- The rate guards: one stitch per person on one plot per
// day (409), one stitch per person per hour village wide (429).
// The plot guard reads first: it is the more specific story.
{
  const fresh = rateGuardCheck({ notesOnPlotToday: 0, notesInVillageHour: 0 });
  check("no recent stitches means a clear guard", fresh.ok);
  const plotDay = rateGuardCheck({ notesOnPlotToday: 1, notesInVillageHour: 0 });
  check("a stitch on this plot today blocks", !plotDay.ok);
  eq("the plot guard reason", plotDay.reason, "plot-day");
  eq("the plot guard status", plotDay.status, 409);
  const villageHour = rateGuardCheck({ notesOnPlotToday: 0, notesInVillageHour: 1 });
  check("a stitch anywhere this hour blocks", !villageHour.ok);
  eq("the village guard reason", villageHour.reason, "village-hour");
  eq("the village guard status", villageHour.status, 429);
  const both = rateGuardCheck({ notesOnPlotToday: 2, notesInVillageHour: 3 });
  eq("the plot guard wins when both trip", both.reason, "plot-day");
  const none = rateGuardCheck();
  check("missing counts read as zero", none.ok);
}

// ---- Resident identity: a stitch signed from a claim carries
// the claim's name and hometown and the author's plot id, never
// the typed fields. A guest carries what they typed.
{
  const claim = { plot_id: "lantern-4", resident_name: "Walt Harper", hometown: "Austin", email: "walt@example.com" };
  const asResident = resolveAuthorIdentity({ claim, name: "Typed Wrong", hometown: "Nowhere" });
  eq("a resident stitch takes the claim name", asResident.authorName, "Walt Harper");
  eq("a resident stitch takes the claim hometown", asResident.authorHometown, "Austin");
  eq("a resident stitch carries the author plot", asResident.authorPlotId, "lantern-4");

  const asGuest = resolveAuthorIdentity({ claim: null, name: "  Sam  ", hometown: " Omaha " });
  eq("a guest stitch takes the typed name, trimmed", asGuest.authorName, "Sam");
  eq("a guest stitch takes the typed hometown, trimmed", asGuest.authorHometown, "Omaha");
  eq("a guest stitch has no author plot", asGuest.authorPlotId, null);

  const noTown = resolveAuthorIdentity({ claim: null, name: "Sam", hometown: "" });
  eq("a guest with no hometown carries none", noTown.authorHometown, null);

  const bareClaim = resolveAuthorIdentity({ claim: { plot_id: "farms-2" }, name: "X", hometown: "Y" });
  eq("a claim with no name reads as a neighbour", bareClaim.authorName, "A neighbour");
  eq("a claim with no hometown carries none", bareClaim.authorHometown, null);
}

// ---- The public shape: what GET returns. Hidden stitches are
// excluded, the pin leads, the rest run newest first, the list
// caps at 50, and no shape ever carries an email.
{
  const rows = [
    { id: 1, plot_id: "downtown-1", author_name: "Ana", author_email: "ana@example.com", author_plot_id: null, author_hometown: "Omaha", body: "first", hidden: false, pinned: false, created_at: "2026-11-01T10:00:00.000Z" },
    { id: 2, plot_id: "downtown-1", author_name: "Bo", author_email: "bo@example.com", author_plot_id: "farms-2", author_hometown: "Austin", body: "hidden one", hidden: true, pinned: false, created_at: "2026-11-03T10:00:00.000Z" },
    { id: 3, plot_id: "downtown-1", author_name: "Cy", author_email: "cy@example.com", author_plot_id: null, author_hometown: null, body: "pinned one", hidden: false, pinned: true, created_at: "2026-11-02T10:00:00.000Z" },
    { id: 4, plot_id: "downtown-1", author_name: "Di", author_email: "di@example.com", author_plot_id: "farms-2", author_hometown: "Austin", body: "newest", hidden: false, pinned: false, created_at: "2026-11-04T10:00:00.000Z" },
  ];
  const list = publicNotesFrom(rows);
  eq("hidden stitches are excluded", list.length, 3);
  eq("the pinned stitch leads", list[0].id, 3);
  eq("newest follows the pin", list[1].id, 4);
  eq("oldest visible runs last", list[2].id, 1);
  check("no public stitch carries an email field", list.every((n) => !("author_email" in n) && !("email" in n)));
  check("no public stitch leaks an email value", !JSON.stringify(list).includes("@example.com"));
  check("no public stitch carries a hidden flag", list.every((n) => !("hidden" in n)));
  eq("a resident stitch keeps its author plot", list.find((n) => n.id === 4).author_plot_id, "farms-2");
  eq("a guest stitch carries no author plot", list.find((n) => n.id === 1).author_plot_id, null);
  eq("the public shape keeps the hometown", list.find((n) => n.id === 1).author_hometown, "Omaha");
  eq("the public shape keeps the pin as a boolean", list[0].pinned, true);
  eq("a missing row shapes to null", publicNote(null), null);
  eq("an empty register shapes to an empty list", publicNotesFrom([]).length, 0);
  eq("a missing register shapes to an empty list", publicNotesFrom(undefined).length, 0);

  // The cap: 60 visible stitches in, exactly 50 out, newest kept.
  const many = Array.from({ length: 60 }, (_, i) => ({
    id: i + 1,
    plot_id: "downtown-1",
    author_name: `N${i + 1}`,
    author_email: "n@example.com",
    author_plot_id: null,
    author_hometown: null,
    body: `note ${i + 1}`,
    hidden: false,
    pinned: false,
    created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
  }));
  const capped = publicNotesFrom(many);
  eq("the display list caps at 50", capped.length, NOTES_PAGE_MAX);
  eq("the cap keeps the newest", capped[0].id, 60);
  eq("the cap drops the oldest past 50", capped[capped.length - 1].id, 11);
}

// ---- One pin per plot: pinning a stitch plans the unpinning of
// whichever stitch held the pin.
{
  const rows = [
    { id: 1, pinned: true },
    { id: 2, pinned: false },
    { id: 3, pinned: false },
  ];
  const plan = pinPlan(rows, 3);
  eq("the plan pins the new stitch", plan.pin, 3);
  eq("the plan unpins the old holder", JSON.stringify(plan.unpin), JSON.stringify([1]));
  const repin = pinPlan(rows, 1);
  eq("repinning the holder unpins nothing", repin.unpin.length, 0);
  const noPins = pinPlan([{ id: 9, pinned: false }], 9);
  eq("pinning on a bare plot unpins nothing", noPins.unpin.length, 0);
}

// ---- The door: closed blocks signing with the ruled copy and
// the 403 the route answers with.
{
  const open = signingDoorCheck(true);
  check("an open door lets a stitch in", open.ok);
  const closed = signingDoorCheck(false);
  check("a closed door blocks signing", !closed.ok);
  eq("a closed door answers 403", closed.status, 403);
  eq("a closed door carries the ruled line", closed.error, "Their door is closed right now.");
}

// ---- The owner gate: only the email on the plot's claim can
// hide, pin, or move the door. Case and spacing never matter.
{
  const claim = { plot_id: "downtown-1", email: "Owner@Example.com" };
  check("the owner passes their own gate", ownerGateCheck({ claim, email: "owner@example.com" }).ok);
  check("the gate ignores case and padding", ownerGateCheck({ claim, email: "  OWNER@example.com " }).ok);
  const stranger = ownerGateCheck({ claim, email: "someoneelse@example.com" });
  check("a non owner is refused", !stranger.ok);
  eq("a non owner reads as not owner", stranger.reason, "not-owner");
  const noClaim = ownerGateCheck({ claim: null, email: "owner@example.com" });
  check("a plot with no claim has no owner tools", !noClaim.ok);
  eq("a missing claim reads as no claim", noClaim.reason, "no-claim");
  check("a blank email never passes", !ownerGateCheck({ claim, email: "" }).ok);
}

// ---- The palette: patches rotate through the brand felt tones
// and wrap, so any line of patches mixes its colours.
{
  check("the palette leads with Village Rust", PATCH_COLORS[0] === "#b4552d");
  eq("the first patch is the first colour", patchColorFor(0), PATCH_COLORS[0]);
  eq("the palette wraps", patchColorFor(PATCH_COLORS.length), PATCH_COLORS[0]);
  eq("the second wrap lands right", patchColorFor(PATCH_COLORS.length + 2), PATCH_COLORS[2]);
  check("every patch colour is a hex tone", PATCH_COLORS.every((c) => /^#[0-9a-f]{6}$/i.test(c)));
}

// ---- Against the real village: every plot can carry a
// guestbook, and the filter the kit uses is the village filter.
{
  check("the village has plots", PLOTS.length > 0);
  for (const p of PLOTS) {
    check(`plot ${p.id} resolves in the plot map`, PLOT_BY_ID[p.id] === p);
  }
  check("the kit filter is the village filter", publishedTextIssue("Free Palestine") === null);
  check("seeded plots exist for cast guestbooks", Object.keys(RESIDENT_BY_PLOT).length > 0);
}

console.log(`test-guestbook: all ${checks} checks passed`);
