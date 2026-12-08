// The founder's welcome: when a new resident claims their
// FIRST home in Feltville, the founder leaves a stitch on
// their door and waves, the way he did by hand for the first
// stranger on 2026-12-07. Ruled by Myles that night: automate
// the welcome notes, and not all the same.
//
// The note is picked from a bank, never written twice the
// same way in a row across the village: the pick is keyed to
// the claim id, so every claim gets a stable but different
// note. A street's first settler gets a first-on-the-street
// line. The stitch alert letter rides with the stitch, so
// the welcome reaches the new neighbor's inbox as well as
// their door.
//
// The discipline:
// - First homes only. A second home is a neighbor moving
//   across town, not a new arrival, and gets no note.
// - The founder's own claims never get one.
// - One per home, ever: if a founder stitch already stands
//   on the plot, this is a no-op (safe to call twice).
// - It writes directly through lib/guestbook.js and
//   lib/waves.js, not through the public routes, so the
//   public rate guards (one stitch per email per hour
//   village-wide) do not apply: the house welcoming its own
//   new residents is not a visitor knocking. The civility
//   bar still applies: every note in the bank passes the
//   published-text filter, and the test suite pins that.
// - It never throws into the claim that triggered it. A
//   failed welcome leaves the claim exactly as it stood.

import { PLOT_BY_ID, BLOCK_BY_PLOT, publishedTextIssue } from "./village.js";
import { insertNote } from "./guestbook.js";
import { insertWave } from "./waves.js";
import { claimOccupiesHome } from "./claimCaps.js";

export const FOUNDER_WELCOME = {
  name: "Myles Weissleder",
  email: "mylermail@gmail.com",
  plotId: "harbour-30",
  hometown: "Novato",
  handle: "myles",
};

export const WELCOME_NOTES = [
  "Welcome home, neighbor. Glad you found the place. The porch light is on at 8 Boardwalk if you need anything. Myles",
  "Hey, welcome to Feltville. You picked a good spot. Come say hi anytime, I am over at 8 Boardwalk. Myles",
  "Welcome in. The town is small and the neighbors are friendly. First stitch is on me. Myles, at 8 Boardwalk",
  "A new light in a window. Welcome home. If you need a hand settling in, knock at 8 Boardwalk. Myles",
  "Welcome, neighbor. Hang your sign, make yourself at home, and wander by 8 Boardwalk sometime. Myles",
  "Hi from down the road. Welcome to Feltville. The guestbook works both ways, come sign mine anytime. Myles",
  "Welcome home. Every house here starts small and grows. Say hi when you are out walking. Myles, 8 Boardwalk",
  "You made it. Welcome to the neighborhood. Coffee is on at 8 Boardwalk if you are ever by. Myles",
];

export const FIRST_ON_STREET_NOTES = [
  "Welcome home, and a first: yours is the first light on your street. The porch light is on at 8 Boardwalk. Myles",
  "First home on your street, that makes you its founder. Welcome. Come say hi at 8 Boardwalk anytime. Myles",
  "Welcome in. You are the first to settle on your street, so the street is yours to start. Myles, 8 Boardwalk",
];

// The pick: stable for a claim, varied across claims. Pure,
// so the tests can walk the whole bank.
export function pickFounderWelcome({ firstOnStreet = false, claimId = 0 } = {}) {
  const bank = firstOnStreet ? FIRST_ON_STREET_NOTES : WELCOME_NOTES;
  const n = Number.isFinite(claimId) ? Math.abs(Math.trunc(claimId)) : 0;
  return bank[n % bank.length];
}

// Every note the founder might ever send, checked the way a
// resident's own stitch would be. The tests pin this; the
// runtime trusts it.
export function welcomeNotesClean() {
  return [...WELCOME_NOTES, ...FIRST_ON_STREET_NOTES].every(
    (note) => note.length <= 140 && !publishedTextIssue(note)
  );
}

export async function leaveFounderWelcome(sql, { claim, email } = {}) {
  try {
    if (!claim || !claim.plot_id || !email) return { sent: false, reason: "missing" };
    const to = String(email).toLowerCase();
    if (to === FOUNDER_WELCOME.email) return { sent: false, reason: "own" };
    if (!PLOT_BY_ID[claim.plot_id]) return { sent: false, reason: "unknown_plot" };

    const existing = await sql`
      SELECT id FROM guestbook_notes
      WHERE plot_id = ${claim.plot_id} AND author_plot_id = ${FOUNDER_WELCOME.plotId}
      LIMIT 1
    `;
    if (existing.length) return { sent: false, reason: "already" };

    // First on the street: no other live claim in this plot's
    // block. The block is one street in one zone, the same
    // unit block holds run on.
    const blockId = BLOCK_BY_PLOT[claim.plot_id];
    const blockPlotIds = Object.keys(BLOCK_BY_PLOT).filter((id) => BLOCK_BY_PLOT[id] === blockId);
    const blockClaims = await sql`
      SELECT id, plot_id, payment_status, status, created_at FROM claims
      WHERE plot_id = ANY(${blockPlotIds}) AND id <> ${claim.id}
    `;
    const firstOnStreet = !blockClaims.some((row) => claimOccupiesHome(row));

    const body = pickFounderWelcome({ firstOnStreet, claimId: claim.id });
    const note = await insertNote(sql, {
      plotId: claim.plot_id,
      authorName: FOUNDER_WELCOME.name,
      authorEmail: FOUNDER_WELCOME.email,
      authorPlotId: FOUNDER_WELCOME.plotId,
      authorHometown: FOUNDER_WELCOME.hometown,
      body,
    });
    if (!note) return { sent: false, reason: "insert" };

    await insertWave(sql, {
      plotId: claim.plot_id,
      waverEmail: FOUNDER_WELCOME.email,
      waverHandle: FOUNDER_WELCOME.handle,
      sourceIp: null,
    }).catch(() => null);

    // The stitch alert letter is the caller's to queue (the
    // claims route, which already holds lib/mail.js): this
    // module stays free of the mailer so the note bank and
    // the pick stay unit testable on their own.
    return { sent: true, body, firstOnStreet };
  } catch {
    return { sent: false, reason: "error" };
  }
}
