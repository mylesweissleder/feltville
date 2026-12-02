// The houses ladder: what a home looks like, decided by rules
// every surface shares, so the resident card scene and the OG
// share image never disagree about the same home.
//
//   open home            bare land, no dwelling at all
//   claimed, not settled the felt tent (the move in state)
//   claimed, settled in  a felt house in the zone's own style
//   a Prestige property  its own vignette, whatever the state
//
// Settled in means the resident has put something of themselves
// into the home: a sign message, at least one link, or a bio.
// The fields ride on the claim already; the founding cast carry
// sign messages, so a cast home with a sign wears its house too.
//
// Pure rules only, no imports: the client card, the server share
// resolver, and the OG image all read from here. The two resident
// shapes in the app name the sign differently (globalMessage on
// client residents, message on share residents), so the settled
// check reads both.

// The eight zone houses. Every zone id in lib/village.js has its
// own entry; no zone borrows another zone's house. The ladder as
// ruled names Park Avenue's townhouse: Park Avenue is a street
// inside the Downtown zone, whose own house is the brick home
// over a shop, so the townhouse stands on Lantern Lane, the one
// street of tall attached homes the list left unnamed.
export const HOUSE_TREATMENTS = {
  suburbs: { name: "Cottage with a porch" },
  downtown: { name: "Brick home over a shop" },
  lantern: { name: "Townhouse" },
  harbour: { name: "Shingled cottage" },
  farms: { name: "Farmhouse" },
  barstow: { name: "Adobe" },
  overlook: { name: "Stone cottage" },
  forest: { name: "Log cabin" },
};

export function houseForZone(zoneId) {
  return HOUSE_TREATMENTS[zoneId] || null;
}

function words(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// Has this resident settled in? Any one of a sign, a link, or a
// bio is enough; the home grows its house on the first of them.
export function residentSettledIn(resident) {
  if (!resident) return false;
  if (words(resident.message) || words(resident.globalMessage)) return true;
  if (words(resident.bio)) return true;
  if (Array.isArray(resident.links)) {
    return resident.links.some((l) => l && words(l.url));
  }
  return false;
}

// The dwelling a surface should draw for one plot:
// "bare" (no resident), "prestige" (its vignette, drawn by the
// prestige treatment itself, so surfaces draw no overlay),
// "tent", or "house" (in the plot zone's style).
export function dwellingKind({ prestige = false, resident = null } = {}) {
  if (!resident) return "bare";
  if (prestige) return "prestige";
  return residentSettledIn(resident) ? "house" : "tent";
}
