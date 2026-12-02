// The name on the door: feltville.com/<handle>.
//
// A resident's handle is their shareable address. This route is
// the village's catch all front step, and it only ever does one
// of three things:
// - A current handle sends the visitor to the resident's home
//   page, /p/<plotId>, where the share card and the door into
//   the village live.
// - An old spelling (an alias kept from a handle change) sends
//   the visitor to the current spelling first, so the canonical
//   name is what travels.
// - Anything else is not a handle, and the answer is a plain
//   404: the village's real pages (privacy, terms, gift, p) are
//   static routes and never reach this file, and the reserved
//   list in lib/handles.js keeps a handle from ever taking a
//   route's name anyway.

import { notFound, redirect } from "next/navigation";
import { dbConfigured, getSql, ensureSchema } from "../../lib/db";
import { normalizeHandleInput, handleFormatIssue, resolveHandle } from "../../lib/handles";

export const dynamic = "force-dynamic";

export default async function HandlePage({ params }) {
  const { handle: raw } = await params;
  const name = normalizeHandleInput(raw);
  if (!name || handleFormatIssue(name) || !dbConfigured) notFound();

  let resolved = null;
  try {
    await ensureSchema();
    resolved = await resolveHandle(getSql(), name);
  } catch {
    resolved = null;
  }
  if (!resolved || resolved.type === "none" || !resolved.plotId) notFound();

  if (resolved.type === "alias") {
    redirect(`/${resolved.handle}`);
  }
  redirect(`/p/${resolved.plotId}`);
}
