// The Crew Shot page: feltville.com/crew/<id>.
//
// One group portrait, its own address. The finished picture
// hangs here with the crew's names, each name a door to that
// resident's home page. An order still in the workshop shows
// a plain note instead of a picture: no stand-in image is
// ever passed off as the portrait. The orderer's email is
// never read or shown here; the public shape in lib/crew.js
// is all this page knows.

import { notFound } from "next/navigation";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getCrewOrder, publicCrewOrder, crewFirstNames } from "../../../lib/crew";

export const dynamic = "force-dynamic";

async function loadCrew(idSegment) {
  const id = Number(idSegment);
  if (!Number.isInteger(id) || id <= 0 || !dbConfigured) return null;
  try {
    await ensureSchema();
    const row = await getCrewOrder(getSql(), id);
    return row ? publicCrewOrder(row) : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const order = await loadCrew(id);
  if (!order) {
    return { title: "Feltville, a global village of puppets" };
  }
  const names = crewFirstNames(order.members);
  const title = names ? `Crew Shot: ${names}, in Feltville` : "A Crew Shot in Feltville";
  const description =
    "One group portrait of resident puppets together in Feltville, made from their finished puppets, so everyone looks like themselves.";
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
          url: `/crew/${order.id}/opengraph-image`,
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
      images: [`/crew/${order.id}/opengraph-image`],
    },
  };
}

export default async function CrewPage({ params }) {
  const { id } = await params;
  const order = await loadCrew(id);
  if (!order) notFound();
  const finished = (order.status === "approved" || order.status === "live") && order.image;

  return (
    <main className="plotLanding">
      <p className="wordmark">Feltville</p>
      <h1>Crew Shot</h1>
      {finished ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={order.image} alt="A Crew Shot in Feltville" className="crewLandingImg" />
          <p className="plotLandingSub">
            {crewFirstNames(order.members)}, together in Feltville. Made from their finished puppets, so everyone
            looks like themselves.
          </p>
        </>
      ) : (
        <p className="plotLandingSub">
          This Crew Shot is still in the workshop. When its proof is approved, the picture hangs here.
        </p>
      )}
      <div className="crewMemberList">
        <p className="plotStitchesTitle">In the picture</p>
        <ul className="plotStitchList">
          {order.members.map((m) => (
            <li key={m.plotId} className="plotStitchItem">
              <span>
                <a href={`/p/${m.plotId}`}>
                  <strong>{m.name}</strong>
                </a>
                {m.address ? <span> · {m.address}, Feltville</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <a className="plotVisitBtn" href="/">
        Visit Feltville
      </a>
      <p className="plotLandingNote">Get your own people in one picture. A Crew Shot is $10, once.</p>
    </main>
  );
}
