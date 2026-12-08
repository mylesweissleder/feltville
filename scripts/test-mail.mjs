// Unit checks for the outbox (lib/mailTemplates.js): the
// welcome's recipient and permanent link, the gift and
// giveaway wordings, the stitch alert decisions, the digest
// window and inclusion rules, the giveaway open letter and
// the doorbell list's once only rule (lib/consents.js), the
// ops alert for a failed Crew Shot, and
// a scan that no em dash appears in any letter the outbox
// can write.
//
// Run with: node scripts/test-mail.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what
// failed. The sending core (lib/mail.js) is not imported
// here: it talks to the network and the register, and its
// contract (never throws, always degrades) is structural.

import { PLOTS, PLOT_BY_ID } from "../lib/village.js";
import {
  SITE_URL,
  DIGEST_LOOKBACK_MS,
  DIGEST_STITCH_QUOTES,
  addressForPlot,
  permanentLink,
  consentUrl,
  welcomeKindForClaim,
  welcomeMail,
  stitchAlertDecision,
  stitchAlertMail,
  proofReadyDecision,
  proofReadyMail,
  proofLinkFor,
  digestWindow,
  digestForOwner,
  digestMail,
  giveawayOpenMail,
  crewFailureAlertMail,
  handleClaimedMail,
  partyAnnouncementMail,
  mailDateLabel,
} from "../lib/mailTemplates.js";
import { giveawayAlertDue, giveawayAlertStanding } from "../lib/consents.js";

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}
function eq(name, a, b) {
  check(`${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, a === b);
}
function includes(name, text, part) {
  check(`${name} (missing ${JSON.stringify(part)})`, String(text || "").includes(part));
}
function excludes(name, text, part) {
  check(`${name} (should not contain ${JSON.stringify(part)})`, !String(text || "").includes(part));
}

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0); // Dec 8 2026, noon UTC.
const plot = PLOTS[0];
const plotAddress = `${plot.number} ${plot.street}`;

// Every letter the suite builds, collected for the em dash
// scan at the end: subjects, text bodies, and HTML twins.
const letters = [];
function collect(mail) {
  letters.push(mail);
  return mail;
}

// ---- Addresses and the permanent link: a handle beats the
// plot path, and the plot path is the forever fallback.
{
  eq("the site address is feltville.com", SITE_URL, "https://feltville.com");
  eq("an address is number and street", addressForPlot(plot.id), plotAddress);
  eq("an unknown plot falls back to plain words", addressForPlot("no-such-home"), "your home in Feltville");

  eq(
    "a handle is the permanent link",
    permanentLink({ handle: "myles", plotId: plot.id }),
    "https://feltville.com/myles"
  );
  eq(
    "no handle falls back to the plot page",
    permanentLink({ handle: null, plotId: plot.id }),
    `https://feltville.com/p/${plot.id}`
  );
  eq(
    "a handle is cleaned before it links",
    permanentLink({ handle: "  Myles ", plotId: plot.id }),
    "https://feltville.com/myles"
  );
}

// ---- The welcome kind: gift beats giveaway beats paid.
{
  eq("a plain claim is paid", welcomeKindForClaim({}), "paid");
  eq("a gift claim is a gift", welcomeKindForClaim({ gift: true }), "gift");
  eq("a giveaway claim is a giveaway", welcomeKindForClaim({ giveaway: true }), "giveaway");
  eq("a gift reading wins the mix", welcomeKindForClaim({ gift: true, giveaway: true }), "gift");
}

// ---- The welcome letter: recipient, address, the permanent
// link said out loud, and steps that match the level.
{
  const mail = collect(
    welcomeMail({
      to: "  Maya@Example.com ",
      name: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      kind: "paid",
      nameLevel: true,
    })
  );
  eq("the welcome goes to the claim email", mail.to, "Maya@Example.com");
  eq("the welcome subject is plain", mail.subject, "Welcome home");
  includes("the welcome greets the resident", mail.text, "Hi Maya Chen,");
  includes("the welcome names the address", mail.text, plotAddress);
  includes(
    "the home page value comes before the permanent link",
    mail.text,
    "Your home page holds your puppet, your sign, and your links. Neighbors can wave and leave a stitch when they visit. It is also your permanent link. It never moves. Put it in your bio:"
  );
  includes("the handle link is the one shared", mail.text, "https://feltville.com/maya");
  includes(
    "a handle welcome names the home's own address as the second link",
    mail.text,
    `That link is your name. Your home has its own address too, https://feltville.com/p/${plot.id}. Both links go to the same home. The name is the one to say out loud.`
  );
  includes("the name step rides the $5 level", mail.text, "Pick your name on the door");
  includes("the sign step is there", mail.text, "Set the sign by your door.");
  includes("the wave step is there", mail.text, "Wave at a neighbor.");
  includes("the call to action is plain words", mail.text, "Visit your home: https://feltville.com/maya");
  includes("the html twin carries the same link", mail.html, 'href="https://feltville.com/maya"');
  excludes("the welcome is not a gift letter", mail.text, "came as a gift");
  excludes("the welcome is not a giveaway letter", mail.text, "founding giveaway");

  const basic = collect(
    welcomeMail({ to: "jo@example.com", name: "Jo", plotId: plot.id, handle: null, kind: "paid", nameLevel: false })
  );
  excludes("a basic claim gets no name step", basic.text, "Pick your name on the door");
  excludes("a basic claim gets no sign step its level refuses", basic.text, "Set the sign by your door.");
  includes(
    "a basic claim is sent to its links instead",
    basic.text,
    "Add your links to your door, so your people can find your other pages."
  );
  includes("a basic claim links by plot page", basic.text, `https://feltville.com/p/${plot.id}`);
  includes(
    "a welcome with no name yet promises the second link",
    basic.text,
    "That link is your home's own address. When you pick your name, you get a second link with your name on it. Both links go to the same home. The name is the one to say out loud."
  );
  includes("a basic claim still gets three steps", basic.text, "Meet the street.");
}

// ---- Second homes: the handle lives at the main home, so
// a second home's welcome points at its own plot page and
// names it a second home. A main home's welcome, one of
// several claims or the only one, keeps the handle link.
{
  const plot2 = PLOTS[1];
  const plot2Address = `${plot2.number} ${plot2.street}`;

  const main = collect(
    welcomeMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      kind: "paid",
      nameLevel: true,
      secondHome: false,
    })
  );
  includes("a main home's welcome keeps the handle link", main.text, "Visit your home: https://feltville.com/maya");
  excludes("a main home's welcome has no second home wording", main.text, "second home");

  const second = collect(
    welcomeMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot2.id,
      handle: "maya",
      kind: "paid",
      nameLevel: true,
      secondHome: true,
    })
  );
  includes("a second home's welcome names the new address", second.text, plot2Address);
  includes(
    "a second home's welcome calls it a second home",
    second.text,
    `This is your second home, at ${plot2Address}, Feltville.`
  );
  excludes("a second home's welcome drops the you live at line", second.text, "You live at");
  includes(
    "a second home's page is its own",
    second.text,
    "Your second home has a page of its own. It holds your puppet, your sign, and your links. Neighbors can wave and leave a stitch when they visit. It is this home's permanent link. It never moves. Put it in your bio:"
  );
  excludes("a second home's welcome never calls it the home page", second.text, "Your home page holds");
  includes("a second home's bio link is its plot page", second.text, `https://feltville.com/p/${plot2.id}`);
  includes(
    "a second home's welcome says the name link stays at the main home",
    second.text,
    "Your name link still points at your main home. Each home has its own address, and this one is this home's."
  );
  includes(
    "a second home's visit button lands on its plot page",
    second.text,
    `Visit your home: https://feltville.com/p/${plot2.id}`
  );
  includes("a second home's html twin carries the plot link", second.html, `href="https://feltville.com/p/${plot2.id}"`);
  excludes("the handle link is never this home's address", second.text, "https://feltville.com/maya");
  excludes("the handle link stays out of the html twin too", second.html, 'href="https://feltville.com/maya"');
}

// ---- The name on the door letter: the second link, handed
// over when the name is picked, with the pair made clear.
{
  const mail = collect(
    handleClaimedMail({ to: "maya@example.com", name: "Maya Chen", handle: "maya", plotId: plot.id })
  );
  eq("the name letter subject is plain", mail.subject, "Your name is on the door");
  includes("the name letter greets the resident", mail.text, "Hi Maya Chen,");
  includes("the name letter hands over the name link", mail.text, "https://feltville.com/maya is your link now.");
  includes("the name letter names the home address", mail.text, plotAddress);
  includes(
    "the name letter says the plot address still works",
    mail.text,
    `Your home's own address, https://feltville.com/p/${plot.id}, still works. Both links go to the same home, and neither one ever moves.`
  );
  includes("the name letter button lands on the name link", mail.text, "Visit your home: https://feltville.com/maya");
  includes("the name letter html twin carries the name link", mail.html, 'href="https://feltville.com/maya"');
}

// ---- The gift and giveaway wordings.
{
  const gift = collect(
    welcomeMail({
      to: "sam@example.com",
      name: "Sam",
      plotId: plot.id,
      handle: null,
      kind: "gift",
      giverName: "Ruth Alvarez",
      nameLevel: true,
    })
  );
  includes("a gift welcome names the giver", gift.text, "This home came as a gift from Ruth Alvarez.");
  excludes("a gift welcome is not a giveaway letter", gift.text, "founding giveaway");

  const giftAnon = collect(
    welcomeMail({ to: "sam@example.com", name: "Sam", plotId: plot.id, kind: "gift", giverName: null })
  );
  includes("a gift with no named giver still says gift", giftAnon.text, "This home came as a gift.");

  const giveaway = collect(
    welcomeMail({
      to: "ana@example.com",
      name: "Ana",
      plotId: plot.id,
      kind: "giveaway",
      nameLevel: false,
      signLevel: true,
    })
  );
  includes(
    "a giveaway welcome says how the home came",
    giveaway.text,
    "This home was free. It is one of the first 100 founding giveaway homes."
  );
  excludes("a giveaway welcome is not a gift letter", giveaway.text, "came as a gift");
  includes("a giveaway claim keeps the sign step it carries", giveaway.text, "Set the sign by your door.");
  excludes("a giveaway claim under the level gets no name step", giveaway.text, "Pick your name on the door");
  excludes("a giveaway claim is not sent to links first", giveaway.text, "Add your links to your door");
}

// ---- The stitch alert decision: an owner is told, unless
// the stitch is theirs, hidden, or on a cast home.
{
  const ownerClaim = { email: "maya@example.com", plot_id: plot.id, resident_name: "Maya Chen" };
  const visible = { hidden: false, body: "Love the new sign." };

  const yes = stitchAlertDecision({ claim: ownerClaim, authorEmail: "sam@example.com", note: visible });
  eq("a guest stitch alerts the owner", yes.send, true);

  const resident = stitchAlertDecision({ claim: ownerClaim, authorEmail: "jo@example.com", note: visible });
  eq("a neighbour stitch alerts the owner", resident.send, true);

  const own = stitchAlertDecision({ claim: ownerClaim, authorEmail: "  Maya@Example.com ", note: visible });
  eq("the owner's own stitch never alerts", own.send, false);
  eq("and the reason says so", own.reason, "own-stitch");

  const cast = stitchAlertDecision({ claim: null, authorEmail: "sam@example.com", note: visible });
  eq("a cast home has no owner to alert", cast.send, false);
  eq("and the reason says so", cast.reason, "no-owner");

  const hidden = stitchAlertDecision({ claim: ownerClaim, authorEmail: "sam@example.com", note: { hidden: true, body: "x" } });
  eq("a hidden stitch never alerts", hidden.send, false);
  eq("and the reason says so", hidden.reason, "hidden");
}

// ---- The stitch alert letter.
{
  const mail = collect(
    stitchAlertMail({
      to: "maya@example.com",
      ownerName: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      stitchBody: "Love the new sign. Welcome to the street.",
      authorDisplay: "@sam",
    })
  );
  eq("the alert goes to the owner", mail.to, "maya@example.com");
  eq("the alert subject is plain", mail.subject, "Someone left a stitch on your door");
  includes("the author is named as the village shows them", mail.text, "@sam left a stitch on your door");
  includes("the alert says what a stitch is", mail.text, "A stitch is a short note a visitor sews onto your home page.");
  includes("the alert names the home", mail.text, plotAddress);
  includes("the stitch itself is quoted", mail.text, '"Love the new sign. Welcome to the street."');
  includes("the call to action is plain words", mail.text, "See your stitch: https://feltville.com/maya");

  const guest = collect(
    stitchAlertMail({
      to: "maya@example.com",
      ownerName: "Maya Chen",
      plotId: plot.id,
      handle: null,
      stitchBody: "Hi from two doors down.",
      authorDisplay: "Jo Park",
    })
  );
  includes("a guest author is named by their name", guest.text, "Jo Park left a stitch on your door");
  includes("no handle falls back to the plot page", guest.text, `See your stitch: https://feltville.com/p/${plot.id}`);
}

// ---- The proof ready decision: the letter rides the status
// change itself. A fresh proof mails, a re-roll's fresh proof
// mails, a failed render never arrives, a doubled write is
// silent, and an admin granted proof earns no letter.
{
  const fresh = proofReadyDecision({ fromStatus: "queued", toStatus: "proof_ready", source: "auto" });
  eq("a fresh proof mails its resident", fresh.send, true);

  const reroll = proofReadyDecision({ fromStatus: "reroll_requested", toStatus: "proof_ready", source: "reroll" });
  eq("a re-roll's fresh proof mails too", reroll.send, true);

  const failed = proofReadyDecision({ fromStatus: "queued", toStatus: "queued", source: "auto" });
  eq("a failed render earns no letter", failed.send, false);
  eq("and the reason says so", failed.reason, "not-proof-ready");

  const failedReroll = proofReadyDecision({ fromStatus: "reroll_requested", toStatus: "reroll_requested", source: "reroll" });
  eq("a failed re-roll earns no letter", failedReroll.send, false);

  const doubled = proofReadyDecision({ fromStatus: "proof_ready", toStatus: "proof_ready", source: "auto" });
  eq("a doubled write mails no second letter", doubled.send, false);
  eq("and the reason says so", doubled.reason, "already-proof-ready");

  const admin = proofReadyDecision({ fromStatus: "queued", toStatus: "proof_ready", source: "admin" });
  eq("an admin granted proof earns no letter", admin.send, false);
  eq("and the reason says so", admin.reason, "admin-proof");
}

// ---- The proof ready letter: one plain link back to the
// site, and a plain hello when no name is on file.
{
  const mail = collect(proofReadyMail({ to: "maya@example.com", name: "Maya Chen" }));
  eq("the proof letter goes to the resident", mail.to, "maya@example.com");
  eq("the proof subject is plain", mail.subject, "Your puppet is ready to see");
  includes("the proof letter greets by name", mail.text, "Hi Maya Chen,");
  includes("the proof is said to be waiting", mail.text, "Your puppet is ready to see.");
  includes("the call to action is one plain link", mail.text, "See your puppet: https://feltville.com");
  excludes("the proof letter links nowhere else", mail.text, "/p/");

  const anon = collect(proofReadyMail({ to: "new@example.com", name: null }));
  includes("a preview proof greets plainly", anon.text, "Hi there,");
  includes("and still carries the one link", anon.text, "See your puppet: https://feltville.com");
}

// ---- Where the proof ready letter lands: on the proof
// itself, never just the front door when the letter knows
// where the proof waits. A claim render's proof is on the
// home card; a preview's is in the builder, found by its
// render id; no facts at all falls back to the front door.
{
  eq(
    "a claim proof links to the home",
    proofLinkFor({ plotId: "harbour-15" }),
    "https://feltville.com/p/harbour-15"
  );
  eq(
    "a preview proof links to the builder",
    proofLinkFor({ renderId: 42 }),
    "https://feltville.com/?render=42#build"
  );
  eq("a proof with no facts links to the front door", proofLinkFor({}), "https://feltville.com");
  eq("a bad render id falls back to the front door", proofLinkFor({ renderId: "abc" }), "https://feltville.com");
  eq(
    "a claim beats a render id when both ride along",
    proofLinkFor({ plotId: "harbour-15", renderId: 42 }),
    "https://feltville.com/p/harbour-15"
  );

  const claimMail = collect(proofReadyMail({ to: "maya@example.com", name: "Maya Chen", plotId: "harbour-15" }));
  includes("the claim letter lands on the home", claimMail.text, "See your puppet: https://feltville.com/p/harbour-15");
  includes("the claim letter says where the proof is", claimMail.text, "Your proof is on your home card, near the top.");

  const previewMail = collect(proofReadyMail({ to: "new@example.com", name: null, renderId: 7 }));
  includes(
    "the preview letter lands in the builder",
    previewMail.text,
    "See your puppet: https://feltville.com/?render=7#build"
  );
  includes(
    "the preview letter says where the proof is",
    previewMail.text,
    "Your proof is in the builder, right where you made it."
  );
}

// ---- The digest window: the watermark rules, and the first
// run looks back one week.
{
  eq("the first lookback is a week", DIGEST_LOOKBACK_MS, 7 * DAY);
  const first = digestWindow({ lastEndMs: null, nowMs: NOW });
  eq("the first window ends now", first.untilMs, NOW);
  eq("the first window starts a week back", first.sinceMs, NOW - 7 * DAY);

  const next = digestWindow({ lastEndMs: NOW - 2 * DAY, nowMs: NOW });
  eq("a later window starts at the last run's end", next.sinceMs, NOW - 2 * DAY);
  eq("and ends now", next.untilMs, NOW);
}

// ---- Digest inclusion: news in the window is in, quiet is
// out, the watermark is respected, and your own stitches and
// waves are not news to you.
{
  const since = NOW - 7 * DAY;
  const until = NOW;
  const stitch = (over) => ({
    plot_id: plot.id,
    author_name: "Sam",
    author_email: "sam@example.com",
    body: "A kind word.",
    hidden: false,
    created_at: new Date(NOW - HOUR).toISOString(),
    ...over,
  });
  const wave = (over) => ({
    plot_id: plot.id,
    waver_email: "jo@example.com",
    created_at: new Date(NOW - 2 * HOUR).toISOString(),
    ...over,
  });
  const base = { ownerEmail: "maya@example.com", plotIds: [plot.id], sinceMs: since, untilMs: until };

  const news = digestForOwner({ ...base, stitches: [stitch({})], waves: [wave({}), wave({})] });
  check("news in the window is news", news !== null);
  eq("the stitch count is counted", news.stitchCount, 1);
  eq("the wave count is counted", news.waveCount, 2);
  eq("the stitch text rides along", news.stitches[0].body, "A kind word.");
  eq("the stitch author rides along", news.stitches[0].authorName, "Sam");

  const quiet = digestForOwner({ ...base, stitches: [], waves: [] });
  eq("no news is no letter", quiet, null);

  const old = digestForOwner({
    ...base,
    stitches: [stitch({ created_at: new Date(since - HOUR).toISOString() })],
    waves: [wave({ created_at: new Date(since - HOUR).toISOString() })],
  });
  eq("news at or before the watermark is old news", old, null);

  const atEnd = digestForOwner({
    ...base,
    stitches: [stitch({ created_at: new Date(until).toISOString() })],
    waves: [],
  });
  check("news at the window's end still counts", atEnd !== null && atEnd.stitchCount === 1);

  const future = digestForOwner({
    ...base,
    stitches: [stitch({ created_at: new Date(until + HOUR).toISOString() })],
    waves: [],
  });
  eq("news past the window's end waits for the next run", future, null);

  const own = digestForOwner({
    ...base,
    stitches: [stitch({ author_email: "Maya@Example.com" })],
    waves: [wave({ waver_email: "maya@example.com" })],
  });
  eq("your own stitches and waves are not news", own, null);

  const hiddenStitch = digestForOwner({ ...base, stitches: [stitch({ hidden: true })], waves: [] });
  eq("a hidden stitch is not news", hiddenStitch, null);

  const otherHome = digestForOwner({
    ...base,
    stitches: [stitch({ plot_id: "some-other-home" })],
    waves: [wave({ plot_id: "some-other-home" })],
  });
  eq("news on somebody else's home is not yours", otherHome, null);

  const guestWave = digestForOwner({ ...base, stitches: [], waves: [wave({ waver_email: null })] });
  check("a guest wave still counts", guestWave !== null && guestWave.waveCount === 1);

  const many = Array.from({ length: 6 }, (_, i) =>
    stitch({ body: `Word ${i}.`, created_at: new Date(NOW - i * HOUR).toISOString() })
  );
  const capped = digestForOwner({ ...base, stitches: many, waves: [] });
  eq("all six stitches count", capped.stitchCount, 6);
  eq("but only three are quoted", capped.stitches.length, DIGEST_STITCH_QUOTES);
  eq("and the quotes run newest first", capped.stitches[0].body, "Word 0.");
}

// ---- The roundup letter.
{
  const mail = collect(
    digestMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      news: {
        stitchCount: 3,
        waveCount: 5,
        homeCount: 1,
        stitches: [
          { body: "Love the new sign.", authorName: "Sam", plotId: plot.id },
          { body: "Hi from two doors down.", authorName: "Jo Park", plotId: plot.id },
        ],
      },
    })
  );
  eq("the roundup goes to the owner", mail.to, "maya@example.com");
  eq("the roundup subject is plain", mail.subject, "Your village this week");
  includes("the counts lead the letter", mail.text, "Your village this week: 3 new stitches and 5 new waves on your home.");
  includes("a quoted stitch names its author", mail.text, '"Love the new sign." left by Sam');
  includes("the visit call to action is plain", mail.text, "Visit your home: https://feltville.com/maya");
  includes("the wave back call to action is plain", mail.text, "Wave back: https://feltville.com/maya");

  const wavesOnly = collect(
    digestMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      handle: null,
      news: { stitchCount: 0, waveCount: 1, homeCount: 2, stitches: [] },
    })
  );
  includes("a lone wave is named alone", wavesOnly.text, "1 new wave on your homes.");
  excludes("no stitches are invented", wavesOnly.text, "A few of the stitches:");
}

// ---- The Gazette ask in the welcome, and the way out in
// the roundup: the two consent links the letters carry. The
// claim email is identity, never consent, so the paper is
// asked for out loud, and the roundup (service mail about a
// resident's own home) always carries its stop link.
{
  const token = "a".repeat(32);
  const askUrl = consentUrl(token, "in");
  eq(
    "the ask link is well formed",
    askUrl,
    `https://feltville.com/api/consent?t=${token}&a=in`
  );
  const outUrl = consentUrl(token, "out");
  eq(
    "the stop link is well formed",
    outUrl,
    `https://feltville.com/api/consent?t=${token}&a=out`
  );

  const asked = collect(
    welcomeMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      kind: "paid",
      gazetteAskUrl: askUrl,
    })
  );
  includes("the welcome names the paper", asked.text, "the Gazette");
  includes("the welcome says the paper is free", asked.text, "It is free");
  includes("the welcome says when the paper is sent", asked.text, "only when there is news worth sending");
  includes("the ask is one tap", asked.text, `Yes, send me the Gazette: ${askUrl}`);
  includes("no tap means no paper", asked.text, "No tap, no paper.");

  const unasked = collect(
    welcomeMail({ to: "maya@example.com", name: "Maya Chen", plotId: plot.id, kind: "paid" })
  );
  excludes("no token, no ask is printed", unasked.text, "Gazette");
  excludes("no token, no society ask is printed", unasked.text, "Society");

  // The Society ask rides the same welcome, on its own row's
  // token: interest only, the founding rate named as future,
  // and no words that could read as a subscription started.
  const societyUrl = consentUrl("c".repeat(32), "in");
  const societyAsked = collect(
    welcomeMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      kind: "paid",
      societyAskUrl: societyUrl,
    })
  );
  includes("the welcome names the society", societyAsked.text, "The Feltville Society is coming");
  includes("the society ask names the paper", societyAsked.text, "the village paper every month");
  includes("the society ask names the wardrobe", societyAsked.text, "extra wardrobe for your puppet");
  includes("the society ask names first word on land", societyAsked.text, "first word on new land");
  includes("the founding rate is future, not a charge", societyAsked.text, "The founding rate will be $5 a month.");
  includes("the society ask says no payment today", societyAsked.text, "No payment today.");
  includes("the society tap is one plain action", societyAsked.text, `Count Me In: ${societyUrl}`);
  includes("the society tap starts nothing", societyAsked.text, "It starts nothing");
  excludes("the society ask never says subscribed", societyAsked.text, "subscribed");
  excludes("the society ask never says enrolled", societyAsked.text, "enrolled");

  const roundup = collect(
    digestMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      handle: "maya",
      news: {
        stitchCount: 1,
        waveCount: 0,
        homeCount: 1,
        stitches: [{ body: "Hi from next door.", authorName: "Sam", plotId: plot.id }],
      },
      unsubscribeUrl: outUrl,
    })
  );
  includes("the roundup carries its way out", roundup.text, `Stop the village roundup: ${outUrl}`);

  const noOut = collect(
    digestMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      news: { stitchCount: 1, waveCount: 0, homeCount: 1, stitches: [] },
    })
  );
  excludes("no token, no stop link is printed", noOut.text, "Stop the village roundup");

  // Block party lines ride the roundup when the digest run
  // hands them over, under their own head; without them the
  // letter is exactly what it was before parties existed.
  const withParty = collect(
    digestMail({
      to: "maya@example.com",
      name: "Maya Chen",
      plotId: plot.id,
      news: { stitchCount: 1, waveCount: 0, homeCount: 1, stitches: [] },
      unsubscribeUrl: outUrl,
      partyLines: ["Maple Loop held the first block party in Feltville."],
    })
  );
  includes("the roundup names its street news", withParty.text, "News from the streets:");
  includes("the roundup carries the party line", withParty.text, "Maple Loop held the first block party in Feltville.");
  excludes("no party lines, no street news block", noOut.text, "News from the streets:");
}

// ---- The giveaway open letter: the one email the doorbell
// list asked for at the builder proof. It says the doors are
// open, says what is free, carries one plain claim link, and
// says out loud that this was the one email on the list.
{
  const token = "b".repeat(32);
  const stopUrl = consentUrl(token, "out");
  const mail = collect(giveawayOpenMail({ to: "early@example.com", stopUrl }));
  eq("the giveaway letter goes to the list member", mail.to, "early@example.com");
  eq("the giveaway subject is plain", mail.subject, "Doors are open in Feltville");
  includes("the letter says doors are open", mail.text, "Doors are open in Feltville.");
  includes("the letter says the homes are free", mail.text, "the first 100 homes are free");
  includes("the letter says no card is needed", mail.text, "No card, no catch.");
  includes("the claim call to action is plain", mail.text, "Claim your free home: https://feltville.com/");
  includes("the letter says this was the one email asked for", mail.text, "You asked for this one email when your puppet was made.");
  includes("the letter says the list sends nothing else", mail.text, "This list sends nothing else.");
  includes("the stop link rides along", mail.text, `Stop this list: ${stopUrl}`);
  includes("the html twin carries the claim link", mail.html, "Claim your free home");

  const noToken = collect(giveawayOpenMail({ to: "early@example.com" }));
  excludes("no token, no stop link is printed", noToken.text, "Stop this list");
  excludes("no token, no consent address is printed", noToken.text, "/api/consent");
}

// ---- The doorbell once only rule: a yes is owed one email,
// and the sent marker is the whole of the law. The send run
// reads the standing the same way these rows are read here.
{
  const yes = (id, extra = {}) => ({
    id,
    email: `fan${id}@example.com`,
    kind: "giveaway_alert",
    status: "opted_in",
    alert_sent_at: null,
    ...extra,
  });

  check("an unsent yes is due its email", giveawayAlertDue(yes(1)));
  check("a marked yes is never due again", !giveawayAlertDue(yes(1, { alert_sent_at: new Date(NOW) })));
  check("an asked row is not due", !giveawayAlertDue(yes(1, { status: "asked" })));
  check("an opted out row is not due", !giveawayAlertDue(yes(1, { status: "opted_out" })));
  check(
    "a gazette yes is not the doorbell list's business",
    !giveawayAlertDue({ id: 9, email: "g@example.com", kind: "gazette", status: "opted_in", alert_sent_at: null })
  );
  check("no row is not due", !giveawayAlertDue(null));

  const morning = [yes(1), yes(2), yes(3, { status: "asked" }), yes(4, { status: "opted_out" })];
  const before = giveawayAlertStanding(morning);
  eq("the list counts only the yeses", before.listed, 2);
  eq("nothing is mailed before the run", before.alreadyMailed, 0);
  eq("both yeses are due on the morning", before.due, 2);

  // The run stamps each row as its letter goes out; a second
  // run reads the same rows and owes nothing new.
  const after = morning.map((r) =>
    r.status === "opted_in" ? { ...r, alert_sent_at: new Date(NOW) } : r
  );
  const second = giveawayAlertStanding(after);
  eq("the list still counts the yeses", second.listed, 2);
  eq("both are now marked mailed", second.alreadyMailed, 2);
  eq("a second run mails nothing new", second.due, 0);

  // The run itself, walked the way runGiveawayOpenMail walks
  // it: a pass mails exactly the rows the due rule names and
  // stamps each as it goes. The first pass mails the due
  // list; a second pass over the stamped rows mails nothing.
  const register = [yes(11), yes(12), yes(13, { alert_sent_at: new Date(NOW) })];
  const mailPass = (rows) => {
    const mailedTo = [];
    for (const row of rows) {
      if (!giveawayAlertDue(row)) continue;
      mailedTo.push(row.email);
      row.alert_sent_at = new Date(NOW);
    }
    return mailedTo;
  };
  eq(
    "the first pass mails the due list, and only the due list",
    JSON.stringify(mailPass(register)),
    JSON.stringify(["fan11@example.com", "fan12@example.com"])
  );
  eq("the second pass mails nothing new", mailPass(register).length, 0);
}

// ---- The ops alert: a Crew Shot that could not be made is
// heard about. The note goes to the workshop's own inbox and
// names the order, the size of the crew, and what the maker
// said, in plain words.
{
  const mail = collect(crewFailureAlertMail({ orderId: 42, crewSize: 4, error: "The maker timed out." }));
  eq("the ops alert goes to the workshop inbox", mail.to, "hello@feltville.com");
  eq("the ops alert subject names the order", mail.subject, "Crew Shot order #42 could not be made");
  includes("the alert says what happened", mail.text, "A Crew Shot could not be made.");
  includes("the alert names the order", mail.text, "Order #42.");
  includes("the alert names the crew size", mail.text, "The crew has 4 people.");
  includes("the alert carries the maker's words", mail.text, "What the maker said: The maker timed out.");
  includes("the alert says the order waits in the queue", mail.text, "still in the workshop queue");
  includes("the alert says the orderer was told", mail.text, "hit a snag and that we are on it");

  const solo = collect(crewFailureAlertMail({ orderId: 7, crewSize: 1, error: "" }));
  includes("a crew of one reads as one person", solo.text, "The crew has 1 person.");
  includes("no reason given still reads plainly", solo.text, "The maker gave no reason.");
}

// ---- Against the real village: every home can be welcomed
// home to, and every letter reads its own address.
{
  check("the village has plots", PLOTS.length > 0);
  for (const p of PLOTS) {
    const mail = welcomeMail({ to: "new@example.com", name: "New", plotId: p.id, kind: "paid" });
    check(`plot ${p.id} welcomes with its address`, mail.text.includes(`${p.number} ${p.street}`));
    check(`plot ${p.id} links to its page`, mail.text.includes(`https://feltville.com/p/${p.id}`));
  }
}

// ---- The HTML shell: every letter wears the same stitched
// card. Structure only: the words are pinned by the sections
// above, and the text twin never carries markup at all.
{
  check("the suite built letters to dress", letters.length >= 8);
  for (const mail of letters) {
    includes(`the html wears the card (${mail.subject})`, mail.html, "border: 2px dashed #B4552D");
    includes(`the html sits on the cream page (${mail.subject})`, mail.html, "background-color: #FAF6EF");
    includes(`the html header names the village (${mail.subject})`, mail.html, ">Feltville</td>");
    includes(
      `the html footer carries the tagline (${mail.subject})`,
      mail.html,
      "Real people. Felt lives. Good neighbors."
    );
    excludes(`the text twin stays plain (${mail.subject})`, mail.text, "<table");
    excludes(`the text twin stays plain (${mail.subject})`, mail.text, "Real people. Felt lives.");
  }
  const welcome = letters.find((m) => m.subject === "Welcome home");
  includes("the first button is filled rust", welcome.html, 'bgcolor="#B4552D"');
  const digest = letters.find((m) => m.subject === "Your village this week");
  if (digest) {
    includes("a later button is a stitched outline", digest.html, "border: 2px dashed #B4552D; background-color: #FFFDF6");
    includes("the stop line is a small quiet link", digest.html, "font-size: 13px; color: #6F6455");
  }
}

// ---- The block party announcement: the letter that tells a
// street its block filled up. It states the street, the week,
// that the portrait is the prize and free, the day the
// portrait will be made, and the one tap that leaves a
// resident out of the portrait only.
{
  eq("a letter date reads like a letter", mailDateLabel(Date.UTC(2026, 11, 7)), "Monday, December 7");
  eq("a letter date takes a Date too", mailDateLabel(new Date(Date.UTC(2026, 11, 14))), "Monday, December 14");
  eq("a bad date reads as nothing", mailDateLabel("not a date"), "");

  const optOutUrl = "https://feltville.com/api/parties/opt-out?t=" + "p".repeat(32);
  const wallUrl = "https://feltville.com/party?block=suburbs-maple-loop";
  const mail = collect(
    partyAnnouncementMail({
      to: "maya@example.com",
      name: "Maya Chen",
      street: "Maple Loop",
      startsOn: new Date(Date.UTC(2026, 11, 7)),
      endsOn: new Date(Date.UTC(2026, 11, 14)),
      portraitOn: new Date(Date.UTC(2026, 11, 10)),
      optOutUrl,
      wallUrl,
    })
  );
  eq("the party letter goes to the resident", mail.to, "maya@example.com");
  eq("the party subject is plain", mail.subject, "Your street is having a block party");
  includes("the greeting uses the resident's name", mail.text, "Hi Maya Chen,");
  includes("the letter says the street filled up", mail.text, "Your street filled up.");
  includes("the letter names the street", mail.text, "Maple Loop is having a block party.");
  includes("the letter states the week", mail.text, "from Monday, December 7 to Monday, December 14");
  includes("the wall call to action is plain", mail.text, `Visit the party wall: ${wallUrl}`);
  includes("the portrait is the prize", mail.text, "The prize is a portrait of every puppet on the street");
  includes("the portrait is free", mail.text, "It is free.");
  includes("the portrait date is stated up front", mail.text, "The portrait will be made on Thursday, December 10");
  includes("the resident is in by default", mail.text, "you are in it");
  includes("the opt out tap is plain", mail.text, `Keep me out of the portrait: ${optOutUrl}`);
  includes("the opt out is portrait only", mail.text, "That tap is about the portrait only.");
  includes("the party stays theirs either way", mail.text, "The party, the wall, and your home are yours either way.");
  includes("the html twin carries the opt out", mail.html, "Keep me out of the portrait");
  excludes("the party subject is not the locked hero", mail.subject, "The internet lost its neighborhoods");
  excludes("the party letter never says gated", mail.text, "gated");
  excludes("the party letter never says exclusive", mail.text, "exclusive");

  const bare = collect(
    partyAnnouncementMail({
      to: "maya@example.com",
      name: "Maya Chen",
      street: "Maple Loop",
      startsOn: new Date(Date.UTC(2026, 11, 7)),
      endsOn: new Date(Date.UTC(2026, 11, 14)),
      portraitOn: new Date(Date.UTC(2026, 11, 10)),
    })
  );
  excludes("no opt out url, no opt out tap is printed", bare.text, "Keep me out of the portrait");
  excludes("no wall url, no wall tap is printed", bare.text, "Visit the party wall");
}

// ---- The scan: no em dash, in any subject, body, or HTML
// twin, in any letter this suite built. The locked hero and
// pitch stay out of the subjects too.
{
  check("the suite built letters to scan", letters.length >= 8);
  for (const mail of letters) {
    excludes(`subject has no em dash (${mail.subject})`, mail.subject, "—");
    excludes(`text has no em dash (${mail.subject})`, mail.text, "—");
    excludes(`html has no em dash (${mail.subject})`, mail.html, "—");
    excludes(`subject is not the locked hero (${mail.subject})`, mail.subject, "The internet lost its neighborhoods");
  }
}

console.log(`test-mail: all ${checks} checks passed`);
