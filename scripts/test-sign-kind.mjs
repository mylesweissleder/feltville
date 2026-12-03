// Unit checks for asks and gives (lib/signKind.js): the wall
// of picks, the kind cleaning, the words each surface shows,
// the board's assembly, the cast deal, and the settle rules
// the kind rides (lib/settle.js).
//
// Run with: node scripts/test-sign-kind.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed.

import {
  SIGN_KINDS,
  SIGN_WALL,
  SIGN_WALL_PICKS,
  cleanSignKind,
  signKindTag,
  signKindLine,
  signKindShort,
  boardFromResidents,
  castKindDeal,
} from "../lib/signKind.js";
import { RESIDENTS, publishedTextIssue } from "../lib/village.js";
import { validateSettlePatch, settleUpdatesForRow } from "../lib/settle.js";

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

// ---- The wall: three groups, twelve picks, the exact picks,
// each one clean under the sign painter and short enough for
// a sign.
{
  eq("there are two kinds", SIGN_KINDS.join(","), "ask,give");
  eq("the wall has three groups", SIGN_WALL.length, 3);
  eq(
    "the groups are People, A hand, Good things",
    SIGN_WALL.map((g) => g.group).join(" | "),
    "People | A hand | Good things"
  );
  eq("the wall holds twelve picks", SIGN_WALL_PICKS.length, 12);
  eq(
    "the picks are the ruled twelve",
    SIGN_WALL_PICKS.join(" | "),
    [
      "a book club",
      "a band to jam with",
      "a chess partner",
      "a walking buddy",
      "a dog sitter",
      "a ride to the airport",
      "a ladder to borrow",
      "help moving a couch",
      "guitar lessons",
      "sourdough starter",
      "garden tomatoes",
      "a couch to crash on",
    ].join(" | ")
  );
  eq("no pick repeats", new Set(SIGN_WALL_PICKS).size, 12);
  for (const pick of SIGN_WALL_PICKS) {
    eq(`pick passes the sign painter: ${pick}`, publishedTextIssue(pick), null);
    check(`pick fits a sign: ${pick}`, pick.length <= 90);
  }
}

// ---- Kind cleaning: only the two kinds survive.
{
  eq("ask stays ask", cleanSignKind("ask"), "ask");
  eq("give stays give", cleanSignKind("give"), "give");
  eq("case folds", cleanSignKind("ASK"), "ask");
  eq("padding trims", cleanSignKind("  give  "), "give");
  eq("the word message is no kind", cleanSignKind("message"), null);
  eq("an empty value is no kind", cleanSignKind(""), null);
  eq("a missing value is no kind", cleanSignKind(undefined), null);
  eq("a null value is no kind", cleanSignKind(null), null);
  eq("junk is no kind", cleanSignKind("shout"), null);
  eq("a number is no kind", cleanSignKind(3), null);
}

// ---- The words: the tag, the card line, the short form.
{
  eq("an ask tags ASK", signKindTag("ask"), "ASK");
  eq("a give tags GIVE", signKindTag("give"), "GIVE");
  eq("a plain sign wears no tag", signKindTag(null), "");
  eq("junk wears no tag", signKindTag("shout"), "");

  eq("the card line for an ask", signKindLine("ask", "a book club"), "Asking for: a book club");
  eq("the card line for a give", signKindLine("give", "guitar lessons"), "Giving: guitar lessons");
  eq("a plain sign wears no line", signKindLine(null, "Be kind, it travels."), "");
  eq("a kind with no words wears no line", signKindLine("ask", ""), "");
  eq("a kind with blank words wears no line", signKindLine("give", "   "), "");

  eq("the short form for an ask", signKindShort("ask", "a chess partner"), "Asks: a chess partner");
  eq("the short form for a give", signKindShort("give", "garden tomatoes"), "Gives: garden tomatoes");
  eq("a plain sign has no short form", signKindShort(null, "Be kind, it travels."), "");
  eq("a kind with no words has no short form", signKindShort("ask", null), "");
}

// ---- The board: kind and words both required, real claims
// first, the cast after, each in arrival order.
{
  const claim = (name, plotId, signKind, globalMessage) => ({
    name, plotId, signKind, globalMessage, seed: false, dbClaim: true,
  });
  const cast = (name, plotId, signKind, globalMessage) => ({
    name, plotId, signKind, globalMessage, seed: true,
  });
  const board = boardFromResidents([
    cast("Cast Asker", "suburbs-1", "ask", "a book club"),
    claim("Real Giver", "harbour-2", "give", "guitar lessons"),
    claim("Real Asker", "harbour-3", "ask", "a chess partner"),
    claim("Plain Real", "harbour-4", null, "Be kind, it travels."),
    claim("Wordless Kind", "harbour-5", "ask", ""),
    cast("Cast Giver", "suburbs-2", "give", "sourdough starter"),
    cast("Kindless Cast", "suburbs-3", null, "Sunsets are better with company."),
    claim("Junk Kind", "harbour-6", "shout", "a kazoo orchestra"),
  ]);
  eq("the board holds two real asks and cast asks", board.asks.length, 2);
  eq("the board holds two gives", board.gives.length, 2);
  eq("a real ask stands before a cast ask", board.asks[0].name, "Real Asker");
  eq("the cast ask follows", board.asks[1].name, "Cast Asker");
  eq("a real give stands before a cast give", board.gives[0].name, "Real Giver");
  eq("the cast give follows", board.gives[1].name, "Cast Giver");
  eq("a row carries the plot to visit", board.asks[0].plotId, "harbour-3");
  eq("a row carries its words", board.gives[0].text, "guitar lessons");
  eq("a plain message never reaches the board", board.asks.some((r) => r.name === "Plain Real"), false);
  eq("a kind with no words never reaches the board", board.asks.some((r) => r.name === "Wordless Kind"), false);
  eq("a junk kind never reaches the board", board.asks.some((r) => r.name === "Junk Kind"), false);
  eq("an empty village has an empty board", boardFromResidents([]).asks.length + boardFromResidents([]).gives.length, 0);
  eq("a missing list has an empty board", boardFromResidents(null).asks.length, 0);
  eq("junk rows are skipped", boardFromResidents([null, { signKind: "ask" }]).asks.length, 0);
}

// ---- The cast deal: twelve dealt, six and six, one pick per
// resident, and the living cast to prove it.
{
  const deal = castKindDeal();
  eq("the deal deals the whole wall", deal.length, 12);
  eq("the deal is six asks", deal.filter((d) => d.kind === "ask").length, 6);
  eq("the deal is six gives", deal.filter((d) => d.kind === "give").length, 6);
  eq("the deal speaks for every pick once", new Set(deal.map((d) => d.pick)).size, 12);

  const kinded = RESIDENTS.filter((r) => r.signKind);
  eq("twelve cast residents carry a kind", kinded.length, 12);
  eq("six cast ask", kinded.filter((r) => r.signKind === "ask").length, 6);
  eq("six cast give", kinded.filter((r) => r.signKind === "give").length, 6);
  for (const r of kinded) {
    check(`a kinded cast sign is a wall pick: ${r.name}`, SIGN_WALL_PICKS.includes(r.globalMessage));
    check(`a kinded cast resident holds a sign: ${r.name}`, r.hasSign);
  }
  const plainHolders = RESIDENTS.filter((r) => r.hasSign && !r.signKind);
  check("some cast signs stay plain", plainHolders.length >= 5);
  for (const r of plainHolders) {
    check(`a plain cast sign is no wall pick: ${r.name}`, !SIGN_WALL_PICKS.includes(r.globalMessage));
  }
  // The board the Village page opens with: alive on both sides.
  const opening = boardFromResidents(RESIDENTS);
  eq("the opening board holds six asks", opening.asks.length, 6);
  eq("the opening board holds six gives", opening.gives.length, 6);
}

// ---- The settle rules the kind rides: set with the sign,
// gated with the sign, cleared with the sign.
{
  const full = { tier_price: 5, giveaway: false, message: null, sign_kind: null, links: [], embed_url: null, puppet: null };
  const set = validateSettlePatch({ claim: full, patch: { message: "a book club", signKind: "ask" } });
  check("a kind sets with its sign at the full level", set.ok);
  eq("the kind is stored", set.updates.sign_kind, "ask");
  eq("the sign is stored beside it", set.updates.message, "a book club");

  const kindOnly = validateSettlePatch({
    claim: { ...full, message: "a book club" },
    patch: { signKind: "give" },
  });
  check("a kind can change on a standing sign", kindOnly.ok);
  eq("the changed kind is stored", kindOnly.updates.sign_kind, "give");

  const junk = validateSettlePatch({ claim: full, patch: { message: "a book club", signKind: "shout" } });
  check("a junk kind does not refuse the sign", junk.ok);
  eq("a junk kind cleans to no kind", junk.updates.sign_kind, null);

  const cleared = validateSettlePatch({
    claim: { ...full, message: "a book club", sign_kind: "ask" },
    patch: { message: "" },
  });
  check("clearing a sign is fine", cleared.ok);
  eq("clearing the sign clears its kind", cleared.updates.sign_kind, null);

  const clearedTogether = validateSettlePatch({
    claim: { ...full, message: "a book club", sign_kind: "ask" },
    patch: { message: "", signKind: "ask" },
  });
  check("clearing a sign with a kind in hand is fine", clearedTogether.ok);
  eq("a kind on an empty sign is no kind", clearedTogether.updates.sign_kind, null);

  const basic = { tier_price: 3, giveaway: false, message: null, sign_kind: null, links: [], embed_url: null, puppet: null };
  const basicKind = validateSettlePatch({ claim: basic, patch: { message: "a book club", signKind: "ask" } });
  eq("a kind on a new sign below the level is refused with the sign", basicKind.ok, false);

  const legacy = { tier_price: 3, giveaway: false, message: "Be kind, it travels.", sign_kind: null, links: [], embed_url: null, puppet: null };
  const legacyKind = validateSettlePatch({ claim: legacy, patch: { signKind: "ask" } });
  eq("a kind alone below the level is refused", legacyKind.ok, false);
  eq("the refusal names the kind field", legacyKind.field, "signKind");
  const legacyPlain = validateSettlePatch({ claim: legacy, patch: { signKind: null } });
  check("no kind below the level is fine", legacyPlain.ok);
  eq("no kind stores as no kind", legacyPlain.updates.sign_kind, null);

  const gifted = { tier_price: 1, giveaway: true, message: null, sign_kind: null, links: [], embed_url: null, puppet: null };
  const giftKind = validateSettlePatch({ claim: gifted, patch: { message: "a chess partner", signKind: "ask" } });
  check("a giveaway home carries its kind at any price", giftKind.ok);
  eq("the giveaway kind is stored", giftKind.updates.sign_kind, "ask");

  // A patch that never mentions the kind leaves it standing:
  // the row builder keeps the stored kind through an unrelated
  // save, and through a reworded sign.
  const kindedClaim = { ...full, message: "a book club", sign_kind: "ask" };
  const reword = validateSettlePatch({ claim: kindedClaim, patch: { message: "a book club, Thursdays" } });
  check("rewording a sign is fine", reword.ok);
  eq("the row keeps the kind through a rewording", settleUpdatesForRow(kindedClaim, reword.updates).sign_kind, "ask");
  const unrelated = validateSettlePatch({ claim: kindedClaim, patch: { bio: "I wave at trains." } });
  check("an unrelated save is fine", unrelated.ok);
  eq("the row keeps the kind through an unrelated save", settleUpdatesForRow(kindedClaim, unrelated.updates).sign_kind, "ask");
  eq("the row keeps a kind the patch set", settleUpdatesForRow(kindedClaim, { sign_kind: "give" }).sign_kind, "give");
}

console.log(`test-sign-kind: all ${checks} checks passed`);
