// Consents: what a resident said yes or no to, in the register.
//
// The rule this module exists to keep: the claim email is
// identity, never consent. Having someone's email because they
// claimed a home is not permission to send them the village
// paper. The Gazette is asked for, out loud, in the welcome
// letter, and the answer is recorded here.
//
// One row per resident per kind. This build writes one kind,
// 'gazette'; the shape leaves room for a 'society' kind later
// without a second table or a second set of rules.
//
// The status words, and what they mean:
// - 'asked': the welcome letter carried the ask and its one
//   tap link. No answer yet. This is a record that we asked,
//   not a yes: asked residents get no Gazette.
// - 'opted_in': they tapped yes. The Gazette goes to them.
// - 'opted_out': they tapped stop, from the welcome's paper or
//   from a roundup letter. The Gazette stops, and so does the
//   weekly roundup. An opt-out is never reset by a later
//   letter: a second welcome (a second home) re-uses the row
//   and leaves the status alone.
//
// The token is the credential on the one tap links, the same
// trust pattern as the gift reveal links: unguessable, unique,
// and the link itself is the key. No login, no form, no email
// field. Tokens never appear in any public shape; they travel
// only inside letters addressed to the resident themselves.
//
// The pure rules (token shape, transitions, digest standing)
// sit at the top and are unit tested by
// scripts/test-consents.mjs. The register reads and writes
// take the Neon sql client from lib/db.js, the way
// lib/handles.js carries its own queries.

import { randomBytes } from "node:crypto";

export const CONSENT_KINDS = ["gazette"];
export const CONSENT_STATUSES = ["asked", "opted_in", "opted_out"];

// 24 random bytes as base64url: 32 characters, no padding, no
// characters a URL needs escaped. The shape rule below is the
// floor the brief sets (url safe, at least 24 characters); a
// token that does not match it is not one of ours.
export function makeConsentToken() {
  return randomBytes(24).toString("base64url");
}

export function consentTokenShapeOk(token) {
  return typeof token === "string" && /^[A-Za-z0-9_-]{24,}$/.test(token);
}

export function normalizeConsentEmail(email) {
  return String(email || "").trim().toLowerCase();
}

// Where a status goes when something happens to a row.
// - 'ask' is the welcome letter being written: a fresh row is
//   born 'asked', and an existing row is left exactly as it
//   stands. An opt-in is not downgraded by being asked again,
//   and an opt-out is never reset by a new welcome.
// - 'in' is the resident's own tap on the yes link: it lands
//   on opted_in from anywhere, and tapping it twice changes
//   nothing the second time.
// - 'out' is the resident's own tap on a stop link: it lands
//   on opted_out from anywhere, and it sticks the same way.
export function consentTransition(currentStatus, action) {
  if (action === "in") return "opted_in";
  if (action === "out") return "opted_out";
  if (action === "ask") return currentStatus || "asked";
  return currentStatus || "asked";
}

// Whether the weekly roundup may go to an owner. The roundup
// is service mail about their own home, so no row at all still
// gets it (with the way out in the letter), and so does an
// asked or opted in owner. Only an opt-out stops it: the stop
// link in the roundup writes that same row.
export function digestEligible(consentRow) {
  if (!consentRow) return true;
  return consentRow.status !== "opted_out";
}

// Whether the Gazette may go to a resident, when the paper
// exists: only a recorded yes is a yes. Asked is not yes, and
// no row is not yes.
export function gazetteEligible(consentRow) {
  return Boolean(consentRow) && consentRow.status === "opted_in";
}

// ----------------------------------------------------------------
// The register. Each helper takes the sql client, like the
// digest queries in lib/mail.js.

export async function getConsentByEmail(sql, email, kind = "gazette") {
  const rows = await sql`
    SELECT id, email, kind, status, token, source, created_at, updated_at
    FROM consents
    WHERE email = ${normalizeConsentEmail(email)} AND kind = ${kind}
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function getConsentByToken(sql, token) {
  if (!consentTokenShapeOk(token)) return null;
  const rows = await sql`
    SELECT id, email, kind, status, token, source, created_at, updated_at
    FROM consents
    WHERE token = ${token}
    LIMIT 1
  `;
  return rows[0] || null;
}

// Every consent row, for the digest to read standings in one
// pass. Rows are few (one per resident per kind) by design.
export async function listConsents(sql) {
  return sql`
    SELECT id, email, kind, status, token, source, created_at, updated_at
    FROM consents
    ORDER BY id ASC
  `;
}

// Make sure a resident has a row with a live token, born
// 'asked', and return it. An existing row is returned as it
// stands: the ask never rewrites a status (see the transition
// rules above), so an opt-out survives every later welcome.
// The insert races safely on the (email, kind) index: two
// welcomes at once both read the one row that landed.
export async function ensureConsentAsked(sql, { email, kind = "gazette", source = null } = {}) {
  const clean = normalizeConsentEmail(email);
  if (!clean) return null;
  const existing = await getConsentByEmail(sql, clean, kind);
  if (existing) return existing;
  const token = makeConsentToken();
  const rows = await sql`
    INSERT INTO consents (email, kind, status, token, source)
    VALUES (${clean}, ${kind}, 'asked', ${token}, ${source})
    ON CONFLICT (email, kind) DO NOTHING
    RETURNING id, email, kind, status, token, source, created_at, updated_at
  `;
  if (rows[0]) return rows[0];
  return getConsentByEmail(sql, clean, kind);
}

// Record a resident's tap ('in' or 'out') against the row its
// token names. Returns the row as it stands after the tap, or
// null when the token is not one of ours. A repeated tap is a
// no-op write: the status is already where the tap points.
export async function recordConsentDecision(sql, { token, action } = {}) {
  const row = await getConsentByToken(sql, token);
  if (!row) return null;
  const next = consentTransition(row.status, action);
  if (next === row.status) return row;
  const rows = await sql`
    UPDATE consents
    SET status = ${next}, updated_at = now()
    WHERE id = ${row.id}
    RETURNING id, email, kind, status, token, source, created_at, updated_at
  `;
  return rows[0] || { ...row, status: next };
}

// The Gazette list, as a number: how many residents have said
// yes. Read the way the giveaway count is read, one number,
// no names.
export async function countOptIns(sql, kind = "gazette") {
  const rows = await sql`
    SELECT count(*)::int AS n
    FROM consents
    WHERE kind = ${kind} AND status = 'opted_in'
  `;
  return Number(rows[0]?.n || 0);
}
