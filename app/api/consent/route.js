// Consent taps: /api/consent.
//
// Three jobs share this address.
//
// The resident's one tap: GET with links of the shape
// /api/consent?t=<token>&a=in (yes, send me the Gazette, from
// the welcome; yes, put me on the Society list, from the
// welcome) and ?a=out (stop the roundup, from the weekly
// roundup). The token is the credential, the same trust
// pattern as the gift reveal links: no login, no form, no
// email field. A tap records the answer in the consents
// register (lib/consents.js) and lands the resident on the
// plain words page at /consent. A token that is not one of
// ours gets a friendly 404 in village voice, never a form
// asking them to prove anything.
//
// The count: a GET with no token answers the admin gate
// (the x-admin-token header against RENDER_ADMIN_TOKEN, the
// same pattern as the digest trigger) with the Gazette opt-in
// count, the doorbell list count (kind 'giveaway_alert'),
// and the Society list count (kind 'society'), so the numbers
// can be read the way the giveaway count is read.
//
// The standing read: a GET with an email and no token
// answers that email's status for one kind, and nothing
// else, so the Society ask can retire itself once it has
// been answered anywhere.
//
// The list tap in person: POST { email, kind: "society" } is
// the Count Me In button on the landing page and the deed.
// A Society yes is interest only, so a plain email is the
// whole credential, the way the doorbell list's tap is a
// plain yes once its own checks pass (app/api/giveaway/alert).
// The yes lands through the same transition a token tap
// takes, so it is idempotent and a stop tap still sticks.
// Only the society kind is taken here: the Gazette is asked
// by letter, and the doorbell list has its own guarded door.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import {
  CONSENT_KINDS,
  getConsentByEmail,
  getConsentByToken,
  publicConsentStatus,
  recordConsentDecision,
  recordConsentOptIn,
  countOptIns,
} from "../../../lib/consents";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The lost link page: a small whole page in village voice for
// a token we do not know, or a link whose action word fell
// off. Plain words, a way home, and no form.
function lostLinkPage() {
  const html = [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    "<title>That link has lost its way · Feltville</title></head>",
    '<body style="font-family: Georgia, \'Times New Roman\', serif; color: #2e2620; line-height: 1.55; max-width: 560px; margin: 48px auto; padding: 0 20px;">',
    "<h1>That link has lost its way.</h1>",
    "<p>It may be old, or it may have been copied in pieces. Nothing was changed by opening it.</p>",
    '<p><a href="https://feltville.com">Back to the village</a></p>',
    "</body></html>",
  ].join("\n");
  return new NextResponse(html, {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function adminGate(request) {
  const token = process.env.RENDER_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json(
      { error: "Consent admin is not configured." },
      { status: 503 }
    );
  }
  if (request.headers.get("x-admin-token") !== token) {
    return NextResponse.json({ error: "Admin token required." }, { status: 401 });
  }
  return null;
}

export async function GET(request) {
  const url = new URL(request.url);
  const tapToken = url.searchParams.get("t");
  const action = url.searchParams.get("a");

  // A by-email standing read: GET ?email=<email>&kind=<kind>
  // answers for that email alone, and with just the status
  // word (lib/consents.js, publicConsentStatus). The Society
  // ask reads it before showing itself, so an ask answered
  // anywhere, on the landing page, on the deed, or by a
  // letter tap, is never asked again in another place. No
  // token travels in this shape, and no other email can be
  // read in bulk through it: one email in, one status out.
  const emailParam = url.searchParams.get("email");
  if (!tapToken && emailParam) {
    const email = String(emailParam || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 120) {
      return NextResponse.json(
        { error: "A valid email is needed to read a standing." },
        { status: 400 }
      );
    }
    const kind = String(url.searchParams.get("kind") || "society");
    if (!CONSENT_KINDS.includes(kind)) {
      return NextResponse.json({ error: "That list is not one of ours." }, { status: 400 });
    }
    if (!dbConfigured) return NextResponse.json({ status: null });
    try {
      await ensureSchema();
      const row = await getConsentByEmail(getSql(), email, kind);
      return NextResponse.json(publicConsentStatus(row));
    } catch {
      return NextResponse.json(
        { error: "The standing could not be read right now." },
        { status: 503 }
      );
    }
  }

  // No token: the count, behind the admin gate.
  if (!tapToken) {
    const gate = adminGate(request);
    if (gate) return gate;
    if (!dbConfigured) {
      return NextResponse.json({
        gazetteOptIns: 0,
        giveawayAlertOptIns: 0,
        societyOptIns: 0,
        dbConnected: false,
      });
    }
    try {
      await ensureSchema();
      const gazetteOptIns = await countOptIns(getSql(), "gazette");
      const giveawayAlertOptIns = await countOptIns(getSql(), "giveaway_alert");
      const societyOptIns = await countOptIns(getSql(), "society");
      return NextResponse.json({ gazetteOptIns, giveawayAlertOptIns, societyOptIns, dbConnected: true });
    } catch {
      return NextResponse.json(
        { error: "The consent count could not be read right now." },
        { status: 503 }
      );
    }
  }

  // A token tap: the action word must be whole, and the token
  // must be one of ours, or the link has lost its way.
  if (action !== "in" && action !== "out") return lostLinkPage();
  if (!dbConfigured) return lostLinkPage();

  try {
    await ensureSchema();
    const sql = getSql();
    const known = await getConsentByToken(sql, tapToken);
    if (!known) return lostLinkPage();
    await recordConsentDecision(sql, { token: tapToken, action });
    // A doorbell list tap lands on words about its own list:
    // that list only ever had the one email in it, and the
    // Gazette wording would be a lie about what just stopped.
    // A Society tap lands on Society words for the same
    // reason: the list is interest only, and the page says so.
    const list =
      known.kind === "giveaway_alert"
        ? "&list=doorbell"
        : known.kind === "society"
          ? "&list=society"
          : "";
    return NextResponse.redirect(new URL(`/consent?state=${action}${list}`, request.url));
  } catch {
    return lostLinkPage();
  }
}

// The Count Me In tap, in person: POST /api/consent.
//
// The landing page's Society section and the deed's Society
// block post an email here. A Society yes is interest only:
// it starts no membership, takes no payment, and leaves
// nothing to cancel, so a plain email is the whole ask, and
// the honest checks are the email's shape and the register
// being up. The yes lands in the consents register as kind
// 'society' through the same transition a token tap takes,
// so a second tap changes nothing and a stop tap from a
// letter still sticks. The row is born with its token, so
// the welcome letter's Society ask and its stop link have a
// row to land on.
export async function POST(request) {
  if (!dbConfigured) {
    return NextResponse.json(
      { error: "The village register is not available right now." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That tap could not be read." }, { status: 400 });
  }

  const kind = String(body?.kind || "");
  if (kind !== "society") {
    return NextResponse.json(
      { error: "This door only takes names for the Society list." },
      { status: 400 }
    );
  }
  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed. It is how we find you when the Society opens." },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const row = await recordConsentOptIn(getSql(), {
      email,
      kind: "society",
      source: "landing",
    });
    if (!row) {
      return NextResponse.json(
        { error: "The village register is not available right now." },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: true, status: row.status }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "The village register is not available right now." },
      { status: 503 }
    );
  }
}
