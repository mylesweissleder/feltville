// Crew Shots API: the order book.
//
// POST (resident): save one Crew Shot order and start its
//   making. The orderer is a resident: their email must hold
//   a home in the register, the same email-as-identity rule
//   every Feltville gate uses. The pick is judged by the pure
//   rules in lib/crew.js against the register as it stands:
//   2 to 8 people, each a real claimed resident with a
//   finished puppet. The order is born payment_status
//   'awaiting', like a claim: the panel's two steps are pay
//   at Stripe first (the $10 link), then save the order here,
//   and the making proceeds on the saved order exactly as a
//   claim's does. The webhook matcher settles claims only,
//   so the order's payment state stays awaiting in v1 and is
//   read by a human in the admin queue below.
// GET (resident): ?email=<email> returns that resident's own
//   orders, newest first, proofs included: the orderer's read.
// GET (public): ?plotId=<plotId> returns the finished Crew
//   Shots hanging on that home (approved or live), pictures
//   included, no emails anywhere in the shape.
// GET (admin): the workshop queue, every order still in the
//   making, sorted with fully claimed blocks first (the
//   promise the order panel makes), payment state included
//   for the human who reconciles it. Admin means the
//   x-admin-token header matches RENDER_ADMIN_TOKEN, the
//   same gate as the renders workshop; unset token, 503.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { providerConfigured } from "../../../lib/renderProvider";
import {
  crewOrderDecision,
  crewMemberSnapshot,
  publicCrewOrder,
  insertCrewOrder,
  getCrewOrder,
  listCrewOrdersForEmail,
  listCrewOrdersForPlot,
  listCrewQueue,
  listClaimPlotIdsForEmail,
  listAllClaimedPlotIds,
  resolveCrewResidents,
  fullyClaimedBlockIds,
  sortCrewQueue,
  crewOrderHasPriority,
} from "../../../lib/crew";
import { runCrewGeneration } from "../../../lib/crewCompose";

export const dynamic = "force-dynamic";
// The compose runs inside the POST request, like a single
// render: it takes under a minute, so the route gets the
// full window.
export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function registerDown() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

function adminGate(request) {
  const token = process.env.RENDER_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json(
      { error: "Crew admin is not configured." },
      { status: 503 }
    );
  }
  if (request.headers.get("x-admin-token") !== token) {
    return NextResponse.json({ error: "Admin token required." }, { status: 401 });
  }
  return null;
}

export async function POST(request) {
  if (!dbConfigured) return registerDown();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That order could not be read." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed. It is how we know the Crew Shot is yours." },
      { status: 400 }
    );
  }
  const memberPlotIds = Array.isArray(body?.memberPlotIds)
    ? body.memberPlotIds.map((id) => String(id || "")).filter(Boolean)
    : [];

  try {
    await ensureSchema();
    const sql = getSql();

    // The orderer is a resident: the email must hold a home.
    const ownPlots = await listClaimPlotIdsForEmail(sql, email);
    if (!ownPlots.length) {
      return NextResponse.json(
        { error: "Crew Shots are ordered by residents. That email does not match a home in Feltville." },
        { status: 403 }
      );
    }
    // The home the picture hangs on: the one the orderer
    // named, when it is really theirs, else their first home.
    const askedPlot = String(body?.ordererPlotId || "");
    const ordererPlotId = ownPlots.includes(askedPlot) ? askedPlot : ownPlots[0];

    // The pick, judged against the village as it stands now.
    const residentByPlotId = await resolveCrewResidents(sql, memberPlotIds);
    const decision = crewOrderDecision({ memberPlotIds, residentByPlotId });
    if (!decision.ok) {
      return NextResponse.json({ error: decision.error, reason: decision.reason }, { status: 400 });
    }

    const members = decision.members.map((r) => crewMemberSnapshot(r));
    const order = await insertCrewOrder(sql, {
      ordererEmail: email,
      ordererPlotId,
      memberPlotIds,
      members,
    });
    if (!order) return registerDown();

    // The making starts on the saved order, the automated
    // path first. Success lands the proof on the row; failure
    // leaves the order queued with the reason recorded, for
    // the workshop queue and the concierge fallback.
    const status = await runCrewGeneration(sql, order);
    const fresh = await getCrewOrder(sql, order.id);
    return NextResponse.json(
      {
        order: publicCrewOrder(fresh || order, { includeImage: true }),
        status: status || (fresh ? fresh.status : order.status),
        provider: providerConfigured ? "on" : "off",
      },
      { status: 201 }
    );
  } catch {
    return registerDown();
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  const email = (url.searchParams.get("email") || "").trim().toLowerCase();
  const plotId = (url.searchParams.get("plotId") || "").trim();

  // The orderer's own read: their orders, proofs included,
  // the email is the whole credential, as everywhere here.
  if (email) {
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "A valid email is needed." }, { status: 400 });
    }
    if (!dbConfigured) return registerDown();
    try {
      await ensureSchema();
      const sql = getSql();
      const rows = await listCrewOrdersForEmail(sql, email);
      return NextResponse.json({
        orders: rows.map((r) => publicCrewOrder(r, { includeImage: true })),
        dbConnected: true,
      });
    } catch {
      return registerDown();
    }
  }

  // The public wall read: finished pictures on one home.
  if (plotId) {
    if (!dbConfigured) return NextResponse.json({ orders: [], dbConnected: false });
    try {
      await ensureSchema();
      const sql = getSql();
      const rows = await listCrewOrdersForPlot(sql, plotId);
      return NextResponse.json({
        orders: rows.map((r) => publicCrewOrder(r)),
        dbConnected: true,
      });
    } catch {
      return NextResponse.json({ orders: [], dbConnected: false });
    }
  }

  // The workshop queue, admin only: fully claimed blocks
  // first, the promise kept in the sort itself.
  const gate = adminGate(request);
  if (gate) return gate;
  if (!dbConfigured) return registerDown();
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await listCrewQueue(sql);
    const fullyClaimed = fullyClaimedBlockIds(await listAllClaimedPlotIds(sql));
    const sorted = sortCrewQueue(rows, fullyClaimed);
    return NextResponse.json({
      orders: sorted.map((r) => ({
        ...publicCrewOrder(r, { includeImage: true }),
        ordererEmail: r.orderer_email,
        priority: crewOrderHasPriority(r, fullyClaimed),
        providerError: r.provider_error || null,
        genStep: r.gen_step || null,
      })),
    });
  } catch {
    return registerDown();
  }
}
