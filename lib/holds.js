// Block holds: the rules and the register queries.
//
// The mechanic, as ruled: when a block has 3 or more real claims
// (rows in the claims table; the seeded founding cast never counts),
// a resident who owns one of those claims can hold the block's open
// plots for their crew. The hold lasts 14 days. While it runs, a
// held plot can only be claimed through the crew's invite link,
// which carries the hold's token. When the last open plot on the
// block is claimed, the hold is released: its work is done. A hold
// nobody finishes simply ends when its 14 days run out.
//
// A hold is ACTIVE when released_at is null and expires_at is in
// the future. That is checked at read time, every time. No cron,
// no sweeper.
//
// Blocks themselves live in lib/village.js (BLOCKS, BLOCK_BY_ID,
// BLOCK_BY_PLOT): one street in one zone, named by plot.block. This
// module never invents a second grouping.
//
// The pure rules at the top have no imports, so scripts/test-holds.mjs
// can exercise them directly. The queries below take the Neon sql
// client and are server only.

export const HOLD_DAYS = 14;
export const MIN_BLOCK_CLAIMS = 3;

// A fresh invite token: 24 url safe characters. The token is the
// crew's key to the block, so it is random, not guessable, and it
// is only ever shown to the crew that holds it.
export function makeHoldToken() {
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return Buffer.from(bin, "binary").toString("base64url");
}

// Active means not released and not yet expired. Works on rows from
// the holds table and on plain objects with the same fields, which
// is what the unit tests feed it.
export function isHoldActive(hold, now = Date.now()) {
  if (!hold) return false;
  if (hold.released_at) return false;
  return new Date(hold.expires_at).getTime() > now;
}

// Whole days left, rounded up, so a hold in its last hour still
// reads as its last day, never as zero days while it still runs.
export function holdDaysLeft(hold, now = Date.now()) {
  const ms = new Date(hold.expires_at).getTime() - now;
  return Math.max(0, Math.ceil(ms / 86400000));
}

// The pure eligibility rule for starting a hold. The route maps the
// reason onto friendly copy; the rule itself stays words free.
// Order matters: an active hold is reported first, because "your
// block is already held" is the answer a resident needs most.
export function holdEligibility({ realClaimCount, creatorOwnsOne, hasActiveHold }) {
  if (hasActiveHold) return { ok: false, reason: "active" };
  if (!creatorOwnsOne) return { ok: false, reason: "not-owner" };
  if (realClaimCount < MIN_BLOCK_CLAIMS) return { ok: false, reason: "too-few" };
  return { ok: true, reason: null };
}

// The open plots of a block: its plots minus the taken ones. Taken
// means a seeded founding cast resident or a saved real claim; the
// caller builds that set from the village data and the register.
export function openPlotIds(block, takenPlotIds) {
  const taken = takenPlotIds instanceof Set ? takenPlotIds : new Set(takenPlotIds);
  return block.plotIds.filter((id) => !taken.has(id));
}

// The invite path for a hold, relative so each surface can put its
// own origin in front of it, the way the plot and neighbour links
// already work. The block param tells the village which block the
// friend is headed for; the token is the key.
export function invitePathFor(blockId, token) {
  return `/?block=${encodeURIComponent(blockId)}&invite=${encodeURIComponent(token)}`;
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.

export async function getActiveHold(sql, blockId) {
  const rows = await sql`
    SELECT id, block_id, lead_email, crew_name, token, created_at, expires_at, released_at
    FROM holds
    WHERE block_id = ${blockId} AND released_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1
  `;
  return rows[0] || null;
}

// The public list: no lead email, no token, ever. The map and the
// block panels read crew name, end time, and (once the caller works
// out which plots are still open) the held plots.
export async function listActiveHolds(sql) {
  return sql`
    SELECT id, block_id, crew_name, created_at, expires_at
    FROM holds
    WHERE released_at IS NULL AND expires_at > now()
    ORDER BY created_at ASC
  `;
}
