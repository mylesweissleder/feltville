// Consent taps: GET /api/consent.
//
// Two jobs share this address.
//
// The resident's one tap: letters carry links of the shape
// /api/consent?t=<token>&a=in (yes, send me the Gazette, from
// the welcome) and ?a=out (stop the roundup, from the weekly
// roundup). The token is the credential, the same trust
// pattern as the gift reveal links: no login, no form, no
// email field. A tap records the answer in the consents
// register (lib/consents.js) and lands the resident on the
// plain words page at /consent. A token that is not one of
// ours gets a friendly 404 in village voice, never a form
// asking them to prove anything.
//
// The count: with no token, the route answers the admin gate
// (the x-admin-token header against RENDER_ADMIN_TOKEN, the
// same pattern as the digest trigger) with the Gazette opt-in
// count and the doorbell list count (kind 'giveaway_alert'),
// so the numbers can be read the way the giveaway count is
// read.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getConsentByToken, recordConsentDecision, countOptIns } from "../../../lib/consents";

export const dynamic = "force-dynamic";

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

  // No token: the count, behind the admin gate.
  if (!tapToken) {
    const gate = adminGate(request);
    if (gate) return gate;
    if (!dbConfigured) {
      return NextResponse.json({ gazetteOptIns: 0, giveawayAlertOptIns: 0, dbConnected: false });
    }
    try {
      await ensureSchema();
      const gazetteOptIns = await countOptIns(getSql(), "gazette");
      const giveawayAlertOptIns = await countOptIns(getSql(), "giveaway_alert");
      return NextResponse.json({ gazetteOptIns, giveawayAlertOptIns, dbConnected: true });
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
    const list = known.kind === "giveaway_alert" ? "&list=doorbell" : "";
    return NextResponse.redirect(new URL(`/consent?state=${action}${list}`, request.url));
  } catch {
    return lostLinkPage();
  }
}
