// Giveaway API: the founding giveaway's public state.
//
// GET returns where the giveaway stands: the phase (before, open,
// full), how many giveaway homes are claimed, the cap of 100, and
// the opening date. That is all the homepage section and the claim
// panel read. No emails, no claim rows: the count is a number out
// of the register, with the same privacy posture as /api/claims.
//
// The phase is computed server side from the Los Angeles date and
// the real register count (lib/giveaway.js). The seeded founding
// cast never counts: they live in code, not in the register. When
// the database is not configured or cannot be reached, the count
// reads zero and the phase follows the date alone, so the section
// still tells the truth about the calendar.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { countGiveawayClaimsSql, publicGiveawayState } from "../../../lib/giveaway";

export const dynamic = "force-dynamic";

export async function GET() {
  const now = new Date();
  if (!dbConfigured) {
    return NextResponse.json({ ...publicGiveawayState({ now, claimedCount: 0 }), dbConnected: false });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const claimed = await countGiveawayClaimsSql(sql);
    return NextResponse.json({ ...publicGiveawayState({ now, claimedCount: claimed }), dbConnected: true });
  } catch {
    // A database hiccup must never take the village down with it.
    return NextResponse.json({ ...publicGiveawayState({ now, claimedCount: 0 }), dbConnected: false });
  }
}
