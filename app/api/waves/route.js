// Waves API: the wordless hello register.
//
// GET ?plotId= returns the home's public wave counts: every
// wave, the waves this week, and up to three recent wavers by
// their @handles. With &since=<ISO moment> it also returns
// how many waves and stitches landed after that moment, the
// owner's news since their last visit. No emails, no
// connections, ever.
//
// POST { plotId, email? } lands a wave. One wave per identity
// per home per rolling 24 hours; the identity is the email
// when a resident gives one, else the source connection. A
// second wave inside the window is not an error: the answer
// is the counts with the already flag, and no row is written.
// A closed door (the Stitches door) takes no new waves.

import { NextResponse } from "next/server";
import { PLOT_BY_ID } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getDoorOpen } from "../../../lib/guestbook";
import { getHandleForEmail } from "../../../lib/handles";
import {
  WAVE_WINDOW_MS,
  waveDoorCheck,
  waveIdentity,
  waveWindowCheck,
  waveCountsFrom,
  parseSinceParam,
  listWavesForPlot,
  insertWave,
  countWavesByIdentitySince,
  countWavesForPlotSince,
  countStitchesForPlotSince,
} from "../../../lib/waves";

export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

// The source connection, for the anonymous wave window. Vercel
// passes the client address in x-forwarded-for, first entry
// first; x-real-ip is the fallback. Absent both, there is no
// address to count and the wave lands unwindowed.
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

async function countsFor(sql, plotId) {
  const rows = await listWavesForPlot(sql, plotId);
  return waveCountsFrom(rows);
}

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const plotId = params.get("plotId") || "";
  if (!PLOT_BY_ID[plotId]) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }
  const sinceMs = parseSinceParam(params.get("since"));
  if (!dbConfigured) {
    const empty = { total: 0, week: 0, recentWavers: [], dbConnected: false };
    if (sinceMs !== null) empty.sinceCounts = { waves: 0, stitches: 0 };
    return NextResponse.json(empty);
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const counts = await countsFor(sql, plotId);
    const out = { ...counts, dbConnected: true };
    if (sinceMs !== null) {
      const sinceIso = new Date(sinceMs).toISOString();
      const [waves, stitches] = await Promise.all([
        countWavesForPlotSince(sql, plotId, sinceIso),
        countStitchesForPlotSince(sql, plotId, sinceIso),
      ]);
      out.sinceCounts = { waves, stitches };
    }
    return NextResponse.json(out);
  } catch {
    // A database hiccup must never take the village down with it.
    const empty = { total: 0, week: 0, recentWavers: [], dbConnected: false };
    if (sinceMs !== null) empty.sinceCounts = { waves: 0, stitches: 0 };
    return NextResponse.json(empty);
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That wave could not be read." }, { status: 400 });
  }

  const plotId = String(body?.plotId || "");
  if (!PLOT_BY_ID[plotId]) {
    return NextResponse.json({ error: "That home does not exist in Feltville." }, { status: 400 });
  }

  const sourceIp = sourceIpOf(request);
  const identity = waveIdentity({ email: body?.email, sourceIp });

  try {
    await ensureSchema();
    const sql = getSql();

    // The door first: a closed door takes no new waves,
    // whoever is passing.
    const door = waveDoorCheck(await getDoorOpen(sql, plotId));
    if (!door.ok) {
      return NextResponse.json({ error: door.error }, { status: door.status });
    }

    // The window: a wave already landed from this identity in
    // the last 24 hours is the whole answer. No second row.
    if (identity.key) {
      const sinceIso = new Date(Date.now() - WAVE_WINDOW_MS).toISOString();
      const inWindow = await countWavesByIdentitySince(sql, { plotId, identity, sinceIso });
      const win = waveWindowCheck({ wavesInWindow: inWindow });
      if (win.already) {
        const counts = await countsFor(sql, plotId);
        return NextResponse.json({ ...counts, waved: false, already: true });
      }
    }

    // A resident waving carries their name on the door, when
    // they hold one: a snapshot, so the home can say who waved
    // even if the name changes later.
    let handle = null;
    if (identity.kind === "email") {
      const row = await getHandleForEmail(sql, identity.key).catch(() => null);
      handle = row?.handle || null;
    }

    await insertWave(sql, {
      plotId,
      waverEmail: identity.kind === "email" ? identity.key : null,
      waverHandle: handle,
      sourceIp,
    });
    const counts = await countsFor(sql, plotId);
    return NextResponse.json({ ...counts, waved: true, already: false }, { status: 201 });
  } catch {
    return unavailable();
  }
}
