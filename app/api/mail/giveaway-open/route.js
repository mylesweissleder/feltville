// The doorbell run: POST /api/mail/giveaway-open.
//
// The founding giveaway's opening morning trigger. The
// doorbell list (consent kind 'giveaway_alert', gathered at
// the builder proof by app/api/giveaway/alert) was promised
// exactly one email: this one, on the morning doors open.
// A person (or a scheduler pointed at it later) posts here
// with the admin token, and every opted in address that has
// not been mailed yet gets the giveaway open letter, once.
//
// The gate is the workshop's: the x-admin-token header must
// match RENDER_ADMIN_TOKEN, the same pattern as the digest
// trigger. When the token is not set, the route answers 503
// and the run stays unrun.
//
// Once only is a register rule, not a hope: each row carries
// its sent marker (consents.alert_sent_at), stamped only
// when the provider confirms the send, and the stamp itself
// is guarded on the marker still being empty
// (lib/consents.js). A second call therefore mails nothing
// new and says so in its counts: listed (every yes), mailed
// (this run), alreadyMailed (yeses mailed by earlier runs).
// A send the provider refuses is left unmarked, honestly:
// it was never mailed, and a later run may try it again.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { giveawayOpenMail, consentUrl } from "../../../../lib/mailTemplates";
import { sendMail } from "../../../../lib/mail";
import { listOptIns, giveawayAlertStanding, markGiveawayAlertSent } from "../../../../lib/consents";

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

  if (!dbConfigured) {
    return NextResponse.json({ listed: 0, mailed: 0, alreadyMailed: 0, dbConnected: false });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const rows = await listOptIns(sql, "giveaway_alert");
    const standing = giveawayAlertStanding(rows);

    let mailed = 0;
    for (const row of rows) {
      if (row.alert_sent_at) continue; // Mailed by an earlier run.
      const mail = giveawayOpenMail({
        to: row.email,
        stopUrl: row.token ? consentUrl(row.token, "out") : null,
      });
      const result = await sendMail({ kind: "giveaway_open", ...mail });
      if (result.status === "sent") {
        // The stamp lands only on a confirmed send, and only
        // if no other run stamped it first; either way, this
        // yes has now been mailed its one email.
        await markGiveawayAlertSent(sql, row.id);
        mailed++;
      }
    }

    return NextResponse.json({
      listed: standing.listed,
      mailed,
      alreadyMailed: standing.alreadyMailed,
      dbConnected: true,
    });
  } catch {
    return NextResponse.json(
      { error: "The doorbell run could not finish right now." },
      { status: 503 }
    );
  }
}
