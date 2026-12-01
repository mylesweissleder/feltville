// Claims API: the village register.
//
// GET returns every saved claim in public shape (plot, resident,
// message, links, embed). Emails are never returned: the email is the
// resident identity and stays server side. Links and the embed are
// public by design, they render on the plot for every visitor.
//
// POST saves one claim. A plot can be claimed exactly once: the
// claims table has a unique constraint on plot_id, and a plot already
// held by a seeded founding cast resident is refused up front. Both
// cases answer 409. When the database is not configured or cannot be
// reached, POST answers 503 and the front end falls back to its
// preview only behaviour with an honest note.

import { NextResponse } from "next/server";
import { PLOT_BY_ID, RESIDENT_BY_PLOT, cleanMessage, cleanLinks, cleanEmbedUrl, MAX_LINKS, BASIC_LINK_LIMIT } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function GET() {
  if (!dbConfigured) return NextResponse.json({ claims: [], dbConnected: false });
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT plot_id, resident_name, hometown, country, message,
             tier_price, links, embed_url, puppet, status, created_at
      FROM claims
      ORDER BY created_at ASC
    `;
    const claims = rows.map((r) => ({
      plot_id: r.plot_id,
      resident_name: r.resident_name,
      hometown: r.hometown,
      country: r.country,
      message: r.message,
      tier_price: r.tier_price,
      links: Array.isArray(r.links) ? r.links : [],
      embed_url: r.embed_url || null,
      puppet: r.puppet || null,
      status: r.status,
      created_at: r.created_at,
    }));
    return NextResponse.json({ claims, dbConnected: true });
  } catch {
    // A database hiccup must never take the village down with it.
    return NextResponse.json({ claims: [], dbConnected: false });
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That claim could not be read." }, { status: 400 });
  }

  const plotId = String(body?.plotId || "");
  const plot = PLOT_BY_ID[plotId];
  if (!plot) {
    return NextResponse.json({ error: "That plot does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed to save a claim. It is your resident identity." },
      { status: 400 }
    );
  }

  if (RESIDENT_BY_PLOT[plotId]) {
    return NextResponse.json(
      { error: "That plot already has a resident." },
      { status: 409 }
    );
  }

  const name = String(body?.name || "").trim().slice(0, 40) || "A New Neighbour";
  const hometown = String(body?.hometown || "").trim().slice(0, 60) || "Somewhere";
  const country = String(body?.country || "").trim().slice(0, 60) || null;
  const message = cleanMessage(body?.message || "") || null;
  const puppet =
    body?.puppet && typeof body.puppet === "object" && !Array.isArray(body.puppet)
      ? body.puppet
      : null;

  // Effective tier, derived server side from the plot and the price
  // paid, never trusted from the payload alone. Plots at $5 and up
  // carry the full tier in their price; a cheaper plot reaches it by
  // paying the $4 upgrade (plot price plus 4). Prestige plots are far
  // above the line and get the full set automatically. The stored
  // tier_price is clamped to the legitimate amount for the plot.
  const priceRaw = Number(body?.price);
  const upgraded = plot.price < 5 && Number.isFinite(priceRaw) && priceRaw >= plot.price + 4;
  const fullTier = plot.price >= 5 || upgraded;
  const tierPrice = upgraded ? plot.price + 4 : plot.price;

  // Link features are bundled into the tiers, never sold separately:
  // basic claims get up to BASIC_LINK_LIMIT plain links; the $5 tier
  // gets up to MAX_LINKS, one featured link, and the embed slot.
  // Over limit extras are rejected with a clear 400 rather than
  // silently dropped, so a claim never saves in a shape the resident
  // did not see. The builder UI pre-trims to the same limits, so
  // residents claiming through the site never hit these.
  const rawLinks = Array.isArray(body?.links) ? body.links : [];
  const linkLimit = fullTier ? MAX_LINKS : BASIC_LINK_LIMIT;
  if (rawLinks.length > linkLimit) {
    return NextResponse.json(
      {
        error: fullTier
          ? `A plot page carries at most ${MAX_LINKS} links.`
          : `This plot's tier includes up to ${BASIC_LINK_LIMIT} links. The $5 tier, the resident upgrade, includes up to ${MAX_LINKS}.`,
      },
      { status: 400 }
    );
  }
  if (!fullTier && rawLinks.some((l) => l && typeof l === "object" && l.featured)) {
    return NextResponse.json(
      { error: "A featured link comes with the $5 tier, the resident upgrade." },
      { status: 400 }
    );
  }
  const embedUrl = cleanEmbedUrl(body?.embedUrl);
  if (!fullTier && embedUrl) {
    return NextResponse.json(
      { error: "The media card comes with the $5 tier, the resident upgrade." },
      { status: 400 }
    );
  }
  const links = cleanLinks(rawLinks, linkLimit, fullTier);

  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      INSERT INTO claims (plot_id, email, resident_name, hometown, country, message, tier_price, puppet, links, embed_url)
      VALUES (${plotId}, ${email}, ${name}, ${hometown}, ${country}, ${message}, ${tierPrice},
              ${puppet ? JSON.stringify(puppet) : null}::jsonb, ${JSON.stringify(links)}::jsonb, ${embedUrl})
      RETURNING plot_id, resident_name, hometown, country, message, tier_price, links, embed_url, puppet, status, created_at
    `;
    const r = rows[0];
    return NextResponse.json(
      {
        claim: {
          plot_id: r.plot_id,
          resident_name: r.resident_name,
          hometown: r.hometown,
          country: r.country,
          message: r.message,
          tier_price: r.tier_price,
          links: Array.isArray(r.links) ? r.links : [],
          embed_url: r.embed_url || null,
          puppet: r.puppet || null,
          status: r.status,
          created_at: r.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const text = `${err?.code || ""} ${err?.message || ""}`;
    if (text.includes("23505") || text.toLowerCase().includes("duplicate key")) {
      return NextResponse.json(
        { error: "That plot was just claimed by someone else." },
        { status: 409 }
      );
    }
    return unavailable();
  }
}
