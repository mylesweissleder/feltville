// The weekly roundup trigger: POST /api/mail/digest.
//
// There is no cron in this app, so this route is the trigger:
// a person (or a scheduler pointed at it later) posts here with
// the admin token, and the roundup runs. Each run reads the
// news since the last run's watermark (the digest_runs table;
// the first run looks back seven days), writes one "Your
// village this week" letter per owner with news, records the
// run, and answers a summary. Owners with a quiet week get
// nothing, and a wave never earns a letter of its own: waves
// live here, counted, beside the stitches.
//
// The gate is the workshop's: the x-admin-token header must
// match RENDER_ADMIN_TOKEN, the same pattern as the renders
// admin. When the token is not set, the route answers 503 and
// the roundup stays unrun.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { listHandles } from "../../../../lib/handles";
import { digestWindow, digestForOwner, digestMail } from "../../../../lib/mailTemplates";
import {
  sendMail,
  getLastDigestRun,
  recordDigestRun,
  listClaimsForDigest,
  listStitchesInWindow,
  listWavesInWindow,
} from "../../../../lib/mail";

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
    await ensureSchema();
    const sql = getSql();

    const nowMs = Date.now();
    const last = await getLastDigestRun(sql);
    const lastEndMs = last ? new Date(last.window_end).getTime() : null;
    const { sinceMs, untilMs } = digestWindow({ lastEndMs, nowMs });
    const sinceIso = new Date(sinceMs).toISOString();
    const untilIso = new Date(untilMs).toISOString();

    const [claims, stitches, waves, handleRows] = await Promise.all([
      listClaimsForDigest(sql),
      listStitchesInWindow(sql, sinceIso, untilIso),
      listWavesInWindow(sql, sinceIso, untilIso),
      listHandles(sql).catch(() => []),
    ]);
    const handleByEmail = new Map(handleRows.map((h) => [h.email, h.handle]));

    // Group the register by owner: the email is the resident,
    // and their earliest claim is the home their link lands on.
    const owners = new Map();
    for (const claim of claims) {
      const email = String(claim.email || "").trim().toLowerCase();
      if (!email) continue;
      if (!owners.has(email)) {
        owners.set(email, { email, name: claim.resident_name, firstPlotId: claim.plot_id, plotIds: [] });
      }
      owners.get(email).plotIds.push(claim.plot_id);
    }

    let ownersMailed = 0;
    let skipped = 0;
    for (const owner of owners.values()) {
      const news = digestForOwner({
        ownerEmail: owner.email,
        plotIds: owner.plotIds,
        stitches,
        waves,
        sinceMs,
        untilMs,
      });
      if (!news) {
        skipped++;
        continue;
      }
      const mail = digestMail({
        to: owner.email,
        name: owner.name,
        plotId: owner.firstPlotId,
        handle: handleByEmail.get(owner.email) || null,
        news: { ...news, homeCount: owner.plotIds.length },
      });
      const result = await sendMail({ kind: "digest", ...mail });
      if (result.status === "sent") ownersMailed++;
      else skipped++;
    }

    // The run is recorded whatever it mailed: the watermark
    // moves to this run's end, so the next run starts here.
    await recordDigestRun(sql, { windowStartIso: sinceIso, windowEndIso: untilIso, ownersMailed });

    return NextResponse.json({
      ownersMailed,
      skipped,
      windowStart: sinceIso,
      windowEnd: untilIso,
      dbConnected: true,
    });
  } catch {
    return NextResponse.json(
      { error: "The roundup could not run right now." },
      { status: 503 }
    );
  }
}
