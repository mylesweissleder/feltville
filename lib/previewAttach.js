// Preview attach: an approved preview becomes the claim's
// puppet.
//
// The flow this serves: a visitor makes a puppet in the
// builder before claiming (a free preview render), sees the
// proof, and approves it. Approval is the binding gate in the
// whole pipeline. When that same person then claims a home,
// the approved puppet is theirs already: the claim takes it
// as its portrait and its render moves in with them, instead
// of the deed workshop starting over and the approved proof
// sitting orphaned on a preview row.
//
// The rules, and why each one is strict:
// - Same email only, compared the way the register keys
//   emails (trimmed, lower case). A puppet is its maker's.
// - Status 'approved' only. proof_ready is a proof still
//   waiting on its maker's word; the claim never promotes a
//   proof its maker has not approved.
// - Unattached only: a render with a claim_id is spent, and
//   one render attaches to exactly one claim, ever. A second
//   claim by the same person starts with no puppet and uses
//   the deed workshop like anyone else.
// - The render must carry its image (a workshop result_url,
//   or the generated result_data). An approved row without an
//   image has nothing to move in.
// - When several approved previews wait, the latest approved
//   wins: the most recent approval is the puppet its maker
//   settled on. The rest stay unattached, untouched.
//
// The pure pick sits at the top and is unit tested by
// scripts/test-preview-attach.mjs. The claims route fetches
// the candidate rows, asks the pick, and writes the attach
// through guarded updates (lib/db.js carries the schema: the
// link is the renders table's own claim_id column).

// The image a render carries into a claim: the workshop's
// result_url when one is set, else the generated result_data.
// This is the same order the renders admin uses when it moves
// a render live.
export function renderImageFor(render) {
  if (!render) return null;
  const url = typeof render.result_url === "string" ? render.result_url.trim() : "";
  if (url) return url;
  const data = typeof render.result_data === "string" ? render.result_data.trim() : "";
  return data || null;
}

function rowTimeMs(row) {
  const v = row?.updated_at || row?.created_at;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

// May this render attach to a claim by this email? Every
// guard above, in one place, so the route and the tests read
// the same rule.
export function renderAttachable(render, email) {
  if (!render) return false;
  const owner = String(render.email || "").trim().toLowerCase();
  const claimer = String(email || "").trim().toLowerCase();
  if (!owner || !claimer || owner !== claimer) return false;
  if (render.claim_id !== null && render.claim_id !== undefined) return false;
  if (render.status !== "approved") return false;
  return Boolean(renderImageFor(render));
}

// The render a new claim takes, from the candidate rows: the
// latest approved, unattached preview its maker owns, or
// null when there is nothing to attach. Latest is read off
// the row's updated stamp (the approval wrote it), with the
// row id as the tiebreak, so the pick never depends on the
// order rows arrived in.
export function pickRenderToAttach(renders, email) {
  const candidates = (Array.isArray(renders) ? renders : []).filter((r) =>
    renderAttachable(r, email)
  );
  if (!candidates.length) return null;
  candidates.sort((a, b) => rowTimeMs(b) - rowTimeMs(a) || (Number(b.id) || 0) - (Number(a.id) || 0));
  return candidates[0];
}

// The claim state an attach writes: the render is live (it
// moved in), and the claim wears its image from the start.
export function attachedClaimState(render) {
  return { render_status: "live", puppet_image_url: renderImageFor(render) };
}
