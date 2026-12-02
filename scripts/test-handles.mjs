// Unit checks for the handle (lib/handles.js) and for the
// funnel flip's claim defaults and settling-in gates
// (lib/settle.js, on the village's shared cleaning functions).
//
// Run with: node scripts/test-handles.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

import { cleanMessage, cleanLinks, BASIC_LINK_LIMIT, MAX_LINKS, SIGN_PAINTER_COPY } from "../lib/village.js";
import { ownerGateCheck } from "../lib/guestbook.js";
import {
  HANDLE_MIN,
  HANDLE_MAX,
  HANDLE_LEVEL_PRICE,
  normalizeHandleInput,
  handleFormatIssue,
  nameSpellings,
  isReservedHandle,
  handleIssue,
  handleEligibleForClaim,
  handleEligibleForClaims,
  resolveHandleDecision,
  handleTakenCheck,
  handleChangePlan,
} from "../lib/handles.js";
import {
  claimLevel,
  emptySettleFields,
  cleanPuppetPatch,
  validateSettlePatch,
  settleUpdatesForRow,
  BIO_MAX,
  cleanBio,
} from "../lib/settle.js";
import { PLOT_BY_ID, zoneById } from "../lib/village.js";

// lib/plotResident.js imports its neighbors the Next way,
// without extensions, so it loads through the test loader.
const { plotShareMetadata } = await import("../lib/plotResident.js");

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
function includes(name, text, part) {
  check(`${name} (missing ${JSON.stringify(part)})`, String(text || "").includes(part));
}

// ---- Format: small letters, numbers, hyphens, 3 to 20, and a
// letter or number at both ends.
{
  eq("the shortest handle is 3", HANDLE_MIN, 3);
  eq("the longest handle is 20", HANDLE_MAX, 20);
  eq("a plain name is fine", handleFormatIssue("myles"), null);
  eq("numbers ride along", handleFormatIssue("sam-42"), null);
  eq("two letters is too short", handleFormatIssue("ab"), "too-short");
  eq("twenty one letters is too long", handleFormatIssue("a".repeat(21)), "too-long");
  eq("twenty letters is fine", handleFormatIssue("a".repeat(20)), null);
  eq("spaces are bad chars", handleFormatIssue("my les"), "bad-chars");
  eq("capitals are bad chars before normalising", handleFormatIssue("Myles"), "bad-chars");
  eq("an underscore is a bad char", handleFormatIssue("my_les"), "bad-chars");
  eq("a leading hyphen is refused", handleFormatIssue("-myles"), "edge-hyphen");
  eq("a trailing hyphen is refused", handleFormatIssue("myles-"), "edge-hyphen");

  eq("typing is normalised to lowercase", normalizeHandleInput("  MyLes "), "myles");
  const typed = handleIssue("  MyLes ");
  check("a typed name with capitals passes once normalised", typed.ok);
  eq("and lands as the lowercase name", typed.handle, "myles");
}

// ---- Reserved: site words, route names, the Prestige names and
// the street names, in both spellings a handle could take.
{
  for (const word of ["admin", "support", "feltville", "official"]) {
    check(`${word} is reserved`, isReservedHandle(word));
    eq(`claiming ${word} is refused as reserved`, handleIssue(word).reason, "reserved");
  }
  for (const route of ["p", "gift", "api", "privacy", "terms", "build", "map", "census", "directory"]) {
    check(`the route name ${route} is reserved`, isReservedHandle(route));
  }
  eq("claiming a route name is refused as reserved", handleIssue("api").reason, "reserved");

  // Prestige names: The Windmill and Lighthouse Point are short
  // enough to be claimable shapes, so both spellings must be held.
  check("the windmill, hyphenated, is reserved", isReservedHandle("the-windmill"));
  check("the windmill, squashed, is reserved", isReservedHandle("thewindmill"));
  check("lighthouse point, hyphenated, is reserved", isReservedHandle("lighthouse-point"));
  check("lighthouse point, squashed, is reserved", isReservedHandle("lighthousepoint"));
  eq("claiming a Prestige name is refused", handleIssue("the-windmill").reason, "reserved");

  // Street names, both spellings.
  check("park avenue, hyphenated, is reserved", isReservedHandle("park-avenue"));
  check("park avenue, squashed, is reserved", isReservedHandle("parkavenue"));
  check("maple loop is reserved", isReservedHandle("maple-loop"));
  check("clover court is reserved", isReservedHandle("clover-court"));
  eq("claiming a street is refused", handleIssue("park-avenue").reason, "reserved");

  // The spellings helper itself, apostrophes and all.
  const mayors = nameSpellings("The Mayor's House");
  check("the mayor's house hyphenates cleanly", mayors.includes("the-mayors-house"));
  check("the mayor's house squashes cleanly", mayors.includes("themayorshouse"));

  check("an ordinary name is not reserved", !isReservedHandle("myles"));
  check("a near miss is not reserved", !isReservedHandle("park-avenue-2"));
}

// ---- Civility: the sign filter is the gate, and names get no
// starring, so even a mild word refuses a handle.
{
  eq("a hard word is refused as civility", handleIssue("fuck").reason, "civility");
  eq("a hard word behind a hyphen is refused", handleIssue("shit-house").reason, "civility");
  eq("a lone mild word is refused too", handleIssue("damn").reason, "civility");
  check("a kind name passes every gate", handleIssue("kind-neighbour").ok);
}

// ---- The level gate: the $5 line, read off stored tier prices.
{
  eq("the level line is $5", HANDLE_LEVEL_PRICE, 5);
  check("a $1 claim is under the level", !handleEligibleForClaim({ tier_price: 1 }));
  check("a $3 claim is under the level", !handleEligibleForClaim({ tier_price: 3 }));
  check("a $5 claim is at the level", handleEligibleForClaim({ tier_price: 5 }));
  check("an upgraded claim stores $5 and is at the level", handleEligibleForClaim({ tier_price: 1 + 4 }));
  check("a Prestige claim is at the level", handleEligibleForClaim({ tier_price: 1000 }));
  check("a giveaway claim on a $5 home stores $5 and is at the level", handleEligibleForClaim({ tier_price: 5, giveaway: true }));
  check("a giveaway claim on a $1 home stores $1 and is not", !handleEligibleForClaim({ tier_price: 1, giveaway: true }));
  check("no claim is not at the level", !handleEligibleForClaim(null));
  check("a missing price is under the level", !handleEligibleForClaim({}));

  check("no claims, no handle", !handleEligibleForClaims([]));
  check("one cheap claim is not enough", !handleEligibleForClaims([{ tier_price: 1 }, { tier_price: 3 }]));
  check("a second home at the level carries the person", handleEligibleForClaims([{ tier_price: 1 }, { tier_price: 5 }]));
  check("a non array is no claims", !handleEligibleForClaims(null));
}

// ---- Uniqueness decisions: a name is taken by another resident's
// current handle or alias, and only by another resident.
{
  const me = "me@example.com";
  const other = "them@example.com";
  eq("a free name is free", handleTakenCheck({ email: me }).taken, false);
  eq("another's current handle is taken", handleTakenCheck({ current: { email: other, handle: "sam" }, email: me }).taken, true);
  eq("taken by a current handle says so", handleTakenCheck({ current: { email: other, handle: "sam" }, email: me }).by, "current");
  eq("another's alias is taken", handleTakenCheck({ alias: { alias: "sam", email: other }, email: me }).taken, true);
  eq("taken by an alias says so", handleTakenCheck({ alias: { alias: "sam", email: other }, email: me }).by, "alias");
  eq("my own current handle is mine", handleTakenCheck({ current: { email: me, handle: "sam" }, email: me }).taken, false);
  eq("my own old alias is mine to take back", handleTakenCheck({ alias: { alias: "sam", email: me }, email: me }).taken, false);
  eq("email case never matters", handleTakenCheck({ current: { email: "ME@example.com", handle: "sam" }, email: me }).taken, false);
}

// ---- Resolution and the alias redirect: current beats alias,
// an alias names its resident for the redirect, and a change
// writes the old name down as an alias.
{
  const me = "me@example.com";
  const currentOnly = resolveHandleDecision({ current: { email: me, handle: "myles" } });
  eq("a current handle resolves as current", currentOnly.type, "current");
  eq("and names its resident", currentOnly.email, me);
  eq("and carries the handle", currentOnly.handle, "myles");

  const aliasOnly = resolveHandleDecision({ alias: { alias: "miles", email: me } });
  eq("an old spelling resolves as alias", aliasOnly.type, "alias");
  eq("and still names its resident, for the redirect", aliasOnly.email, me);

  const both = resolveHandleDecision({
    current: { email: "them@example.com", handle: "myles" },
    alias: { alias: "myles", email: me },
  });
  eq("a current handle beats an alias of the same spelling", both.type, "current");
  eq("and the current owner wins", both.email, "them@example.com");

  eq("neither is no handle", resolveHandleDecision({}).type, "none");
  eq("nulls are no handle", resolveHandleDecision({ current: null, alias: null }).type, "none");

  const first = handleChangePlan({ existing: null, next: "myles" });
  eq("a first handle is set", first.set, "myles");
  eq("a first handle writes no alias", first.alias, null);

  const change = handleChangePlan({ existing: { email: me, handle: "miles" }, next: "myles" });
  eq("a change sets the new name", change.set, "myles");
  eq("a change keeps the old name as an alias", change.alias, "miles");

  const same = handleChangePlan({ existing: { email: me, handle: "myles" }, next: "myles" });
  eq("keeping your name writes nothing", same.set, null);
  eq("and no alias either", same.alias, null);
}

// ---- The flip's claim defaults: a claim with no sign and no
// links is a whole claim. The empty shapes the builder now sends
// clean to exactly nothing, and a settle patch that touches
// nothing changes nothing.
{
  const empty = emptySettleFields();
  eq("a fresh claim has no sign", empty.message, null);
  eq("a fresh claim has no links", empty.links.length, 0);
  eq("a fresh claim has no song or video card", empty.embedUrl, null);
  eq("a fresh claim has no bio", empty.bio, null);

  eq("an empty message cleans to empty", cleanMessage(""), "");
  eq("no links clean to no links at the basic limit", cleanLinks([], BASIC_LINK_LIMIT, false).length, 0);
  eq("no links clean to no links at the full limit", cleanLinks([], MAX_LINKS, true).length, 0);
  eq("a missing links field cleans to no links", cleanLinks(undefined, BASIC_LINK_LIMIT, false).length, 0);

  const claim = { tier_price: 1, giveaway: false, message: null, links: [], embed_url: null, puppet: null };
  const noop = validateSettlePatch({ claim, patch: {} });
  check("an empty settle patch is fine", noop.ok);
  eq("and touches nothing", Object.keys(noop.updates).length, 0);
  const row = settleUpdatesForRow(claim, noop.updates);
  eq("the row keeps its empty sign", row.message, null);
  eq("the row keeps its empty links", row.links.length, 0);
  eq("the row keeps its empty card", row.embed_url, null);
}

// ---- Settling in respects the level gates, claim by claim.
const link = (label, extra = {}) => ({ label, url: `https://${label.toLowerCase().replace(/\s+/g, "")}.example.com`, ...extra });
{
  // A basic home: $1, no giveaway. Basic links, no sign, no
  // featured, no card. Dress up is free to all.
  const basic = { tier_price: 1, giveaway: false, message: null, links: [], embed_url: null, puppet: { outfit: "farm overalls" } };
  const lvl = claimLevel(basic);
  check("a $1 claim is not full tier", !lvl.fullTier);
  check("a $1 claim carries no sign", !lvl.signIncluded);
  eq("a $1 claim's link limit is the basic set", lvl.linkLimit, BASIC_LINK_LIMIT);

  eq("a sign on a basic home is refused", validateSettlePatch({ claim: basic, patch: { message: "Hello village" } }).ok, false);
  check("clearing a sign on a basic home is fine", validateSettlePatch({ claim: basic, patch: { message: "" } }).ok);
  check("three plain links fit a basic home", validateSettlePatch({ claim: basic, patch: { links: [link("One"), link("Two"), link("Three")] } }).ok);
  eq("a fourth link is refused", validateSettlePatch({ claim: basic, patch: { links: [link("One"), link("Two"), link("Three"), link("Four")] } }).ok, false);
  eq("a big button link is refused", validateSettlePatch({ claim: basic, patch: { links: [link("One", { featured: true })] } }).ok, false);
  eq("a song card is refused", validateSettlePatch({ claim: basic, patch: { embedUrl: "https://www.youtube.com/watch?v=abc" } }).ok, false);

  const dressed = validateSettlePatch({ claim: basic, patch: { puppet: { outfit: "plaza blazer", prop: "trumpet" } } });
  check("dress up is open at the basic level", dressed.ok);
  eq("a known outfit is kept", dressed.updates.puppet.outfit, "plaza blazer");
  eq("a known prop is kept", dressed.updates.puppet.prop, "trumpet");
  const clamped = cleanPuppetPatch({ outfit: "a cape of stars", felt: "#d9a441" }, basic.puppet);
  eq("an outfit that does not exist falls back to the one worn", clamped.outfit, "farm overalls");
  eq("a known felt is taken", clamped.felt, "#d9a441");

  // A pre-flip basic claim that already carries a sign keeps it:
  // re-saving the same words is not a new sign.
  const legacy = { ...basic, message: "Be kind, it travels." };
  check("keeping an existing sign word for word is fine", validateSettlePatch({ claim: legacy, patch: { message: "Be kind, it travels." } }).ok);
  eq("changing it is a new sign and refused", validateSettlePatch({ claim: legacy, patch: { message: "A new line" } }).ok, false);

  // The full level: $5 and up, Prestige included.
  for (const price of [5, 25, 1000]) {
    const full = { tier_price: price, giveaway: false, message: null, links: [], embed_url: null, puppet: null };
    const fl = claimLevel(full);
    check(`a $${price} claim is full tier`, fl.fullTier);
    check(`a $${price} claim carries its sign`, fl.signIncluded);
    check(`a $${price} claim can write its sign`, validateSettlePatch({ claim: full, patch: { message: "Hello village" } }).ok);
    check(
      `a $${price} claim can carry six links`,
      validateSettlePatch({ claim: full, patch: { links: [link("A"), link("B"), link("C"), link("D"), link("E"), link("F")] } }).ok
    );
    eq(
      `a $${price} claim is refused a seventh link`,
      validateSettlePatch({ claim: full, patch: { links: [link("A"), link("B"), link("C"), link("D"), link("E"), link("F"), link("G")] } }).ok,
      false
    );
    check(`a $${price} claim can star a big button`, validateSettlePatch({ claim: full, patch: { links: [link("A", { featured: true })] } }).ok);
    check(`a $${price} claim can carry a song card`, validateSettlePatch({ claim: full, patch: { embedUrl: "https://www.youtube.com/watch?v=abc" } }).ok);
  }

  // The giveaway exception: the sign rides at any price, the
  // rest still follows the home.
  const gift1 = { tier_price: 1, giveaway: true, message: null, links: [], embed_url: null, puppet: null };
  const gl = claimLevel(gift1);
  check("a giveaway $1 home is not full tier", !gl.fullTier);
  check("a giveaway $1 home carries its sign anyway", gl.signIncluded);
  check("and can write it", validateSettlePatch({ claim: gift1, patch: { message: "Free and glad" } }).ok);
  eq("but its links stay basic", validateSettlePatch({ claim: gift1, patch: { links: [link("A"), link("B"), link("C"), link("D")] } }).ok, false);
  eq("and no big button", validateSettlePatch({ claim: gift1, patch: { links: [link("A", { featured: true })] } }).ok, false);
  const gift5 = { tier_price: 5, giveaway: true, message: null, links: [], embed_url: null, puppet: null };
  check("a giveaway $5 home is full tier like any $5 home", claimLevel(gift5).fullTier);

  // The filter still rules the room, at every level.
  const full = { tier_price: 5, giveaway: false, message: null, links: [], embed_url: null, puppet: null };
  eq("a hard word on a sign is refused at the full level too", validateSettlePatch({ claim: full, patch: { message: "shit happens" } }).ok, false);
  const mild = validateSettlePatch({ claim: full, patch: { message: "Damn, that is a view" } });
  check("one mild word is starred and let through", mild.ok);
  eq("and the stored sign carries the stars", mild.updates.message, "***, that is a view");
  eq("a bad link label is refused", validateSettlePatch({ claim: full, patch: { links: [link("shit shop")] } }).ok, false);
  const offList = validateSettlePatch({ claim: full, patch: { embedUrl: "https://vimeo.com/123" } });
  check("an off list card link is no error, it just does not land", offList.ok);
  eq("and stores no card", offList.updates.embed_url, null);
}

// ---- The bio: the resident in their own words, under their
// name on the home page. Free at every level, because it is
// identity, not a paid extra. It answers to the same published
// text filter as the sign, and to its own length cap.
{
  const basic = { tier_price: 1, giveaway: false, message: null, links: [], embed_url: null, puppet: null, bio: null };
  const full = { tier_price: 5, giveaway: false, message: null, links: [], embed_url: null, puppet: null, bio: null };

  eq("a bio is at most 240 characters", BIO_MAX, 240);

  const written = validateSettlePatch({ claim: basic, patch: { bio: "I mend fences and grow tomatoes." } });
  check("a $1 home can carry a bio", written.ok);
  eq("and the bio lands word for word", written.updates.bio, "I mend fences and grow tomatoes.");
  check("a $5 home can carry one too", validateSettlePatch({ claim: full, patch: { bio: "Hello, I just moved in." } }).ok);
  check("and a giveaway home", validateSettlePatch({ claim: { ...basic, giveaway: true }, patch: { bio: "Free and glad." } }).ok);

  const rowed = settleUpdatesForRow(basic, written.updates);
  eq("the row takes the new bio", rowed.bio, "I mend fences and grow tomatoes.");
  const untouched = settleUpdatesForRow({ ...basic, bio: "Old words." }, {});
  eq("a patch that skips the bio keeps the stored one", untouched.bio, "Old words.");

  check("240 characters fit", validateSettlePatch({ claim: basic, patch: { bio: "a".repeat(240) } }).ok);
  const overCap = validateSettlePatch({ claim: basic, patch: { bio: "a".repeat(241) } });
  eq("241 characters are refused", overCap.ok, false);
  eq("and the refusal names the bio", overCap.field, "bio");

  const hard = validateSettlePatch({ claim: basic, patch: { bio: "shit happens, I garden" } });
  eq("a hard word in a bio is refused", hard.ok, false);
  eq("with the sign painter copy", hard.error, SIGN_PAINTER_COPY);
  eq("and the refusal names the bio", hard.field, "bio");

  const mild = validateSettlePatch({ claim: basic, patch: { bio: "Damn good tomatoes" } });
  check("one mild word in a bio is starred and let through", mild.ok);
  eq("and the stored bio carries the stars", mild.updates.bio, "*** good tomatoes");

  const cleared = validateSettlePatch({ claim: { ...basic, bio: "Old words." }, patch: { bio: "" } });
  check("clearing a bio is fine", cleared.ok);
  eq("and stores no bio", cleared.updates.bio, null);
  eq("spaces alone clear it too", validateSettlePatch({ claim: basic, patch: { bio: "   " } }).updates.bio, null);
  eq("padding is trimmed", cleanBio("  Around the edges.  "), "Around the edges.");
  eq("an empty bio cleans to no bio", cleanBio(""), null);

  // The settle route writes only behind the owner gate, the
  // same email match the Stitches door runs: a stranger's
  // email is stopped at the gate, so their bio never reaches
  // the patch rules at all.
  const claimRow = { email: "owner@example.com" };
  check("the owner passes the gate a bio rides through", ownerGateCheck({ claim: claimRow, email: "owner@example.com" }).ok);
  check("a non-owner is stopped at that gate", !ownerGateCheck({ claim: claimRow, email: "someoneelse@example.com" }).ok);
}

// ---- The share card a handle carries: the handle page's
// generateMetadata serves the plot's own metadata (the
// shared builder in lib/plotResident.js), so a link pasted
// as feltville.com/<handle> previews with the same card as
// /p/<plotId>: the resident's title and words, and the
// plot's own OG image route as the picture.
{
  const plot = Object.values(PLOT_BY_ID).find((p) => !p.prestige);
  const share = {
    plot,
    zone: zoneById(plot.zoneId),
    address: `${plot.number} ${plot.street}`,
    resident: {
      name: "Maya Chen",
      hometown: "Fresno",
      country: "",
      message: "I count stars, not worries.",
      bio: null,
      puppetImageUrl: null,
      felt: "#b4552d",
      tierPrice: plot.price,
      seed: false,
      founderOf: null,
    },
  };
  const meta = plotShareMetadata(plot.id, share);
  eq("the card title is the resident at their address", meta.title, `Maya at ${share.address}, Feltville`);
  includes("the card words carry the resident's sign", meta.description, "I count stars, not worries.");
  eq("the og image is the plot's own image route", meta.openGraph.images[0].url, `/p/${plot.id}/opengraph-image`);
  eq("the og image is card sized, wide", meta.openGraph.images[0].width, 1200);
  eq("the og image is card sized, tall", meta.openGraph.images[0].height, 630);
  eq("the og alt is the title", meta.openGraph.images[0].alt, meta.title);
  eq("the twitter card is the large image kind", meta.twitter.card, "summary_large_image");
  eq("the twitter image is the same plot route", meta.twitter.images[0], `/p/${plot.id}/opengraph-image`);
  eq("the og title matches the page title", meta.openGraph.title, meta.title);
  eq("the og description matches the page description", meta.openGraph.description, meta.description);

  const openMeta = plotShareMetadata(plot.id, { ...share, resident: null });
  eq("an open home's card names the open home", openMeta.title, `An open home at ${share.address}, Feltville`);
  eq("an open home still points at the plot's image", openMeta.openGraph.images[0].url, `/p/${plot.id}/opengraph-image`);
}

console.log(`test-handles: all ${checks} checks passed`);
