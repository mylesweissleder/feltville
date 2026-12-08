// Mail templates and decisions: the words the outbox sends.
//
// Feltville writes five letters: the deed welcome when a home
// is claimed, the stitch alert when a visible stitch lands on a
// claimed home, the proof ready letter when the workshop
// finishes a puppet, the weekly roundup that carries the
// waves (a wave never earns a letter of its own), and the
// giveaway open letter, the one shot the doorbell list asked
// for at the builder proof, and the block party announcement
// that tells a street its block filled up. A sixth note is not a letter to a
// resident at all: the ops alert, which goes to the workshop's
// own inbox when a Crew Shot cannot be made, so a failed
// picture is heard about instead of sitting silent in the
// queue. Everything in this
// file is pure: given the facts of a claim, a stitch, or a week
// of news, it decides whether a letter goes out and writes the
// letter itself. lib/mail.js does the sending and the logging.
//
// The copy rules for mail, as ruled:
// - Buttons and links use plain action words a stranger
//   understands at a glance: "See your stitch", "Visit your
//   home", "Wave back". The playful brand lines stay on the
//   site; they are never email subjects or buttons.
// - The locked hero and pitch are not used as subject lines.
// - Seventh grade reading level, short sentences, and no em
//   dashes anywhere, subjects included. The test suite scans
//   every template for one.
// - Plain text is the letter. The HTML twin is the same words
//   in the felt dress below: one stitched card shell every
//   letter shares. Presentation only; the words, links, and
//   subjects are the text twin's, unchanged.
//
// This module imports only the village plot data, so
// scripts/test-mail.mjs can exercise it directly. The queries
// and the provider call live in lib/mail.js, server only.

import { PLOT_BY_ID } from "./village.js";
import { residentSettledIn } from "./dwelling.js";

export const SITE_URL = "https://feltville.com";

// The weekly roundup's first window: with no earlier run to
// read a watermark from, the first digest looks back one week.
export const DIGEST_LOOKBACK_MS = 7 * 24 * 3600 * 1000;
// How many stitch texts a roundup quotes. Counts carry the
// week; the quotes are a taste, not the whole fence.
export const DIGEST_STITCH_QUOTES = 3;

// A home's address the way the deed says it: number, street.
// An unknown plot (never in practice; claims are checked
// against the plot list first) falls back to plain words.
export function addressForPlot(plotId) {
  const plot = PLOT_BY_ID[plotId];
  if (!plot) return "your home in Feltville";
  return `${plot.number} ${plot.street}`;
}

// The permanent link, stated plainly in every letter: the
// resident's name on the door when they hold a handle, else
// the plot page. Both are forever addresses; the handle is
// the one you can say out loud.
export function permanentLink({ handle, plotId } = {}) {
  const h = String(handle || "").trim().toLowerCase();
  if (h) return `${SITE_URL}/${h}`;
  return `${SITE_URL}/p/${plotId}`;
}

// A one tap consent link: the token is the credential, the
// way the gift reveal links work, and the action word says
// which way the tap points. 'in' says yes to the Gazette;
// 'out' stops the roundup and the paper both.
export function consentUrl(token, action) {
  return `${SITE_URL}/api/consent?t=${encodeURIComponent(String(token || ""))}&a=${action === "out" ? "out" : "in"}`;
}

// Which welcome a claim earns. A gift claim was paid for by
// its giver; a giveaway claim is one of the first 100 free
// founding homes; anything else is a plain paid claim. The
// gift reading wins when both flags somehow ride one claim:
// a gift is never a giveaway claim in the register (the claim
// route refuses the mix), and the giver deserves the line.
export function welcomeKindForClaim({ gift = false, giveaway = false } = {}) {
  if (gift) return "gift";
  if (giveaway) return "giveaway";
  return "paid";
}

// ----------------------------------------------------------------
// Small shared pieces.

function esc(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function firstNameOf(name) {
  const clean = String(name || "").trim();
  return clean || "neighbor";
}

// ----------------------------------------------------------------
// The HTML dress: one felt shell every letter wears.
//
// The same words as the text letter, set in a card that reads
// as a stitched felt patch: a Village Cream page, a Surface
// card with a dashed rust border (the stitching, the brand's
// core motif, drawn with a border because email has no
// pictures to lean on), a stitched header row with the
// Stitched Pin and the Feltville wordmark, and the locked
// tagline quiet in the footer. Email safe construction:
// tables for layout, inline CSS only, 600px at the widest,
// no web fonts, no background images, and explicit colors on
// the page and the card so dark mode clients do not invert
// the letter into mud. The color-scheme meta asks clients to
// keep the letter light, as it was made.
//
// Lines render by kind:
// - A plain line is text; a line that is only a web address
//   becomes a link wearing its own address as its words.
// - A line shaped { cta, url } is a button. The letter's
//   first button is filled rust with Thread Cream words.
//   Later buttons are stitched outline buttons, rust words
//   on the card. A button whose words start with "Stop" is
//   no button at all: it renders as a small quiet link in
//   Soft Muted, the way a way out should look.
// Every href is the exact address the text twin prints.

const MAIL_PAGE = "#FAF6EF"; // Village Cream
const MAIL_CARD = "#FFFDF6"; // Surface
const MAIL_INK = "#2E2620"; // Warm Charcoal
const MAIL_RUST = "#B4552D"; // Village Rust
const MAIL_THREAD = "#FFF6E3"; // Thread Cream
const MAIL_LINE = "#DDD2BD"; // Soft line
const MAIL_MUTED = "#6F6455"; // Soft Muted
const MAIL_BODY_FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MAIL_SERIF = "Georgia, 'Times New Roman', serif";

// The Stitched Pin, inline from the brand kit's primary
// mark. Apple Mail and many clients draw inline SVG; where
// a client strips it, the wordmark beside it carries the
// header on its own and nothing breaks.
const MAIL_PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 256 256" role="img" aria-label="Feltville">' +
  "<title>Feltville</title>" +
  '<path d="M128 22 C87 22 54 55 54 96 C54 154 128 234 128 234 C128 234 202 154 202 96 C202 55 169 22 128 22 Z" fill="#B4552D"/>' +
  '<g transform="translate(128 100) scale(0.85) translate(-128 -100)">' +
  '<path d="M128 22 C87 22 54 55 54 96 C54 154 128 234 128 234 C128 234 202 154 202 96 C202 55 169 22 128 22 Z" fill="none" stroke="#FFF6E3" stroke-width="5" stroke-dasharray="11 8" stroke-linecap="round"/>' +
  "</g>" +
  '<circle cx="128" cy="96" r="49" fill="#ECCF92"/>' +
  '<circle cx="107" cy="89" r="11" fill="#2E2620"/>' +
  '<circle cx="149" cy="89" r="11" fill="#2E2620"/>' +
  '<circle cx="103.6" cy="89" r="2.3" fill="#ECCF92"/>' +
  '<circle cx="110.4" cy="89" r="2.3" fill="#ECCF92"/>' +
  '<circle cx="145.6" cy="89" r="2.3" fill="#ECCF92"/>' +
  '<circle cx="152.4" cy="89" r="2.3" fill="#ECCF92"/>' +
  '<path d="M103 113 Q128 135 153 113" fill="none" stroke="#2E2620" stroke-width="6" stroke-dasharray="9.5 6.5" stroke-linecap="round"/>' +
  "</svg>";

function mailButtonHtml({ cta, url }, primary) {
  const label = esc(cta);
  const href = esc(url);
  const cell = primary
    ? `bgcolor="${MAIL_RUST}" style="border-radius: 999px; background-color: ${MAIL_RUST};"`
    : `style="border-radius: 999px; border: 2px dashed ${MAIL_RUST}; background-color: ${MAIL_CARD};"`;
  const words = primary
    ? `display: inline-block; padding: 12px 28px; font-family: ${MAIL_BODY_FONT}; font-size: 16px; font-weight: bold; line-height: 1.25; color: ${MAIL_THREAD}; text-decoration: none;`
    : `display: inline-block; padding: 10px 24px; font-family: ${MAIL_BODY_FONT}; font-size: 15px; font-weight: bold; line-height: 1.25; color: ${MAIL_RUST}; text-decoration: none;`;
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 6px 0;">',
    "<tr>",
    `<td align="center" ${cell}>`,
    `<a href="${href}" target="_blank" style="${words}">${label}</a>`,
    "</td>",
    "</tr>",
    "</table>",
  ].join("");
}

function mailStopLinkHtml({ cta, url }) {
  return `<a href="${esc(url)}" target="_blank" style="font-size: 13px; color: ${MAIL_MUTED}; text-decoration: underline;">${esc(cta)}</a>`;
}

// One block of the letter: text lines gather into a
// paragraph, and a button or stop line stands on its own
// between the text that leads to it and the text after.
function mailBlockHtml(block, state) {
  const fragments = [];
  let textRun = [];
  const flush = () => {
    if (!textRun.length) return;
    const lines = textRun.map((line) => {
      const text = String(line);
      if (/^https:\/\/\S+$/.test(text.trim())) {
        const href = esc(text.trim());
        return `<a href="${href}" target="_blank" style="color: ${MAIL_RUST}; text-decoration: underline;">${href}</a>`;
      }
      return esc(text);
    });
    fragments.push(`<p style="margin: 0;">${lines.join("<br>\n")}</p>`);
    textRun = [];
  };
  for (const line of block) {
    if (line && typeof line === "object") {
      flush();
      if (/^Stop\b/.test(String(line.cta || ""))) {
        fragments.push(`<p style="margin: 2px 0 0 0;">${mailStopLinkHtml(line)}</p>`);
      } else {
        fragments.push(mailButtonHtml(line, !state.primaryUsed));
        state.primaryUsed = true;
      }
    } else {
      textRun.push(line);
    }
  }
  flush();
  return `<div style="margin: 0 0 18px 0;">${fragments.join("\n")}</div>`;
}

function mailHtml(blocks) {
  const state = { primaryUsed: false };
  const body = blocks.map((block) => mailBlockHtml(block, state)).join("\n");
  const header = [
    `<div style="margin: 0 0 20px 0; padding: 0 0 16px 0; border-bottom: 2px dashed ${MAIL_LINE};">`,
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0">',
    "<tr>",
    `<td style="vertical-align: middle; padding: 0 12px 0 0;">${MAIL_PIN_SVG}</td>`,
    `<td style="vertical-align: middle; font-family: ${MAIL_SERIF}; font-size: 30px; font-weight: bold; letter-spacing: 0.5px; color: ${MAIL_RUST};">Feltville</td>`,
    "</tr>",
    "</table>",
    "</div>",
  ].join("");
  const footer = [
    `<div style="margin: 6px 0 0 0; padding: 16px 0 0 0; border-top: 2px dashed ${MAIL_LINE};">`,
    `<p style="margin: 0; font-size: 13px; color: ${MAIL_MUTED};">Real people. Felt lives. Good neighbors.</p>`,
    "</div>",
  ].join("");
  return [
    "<!doctype html>",
    '<html xmlns="http://www.w3.org/1999/xhtml" lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light">',
    '<meta name="supported-color-schemes" content="light">',
    "<title>Feltville</title>",
    "</head>",
    `<body style="margin: 0; padding: 0; background-color: ${MAIL_PAGE};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${MAIL_PAGE};">`,
    "<tr>",
    '<td align="center" style="padding: 24px 12px;">',
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 600px; background-color: ${MAIL_CARD}; border: 2px dashed ${MAIL_RUST}; border-radius: 14px;">`,
    "<tr>",
    `<td style="padding: 30px 34px 26px 34px; font-family: ${MAIL_BODY_FONT}; font-size: 16px; line-height: 1.5; color: ${MAIL_INK};">`,
    header,
    body,
    footer,
    "</td>",
    "</tr>",
    "</table>",
    "</td>",
    "</tr>",
    "</table>",
    "</body>",
    "</html>",
  ].join("\n");
}

// The text twin of the same blocks: a cta line reads as its
// words, a colon, and the address, the way plain text letters
// have always carried a link.
function mailText(blocks) {
  return blocks
    .map((block) =>
      block
        .map((line) => {
          if (line && typeof line === "object") return `${line.cta}: ${line.url}`;
          return String(line);
        })
        .join("\n")
    )
    .join("\n\n");
}

function counted(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// ----------------------------------------------------------------
// 1. The deed welcome.

// The welcome letter for one fresh claim. nameLevel says the
// claim reached the $5 level, where the name on the door is
// picked; signLevel says the claim carries a sign (the $5
// level, or a giveaway claim at any price, mirroring
// claimLevel in lib/settle.js). The steps a resident is handed
// match what their level lets them do: nobody is sent to set
// a sign their level refuses. gazetteAskUrl, when the outbox could
// ready a consent token for this resident, carries the
// Gazette ask: the one opt-in Feltville ever requests, asked
// once, in this letter, with a one tap yes. societyAskUrl,
// readied the same way on the resident's society row, carries
// the Society ask: a one tap yes onto the interest list,
// interest only, no payment and nothing started. Without a
// token (no register behind the send) the letter simply does
// not ask; it never prints a link that cannot work.
//
// secondHome says this claim is one of the person's second
// homes (lib/mainHome.js): live, not their main home, with a
// main home standing elsewhere. The handle belongs to the
// person and resolves to the main home, so a second home's
// letter must not send its visit link there: the link is
// this home's own plot page, and the words name this home a
// second home instead of calling it the home page the
// handle points at. A main home's letter (every first claim
// included) is exactly what it has always been.
export function welcomeMail({ to, name, plotId, handle, kind = "paid", giverName, nameLevel = false, signLevel = false, gazetteAskUrl = null, societyAskUrl = null, secondHome = false } = {}) {
  const link = secondHome ? `${SITE_URL}/p/${plotId}` : permanentLink({ handle, plotId });
  const address = addressForPlot(plotId);
  const who = firstNameOf(name);

  const blocks = [[`Hi ${who},`]];
  blocks.push([
    secondHome
      ? `Welcome home. This is your second home, at ${address}, Feltville.`
      : `Welcome home. You live at ${address}, Feltville now.`,
  ]);
  if (kind === "gift") {
    blocks.push([
      giverName
        ? `This home came as a gift from ${String(giverName).trim()}.`
        : "This home came as a gift.",
    ]);
  } else if (kind === "giveaway") {
    blocks.push(["This home was free. It is one of the first 100 founding giveaway homes."]);
  }
  blocks.push([
    secondHome
      ? "Your second home has a page of its own. It holds your puppet, your sign, and your links. Neighbors can wave and leave a stitch when they visit. It is this home's permanent link. It never moves. Put it in your bio:"
      : "Your home page holds your puppet, your sign, and your links. Neighbors can wave and leave a stitch when they visit. It is also your permanent link. It never moves. Put it in your bio:",
    link,
  ]);
  // Two links, one home, said out loud (Myles, 2026-12-07):
  // every home has its own plot address, and a resident with
  // a name on the door has a second link with their name on
  // it. Both land on the same home. The letter names the pair
  // in whichever half the reader is holding, so nobody pastes
  // the plain address into a bio and never learns the name
  // link exists, and nobody wonders which one is real.
  if (secondHome) {
    blocks.push([
      "Your name link still points at your main home. Each home has its own address, and this one is this home's.",
    ]);
  } else if (handle) {
    blocks.push([
      `That link is your name. Your home has its own address too, ${SITE_URL}/p/${plotId}. Both links go to the same home. The name is the one to say out loud.`,
    ]);
  } else {
    blocks.push([
      "That link is your home's own address. When you pick your name, you get a second link with your name on it. Both links go to the same home. The name is the one to say out loud.",
    ]);
  }

  const signStep = "Set the sign by your door. It can say anything you want the village to hear.";
  const waveStep = "Wave at a neighbor. It takes one tap and no words.";
  const meetStep = "Meet the street. Every home near yours is one tap away.";
  const steps = nameLevel
    ? ["Pick your name on the door. Your name becomes your link, so friends can find you by name.", signStep, waveStep]
    : signLevel
      ? [signStep, waveStep, meetStep]
      : [
          "Add your links to your door, so your people can find your other pages.",
          waveStep,
          meetStep,
        ];
  blocks.push(["Three small things to do next:", ...steps.map((s, i) => `${i + 1}. ${s}`)]);
  blocks.push([{ cta: "Visit your home", url: link }]);
  if (societyAskUrl) {
    blocks.push([
      "Want a little more magic? The Feltville Society is coming. It brings the village paper every month and seasonal changes to your home. It brings extra wardrobe for your puppet, and first word on new land. The founding rate will be $5 a month. We are making the list now. No payment today.",
      { cta: "Count Me In", url: String(societyAskUrl) },
      "That tap only puts your name on the list. It starts nothing, and there is nothing to cancel.",
    ]);
  }
  if (gazetteAskUrl) {
    blocks.push([
      "One more thing, and only if you want it. The village has a paper, the Gazette. It is free, and we send it only when there is news worth sending.",
      { cta: "Yes, send me the Gazette", url: String(gazetteAskUrl) },
      "No tap, no paper. That is the whole deal.",
    ]);
  }
  blocks.push(["Feltville"]);

  return {
    to: String(to || "").trim(),
    subject: "Welcome home",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 2. The stitch alert.

// Whether a fresh stitch earns its owner a letter. Cast homes
// have no claim and no owner, so they never alert. A hidden
// stitch is not news. And nobody is told about their own
// stitch: you know what you wrote.
export function stitchAlertDecision({ claim, authorEmail, note } = {}) {
  if (!claim || !claim.email) return { send: false, reason: "no-owner" };
  if (!note || note.hidden) return { send: false, reason: "hidden" };
  const owner = String(claim.email || "").trim().toLowerCase();
  const author = String(authorEmail || "").trim().toLowerCase();
  if (author && author === owner) return { send: false, reason: "own-stitch" };
  return { send: true, reason: null };
}

// The stitch alert letter. The author is named the way the
// village shows them: their @handle when they hold one, else
// the name they signed with. The route resolves that display
// before calling; this writes the letter from it.
export function stitchAlertMail({ to, ownerName, plotId, handle, stitchBody, authorDisplay } = {}) {
  const link = permanentLink({ handle, plotId });
  const address = addressForPlot(plotId);
  const who = firstNameOf(ownerName);
  const author = String(authorDisplay || "").trim() || "A neighbor";

  const blocks = [
    [`Hi ${who},`],
    [`${author} left a stitch on your door at ${address}:`],
    ["A stitch is a short note a visitor sews onto your home page."],
    [`"${String(stitchBody || "").trim()}"`],
    [{ cta: "See your stitch", url: link }],
    ["Feltville"],
  ];

  return {
    to: String(to || "").trim(),
    subject: "Someone left a stitch on your door",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 3. The proof ready letter.

// Whether a finished puppet earns its resident a letter. The
// guard is the status change itself: a letter goes out only
// when a render moves INTO proof_ready from somewhere else.
// - A failed render never arrives here: it stays queued or
//   reroll_requested, and its toStatus is not proof_ready.
// - A doubled write is silent: a render already sitting at
//   proof_ready has no change to report.
// - An admin granted proof (the renders PATCH, the workshop's
//   by hand exception) is distinguishable by its source, and
//   it earns no letter: the workshop handles those residents
//   in person, and a letter from the machine would be a lie
//   about how the proof came to be.
export function proofReadyDecision({ fromStatus, toStatus, source } = {}) {
  if (toStatus !== "proof_ready") return { send: false, reason: "not-proof-ready" };
  if (fromStatus === "proof_ready") return { send: false, reason: "already-proof-ready" };
  if (source === "admin") return { send: false, reason: "admin-proof" };
  return { send: true, reason: null };
}

// Where a proof waits, as the address the proof ready letter
// links to. A claim render's proof sits on the resident's home
// card, so the letter lands on the home itself. A preview
// render's proof sits in the builder, and the builder finds it
// by the render id in the link: the same door the resident
// walks through to approve it or ask for one change. With
// neither fact on hand, the letter falls back to the front
// door rather than guessing.
export function proofLinkFor({ plotId, renderId } = {}) {
  const plot = String(plotId || "").trim();
  if (plot) return `${SITE_URL}/p/${plot}`;
  const id = Number(renderId);
  if (Number.isInteger(id) && id > 0) return `${SITE_URL}/?render=${id}#build`;
  return SITE_URL;
}

// The proof ready letter. One plain link, and it lands where
// the proof actually is: on the home card for a claim render,
// in the builder for a preview, never just the front door when
// the letter knows better. Approving the proof or asking for
// one change happens where the proof is. A preview render has
// no name on file, so the greeting falls back to a plain hello.
export function proofReadyMail({ to, name, plotId, renderId } = {}) {
  const who = String(name || "").trim();
  const link = proofLinkFor({ plotId, renderId });
  const placeLine = String(plotId || "").trim()
    ? "Your proof is on your home card, near the top."
    : Number.isInteger(Number(renderId)) && Number(renderId) > 0
      ? "Your proof is in the builder, right where you made it."
      : null;
  const blocks = [
    [who ? `Hi ${who},` : "Hi there,"],
    ["Your puppet is ready to see. The workshop made it from your photo, and it is waiting for you on the site."],
    ...(placeLine ? [[placeLine]] : []),
    [{ cta: "See your puppet", url: link }],
    ["If it feels like you, approve it. If it does not, ask for one change. Both happen right where the proof is."],
    ["Feltville"],
  ];

  return {
    to: String(to || "").trim(),
    subject: "Your puppet is ready to see",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 4. The weekly roundup.

// The window one digest run covers: from the last run's end
// to now, or one week back for the very first run. The
// watermark is what makes a wave or a stitch old news: once
// a run has covered a moment, the next run starts after it.
export function digestWindow({ lastEndMs = null, nowMs } = {}) {
  const untilMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const sinceMs =
    Number.isFinite(lastEndMs) && lastEndMs > 0 ? lastEndMs : untilMs - DIGEST_LOOKBACK_MS;
  return { sinceMs, untilMs };
}

// Whether the scheduled roundup should fire: the cron wakes
// weekly, and this is its whole judgment. A run less than
// six days old means the week is already covered (by the
// cron, or by a manual run a person chose to make), so the
// scheduled run stands down and mails nothing. Six days,
// not seven, so a slow week never quite swallows a letter.
export function digestScheduledDecision({ lastEndMs = null, nowMs } = {}) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (!Number.isFinite(lastEndMs) || !lastEndMs) return { fire: true, reason: "first" };
  const ageMs = now - lastEndMs;
  return ageMs >= 6 * 24 * 3600 * 1000
    ? { fire: true, reason: "due" }
    : { fire: false, reason: "recent" };
}

function rowTimeMs(row) {
  const v = row?.created_at;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

function inWindow(row, sinceMs, untilMs) {
  const t = rowTimeMs(row);
  return t > sinceMs && t <= untilMs;
}

// One owner's news in a window, from the village wide rows:
// the stitches and waves that landed on their homes, inside
// the window, minus their own. A stitch you left on your own
// door is not news, and neither is your own wave. Hidden
// stitches never count (the register read drops them too;
// the check here keeps the rule whole). Returns null when
// there is no news: since 2026-12-07 the run still writes
// to a quiet owner (the suggestion carries that letter);
// null here only means no stitches and no waves.
export function digestForOwner({ ownerEmail, plotIds, stitches, waves, sinceMs, untilMs } = {}) {
  const mine = new Set(Array.isArray(plotIds) ? plotIds : []);
  if (!mine.size) return null;
  const owner = String(ownerEmail || "").trim().toLowerCase();

  const myStitches = (Array.isArray(stitches) ? stitches : [])
    .filter(
      (s) =>
        s &&
        mine.has(s.plot_id) &&
        !s.hidden &&
        inWindow(s, sinceMs, untilMs) &&
        String(s.author_email || "").trim().toLowerCase() !== owner
    )
    .sort((a, b) => rowTimeMs(b) - rowTimeMs(a));
  const myWaves = (Array.isArray(waves) ? waves : []).filter(
    (w) =>
      w &&
      mine.has(w.plot_id) &&
      inWindow(w, sinceMs, untilMs) &&
      String(w.waver_email || "").trim().toLowerCase() !== owner
  );

  if (!myStitches.length && !myWaves.length) return null;
  return {
    stitchCount: myStitches.length,
    waveCount: myWaves.length,
    stitches: myStitches.slice(0, DIGEST_STITCH_QUOTES).map((s) => ({
      body: s.body,
      authorName: s.author_name || "A neighbor",
      plotId: s.plot_id,
    })),
  };
}

// The roundup letter for one owner with news. The link is the
// owner's permanent link, which lands on their earliest home;
// the news may span every home they hold. unsubscribeUrl is
// the owner's one tap way out: the roundup is service mail
// about their own home and goes to owners who never answered
// the Gazette ask too, so every letter carries its stop link,
// in the words and in the List-Unsubscribe header the sender
// sets from the same address.
export function digestMail({ to, name, plotId, handle, news, unsubscribeUrl = null, partyLines = [], suggestion = null, newNeighbors = 0 } = {}) {
  const link = permanentLink({ handle, plotId });
  const who = firstNameOf(name);
  const s = Math.max(0, Math.floor(news?.stitchCount) || 0);
  const w = Math.max(0, Math.floor(news?.waveCount) || 0);

  const parts = [];
  if (s) parts.push(counted(s, "new stitch", "new stitches"));
  if (w) parts.push(counted(w, "new wave", "new waves"));

  // Since 2026-12-07 the roundup goes to every resident, not
  // only the ones with news: a quiet week gets its own honest
  // line, and the letter earns its keep with the suggestion
  // below instead of pretending something happened.
  const blocks = [
    [`Hi ${who},`],
    [
      parts.length
        ? `Your village this week: ${parts.join(" and ")} on your ${news?.homeCount > 1 ? "homes" : "home"}.`
        : "A quiet week on your street. The village is still here.",
    ],
  ];
  const quotes = Array.isArray(news?.stitches) ? news.stitches : [];
  if (quotes.length) {
    blocks.push([
      "A few of the stitches:",
      ...quotes.map((q) => `"${String(q.body || "").trim()}" left by ${q.authorName || "A neighbor"}`),
    ]);
  }
  const arrived = Math.max(0, Math.floor(newNeighbors) || 0);
  if (arrived) {
    blocks.push([
      `${counted(arrived, "new neighbor", "new neighbors")} moved in this week. The village is growing.`,
    ]);
  }
  // One small thing for your home: the retention heart of
  // the letter (lib/homeSuggestions.js picks it). It rides
  // every letter, news or quiet, and the button below lands
  // on the home where the doing happens.
  const suggestionLine = String(suggestion?.line || "").trim();
  if (suggestionLine) {
    blocks.push(["One small thing for your home:", suggestionLine]);
  }
  // Block party news rides the roundup: a street that filled
  // up and threw its party is village news, computed from the
  // party register by the digest run (lib/parties.js) and
  // handed over as finished lines. No party, no block: the
  // letter is exactly what it was before parties existed.
  const parties = (Array.isArray(partyLines) ? partyLines : []).filter((l) => String(l || "").trim());
  if (parties.length) {
    blocks.push(["News from the streets:", ...parties.map((l) => String(l).trim())]);
  }
  blocks.push([{ cta: "Visit your home", url: link }]);
  blocks.push([{ cta: "Wave back", url: link }]);
  if (unsubscribeUrl) {
    blocks.push([
      "This letter comes because the village moved around your home. If you would rather it did not:",
      { cta: "Stop the village roundup", url: String(unsubscribeUrl) },
    ]);
  }
  blocks.push(["Feltville"]);

  return {
    to: String(to || "").trim(),
    subject: "Your village this week",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 4b. The home nudge: one letter, once, a few days after a
// claim, when the home is still unfinished (Myles,
// 2026-12-08: prompt them until it is done, but as one knock,
// not a chase). Two shapes, picked by the home's first gap:
// no puppet yet, the face letter; a puppet but no sign, link,
// or bio, the tent letter, because an unsettled home still
// wears its tent (lib/dwelling.js). The window is days 3 to
// 14 after the claim: sooner is pushy, later is archaeology.
// The run (lib/mail.js) dedupes on the mail log, so no
// resident ever gets two.

export const HOME_NUDGE_EARLIEST_MS = 3 * 24 * 3600 * 1000;
export const HOME_NUDGE_LATEST_MS = 14 * 24 * 3600 * 1000;

export function homeNudgeKind({ claim, nowMs } = {}) {
  if (!claim) return null;
  const createdMs = claim.created_at ? new Date(claim.created_at).getTime() : NaN;
  if (!Number.isFinite(createdMs)) return null;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const age = now - createdMs;
  if (age < HOME_NUDGE_EARLIEST_MS || age > HOME_NUDGE_LATEST_MS) return null;
  if (claim.render_status !== "live" || !claim.puppet_image_url) return "puppet";
  if (!residentSettledIn(claim)) return "settle";
  return null;
}

// The second letter in the same arc (Myles, 2026-12-08):
// once the face is on and the home is settled, the house
// itself gets its knock, but only while it is still the
// plain dealt house, no picks and no custom render. The
// letter presents the fork as two buttons: the ready-made
// path (keep the house, pick a door, a roof, a garden) or
// the custom path (a photo of a house you love, felted by
// the workshop). Window: days 10 to 28. One letter, ever,
// deduped on its own mail log kind.
export const HOUSE_NUDGE_EARLIEST_MS = 10 * 24 * 3600 * 1000;
export const HOUSE_NUDGE_LATEST_MS = 28 * 24 * 3600 * 1000;

export function houseNudgeDue({ claim, housePicks, nowMs } = {}) {
  if (!claim) return false;
  const createdMs = claim.created_at ? new Date(claim.created_at).getTime() : NaN;
  if (!Number.isFinite(createdMs)) return false;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const age = now - createdMs;
  if (age < HOUSE_NUDGE_EARLIEST_MS || age > HOUSE_NUDGE_LATEST_MS) return false;
  if (claim.render_status !== "live" || !claim.puppet_image_url) return false;
  if (!residentSettledIn(claim)) return false;
  if (claim.house_image_url) return false;
  if (housePicks && (housePicks.door || housePicks.roof || housePicks.garden)) return false;
  return true;
}

export function houseChoiceMail({ to, name, plotId, handle, unsubscribeUrl = null } = {}) {
  const link = permanentLink({ handle, plotId });
  const who = firstNameOf(name);
  const blocks = [
    [`Hi ${who},`],
    [
      "Your home is lived in. The house on it is still the one we dealt you, and there are two ways to make it yours.",
      "Pick a ready-made look: keep the house, choose your own door, roof, and garden. Or make your own: send a photo of a house you love and the workshop will felt it. You get three proofs, and the one you approve is the one that moves in.",
    ],
    [{ cta: "Pick a ready-made house", url: link }],
    [{ cta: "Make mine from a photo", url: link }],
  ];
  if (unsubscribeUrl) {
    blocks.push([
      "This is a one time note about your own home. If the village letters are not for you:",
      { cta: "Stop the village letters", url: String(unsubscribeUrl) },
    ]);
  }
  blocks.push(["Feltville"]);
  return {
    to: String(to || "").trim(),
    subject: "Your house could look more like you",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

export function homeNudgeMail({ to, name, plotId, handle, kind, unsubscribeUrl = null } = {}) {
  const link = permanentLink({ handle, plotId });
  const who = firstNameOf(name);
  const puppet = kind === "puppet";
  const blocks = [
    [`Hi ${who},`],
    puppet
      ? [
          "Your home is up, and a friendly stand-in is holding your place in the window. The real face is still to come: yours.",
          "Making your puppet takes about a minute. Add your photo, see the proof, approve it, and your own felt face moves in. It is the difference between a home someone claimed and a home somebody lives in.",
        ]
      : [
          "Your puppet is in, and your home is still wearing its tent. A tent means nobody has settled in yet, and the fix is small and kind of fun.",
          "Hang a sign over your door, add a link or two, or write one line about you. Any one of the three raises your house, and your street starts to look lived in.",
        ],
    [{ cta: puppet ? "Make your puppet" : "Settle in", url: link }],
  ];
  if (unsubscribeUrl) {
    blocks.push([
      "This is a one time note about your own home. If the village letters are not for you:",
      { cta: "Stop the village letters", url: String(unsubscribeUrl) },
    ]);
  }
  blocks.push(["Feltville"]);
  return {
    to: String(to || "").trim(),
    subject: puppet ? "Your home is waiting for its face" : "Your house is still a tent",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 5. The giveaway open letter.

// The one email the doorbell list exists for. A visitor made
// a puppet before the doors opened and tapped yes to exactly
// this: one email, the morning the founding giveaway opens.
// The letter says the giveaway is open, says what is free,
// and carries one plain link to the front door, where the
// claiming happens. It also says, plainly, that this was the
// one email they asked for: the list sends nothing else, ever.
// stopUrl is the one tap way off the list for good (the
// giveaway_alert consent row's own out link); without a token
// behind the send, the letter simply does not print a link
// that cannot work.
export function giveawayOpenMail({ to, stopUrl = null } = {}) {
  const blocks = [
    ["Hi there,"],
    ["Doors are open in Feltville. The founding giveaway is live, and the first 100 homes are free."],
    ["Pick your home, claim it, and it is yours for good. No card, no catch."],
    [{ cta: "Claim your free home", url: `${SITE_URL}/` }],
    ["You asked for this one email when your puppet was made. This is that email. This list sends nothing else."],
  ];
  if (stopUrl) {
    blocks.push([
      "If you want your name off this list for good, one tap does it:",
      { cta: "Stop this list", url: String(stopUrl) },
    ]);
  }
  blocks.push(["Feltville"]);

  return {
    to: String(to || "").trim(),
    subject: "Doors are open in Feltville",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 7. The block party announcement.

// A date the way a letter says it: "Monday, December 14".
// Formatted in UTC so the words match the register's own
// timestamps wherever the letter is written.
export function mailDateLabel(value) {
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

// The letter that tells a street its block filled up and the
// party is on. It goes once to each real resident of the
// block when the party is scheduled (the send run in
// lib/parties.js stamps each invite as its letter lands, so
// it can never go twice). It states, up front: the street,
// the week the party runs, that the portrait is the prize
// and free, the day the portrait will be made, and the one
// tap that leaves a resident out of the portrait. Opting out
// touches the portrait only: the party, the wall, and the
// resident's home are theirs either way, and the letter
// says so.
export function partyAnnouncementMail({ to, name, street, startsOn, endsOn, portraitOn, optOutUrl = null, wallUrl = null } = {}) {
  const who = firstNameOf(name);
  const streetName = String(street || "").trim() || "Your street";
  const blocks = [
    [`Hi ${who},`],
    [`Your street filled up. Every home on ${streetName} has a resident now, so ${streetName} is having a block party.`],
    [
      `The party runs for a week, from ${mailDateLabel(startsOn)} to ${mailDateLabel(endsOn)}. The street is dressed on the map, and the party wall is open. Anyone in the village can leave a stitch on it.`,
    ],
  ];
  if (wallUrl) {
    blocks.push([{ cta: "Visit the party wall", url: String(wallUrl) }]);
  }
  blocks.push([
    `The prize is a portrait of every puppet on the street, made by the workshop. It is free. The portrait will be made on ${mailDateLabel(portraitOn)}, and you are in it.`,
  ]);
  if (optOutUrl) {
    blocks.push([
      "If you would rather not be in the picture, one tap leaves you out:",
      { cta: "Keep me out of the portrait", url: String(optOutUrl) },
      "That tap is about the portrait only. The party, the wall, and your home are yours either way.",
    ]);
  }
  blocks.push(["Feltville"]);

  return {
    to: String(to || "").trim(),
    subject: "Your street is having a block party",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// 6. The ops alert: a Crew Shot that could not be made.

// The one note the outbox sends to Feltville itself. A Crew
// Shot order whose making fails already carries the reason
// on its row in the workshop queue, but a row nobody reads
// is silent, and the orderer paid $5 for that picture. So
// the failure also writes to hello@feltville.com (the
// workshop's inbox, which forwards to Myles): the order, the
// size of the crew, and what the maker said, in plain words.
// The orderer's own page shows them the snag line (lib/crew.js
// carries that copy); this note is how the human who can fix
// it hears about it the same hour.
export function crewFailureAlertMail({ orderId, crewSize, error } = {}) {
  const size = Number.isFinite(Number(crewSize)) ? Math.max(0, Math.floor(Number(crewSize))) : 0;
  const reason = String(error || "").trim() || "The maker gave no reason.";
  const orderLabel = orderId != null && orderId !== "" ? `#${orderId}` : "unknown";
  const blocks = [
    ["A Crew Shot could not be made."],
    [`Order ${orderLabel}. The crew has ${size} ${size === 1 ? "person" : "people"}.`],
    [`What the maker said: ${reason}`],
    [
      "The order is still in the workshop queue, with the reason on its row.",
      "The orderer's page now shows that the workshop hit a snag and that we are on it.",
    ],
    ["Feltville"],
  ];

  return {
    to: "hello@feltville.com",
    subject: `Crew Shot order ${orderLabel} could not be made`,
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}

// ----------------------------------------------------------------
// The name on the door letter. Fired once, when a resident
// picks a name for the first time (the handles route, on a
// first claim only, never on a rename). The welcome letter
// cannot carry this link: it is written the moment the home
// is claimed, and the name is picked after. So the name gets
// its own short letter, carrying the link the resident should
// actually put in their bio, and saying plainly that the
// home's own address still works and both go to the same
// home (Myles, 2026-12-07: make the two links clear).
export function handleClaimedMail({ to, name, handle, plotId } = {}) {
  const h = String(handle || "").trim().toLowerCase();
  const link = `${SITE_URL}/${h}`;
  const address = addressForPlot(plotId);
  const who = firstNameOf(name);
  const blocks = [
    [`Hi ${who},`],
    [`Your name is on the door. ${link} is your link now.`],
    [`It takes friends straight to your home at ${address}. Put this one in your bio.`],
    [
      `Your home's own address, ${SITE_URL}/p/${plotId}, still works. Both links go to the same home, and neither one ever moves.`,
    ],
    [{ cta: "Visit your home", url: link }],
    ["Feltville"],
  ];

  return {
    to: String(to || "").trim(),
    subject: "Your name is on the door",
    text: mailText(blocks),
    html: mailHtml(blocks),
  };
}
