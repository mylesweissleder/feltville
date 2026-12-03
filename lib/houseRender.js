// Your own house: a house a resident loves, felted by the
// workshop and stood on their plot.
//
// The puppet pipeline, pointed at a house. A resident at the
// $5 level ("Make yourself at home", the same level the sign
// and the handle read) uploads a photo of a house; the workshop
// felts it through the same render provider as the puppets
// (lib/renderProvider.js); the resident approves the proof; and
// the felted house stands on their plot in the home scene and
// on the share card, ahead of the dealt house. A Prestige home
// is out of this entirely: its vignette stays, the way the
// house picks panel stays away from Prestige plots.
//
// The discipline mirrors the puppets at every joint:
// - The gate is the claim email, checked against the plot's
//   live claim (ownerGateCheck in lib/guestbook.js), plus the
//   level read off stored claims: any live claim under the
//   owner's email at tier_price 5 or above (lib/handles.js
//   reads the same line for the name on the door).
// - The proof read is public by id and carries the felted
//   house and its status only. The original photo and the
//   owner's email never ride a public shape, and the public
//   query selects only the columns the shape carries.
// - Proofs are capped per plot: three felt houses to look at,
//   counted the way the full level counts its puppet remakes.
//   A failed generation never counts, so an outage cannot
//   spend a resident's proofs.
// - A per connection hourly throttle keeps the endpoint from
//   being farmed, in the spirit of lib/renderCaps.js.
//
// The pure rules at the top import only pure modules, so
// scripts/test-house-renders.mjs can exercise them directly.
// The queries below take the Neon sql client and are server
// only, the settle module's pattern.

import { dwellingKind } from "./dwelling.js";
import { claimOccupiesHome } from "./claimCaps.js";

// The $5 level line, read off stored claims exactly as the
// handle gate reads it.
export const HOUSE_RENDER_LEVEL_PRICE = 5;

// Three proofs per plot: the first make and two more looks,
// the full level's remake count pointed at a house. A fourth
// proof is refused with a plain line.
export const HOUSE_PROOF_LIMIT = 3;

// The farming backstop: house makes started from one
// connection in an hour. The puppet previews run at ten an
// hour from one connection (lib/renderCaps.js); the house
// maker runs at the same pace.
export const HOUSE_RENDER_IP_LIMIT = 10;

export const HOUSE_LEVEL_COPY =
  "Your own house comes with Make yourself at home, the $5 level. This home is not at that level.";
export const HOUSE_PRESTIGE_COPY =
  "A Prestige home wears its own vignette, so the house maker sits this one out.";
export const HOUSE_PROOF_WAITING_COPY =
  "A proof is already waiting on this home. Decide on that one first.";
export const HOUSE_PROOF_CAP_COPY =
  "This home has had its three house proofs. The village house is still yours, in your own colors.";

// Is this claim at the house maker's level, on its own stored
// tier price? Prestige claims store 100 and up, so they read
// at the level like any $5 claim.
export function claimAtHouseLevel(claim) {
  return Boolean(claim) && Number(claim.tier_price) >= HOUSE_RENDER_LEVEL_PRICE;
}

// The level gate over every claim under one email: any claim
// that still holds its home and sits at the level opens the
// house maker. A released claim holds nothing, so its tier
// price buys nothing either.
export function houseLevelOk(claims) {
  if (!Array.isArray(claims)) return false;
  return claims.some((c) => claimOccupiesHome(c) && claimAtHouseLevel(c));
}

// The one gate the house routes run, as a pure decision so
// the suite can hold it: the plot is not a Prestige property,
// a live claim holds it, the email owns that claim, and the
// owner stands at the $5 level on some live claim of theirs.
// Reasons map onto plain copy in the routes.
export function houseGateDecision({ plot = null, claim = null, email = "", claims = [] } = {}) {
  if (!plot) return { ok: false, reason: "no-plot" };
  if (plot.prestige) return { ok: false, reason: "prestige" };
  if (!claim || !claimOccupiesHome(claim)) return { ok: false, reason: "no-claim" };
  const owner = String(claim.email || "").trim().toLowerCase();
  const given = String(email || "").trim().toLowerCase();
  if (!owner || !given || owner !== given) return { ok: false, reason: "not-owner" };
  if (!houseLevelOk(claims)) return { ok: false, reason: "level" };
  return { ok: true, reason: null };
}

// Proofs a plot has had: the attempts counters of its house
// render rows, added up. attempts climbs only when a proof is
// actually made (a generation that lands at proof_ready), so
// a row still queued, or one whose make failed, adds nothing.
export function proofsUsedOf(rows) {
  if (!Array.isArray(rows)) return 0;
  return rows.reduce((n, r) => n + (Number(r?.attempts) || 0), 0);
}

// May this plot have one more proof made? The cap binds the
// next make, whether it is a first photo or a try again.
export function proofCapDecision({ proofsUsed, limit = HOUSE_PROOF_LIMIT } = {}) {
  const used = Number(proofsUsed) || 0;
  if (used >= limit) return { allow: false, proofsUsed: used, proofsLeft: 0 };
  return { allow: true, proofsUsed: used, proofsLeft: limit - used };
}

// The per connection backstop, the preview cap's shape: a
// count at or over the limit refuses the make before any
// provider spend. No address to count means the backstop
// stays silent, as it does for the puppets.
export function houseIpDecision({ ipCount, limit = HOUSE_RENDER_IP_LIMIT } = {}) {
  if (ipCount === null || ipCount === undefined) return { allow: true };
  return Number(ipCount) >= limit ? { allow: false } : { allow: true };
}

// A render id read strictly, the proof view's rule: a positive
// whole number or nothing.
export function houseRenderIdFromParam(raw) {
  if (raw === null || raw === undefined) return null;
  const n = Number(String(raw).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

// The public shape of one house render, picked field by field
// from the register row: the felted house and where it stands.
// The row also carries the owner's email and the original
// photo; neither is copied, ever. This is the shape the proof
// read answers with, and the query behind it selects only
// these columns.
export function publicHouseProofOf(row) {
  if (!row || typeof row !== "object") return null;
  const id = houseRenderIdFromParam(row.id);
  if (!id) return null;
  return {
    id,
    status: typeof row.status === "string" ? row.status : "",
    result_data: row.result_data || null,
  };
}

// The owner's own shape of one house render: the proof, its
// standing, and the workshop trail (attempts, the failure
// reason, the generation checkpoint). The photo and the email
// stay off this shape too; the owner reads their proof, never
// the register's private columns.
export function ownerHouseRenderOf(row) {
  if (!row || typeof row !== "object") return null;
  const id = houseRenderIdFromParam(row.id);
  if (!id) return null;
  return {
    id,
    plot_id: typeof row.plot_id === "string" ? row.plot_id : "",
    status: typeof row.status === "string" ? row.status : "",
    result_data: row.result_data || null,
    attempts: Number(row.attempts) || 0,
    provider_error: row.provider_error || null,
    gen_step: row.gen_step || null,
    updated_at: row.updated_at || null,
  };
}

// What the settling in panel shows for a house render, from
// its status, the proof view's named states pointed at a
// house:
// - "proof": a proof is waiting; show the house with the use
//   it and try again controls.
// - "live": this felted house stands on the plot now.
// - "approved": a proof the resident said yes to, not
//   standing (they reverted to the village house, or a newer
//   house took its place).
// - "waiting": the workshop still holds it (queued, or being
//   made again after a try again).
// - "missing": no house render at all.
export function houseProofViewState(render) {
  if (!render) return "missing";
  switch (render.status) {
    case "proof_ready":
      return "proof";
    case "live":
      return "live";
    case "approved":
      return "approved";
    default:
      return "waiting";
  }
}

// The dwelling a surface should draw for one plot, with the
// puppetized house in its place at the front of the line:
//
//   a Prestige property   its vignette, always ("prestige")
//   a live house render   the resident's own felted house
//                         ("custom"), ahead of everything else
//   settled in            the dealt house with the resident's
//                         picks ("house", lib/dwelling.js)
//   claimed, not settled  the felt tent ("tent")
//   no resident           bare land ("bare")
//
// houseImageUrl is the live house render's picture as the read
// paths resolved it (the claims list and the share resolver
// carry it the way they carry puppet_image_url); only a live
// render's image ever rides it, so its presence is the whole
// custom test. A custom house stands even before the resident
// settles in any other way: they made a house, so the house
// stands, and the tent's turn never comes.
export function displayHouse({ prestige = false, resident = null, houseImageUrl = null } = {}) {
  if (!resident) return "bare";
  if (prestige) return "prestige";
  if (typeof houseImageUrl === "string" && houseImageUrl) return "custom";
  return dwellingKind({ prestige: false, resident });
}

// ----------------------------------------------------------------
// Register queries. Each takes the Neon sql client from
// lib/db.js. Emails are matched lowered, the register's habit.

// Every claim under one email, oldest first, for the level
// gate: the rows carry their tier price and payment state, so
// houseLevelOk can read the live ones.
export async function getClaimsForHouseGate(sql, email) {
  return sql`
    SELECT id, plot_id, tier_price, payment_status, created_at
    FROM claims
    WHERE lower(email) = ${String(email || "").trim().toLowerCase()}
    ORDER BY created_at ASC, id ASC
  `;
}

// Every house render row for one plot, newest first: the
// panel's state, the proof count, and the standing house all
// read off this one list.
export async function getHouseRendersForPlot(sql, plotId) {
  return sql`
    SELECT id, plot_id, status, result_data, attempts, provider_error, gen_step, created_at, updated_at
    FROM house_renders
    WHERE plot_id = ${plotId}
    ORDER BY created_at DESC, id DESC
  `;
}

// The standing house for one plot: the live row's picture, or
// null. At most one row per plot is live (the approve route
// retires the old one as the new one stands), and the newest
// wins if the register ever disagrees with itself.
export async function getLiveHouseImage(sql, plotId) {
  const rows = await sql`
    SELECT result_data
    FROM house_renders
    WHERE plot_id = ${plotId} AND status = 'live'
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  return rows[0]?.result_data || null;
}

// The standing houses for the whole village in one read, for
// the claims list: a map of plot id to the live row's
// picture. Decoration only, like the house picks join: a
// hiccup here never takes the register down.
export async function getLiveHouseImagesByPlot(sql) {
  const rows = await sql`
    SELECT plot_id, result_data, created_at, id
    FROM house_renders
    WHERE status = 'live'
    ORDER BY created_at ASC, id ASC
  `;
  const byPlot = new Map();
  for (const r of rows) {
    if (r.result_data) byPlot.set(r.plot_id, r.result_data);
  }
  return byPlot;
}

// One house render row by id, with its owner's email: the
// approve route's gate reads the email here and nowhere else;
// it never rides a response shape.
export async function getHouseRenderRow(sql, id) {
  const rows = await sql`
    SELECT id, plot_id, email, photo_data, status, result_data, attempts, provider_error, gen_step, created_at, updated_at
    FROM house_renders
    WHERE id = ${id}
    LIMIT 1
  `;
  return rows[0] || null;
}

// House makes started from one connection in the last hour,
// for the farming backstop. Rows count at creation: the make
// starts inside the create request, so a created row is a
// started make.
export async function countHouseRendersFromIp(sql, sourceIp) {
  const rows = await sql`
    SELECT count(*)::int AS n FROM house_renders
    WHERE source_ip = ${sourceIp}
      AND created_at > now() - interval '1 hour'
  `;
  return rows[0]?.n || 0;
}
