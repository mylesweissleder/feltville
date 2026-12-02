// The doorbell run, manual trigger: POST /api/mail/giveaway-open.
//
// The founding giveaway's opening morning trigger. The
// doorbell list (consent kind 'giveaway_alert', gathered at
// the builder proof by app/api/giveaway/alert) was promised
// exactly one email: this one, on the morning doors open.
// A person posts here with the admin token, and every opted
// in address that has not been mailed yet gets the giveaway
// open letter, once.
//
// The gate is the workshop's: the x-admin-token header must
// match RENDER_ADMIN_TOKEN, the same pattern as the digest
// trigger. When the token is not set, the route answers 503
// and the run stays unrun.
//
// The run itself lives in lib/mail.js (runGiveawayOpenMail),
// shared with the scheduled trigger
// (app/api/mail/giveaway-open-scheduled), which fires it on
// the opening morning without any token. Once only is a
// register rule in both: each row carries its sent marker
// (consents.alert_sent_at), stamped only when the provider
// confirms the send, so a second call, from either trigger,
// mails nothing new and says so in its counts: listed
// (every yes), mailed (this run), alreadyMailed (yeses
// mailed by earlier runs).

import { NextResponse } from "next/server";
import { runGiveawayOpenMail } from "../../../../lib/mail";

export const dynamic = "force-dynamic";

function adminGate(request) {
  const token = process.env.RENDER_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json(
      { error: "Giveaway mail admin is not configured." },
      { status: 503 }
    );
  }
  if (request.headers.get("x-admin-token") !== token) {
    return NextResponse.json({ error: "Admin token required." }, { status: 401 });
  }
  return null;
}

export async function POST(request) {
  const gate = adminGate(request);
  if (gate) return gate;

  try {
    return NextResponse.json(await runGiveawayOpenMail());
  } catch {
    return NextResponse.json(
      { error: "The doorbell run could not finish right now." },
      { status: 503 }
    );
  }
}
