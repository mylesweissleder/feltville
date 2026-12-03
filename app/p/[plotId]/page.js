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
import { headers } from "next/headers";
import { PLOT_BY_ID } from "../../../lib/village";
import { getPlotShare, plotShareMetadata } from "../../../lib/plotResident";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { normalizeHandleInput, handleFormatIssue, resolveHandle } from "../../../lib/handles";
import { recordPageView, visitedLine } from "../../../lib/pageViews";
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

// The visitor's connection, for the hit counter's window.
// Vercel passes the client address in x-forwarded-for, first
// entry first; x-real-ip is the fallback. The address itself
// is only ever hashed (lib/pageViews.js); it is never stored.
function sourceIpOf(headerList) {
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.slice(0, 64);
  }
  const real = headerList.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return null;
}

export default async function PlotPage({ params }) {
  const { plotId } = await params;
  if (!PLOT_BY_ID[plotId]) {
    const target = await redirectForHandle(plotId);
    if (target) redirect(target);
    notFound();
  }
  // The hit counter: this load is a visit, counted here on
  // the server before the page goes out, and the home wears
  // its new total. A handle lands on this page too, so both
  // addresses count the same load once. A counter that fails
  // never costs anyone their visit: the page still opens.
  let visitedText = "";
  if (dbConfigured) {
    try {
      await ensureSchema();
      const headerList = await headers();
      const total = await recordPageView(getSql(), {
        plotId,
        sourceIp: sourceIpOf(headerList),
      });
      visitedText = visitedLine(total);
    } catch {
      visitedText = "";
    }
  }
  return <HomePageApp plotId={plotId} visitedText={visitedText} />;
}
