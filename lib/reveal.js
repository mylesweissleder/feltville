// The Builder's step 2 reveal decision: what "Look at you!"
// shows, decided from the draft alone so it is testable off
// the page.
//
// - "photo": the photo path is active and a photo has been
//   uploaded in this draft. Step 2 shows the visitor's OWN
//   photo (the felt treatment quick look). A photo path visitor
//   never sees a stand-in face presented as them.
// - "standin": the parts path is active. Step 2 shows the
//   matched village face that stands in for the look picked.
// - "none": the photo path is active but no photo has been
//   uploaded yet, so there is nothing of the visitor's to
//   show and no parts look to stand in.
//
// Pure: same draft, same answer, on the server and the client
// alike.

export function revealKindFor(draft) {
  const d = draft || {};
  if (!d.usePhoto) return "standin";
  return d.photoUrl ? "photo" : "none";
}
