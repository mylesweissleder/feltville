// Mail templates and decisions: the words the outbox sends.
//
// Feltville writes five letters: the deed welcome when a home
// is claimed, the stitch alert when a visible stitch lands on a
// claimed home, the proof ready letter when the workshop
// finishes a puppet, the weekly roundup that carries the
// waves (a wave never earns a letter of its own), and the
// giveaway open letter, the one shot the doorbell list asked
// for at the builder proof. A sixth note is not a letter to a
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
//   in the simplest possible dress, nothing more.
//
// This module imports only the village plot data, so
// scripts/test-mail.mjs can exercise it directly. The queries
// and the provider call live in lib/mail.js, server only.

import { PLOT_BY_ID } from "./village.js";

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

// The simplest HTML dress: the same words as the text letter,
// one paragraph per block, links as plain action words. Blocks
// are arrays of lines; a line shaped { cta, url } renders as
// the button line, its words the link.
function mailHtml(blocks) {
  const parts = blocks.map((block) => {
    const lines = block.map((line) => {
      if (line && typeof line === "object") {
        return `<a href="${esc(line.url)}">${esc(line.cta)}</a>`;
      }
      return esc(line);
    });
    return `<p>${lines.join("<br>\n")}</p>`;
  });
  return [
    "<!doctype html>",
    "<html><body>",
    `<div style="font-family: Georgia, 'Times New Roman', serif; color: #2e2620; line-height: 1.55; max-width: 560px;">`,
    ...parts,
    "</div>",
    "</body></html>",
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
export function welcomeMail({ to, name, plotId, handle, kind = "paid", giverName, nameLevel = false, signLevel = false, gazetteAskUrl = null, societyAskUrl = null } = {}) {
  const link = permanentLink({ handle, plotId });
  const address = addressForPlot(plotId);
  const who = firstNameOf(name);

  const blocks = [[`Hi ${who},`]];
  blocks.push([`Welcome home. You live at ${address}, Feltville now.`]);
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
    "Your home page holds your puppet, your sign, and your links. Neighbors can wave and leave a stitch when they visit. It is also your permanent link. It never moves. Put it in your bio:",
    link,
  ]);

  const signStep = "Set the sign by your door. It can say anything you want the village to hear.";
  const waveStep = "Wave at a neighbor. It takes one tap and no words.";
  const meetStep = "Meet the street. Every home near yours is one tap away.";
  const steps = nameLevel
    ? ["Pick your name on the door, so friends can find you by name.", signStep, waveStep]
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
      "Want a little more magic? The Feltville Society is coming. It brings the village paper every month and seasonal changes to your home. It brings extra wardrobe for your puppet, and first pick of new land. The founding rate will be $5 a month. We are making the list now. No payment today.",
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
// there is no news: owners with a quiet week get no letter.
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
export function digestMail({ to, name, plotId, handle, news, unsubscribeUrl = null } = {}) {
  const link = permanentLink({ handle, plotId });
  const who = firstNameOf(name);
  const s = Math.max(0, Math.floor(news?.stitchCount) || 0);
  const w = Math.max(0, Math.floor(news?.waveCount) || 0);

  const parts = [];
  if (s) parts.push(counted(s, "new stitch", "new stitches"));
  if (w) parts.push(counted(w, "new wave", "new waves"));

  const blocks = [
    [`Hi ${who},`],
    [`Your village this week: ${parts.join(" and ")} on your ${news?.homeCount > 1 ? "homes" : "home"}.`],
  ];
  const quotes = Array.isArray(news?.stitches) ? news.stitches : [];
  if (quotes.length) {
    blocks.push([
      "A few of the stitches:",
      ...quotes.map((q) => `"${String(q.body || "").trim()}" left by ${q.authorName || "A neighbor"}`),
    ]);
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
// 6. The ops alert: a Crew Shot that could not be made.

// The one note the outbox sends to Feltville itself. A Crew
// Shot order whose making fails already carries the reason
// on its row in the workshop queue, but a row nobody reads
// is silent, and the orderer paid $10 for that picture. So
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
