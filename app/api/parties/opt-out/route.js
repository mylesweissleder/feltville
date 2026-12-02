// The portrait opt out tap: /api/parties/opt-out?t=<token>.
//
// The announcement letter carries one of these links per
// resident. The token is the credential, the same trust
// pattern as the consent taps and the gift reveal links: no
// login, no form, no email field. A tap records the opt out
// against that resident's invite for that party and lands
// them on the plain words page at /consent?state=out&list=party.
// Opting out touches the portrait only: never the party,
// never the wall, never the block. A token that is not one
// of ours gets the friendly lost link page, in village
// voice, and changes nothing.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { getInviteByToken, recordPartyOptOut } from "../../../../lib/parties";

export const dynamic = "force-dynamic";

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

export async function GET(request) {
  const token = new URL(request.url).searchParams.get("t") || "";
  if (!token || !dbConfigured) return lostLinkPage();
  try {
    await ensureSchema();
    const sql = getSql();
    const known = await getInviteByToken(sql, token);
    if (!known) return lostLinkPage();
    await recordPartyOptOut(sql, token);
    return NextResponse.redirect(new URL("/consent?state=out&list=party", request.url));
  } catch {
    return lostLinkPage();
  }
}
