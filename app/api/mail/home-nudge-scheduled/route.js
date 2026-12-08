// The home nudge, scheduled trigger:
// /api/mail/home-nudge-scheduled.
//
// vercel.json points a daily cron here (16:00 UTC, morning
// Pacific). The cron carries no secret, so this route holds
// none either: it is safe by design, not by credential. The
// run it calls (runHomeNudges in lib/mail.js) writes at most
// one letter per resident ever (the mail log remembers), only
// inside a 3 to 14 day window after the claim, and only to
// residents the consent rules allow, so a stray extra firing
// mails nothing it should not.
//
// Vercel cron calls with GET; POST is answered the same way
// for symmetry with the other mail triggers.

import { NextResponse } from "next/server";
import { dbConfigured } from "../../../../lib/db";
import { runHomeNudges, runHouseNudges } from "../../../../lib/mail";

export const dynamic = "force-dynamic";

async function run() {
  if (!dbConfigured) {
    return NextResponse.json({ nudged: 0, dbConnected: false });
  }
  try {
    const home = await runHomeNudges();
    const house = await runHouseNudges();
    return NextResponse.json({
      nudged: home.nudged,
      skipped: home.skipped,
      houseNudged: house.nudged,
      houseSkipped: house.skipped,
      dbConnected: true,
    });
  } catch {
    return NextResponse.json(
      { error: "The home nudge run could not finish right now." },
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
