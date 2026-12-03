// The shareable plot page: feltville.com/p/<plotId>.
//
// This is the link a resident pastes into their bio and sends to
// friends. Crawlers read the metadata and the route's OG image, so
// the preview card anywhere (iMessage, X, Facebook, Discord) shows
// this resident's puppet and plot. Humans get the home itself:
// the resident's own page, scene, card, stitches, waves, and,
// for the owner, Settling in and the deed room. The page is
// the home; it no longer hands anyone on to the map.

import { notFound, redirect } from "next/navigation";
import { PLOT_BY_ID } from "../../../lib/village";
import { getPlotShare, plotShareMetadata } from "../../../lib/plotResident";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { normalizeHandleInput, handleFormatIssue, resolveHandle } from "../../../lib/handles";
import HomePageApp from "../../../components/HomePageApp";

// /p/<handle> works too: the name on the door resolves at this
// address as well as at the top level. A current handle sends
// the visitor to the home's own /p/<plotId> page; an old
// spelling sends them to the current spelling first. A segment
// that is neither a plot nor a handle is a plain 404.
async function redirectForHandle(segment) {
  const name = normalizeHandleInput(segment);
  if (!name || handleFormatIssue(name) || !dbConfigured) return null;
  try {
    await ensureSchema();
    const resolved = await resolveHandle(getSql(), name);
    if (!resolved || resolved.type === "none" || !resolved.plotId) return null;
    return resolved.type === "alias" ? `/p/${resolved.handle}` : `/p/${resolved.plotId}`;
  } catch {
    return null;
  }
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { plotId } = await params;
  if (!PLOT_BY_ID[plotId]) {
    return { title: "Feltville, a global village of puppets" };
  }
  const share = await getPlotShare(plotId);
  return plotShareMetadata(plotId, share);
}

export default async function PlotPage({ params }) {
  const { plotId } = await params;
  if (!PLOT_BY_ID[plotId]) {
    const target = await redirectForHandle(plotId);
    if (target) redirect(target);
    notFound();
  }
  return <HomePageApp plotId={plotId} />;
}
