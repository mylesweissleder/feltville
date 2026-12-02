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
//
// The share card travels with the door, not just the home:
// generateMetadata below resolves the same handle to the same
// plot and serves the plot's own share metadata (the shared
// builder in lib/plotResident.js), with the OG image pointing
// at the plot's image route. A link pasted as
// feltville.com/<handle> therefore previews with the resident's
// puppet and address, exactly as the /p/<plotId> link does,
// and this segment's opengraph-image route serves that same
// picture at the handle's own image address.

import { notFound, redirect } from "next/navigation";
import { dbConfigured, getSql, ensureSchema } from "../../lib/db";
import { normalizeHandleInput, handleFormatIssue, resolveHandle } from "../../lib/handles";
import { getPlotShare, plotShareMetadata } from "../../lib/plotResident";

export const dynamic = "force-dynamic";

const FALLBACK_METADATA = { title: "Feltville, a global village of puppets" };

// The one lookup both the page and its metadata make: the
// handle's resolution, or null when the name is not shaped
// like a handle, the register is absent, or the register
// cannot be reached. A resolution of type "none" is a real
// answer (no such name), not a failure; the callers read the
// type for themselves.
async function resolveName(raw) {
  const name = normalizeHandleInput(raw);
  if (!name || handleFormatIssue(name) || !dbConfigured) return null;
  try {
    await ensureSchema();
    return await resolveHandle(getSql(), name);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const { handle: raw } = await params;
  const resolved = await resolveName(raw);
  if (!resolved || resolved.type === "none" || !resolved.plotId) return FALLBACK_METADATA;
  const share = await getPlotShare(resolved.plotId).catch(() => null);
  if (!share) return FALLBACK_METADATA;
  return plotShareMetadata(resolved.plotId, share);
}

export default async function HandlePage({ params }) {
  const { handle: raw } = await params;
  const resolved = await resolveName(raw);
  if (!resolved || resolved.type === "none" || !resolved.plotId) notFound();

  if (resolved.type === "alias") {
    redirect(`/${resolved.handle}`);
  }
  redirect(`/p/${resolved.plotId}`);
}
