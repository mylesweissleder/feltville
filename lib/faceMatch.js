// Stand-in face matching for the Builder. When a visitor builds
// from parts (no photo), the reveal shows a real felt face from
// the library: the one whose recorded traits (lib/faceTraits.js)
// best match the parts they picked. The face is a stand-in
// rendition of their description, never their puppet; the
// workshop makes the real puppet from their photo.
//
// Pure and deterministic: same picks, same face, on the server
// and the client alike. Ties go to the lowest face index.
//
// Scoring, strongest signal first:
// - Hair color: RGB distance between the picked swatch and a
//   swatch for each trait color. Worth up to 4.
// - Hair style: an affinity table from the picked style chip to
//   trait styles. Worth up to 3.
// - Felt color: the felt chips are fabric colors, not skin
//   tones, so this is only a nudge. Skin toned picks land near
//   a skin band and score up to about 2.5; the fantasy colors
//   (green, teal, purple) land far from every band and score
//   near zero for all faces, which is the honest result.
// Outfit, prop, and pose do not score: the library faces are
// heads, and a head cannot hold a watering can.
import { FACE_TRAITS } from "./faceTraits";

function hexRgb(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return null;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

const HAIR_COLOR_SWATCH = {
  black: [34, 34, 34],
  brown: [90, 58, 34],
  auburn: [165, 80, 30],
  red: [195, 61, 20],
  blonde: [227, 207, 142],
  gray: [185, 185, 185],
  white: [239, 239, 239],
  purple: [122, 74, 158],
  pink: [229, 139, 177],
  blue: [46, 127, 158],
};

const SKIN_BAND_SWATCH = {
  light: [232, 189, 150],
  tan: [210, 158, 107],
  medium: [181, 122, 74],
  brown: [143, 90, 51],
  deep: [107, 61, 34],
};

// Picked style chip -> { trait style: points }.
const STYLE_AFFINITY = {
  bun: { bun: 3, buns: 2 },
  curls: { curls: 3, afro: 2, waves: 1 },
  "flat top": { short: 3, buzz: 2, pixie: 1 },
  waves: { waves: 3, curls: 1, long: 1 },
  bob: { bob: 3 },
  "mohawk felt": { mohawk: 3 },
  "long sweep": { long: 3, ponytail: 2, braids: 2, locs: 2 },
  buzz: { buzz: 3, bald: 2, short: 1 },
};

export function scoreFace(traits, picks) {
  let score = 0;
  const hairRgb = hexRgb(picks.hairColor);
  const swatch = HAIR_COLOR_SWATCH[traits.hairColor];
  if (hairRgb && swatch) {
    score += Math.max(0, 4 - dist(hairRgb, swatch) / 55);
  }
  const affinity = STYLE_AFFINITY[picks.hair] || {};
  score += affinity[traits.hairStyle] || 0;
  const feltRgb = hexRgb(picks.felt);
  const band = SKIN_BAND_SWATCH[traits.skin];
  if (feltRgb && band) {
    score += Math.max(0, 2.5 - dist(feltRgb, band) / 60);
  }
  return score;
}

// The index into FACES (and FACE_TRAITS) of the best stand-in
// for these picks: { felt, hair, hairColor } as held in the
// builder draft (hex strings and a HAIR_STYLES value).
export function matchFace(picks) {
  const p = picks || {};
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < FACE_TRAITS.length; i++) {
    const s = scoreFace(FACE_TRAITS[i], p);
    if (s > bestScore) {
      bestScore = s;
      best = i;
    }
  }
  return best;
}
