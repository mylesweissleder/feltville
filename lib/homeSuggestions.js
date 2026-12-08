// One small thing for your home: the suggestion the weekly
// roundup carries to every resident (ruled by Myles
// 2026-12-07: the letter exists to bring people back to
// their page, with something concrete to do when they get
// there: add links, an embed, real content, something fun).
//
// The engine is pure: it reads what a home is missing, in
// the order a resident would feel it, and picks one. The
// pick rotates by week through everything that is missing,
// so a resident who ignores a suggestion hears a different
// one next week instead of the same nag. A home that wants
// for nothing gets a fun one instead: go be a neighbor.
//
// The letter's button lands on the home page, where the
// Tend your home door holds every one of these.

export const SUGGESTION_LINES = {
  puppet:
    "Your puppet is still the stand-in. Make the real one from your photo. It takes about a minute, and the home is not really yours until your own face is on it.",
  links:
    "Your home has no links yet. Add the places you live online, so a neighbor who knocks can find the rest of you.",
  sign:
    "Hang a sign over your door. A few words, an ask, a give, or just hello. A home with a sign gets visited.",
  featured:
    "Hang one of your links big, like a sign over a shop door. It is the one neighbors see first.",
  embed:
    "Add a song or a video you love. It plays right on your home page, and it says a lot about who lives there.",
  askgive:
    "Make your sign an ask or a give. A ladder, a ride, a chess game. Asks and gives are how neighbors meet here.",
  bio: "Add one line about you. Neighbors read it before they knock.",
  house:
    "Settle your house in. Pick its door, its roof, its garden, so it looks like yours and no one else's.",
};

export const FUN_LINES = [
  "Leave a stitch on a neighbor's door. It is the fastest way to make this feel like a street and not a list.",
  "Wave at the homes on your street. Somebody waves back more often than you would think.",
  "Come look at the map. The town grows a little every week, and your street is on it.",
  "Sign a guestbook somewhere across town. The far streets are friendly too.",
];

// What this home is missing, in feeling order. housePicks is
// the plot_settings jsonb for the home (null when the
// resident never picked anything).
export function missingForHome({ claim, housePicks } = {}) {
  const missing = [];
  if (!claim) return missing;
  const links = Array.isArray(claim.links) ? claim.links.filter((l) => l && l.url) : [];
  if (claim.render_status !== "live" || !claim.puppet_image_url) missing.push("puppet");
  if (!links.length) missing.push("links");
  if (!String(claim.message || "").trim()) missing.push("sign");
  if (links.length && !links.some((l) => l.featured)) missing.push("featured");
  if (!String(claim.embed_url || "").trim()) missing.push("embed");
  if (String(claim.message || "").trim() && !claim.sign_kind) missing.push("askgive");
  if (!String(claim.bio || "").trim()) missing.push("bio");
  const picks = housePicks && typeof housePicks === "object" ? housePicks : null;
  if (!picks || !Object.keys(picks).length) missing.push("house");
  return missing;
}

export function weekIndexFor(nowMs = Date.now()) {
  return Math.floor(nowMs / (7 * 24 * 3600 * 1000));
}

// The one suggestion for this home this week: rotate through
// what is missing; when nothing is missing, rotate the fun.
// One exception, ruled 2026-12-08: a missing puppet does not
// rotate. The puppet is the face of the home, so it holds
// the slot every week until it is made.
export function suggestionForHome({ claim, housePicks, weekIndex } = {}) {
  const w = Number.isFinite(weekIndex) ? Math.abs(Math.trunc(weekIndex)) : weekIndexFor();
  const missing = missingForHome({ claim, housePicks });
  if (missing.length) {
    const key = missing.includes("puppet") ? "puppet" : missing[w % missing.length];
    return { key, line: SUGGESTION_LINES[key], missing };
  }
  const key = `fun${w % FUN_LINES.length}`;
  return { key, line: FUN_LINES[w % FUN_LINES.length], missing };
}
