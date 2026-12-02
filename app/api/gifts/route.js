// Gifts API: the gift register.
//
// GET with ?token=<t> returns the public state of one gift for its
// reveal page: plot, address, zone, the giver's name, and whether
// it is still waiting. Never any email: the giver's email is their
// identity and stays server side, and the token in the query is
// the visitor's own key, handed to them by the giver.
//
// GET with no token returns every gift in public list shape, plot
// ids and statuses only, so the map, the panels, and the Census
// can mark a gifted plot as spoken for. No emails, no tokens.
//
// POST buys a gift: the giver picks an open plot, gives their name
// and email, and gets back the reveal path to send. The price is
// the flat $5 gift price for a plot at $5 and under, and the plot's
// own price above that; it is stored on the gift row, and the
// recipient's claim later takes its tier from that stored price.
// Payment itself runs through the plot's own Stripe Payment Link
// as its own step, the same shape as a normal claim: the register
// writes the gift at confirm, and the link is where the money
// moves. A plot can carry one unclaimed gift at a time. A gift
// waits 7 days: unclaimed past that, it is released and the home
// opens again (lib/gifts.js). One giver can have at most 10 gifts
// waiting at once.

import { NextResponse } from "next/server";
import { PLOT_BY_ID, RESIDENT_BY_PLOT, publishedTextIssue } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import {
  makeGiftToken,
  revealPathFor,
  giftEligibility,
  giftPriceForPlot,
  giftCapCheck,
  publicGift,
  getGiftByToken,
  getUnclaimedGiftForPlot,
  listGifts,
  releaseStaleGifts,
  countOpenGiftsForGiver,
} from "../../../lib/gifts";
import { claimOccupiesHome, releaseStaleUnpaidClaims } from "../../../lib/claimCaps";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function GET(request) {
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!dbConfigured) {
    return token
      ? NextResponse.json({ error: "That gift link could not be found." }, { status: 404 })
      : NextResponse.json({ gifts: [], dbConnected: false });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    if (token) {
      const gift = await getGiftByToken(sql, token);
      if (!gift) {
        return NextResponse.json({ error: "That gift link could not be found." }, { status: 404 });
      }
      return NextResponse.json({ gift: publicGift(gift, PLOT_BY_ID[gift.plot_id]) });
    }
    const rows = await listGifts(sql);
    const gifts = rows.map((g) => ({ plot_id: g.plot_id, status: g.status }));
    return NextResponse.json({ gifts, dbConnected: true });
  } catch {
    // A database hiccup must never take the village down with it.
    return token
      ? NextResponse.json({ error: "That gift link could not be found." }, { status: 404 })
      : NextResponse.json({ gifts: [], dbConnected: false });
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That gift could not be read." }, { status: 400 });
  }

  const plotId = String(body?.plotId || "");
  const plot = PLOT_BY_ID[plotId];
  if (!plot) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }

  const giverEmail = String(body?.giverEmail || "").trim().toLowerCase();
  if (!EMAIL_RE.test(giverEmail) || giverEmail.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed to give a home. It is how the village knows the gift is yours." },
      { status: 400 }
    );
  }

  const giverName = String(body?.giverName || "").trim().slice(0, 40);
  if (!giverName) {
    return NextResponse.json(
      { error: "Add your name, so your friend knows who the gift is from.", field: "giverName" },
      { status: 400 }
    );
  }
  // The giver's name is signed on the gift and shown on the reveal
  // page and the deed, so it passes the published text filter like
  // every other public word.
  if (publishedTextIssue(giverName)) {
    return NextResponse.json(
      { error: "The village sign painter cannot paint that name. Try another way of writing it.", field: "giverName" },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();

    // The lazy releases run before occupancy is read: a gift
    // whose wait ran out holds nothing, and a claim whose
    // payment never landed holds nothing either, so a home
    // either one let go of can be gifted here.
    await releaseStaleGifts(sql);
    await releaseStaleUnpaidClaims(sql);

    const claimRows = await sql`
      SELECT id, payment_status, created_at FROM claims WHERE plot_id = ${plotId}
    `;
    const waiting = await getUnclaimedGiftForPlot(sql, plotId);
    const check = giftEligibility({
      isSeeded: Boolean(RESIDENT_BY_PLOT[plotId]),
      isClaimed: claimRows.some((r) => claimOccupiesHome(r)),
      hasUnclaimedGift: Boolean(waiting),
    });
    if (!check.ok) {
      if (check.reason === "gifted") {
        return NextResponse.json(
          { error: "This home was already given as a gift. It is waiting for its person." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "That home already has a resident." },
        { status: 409 }
      );
    }

    // The giver cap (lib/gifts.js): one email can have at
    // most 10 gifts waiting at once. Claimed gifts and
    // released gifts no longer count; only the ones still
    // holding a home for someone do.
    const openCount = await countOpenGiftsForGiver(sql, giverEmail);
    const cap = giftCapCheck({ openCount });
    if (!cap.ok) {
      return NextResponse.json(
        { error: "One person can have up to 10 gifts waiting in Feltville. This email already does." },
        { status: 409 }
      );
    }

    const token = makeGiftToken();
    const price = giftPriceForPlot(plot);
    const rows = await sql`
      INSERT INTO gifts (plot_id, giver_email, giver_name, token, price)
      VALUES (${plotId}, ${giverEmail}, ${giverName}, ${token}, ${price})
      RETURNING id, plot_id, giver_name, token, status, price, created_at
    `;
    const gift = rows[0];
    return NextResponse.json(
      {
        gift: {
          id: gift.id,
          plot_id: gift.plot_id,
          giver_name: gift.giver_name,
          token: gift.token,
          status: gift.status,
          price: gift.price,
          created_at: gift.created_at,
        },
        revealPath: revealPathFor(gift.token),
      },
      { status: 201 }
    );
  } catch {
    return unavailable();
  }
}
