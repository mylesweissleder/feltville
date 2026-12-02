// Crew Shots: one group portrait of a crew of resident
// puppets, standing together in Feltville.
//
// A Crew Shot is ordered by one resident for a flat $10 and
// made from the members' finished puppets, so everyone looks
// like themselves. It rides the same discipline as the single
// puppet pipeline (lib/renderProvider.js, app/api/renders):
// generation is automated first, the proof lands in front of
// the orderer, and only the orderer's approval moves it on.
// Two remakes are included; past that, the last proof stands.
//
// The pure rules sit at the top and are unit tested by
// scripts/test-crew.mjs. The register reads and writes below
// take the Neon sql client from lib/db.js, the way
// lib/payments.js carries its own queries. This module never
// imports the database layer, so the client bundle can use
// the rules and the copy without pulling the register in.
//
// Payments: a crew order is born 'awaiting', the same word a
// claim is born with, and the order panel runs the claim
// panel's honest two steps (pay at Stripe with the $10 link,
// then save the order here). The Stripe webhook matcher in
// lib/payments.js matches claims only and never sees a crew
// order, so a crew order's payment state stays 'awaiting' in
// v1 and is read by a human in the admin queue listing. The
// machine never guesses with someone's picture either.

import { BLOCKS, BLOCK_BY_PLOT, PLOT_BY_ID, RESIDENT_BY_PLOT } from "./village.js";
import { checkoutUrlFor } from "./checkout.js";
import { claimOccupiesHome } from "./claimCaps.js";

// ----------------------------------------------------------------
// The constants of the offer.

export const CREW_PRICE = 10;
export const CREW_MIN = 2;
export const CREW_MAX = 8;
// Two remakes ride with the $10, the way a single puppet's
// fresh makes ride with its tier: the orderer can send the
// proof back twice, and the third proof is the one.
export const CREW_REROLL_LIMIT = 2;

export const CREW_STATUSES = ["queued", "proof_ready", "approved", "live", "reroll_requested"];

// The words the picker and the order panel speak. One place,
// so the client, the API, and the tests all read the same
// lines.
export const CREW_CAST_COPY =
  "The founding cast have felt faces, not finished puppets, so they cannot be in a Crew Shot.";
export const CREW_NO_PUPPET_COPY =
  "Their puppet is not finished yet. A Crew Shot is made from finished puppets.";
export const CREW_TOO_FEW_COPY = `Pick at least ${CREW_MIN} people. A Crew Shot starts with two.`;
export const CREW_TOO_MANY_COPY = `A Crew Shot holds at most ${CREW_MAX} people.`;
export const CREW_DUPLICATE_COPY = "Each person can only be in the picture once.";
export const CREW_UNKNOWN_COPY = "One of those homes does not have a resident in Feltville.";
export const CREW_REROLL_DONE_COPY =
  "A Crew Shot includes two remakes, and that was the last one. The workshop will make this proof the one.";
// What the orderer reads when the making of their picture
// failed: honest that something went wrong, plain that a
// human knows. The provider's own words never reach this
// line; they ride the ops alert and the workshop queue.
export const CREW_SNAG_COPY =
  "The workshop hit a snag with your picture. We know, and we are on it.";

// ----------------------------------------------------------------
// Who can be in the picture.

// A member is a resident shaped object: the seeded cast carry
// seed true, a saved claim carries dbClaim true, and a
// finished puppet is a non empty puppetImageUrl. Cast
// residents have faces only, never finished puppets, so they
// are out by the shape of what a Crew Shot is made from, not
// by a rule against them. Returns null when the resident can
// be picked, or the reason they cannot: "cast" or
// "no-puppet". A resident who is neither cast nor claim is
// read as cast: they did not arrive through the register.
export function crewMemberIssue(member) {
  if (!member || typeof member !== "object") return "cast";
  if (member.seed || !member.dbClaim) return "cast";
  const image = typeof member.puppetImageUrl === "string" ? member.puppetImageUrl.trim() : "";
  if (!image) return "no-puppet";
  return null;
}

export function crewMemberIssueCopy(issue) {
  if (issue === "cast") return CREW_CAST_COPY;
  if (issue === "no-puppet") return CREW_NO_PUPPET_COPY;
  return null;
}

// The eligible list the picker shows: the residents who can
// be picked, in the order they were given.
export function eligibleCrewMembers(residents) {
  return (Array.isArray(residents) ? residents : []).filter((r) => crewMemberIssue(r) === null);
}

// ----------------------------------------------------------------
// The order decision.

// Decide one order from its picked plot ids against the
// village as the register reads it. residentByPlotId maps a
// plot id to its resident shaped object (the same shape the
// client builds), or to nothing when nobody lives there.
// Returns { ok: true, members } with the picked residents in
// pick order, or { ok: false, reason, error } with the plain
// words the orderer reads. Size first (the pick itself is
// wrong), then duplicates, then each member in turn.
export function crewOrderDecision({ memberPlotIds, residentByPlotId } = {}) {
  const ids = Array.isArray(memberPlotIds) ? memberPlotIds.map((id) => String(id || "")) : [];
  if (ids.length < CREW_MIN) return { ok: false, reason: "too-few", error: CREW_TOO_FEW_COPY };
  if (ids.length > CREW_MAX) return { ok: false, reason: "too-many", error: CREW_TOO_MANY_COPY };
  if (new Set(ids).size !== ids.length) {
    return { ok: false, reason: "duplicate", error: CREW_DUPLICATE_COPY };
  }
  const byPlot = residentByPlotId || {};
  const members = [];
  for (const id of ids) {
    const resident = byPlot[id];
    if (!resident) return { ok: false, reason: "unknown", error: CREW_UNKNOWN_COPY };
    const issue = crewMemberIssue(resident);
    if (issue) {
      return { ok: false, reason: issue, error: crewMemberIssueCopy(issue) };
    }
    members.push(resident);
  }
  return { ok: true, members };
}

// ----------------------------------------------------------------
// The owner gate.

// Only the orderer can approve a proof or spend a remake:
// the email on the order's row against the email given, read
// case-insensitively after a trim, the same match every
// Feltville gate makes. The approve route answers from this
// decision, and the tests pin it.
export function crewOwnerDecision({ order, email } = {}) {
  if (!order) return { ok: false, reason: "missing" };
  const owner = String(order.orderer_email || "").trim().toLowerCase();
  const given = String(email || "").trim().toLowerCase();
  if (!owner || !given || owner !== given) return { ok: false, reason: "not-owner" };
  return { ok: true };
}

// ----------------------------------------------------------------
// The remake decision.

// A proof can go back twice. The decision is the count
// against the limit, nothing more.
export function crewRerollDecision({ rerolls } = {}) {
  const used = Number.isFinite(Number(rerolls)) ? Math.max(0, Math.floor(Number(rerolls))) : 0;
  const left = CREW_REROLL_LIMIT - used;
  return { allow: left > 0, used, left: Math.max(0, left), limit: CREW_REROLL_LIMIT };
}

// ----------------------------------------------------------------
// The pay step.

// The claim panel's honest two steps, at the crew price: the
// existing $10 Payment Link from lib/checkout.js, and the
// amount that link actually charges. Null only if the link
// ever goes missing, which the checkout checks pin down.
export function crewPayStep() {
  const url = checkoutUrlFor(CREW_PRICE);
  return url ? { url, amount: CREW_PRICE } : null;
}

// ----------------------------------------------------------------
// Priority: fully claimed blocks first.

// A block is fully claimed when a real claim holds every home
// on it. The founding cast never counts (a block with cast on
// it can never be fully claimed, the same reading the Census
// takes in blockCounts): cast plots refuse claims outright,
// so they simply never appear in the claim rows this reads.
// claimPlotIds is the list of plot ids with a live claim.
export function fullyClaimedBlockIds(claimPlotIds) {
  const claimed = new Set(Array.isArray(claimPlotIds) ? claimPlotIds : []);
  const out = new Set();
  for (const block of BLOCKS) {
    if (block.plotIds.length && block.plotIds.every((id) => claimed.has(id))) {
      out.add(block.id);
    }
  }
  return out;
}

// Whether one order jumps the queue: its orderer's own home
// stands on a fully claimed block. An order with no orderer
// plot, or a plot we do not know, is a plain order.
export function crewOrderHasPriority(order, fullyClaimed) {
  if (!order || !order.orderer_plot_id) return false;
  const blockId = BLOCK_BY_PLOT[order.orderer_plot_id];
  if (!blockId || !fullyClaimed) return false;
  return typeof fullyClaimed.has === "function" ? fullyClaimed.has(blockId) : fullyClaimed.includes(blockId);
}

// The workshop queue, ordered the way the promise reads:
// crews on fully claimed blocks first, then the oldest order
// first inside each group. Returns a new list; the input is
// never touched.
export function sortCrewQueue(orders, fullyClaimed) {
  const rows = Array.isArray(orders) ? [...orders] : [];
  const time = (o) => {
    const t = o && o.created_at ? new Date(o.created_at).getTime() : NaN;
    return Number.isFinite(t) ? t : 0;
  };
  return rows.sort((a, b) => {
    const pa = crewOrderHasPriority(a, fullyClaimed) ? 0 : 1;
    const pb = crewOrderHasPriority(b, fullyClaimed) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return time(a) - time(b);
  });
}

// ----------------------------------------------------------------
// Public shapes.

// The member snapshot stored on the order at save time: who
// is in the picture, by the name and address they hold now.
// The picture page reads the snapshot, so a later rename
// never rewrites an old portrait's caption under it.
export function crewMemberSnapshot(resident) {
  if (!resident) return null;
  return {
    plotId: resident.plotId || resident.plot_id || "",
    name: resident.name || resident.resident_name || "A resident",
    address: resident.address || "",
  };
}

// One crew order as the world may see it: the picture and its
// people, never the orderer's email. The image rides only
// when the picture is finished (approved or live) or when
// the reader is the orderer (includeImage, the proof gate).
// The snag flag rides on that same orderer read: it says a
// stored failure stands on the order, so the orderer's page
// can show the snag line. The error's own words never ride
// any public shape; they belong to the workshop queue and
// the ops alert. The public wall read never selects the
// error column and never sets includeImage, so the flag
// cannot reach it.
export function publicCrewOrder(row, { includeImage = false } = {}) {
  if (!row) return null;
  const members = Array.isArray(row.members) ? row.members : [];
  const finished = row.status === "approved" || row.status === "live";
  return {
    id: row.id,
    status: row.status,
    price: typeof row.price === "number" ? row.price : CREW_PRICE,
    paymentStatus: row.payment_status || "awaiting",
    rerolls: Number(row.rerolls) || 0,
    workshopSnag: includeImage ? Boolean(row.provider_error) : false,
    ordererPlotId: row.orderer_plot_id || null,
    memberPlotIds: Array.isArray(row.member_plot_ids) ? row.member_plot_ids : members.map((m) => m.plotId),
    members: members.map((m) => ({ plotId: m.plotId, name: m.name, address: m.address || "" })),
    image: finished || includeImage ? row.result_url || row.result_data || null : null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

// The first names for a caption: "Maya, Tom and June".
export function crewFirstNames(members) {
  const names = (Array.isArray(members) ? members : [])
    .map((m) => String(m?.name || "").trim().split(/\s+/)[0])
    .filter(Boolean);
  if (!names.length) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// ----------------------------------------------------------------
// The register: crew_orders reads and writes. Each takes the
// Neon sql client from lib/db.js, like lib/payments.js.

export async function insertCrewOrder(sql, { ordererEmail, ordererPlotId, memberPlotIds, members }) {
  const rows = await sql`
    INSERT INTO crew_orders (orderer_email, orderer_plot_id, member_plot_ids, members, status, price, payment_status)
    VALUES (
      ${ordererEmail}, ${ordererPlotId || null},
      ${JSON.stringify(memberPlotIds)}::jsonb, ${JSON.stringify(members)}::jsonb,
      'queued', ${CREW_PRICE}, 'awaiting'
    )
    RETURNING id, orderer_plot_id, member_plot_ids, members, status, rerolls, price,
              payment_status, result_data, result_url, provider_error, gen_step, created_at, updated_at
  `;
  return rows.length ? rows[0] : null;
}

export async function getCrewOrder(sql, id) {
  const rows = await sql`
    SELECT id, orderer_email, orderer_plot_id, member_plot_ids, members, status, rerolls, price,
           payment_status, result_data, result_url, provider_error, gen_step, created_at, updated_at
    FROM crew_orders
    WHERE id = ${id}
    LIMIT 1
  `;
  return rows.length ? rows[0] : null;
}

// One resident's own orders, newest first: the orderer's read,
// gated on their email at the route, never public.
export async function listCrewOrdersForEmail(sql, email) {
  return sql`
    SELECT id, orderer_plot_id, member_plot_ids, members, status, rerolls, price,
           payment_status, result_data, result_url, provider_error, gen_step, created_at, updated_at
    FROM crew_orders
    WHERE lower(orderer_email) = ${String(email || "").toLowerCase()}
    ORDER BY created_at DESC
    LIMIT 20
  `;
}

// The finished pictures hanging on one home: the orders that
// home's resident ordered, approved or live, newest first.
export async function listCrewOrdersForPlot(sql, plotId) {
  return sql`
    SELECT id, orderer_plot_id, member_plot_ids, members, status, rerolls, price,
           payment_status, result_data, result_url, created_at, updated_at
    FROM crew_orders
    WHERE orderer_plot_id = ${plotId} AND status IN ('approved', 'live')
    ORDER BY created_at DESC
    LIMIT 6
  `;
}

// Resolve picked plot ids to the resident shaped objects the
// pure rules judge, read from the register the way the share
// pages read it (lib/plotResident.js): a plot held by the
// seeded cast resolves to the cast resident (faces only, so
// the cast rule refuses it), a plot with a live claim
// resolves to that claim with the puppet image its home page
// wears (the claim's own column, or its newest render's
// picture), and a plot nobody holds resolves to nothing, so
// the unknown rule refuses it. A released claim holds
// nothing: if no row occupies, the home is open and the pick
// is unknown, however many old rows the register keeps.
export async function resolveCrewResidents(sql, memberPlotIds) {
  const ids = Array.isArray(memberPlotIds) ? memberPlotIds.map((id) => String(id || "")) : [];
  const byPlot = {};
  const claimIds = [];
  for (const id of ids) {
    const plot = PLOT_BY_ID[id];
    if (!plot) continue;
    const seeded = RESIDENT_BY_PLOT[id];
    if (seeded) {
      byPlot[id] = {
        plotId: id,
        name: seeded.name,
        address: `${plot.number} ${plot.street}`,
        seed: true,
        dbClaim: false,
        puppetImageUrl: "",
      };
    } else {
      claimIds.push(id);
    }
  }
  // A crew holds at most 8 picks, so the claims read one plot
  // at a time, the same shape as every other register read in
  // the codebase. Newest row first, and the first row that
  // still occupies the home is its resident.
  for (const id of claimIds) {
    const rows = await sql`
      SELECT c.resident_name, c.payment_status, c.created_at,
             COALESCE(
               c.puppet_image_url,
               (SELECT COALESCE(r.result_url, r.result_data)
                FROM renders r
                WHERE r.claim_id = c.id
                ORDER BY r.created_at DESC
                LIMIT 1)
             ) AS puppet_image
      FROM claims c
      WHERE c.plot_id = ${id}
      ORDER BY c.created_at DESC
    `;
    const row = rows.find((r) => claimOccupiesHome(r));
    if (!row) continue;
    const plot = PLOT_BY_ID[id];
    byPlot[id] = {
      plotId: id,
      name: row.resident_name || "A resident",
      address: plot ? `${plot.number} ${plot.street}` : "",
      seed: false,
      dbClaim: true,
      puppetImageUrl: row.puppet_image || "",
    };
  }
  return byPlot;
}

// The plots one email holds in the register, oldest first:
// how the order route knows the orderer is a resident, and
// which home is theirs by default.
export async function listClaimPlotIdsForEmail(sql, email) {
  const rows = await sql`
    SELECT plot_id, payment_status, created_at
    FROM claims
    WHERE lower(email) = ${String(email || "").toLowerCase()}
    ORDER BY created_at ASC
  `;
  return rows.filter((r) => claimOccupiesHome(r)).map((r) => r.plot_id);
}

// Every plot id with a live claim, for the priority reading.
export async function listAllClaimedPlotIds(sql) {
  const rows = await sql`SELECT plot_id, payment_status, created_at FROM claims`;
  return rows.filter((r) => claimOccupiesHome(r)).map((r) => r.plot_id);
}

// The workshop queue: every order still in the making. The
// route sorts it with sortCrewQueue before it answers, so
// fully claimed blocks read first.
export async function listCrewQueue(sql) {
  return sql`
    SELECT id, orderer_email, orderer_plot_id, member_plot_ids, members, status, rerolls, price,
           payment_status, result_data, result_url, provider_error, gen_step, created_at, updated_at
    FROM crew_orders
    WHERE status IN ('queued', 'proof_ready', 'reroll_requested')
    ORDER BY created_at ASC
  `;
}
