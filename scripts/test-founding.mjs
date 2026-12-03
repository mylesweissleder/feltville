// Unit checks for the founding stakes (lib/founding.js):
// the email cleaning, the town idea's cap, the one stake
// per email write plan, the per connection throttle
// decision, and the public count's shape.
//
// Run with: node scripts/test-founding.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed.

import {
  TOWN_IDEA_MAX,
  FOUNDING_IP_LIMIT,
  cleanFoundingEmail,
  cleanTownIdea,
  planStakeWrite,
  foundingIpCapDecision,
  foundingCountShape,
} from "../lib/founding.js";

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

// ---- The email: cleaned the way every public route in
// the village cleans it, and anything implausible refused
// as "".
{
  eq("a plain email passes", cleanFoundingEmail("mayor@example.com"), "mayor@example.com");
  eq("it trims and lowers", cleanFoundingEmail("  Mayor@Example.COM "), "mayor@example.com");
  eq("a plus tag passes", cleanFoundingEmail("a+b@example.co.uk"), "a+b@example.co.uk");
  eq("no at sign is refused", cleanFoundingEmail("mayor.example.com"), "");
  eq("no dot after the at is refused", cleanFoundingEmail("mayor@example"), "");
  eq("a space inside is refused", cleanFoundingEmail("may or@example.com"), "");
  eq("empty is refused", cleanFoundingEmail(""), "");
  eq("missing is refused", cleanFoundingEmail(undefined), "");
  eq("a number is refused", cleanFoundingEmail(42), "");
  eq("an overlong email is refused", cleanFoundingEmail(`${"a".repeat(110)}@example.com`), "");
}

// ---- The town idea: one free line, optional, folded and
// capped at TOWN_IDEA_MAX.
{
  eq("the cap is 120", TOWN_IDEA_MAX, 120);
  eq("a plain idea passes", cleanTownIdea("A harbor town for night owls"), "A harbor town for night owls");
  eq("it trims", cleanTownIdea("  Barstow, but with rain  "), "Barstow, but with rain");
  eq("it folds runs of whitespace", cleanTownIdea("a  town\tof\nbakers"), "a town of bakers");
  eq("empty cleans to null", cleanTownIdea(""), null);
  eq("blanks clean to null", cleanTownIdea("   "), null);
  eq("missing cleans to null", cleanTownIdea(undefined), null);
  eq("a non string cleans to null", cleanTownIdea(7), null);
  const long = cleanTownIdea("x".repeat(200));
  eq("a long idea is capped at the max", long.length, TOWN_IDEA_MAX);
  eq("an idea at the cap stands whole", cleanTownIdea("y".repeat(120)).length, 120);
}

// ---- One stake per email: the write plan. No row yet is
// an insert; a standing row is an update, and a blank
// repeat never erases the standing idea.
{
  const fresh = planStakeWrite(null, "A town for lighthouse keepers");
  eq("no row yet inserts", fresh.action, "insert");
  eq("the insert carries the idea", fresh.townIdea, "A town for lighthouse keepers");
  eq("an insert with no idea carries null", planStakeWrite(null, null).townIdea, null);
  eq("an insert with no row at all still inserts", planStakeWrite(undefined, null).action, "insert");

  const standing = { email: "mayor@example.com", town_idea: "A town for lighthouse keepers" };
  const rewritten = planStakeWrite(standing, "A town for bakers");
  eq("a standing row updates", rewritten.action, "update");
  eq("the update carries the new idea", rewritten.townIdea, "A town for bakers");
  const blankRepeat = planStakeWrite(standing, null);
  eq("a blank repeat still updates", blankRepeat.action, "update");
  eq("a blank repeat keeps the standing idea", blankRepeat.townIdea, "A town for lighthouse keepers");
  eq(
    "an update on a row with no idea takes the new one",
    planStakeWrite({ email: "a@b.co", town_idea: null }, "A town for bakers").townIdea,
    "A town for bakers"
  );
  eq(
    "an update with nothing anywhere stays null",
    planStakeWrite({ email: "a@b.co", town_idea: null }, null).townIdea,
    null
  );
}

// ---- The throttle: 20 writes per connection per rolling
// hour, silent when there is no connection to count.
{
  eq("the limit is 20", FOUNDING_IP_LIMIT, 20);
  eq("under the limit allows", foundingIpCapDecision({ ipCount: 19 }).allow, true);
  eq("at the limit refuses", foundingIpCapDecision({ ipCount: 20 }).allow, false);
  eq("the refusal names the ip cap", foundingIpCapDecision({ ipCount: 20 }).reason, "ip-cap");
  eq("past the limit refuses", foundingIpCapDecision({ ipCount: 57 }).allow, false);
  eq("no count stays silent and allows", foundingIpCapDecision({ ipCount: null }).allow, true);
  eq("no count gives no reason", foundingIpCapDecision({ ipCount: null }).reason, null);
  eq("a missing count stays silent", foundingIpCapDecision({}).allow, true);
  eq("a custom limit is honored", foundingIpCapDecision({ ipCount: 3, limit: 3 }).allow, false);
}

// ---- The public count: a number and nothing else, never
// negative, never fractional, never junk.
{
  eq("a count passes through", foundingCountShape(7).count, 7);
  eq("zero stands", foundingCountShape(0).count, 0);
  eq("a negative reads zero", foundingCountShape(-4).count, 0);
  eq("a fraction floors", foundingCountShape(3.9).count, 3);
  eq("a numeric string reads", foundingCountShape("12").count, 12);
  eq("junk reads zero", foundingCountShape("many").count, 0);
  eq("missing reads zero", foundingCountShape(undefined).count, 0);
  eq("the shape carries the count alone", Object.keys(foundingCountShape(5)).join(","), "count");
}

console.log(`test-founding: ${checks} checks passed`);
