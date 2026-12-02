// The share picture at the handle's own address:
// feltville.com/<handle>/opengraph-image.
//
// A handle is a second door to the same home, and the card a
// shared link shows should be the home's own card, not a
// generic one. So this route does no drawing of its own: it
// resolves the handle to its plot (the same lookup the
// handle page makes) and hands the plot id to the plot
// page's OG image, the one implementation every Feltville
// share card comes from. A name that does not resolve gets
// that implementation's plain village card, the same answer
// an unknown plot gets.

import { dbConfigured, getSql, ensureSchema } from "../../lib/db";
import { normalizeHandleInput, handleFormatIssue, resolveHandle } from "../../lib/handles";
import PlotOgImage from "../p/[plotId]/opengraph-image";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A resident and their home in Feltville";

export default async function HandleOgImage({ params }) {
  const { handle: raw } = await params;
  const name = normalizeHandleInput(raw);

  let plotId = null;
  if (name && !handleFormatIssue(name) && dbConfigured) {
    try {
      await ensureSchema();
      const resolved = await resolveHandle(getSql(), name);
      if (resolved && resolved.type !== "none" && resolved.plotId) {
        plotId = resolved.plotId;
      }
    } catch {
      plotId = null;
    }
  }

  return PlotOgImage({ params: Promise.resolve({ plotId: plotId || "no-such-home" }) });
}
