// Block parties API: the party register's public read.
//
// GET returns every party in public shape (street, week,
// phase, the portrait's order when it is finished), newest
// last the way the register keeps them. Emails and tokens
// never appear: they live in the invites table, server side.
//
// Reading the list is also the trigger. There is no cron in
// this app, so the party sweep (lib/parties.js runPartySweep)
// runs here, lazily, the way holds release and unpaid claims
// let go on their reads: a block that just filled gets its
// party scheduled, its residents get their one announcement
// letter, and a portrait whose day has come gets made. Every
// step of the sweep is guarded at the register, so reading
// twice schedules nothing twice. A sweep failure never takes
// the list down with it: the parties that exist still answer.
//
// GET ?blockId=<id> answers the one latest party for a block,
// the party page's read.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { listParties, getLatestPartyForBlock, publicParty, runPartySweep } from "../../../lib/parties";
import { getCrewOrder, publicCrewOrder } from "../../../lib/crew";

export const dynamic = "force-dynamic";
// The sweep can start a portrait compose, which takes under
// a minute like a single render, so the route gets the full
// window the crew order route gets.
export const maxDuration = 60;

async function withPortrait(sql, party, nowMs) {
  const shape = publicParty(party, nowMs);
  if (!shape) return null;
  if (party.portrait_order_id) {
    const order = await getCrewOrder(sql, party.portrait_order_id).catch(() => null);
    shape.portrait = order ? publicCrewOrder(order) : null;
  } else {
    shape.portrait = null;
  }
  return shape;
}

export async function GET(request) {
  const blockId = new URL(request.url).searchParams.get("blockId") || "";
  if (!dbConfigured) {
    return NextResponse.json({ parties: [], party: null, dbConnected: false });
  }
  try {
    await ensureSchema();
    const sql = getSql();
    // The lazy trigger: schedule, announce, portray, as due.
    // Its failures are its own (a letter refused, a maker
    // down) and are recorded where they belong; the list
    // below answers from the register either way.
    await runPartySweep(sql).catch(() => null);
    const nowMs = Date.now();
    if (blockId) {
      const party = await getLatestPartyForBlock(sql, blockId);
      return NextResponse.json({
        parties: [],
        party: party ? await withPortrait(sql, party, nowMs) : null,
        dbConnected: true,
      });
    }
    const rows = await listParties(sql);
    const parties = [];
    for (const row of rows) {
      const shape = await withPortrait(sql, row, nowMs);
      if (shape) parties.push(shape);
    }
    return NextResponse.json({ parties, party: null, dbConnected: true });
  } catch {
    // A database hiccup must never take the village down with it.
    return NextResponse.json({ parties: [], party: null, dbConnected: false });
  }
}
