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
// cases answer 409. A plot on a block held for a crew (see
// app/api/holds) also needs the crew's invite token, and answers 403
// without it. When the database is not configured or cannot be
// reached, POST answers 503 and the front end falls back to its
// preview only behaviour with an honest note.

import { NextResponse } from "next/server";
import { PLOT_BY_ID, RESIDENT_BY_PLOT, BLOCK_BY_ID, BLOCK_BY_PLOT, cleanMessage, cleanLinks, cleanEmbedUrl, publishedTextIssue, SIGN_PAINTER_COPY, MAX_LINKS, BASIC_LINK_LIMIT } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getActiveHold, openPlotIds } from "../../../lib/holds";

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
      SELECT c.id, c.plot_id, c.resident_name, c.hometown, c.country, c.message,
             c.tier_price, c.links, c.embed_url, c.puppet, c.status, c.created_at,
             c.render_status, c.puppet_image_url,
             (SELECT r.id FROM renders r WHERE r.claim_id = c.id ORDER BY r.created_at DESC LIMIT 1) AS render_id,
             (SELECT COALESCE(r.result_url, r.result_data) FROM renders r WHERE r.claim_id = c.id ORDER BY r.created_at DESC LIMIT 1) AS proof_url
      FROM claims c
      ORDER BY c.created_at ASC
    `;
    const claims = rows.map((r) => ({
      id: r.id,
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
      render_status: r.render_status || "none",
      puppet_image_url: r.puppet_image_url || null,
      render_id: r.render_id || null,
      proof_url: r.proof_url || null,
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

  // Published text filter: every public field is checked, and a trip
  // is a friendly 400, never a silent rewrite, so the resident says
  // it their own way instead. The one exception is the global
  // message: a single mild word there is borderline, and cleanMessage
  // stars it and lets the sign go up (see lib/village.js).
  if (publishedTextIssue(name)) {
    return NextResponse.json(
      { error: "The village sign painter cannot paint that name. Try another way of writing it.", field: "name" },
      { status: 400 }
    );
  }
  if (publishedTextIssue(hometown) || (country && publishedTextIssue(country))) {
    return NextResponse.json(
      { error: "The village sign painter cannot paint that hometown. Try another way of writing it.", field: "hometown" },
      { status: 400 }
    );
  }
  const messageIssue = publishedTextIssue(body?.message || "");
  if (messageIssue && !messageIssue.mild) {
    return NextResponse.json({ error: SIGN_PAINTER_COPY, field: "message" }, { status: 400 });
  }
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
  // Link labels are published text too: a label that trips the
  // filter refuses the claim with the same friendly copy. (The URLs
  // themselves are http and https validated and domain blocklisted
  // inside cleanLinks, which strips a bad one.)
  if (rawLinks.some((l) => l && typeof l === "object" && publishedTextIssue(l.label || ""))) {
    return NextResponse.json({ error: SIGN_PAINTER_COPY, field: "links" }, { status: 400 });
  }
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

    // Block hold gate: if this plot's block is held for a crew, only
    // their invite link claims it. The invite carries the hold's
    // token; the claim must present it. No token, or the wrong one,
    // is a friendly 403 that names the crew, never a silent failure.
    const blockId = BLOCK_BY_PLOT[plotId];
    const activeHold = blockId ? await getActiveHold(sql, blockId) : null;
    if (activeHold) {
      const inviteToken = String(body?.inviteToken || "");
      if (inviteToken !== activeHold.token) {
        return NextResponse.json(
          { error: `This plot is held for the ${activeHold.crew_name} crew. You need their invite link to claim it.` },
          { status: 403 }
        );
      }
    }

    const rows = await sql`
      INSERT INTO claims (plot_id, email, resident_name, hometown, country, message, tier_price, puppet, links, embed_url)
      VALUES (${plotId}, ${email}, ${name}, ${hometown}, ${country}, ${message}, ${tierPrice},
              ${puppet ? JSON.stringify(puppet) : null}::jsonb, ${JSON.stringify(links)}::jsonb, ${embedUrl})
      RETURNING id, plot_id, resident_name, hometown, country, message, tier_price, links, embed_url, puppet, status, render_status, created_at
    `;
    const r = rows[0];

    // If that claim took the last open plot on a held block, the
    // hold's work is done: release it, so the block goes back to
    // being a plain full block with a banner, not a held one.
    if (activeHold && blockId) {
      const block = BLOCK_BY_ID[blockId];
      const claimedRows = await sql`SELECT plot_id FROM claims`;
      const taken = new Set(Object.keys(RESIDENT_BY_PLOT));
      for (const row of claimedRows) taken.add(row.plot_id);
      if (block && openPlotIds(block, taken).length === 0) {
        await sql`UPDATE holds SET released_at = now() WHERE id = ${activeHold.id} AND released_at IS NULL`;
      }
    }
    return NextResponse.json(
      {
        claim: {
          id: r.id,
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
          render_status: r.render_status || "none",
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
