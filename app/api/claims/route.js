// Claims API: the village register.
//
// GET returns every saved claim in public shape (plot, resident,
// message, links, embed). Emails are never returned: the email is the
// resident identity and stays server side. Links and the embed are
// public by design, they render on the plot for every visitor.
//
// POST saves one claim. A plot can be claimed exactly once: a
// unique index covers the live claims on a plot_id, and a plot already
// held by a seeded founding cast resident is refused up front. Both
// cases answer 409. A plot on a block held for a crew (see
// app/api/holds) also needs the crew's invite token, and answers 403
// without it. A claim that asks for the founding giveaway (see
// lib/giveaway.js) is checked against the register's real giveaway
// count at claim time and written through a guarded insert, so the
// first 100 are free and the 101st is not. When the database is not
// configured or cannot be reached, POST answers 503 and the front
// end falls back to its preview only behavior with an honest note.
//
// Claim caps and the unpaid release (lib/claimCaps.js) guard the
// write: one email holds at most 10 live claims, one connection
// writes at most 20 claims an hour, and a paid path claim whose
// payment never lands is released after 7 days, its home open
// again. The release is lazy: the sweeps run at the top of the
// register reads and writes here, and released rows never count
// as occupying a home anywhere the register is read.

import { NextResponse } from "next/server";
import { PLOT_BY_ID, RESIDENT_BY_PLOT, BLOCK_BY_ID, BLOCK_BY_PLOT, cleanMessage, cleanLinks, cleanEmbedUrl, publishedTextIssue, SIGN_PAINTER_COPY, MAX_LINKS, BASIC_LINK_LIMIT } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getActiveHold, openPlotIds } from "../../../lib/holds";
import { GIFT_PRICE, giftClaimCheck, giftTierPrice, getGiftByToken, getUnclaimedGiftForPlot, markGiftClaimed, releaseStaleGifts } from "../../../lib/gifts";
import { GIVEAWAY_TOTAL, countGiveawayClaimsSql, emailHasGiveawayClaimSql, giveawayClaimDecision, giveawayLevelForPlot, nextGiveawaySlot, publicGiveawayState } from "../../../lib/giveaway";
import { listHandles, getHandleForEmail, HANDLE_LEVEL_PRICE } from "../../../lib/handles";
import { welcomeKindForClaim } from "../../../lib/mailTemplates";
import { queueWelcomeMail, queueStitchAlertMail } from "../../../lib/mail";
import { paymentStatusForClaim, reconcilePayments } from "../../../lib/payments";
import { pickRenderToAttach, renderImageFor } from "../../../lib/previewAttach";
import { leaveFounderWelcome } from "../../../lib/founderWelcome";
import { TERMS_VERSION, termsAcceptanceIssue } from "../../../lib/terms";
import {
  CLAIM_EMAIL_LIMIT,
  claimEmailCapDecision,
  claimIpCapDecision,
  claimOccupiesHome,
  countClaimWritesForIp,
  countLiveClaimsForEmail,
  releaseStaleUnpaidClaims,
} from "../../../lib/claimCaps";
import { claimBornMain, getMainClaimForEmail, mainHomeByClaimId } from "../../../lib/mainHome";
import { getLiveHouseImagesByPlot } from "../../../lib/houseRender";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Claim caps (lib/claimCaps.js): the words a capped claim
// reads. The email cap is about the person, so it names
// them; the connection throttle is the preview caps' own
// line, in the same voice.
const CLAIM_CAP_EMAIL_COPY = `One person can hold up to ${CLAIM_EMAIL_LIMIT} homes in Feltville. This email already does.`;
const CLAIM_CAP_IP_COPY =
  "Too many claims have come from this connection in the last hour. Wait a bit and try again.";

// The source connection, for the per connection claim
// throttle: the same reading the renders route makes for
// its preview backstop. Vercel passes the client address
// in x-forwarded-for, first entry first; x-real-ip is the
// fallback. Absent both, there is no address to count and
// the throttle simply does not apply.
function sourceIpOf(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return null;
}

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
    // The unpaid release, evaluated lazily on the read: stale
    // 'awaiting' rows are marked 'released' first, and the
    // occupancy filter below keeps any released row (marked
    // or not) out of the public shape entirely. A released
    // claim does not occupy its home: the map, the Census,
    // and the Directory all read this list, and the home
    // must read open on every one of them.
    await releaseStaleUnpaidClaims(sql);
    const rows = await sql`
      SELECT c.id, c.plot_id, c.email, c.resident_name, c.hometown, c.country, c.message, c.sign_kind, c.bio,
             c.tier_price, c.links, c.embed_url, c.puppet, c.status, c.created_at,
             c.gift_giver_name, c.giveaway, c.payment_status, c.is_main,
             c.render_status, c.puppet_image_url,
             (SELECT r.id FROM renders r WHERE r.claim_id = c.id ORDER BY r.created_at DESC LIMIT 1) AS render_id,
             (SELECT COALESCE(r.result_url, r.result_data) FROM renders r WHERE r.claim_id = c.id ORDER BY r.created_at DESC LIMIT 1) AS proof_url
      FROM claims c
      ORDER BY c.created_at ASC
    `;
    const liveRows = rows.filter((r) => claimOccupiesHome(r));
    // Handles ride along by email, joined here and only here:
    // the handle is public (it is the shareable name), the email
    // behind it never leaves this function.
    const handleRows = await listHandles(sql).catch(() => []);
    const handleByEmail = new Map(handleRows.map((h) => [h.email, h.handle]));
    // House picks (lib/houseVariant.js) ride along by plot,
    // joined from plot_settings: public by design, since the
    // house wears them in the scene and on the share card.
    // Decoration only: a register without the column yet still
    // serves its claims, houses dealt plain.
    const pickRows = await sql`
      SELECT plot_id, house_picks FROM plot_settings WHERE house_picks IS NOT NULL
    `.catch(() => []);
    const picksByPlot = new Map(
      pickRows
        .filter((p) => p.house_picks && typeof p.house_picks === "object")
        .map((p) => [p.plot_id, p.house_picks])
    );
    // Your own house (lib/houseRender.js): a plot whose
    // resident had a house they love felted and approved
    // carries the standing house's picture, joined by plot
    // the same way. It rides the claim like puppet_image_url
    // rides it: the picture is public (it stands on the home
    // for every visitor), while the photo it was made from
    // and the email behind it never leave the workshop.
    // Decoration only: a register without the table yet
    // still serves its claims, houses dealt plain.
    const houseByPlot = await getLiveHouseImagesByPlot(sql).catch(() => new Map());
    // Second homes (lib/mainHome.js): each person's live claims
    // resolve to exactly one main home, the flagged claim or
    // their earliest live one. The answer rides each claim as
    // is_main, main_plot_id, and home_count, computed here
    // where the email is known; the email itself still never
    // leaves this function.
    const rowsByEmail = new Map();
    for (const r of liveRows) {
      const key = String(r.email || "").toLowerCase();
      if (!rowsByEmail.has(key)) rowsByEmail.set(key, []);
      rowsByEmail.get(key).push(r);
    }
    const mainByClaimId = new Map();
    for (const group of rowsByEmail.values()) {
      for (const [claimId, info] of mainHomeByClaimId(group)) mainByClaimId.set(claimId, info);
    }
    const claims = liveRows.map((r) => ({
      id: r.id,
      plot_id: r.plot_id,
      house_picks: picksByPlot.get(r.plot_id) || null,
      house_image_url: houseByPlot.get(r.plot_id) || null,
      handle: handleByEmail.get(r.email) || null,
      is_main: mainByClaimId.get(r.id)?.isMain ?? true,
      main_plot_id: mainByClaimId.get(r.id)?.mainPlotId ?? r.plot_id,
      home_count: mainByClaimId.get(r.id)?.homeCount ?? 1,
      resident_name: r.resident_name,
      hometown: r.hometown,
      country: r.country,
      message: r.message,
      sign_kind: r.sign_kind || null,
      bio: r.bio || null,
      tier_price: r.tier_price,
      links: Array.isArray(r.links) ? r.links : [],
      embed_url: r.embed_url || null,
      puppet: r.puppet || null,
      status: r.status,
      gift_giver_name: r.gift_giver_name || null,
      giveaway: Boolean(r.giveaway),
      payment_status: r.payment_status || "awaiting",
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
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed to save a claim. It is your resident identity." },
      { status: 400 }
    );
  }

  // The active agreement (lib/terms.js): no ticked box, no
  // claim. The moment and the version are written on the
  // claim row below, so the agreement can always be shown.
  const termsIssue = termsAcceptanceIssue(body);
  if (termsIssue) {
    return NextResponse.json({ error: termsIssue }, { status: 400 });
  }

  if (RESIDENT_BY_PLOT[plotId]) {
    return NextResponse.json(
      { error: "That home already has a resident." },
      { status: 409 }
    );
  }

  const name = String(body?.name || "").trim().slice(0, 40) || "A New Neighbor";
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

  // Effective tier, derived server side from the plot, never
  // trusted from the payload alone. Since the $5 floor every home
  // is priced at the full tier line or above, so every paid claim
  // carries the full tier in its price; there is no upgrade left
  // to buy. Prestige plots are far above the line and get the full
  // set automatically. The stored tier_price is the home's price.
  // A gift claim carries the gift's token. The giver already paid
  // the gift's price, so the recipient's claim takes its tier from
  // the price stored on the gift row: $5 flat for a plot at $5 and
  // under, the plot's own price above that, Prestige rights intact
  // on a Prestige gift. The recipient is never charged. The token
  // itself is validated against the register below, before
  // anything is written, and the stored tier price is applied
  // there; this flag only shapes the tier and link checks so a
  // gift claim is validated as what it will become. Every gift
  // price is at least the $5 full tier line, so a gift claim is
  // always a full tier claim.
  const giftToken = String(body?.giftToken || "");
  const giftClaim = giftToken.length > 0;
  // A giveaway claim asks to be one of the first 100 free founding
  // homes (lib/giveaway.js). Whether it becomes one is decided
  // against the register's real count inside the write below;
  // this flag only shapes the tier and link checks, so the claim
  // is validated as what it will become. Its level follows the
  // home, never an upgrade: nothing is paid, so nothing can be
  // bought on top. The sign is the one exception, and it needs no
  // shaping here: the painter's rules below already let a written
  // message through at any level, and a giveaway claim keeps its
  // message whatever the home's price. A gift claim is never a
  // giveaway claim: the gift has its own way in, paid by its giver.
  const giveawayRequested = body?.giveaway === true && !giftClaim;
  const giveawayLevel = giveawayRequested ? giveawayLevelForPlot(plot) : null;
  const fullTier = giveawayLevel ? giveawayLevel.fullTier : plot.price >= 5 || giftClaim;
  let tierPrice = giftClaim ? GIFT_PRICE : giveawayLevel ? giveawayLevel.tierPrice : plot.price;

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
          ? `A home page carries at most ${MAX_LINKS} links.`
          : `This home carries up to ${BASIC_LINK_LIMIT} links. Make yourself at home carries up to ${MAX_LINKS}.`,
      },
      { status: 400 }
    );
  }
  if (!fullTier && rawLinks.some((l) => l && typeof l === "object" && l.featured)) {
    return NextResponse.json(
      { error: "A shop sign link comes with Make yourself at home." },
      { status: 400 }
    );
  }
  const embedUrl = cleanEmbedUrl(body?.embedUrl);
  if (!fullTier && embedUrl) {
    return NextResponse.json(
      { error: "The song or video card comes with Make yourself at home." },
      { status: 400 }
    );
  }
  const links = cleanLinks(rawLinks, linkLimit, fullTier);
  const sourceIp = sourceIpOf(request);

  try {
    await ensureSchema();
    const sql = getSql();

    // The lazy releases run before anything reads occupancy:
    // unpaid claims whose 7 days ran out let go of their
    // homes, and gifts whose wait ran out let go of theirs,
    // so every gate below reads the village as it stands
    // now, not as it stood when those rows were written.
    await releaseStaleUnpaidClaims(sql);
    await releaseStaleGifts(sql);

    // Claim caps (lib/claimCaps.js), checked before any
    // gate that could write: one email holds at most 10
    // live claims (paid, awaiting, and not_required all
    // count; released claims no longer do), and one
    // connection writes at most 20 claims in an hour. The
    // email answer comes first: it is the one the person
    // at that email needs.
    const liveCount = await countLiveClaimsForEmail(sql, email);
    const emailCap = claimEmailCapDecision({ liveCount });
    if (!emailCap.allow) {
      return NextResponse.json({ error: CLAIM_CAP_EMAIL_COPY }, { status: 409 });
    }
    const ipCount = await countClaimWritesForIp(sql, sourceIp);
    const ipCap = claimIpCapDecision({ ipCount });
    if (!ipCap.allow) {
      return NextResponse.json({ error: CLAIM_CAP_IP_COPY }, { status: 429 });
    }

    // Second homes (lib/mainHome.js): a person's first live
    // claim is born flagged as their main home, on every path
    // in (paid, gift, giveaway alike; a gift recipient's first
    // claim is their main, like anyone's). Later claims are
    // second homes until the owner moves the flag.
    const bornMain = claimBornMain({ liveCountBefore: liveCount });

    // Gift gate, in both directions. A claim carrying a gift token
    // must match a real gift for this plot, still waiting: the
    // recipient then claims at the full tier under their own email
    // and pays nothing. A claim with no token on a plot that has an
    // unclaimed gift is refused: the plot is spoken for, and it is
    // waiting for its person.
    let gift = null;
    if (giftClaim) {
      const found = await getGiftByToken(sql, giftToken);
      const check = giftClaimCheck({ gift: found, plotId });
      if (!check.ok) {
        if (check.reason === "already-claimed") {
          return NextResponse.json(
            { error: "This gift was already claimed. Its resident has moved in." },
            { status: 409 }
          );
        }
        if (check.reason === "released") {
          return NextResponse.json(
            { error: "This gift waited 7 days and was never claimed, so its home opened up again. Your giver can send a new gift." },
            { status: 409 }
          );
        }
        if (check.reason === "wrong-plot") {
          return NextResponse.json(
            { error: "That gift link is for a different home." },
            { status: 400 }
          );
        }
        return NextResponse.json(
          { error: "That gift link could not be found. Check the link and try again." },
          { status: 400 }
        );
      }
      gift = found;
      // The claim is written at the gift's stored price, never at
      // a price the payload suggests: the tier, the link set, and
      // the deed all follow what the giver actually paid for.
      tierPrice = giftTierPrice(gift);
    } else {
      const waiting = await getUnclaimedGiftForPlot(sql, plotId);
      if (waiting) {
        return NextResponse.json(
          { error: "This home was given as a gift. It is waiting for its person." },
          { status: 409 }
        );
      }
    }

    // Block hold gate: if this plot's block is held for a crew, only
    // their invite link claims it. The invite carries the hold's
    // token; the claim must present it. No token, or the wrong one,
    // is a friendly 403 that names the crew, never a silent failure.
    // A valid gift claim passes this gate: the gift was given for
    // this plot, and its recipient is exactly who should claim it.
    const blockId = BLOCK_BY_PLOT[plotId];
    const activeHold = blockId && !gift ? await getActiveHold(sql, blockId) : null;
    if (activeHold) {
      const inviteToken = String(body?.inviteToken || "");
      if (inviteToken !== activeHold.token) {
        return NextResponse.json(
          { error: `This home is held for the ${activeHold.crew_name} crew. You need their invite link to claim it.` },
          { status: 403 }
        );
      }
    }

    // Founding giveaway gate, checked here at claim time against
    // the register's real count: the seeded cast lives in code and
    // never reaches this table, so the count is real claims only.
    // Before December 7 in Los Angeles, or once the 100 are
    // claimed, a claim that asks for the giveaway gets a plain no
    // and nothing is written; the normal paid path is what
    // applies. A claim that asks for the giveaway on a Prestige
    // home gets the same plain no on any date: the free 100 are
    // standard homes, and the ten Prestige homes are never
    // giveaway homes. A giveaway claim does not pass the hold gate above
    // for free: a held home still needs its crew invite.
    let giveawayCount = null;
    if (giveawayRequested) {
      giveawayCount = await countGiveawayClaimsSql(sql);
      const alreadyHasGiveaway = await emailHasGiveawayClaimSql(sql, email);
      const decision = giveawayClaimDecision({
        now: new Date(),
        claimedCount: giveawayCount,
        emailAlreadyHasGiveaway: alreadyHasGiveaway,
        plot,
      });
      if (!decision.ok) {
        return NextResponse.json(
          {
            error:
              decision.reason === "before"
                ? "The founding giveaway has not opened yet. Doors open December 7."
                : decision.reason === "prestige"
                  ? "Prestige homes are not part of the founding giveaway. This home can still be claimed at its price."
                  : decision.reason === "already"
                    ? "This email already claimed a free founding home. The giveaway is one free home for each person. This home can still be claimed at its normal price."
                    : "All 100 founding homes are claimed. This home keeps its normal price.",
            giveaway: publicGiveawayState({ now: new Date(), claimedCount: giveawayCount }),
          },
          { status: 409 }
        );
      }
    }

    // The guarded giveaway insert. The WHERE rechecks the count
    // as the row is written, and the claim takes the next slot
    // number under the partial unique index on giveaway_slot, so
    // two claims racing for the last home cannot both land: one
    // takes the slot, the other is counted again and reaches for
    // the next one, and at the cap there is no next one. The
    // stored tier_price is the home's own price (set above from
    // giveawayLevelForPlot), truthful beside the giveaway marker.
    const insertGiveaway = (count) => sql`
      INSERT INTO claims (plot_id, email, resident_name, hometown, country, message, tier_price, puppet, links, embed_url, gift_giver_name, giveaway, giveaway_slot, payment_status, source_ip, is_main, terms_accepted_at, terms_version)
      SELECT ${plotId}, ${email}, ${name}, ${hometown}, ${country}, ${message}, ${tierPrice},
             ${puppet ? JSON.stringify(puppet) : null}::jsonb, ${JSON.stringify(links)}::jsonb, ${embedUrl},
             NULL, true, ${nextGiveawaySlot(count)}, ${paymentStatusForClaim({ giveaway: true })}, ${sourceIp}, ${bornMain}, now(), ${TERMS_VERSION}
      WHERE (SELECT COUNT(*) FROM claims WHERE giveaway) < ${GIVEAWAY_TOTAL}
      RETURNING id, plot_id, resident_name, hometown, country, message, bio, tier_price, links, embed_url, puppet, status, render_status, gift_giver_name, giveaway, payment_status, is_main, created_at
    `;

    let rows;
    if (giveawayRequested) {
      rows = null;
      let count = giveawayCount;
      for (let attempt = 0; attempt < 3 && !rows; attempt++) {
        try {
          const got = await insertGiveaway(count);
          if (!got.length) break; // The count guard closed at write time.
          rows = got;
        } catch (err) {
          const text = `${err?.code || ""} ${err?.message || ""} ${err?.detail || ""}`;
          if (!text.includes("giveaway_slot")) throw err;
          // A racer took the slot we reached for. Count again and
          // reach for the next one; at the cap there is none.
          count = await countGiveawayClaimsSql(sql);
          if (count >= GIVEAWAY_TOTAL) break;
        }
      }
      if (!rows) {
        const count = await countGiveawayClaimsSql(sql);
        if (count >= GIVEAWAY_TOTAL) {
          return NextResponse.json(
            {
              error: "All 100 founding homes are claimed. This home keeps its normal price.",
              giveaway: publicGiveawayState({ now: new Date(), claimedCount: count }),
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { error: "That was a close race for a founding home. Try claiming again." },
          { status: 409 }
        );
      }
    } else {
      rows = await sql`
        INSERT INTO claims (plot_id, email, resident_name, hometown, country, message, tier_price, puppet, links, embed_url, gift_giver_name, payment_status, source_ip, is_main, terms_accepted_at, terms_version)
        VALUES (${plotId}, ${email}, ${name}, ${hometown}, ${country}, ${message}, ${tierPrice},
                ${puppet ? JSON.stringify(puppet) : null}::jsonb, ${JSON.stringify(links)}::jsonb, ${embedUrl},
                ${gift ? gift.giver_name || null : null},
                ${paymentStatusForClaim({ gift: Boolean(gift) })},
                ${sourceIp}, ${bornMain}, now(), ${TERMS_VERSION})
        RETURNING id, plot_id, resident_name, hometown, country, message, bio, tier_price, links, embed_url, puppet, status, render_status, gift_giver_name, giveaway, payment_status, is_main, created_at
      `;
    }
    const r = rows[0];

    // A gift claim completes its gift in the same request: the gift
    // flips to claimed and points at the claim it became, so the
    // reveal link stops opening a claim path and starts pointing
    // at the resident's plot page instead.
    if (gift) {
      await markGiftClaimed(sql, gift.id, r.id);
    }

    // An approved preview moves in with the claim. If this
    // email owns a preview render sitting at 'approved' with
    // no claim behind it, the latest one attaches here
    // (lib/previewAttach.js): the render takes this claim as
    // its own and goes live, and the claim wears its image
    // from the start, with no workshop step pending. The
    // updates are guarded on the row still being an unattached
    // approved preview, so one render can only ever attach to
    // one claim, and a spent render is never picked again.
    // An attach failure never touches the claim it rode on:
    // the claim stands as written, and the deed workshop
    // remains its path to a puppet.
    let attachedRenderStatus = r.render_status || "none";
    let attachedPuppetImageUrl = null;
    let attachedRenderId = null;
    try {
      const candidates = await sql`
        SELECT id, claim_id, email, status, result_url, result_data, updated_at, created_at
        FROM renders
        WHERE lower(email) = ${email} AND claim_id IS NULL AND status = 'approved'
        ORDER BY updated_at DESC, id DESC
      `;
      const pick = pickRenderToAttach(candidates, email);
      if (pick) {
        const image = renderImageFor(pick);
        const moved = await sql`
          UPDATE renders
          SET claim_id = ${r.id}, status = 'live', updated_at = now()
          WHERE id = ${pick.id} AND claim_id IS NULL AND status = 'approved'
          RETURNING id
        `;
        if (moved.length && image) {
          await sql`
            UPDATE claims SET render_status = 'live', puppet_image_url = ${image}
            WHERE id = ${r.id}
          `;
          attachedRenderStatus = "live";
          attachedPuppetImageUrl = image;
          attachedRenderId = pick.id;
        }
      }
    } catch {
      // Left unattached, honestly: the proof stays the
      // resident's, and the claim's puppet is made the usual
      // way, in the deed workshop.
    }

    // Payment reconciliation, from the claim side. The panel's
    // own order is pay at Stripe first, then claim here, so a
    // fresh paid path claim may be the home an earlier payment
    // is already waiting for: run the same sweep the webhook
    // runs (lib/payments.js) and read this claim's state back,
    // so the deed below can say paid when it already is. A
    // sweep failure never touches the claim it rode on: the
    // claim stays awaiting, and the webhook or the next claim
    // runs the sweep again.
    let paymentStatus = r.payment_status || "awaiting";
    if (paymentStatus === "awaiting") {
      try {
        await reconcilePayments(sql);
        const after = await sql`SELECT payment_status FROM claims WHERE id = ${r.id}`;
        if (after.length) paymentStatus = after[0].payment_status;
      } catch {
        // Left awaiting, honestly: reconciliation is a sweep,
        // not a gate on moving in.
      }
    }

    // If that claim took the last open plot on a held block, the
    // hold's work is done: release it, so the block goes back to
    // being a plain full block with a banner, not a held one.
    if (activeHold && blockId) {
      const block = BLOCK_BY_ID[blockId];
      const claimedRows = await sql`SELECT plot_id, payment_status, created_at FROM claims`;
      const taken = new Set(Object.keys(RESIDENT_BY_PLOT));
      for (const row of claimedRows) {
        // A released claim holds nothing: it cannot be the
        // claim that fills the block.
        if (claimOccupiesHome(row)) taken.add(row.plot_id);
      }
      if (block && openPlotIds(block, taken).length === 0) {
        await sql`UPDATE holds SET released_at = now() WHERE id = ${activeHold.id} AND released_at IS NULL`;
      }
    }
    // A returning resident claiming a second home may already
    // hold a handle; it belongs to them, not to one claim, so it
    // rides this claim's answer too.
    const ownHandle = await getHandleForEmail(sql, email).catch(() => null);
    // Where this claim stands in the person's homes: born main
    // (their first live claim) or a second home, and which plot
    // is the main one, so the deed can say which this is.
    const mainClaim = await getMainClaimForEmail(sql, email).catch(() => null);
    const mainPlotId = mainClaim ? mainClaim.plot_id : plotId;
    // A second home for the welcome letter (lib/mainHome.js):
    // this claim is live (it was just written and holds its
    // home), the person already held a live claim before it
    // (liveCount), and the main home stands on another plot.
    // The letter for such a claim points at this home's own
    // plot page, never at the handle, which lives at the main
    // home. If the main home read failed above, mainPlotId
    // falls back to this plot and the letter reads as a main
    // home's, as it always has.
    const secondHome = liveCount >= 1 && mainPlotId !== plotId;
    // The founder's welcome (lib/founderWelcome.js): a first
    // home gets a stitch on its door and a wave from the
    // founder's own home, in one of his banked wordings,
    // never the same one twice running. It is fire and
    // forget by design: it cannot throw, and a failed
    // welcome never touches the claim it celebrates.
    if (liveCount === 0) {
      const founderWelcome = await leaveFounderWelcome(sql, { claim: r, email });
      if (founderWelcome?.sent) {
        queueStitchAlertMail({
          to: email,
          ownerName: name,
          plotId,
          handle: ownHandle?.handle || null,
          stitchBody: founderWelcome.body,
          authorDisplay: "@myles",
        });
      }
    }
    // The deed welcome rides out after this response (lib/mail.js
    // queues it behind Next's after()): the letter is the
    // outbox's business, and a mail failure never touches the
    // claim it celebrates. Paid, gift, and giveaway claims each
    // get their own wording from the templates module.
    queueWelcomeMail({
      to: email,
      name,
      plotId,
      handle: ownHandle?.handle || null,
      kind: welcomeKindForClaim({ gift: Boolean(gift), giveaway: Boolean(r.giveaway) }),
      giverName: gift ? gift.giver_name || null : null,
      nameLevel: Number(tierPrice) >= HANDLE_LEVEL_PRICE,
      signLevel: Number(tierPrice) >= 5 || Boolean(r.giveaway),
      secondHome,
    });
    return NextResponse.json(
      {
        claim: {
          id: r.id,
          plot_id: r.plot_id,
          handle: ownHandle?.handle || null,
          resident_name: r.resident_name,
          hometown: r.hometown,
          country: r.country,
          message: r.message,
          sign_kind: null,
          bio: r.bio || null,
          tier_price: r.tier_price,
          links: Array.isArray(r.links) ? r.links : [],
          embed_url: r.embed_url || null,
          puppet: r.puppet || null,
          status: r.status,
          gift_giver_name: r.gift_giver_name || null,
          giveaway: Boolean(r.giveaway),
          is_main: mainPlotId === plotId,
          main_plot_id: mainPlotId,
          home_count: liveCount + 1,
          payment_status: paymentStatus,
          render_status: attachedRenderStatus,
          puppet_image_url: attachedPuppetImageUrl,
          render_id: attachedRenderId,
          created_at: r.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const text = `${err?.code || ""} ${err?.message || ""}`;
    if (text.includes("23505") || text.toLowerCase().includes("duplicate key")) {
      return NextResponse.json(
        { error: "That home was just claimed by someone else." },
        { status: 409 }
      );
    }
    return unavailable();
  }
}
