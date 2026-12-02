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
//
// Consents (lib/consents.js) bind the run: an owner whose
// standing is opted_out is skipped whole, and every letter
// that does go out carries its own one tap stop link plus a
// List-Unsubscribe header built from the same address. The
// summary answers the Gazette opt-in count beside the run's
// own numbers.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { listHandles } from "../../../../lib/handles";
import { digestWindow, digestForOwner, digestMail, consentUrl } from "../../../../lib/mailTemplates";
import {
  sendMail,
  getLastDigestRun,
  recordDigestRun,
  listClaimsForDigest,
  listStitchesInWindow,
  listWavesInWindow,
} from "../../../../lib/mail";
import { listConsents, ensureConsentAsked, digestEligible, countOptIns } from "../../../../lib/consents";
import { listParties, digestPartyLines } from "../../../../lib/parties";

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

    const [claims, stitches, waves, handleRows, consentRows] = await Promise.all([
      listClaimsForDigest(sql),
      listStitchesInWindow(sql, sinceIso, untilIso),
      listWavesInWindow(sql, sinceIso, untilIso),
      listHandles(sql).catch(() => []),
      listConsents(sql).catch(() => []),
    ]);
    const handleByEmail = new Map(handleRows.map((h) => [h.email, h.handle]));
    // Block party news for this window, computed from the
    // whole party register (lib/parties.js): a street that
    // held its party inside the window earns its line, and
    // the village's first party is named as the first. The
    // lines ride every letter this run sends; they never
    // earn a letter of their own, the way waves never do.
    const partyRows = await listParties(sql).catch(() => []);
    const partyLines = digestPartyLines(partyRows, { sinceMs, untilMs });
    // Consent standings, read once for the whole run. The
    // roundup is service mail about an owner's own home, so a
    // missing row never blocks it; an opted_out row always
    // does (lib/consents.js, digestEligible).
    const consentByEmail = new Map(
      consentRows.filter((c) => c.kind === "gazette").map((c) => [c.email, c])
    );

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
      // An opt-out stops the roundup before any news is read:
      // their standing is the whole decision.
      if (!digestEligible(consentByEmail.get(owner.email) || null)) {
        skipped++;
        continue;
      }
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
      // Every roundup carries its own way out, so the owner's
      // consent row is readied here when they have none yet
      // (born 'asked', source 'roundup'; an existing row keeps
      // its status untouched). The stop link and the
      // List-Unsubscribe header carry the same address.
      let unsubscribeUrl = null;
      try {
        const row =
          consentByEmail.get(owner.email) ||
          (await ensureConsentAsked(sql, { email: owner.email, kind: "gazette", source: "roundup" }));
        if (row && row.token) unsubscribeUrl = consentUrl(row.token, "out");
      } catch {
        // A letter without its stop link does not go out at
        // all: the way out is part of the letter, not a garnish.
        skipped++;
        continue;
      }
      if (!unsubscribeUrl) {
        skipped++;
        continue;
      }
      const mail = digestMail({
        to: owner.email,
        name: owner.name,
        plotId: owner.firstPlotId,
        handle: handleByEmail.get(owner.email) || null,
        news: { ...news, homeCount: owner.plotIds.length },
        unsubscribeUrl,
        partyLines,
      });
      const result = await sendMail({
        kind: "digest",
        ...mail,
        headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
      });
      if (result.status === "sent") ownersMailed++;
      else skipped++;
    }

    // The run is recorded whatever it mailed: the watermark
    // moves to this run's end, so the next run starts here.
    await recordDigestRun(sql, { windowStartIso: sinceIso, windowEndIso: untilIso, ownersMailed });

    // The Gazette count rides along, so one trigger answers
    // both questions: what the roundup did, and how many
    // residents have said yes to the paper.
    const gazetteOptIns = await countOptIns(sql, "gazette").catch(() => 0);

    return NextResponse.json({
      ownersMailed,
      skipped,
      gazetteOptIns,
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
