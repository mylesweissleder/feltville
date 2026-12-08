// The weekly roundup trigger: POST /api/mail/digest.
//
// The run itself lives in lib/mail.js (runWeeklyDigest),
// shared with the Sunday cron at /api/mail/digest-scheduled:
// one "Your village this week" letter per owner, news when
// there is news, one small thing for their home either way,
// recorded against the digest_runs watermark. This route is
// the manual trigger: a person posts here with the admin
// token and the roundup runs now, whatever the calendar
// says.
//
// The gate is the workshop's: the x-admin-token header must
// match RENDER_ADMIN_TOKEN, the same pattern as the renders
// admin. When the token is not set, the route answers 503
// and the roundup stays unrun.

import { NextResponse } from "next/server";
import { dbConfigured } from "../../../../lib/db";
import { runWeeklyDigest } from "../../../../lib/mail";

export const dynamic = "force-dynamic";

function adminGate(request) {
  const token = process.env.RENDER_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json(
      { error: "Digest admin is not configured." },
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
    return NextResponse.json({ ownersMailed: 0, skipped: 0, dbConnected: false });
  }

  try {
    const result = await runWeeklyDigest({ scheduled: false });
    const { fired, ...summary } = result;
    return NextResponse.json(summary);
  } catch {
    return NextResponse.json(
      { error: "The roundup could not run right now." },
      { status: 503 }
    );
  }
}
