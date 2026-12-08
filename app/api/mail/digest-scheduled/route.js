// The weekly roundup, scheduled trigger:
// /api/mail/digest-scheduled.
//
// vercel.json points a cron here every Sunday (18:00 UTC,
// late morning Pacific). The cron carries no secret, so this
// route holds none either: it is safe by design, not by
// credential. The run it calls (runWeeklyDigest in
// lib/mail.js) stands down on its own when the last run is
// less than six days old, mails only owners the consent
// rules allow, and gives every letter its own one tap stop
// link, so a stray extra firing mails nothing it should not.
//
// Vercel cron calls with GET; POST is answered the same way
// for symmetry with the other mail triggers.

import { NextResponse } from "next/server";
import { dbConfigured } from "../../../../lib/db";
import { runWeeklyDigest } from "../../../../lib/mail";

export const dynamic = "force-dynamic";

async function run() {
  if (!dbConfigured) {
    return NextResponse.json({ fired: false, ownersMailed: 0, dbConnected: false });
  }
  try {
    const result = await runWeeklyDigest({ scheduled: true });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "The scheduled roundup could not finish right now." },
      { status: 503 }
    );
  }
}

export async function GET() {
  return run();
}

export async function POST() {
  return run();
}
