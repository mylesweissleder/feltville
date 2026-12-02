// Unit checks for the houses ladder (ruled 2026-12-02): a home's
// look comes from its zone, and a home grows from the felt tent
// to a felt house when its resident settles in, where settled in
// means the claim carries any settling in content: a sign
// message, at least one link, or a bio. One pure helper
// (lib/dwelling.js) decides it for the resident card scene and
// the OG share image alike.
//
// Run with: node scripts/test-dwelling.mjs
// No test runner in this repo; this script is the runner. It exits
// non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { ZONES, RESIDENTS } = await import("../lib/village.js");
const { HOUSE_TREATMENTS, houseForZone, residentSettledIn, dwellingKind } = await import(
  "../lib/dwelling.js"
);
const { HOUSE_SVGS, TENT_SVG } = await import("../lib/backdropData.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

// --- The settled in rule -------------------------------------------

check("no resident is not settled", residentSettledIn(null) === false);
check("an empty resident is not settled", residentSettledIn({}) === false);
check("a sign message settles (share shape)", residentSettledIn({ message: "Be kind" }) === true);
check("a sign message settles (client shape)", residentSettledIn({ globalMessage: "Be kind" }) === true);
check("a blank sign does not settle", residentSettledIn({ message: "   " }) === false);
check("a null sign does not settle", residentSettledIn({ globalMessage: null }) === false);
check("one link settles", residentSettledIn({ links: [{ label: "Blog", url: "https://example.com" }] }) === true);
check("no links do not settle", residentSettledIn({ links: [] }) === false);
check("a link with no address does not settle", residentSettledIn({ links: [{ label: "Blog", url: " " }] }) === false);
check("a missing links field does not settle", residentSettledIn({ message: null, bio: null }) === false);
check("a bio settles", residentSettledIn({ bio: "I mend fences." }) === true);
check("a blank bio does not settle", residentSettledIn({ bio: "  " }) === false);

// --- The dwelling a surface draws ----------------------------------

check("an open home is bare", dwellingKind({ resident: null }) === "bare");
check("an open Prestige home is bare, not a vignette", dwellingKind({ prestige: true, resident: null }) === "bare");
check(
  "a claim with no content wears the tent",
  dwellingKind({ resident: { message: null, bio: null, links: [] } }) === "tent"
);
check(
  "a sign alone grows the house",
  dwellingKind({ resident: { message: "Plant something and stay." } }) === "house"
);
check(
  "a link alone grows the house",
  dwellingKind({ resident: { links: [{ label: "Shop", url: "https://example.com" }] } }) === "house"
);
check("a bio alone grows the house", dwellingKind({ resident: { bio: "From Omaha." } }) === "house");
check(
  "a Prestige home keeps its vignette when settled",
  dwellingKind({ prestige: true, resident: { message: "Mine." } }) === "prestige"
);
check(
  "a Prestige home keeps its vignette when not settled",
  dwellingKind({ prestige: true, resident: {} }) === "prestige"
);

// The founding cast: a cast resident with a sign message wears a
// house; the rule is about content, not about who the resident
// is, so a cast resident with no sign keeps the tent.
const cast = RESIDENTS.filter((r) => r.seed);
const castWithSign = cast.find((r) => r.globalMessage);
const castNoSign = cast.find((r) => !r.globalMessage);
check("the cast has residents with signs", Boolean(castWithSign));
check("the cast has residents without signs", Boolean(castNoSign));
check(
  "a cast resident with a message wears a house",
  dwellingKind({ resident: castWithSign }) === "house"
);
check(
  "a cast resident with no content wears the tent",
  dwellingKind({ resident: castNoSign }) === "tent"
);
check(
  "every cast dwelling follows its own content",
  cast.every(
    (r) => dwellingKind({ resident: r }) === (r.globalMessage ? "house" : "tent")
  )
);

// --- The eight zone houses ------------------------------------------

const LADDER = {
  suburbs: "Cottage with a porch",
  downtown: "Brick home over a shop",
  lantern: "Townhouse",
  harbour: "Shingled cottage",
  farms: "Farmhouse",
  barstow: "Adobe",
  overlook: "Stone cottage",
  forest: "Log cabin",
};

check("the ladder names eight houses", Object.keys(LADDER).length === 8);
check("the village has eight zones", ZONES.length === 8);
for (const z of ZONES) {
  check(`zone ${z.id} resolves to a house`, houseForZone(z.id) !== null);
  check(
    `zone ${z.id} wears its named house (${LADDER[z.id]})`,
    houseForZone(z.id) && houseForZone(z.id).name === LADDER[z.id]
  );
}
check(
  "no two zones share a house name",
  new Set(Object.values(HOUSE_TREATMENTS).map((t) => t.name)).size === ZONES.length
);
check(
  "the treatment table covers exactly the zones",
  ZONES.every((z) => z.id in HOUSE_TREATMENTS) &&
    Object.keys(HOUSE_TREATMENTS).length === ZONES.length
);
check("an unknown zone resolves to no house", houseForZone("nowhere") === null);

// The flattened art the OG image lays down: one distinct house
// drawing per zone, and the tent beside them.
for (const z of ZONES) {
  check(`flattened house art exists for ${z.id}`, typeof HOUSE_SVGS[z.id] === "string");
  check(
    `flattened house art for ${z.id} is a standalone svg`,
    HOUSE_SVGS[z.id].startsWith("<svg") && HOUSE_SVGS[z.id].includes('viewBox="0 0 160 120"')
  );
}
check(
  "no zone's flattened house is another zone's",
  new Set(Object.values(HOUSE_SVGS)).size === ZONES.length
);
check(
  "the flattened tent is the tent (its silhouette rides along)",
  TENT_SVG.startsWith("<svg") && TENT_SVG.includes("M16 78 L60 16 L104 78")
);
check(
  "the flattened tent is not a house",
  !Object.values(HOUSE_SVGS).includes(TENT_SVG)
);

console.log(`test-dwelling: ${checks} checks passed`);
