// The shareable plot page: feltville.com/p/<plotId>.
//
// This is the link a resident pastes into their bio and sends to
// friends. Crawlers read the metadata and the route's OG image, so
// the preview card anywhere (iMessage, X, Facebook, Discord) shows
// this resident's puppet and plot. Humans get a small landing with
// the resident's summary and a prominent door into the village; a
// client side redirect follows after a brief moment, with the link
// as the no-JS path.

import { notFound } from "next/navigation";
import { PLOT_BY_ID } from "../../../lib/village";
import { getPlotShare, shareTitle, shareDescription } from "../../../lib/plotResident";
import PlotRedirect from "../../../components/PlotRedirect";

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
  if (!PLOT_BY_ID[plotId]) notFound();
  const share = await getPlotShare(plotId);
  const { plot, zone, resident, address } = share;
  const visitHref = `/?plot=${plotId}`;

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
          {resident.message ? (
            <p className="residentSign">&ldquo;{resident.message}&rdquo;</p>
          ) : null}
          {resident.seed ? (
            <p className="plotLandingNote">
              One of the founding cast, the invented neighbours who live here while the village fills.
            </p>
          ) : resident.founderOf ? (
            <p className="plotLandingSub">
              Founder, {resident.founderOf}. The first person from their town to move in.
            </p>
          ) : null}
          {plot.prestige ? (
            <p className="prestigeNote">{plot.prestige}. The only one of its kind, and it has its resident.</p>
          ) : null}
        </>
      ) : (
        <>
          <h1>An open plot at {address}</h1>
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
        Visit this plot in Feltville
      </a>
      <p className="plotLandingNote">Taking you into the village in a moment.</p>
    </main>
  );
}
