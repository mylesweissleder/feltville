// Unit checks for the consents register's pure rules
// (lib/consents.js): the token shape, the status transitions,
// and who the digest and the Gazette may go to. The register
// reads and writes take a live sql client and are not
// exercised here, the way lib/mail.js is not exercised by
// test-mail.mjs: the rules are the contract.
//
// Run with: node scripts/test-consents.mjs

import {
  CONSENT_KINDS,
  CONSENT_STATUSES,
  makeConsentToken,
  consentTokenShapeOk,
  normalizeConsentEmail,
  consentTransition,
  digestEligible,
  gazetteEligible,
  societyListed,
} from "../lib/consents.js";
import { consentUrl } from "../lib/mailTemplates.js";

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

// ---- The vocabulary: three kinds this build writes, three
// statuses, and asked is a record of asking, never a yes.
{
  eq("gazette is the first kind", CONSENT_KINDS[0], "gazette");
  eq("giveaway_alert is the second kind", CONSENT_KINDS[1], "giveaway_alert");
  eq("society is the third kind", CONSENT_KINDS[2], "society");
  eq("three kinds, no more", CONSENT_KINDS.length, 3);
  eq("the statuses are asked, in, out", CONSENT_STATUSES.join(","), "asked,opted_in,opted_out");
}

// ---- Tokens: unguessable shape, url safe, and unique.
{
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const token = makeConsentToken();
    check("a made token matches the shape", consentTokenShapeOk(token));
    check("a made token is at least 24 characters", token.length >= 24);
    check("a made token needs no url escaping", encodeURIComponent(token) === token);
    check("a made token is unique", !seen.has(token));
    seen.add(token);
  }
  eq("a thousand tokens, a thousand shapes", seen.size, 1000);

  check("a short string is not a token", !consentTokenShapeOk("abc123"));
  check("a token with spaces is not a token", !consentTokenShapeOk("a".repeat(20) + " bbbb"));
  check("a token with a slash is not a token", !consentTokenShapeOk("a".repeat(20) + "/bbbb"));
  check("a token with a plus is not a token", !consentTokenShapeOk("a".repeat(20) + "+bbbb"));
  check("an empty string is not a token", !consentTokenShapeOk(""));
  check("a missing token is not a token", !consentTokenShapeOk(null));
  check("a number is not a token", !consentTokenShapeOk(123456789012345678901234));

  const token = makeConsentToken();
  eq(
    "a consent link carries the token whole",
    consentUrl(token, "in"),
    `https://feltville.com/api/consent?t=${token}&a=in`
  );
}

// ---- Emails are normalized the way the register keys them.
{
  eq("an email is trimmed and lowered", normalizeConsentEmail("  Maya@Example.COM "), "maya@example.com");
  eq("a missing email normalizes to empty", normalizeConsentEmail(null), "");
}

// ---- Transitions: the ask never moves a standing answer,
// a tap always lands, and taps are idempotent.
{
  // The welcome ask, meeting every state it can find.
  eq("a first ask is born asked", consentTransition(null, "ask"), "asked");
  eq("an ask leaves asked alone", consentTransition("asked", "ask"), "asked");
  eq("an ask never downgrades a yes", consentTransition("opted_in", "ask"), "opted_in");
  eq("an ask never resets an opt-out", consentTransition("opted_out", "ask"), "opted_out");

  // The yes tap.
  eq("a yes from asked lands in", consentTransition("asked", "in"), "opted_in");
  eq("a yes from no row lands in", consentTransition(null, "in"), "opted_in");
  eq("a double yes is idempotent", consentTransition("opted_in", "in"), "opted_in");
  eq("a yes after an opt-out is the resident's own word", consentTransition("opted_out", "in"), "opted_in");

  // The stop tap.
  eq("a stop from in lands out", consentTransition("opted_in", "out"), "opted_out");
  eq("a stop from asked lands out", consentTransition("asked", "out"), "opted_out");
  eq("a double stop is idempotent", consentTransition("opted_out", "out"), "opted_out");

  // The two walks a real row takes.
  let s = consentTransition(null, "ask");
  s = consentTransition(s, "in");
  s = consentTransition(s, "ask"); // a second home, a second welcome
  eq("ask, yes, asked again: still in", s, "opted_in");

  let t = consentTransition(null, "ask");
  t = consentTransition(t, "in");
  t = consentTransition(t, "out");
  t = consentTransition(t, "ask"); // a later welcome must not revive it
  eq("ask, yes, stop, asked again: still out", t, "opted_out");
}

// ---- Digest standing: service mail about your own home
// goes to everyone but the opted out.
{
  eq("no row still gets the roundup", digestEligible(null), true);
  eq("asked still gets the roundup", digestEligible({ status: "asked" }), true);
  eq("opted in gets the roundup", digestEligible({ status: "opted_in" }), true);
  eq("opted out stops the roundup", digestEligible({ status: "opted_out" }), false);
}

// ---- Gazette standing: only a recorded yes is a yes.
{
  eq("no row gets no paper", gazetteEligible(null), false);
  eq("asked is not a yes", gazetteEligible({ status: "asked" }), false);
  eq("opted in gets the paper", gazetteEligible({ status: "opted_in" }), true);
  eq("opted out gets no paper", gazetteEligible({ status: "opted_out" }), false);
}

// ---- The doorbell kind walks the same road as the paper:
// a yes is idempotent, a stop sticks against every later
// ask, and only the person's own fresh yes revives it.
{
  let s = consentTransition(null, "ask"); // the proof shows the ask
  eq("a doorbell row is born asked", s, "asked");
  s = consentTransition(s, "in"); // the tap at the proof
  eq("the doorbell yes lands in", s, "opted_in");
  s = consentTransition(s, "in"); // a second tap, another visit
  eq("a double doorbell yes is idempotent", s, "opted_in");
  s = consentTransition(s, "out"); // the stop link in the letter
  eq("the doorbell stop lands out", s, "opted_out");
  s = consentTransition(s, "ask"); // no letter re-asks, but the rule holds
  eq("the doorbell stop sticks against an ask", s, "opted_out");
  s = consentTransition(s, "in"); // their own fresh yes, nobody else's
  eq("a fresh doorbell yes revives the row", s, "opted_in");
}

// ---- Kinds are independent: one resident, two rows, and an
// answer on one never moves the other. Rows are keyed by
// (email, kind) in the register; this walk models that keying
// with the shared transition rule.
{
  const rows = new Map();
  const key = (email, kind) => `${email}|${kind}`;
  const apply = (email, kind, action) => {
    const k = key(email, kind);
    rows.set(k, consentTransition(rows.get(k) || null, action));
    return rows.get(k);
  };
  const maya = "maya@example.com";

  apply(maya, "gazette", "ask");
  apply(maya, "gazette", "in");
  apply(maya, "giveaway_alert", "in");
  eq("the paper yes stands", rows.get(key(maya, "gazette")), "opted_in");
  eq("the doorbell yes stands", rows.get(key(maya, "giveaway_alert")), "opted_in");

  apply(maya, "giveaway_alert", "out");
  eq("stopping the doorbell stops the doorbell", rows.get(key(maya, "giveaway_alert")), "opted_out");
  eq("stopping the doorbell leaves the paper alone", rows.get(key(maya, "gazette")), "opted_in");
  eq("the paper still goes to her", gazetteEligible({ status: rows.get(key(maya, "gazette")) }), true);
  eq("the roundup still goes to her", digestEligible({ status: rows.get(key(maya, "gazette")) }), true);

  apply(maya, "gazette", "out");
  eq("stopping the paper stops the paper", rows.get(key(maya, "gazette")), "opted_out");
  eq("the doorbell answer is unmoved either way", rows.get(key(maya, "giveaway_alert")), "opted_out");

  apply(maya, "giveaway_alert", "in");
  eq("a doorbell yes revives only the doorbell", rows.get(key(maya, "giveaway_alert")), "opted_in");
  eq("the paper stays stopped", rows.get(key(maya, "gazette")), "opted_out");
}

// ---- The Society kind walks the same road: a yes is
// interest only, it is idempotent, a stop sticks against
// every later welcome, and only the person's own fresh yes
// revives the row.
{
  let s = consentTransition(null, "ask"); // the welcome readies the row
  eq("a society row is born asked", s, "asked");
  eq("asked is not on the list", societyListed({ kind: "society", status: s }), false);
  s = consentTransition(s, "in"); // the Count Me In tap
  eq("the society yes lands in", s, "opted_in");
  eq("a yes is on the list", societyListed({ kind: "society", status: s }), true);
  s = consentTransition(s, "in"); // a second tap, another visit
  eq("a double society yes is idempotent", s, "opted_in");
  s = consentTransition(s, "ask"); // a second home, a second welcome
  eq("a later welcome never resets a society yes", s, "opted_in");
  s = consentTransition(s, "out"); // the stop link in a letter
  eq("the society stop lands out", s, "opted_out");
  eq("a stop is off the list", societyListed({ kind: "society", status: s }), false);
  s = consentTransition(s, "ask"); // a later welcome must not revive it
  eq("a later welcome never resets a society opt-out", s, "opted_out");
  s = consentTransition(s, "in"); // their own fresh yes, nobody else's
  eq("a fresh society yes revives the row", s, "opted_in");

  eq("no row is not on the list", societyListed(null), false);
  eq("a gazette yes is not a society yes", societyListed({ kind: "gazette", status: "opted_in" }), false);
  eq("a doorbell yes is not a society yes", societyListed({ kind: "giveaway_alert", status: "opted_in" }), false);
}

// ---- The Society answer never moves the other lists, and
// theirs never move it. Same (email, kind) keyed model as
// the walk above.
{
  const rows = new Map();
  const key = (email, kind) => `${email}|${kind}`;
  const apply = (email, kind, action) => {
    const k = key(email, kind);
    rows.set(k, consentTransition(rows.get(k) || null, action));
    return rows.get(k);
  };
  const jo = "jo@example.com";

  apply(jo, "society", "in");
  apply(jo, "gazette", "ask");
  eq("a society yes stands on its own row", rows.get(key(jo, "society")), "opted_in");
  eq("a society yes asks nothing of the paper", rows.get(key(jo, "gazette")), "asked");
  eq("the paper still does not go to them", gazetteEligible({ status: rows.get(key(jo, "gazette")) }), false);

  apply(jo, "gazette", "out");
  eq("stopping the paper stops the paper only", rows.get(key(jo, "gazette")), "opted_out");
  eq("the society yes is unmoved", rows.get(key(jo, "society")), "opted_in");
  eq("they still stand on the society list", societyListed({ kind: "society", status: rows.get(key(jo, "society")) }), true);

  apply(jo, "society", "out");
  eq("stopping the society list stops the society list", rows.get(key(jo, "society")), "opted_out");
  eq("the paper answer is unmoved either way", rows.get(key(jo, "gazette")), "opted_out");
}

// ---- The admin count's shape: one number per kind, counted
// off the same rows the register holds. The route answers
// { gazetteOptIns, giveawayAlertOptIns, societyOptIns };
// this models the counting rule behind those three numbers.
{
  const rows = [
    { email: "a@example.com", kind: "gazette", status: "opted_in" },
    { email: "b@example.com", kind: "gazette", status: "opted_in" },
    { email: "c@example.com", kind: "gazette", status: "asked" },
    { email: "d@example.com", kind: "gazette", status: "opted_out" },
    { email: "a@example.com", kind: "giveaway_alert", status: "opted_in" },
    { email: "e@example.com", kind: "giveaway_alert", status: "opted_out" },
    { email: "a@example.com", kind: "society", status: "opted_in" },
    { email: "f@example.com", kind: "society", status: "opted_in" },
    { email: "g@example.com", kind: "society", status: "opted_in" },
    { email: "h@example.com", kind: "society", status: "asked" },
    { email: "i@example.com", kind: "society", status: "opted_out" },
  ];
  const countFor = (kind) => rows.filter((r) => r.kind === kind && r.status === "opted_in").length;
  const counts = {
    gazetteOptIns: countFor("gazette"),
    giveawayAlertOptIns: countFor("giveaway_alert"),
    societyOptIns: countFor("society"),
  };
  eq("the count shape names the gazette number", counts.gazetteOptIns, 2);
  eq("the count shape names the doorbell number", counts.giveawayAlertOptIns, 1);
  eq("the count shape names the society number", counts.societyOptIns, 3);
  eq(
    "the count shape is exactly the three numbers",
    Object.keys(counts).join(","),
    "gazetteOptIns,giveawayAlertOptIns,societyOptIns"
  );
  eq(
    "the society count matches the listed rule row by row",
    counts.societyOptIns,
    rows.filter((r) => societyListed(r)).length
  );
}

console.log(`test-consents: all ${checks} checks passed`);
