// Server side resolver for a plot's public share story: the plot
// itself, plus whoever lives on it, whether that is a seeded founding
// cast resident or a real claim saved in the Neon register.
//
// Used by the /p/<plotId> share route and its OG image, so a shared
// plot link previews with the resident's own puppet, name, address,
// and global message. This module imports the database layer, so it
// is server only: never import it from a client component.

import { PLOT_BY_ID, RESIDENT_BY_PLOT, zoneById, normalizeHometownKey } from "./village";
import { dbConfigured, getSql, ensureSchema } from "./db";
import { claimOccupiesHome } from "./claimCaps";
import { mainClaimOf } from "./mainHome";
import { getLiveHouseImage } from "./houseRender";

// Normalized resident shape for share surfaces:
// { name, hometown, country, message, bio, links, puppetImageUrl,
//   felt, tierPrice, seed, founderOf, secondHome, mainAddress }
// secondHome and mainAddress carry the second homes rule
// (lib/mainHome.js): when this home is a second home, the share
// surfaces can say so, and name the main home it belongs to.
// founderOf is the resident's hometown as they wrote it when this
// claim is the earliest saved claim from that town, and null
// otherwise. Founder is computed over real claims only, the same
// rule the Directory runs client side (founderByResidentId in
// lib/village.js); the seeded founding cast never carries it.
async function claimResidentFor(plotId) {
  if (!dbConfigured) return null;
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT c.id, c.email, c.resident_name, c.hometown, c.country, c.message, c.bio, c.links, c.tier_price,
             c.puppet, c.payment_status, c.created_at,
             COALESCE(
               c.puppet_image_url,
               (SELECT COALESCE(r.result_url, r.result_data)
                FROM renders r
                WHERE r.claim_id = c.id
                ORDER BY r.created_at DESC
                LIMIT 1)
             ) AS puppet_image
      FROM claims c
      WHERE c.plot_id = ${plotId}
      ORDER BY c.created_at DESC
    `;
    // A plot can carry old released rows beside its live
    // claim (the register never deletes), so the resident is
    // the row that still holds the home. A released claim
    // (lib/claimCaps.js) holds nothing: if no row occupies,
    // the home is open again, and the share page must tell
    // that story, not an old resident's.
    const r = rows.find((row) => claimOccupiesHome(row));
    if (!r) return null;
    // Second homes: is this the resident's main home, or their
    // other place? Read the person's claims and run the one
    // rule. The email stays in this function, like every email
    // in the register; only the fact and the main home's
    // address (both public) ride the share shape.
    let secondHome = false;
    let mainAddress = null;
    const sibRows = await sql`
      SELECT id, plot_id, is_main, payment_status, created_at
      FROM claims
      WHERE lower(email) = ${String(r.email || "").toLowerCase()}
    `;
    const main = mainClaimOf(sibRows);
    if (main && Number(main.id) !== Number(r.id)) {
      const mainPlot = PLOT_BY_ID[main.plot_id];
      if (mainPlot) {
        secondHome = true;
        mainAddress = `${mainPlot.number} ${mainPlot.street}`;
      }
    }
    let founderOf = null;
    const townKey = normalizeHometownKey(r.hometown);
    if (townKey) {
      const claimRows = await sql`
        SELECT id, hometown, payment_status, created_at
        FROM claims
        ORDER BY created_at ASC, id ASC
      `;
      const first = claimRows
        .filter((c) => claimOccupiesHome(c))
        .find((c) => normalizeHometownKey(c.hometown) === townKey);
      if (first && first.id === r.id) {
        founderOf = String(r.hometown).trim().replace(/\s+/g, " ");
      }
    }
    // The resident's house picks, read from plot_settings so
    // the share card's house wears them like the scene does.
    // Decoration only: a hiccup here never takes the card down.
    let housePicks = null;
    try {
      const pickRows = await sql`
        SELECT house_picks FROM plot_settings WHERE plot_id = ${plotId} LIMIT 1
      `;
      const picks = pickRows[0]?.house_picks;
      if (picks && typeof picks === "object" && Object.keys(picks).length) {
        housePicks = picks;
      }
    } catch {
      housePicks = null;
    }
    // The resident's own felted house (lib/houseRender.js),
    // when one stands on this plot: the live house render's
    // picture, read the same careful way as the picks. The
    // photo it was made from is never read here; only the
    // finished house travels, the way the puppet image does.
    let houseImageUrl = null;
    try {
      houseImageUrl = await getLiveHouseImage(sql, plotId);
    } catch {
      houseImageUrl = null;
    }
    const puppet = r.puppet && typeof r.puppet === "object" ? r.puppet : {};
    return {
      name: r.resident_name || "A New Neighbor",
      hometown: r.hometown || "Somewhere",
      country: r.country || "",
      message: r.message || null,
      bio: r.bio || null,
      // The links ride along so the share surfaces judge the
      // settled in rule (lib/dwelling.js) on the same facts the
      // resident card reads: a sign, a link, or a bio.
      links: Array.isArray(r.links) ? r.links : [],
      housePicks,
      houseImageUrl,
      puppetImageUrl: r.puppet_image || null,
      felt: puppet.felt || "#c96f4a",
      tierPrice: typeof r.tier_price === "number" ? r.tier_price : null,
      seed: false,
      founderOf,
      secondHome,
      mainAddress,
    };
  } catch {
    // A database hiccup must never take a share link down with it.
    return null;
  }
}

export async function getPlotShare(plotId) {
  const plot = PLOT_BY_ID[plotId];
  if (!plot) return null;
  const zone = zoneById(plot.zoneId);
  const address = `${plot.number} ${plot.street}`;

  const seeded = RESIDENT_BY_PLOT[plotId];
  if (seeded) {
    return {
      plot,
      zone,
      address,
      resident: {
        name: seeded.name,
        hometown: seeded.hometown,
        country: seeded.country || "",
        message: seeded.globalMessage || null,
        bio: null,
        links: [],
        housePicks: null,
        houseImageUrl: null,
        puppetImageUrl: null,
        felt: seeded.felt,
        tierPrice: plot.price,
        seed: true,
        founderOf: null,
        secondHome: false,
        mainAddress: null,
      },
    };
  }

  const claim = await claimResidentFor(plotId);
  return { plot, zone, address, resident: claim };
}

export function firstName(name) {
  return String(name || "").split(" ")[0] || "A resident";
}

// Title and description shared by the page metadata: the resident's
// global message leads when they have one; otherwise the plot and
// zone carry the story.
export function shareTitle(share) {
  const { resident, address } = share;
  if (resident) return `${firstName(resident.name)} at ${address}, Feltville`;
  return `An open home at ${address}, Feltville`;
}

function blurbSentence(zone) {
  const b = (zone?.blurb || "").trim().replace(/\.+$/, "");
  return b ? `${b}.` : "";
}

export function shareDescription(share) {
  const { plot, zone, resident, address } = share;
  if (resident) {
    if (resident.message) {
      return `"${resident.message}" ${resident.name}, from ${resident.hometown}. Now living at ${address}, Feltville.`;
    }
    return `${resident.name}, from ${resident.hometown}. Now living at ${address} in ${zone?.name || "Feltville"}. ${blurbSentence(zone)}`;
  }
  if (plot.prestige) {
    return `${plot.prestige}, one of one in Feltville, is still open. ${blurbSentence(zone)} Claim it for $${plot.price}.`;
  }
  return `An open home at ${address} in ${zone?.name || "Feltville"}. ${blurbSentence(zone)} Claim it for $${plot.price} and move your puppet in.`;
}

// The share metadata for one home, as a Next metadata
// object: the plot page's own card. Both doors to a home
// serve this exact shape, /p/<plotId> from its
// generateMetadata and feltville.com/<handle> from the
// handle page's, so a shared link carries the same card
// whichever address the resident pasted. The image is the
// plot's own OG image route; the handle path points at it
// too, because the picture is the home's, not the door's.
export function plotShareMetadata(plotId, share) {
  const title = shareTitle(share);
  const description = shareDescription(share);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "Feltville",
      type: "website",
      images: [
        {
          url: `/p/${plotId}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`/p/${plotId}/opengraph-image`],
    },
  };
}
