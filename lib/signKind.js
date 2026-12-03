// Asks and gives: the Left on Five mechanic, on Feltville's sign.
//
// A resident's sign used to be a plain message to the world. Now
// the sign can carry a kind: an ASK (what you are looking for in
// the village) or a GIVE (what you offer it). A sign with no kind
// is a plain message, exactly as signs have always been. The ask
// or give is how strangers find each other: the home page wears
// it in plain words, the Directory reads it, and the Village
// page gathers every ask and give onto one board, where a stitch
// on the resident's home is how a neighbor answers.
//
// The kind rides the sign's own rules, unchanged: the sign is a
// $5 level feature (free on giveaway homes), the sign text is
// the claim's message field, and the published text filter meets
// ask and give text exactly as it meets any message. This module
// holds only the kind's own rules: what a kind is, the wall of
// picks a resident can choose from, the words each surface shows,
// and how the board is assembled. It imports nothing, so the
// client, the server, and the tests all read it the same way.

// The two kinds a sign can carry. Anything else is no kind: a
// plain message.
export const SIGN_KINDS = ["ask", "give"];

// The wall of picks, in three groups, twelve in all. The wall
// is shared by asks and gives: a pick reads as the thing sought
// or the thing offered, so one wall serves both doors. A pick
// fills the sign text; the resident can still write their own
// words instead, or edit a pick after choosing it.
export const SIGN_WALL = [
  {
    group: "People",
    picks: ["a book club", "a band to jam with", "a chess partner", "a walking buddy"],
  },
  {
    group: "A hand",
    picks: ["a dog sitter", "a ride to the airport", "a ladder to borrow", "help moving a couch"],
  },
  {
    group: "Good things",
    picks: ["guitar lessons", "sourdough starter", "garden tomatoes", "a couch to crash on"],
  },
];

export const SIGN_WALL_PICKS = SIGN_WALL.flatMap((g) => g.picks);

// A kind, cleaned: only the two kinds survive, in any case or
// padding a form might hand over. Everything else, including
// the words a plain message travels under, reads as no kind.
export function cleanSignKind(value) {
  const v = String(value || "").trim().toLowerCase();
  return v === "ask" || v === "give" ? v : null;
}

// The little stitched tag the scene's sign board wears: ASK or
// GIVE, or nothing for a plain message.
export function signKindTag(kind) {
  const k = cleanSignKind(kind);
  if (k === "ask") return "ASK";
  if (k === "give") return "GIVE";
  return "";
}

// The line the home page card wears near the sign, in plain
// words: "Asking for: a book club", "Giving: guitar lessons".
// A plain message, or a kind with no words to carry, wears no
// line: the sign itself already says it.
export function signKindLine(kind, text) {
  const k = cleanSignKind(kind);
  const t = String(text || "").trim();
  if (!k || !t) return "";
  return k === "ask" ? `Asking for: ${t}` : `Giving: ${t}`;
}

// The short form the Directory and the board read: "Asks: a
// chess partner", "Gives: guitar lessons". Same silence rule
// as the line: no kind or no words, no short form.
export function signKindShort(kind, text) {
  const k = cleanSignKind(kind);
  const t = String(text || "").trim();
  if (!k || !t) return "";
  return k === "ask" ? `Asks: ${t}` : `Gives: ${t}`;
}

// The board, assembled from the village's residents as every
// surface already shapes them (a claim read or a cast resident:
// name, plotId, globalMessage, signKind, seed). A resident
// stands on the board only with a kind AND words to carry it;
// a kind with no sign, or a sign with no kind, stays off. Real
// claims stand first, the founding cast after, each in the
// order they arrived: a real neighbor's ask outranks an
// invented one's, the way the Directory sorts its rows.
export function boardFromResidents(residents) {
  const asks = [];
  const gives = [];
  const list = Array.isArray(residents) ? residents : [];
  for (const r of list) {
    if (!r) continue;
    const kind = cleanSignKind(r.signKind);
    const text = String(r.globalMessage || "").trim();
    if (!kind || !text || !r.plotId) continue;
    const row = {
      name: String(r.name || "").trim() || "A neighbor",
      text,
      plotId: r.plotId,
      seed: Boolean(r.seed),
    };
    (kind === "ask" ? asks : gives).push(row);
  }
  const realFirst = (rows) => [
    ...rows.filter((r) => !r.seed),
    ...rows.filter((r) => r.seed),
  ];
  return { asks: realFirst(asks), gives: realFirst(gives) };
}

// The cast deal: how the founding cast's kinds are dealt, in
// lib/village.js. One pick per resident, in wall order, kinds
// alternating ask and give down the wall, so the board wakes up
// with six asks and six gives and every pick on the wall is
// spoken for exactly once. One pick per resident is not a
// style choice: a village rule older than this feature says no
// two cast sign holders share a sign line, so a pick can only
// ever be dealt once. The sign holders past the deal keep
// their plain messages, which is why the board opens alive but
// not crowded.
export function castKindDeal() {
  return SIGN_WALL_PICKS.map((pick, i) => ({
    kind: i % 2 === 0 ? "ask" : "give",
    pick,
  }));
}
