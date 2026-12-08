// Handles API: the name on the door.
//
// GET ?handle=<name> resolves a name in public shape: the
// resident's current handle and the plot their home sits on, or
// a 404 when the name is nobody's. Aliases resolve too, marked
// via: "alias", with the current handle named, so a caller can
// send the visitor to the canonical spelling. No emails, ever.
//
// POST { email, handle } picks or changes the caller's handle.
// The gates, in order: the email must own at least one claim
// (the handle belongs to a resident, and the email is the
// resident identity); the resident must be at the $5 level on a
// stored claim (lib/handles.js handleEligibleForClaims, read off
// tier_price like the link bundle); the name must pass format,
// the reserved list, and the sign civility filter; and the name
// must be free, as a current handle and as an alias. Uniqueness
// is the database's word in the end: the write runs under the
// unique indexes, and a racer's violation is re-read and
// answered as taken, never a 500.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import {
  normalizeHandleInput,
  handleIssue,
  handleEligibleForClaims,
  handleTakenCheck,
  handleChangePlan,
  HANDLE_TAKEN_COPY,
  HANDLE_LEVEL_COPY,
  getClaimsForEmail,
  getHandleForEmail,
  lookupHandle,
  resolveHandle,
  applyHandleChange,
} from "../../../lib/handles";
import { getMainClaimForEmail } from "../../../lib/mainHome";
import { queueHandleMail } from "../../../lib/mail";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function GET(request) {
  const name = normalizeHandleInput(new URL(request.url).searchParams.get("handle") || "");
  if (!name) {
    return NextResponse.json({ error: "A handle is needed." }, { status: 400 });
  }
  if (!dbConfigured) {
    return NextResponse.json({ error: "That name is not claimed in Feltville." }, { status: 404 });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const resolved = await resolveHandle(sql, name);
    if (resolved.type === "none" || !resolved.plotId) {
      return NextResponse.json({ error: "That name is not claimed in Feltville." }, { status: 404 });
    }
    return NextResponse.json({
      handle: resolved.handle,
      plotId: resolved.plotId,
      via: resolved.type === "alias" ? "alias" : "current",
    });
  } catch {
    return NextResponse.json({ error: "That name is not claimed in Feltville." }, { status: 404 });
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That name could not be read." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "Enter the email you claimed with, so we know the home is yours." },
      { status: 400 }
    );
  }

  const check = handleIssue(body?.handle);
  if (!check.ok) {
    return NextResponse.json({ error: check.error, reason: check.reason }, { status: 400 });
  }
  const handle = check.handle;

  try {
    await ensureSchema();
    const sql = getSql();

    // Resident gate: the handle belongs to a person with a home.
    const claims = await getClaimsForEmail(sql, email);
    if (!claims.length) {
      return NextResponse.json(
        { error: "Claim a home first. The name goes on a door, and the door needs a home." },
        { status: 403 }
      );
    }
    // Level gate: the $5 level, read off the stored tier prices.
    if (!handleEligibleForClaims(claims)) {
      return NextResponse.json({ error: HANDLE_LEVEL_COPY }, { status: 403 });
    }

    const plotId = claims[0].plot_id;

    // Taken check, then write; a unique violation on the write
    // means a racer landed between the two, so look once more
    // and answer with what the register now says.
    for (let attempt = 0; attempt < 3; attempt++) {
      const [existing, found] = await Promise.all([
        getHandleForEmail(sql, email),
        lookupHandle(sql, handle),
      ]);
      const taken = handleTakenCheck({ current: found.current, alias: found.alias, email });
      if (taken.taken) {
        return NextResponse.json({ error: HANDLE_TAKEN_COPY }, { status: 409 });
      }
      const plan = handleChangePlan({ existing, next: handle });
      if (!plan.set) {
        // Already your name: nothing to write, same answer.
        return NextResponse.json({ handle, plotId, changed: false });
      }
      try {
        await applyHandleChange(sql, { email, plan });
        // A first name earns its own letter: the welcome went
        // out before the name existed, carrying the home's
        // plot address, so this is the letter that hands the
        // resident the link with their name on it (and says
        // the old address still works). A rename earns none:
        // the resident already knows they hold two links.
        if (!existing) {
          try {
            const mainClaim = await getMainClaimForEmail(sql, email).catch(() => null);
            const namedRows = await sql`
              SELECT resident_name FROM claims
              WHERE lower(email) = ${email}
              ORDER BY created_at ASC, id ASC
              LIMIT 1
            `.catch(() => []);
            queueHandleMail({
              to: email,
              name: namedRows?.[0]?.resident_name || "",
              handle,
              plotId: mainClaim?.plot_id || plotId,
            });
          } catch {
            // The letter is a courtesy on top of the name:
            // its failure never touches the saved handle.
          }
        }
        return NextResponse.json({ handle, plotId, changed: true }, { status: 201 });
      } catch (err) {
        const text = `${err?.code || ""} ${err?.message || ""} ${err?.detail || ""}`;
        if (text.includes("23505") || text.toLowerCase().includes("duplicate key") || text.toLowerCase().includes("unique")) {
          continue; // Re-read and let the taken check speak.
        }
        throw err;
      }
    }
    return NextResponse.json({ error: HANDLE_TAKEN_COPY }, { status: 409 });
  } catch {
    return unavailable();
  }
}
