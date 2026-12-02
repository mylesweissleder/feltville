// Unit checks for the wave (lib/waves.js): the wordless
// hello's window, door, and counting rules, and the owner's
// news line.
//
// Run with: node scripts/test-waves.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed.

import { PLOTS, PLOT_BY_ID } from "../lib/village.js";
import { DOOR_CLOSED_COPY } from "../lib/guestbook.js";
import {
  WAVE_WINDOW_MS,
  WAVE_WEEK_MS,
  RECENT_WAVERS_MAX,
  waveDoorCheck,
  waveIdentity,
  waveWindowCheck,
  countRowsAfter,
  waveCountsFrom,
  parseSinceParam,
  newsLine,
} from "../lib/waves.js";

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
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0); // Dec 8 2026, noon UTC.
const row = (id, createdMs, handle = null) => ({
  id,
  waver_handle: handle,
  created_at: new Date(createdMs).toISOString(),
});

// ---- Identity: the email when given, else the connection,
// else nobody the register can count.
{
  eq("the window is a day", WAVE_WINDOW_MS, 24 * HOUR);
  eq("the week is seven windows", WAVE_WEEK_MS, 7 * 24 * HOUR);

  const byEmail = waveIdentity({ email: "  Myles@Example.com ", sourceIp: "1.2.3.4" });
  eq("an email waves as the email", byEmail.kind, "email");
  eq("and the email is cleaned", byEmail.key, "myles@example.com");

  const byIp = waveIdentity({ email: "", sourceIp: "1.2.3.4" });
  eq("no email waves as the connection", byIp.kind, "ip");
  eq("and the connection is the key", byIp.key, "1.2.3.4");

  const badEmail = waveIdentity({ email: "not-an-email", sourceIp: "5.6.7.8" });
  eq("a bad email falls back to the connection", badEmail.kind, "ip");
  eq("with the connection as key", badEmail.key, "5.6.7.8");

  const anon = waveIdentity({ email: "", sourceIp: "" });
  eq("neither is anonymous", anon.kind, "anon");
  eq("and carries no key", anon.key, null);

  const tooLong = waveIdentity({ email: `${"a".repeat(115)}@example.com`, sourceIp: "9.9.9.9" });
  eq("an over long email falls back to the connection", tooLong.kind, "ip");
}

// ---- The window: one wave per identity per home per 24
// hours, and the second wave is a friendly already, never
// an error and never a second row.
{
  eq("no wave in the window is fresh", waveWindowCheck({ wavesInWindow: 0 }).already, false);
  eq("one wave in the window is already", waveWindowCheck({ wavesInWindow: 1 }).already, true);
  eq("two in the window is still just already", waveWindowCheck({ wavesInWindow: 2 }).already, true);
  check("already is never a refusal", waveWindowCheck({ wavesInWindow: 1 }).ok);
  eq("a missing count reads as fresh", waveWindowCheck({}).already, false);

  // The boundary, counted the way the register counts: rows
  // strictly after the window's start.
  const start = NOW - WAVE_WINDOW_MS;
  eq("a wave at exactly 24 hours old is outside", countRowsAfter([row(1, start)], start), 0);
  eq("a wave one second inside counts", countRowsAfter([row(1, start + 1000)], start), 1);
  eq("a wave one second outside does not", countRowsAfter([row(1, start - 1000)], start), 0);
}

// ---- The door: closed takes no waves, with the stitch
// door's own closed line.
{
  check("an open door takes waves", waveDoorCheck(true).ok);
  const closed = waveDoorCheck(false);
  check("a closed door refuses", !closed.ok);
  eq("with the door's status", closed.status, 403);
  eq("and the closed door copy", closed.error, DOOR_CLOSED_COPY);
  eq("the copy is the short closed line", closed.error, "Their door is closed right now.");
}

// ---- Counts: totals, the week boundary, and the recent
// wavers (distinct handles, newest first, capped at three).
{
  eq("recent wavers cap at three", RECENT_WAVERS_MAX, 3);
  const rows = [
    row(1, NOW - 10 * 24 * HOUR, "old-timer"),
    row(2, NOW - WAVE_WEEK_MS - 1000, "just-outside"),
    row(3, NOW - WAVE_WEEK_MS + 1000, "just-inside"),
    row(4, NOW - 2 * HOUR, "sam"),
    row(5, NOW - 1 * HOUR, "myles"),
    row(6, NOW - 30 * 60 * 1000, "sam"),
    row(7, NOW - 10 * 60 * 1000, null),
  ];
  const counts = waveCountsFrom(rows, NOW);
  eq("the total is every wave", counts.total, 7);
  eq("the week stops at seven days", counts.week, 5);
  eq(
    "recent wavers are distinct, newest first, capped",
    JSON.stringify(counts.recentWavers),
    JSON.stringify(["sam", "myles", "just-inside"])
  );

  const none = waveCountsFrom([], NOW);
  eq("no rows is no waves", none.total, 0);
  eq("no rows is a quiet week", none.week, 0);
  eq("no rows is no wavers", none.recentWavers.length, 0);
  eq("a missing list reads as empty", waveCountsFrom(null, NOW).total, 0);

  const anonOnly = waveCountsFrom([row(1, NOW - HOUR, null), row(2, NOW - 2 * HOUR, null)], NOW);
  eq("anonymous waves still count", anonOnly.week, 2);
  eq("but name nobody", anonOnly.recentWavers.length, 0);
}

// ---- Since counting: the owner's news reads waves and
// stitches the same way, strictly after the last visit.
{
  const lastVisit = NOW - 3 * 24 * HOUR;
  const waves = [row(1, lastVisit - 1000), row(2, lastVisit), row(3, lastVisit + 1000), row(4, NOW)];
  eq("waves since counts only what landed after", countRowsAfter(waves, lastVisit), 2);
  eq("a wave at the visit moment itself is not news", countRowsAfter([row(1, lastVisit)], lastVisit), 0);
  eq("a bad moment counts nothing", countRowsAfter(waves, NaN), 0);

  eq("an ISO moment parses", parseSinceParam(new Date(NOW).toISOString()), NOW);
  eq("no moment is null", parseSinceParam(""), null);
  eq("a missing moment is null", parseSinceParam(undefined), null);
  eq("words are not a moment", parseSinceParam("last tuesday"), null);
}

// ---- The news line: both kinds, one kind, singulars, and
// silence when there is no news.
{
  eq(
    "stitches and waves together",
    newsLine({ stitches: 2, waves: 5 }),
    "2 new stitches and 5 new waves since your last visit."
  );
  eq("one stitch alone", newsLine({ stitches: 1, waves: 0 }), "1 new stitch since your last visit.");
  eq("one wave alone", newsLine({ stitches: 0, waves: 1 }), "1 new wave since your last visit.");
  eq("waves alone, plural", newsLine({ stitches: 0, waves: 3 }), "3 new waves since your last visit.");
  eq("no news is no line", newsLine({ stitches: 0, waves: 0 }), null);
  eq("an empty read is no line", newsLine({}), null);
  eq("bad counts read as no news", newsLine({ stitches: -2, waves: NaN }), null);
}

// ---- Against the real village: every home can be waved at,
// cast homes included.
{
  check("the village has plots", PLOTS.length > 0);
  for (const p of PLOTS) {
    check(`plot ${p.id} resolves for a wave`, PLOT_BY_ID[p.id] === p);
  }
}

console.log(`test-waves: all ${checks} checks passed`);
