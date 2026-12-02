// Gifts: the rules and the register queries.
//
// The mechanic, as ruled: a gift is paid by the giver through the
// plot's own Stripe Payment Link. The flat gift price is $5, and it
// covers any plot priced $5 and under. A plot priced above $5 is
// gifted at its own price: the Castle cannot change hands for $5.
// The price is stored on the gift row when the gift is made, and
// the recipient's claim takes its tier from that stored price, so
// a $25 gift carries $25 tier rights and a Prestige gift keeps its
// Prestige rights. The giver picks the plot and gets a reveal
// link. The recipient opens the link, builds their puppet, and
// claims the plot under their own email: sign, links, the lot.
// The recipient pays nothing, and the render is covered by the
// giver's payment, which is why the gift is the primary growth
// loop.
//
// A gift is one per plot while it waits: a plot with an unclaimed
// gift is spoken for. It cannot be claimed by anyone else, and it
// cannot be gifted twice. When the recipient claims, the gift is
// marked claimed in the same request and points at the claim.
// The wait is 7 days: a gift nobody claims in that time is
// released, its home opens up again, and its token stops
// claiming. One giver can have at most 10 gifts waiting at
// once.
//
// The token is the gift's key: random, url safe, and only ever
// shown to the giver (in the reveal link they send) and to whoever
// opens that link. The public gift list returns plot ids and
// statuses only: no emails, no tokens, ever.
//
// The pure rules at the top have no imports, so
// scripts/test-gifts.mjs can exercise them directly. The queries
// below take the Neon sql client and are server only.

export const GIFT_PRICE = 5;
export const GIFT_STATUSES = ["bought", "claimed"];

// A gift waits 7 days for its person. Past that, unclaimed,
// it lets go: the gift is released (its row is stamped
// released_at, lazily, the way a hold is released) and the
// home opens up again. A claimed gift is immune forever:
// the release only ever ends a gift still waiting.
export const GIFT_WAIT_MS = 7 * 24 * 3600 * 1000;

// One giver can have at most this many gifts waiting at
// once, the same bound the claims register puts on one
// email's live claims (lib/claimCaps.js).
export const GIFT_GIVER_LIMIT = 10;

// Has this gift's wait run out? Released means the stamp
// is on the row, or the row is still 'bought' and its 7
// days have passed, stamp or no stamp: the pure rule
// reads the truth even before a sweep has marked the
// row. A gift with no creation moment cannot be aged, so
// it is never released by the clock alone.
export function isGiftReleased(gift, now = Date.now()) {
  if (!gift) return false;
  if (gift.released_at) return true;
  if (gift.status !== "bought") return false;
  if (!gift.created_at) return false;
  const created = new Date(gift.created_at).getTime();
  if (!Number.isFinite(created)) return false;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  return (Number.isFinite(nowMs) ? nowMs : Date.now()) - created >= GIFT_WAIT_MS;
}

// Is this gift still holding its home for its person?
// Waiting means bought and not released.
export function isGiftWaiting(gift, now = Date.now()) {
  if (!gift) return false;
  return gift.status === "bought" && !isGiftReleased(gift, now);
}

// How many of these gifts are still waiting? The giver
// cap counts open, unclaimed gifts only: a claimed gift
// and a released gift both stop counting.
export function countOpenGifts(gifts, now = Date.now()) {
  return (Array.isArray(gifts) ? gifts : []).filter((g) => isGiftWaiting(g, now)).length;
}

// The giver cap decision for a new gift. openCount is the
// giver's open, unclaimed gifts (countOpenGifts). The
// route maps a refusal onto plain copy in the claims
// cap's voice; the rule itself stays words free.
export function giftCapCheck({ openCount, limit = GIFT_GIVER_LIMIT }) {
  if ((Number(openCount) || 0) >= limit) return { ok: false, reason: "cap" };
  return { ok: true, reason: null };
}

// What a gift of this plot costs the giver: the flat $5 gift price
// for any plot priced $5 and under, the plot's own price above
// that. Every price this can return has a Stripe Payment Link (see
// lib/checkout.js), because plot prices are the link prices.
export function giftPriceForPlot(plot) {
  const price = Number(plot?.price);
  if (!Number.isFinite(price)) return GIFT_PRICE;
  return Math.max(GIFT_PRICE, price);
}

// The tier price a gift claim is written at: the price stored on
// the gift row when the gift was made. Gift rows written before
// the price column existed carry no price; they were all made
// under the flat $5 rule, so they derive the flat price.
export function giftTierPrice(gift) {
  const price = Number(gift?.price);
  return Number.isFinite(price) && price >= 1 ? Math.round(price) : GIFT_PRICE;
}

// A fresh reveal token: 24 url safe characters, the same
// construction as the block hold invite tokens.
export function makeGiftToken() {
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return Buffer.from(bin, "binary").toString("base64url");
}

// The reveal path for a gift, relative so each surface can put its
// own origin in front of it.
export function revealPathFor(token) {
  return `/gift/${encodeURIComponent(token)}`;
}

// The builder link a reveal page sends the recipient to: the gift
// token and the gifted plot ride along, the way a crew invite does.
export function giftBuilderPath(gift) {
  return `/?gift=${encodeURIComponent(gift.token)}&plot=${encodeURIComponent(gift.plot_id)}`;
}

// Can this plot be gifted right now? The route maps the reason onto
// friendly copy and status codes; the rule itself stays words free.
// Order matters: a resident or a claim means the plot is simply
// gone, and an unclaimed gift means it is already spoken for.
export function giftEligibility({ isSeeded, isClaimed, hasUnclaimedGift }) {
  if (isSeeded) return { ok: false, reason: "seeded" };
  if (isClaimed) return { ok: false, reason: "claimed" };
  if (hasUnclaimedGift) return { ok: false, reason: "gifted" };
  return { ok: true, reason: null };
}

// The recipient claim check, in the order the claims route runs it.
// A claim carrying a gift token must match a real gift, for this
// exact plot, still waiting to be claimed. A gift whose 7 days
// ran out is refused as "released", its own answer, distinct
// from a gift that was claimed: its home opened up again.
export function giftClaimCheck({ gift, plotId, now = Date.now() }) {
  if (!gift) return { ok: false, reason: "not-found" };
  if (gift.plot_id !== plotId) return { ok: false, reason: "wrong-plot" };
  if (isGiftReleased(gift, now)) return { ok: false, reason: "released" };
  if (gift.status !== "bought") return { ok: false, reason: "already-claimed" };
  return { ok: true, reason: null };
}

// The public shape of one gift, for the reveal page: who it is
// from and where it lives. Never an email, never the giver's
// identity beyond the name they chose to sign the gift with.
// The status is the honest one: a gift whose wait ran out
// reads "released", never "bought", so no surface can present
// it as still holding its home.
export function publicGift(gift, plot) {
  if (!gift) return null;
  return {
    plot_id: gift.plot_id,
    address: plot ? `${plot.number} ${plot.street}` : "",
    zone_id: plot ? plot.zoneId : "",
    giver_name: gift.giver_name || "A friend",
    status: isGiftReleased(gift) ? "released" : gift.status,
  };
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.

export async function getGiftByToken(sql, token) {
  const rows = await sql`
    SELECT id, plot_id, giver_email, giver_name, token, status, price, created_at, claimed_at, claim_id, released_at
    FROM gifts
    WHERE token = ${token}
    LIMIT 1
  `;
  return rows[0] || null;
}

// The gift still holding this plot, if any: bought, not
// released, and inside its 7 days. A released gift holds
// nothing, so it is never the answer here, stamp or no
// stamp: the time condition reads the same truth the pure
// rule (isGiftWaiting) reads.
export async function getUnclaimedGiftForPlot(sql, plotId) {
  const rows = await sql`
    SELECT id, plot_id, giver_email, giver_name, token, status, price, created_at, claimed_at, claim_id, released_at
    FROM gifts
    WHERE plot_id = ${plotId} AND status = 'bought'
      AND released_at IS NULL
      AND created_at > now() - interval '7 days'
    ORDER BY created_at DESC
    LIMIT 1
  `;
  return rows[0] || null;
}

// The public list: plot ids and statuses only, so the map, the
// panels, and the Census can mark a gifted plot as spoken for.
// A released gift is not on it at all: its plot is open again,
// and listing it as bought would mark an open home as taken.
export async function listGifts(sql) {
  const rows = await sql`
    SELECT plot_id, status, created_at, released_at
    FROM gifts
    ORDER BY created_at ASC
  `;
  return rows.filter((g) => g.status === "claimed" || isGiftWaiting(g));
}

// The lazy release sweep for gifts: stamp every gift whose
// 7 days ran out while it waited. The status guard means
// only 'bought' rows ever move; a claimed gift is never
// stamped, and a gift already stamped is never written
// twice. Returns how many gifts this sweep released.
export async function releaseStaleGifts(sql) {
  const rows = await sql`
    UPDATE gifts
    SET released_at = now()
    WHERE status = 'bought' AND released_at IS NULL
      AND created_at <= now() - interval '7 days'
    RETURNING id
  `;
  return rows.length;
}

// One giver's open, unclaimed gift count, read for the cap
// check: the giver's bought rows, counted by the pure rule,
// so a stale row the sweep has not reached still does not
// count.
export async function countOpenGiftsForGiver(sql, giverEmail, now = Date.now()) {
  const rows = await sql`
    SELECT status, created_at, released_at
    FROM gifts
    WHERE lower(giver_email) = ${giverEmail} AND status = 'bought'
  `;
  return countOpenGifts(rows, now);
}

// Mark a gift claimed, in the same request that saved the claim.
// The status guard means a gift can only be claimed once: if two
// claims raced, only the first mark lands. The released guard
// is the same promise from the other side: a gift whose wait
// ran out can never flip to claimed behind the claim check's
// back.
export async function markGiftClaimed(sql, giftId, claimId) {
  const rows = await sql`
    UPDATE gifts
    SET status = 'claimed', claimed_at = now(), claim_id = ${claimId}
    WHERE id = ${giftId} AND status = 'bought' AND released_at IS NULL
    RETURNING id
  `;
  return rows[0] || null;
}
