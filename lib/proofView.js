// The proof ready letter's landing, as pure rules.
//
// The letter links to /?render=<id>#build. Following that link
// has to show the puppet first: the proof image is the generated
// puppet, the same picture that becomes the resident's public
// portrait when it goes live, so it is safe to show to anyone
// holding the link. The original photo is a different thing
// entirely and never leaves the admin path; the owner's email
// and the render spec never ride this shape either. Acting on
// the proof (approve, ask for one change) still takes the
// owner's email, checked server side by the approve route; the
// email ask lives with those controls, not in front of the
// picture.

// The render id in the page address, read strictly: a positive
// whole number or nothing. Junk in the link is not an error
// wall, it is just no render, and the builder opens as normal.
export function renderIdFromParam(raw) {
  if (raw === null || raw === undefined) return null;
  const n = Number(String(raw).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Where the builder reads one render's proof in public: the
// renders route answers an id with no email attached with the
// public proof shape below, and nothing more.
export function proofFetchPath(renderId) {
  const id = renderIdFromParam(renderId);
  return id ? `/api/renders?id=${id}` : null;
}

// The public shape of one render, picked field by field from
// the register row: the proof image and where it stands. The
// row also carries the owner's email, the original photo, and
// the spec; none of those are copied, ever.
export function publicProofOf(row) {
  if (!row || typeof row !== "object") return null;
  const id = renderIdFromParam(row.id);
  if (!id) return null;
  return {
    id,
    status: typeof row.status === "string" ? row.status : "",
    result_url: row.result_url || null,
    result_data: row.result_data || null,
  };
}

// The proof image itself, from either home it can live in.
export function proofImageOf(proof) {
  if (!proof) return "";
  return proof.result_data || proof.result_url || "";
}

// What the builder shows for a landed render id, from what the
// public read brought back:
// - "proof": a proof is waiting; show the puppet with the
//   approve and one change controls.
// - "approved": the owner already said yes; show the puppet
//   with that word on it, not a dead end.
// - "live": the puppet is finished and moved in; show it.
// - "waiting": the workshop still holds it (queued, or being
//   made again after a change was asked for); say so plainly.
// - "missing": no such render; the builder opens as normal.
export function proofViewState(proof) {
  if (!proof) return "missing";
  switch (proof.status) {
    case "proof_ready":
      return "proof";
    case "approved":
      return "approved";
    case "live":
      return "live";
    default:
      return "waiting";
  }
}
