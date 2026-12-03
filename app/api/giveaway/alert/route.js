// The doorbell list tap: POST /api/giveaway/alert.
//
// The ask lives in two places (components/Builder.js): at the
// builder proof, and in the homepage giveaway section, where
// a reader who has not made a puppet yet can still join the
// list. While the giveaway is still in its before days, a tap
// on "Email me on December 7" is owed exactly one email, the
// morning the founding giveaway opens. This route records
// that yes.
//
// The proof tap's credential is the one the proof routes
// already use: the render id plus the email on the render's
// own row. The email in the request is never trusted on its
// own; it must match the render the id names, the render
// must be a free preview (no claim behind it) sitting at
// proof_ready or approved. The homepage tap carries no
// render: a plain email is its whole credential, the way the
// Society list tap is (POST /api/consent), because a yes here
// is only the one morning email, and the row it writes is
// born with its own stop token. Either way, the giveaway
// must still be before its opening day, checked here against
// the register and the Los Angeles date (lib/giveaway.js),
// never on the client's word. The yes lands in the consents
// register as kind 'giveaway_alert' (lib/consents.js),
// through the same transition a token tap takes, so it is
// idempotent and a stop tap still sticks.

import { NextResponse } from "next/server";
import { dbConfigured, getSql, ensureSchema } from "../../../../lib/db";
import { countGiveawayClaimsSql, giveawayPhase } from "../../../../lib/giveaway";
import { recordConsentOptIn } from "../../../../lib/consents";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function registerDown() {
  return NextResponse.json(
    { error: "The village register is not available right now." },
    { status: 503 }
  );
}

export async function POST(request) {
  if (!dbConfigured) return registerDown();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "That tap could not be read." }, { status: 400 });
  }

  // A render id names the proof tap; no render id at all is
  // the homepage tap, a plain email yes. A render id that is
  // present but not a whole positive number is neither, and
  // is refused the way it always was.
  const rawRenderId = body?.renderId;
  const renderId = Number.isInteger(rawRenderId) ? rawRenderId : null;
  const email = String(body?.email || "").trim().toLowerCase();
  if (rawRenderId !== undefined && rawRenderId !== null && (renderId === null || renderId <= 0)) {
    return NextResponse.json({ error: "A puppet is required for the list." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return NextResponse.json(
      { error: "A valid email is needed. It is how the morning email finds you." },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();

    // The proof tap only: the email must be the render's
    // own, and the render must be a free preview waiting at
    // its proof. The homepage tap skips this whole block; its
    // email was shape checked above, and the phase gate
    // below is the check it answers to.
    if (renderId !== null) {
      const rows = await sql`
        SELECT id, claim_id, email, status FROM renders WHERE id = ${renderId}
      `;
      if (!rows.length) {
        return NextResponse.json({ error: "That puppet does not exist." }, { status: 404 });
      }
      const render = rows[0];
      if (String(render.email || "").toLowerCase() !== email) {
        return NextResponse.json(
          { error: "That email does not match this puppet. Use the email you made it with." },
          { status: 403 }
        );
      }
      if (render.claim_id !== null && render.claim_id !== undefined) {
        return NextResponse.json(
          { error: "That puppet already has a home. The list is for puppets still waiting." },
          { status: 409 }
        );
      }
      if (render.status !== "proof_ready" && render.status !== "approved") {
        return NextResponse.json(
          { error: "Your proof is not ready yet. The list opens when your proof does." },
          { status: 409 }
        );
      }
    }

    // The phase gate, server side: the list only takes names
    // while the giveaway is still ahead. Once doors open (or
    // the 100 are gone), there is no morning left to promise.
    const claimed = await countGiveawayClaimsSql(sql);
    if (giveawayPhase(new Date(), claimed) !== "before") {
      return NextResponse.json(
        { error: "The doorbell list closed when the giveaway opened." },
        { status: 409 }
      );
    }

    const row = await recordConsentOptIn(sql, {
      email,
      kind: "giveaway_alert",
      source: renderId !== null ? "builder_proof" : "homepage",
    });
    if (!row) return registerDown();
    return NextResponse.json({ ok: true, status: row.status }, { status: 201 });
  } catch {
    return registerDown();
  }
}
