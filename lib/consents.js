// Consents: what a resident said yes or no to, in the register.
//
// The rule this module exists to keep: the claim email is
// identity, never consent. Having someone's email because they
// claimed a home is not permission to send them the village
// paper. The Gazette is asked for, out loud, in the welcome
// letter, and the answer is recorded here.
//
// One row per resident per kind. Three kinds are written:
// 'gazette', the village paper, asked for in the welcome
// letter; 'giveaway_alert', the doorbell list, a one shot
// ask at the builder proof ("we email you the morning doors
// open") for the founding giveaway; and 'society', the
// Feltville Society interest list, asked for in the welcome
// letter and on the landing page. A society yes is interest
// only: it starts no membership and charges nothing, and the
// paid Society is considered only when the list is long and
// the Gazette is running. Kinds are independent: an answer
// on one kind never touches the standing of another, because
// every read and write names its kind.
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

export const CONSENT_KINDS = ["gazette", "giveaway_alert", "society"];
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

// Whether a resident stands on the Society interest list:
// the same rule as the paper. Only a recorded yes is a yes.
// Being on the list is interest only; it enrolls nobody and
// charges nothing, and the admin count reads the same rows.
export function societyListed(consentRow) {
  return Boolean(consentRow) && consentRow.kind === "society" && consentRow.status === "opted_in";
}

// The public shape of a by-email consent read: just the
// status word, or null when there is no row. It exists for
// the requester's own standing (the Society ask reads it to
// know it has already been answered), so it carries nothing
// else: no token, no source, no dates, and never another
// kind's business beyond the one named in the read.
export function publicConsentStatus(row) {
  return { status: row && CONSENT_STATUSES.includes(row.status) ? row.status : null };
}

// Whether one giveaway alert is still owed to this row. The
// doorbell list is a one shot: a yes is owed exactly one
// email, on the morning the giveaway opens, and the sent
// marker on the row (alert_sent_at) is what makes it exactly
// one. Asked is not a yes, an opt-out is never mailed, a row
// for another kind is never this list's business, and a row
// already marked sent is never mailed twice.
export function giveawayAlertDue(consentRow) {
  return (
    Boolean(consentRow) &&
    consentRow.kind === "giveaway_alert" &&
    consentRow.status === "opted_in" &&
    !consentRow.alert_sent_at
  );
}

// The doorbell list at a glance, from its rows: how many said
// yes (listed), how many of those were already mailed
// (alreadyMailed), and how many a send run still owes
// (due = listed - alreadyMailed). The send route answers
// these same words, so the run and the rule can be checked
// against each other.
export function giveawayAlertStanding(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter(
    (r) => r && r.kind === "giveaway_alert" && r.status === "opted_in"
  );
  const alreadyMailed = list.filter((r) => r.alert_sent_at).length;
  return { listed: list.length, alreadyMailed, due: list.length - alreadyMailed };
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

// Record a yes given in person, where the credential was
// checked by the caller rather than carried by a token: the
// builder's doorbell tap, where the render id and its email
// were matched against the renders register before this is
// called (app/api/giveaway/alert), and the Society list tap
// on the landing page and the deed, where a plain email is
// the whole credential because a yes is only interest
// (POST /api/consent). The row is readied the
// usual way (born 'asked' with its token, so the letter's
// one tap stop link has a row to land on), then the yes
// lands through the same transition a token tap takes: from
// anywhere, and a second yes changes nothing.
export async function recordConsentOptIn(sql, { email, kind = "gazette", source = null } = {}) {
  const row = await ensureConsentAsked(sql, { email, kind, source });
  if (!row) return null;
  if (row.status === "opted_in") return row;
  const next = consentTransition(row.status, "in");
  const rows = await sql`
    UPDATE consents
    SET status = ${next}, updated_at = now()
    WHERE id = ${row.id}
    RETURNING id, email, kind, status, token, source, created_at, updated_at
  `;
  return rows[0] || { ...row, status: next };
}

// Every opted in row for one kind, oldest first, with the
// alert sent marker the doorbell run reads and writes.
export async function listOptIns(sql, kind) {
  return sql`
    SELECT id, email, kind, status, token, source, alert_sent_at, created_at, updated_at
    FROM consents
    WHERE kind = ${kind} AND status = 'opted_in'
    ORDER BY id ASC
  `;
}

// Mark one doorbell row mailed. The guarded update is the
// once only rule at the register: it lands only on a row
// whose marker is still empty, so a send run racing itself,
// or a second run after the first, can never mark (or mail)
// the same yes twice. Returns true when this call set it.
export async function markGiveawayAlertSent(sql, id) {
  const rows = await sql`
    UPDATE consents
    SET alert_sent_at = now(), updated_at = now()
    WHERE id = ${id} AND alert_sent_at IS NULL
    RETURNING id
  `;
  return rows.length > 0;
}

// One list, as a number: how many residents have said yes
// to a kind. Read the way the giveaway count is read, one
// number, no names. The Gazette, the doorbell list, and the
// Society list are all counted through here.
export async function countOptIns(sql, kind = "gazette") {
  const rows = await sql`
    SELECT count(*)::int AS n
    FROM consents
    WHERE kind = ${kind} AND status = 'opted_in'
  `;
  return Number(rows[0]?.n || 0);
}
