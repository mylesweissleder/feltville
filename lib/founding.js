// Founding stakes: the flag a person plants in a town that
// does not exist yet.
//
// Feltville is one town today. New towns will be founded,
// and the ruling is that they are founded by the people who
// want them: a crew, a company, a fandom, a place. This
// register is where that wanting is written down. A stake
// is a name on the list, one free line naming the town they
// dream of, and a promise of exactly one thing: first word
// when founding opens. No price, no date, no dibs: the
// constitution's resident dibs window is a separate thing,
// for residents, and this list does not promise it.
//
// The register is demand proof and the founding order book,
// not a product. It is separate from the consents register
// on purpose: a stake is not a yes to any mail kind, it is
// its own list with its own one promise. No letter is sent
// for a stake; the village writes when founding opens, and
// the section copy says exactly that much.
//
// Privacy: the ideas are planning data. Nothing anywhere
// renders them, or the emails behind them, in a public
// shape. The only public read is the count, a number.
//
// The pure rules at the top have no imports, so
// scripts/test-founding.mjs can exercise them directly.
// The register helpers below take the Neon sql client and
// are server only.

export const TOWN_IDEA_MAX = 120;
export const FOUNDING_IP_LIMIT = 20;
export const FOUNDING_IP_WINDOW_MS = 3600 * 1000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The cleaned form of a stake's email: trimmed, lowered,
// and checked, the same shape every public route in the
// village asks for. Anything that is not a plausible email
// cleans to "", which the route reads as a refusal.
export function cleanFoundingEmail(value) {
  const em = String(value || "").trim().toLowerCase();
  if (em.length > 120) return "";
  return EMAIL_RE.test(em) ? em : "";
}

// The cleaned form of the town idea: the one free line.
// Trimmed, its runs of whitespace folded to single spaces,
// capped at TOWN_IDEA_MAX letters. The idea is optional: an
// empty line, or nothing at all, cleans to null, which the
// register stores as no idea yet, never as an empty string.
export function cleanTownIdea(value) {
  if (typeof value !== "string") return null;
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) return null;
  return clean.slice(0, TOWN_IDEA_MAX);
}

// One stake per email. A repeat visit plants the flag
// again, and the write it makes is decided here: no row
// yet is an insert; a row standing is an update, and the
// idea it carries is the new line when a new line was
// written, the standing line when the repeat left the
// field blank. Replanting never erases a dream by accident.
export function planStakeWrite(existingRow, incomingIdea) {
  if (!existingRow) {
    return { action: "insert", townIdea: incomingIdea || null };
  }
  return {
    action: "update",
    townIdea: incomingIdea || existingRow.town_idea || null,
  };
}

// The per connection throttle decision for a stake write,
// in the family of the claim and preview caps. ipCount is
// the connection's stake writes in the last hour, or null
// when the request carried no source address to count, in
// which case the throttle stays silent, the same posture
// as the other caps.
export function foundingIpCapDecision({ ipCount, limit = FOUNDING_IP_LIMIT } = {}) {
  if (ipCount === null || ipCount === undefined) return { allow: true, reason: null };
  if ((Number(ipCount) || 0) >= limit) return { allow: false, reason: "ip-cap" };
  return { allow: true, reason: null };
}

// The only public shape the register ever takes: a count.
// Any input that is not a whole, positive number of stakes
// reads as zero; the count never goes negative and never
// carries anything but the number.
export function foundingCountShape(value) {
  const n = Math.floor(Number(value) || 0);
  return { count: n > 0 ? n : 0 };
}

// ----------------------------------------------------------------
// Register helpers. These take the Neon sql client from
// lib/db.js.

// Write a stake: insert it, or update the standing row's
// idea and moment when the email already holds one. The
// plan (lib rules above) decides the idea the write
// carries, so the route and the register never disagree
// about what a replant means. Returns the plan's action.
export async function upsertFoundingStake(sql, { email, townIdea, sourceIp }) {
  const existing = await sql`
    SELECT email, town_idea
    FROM founding_stakes
    WHERE email = ${email}
  `;
  const plan = planStakeWrite(existing[0] || null, townIdea);
  if (plan.action === "insert") {
    await sql`
      INSERT INTO founding_stakes (email, town_idea, source_ip)
      VALUES (${email}, ${plan.townIdea}, ${sourceIp})
    `;
  } else {
    await sql`
      UPDATE founding_stakes
      SET town_idea = ${plan.townIdea}, source_ip = ${sourceIp}, updated_at = now()
      WHERE email = ${email}
    `;
  }
  return plan.action;
}

// How many stakes stand in the register. A number, and
// nothing else ever leaves through this door.
export async function countFoundingStakes(sql) {
  const rows = await sql`
    SELECT count(*)::int AS n
    FROM founding_stakes
  `;
  return foundingCountShape(rows[0]?.n).count;
}

// The connection's stake writes in the last hour, counted
// off the rows' updated moments (every write, insert or
// replant, stamps its moment, and a stake's latest writer
// is the connection on its row). Null when the request
// carried no source address, so the cap decision can stay
// silent the way the other caps do.
export async function countFoundingWritesForIp(sql, sourceIp) {
  if (!sourceIp) return null;
  const rows = await sql`
    SELECT count(*)::int AS n
    FROM founding_stakes
    WHERE source_ip = ${sourceIp}
      AND updated_at > now() - interval '1 hour'
  `;
  return rows[0]?.n || 0;
}
