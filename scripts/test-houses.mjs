// Unique houses: no tract housing (Myles, 2026-12-02).
//
// Every home used to wear its zone's one identical house. Now
// lib/houseVariant.js deals each plot a variant (roof, door,
// trim, chimney, lit windows, garden pair and style, one
// signature detail) from a stable per plot rank, and
// lib/houseMarkup.js draws it. This suite holds the bar the
// ruling set: inside each zone, no two plots share an identical
// variant signature, the drawn houses differ with it, the same
// plot resolves to the same house on every surface, and a
// resident's picks (roof, door, garden) override the deal axis
// by axis, cleaned against the zone's own tables, at no level
// gate. Run: node scripts/test-houses.mjs

import { PLOTS, ZONES, PLOT_BY_ID } from "../lib/village.js";
import {
  dealtHouseVariant,
  resolveHouseVariant,
  variantSignature,
  referenceVariant,
  cleanHousePicks,
  roofColorFor,
  HOUSE_OPTIONS,
} from "../lib/houseVariant.js";
import { houseBodyMarkup, houseSvgString } from "../lib/houseMarkup.js";
import { HOUSE_SVGS } from "../lib/backdropData.js";
import { validateSettlePatch } from "../lib/settle.js";

let passed = 0;
const failures = [];
function check(name, cond) {
  if (cond) passed += 1;
  else failures.push(name);
}

const plotsByZone = new Map();
for (const p of PLOTS) {
  if (!plotsByZone.has(p.zoneId)) plotsByZone.set(p.zoneId, []);
  plotsByZone.get(p.zoneId).push(p);
}

// ---- The deal covers the village --------------------------------

check("the village still holds 300 plots", PLOTS.length === 300);
for (const z of ZONES) {
  const plots = plotsByZone.get(z.id) || [];
  check(`${z.id} plots all deal a variant`, plots.every((p) => dealtHouseVariant(p.id)));
  check(
    `${z.id} variants carry every axis`,
    plots.every((p) => {
      const v = dealtHouseVariant(p.id);
      return (
        v.roof && v.door && v.trim && v.lit && v.gardenStyle && v.gardenA && v.gardenB && v.detail
      );
    })
  );
}

// ---- Uniqueness inside each zone, by construction and in fact ---

for (const z of ZONES) {
  const plots = plotsByZone.get(z.id) || [];
  const sigs = new Set(plots.map((p) => variantSignature(dealtHouseVariant(p.id))));
  check(`${z.id}: no two plots share a variant signature`, sigs.size === plots.length);
  const drawn = new Set(plots.map((p) => houseBodyMarkup(z.id, dealtHouseVariant(p.id), { grain: false })));
  check(`${z.id}: no two drawn houses are identical`, drawn.size === plots.length);
}

// Every axis actually varies inside a zone: a deal that only
// ever turned one knob would pass uniqueness and still read as
// tract housing at scene size.
for (const z of ZONES) {
  const plots = plotsByZone.get(z.id) || [];
  const vs = plots.map((p) => dealtHouseVariant(p.id));
  const distinct = (fn) => new Set(vs.map(fn)).size;
  check(
    `${z.id}: roofs, doors, trims, and details all vary`,
    distinct((v) => v.roof) >= 3 &&
      distinct((v) => v.door) >= 3 &&
      distinct((v) => v.trim) >= 3 &&
      distinct((v) => v.detail) >= 2
  );
  check(
    `${z.id}: gardens and lit windows vary`,
    distinct((v) => `${v.gardenA}/${v.gardenB}`) >= 5 &&
      distinct((v) => v.gardenStyle) >= 2 &&
      distinct((v) => v.lit) >= 3
  );
}

// The chimney axis exists only where the architecture has one:
// both states dealt there, no phantom axis elsewhere.
for (const z of ZONES) {
  const vs = (plotsByZone.get(z.id) || []).map((p) => dealtHouseVariant(p.id));
  if (["suburbs", "harbour", "farms", "overlook", "forest"].includes(z.id)) {
    check(
      `${z.id}: chimneys dealt both ways`,
      vs.some((v) => v.chimney === true) && vs.some((v) => v.chimney === false)
    );
  } else {
    check(`${z.id}: no chimney axis`, vs.every((v) => v.chimney === null));
  }
}

// The deal is stable: the same plot deals the same house twice.
check(
  "the deal is stable across calls",
  PLOTS.every(
    (p) => variantSignature(dealtHouseVariant(p.id)) === variantSignature(dealtHouseVariant(p.id))
  )
);

// ---- One house on every surface ---------------------------------

for (const z of ZONES) {
  const plot = (plotsByZone.get(z.id) || [])[0];
  const v = dealtHouseVariant(plot.id);
  const roof = roofColorFor(z.id, v.roof);
  check(
    `${z.id}: scene markup and share string wear the same roof`,
    houseBodyMarkup(z.id, v, { grain: true }).includes(roof) &&
      houseSvgString(z.id, v).includes(roof)
  );
  check(
    `${z.id}: the flattened zone house is the reference variant's string`,
    HOUSE_SVGS[z.id] === houseSvgString(z.id, referenceVariant(z.id))
  );
}

// The hero's cottage is suburbs-9's house, suburbs-9's variant.
{
  const v = dealtHouseVariant("suburbs-9");
  const svg = houseSvgString("suburbs", resolveHouseVariant("suburbs-9"));
  check(
    "suburbs-9's share string wears suburbs-9's dealt roof",
    svg.includes(roofColorFor("suburbs", v.roof))
  );
  check(
    "suburbs-9 is 3 Clover Court, the hero's address",
    PLOT_BY_ID["suburbs-9"]?.street === "Clover Court" && PLOT_BY_ID["suburbs-9"]?.number === 3
  );
}

// ---- Resident picks ----------------------------------------------

{
  const zoneId = "suburbs";
  const clean = cleanHousePicks({ roof: "moss", door: "navy", garden: "lush" }, zoneId);
  check(
    "picks clean through when the zone offers them",
    clean.roof === "moss" && clean.door === "navy" && clean.garden === "lush"
  );
  const dirty = cleanHousePicks({ roof: "polka dot", door: 42, garden: "jungle", extra: "x" }, zoneId);
  check("picks the zone does not offer fall away", Object.keys(dirty).length === 0);
  check("a non object pick cleans to nothing", Object.keys(cleanHousePicks("moss", zoneId)).length === 0);
  check(
    "another zone's roof key is not this zone's pick",
    Object.keys(cleanHousePicks({ roof: "turquoise" }, "suburbs")).length === 0 &&
      cleanHousePicks({ roof: "turquoise" }, "barstow").roof === "turquoise"
  );

  const dealt = dealtHouseVariant("suburbs-9");
  const picked = resolveHouseVariant("suburbs-9", { roof: "honey", garden: "bare" });
  check(
    "a pick overrides its axis and only its axis",
    picked.roof === "honey" &&
      picked.gardenStyle === "bare" &&
      picked.door === dealt.door &&
      picked.trim === dealt.trim &&
      picked.detail === dealt.detail
  );
  check(
    "no picks resolves to the deal whole",
    variantSignature(resolveHouseVariant("suburbs-9", null)) === variantSignature(dealt)
  );
  check(
    "a bare garden draws no garden",
    !houseBodyMarkup("suburbs", picked, { grain: false }).includes('stroke="#5d8a64"')
  );
  check(
    "every zone offers at least four roofs, five doors, three trims to pick from",
    ZONES.every(
      (z) =>
        HOUSE_OPTIONS.roof[z.id].length >= 4 &&
        HOUSE_OPTIONS.door[z.id].length >= 5 &&
        HOUSE_OPTIONS.trim[z.id].length >= 3
    )
  );
}

// The settle gate: the house patch validates at the entry
// level too (no level gate on a house earned by settling in),
// and what is stored is the cleaned pick, never the raw ask.
{
  const claim = {
    plot_id: "suburbs-9",
    tier_price: 1,
    giveaway: false,
    message: "",
    links: [],
    puppet: null,
  };
  const verdict = validateSettlePatch({
    claim,
    patch: { house: { roof: "honey", door: "bogus", garden: "wild" } },
  });
  check("the house patch validates at the entry level", verdict.ok === true);
  check(
    "the stored pick is cleaned against the zone",
    verdict.updates.house?.roof === "honey" &&
      verdict.updates.house?.garden === "wild" &&
      verdict.updates.house?.door === undefined
  );
  const none = validateSettlePatch({ claim, patch: { bio: "Hi." } });
  check("a patch with no house carries no house update", none.updates.house === undefined);
}

if (failures.length) {
  console.error(`test-houses: ${failures.length} FAILURES`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`test-houses: ${passed} checks passed`);
