// The handle: a resident's name on the door.
//
// Every resident can share their home with a short name instead
// of a plot id: feltville.com/myles, and /p/myles too. The handle
// belongs to the PERSON, keyed to the claim email, one per
// resident, and it lands on their main home (lib/mainHome.js:
// their flagged claim, or their earliest live claim when they
// hold more than one). The /p/<plotId> address always keeps
// working; the handle is a second door, never a replacement.
//
// The rules, as ruled (handle-spec.md):
// - Part of the $5 level, "Make yourself at home". Prestige
//   includes it through the full set. The gate reads the stored
//   tier_price on the resident's claims, the same source the link
//   bundle reads: a resident whose claims reach the $5 level can
//   hold a handle. The gate doubles as the anti-squat wall.
// - First come, first served, unique. The founding giveaway is
//   the start gun: claim your home, claim your name.
// - Format: lowercase letters, numbers, and hyphens, 3 to 20
//   characters, starting and ending with a letter or a number.
// - Guards: the sign civility filter (publishedTextIssue, the
//   same one the signs pass through) and a reserved list: site
//   words, route names, the ten Prestige property names, and
//   every street name, in both their hyphenated and squashed
//   spellings.
// - A changed handle keeps its old spelling as a redirect alias,
//   so a link shared last year still lands on the home. An alias
//   stays taken: nobody else can claim a name that still points
//   at somebody's home.
// - Real claims only. The seeded founding cast never holds
//   handles: cast residents live in code, never in the register,
//   so no handle row can ever point at one.
//
// The pure rules at the top import only the village data and the
// filter, so scripts/test-handles.mjs can exercise them directly.
// The queries below take the Neon sql client and are server only.

import { PRESTIGE_DEFS, ZONES, publishedTextIssue } from "./village.js";
import { mainClaimOf } from "./mainHome.js";

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
// The $5 level line, read off a claim's stored tier_price. A
// claim at $5 and up carries the full set in its price; a cheaper
// claim reaches the level through the $4 upgrade, which stores 5;
// a gift claim stores the gift's price, at least $5; a giveaway
// claim stores the home's own price, so a giveaway resident of a
// $5 home is at the level and a giveaway resident of a $1 home is
// not, exactly the level their home carries.
export const HANDLE_LEVEL_PRICE = 5;

export const HANDLE_TAKEN_COPY = "That name is taken. Somebody got there first. Try another spelling.";
export const HANDLE_LEVEL_COPY =
  "The name on the door comes with Make yourself at home, the $5 level. Claim a home at that level and the name is yours to pick.";

// What a visitor types, made comparable: handles are lowercase,
// and stray spaces at the edges never matter.
export function normalizeHandleInput(input) {
  return String(input || "").trim().toLowerCase();
}

// The format rules alone, on an already normalized handle.
// Returns null when the shape is fine, or a short reason the
// route maps onto plain copy.
export function handleFormatIssue(handle) {
  const h = String(handle || "");
  if (h.length < HANDLE_MIN) return "too-short";
  if (h.length > HANDLE_MAX) return "too-long";
  if (!/^[a-z0-9-]+$/.test(h)) return "bad-chars";
  if (!/^[a-z0-9]/.test(h) || !/[a-z0-9]$/.test(h)) return "edge-hyphen";
  return null;
}

// A display name (a Prestige property, a street) in the two
// spellings a handle could take: hyphenated words, and squashed
// together. "The Mayor's House" becomes "the-mayors-house" and
// "themayorshouse"; both are reserved, so neither spelling can
// be claimed by a resident.
export function nameSpellings(name) {
  const base = String(name || "")
    .toLowerCase()
    .replace(/['’]/g, "");
  const hyphenated = base.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const squashed = base.replace(/[^a-z0-9]+/g, "");
  return [hyphenated, squashed].filter(Boolean);
}

const RESERVED_BASE = [
  // Site and official sounding words.
  "admin",
  "support",
  "feltville",
  "official",
  "staff",
  "team",
  "help",
  "hello",
  "mayor",
  // Route names: the village's own doors, so a handle can never
  // shadow a page.
  "p",
  "gift",
  "api",
  "privacy",
  "terms",
  "build",
  "about",
  "village",
  "map",
  "census",
  "directory",
  "consent",
  "crew",
  "party",
  // Geography: the village's own places, so no one resident can
  // own a whole district's name.
  "harbour",
  "downtown",
  "suburbs",
  "farms",
  "forest",
  "overlooks",
  "barstow",
  "boardwalk",
  "maple",
  // Village words: the names of the town's own things, locked up
  // 2026-12-07 on Myles's ruling so squatters cannot take the
  // words the village itself runs on.
  "guestbook",
  "stitches",
  "society",
  "gazette",
  "workshop",
  "deed",
  "founder",
  "neighbor",
];

function buildReserved() {
  const set = new Set(RESERVED_BASE);
  for (const def of PRESTIGE_DEFS) {
    for (const s of nameSpellings(def.name)) set.add(s);
  }
  for (const zone of ZONES) {
    for (const street of zone.streets) {
      for (const s of nameSpellings(street)) set.add(s);
    }
  }
  return set;
}

export const RESERVED_HANDLES = buildReserved();

export function isReservedHandle(handle) {
  return RESERVED_HANDLES.has(String(handle || ""));
}

const FORMAT_COPY = {
  "too-short": `A name is at least ${HANDLE_MIN} letters long.`,
  "too-long": `A name is at most ${HANDLE_MAX} letters long.`,
  "bad-chars": "A name is small letters, numbers, and hyphens only.",
  "edge-hyphen": "A name starts and ends with a letter or a number.",
};

// Every check a fresh handle must pass before the register is
// even asked: format, the reserved list, and the civility filter,
// the same one the signs pass through. Returns { ok, handle } or
// { ok: false, reason, error } with plain copy for the resident.
export function handleIssue(input) {
  const handle = normalizeHandleInput(input);
  const format = handleFormatIssue(handle);
  if (format) return { ok: false, reason: format, error: FORMAT_COPY[format] };
  if (isReservedHandle(handle)) {
    return { ok: false, reason: "reserved", error: "That name belongs to the village itself. Pick your own." };
  }
  if (publishedTextIssue(handle)) {
    return {
      ok: false,
      reason: "civility",
      error: "The village sign painter cannot paint that name. Try another way of writing it.",
    };
  }
  return { ok: true, handle };
}

// The level gate, read off stored claims: a resident is at the
// handle level when any claim under their email was stored at
// the $5 tier price or above. One claim is the common case; the
// any-claim reading covers a resident whose second home reached
// the level their first one did not.
export function handleEligibleForClaim(claim) {
  return Boolean(claim) && Number(claim.tier_price) >= HANDLE_LEVEL_PRICE;
}

export function handleEligibleForClaims(claims) {
  return (Array.isArray(claims) ? claims : []).some(handleEligibleForClaim);
}

// Who a handle points at, decided from the two register lookups:
// the current handles first, then the aliases. A current hit
// lands on that resident's home. An alias hit names the resident
// too, and the caller redirects to their current handle, so the
// old spelling keeps working forever. Neither hit is no handle.
export function resolveHandleDecision({ current = null, alias = null } = {}) {
  if (current && current.email) {
    return { type: "current", email: current.email, handle: current.handle };
  }
  if (alias && alias.email) {
    return { type: "alias", email: alias.email, handle: null, alias: alias.alias };
  }
  return { type: "none", email: null, handle: null };
}

// Is this name free for this resident to take? A name is taken
// when it is somebody else's current handle or somebody else's
// alias. Your own current handle and your own aliases are yours
// already: taking your own old name back is a change, not a
// clash.
export function handleTakenCheck({ current = null, alias = null, email } = {}) {
  const me = String(email || "").trim().toLowerCase();
  if (current && current.email && String(current.email).toLowerCase() !== me) {
    return { taken: true, by: "current" };
  }
  if (alias && alias.email && String(alias.email).toLowerCase() !== me) {
    return { taken: true, by: "alias" };
  }
  return { taken: false, by: null };
}

// What a handle change must write: the new current handle, and
// the old one kept as an alias when it differs. A first handle
// writes no alias; a change to the same name writes nothing.
export function handleChangePlan({ existing = null, next } = {}) {
  const previous = existing ? String(existing.handle || "") : "";
  if (!next || next === previous) return { set: null, alias: null };
  return { set: next, alias: previous || null };
}

// ----------------------------------------------------------------
// Register queries. These take the Neon sql client from lib/db.js.
// The handles table is keyed by email (one handle per resident);
// the aliases table keeps every old spelling pointing at its
// resident. Uniqueness lives in the database: handles.handle is
// unique, handle_aliases.alias is a primary key, and a name can
// sit in only one of the two for one resident at a time because
// the write path checks both before it writes and the unique
// indexes catch the race.

export async function getHandleForEmail(sql, email) {
  const rows = await sql`
    SELECT email, handle
    FROM handles
    WHERE email = ${email}
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function getHandleRow(sql, handle) {
  const rows = await sql`
    SELECT email, handle
    FROM handles
    WHERE handle = ${handle}
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function getAliasRow(sql, alias) {
  const rows = await sql`
    SELECT alias, email
    FROM handle_aliases
    WHERE alias = ${alias}
    LIMIT 1
  `;
  return rows[0] || null;
}

// Both lookups for one name, shaped for resolveHandleDecision
// and handleTakenCheck.
export async function lookupHandle(sql, handle) {
  const [current, alias] = await Promise.all([getHandleRow(sql, handle), getAliasRow(sql, handle)]);
  return { current, alias };
}

// Every claim under one email, oldest first: the level gate reads
// their stored tier prices, and the main home rule
// (lib/mainHome.js) reads the flag and the payment state, so
// the rows carry both.
export async function getClaimsForEmail(sql, email) {
  return sql`
    SELECT id, plot_id, tier_price, giveaway, is_main, payment_status, created_at
    FROM claims
    WHERE email = ${email}
    ORDER BY created_at ASC, id ASC
  `;
}

export async function getEarliestClaimForEmail(sql, email) {
  const rows = await getClaimsForEmail(sql, email);
  return rows[0] || null;
}

// The home a handle lands on: the resident's main home, by the
// one rule (lib/mainHome.js). The flagged claim wins; with no
// flag, the earliest live claim, so a handle never lands on a
// home its resident has let go of.
export async function plotIdForHandleEmail(sql, email) {
  const rows = await getClaimsForEmail(sql, email);
  const main = mainClaimOf(rows);
  return main ? main.plot_id : null;
}

// Resolve a name all the way to a home: the decision (current,
// alias, or none), the resident's current handle when the name
// was an alias, and the plot the handle lands on.
export async function resolveHandle(sql, name) {
  const handle = normalizeHandleInput(name);
  const { current, alias } = await lookupHandle(sql, handle);
  const decision = resolveHandleDecision({ current, alias });
  if (decision.type === "none") return { ...decision, plotId: null };
  const [plotId, currentRow] = await Promise.all([
    plotIdForHandleEmail(sql, decision.email),
    decision.type === "alias" ? getHandleForEmail(sql, decision.email) : Promise.resolve(current),
  ]);
  return {
    ...decision,
    handle: currentRow ? currentRow.handle : decision.handle,
    plotId,
  };
}

// Write a handle change: the alias first (so the old name never
// stops pointing anywhere), then the current handle. Taking back
// one of your own aliases retires that alias row: the name is
// current again, not a redirect. A unique violation anywhere in
// here means a racer took the name between the check and the
// write; the caller catches it, looks again, and answers taken.
export async function applyHandleChange(sql, { email, plan }) {
  if (!plan || !plan.set) return null;
  if (plan.alias) {
    await sql`
      INSERT INTO handle_aliases (alias, email)
      VALUES (${plan.alias}, ${email})
      ON CONFLICT (alias) DO NOTHING
    `;
  }
  await sql`
    DELETE FROM handle_aliases
    WHERE alias = ${plan.set} AND email = ${email}
  `;
  const rows = await sql`
    INSERT INTO handles (email, handle)
    VALUES (${email}, ${plan.set})
    ON CONFLICT (email) DO UPDATE
      SET handle = EXCLUDED.handle, updated_at = now()
    RETURNING email, handle
  `;
  return rows[0] || null;
}

// Every handle in the register, for surfaces that show many
// residents at once (the claims list, the stitch signatures).
// Handles are public by design; emails ride along only so the
// caller can join them server side, and never reach a response.
export async function listHandles(sql) {
  return sql`
    SELECT email, handle
    FROM handles
  `;
}

// Handles keyed by plot id, through each plot's claim: the join
// the stitch lists need, since a stitch carries its author's
// plot, not their email.
export async function handlesByPlotId(sql) {
  const rows = await sql`
    SELECT c.plot_id AS plot_id, h.handle AS handle
    FROM claims c
    JOIN handles h ON h.email = c.email
  `;
  const out = new Map();
  for (const r of rows) out.set(r.plot_id, r.handle);
  return out;
}
