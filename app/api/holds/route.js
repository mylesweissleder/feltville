// Holds API: block holds for crews.
//
// GET returns the active holds in public shape: block, crew name,
// end time, and the plots still held. Lead emails and invite tokens
// are never returned here. The token is the crew's key; it travels
// only in the invite link the crew shares itself.
//
// POST starts a hold. The rule (lib/holds.js): the block needs 3 or
// more real claims in the register, the seeded founding cast never
// counts, the creator's email must own one of those claims, and a
// block carries one active hold at a time. The hold runs 14 days
// from creation. The response includes the token, once, so the
// creator can share the invite link; after that the token lives
// only in links the crew passes around.

import { NextResponse } from "next/server";
import { BLOCK_BY_ID, RESIDENT_BY_PLOT, publishedTextIssue } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import {
  HOLD_DAYS,
  MIN_BLOCK_CLAIMS,
  makeHoldToken,
  holdEligibility,
  openPlotIds,
  invitePathFor,
  getActiveHold,
  listActiveHolds,
} from "../../../lib/holds";
import { claimOccupiesHome, releaseStaleUnpaidClaims } from "../../../lib/claimCaps";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function unavailable() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

// Every plot the village already considers taken: the seeded
// founding cast plus every saved claim that still holds its
// home. A released claim (lib/claimCaps.js: an unpaid claim
// whose 7 days ran out) holds nothing, so its plot is not
// taken here; the release sweep runs first so the register
// itself agrees.
async function takenPlotIds(sql) {
  await releaseStaleUnpaidClaims(sql);
  const rows = await sql`SELECT plot_id, payment_status, created_at FROM claims`;
  const taken = new Set(Object.keys(RESIDENT_BY_PLOT));
  for (const r of rows) {
    if (claimOccupiesHome(r)) taken.add(r.plot_id);
  }
  return taken;
}

function publicHold(hold, block, taken) {
  return {
    block_id: hold.block_id,
    block_name: block ? block.name : hold.block_id,
    crew_name: hold.crew_name,
    expires_at: hold.expires_at,
    held_plot_ids: block ? openPlotIds(block, taken) : [],
  };
}

export async function GET() {
  if (!dbConfigured) return NextResponse.json({ holds: [], dbConnected: false });
  try {
    await ensureSchema();
    const sql = getSql();
    const [rows, taken] = await Promise.all([listActiveHolds(sql), takenPlotIds(sql)]);
    const holds = rows
      .map((h) => publicHold(h, BLOCK_BY_ID[h.block_id], taken))
      .filter((h) => h.held_plot_ids.length > 0);
    return NextResponse.json({ holds, dbConnected: true });
  } catch {
    // Same promise as the claims register: a hiccup never takes
    // the village down with it.
    return NextResponse.json({ holds: [], dbConnected: false });
  }
}

export async function POST(request) {
  if (!dbConfigured) return unavailable();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That hold could not be read." }, { status: 400 });
  }

  const blockId = String(body?.blockId || "");
  const block = BLOCK_BY_ID[blockId];
  if (!block) {
    return NextResponse.json({ error: "That block does not exist in Feltville." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed to hold a block. It must match the email on your claim." },
      { status: 400 }
    );
  }

  const crewName = String(body?.crewName || "").trim().slice(0, 40);
  if (!crewName) {
    return NextResponse.json({ error: "Your crew needs a name before it can hold a block." }, { status: 400 });
  }
  // The crew name is painted on the block for the whole village, so
  // it passes the published text filter like every other public
  // word, and a trip is the same friendly refusal.
  if (publishedTextIssue(crewName)) {
    return NextResponse.json(
      { error: "The village sign painter cannot paint that crew name. Try another way of writing it.", field: "crewName" },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();

    // Real claims on this block: rows in the register whose plot
    // sits on the block and whose claim still holds its home.
    // Seeded residents are not in the register, so they can never
    // count toward a hold; a released claim is not a resident
    // any more either, so it cannot count, and it cannot make
    // its old owner a block owner. The release sweep runs first
    // so the register itself agrees.
    await releaseStaleUnpaidClaims(sql);
    const blockPlots = new Set(block.plotIds);
    const claimRows = await sql`SELECT plot_id, email, payment_status, created_at FROM claims`;
    const blockClaims = claimRows.filter((r) => blockPlots.has(r.plot_id) && claimOccupiesHome(r));
    const creatorOwnsOne = blockClaims.some((r) => String(r.email || "").toLowerCase() === email);

    const activeHold = await getActiveHold(sql, blockId);
    const check = holdEligibility({
      realClaimCount: blockClaims.length,
      creatorOwnsOne,
      hasActiveHold: Boolean(activeHold),
    });
    if (!check.ok) {
      if (check.reason === "active") {
        return NextResponse.json(
          { error: `This block is already held for the ${activeHold.crew_name} crew. Their hold is still running.` },
          { status: 409 }
        );
      }
      if (check.reason === "not-owner") {
        return NextResponse.json(
          { error: "You need a home on this block before you can hold it for your crew. Claim a home here first." },
          { status: 403 }
        );
      }
      return NextResponse.json(
        {
          error: `A hold starts when ${MIN_BLOCK_CLAIMS} homes on the block are claimed by real residents. This block has ${blockClaims.length} so far.`,
        },
        { status: 400 }
      );
    }

    const token = makeHoldToken();
    const expiresAt = new Date(Date.now() + HOLD_DAYS * 86400000).toISOString();
    const rows = await sql`
      INSERT INTO holds (block_id, lead_email, crew_name, token, expires_at)
      VALUES (${blockId}, ${email}, ${crewName}, ${token}, ${expiresAt})
      RETURNING id, block_id, crew_name, token, created_at, expires_at
    `;
    const hold = rows[0];
    const taken = new Set(Object.keys(RESIDENT_BY_PLOT));
    for (const r of claimRows) {
      if (claimOccupiesHome(r)) taken.add(r.plot_id);
    }
    return NextResponse.json(
      {
        hold: {
          id: hold.id,
          block_id: hold.block_id,
          block_name: block.name,
          crew_name: hold.crew_name,
          token: hold.token,
          expires_at: hold.expires_at,
          held_plot_ids: openPlotIds(block, taken),
        },
        invitePath: invitePathFor(hold.block_id, hold.token),
      },
      { status: 201 }
    );
  } catch {
    return unavailable();
  }
}
