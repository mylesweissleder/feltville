// The claim panel's puppet guard, as pure rules.
//
// The failure this prevents: a visitor uploads a photo, the
// workshop starts on their real puppet, and then they claim a
// home before the puppet is approved. The claim as written
// carries the builder's parts spec, so the home opens wearing
// the stand-in face while the real photo puppet sits in the
// workshop, and nothing on the panel ever said so. The guard
// is the panel saying so, in time:
//
// - "proof": the email's newest unattached render is a proof
//   waiting on its maker's word. The panel shows the proof
//   with the approve action; approving there is enough,
//   because the claim itself attaches an approved render
//   (lib/previewAttach.js).
// - "making": a render is still in the workshop (queued, or
//   being made again). The panel says so and names the choice:
//   wait for it, or claim now with the stand-in, stated as a
//   choice and never the silent default.
// - "approved": an approved render waits unattached. The
//   claim takes it as the portrait on its own; the panel just
//   says it will move in, so the resident is not surprised.
// - "unmade": the draft carries an uploaded photo but no
//   render was ever made (the Make button was never pressed).
//   The panel says so in one line and offers the make there.
// - "none": no photo, no waiting render. The parts only path,
//   and the panel is exactly as it was.
//
// Pure: same inputs, same answer, on the server and the
// client alike. The render input is the small read shape
// (lib/proofView.js publicProofOf), never the photo or spec.

export function claimGuardFor({ hasPhoto, render } = {}) {
  const status = render && typeof render.status === "string" ? render.status : "";
  if (status === "proof_ready") return "proof";
  if (status === "queued" || status === "reroll_requested") return "making";
  if (status === "approved") return "approved";
  return hasPhoto ? "unmade" : "none";
}
