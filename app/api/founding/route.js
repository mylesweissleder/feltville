// Founding stakes API: the flag planted in a future town.
//
// POST { email, townIdea? } plants a stake: one row per
// email in the founding register, the email cleaned the way
// every public route cleans it, the town idea optional and
// capped at one short line. A repeat post from the same
// email is the same success: it updates the idea (a blank
// line keeps the standing one) and answers as the first
// post did. Writes are throttled per connection, 20 in a
// rolling hour, the family rate.
//
// GET returns the count of stakes standing, and only that:
// { count }. Emails and ideas are planning data and never
// leave the register in any shape.
//
// No letter is sent for a stake. The village writes when
// founding opens; that promise lives in the section copy,
// not in a mail run.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import {
  cleanFoundingEmail,
  cleanTownIdea,
  foundingIpCapDecision,
  foundingCountShape,
  upsertFoundingStake,
  countFoundingStakes,
  countFoundingWritesForIp,
} from "../../../lib/founding";

export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

// The source connection, for the per connection throttle.
// Vercel passes the client address in x-forwarded-for,
// first entry first; x-real-ip is the fallback. Absent
// both, there is no address to count and the throttle
// stays silent, the posture of every cap in the village.
function sourceIpOf(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return null;
}

export async function GET() {
  if (!dbConfigured) {
    return NextResponse.json(foundingCountShape(0));
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const count = await countFoundingStakes(sql);
    return NextResponse.json(foundingCountShape(count));
  } catch {
    // A database hiccup must never take the village down
    // with it: the count reads zero rather than erroring.
    return NextResponse.json(foundingCountShape(0));
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That flag could not be read. Try again." }, { status: 400 });
  }

  const email = cleanFoundingEmail(body?.email);
  if (!email) {
    return NextResponse.json(
      { error: "That email does not look right. Check it and try again." },
      { status: 400 }
    );
  }
  const townIdea = cleanTownIdea(body?.townIdea);
  const sourceIp = sourceIpOf(request);

  try {
    await ensureSchema();
    const sql = getSql();

    // The throttle first: one connection plants at most 20
    // flags in a rolling hour, counted off the register's
    // own write moments.
    const ipCount = await countFoundingWritesForIp(sql, sourceIp);
    const cap = foundingIpCapDecision({ ipCount });
    if (!cap.allow) {
      return NextResponse.json(
        { error: "Too many flags from this connection in the last hour. Try again later." },
        { status: 429 }
      );
    }

    await upsertFoundingStake(sql, { email, townIdea, sourceIp });
    const count = await countFoundingStakes(sql);
    return NextResponse.json({ planted: true, ...foundingCountShape(count) }, { status: 201 });
  } catch {
    return unavailable();
  }
}
