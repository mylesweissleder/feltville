// The shareable plot page: feltville.com/p/<plotId>.
//
// This is the link a resident pastes into their bio and sends to
// friends. Crawlers read the metadata and the route's OG image, so
// the preview card anywhere (iMessage, X, Facebook, Discord) shows
// this resident's puppet and plot. Humans get a small landing with
// the resident's summary and a prominent door into the village; a
// client side redirect follows after a brief moment, with the link
// as the no-JS path.

import { notFound, redirect } from "next/navigation";
import { PLOT_BY_ID } from "../../../lib/village";
import { getPlotShare, shareTitle, shareDescription } from "../../../lib/plotResident";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { publicNotesFrom, listNotesForPlot, countVisibleNotes, patchColorFor } from "../../../lib/guestbook";
import { normalizeHandleInput, handleFormatIssue, resolveHandle, handlesByPlotId } from "../../../lib/handles";
import PlotRedirect from "../../../components/PlotRedirect";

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

// The stitches on this plot, read only: the count and the first
// few patches for the landing strip. A register hiccup simply
// leaves the strip off the page; the landing never depends on it.
async function stitchStripFor(plotId) {
  if (!dbConfigured) return null;
  try {
    await ensureSchema();
    const sql = getSql();
    const [rows, count] = await Promise.all([listNotesForPlot(sql, plotId), countVisibleNotes(sql, plotId)]);
    if (!count) return null;
    const byPlot = await handlesByPlotId(sql).catch(() => new Map());
    const notes = publicNotesFrom(rows)
      .slice(0, 3)
      .map((n) => ({ ...n, author_handle: n.author_plot_id ? byPlot.get(n.author_plot_id) || null : null }));
    return { count, notes };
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
  const title = shareTitle(share);
  const description = shareDescription(share);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "Feltville",
      type: "website",
      images: [
        {
          url: `/p/${plotId}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`/p/${plotId}/opengraph-image`],
    },
  };
}

export default async function PlotPage({ params }) {
  const { plotId } = await params;
  if (!PLOT_BY_ID[plotId]) {
    const target = await redirectForHandle(plotId);
    if (target) redirect(target);
    notFound();
  }
  const share = await getPlotShare(plotId);
  const { plot, zone, resident, address } = share;
  const visitHref = `/?plot=${plotId}`;
  const stitches = resident ? await stitchStripFor(plotId) : null;

  return (
    <main className="plotLanding">
      <PlotRedirect plotId={plotId} />
      <p className="wordmark">Feltville</p>
      {resident ? (
        <>
          {resident.puppetImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resident.puppetImageUrl}
              alt={`${resident.name} the puppet`}
              className="plotLandingPortrait"
            />
          ) : (
            <div
              className="plotLandingMedallion"
              style={{ background: resident.felt }}
              aria-hidden="true"
            >
              {resident.name.charAt(0)}
            </div>
          )}
          <h1>
            {resident.name} lives at {address}
          </h1>
          <p className="plotLandingSub">
            From {resident.hometown}
            {resident.country ? `, ${resident.country}` : ""}. Now living at {address},{" "}
            {zone?.name}, Feltville.
          </p>
          {resident.bio ? <p className="plotLandingBio">{resident.bio}</p> : null}
          {resident.message ? (
            <p className="residentSign">&ldquo;{resident.message}&rdquo;</p>
          ) : null}
          {resident.seed ? (
            <p className="plotLandingNote">
              One of the founding cast, the invented neighbors who live here while the village fills.
            </p>
          ) : resident.founderOf ? (
            <p className="plotLandingSub">
              Founder, {resident.founderOf}. The first person from their town to move in.
            </p>
          ) : null}
          {plot.prestige ? (
            <p className="prestigeNote">{plot.prestige}. The only one of its kind, and it has its resident.</p>
          ) : null}
          {stitches ? (
            <div className="plotStitches">
              <p className="plotStitchesTitle">
                {stitches.count} {stitches.count === 1 ? "stitch" : "stitches"} on the fence
              </p>
              <ul className="plotStitchList">
                {stitches.notes.map((n, i) => (
                  <li key={n.id} className="plotStitchItem">
                    <span className="stitchSwatch" style={{ background: patchColorFor(i) }}>
                      {String(n.author_name || "?").charAt(0).toUpperCase()}
                    </span>
                    <span>
                      <strong>{n.author_name}</strong>
                      {n.author_handle ? <span> @{n.author_handle}</span> : null} {n.body}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="plotLandingNote">Leave one of your own. Open this home in the village and say hi.</p>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <h1>An open home at {address}</h1>
          <p className="plotLandingSub">
            {zone?.name}, Feltville. {zone?.blurb}.
          </p>
          <p className="plotLandingSub">
            {plot.prestige
              ? `${plot.prestige}, the only one of its kind, is still open for $${plot.price}.`
              : `Still open for $${plot.price}. Claim it and move your puppet in.`}
          </p>
        </>
      )}
      <a className="plotVisitBtn" href={visitHref}>
        Visit this home in Feltville
      </a>
      <p className="plotLandingNote">Taking you into the village in a moment.</p>
    </main>
  );
}
