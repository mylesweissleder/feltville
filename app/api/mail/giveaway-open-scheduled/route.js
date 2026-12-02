// The doorbell run, scheduled trigger:
// /api/mail/giveaway-open-scheduled.
//
// The founding giveaway opens Monday December 7, 2026, and
// the doorbell list was promised its one email that morning.
// A person should not have to be awake for that promise to
// be kept, so vercel.json points a daily cron at this route
// (15:00 UTC, 7:00 AM Pacific). The cron carries no secret,
// so this route holds none either: it is safe by design,
// not by credential.
//
// - It acts only while the giveaway stands open, judged by
//   the same Los Angeles date rule as the giveaway itself
//   (lib/giveaway.js). Before opening day, and after the
//   hundred are gone, the answer is a plain no-op.
// - When it does act, it runs the same doorbell run as the
//   manual admin trigger (runGiveawayOpenMail in
//   lib/mail.js), which mails only the opted in doorbell
//   list.
// - The once only marker on each consent row makes every
//   repeat firing a no-op that mails nothing new, so the
//   daily cron is harmless on every morning but one, and a
//   manual run and a scheduled run can never mail the same
//   person twice.
//
// Vercel cron calls with GET; POST is answered the same way
// for symmetry with the other mail triggers.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { countGiveawayClaimsSql, scheduledDoorbellDecision } from "../../../../lib/giveaway";
import { runGiveawayOpenMail } from "../../../../lib/mail";

export const dynamic = "force-dynamic";

async function run() {
  if (!dbConfigured) {
    return NextResponse.json({ fired: false, phase: null, mailed: 0, dbConnected: false });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const claimed = await countGiveawayClaimsSql(sql);
    const decision = scheduledDoorbellDecision({ now: new Date(), claimedCount: claimed });

    if (!decision.fire) {
      // Not the morning, or no longer the morning: a plain
      // no-op, and the counts say nothing was mailed.
      return NextResponse.json({
        fired: false,
        phase: decision.phase,
        listed: 0,
        mailed: 0,
        alreadyMailed: 0,
        dbConnected: true,
      });
    }

    const result = await runGiveawayOpenMail();
    return NextResponse.json({ fired: true, phase: decision.phase, ...result });
  } catch {
    return NextResponse.json(
      { error: "The scheduled doorbell run could not finish right now." },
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
