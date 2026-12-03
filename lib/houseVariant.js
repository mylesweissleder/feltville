// House variants: no tract housing (Myles, 2026-12-02).
//
// Every home in a zone used to wear the identical house. Now the
// zone still sets the vernacular (a Suburbs home is a cottage, a
// Barstow home is an adobe), but each plot's house is dealt its
// own combination of roof, door, trim, chimney, lit windows,
// garden, and one small signature detail, so no two homes in a
// zone wear the same house. The deal is stable and unique by
// construction: a plot's rank inside its zone, by the same
// FNV-1a hash recipe the faces use (lib/faces.js), drives every
// axis separately, each with a stride coprime to that axis's
// size. Two plots could only share a full signature if their
// rank gap were a multiple of every axis size at once, that is,
// of 60, and the largest zone holds 52 plots, so it cannot
// happen here. The combination space (hundreds of thousands)
// dwarfs the village besides.
//
// A resident can override three axes from Settling in (roof,
// door, garden): the picks. They recolor the zone house; they
// never swap the architecture. resolveHouseVariant applies them
// over the deal, axis by axis. Everything here is pure and
// import free apart from the village's plot list, so the scene,
// the OG image, the hero, and the tests all deal the same house.

import { PLOTS } from "./village.js";

// The faces' hash recipe (lib/faces.js faceHash), kept in step:
// FNV-1a over the string, absolute value at the end.
export function houseHash(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// ----------------------------------------------------------------
// The option tables. Keys are the durable vocabulary: a dealt
// variant and a resident's picks both store keys, and the markup
// builder (lib/houseMarkup.js) turns keys into felt colors.

const DOOR_COLORS = {
  rust: "#b4552d",
  wood: "#7a5230",
  bark: "#54432e",
  green: "#44543c",
  navy: "#37455c",
  mustard: "#c0912a",
  berry: "#7d3a4a",
  cream: "#f3ead6",
  charcoal: "#3f382f",
};

const DOOR_NAMES = {
  rust: "Village Rust",
  wood: "Warm Wood",
  bark: "Dark Bark",
  green: "Deep Green",
  navy: "Night Blue",
  mustard: "Mustard",
  berry: "Berry",
  cream: "Cream",
  charcoal: "Charcoal",
};

// Six doors a plot can be dealt, per zone, in the zone's own
// register. The first entry is the color the zone's house wore
// before variants, so the village's first houses stay familiar.
const DOOR_KEYS = {
  suburbs: ["rust", "wood", "green", "navy", "mustard", "berry"],
  downtown: ["charcoal", "green", "navy", "berry", "rust", "wood"],
  lantern: ["wood", "rust", "green", "berry", "navy", "charcoal"],
  harbour: ["rust", "navy", "green", "wood", "berry", "mustard"],
  farms: ["rust", "wood", "green", "charcoal", "berry", "mustard"],
  barstow: ["wood", "rust", "green", "navy", "berry", "charcoal"],
  overlook: ["wood", "berry", "green", "navy", "rust", "charcoal"],
  forest: ["bark", "green", "rust", "berry", "charcoal", "wood"],
};

// Roofs, five per zone, named the way a person would say them.
// For the flat topped zones the roof axis colors the part that
// reads as the roofline: Downtown's cornice band, Lantern Lane's
// cap, Barstow's parapet stripe.
const ROOF_TABLE = {
  suburbs: [
    ["rust", "Village Rust", "#b4552d"],
    ["barn", "Barn Red", "#9c4a2c"],
    ["moss", "Moss", "#6d7a4f"],
    ["slate", "Slate Blue", "#5d6d7e"],
    ["honey", "Honey", "#c98a3d"],
  ],
  downtown: [
    ["brick", "Brick", "#7a3a1e"],
    ["charcoal", "Charcoal", "#3f382f"],
    ["cream", "Cream Stone", "#e8dcc0"],
    ["pine", "Deep Green", "#44543c"],
    ["navy", "Night Blue", "#37455c"],
  ],
  lantern: [
    ["bark", "Dark Bark", "#54432e"],
    ["rust", "Village Rust", "#b4552d"],
    ["moss", "Moss", "#6d7a4f"],
    ["smoke", "Smoke", "#4a4a55"],
    ["wine", "Wine", "#6e3a44"],
  ],
  harbour: [
    ["bark", "Driftwood", "#54432e"],
    ["rust", "Village Rust", "#b4552d"],
    ["seagrass", "Sea Grass", "#66755a"],
    ["slate", "Slate Blue", "#55606a"],
    ["wine", "Wine", "#6e3a44"],
  ],
  farms: [
    ["rust", "Village Rust", "#b4552d"],
    ["weathered", "Weathered Gray", "#8a7a68"],
    ["barn", "Barn Red", "#8f3b26"],
    ["moss", "Moss", "#6d7a4f"],
    ["charcoal", "Charcoal", "#3f382f"],
  ],
  barstow: [
    ["cream", "Cream", "#fff6e3"],
    ["terra", "Terracotta", "#b4552d"],
    ["sage", "Sage", "#7d8b5f"],
    ["dust", "Dust", "#c98a3d"],
    ["turquoise", "Turquoise", "#4f7d7a"],
  ],
  overlook: [
    ["plum", "Plum", "#5d4a66"],
    ["smoke", "Smoke", "#4c4a58"],
    ["rust", "Village Rust", "#b4552d"],
    ["pine", "Pine", "#4f5d43"],
    ["wine", "Wine", "#6e3a44"],
  ],
  forest: [
    ["log", "Log Brown", "#6f5133"],
    ["moss", "Moss", "#5d6b45"],
    ["rust", "Village Rust", "#b4552d"],
    ["charcoal", "Charcoal", "#3f382f"],
    ["wine", "Wine", "#6e3a44"],
  ],
};

// Trim: the porch wood in the country zones, the awning Downtown,
// the buoy at the Harbor, the window frames on Lantern Lane and
// the Overlook. Four per zone.
const TRIM_TABLE = {
  suburbs: [
    ["wood", "Warm Wood", "#7a5230"],
    ["rust", "Village Rust", "#b4552d"],
    ["sage", "Sage", "#7d8b5f"],
    ["charcoal", "Charcoal", "#3f382f"],
  ],
  downtown: [
    ["rust", "Village Rust", "#b4552d"],
    ["green", "Deep Green", "#44543c"],
    ["navy", "Night Blue", "#37455c"],
    ["berry", "Berry", "#7d3a4a"],
  ],
  lantern: [
    ["cream", "Cream", "#fff6e3"],
    ["wood", "Warm Wood", "#7a5230"],
    ["rust", "Village Rust", "#b4552d"],
    ["sage", "Sage", "#7d8b5f"],
  ],
  harbour: [
    ["rust", "Village Rust", "#b4552d"],
    ["navy", "Night Blue", "#37455c"],
    ["mustard", "Mustard", "#c9a227"],
    ["green", "Deep Green", "#44543c"],
  ],
  farms: [
    ["wood", "Warm Wood", "#7a5230"],
    ["rust", "Village Rust", "#b4552d"],
    ["charcoal", "Charcoal", "#3f382f"],
    ["sage", "Sage", "#7d8b5f"],
  ],
  barstow: [
    ["wood", "Warm Wood", "#7a5230"],
    ["rust", "Village Rust", "#b4552d"],
    ["charcoal", "Charcoal", "#3f382f"],
    ["sage", "Sage", "#7d8b5f"],
  ],
  overlook: [
    ["cream", "Cream", "#fff6e3"],
    ["wood", "Warm Wood", "#7a5230"],
    ["rust", "Village Rust", "#b4552d"],
    ["plum", "Plum", "#5d4a66"],
  ],
  forest: [
    ["bark", "Dark Bark", "#54432e"],
    ["wood", "Warm Wood", "#7a5230"],
    ["rust", "Village Rust", "#b4552d"],
    ["charcoal", "Charcoal", "#3f382f"],
  ],
};

// Garden flowers come in dealt pairs, two different colors.
export const FLOWER_COLORS = {
  poppy: "#d96f3c",
  marigold: "#e8a33d",
  berry: "#c96f7d",
  lavender: "#9a87ad",
  cream: "#fdf6e3",
  sky: "#7fb3c8",
};
const FLOWER_KEYS = Object.keys(FLOWER_COLORS);
// Every ordered pair of different flower colors: 30 gardens.
const FLOWER_PAIRS = [];
for (const a of FLOWER_KEYS) {
  for (const b of FLOWER_KEYS) {
    if (a !== b) FLOWER_PAIRS.push([a, b]);
  }
}

// Garden styles. A dealt house always has some garden; the
// resident's pick adds Bare ground to the choices.
export const GARDEN_PICK_OPTIONS = [
  { key: "bare", name: "Bare ground" },
  { key: "little", name: "A few flowers" },
  { key: "lush", name: "Full garden" },
  { key: "wild", name: "Wildflowers" },
];
const GARDEN_DEALT = ["little", "lush", "wild"];

// Which windows glow. The markup builder reads the pattern
// against each house's own windows, in drawing order.
export const LIT_PATTERNS = ["all", "left", "right", "odd", "even", "cross"];

// One small signature detail per house, three to a zone, in the
// zone's own language. The markup builder draws them.
export const DETAIL_KEYS = {
  suburbs: ["swing", "chairs", "basket"],
  downtown: ["star", "moon", "plain"],
  lantern: ["string", "round", "box"],
  harbour: ["board", "ring", "coil"],
  farms: ["vane", "sun", "quilt"],
  barstow: ["sun", "ristra", "pots"],
  overlook: ["box", "lamp", "moon"],
  forest: ["woodpile", "antler", "lamp"],
};

// Zones whose houses carry a chimney the deal can leave off.
// The other zones have no chimney to vary.
const CHIMNEY_ZONES = new Set(["suburbs", "harbour", "farms", "overlook", "forest"]);

// The pickable tables, shaped for the Settling in panel and for
// validation: roof and door and trim as { key, name, color }
// lists per zone, garden as one shared list of styles.
export const HOUSE_OPTIONS = {
  roof: Object.fromEntries(
    Object.entries(ROOF_TABLE).map(([z, rows]) => [
      z,
      rows.map(([key, name, color]) => ({ key, name, color })),
    ])
  ),
  door: Object.fromEntries(
    Object.entries(DOOR_KEYS).map(([z, keys]) => [
      z,
      keys.map((key) => ({ key, name: DOOR_NAMES[key], color: DOOR_COLORS[key] })),
    ])
  ),
  trim: Object.fromEntries(
    Object.entries(TRIM_TABLE).map(([z, rows]) => [
      z,
      rows.map(([key, name, color]) => ({ key, name, color })),
    ])
  ),
  garden: GARDEN_PICK_OPTIONS,
};

export function roofColorFor(zoneId, key) {
  const row = (ROOF_TABLE[zoneId] || []).find(([k]) => k === key);
  return row ? row[2] : ROOF_TABLE.suburbs[0][2];
}
export function doorColorFor(key) {
  return DOOR_COLORS[key] || DOOR_COLORS.rust;
}
export function trimColorFor(zoneId, key) {
  const row = (TRIM_TABLE[zoneId] || []).find(([k]) => k === key);
  return row ? row[2] : TRIM_TABLE.suburbs[0][2];
}

// ----------------------------------------------------------------
// The deal. Each axis reads the plot's zone rank through its own
// stride, coprime to the axis's size, plus a per zone, per axis
// salt so two zones never deal the same opening run. A full
// signature repeats only when a rank gap is a multiple of every
// axis size at once: lcm(6, 30, 5, 6, 4, 3, 3, 2) = 60, more
// than any zone holds. The test suite (scripts/test-houses.mjs)
// holds the village to it.

const AXES = [
  { key: "door", size: (z) => DOOR_KEYS[z].length, stride: 5 },
  { key: "gardenPair", size: () => FLOWER_PAIRS.length, stride: 7 },
  { key: "roof", size: (z) => ROOF_TABLE[z].length, stride: 3 },
  { key: "lit", size: () => LIT_PATTERNS.length, stride: 5 },
  { key: "trim", size: (z) => TRIM_TABLE[z].length, stride: 3 },
  { key: "gardenStyle", size: () => GARDEN_DEALT.length, stride: 2 },
  { key: "detail", size: (z) => DETAIL_KEYS[z].length, stride: 2 },
  { key: "chimney", size: (z) => (CHIMNEY_ZONES.has(z) ? 2 : 1), stride: 1 },
];

const plotsByZone = new Map();
for (const p of PLOTS) {
  if (!plotsByZone.has(p.zoneId)) plotsByZone.set(p.zoneId, []);
  plotsByZone.get(p.zoneId).push(p);
}
const rankByPlot = new Map();
for (const [zoneId, plots] of plotsByZone) {
  const ordered = [...plots].sort((x, y) => {
    const d = houseHash(x.id) - houseHash(y.id);
    return d !== 0 ? d : x.id < y.id ? -1 : 1;
  });
  ordered.forEach((p, i) => rankByPlot.set(p.id, { zoneId, rank: i }));
}

// The house a plot is dealt, before any resident picks: option
// keys on every axis, stable for the life of the village.
export function dealtHouseVariant(plotId) {
  const entry = rankByPlot.get(plotId);
  if (!entry) return null;
  const { zoneId, rank } = entry;
  const digits = {};
  for (const axis of AXES) {
    const size = axis.size(zoneId);
    digits[axis.key] =
      size > 1
        ? (rank * axis.stride + (houseHash(`zone:${zoneId}:${axis.key}`) % size)) % size
        : 0;
  }
  const [ga, gb] = FLOWER_PAIRS[digits.gardenPair];
  return {
    roof: ROOF_TABLE[zoneId][digits.roof][0],
    door: DOOR_KEYS[zoneId][digits.door],
    trim: TRIM_TABLE[zoneId][digits.trim][0],
    chimney: CHIMNEY_ZONES.has(zoneId) ? digits.chimney === 1 : null,
    lit: LIT_PATTERNS[digits.lit],
    gardenStyle: GARDEN_DEALT[digits.gardenStyle],
    gardenA: ga,
    gardenB: gb,
    detail: DETAIL_KEYS[zoneId][digits.detail],
  };
}

// The full combination as one string: the uniqueness the tests
// hold the village to, per zone.
export function variantSignature(variant) {
  if (!variant) return "";
  return [
    variant.roof,
    variant.door,
    variant.trim,
    variant.chimney === null ? "na" : variant.chimney ? "chimney" : "nochimney",
    variant.lit,
    variant.gardenStyle,
    `${variant.gardenA}/${variant.gardenB}`,
    variant.detail,
  ].join("|");
}

// The dealt variant of a zone's first plot by hash order: the
// reference house the flattened zone art (lib/backdropData.js)
// wears, so the legacy per zone strings stay one real variant.
export function referenceVariant(zoneId) {
  const plots = plotsByZone.get(zoneId) || [];
  if (!plots.length) return null;
  let best = plots[0];
  for (const p of plots) {
    if (rankByPlot.get(p.id).rank < rankByPlot.get(best.id).rank) best = p;
  }
  return dealtHouseVariant(best.id);
}

// ----------------------------------------------------------------
// Resident picks. Stored per plot in plot_settings.house_picks
// as { roof, door, garden } option keys. A pick overrides its
// axis and only its axis; everything else stays dealt.

// Clean an incoming picks object against a zone's own tables:
// unknown keys and values the zone does not offer fall away,
// the way the dress up cleaning keeps only real choices.
export function cleanHousePicks(input, zoneId) {
  const out = {};
  if (!input || typeof input !== "object") return out;
  const roofKeys = (ROOF_TABLE[zoneId] || []).map(([k]) => k);
  const doorKeys = DOOR_KEYS[zoneId] || [];
  if (typeof input.roof === "string" && roofKeys.includes(input.roof)) out.roof = input.roof;
  if (typeof input.door === "string" && doorKeys.includes(input.door)) out.door = input.door;
  if (
    typeof input.garden === "string" &&
    GARDEN_PICK_OPTIONS.some((g) => g.key === input.garden)
  ) {
    out.garden = input.garden;
  }
  return out;
}

// The variant a surface draws: the deal, with the resident's
// picks laid over the axes they chose.
export function resolveHouseVariant(plotId, picks = null) {
  const dealt = dealtHouseVariant(plotId);
  if (!dealt) return null;
  if (!picks || typeof picks !== "object") return dealt;
  const out = { ...dealt };
  if (typeof picks.roof === "string" && picks.roof) out.roof = picks.roof;
  if (typeof picks.door === "string" && picks.door) out.door = picks.door;
  if (typeof picks.garden === "string" && picks.garden) out.gardenStyle = picks.garden;
  return out;
}
