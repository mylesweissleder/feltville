// Settling in: what a resident adds to their home after the claim.
//
// The funnel flip made the claim itself small: a puppet, a name, a
// home. The sign, the links, the song or video card, the dress
// up choices, and the bio are not claim steps any more; they are
// settling in, done from the home page once the resident has
// moved in. This module holds the rules for that second act.
//
// The level rules are the claim's own rules, read off the stored
// claim, unchanged:
// - The sign rides the $5 level ("Make yourself at home"), with
//   the founding giveaway's one exception: a giveaway claim
//   carries its sign at any price (lib/giveaway.js). The sign's
//   kind (lib/signKind.js: an ask, a give, or no kind) rides the
//   sign itself: it is set with the sign, gated with the sign,
//   and cleared when the sign is cleared.
// - Links follow the tier: the basic set (BASIC_LINK_LIMIT plain
//   links) under the level, the full set (MAX_LINKS, one featured
//   big button, the embed slot) at it.
// - Dress up is the puppet spec. It was never tier gated; a
//   resident may re-dress their puppet any time, and the values
//   are clamped to the same choice lists the builder offers.
// - The bio is the resident in their own words, under their
//   name on the home page. It is identity, not a feature, so it
//   is free at every level and never tier gated; it answers
//   only to the published text filter and its length cap.
//
// The gate is the claim email, the same owner gate the Stitches
// door runs (ownerGateCheck in lib/guestbook.js), checked in the
// route before any of this is consulted. Nothing here loosens a
// rule the claims route enforces: the published text filter, the
// link clamping, and the embed allowlist are the village's own
// functions, shared, not copied.
//
// The pure rules at the top import only village data, so
// scripts/test-handles.mjs can exercise them directly (the flip's
// claim defaults and the settling gates are covered there). The
// queries below take the Neon sql client and are server only;
// the settle gate also reads the occupancy rule from
// lib/claimCaps.js, so it settles the claim that still holds
// the home and no other.

import {
  FELT_COLORS,
  HAIR_STYLES,
  HAIR_COLORS,
  OUTFITS,
  PROPS,
  POSES,
  MAX_LINKS,
  BASIC_LINK_LIMIT,
  SIGN_PAINTER_COPY,
  PLOT_BY_ID,
  cleanMessage,
  cleanLinks,
  cleanEmbedUrl,
  publishedTextIssue,
  starMildWords,
} from "./village.js";
import { claimOccupiesHome } from "./claimCaps.js";
import { cleanHousePicks } from "./houseVariant.js";
import { cleanSignKind } from "./signKind.js";

// The level a stored claim sits at, for settling in. tier_price
// is the stored truth: the home's price, the upgraded $5, the
// gift's price, or (for a giveaway claim) the home's own price
// beside the giveaway flag. fullTier mirrors the claims route's
// own derivation; signIncluded adds the giveaway exception.
export function claimLevel(claim) {
  const tierPrice = Number(claim?.tier_price) || 0;
  const fullTier = tierPrice >= 5;
  return {
    tierPrice,
    fullTier,
    signIncluded: fullTier || Boolean(claim?.giveaway),
    linkLimit: fullTier ? MAX_LINKS : BASIC_LINK_LIMIT,
    embedIncluded: fullTier,
  };
}

// The claim as it stands when nothing has been settled yet: no
// sign, no links, no card, the default puppet. The flip's promise
// is that a claim in exactly this shape succeeds and the home is
// whole; everything else is added from inside.
export function emptySettleFields() {
  return { message: null, signKind: null, links: [], embedUrl: null, bio: null };
}

// The bio cap: room for a line or two about the resident, not
// an essay. The editor counts against the same number.
export const BIO_MAX = 240;

// A bio, cleaned: trimmed, one mild word starred the way the
// sign painter stars it, and empty reads as no bio at all, so
// clearing the field clears the page. The hard filter trips
// and the length cap are refused in validateSettlePatch before
// this runs, so what lands here is only ever a borderline bio.
export function cleanBio(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  return starMildWords(trimmed);
}

// Dress up, cleaned: only the known puppet fields, and only
// values from the builder's own choice lists. Anything else
// keeps the value the puppet already wears, so a settle write
// can never put a puppet in clothes that do not exist.
const PUPPET_CHOICES = {
  felt: FELT_COLORS,
  hair: HAIR_STYLES,
  hairColor: HAIR_COLORS,
  outfit: OUTFITS,
  prop: PROPS,
  pose: POSES,
};

export function cleanPuppetPatch(input, current) {
  const base = current && typeof current === "object" ? current : {};
  const out = { ...base };
  if (!input || typeof input !== "object") return out;
  for (const [key, choices] of Object.entries(PUPPET_CHOICES)) {
    if (typeof input[key] === "string" && choices.includes(input[key])) {
      out[key] = input[key];
    }
  }
  return out;
}

// Validate one settling-in patch against the claim's level and
// clean what survives. The patch may carry any of message,
// signKind, links, embedUrl, puppet, bio; only the fields present are touched,
// so a resident can add their sign today and their links next
// week. Returns { ok, updates } or { ok: false, error, field }
// with the same copy the claims route uses, so a refusal reads
// the same in both doors.
export function validateSettlePatch({ claim, patch } = {}) {
  const level = claimLevel(claim);
  const p = patch && typeof patch === "object" ? patch : {};
  const updates = {};

  if (Object.prototype.hasOwnProperty.call(p, "message")) {
    const raw = String(p.message || "");
    const issue = publishedTextIssue(raw);
    if (issue && !issue.mild) {
      return { ok: false, error: SIGN_PAINTER_COPY, field: "message" };
    }
    const cleaned = cleanMessage(raw) || null;
    // Keeping the sign you already have is never a new sign: a
    // claim written before the flip may carry a stored message,
    // and re-saving it word for word must not strand the rest of
    // the patch behind the level gate.
    if (cleaned && !level.signIncluded && cleaned !== (claim?.message || null)) {
      return {
        ok: false,
        error: "The sign comes with Make yourself at home. This home is not at that level.",
        field: "message",
      };
    }
    updates.message = cleaned;
  }

  // The sign's kind (lib/signKind.js): an ask, a give, or no
  // kind at all, a plain message. The kind is part of the sign,
  // so it answers to the sign's own rules: it is cleaned to the
  // two kinds (anything else is no kind), it needs words to
  // carry it (a kind on an empty sign is no kind), and setting
  // one is a sign act, so the level gate that guards a new sign
  // guards a new kind on an old one too. A patch that does not
  // carry a kind leaves the stored kind standing, except that
  // clearing the sign clears its kind with it: a kind with no
  // sign under it is nothing.
  if (Object.prototype.hasOwnProperty.call(p, "signKind")) {
    const kind = cleanSignKind(p.signKind);
    const resulting = Object.prototype.hasOwnProperty.call(updates, "message")
      ? updates.message
      : claim?.message || null;
    if (kind && !resulting) {
      updates.sign_kind = null;
    } else if (kind && !level.signIncluded) {
      return {
        ok: false,
        error: "The sign comes with Make yourself at home. This home is not at that level.",
        field: "signKind",
      };
    } else {
      updates.sign_kind = kind;
    }
  } else if (
    Object.prototype.hasOwnProperty.call(updates, "message") &&
    !updates.message
  ) {
    updates.sign_kind = null;
  }

  if (Object.prototype.hasOwnProperty.call(p, "bio")) {
    const raw = String(p.bio || "");
    const issue = publishedTextIssue(raw);
    if (issue && !issue.mild) {
      return { ok: false, error: SIGN_PAINTER_COPY, field: "bio" };
    }
    if (raw.trim().length > BIO_MAX) {
      return {
        ok: false,
        error: `A bio is at most ${BIO_MAX} characters. Trim it a little and save again.`,
        field: "bio",
      };
    }
    // No level gate: the bio is free with every home.
    updates.bio = cleanBio(raw);
  }

  if (Object.prototype.hasOwnProperty.call(p, "links")) {
    const rawLinks = Array.isArray(p.links) ? p.links : [];
    if (rawLinks.some((l) => l && typeof l === "object" && publishedTextIssue(l.label || ""))) {
      return { ok: false, error: SIGN_PAINTER_COPY, field: "links" };
    }
    if (rawLinks.length > level.linkLimit) {
      return {
        ok: false,
        error: level.fullTier
          ? `A home page carries at most ${MAX_LINKS} links.`
          : `This home carries up to ${BASIC_LINK_LIMIT} links. Make yourself at home carries up to ${MAX_LINKS}.`,
        field: "links",
      };
    }
    if (!level.fullTier && rawLinks.some((l) => l && typeof l === "object" && l.featured)) {
      return { ok: false, error: "A shop sign link comes with Make yourself at home.", field: "links" };
    }
    updates.links = cleanLinks(rawLinks, level.linkLimit, level.fullTier);
  }

  if (Object.prototype.hasOwnProperty.call(p, "embedUrl")) {
    const cleaned = cleanEmbedUrl(p.embedUrl);
    if (cleaned && !level.embedIncluded) {
      return {
        ok: false,
        error: "The song or video card comes with Make yourself at home.",
        field: "embedUrl",
      };
    }
    updates.embed_url = cleaned;
  }

  if (Object.prototype.hasOwnProperty.call(p, "puppet")) {
    updates.puppet = cleanPuppetPatch(p.puppet, claim?.puppet);
  }

  // The house picks: the resident's own roof, door, and garden
  // for this plot's house (lib/houseVariant.js). No level gate:
  // the house is earned by settling in, not bought, so its
  // colors are free at every level like the bio. The picks are
  // cleaned against the plot's own zone tables, and they do not
  // ride the claims row: they live in plot_settings, per plot,
  // and the route writes them beside the claim update.
  if (Object.prototype.hasOwnProperty.call(p, "house")) {
    const zoneId = PLOT_BY_ID[claim?.plot_id]?.zoneId || null;
    updates.house = cleanHousePicks(p.house, zoneId);
  }

  return { ok: true, updates, level };
}

// ----------------------------------------------------------------
// Register query. Takes the Neon sql client from lib/db.js.

// Build the full update for a claim row from a validated patch:
// fields the patch did not touch keep the row's stored values.
export function settleUpdatesForRow(claim, updates) {
  const has = (k) => Object.prototype.hasOwnProperty.call(updates, k);
  return {
    message: has("message") ? updates.message : claim.message ?? null,
    sign_kind: has("sign_kind") ? updates.sign_kind : claim.sign_kind ?? null,
    links: has("links") ? updates.links : Array.isArray(claim.links) ? claim.links : [],
    embed_url: has("embed_url") ? updates.embed_url : claim.embed_url ?? null,
    puppet: has("puppet") ? updates.puppet : claim.puppet ?? null,
    bio: has("bio") ? updates.bio : claim.bio ?? null,
  };
}

export async function updateClaimSettled(sql, claimId, full) {
  const rows = await sql`
    UPDATE claims
    SET message = ${full.message},
        sign_kind = ${full.sign_kind},
        links = ${JSON.stringify(full.links)}::jsonb,
        embed_url = ${full.embed_url},
        puppet = ${full.puppet ? JSON.stringify(full.puppet) : null}::jsonb,
        bio = ${full.bio}
    WHERE id = ${claimId}
    RETURNING id, plot_id, resident_name, hometown, country, message, sign_kind, tier_price,
              links, embed_url, puppet, bio, status, render_status, puppet_image_url,
              gift_giver_name, giveaway, created_at
  `;
  return rows[0] || null;
}

// House picks, read and written against plot_settings, the
// per plot settings table the guestbook door already uses. A
// plot with no row, or a row whose picks were never set, reads
// as no picks: the house wears its dealt variant whole.
export async function getHousePicks(sql, plotId) {
  const rows = await sql`
    SELECT house_picks
    FROM plot_settings
    WHERE plot_id = ${plotId}
    LIMIT 1
  `;
  if (!rows.length) return null;
  const picks = rows[0].house_picks;
  return picks && typeof picks === "object" && Object.keys(picks).length ? picks : null;
}

export async function setHousePicks(sql, plotId, picks) {
  const clean = picks && typeof picks === "object" ? picks : {};
  const rows = await sql`
    INSERT INTO plot_settings (plot_id, house_picks)
    VALUES (${plotId}, ${JSON.stringify(clean)}::jsonb)
    ON CONFLICT (plot_id) DO UPDATE SET house_picks = EXCLUDED.house_picks
    RETURNING plot_id, house_picks
  `;
  return rows[0] || null;
}

// The stored claim row the settle route gates on: the claim with
// its email (server side only), its level fields, and its current
// settled values. A plot can carry old released rows beside its
// live claim (the register never deletes), so the row that gates
// settling is the one that still holds the home: a released
// claim's owner no longer settles here, and the live owner is
// never locked out by the old row.
export async function getClaimRowForSettle(sql, plotId) {
  const rows = await sql`
    SELECT id, plot_id, email, resident_name, hometown, message, sign_kind, tier_price,
           links, embed_url, puppet, bio, giveaway, payment_status, created_at
    FROM claims
    WHERE plot_id = ${plotId}
    ORDER BY created_at DESC
  `;
  return rows.find((r) => claimOccupiesHome(r)) || null;
}
