// The gift reveal page: feltville.com/gift/<token>.
//
// This is the link a giver sends their person. It opens on the
// reveal copy: someone saved you a seat, the plot is yours, no
// card, no catch. The Make my puppet button lands the recipient in
// the builder with the gift token and the gifted plot riding
// along, and the claim that follows is written under the
// recipient's own email at the tier of the price the giver paid:
// $5 flat for a plot at $5 and under, the plot's own price above
// that, Prestige rights intact on a Prestige gift.
//
// A gift that has already been claimed says so warmly and points
// at the resident's plot page instead. A gift whose 7 days ran
// out unclaimed says that plainly too: the home opened up again,
// and this link no longer claims anything. An unknown token is a
// plain 404: a gift link is a key, and a wrong key opens nothing.

import { notFound } from "next/navigation";
import { PLOT_BY_ID, zoneById, zoneTheme } from "../../../lib/village";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getGiftByToken, giftBuilderPath, isGiftReleased } from "../../../lib/gifts";
import { SceneDressing } from "../../../components/PlotScene";

export const dynamic = "force-dynamic";

async function giftFor(token) {
  if (!dbConfigured || !token) return null;
  try {
    await ensureSchema();
    const sql = getSql();
    return await getGiftByToken(sql, token);
  } catch {
    // A database hiccup reads as no gift, never as a broken page.
    return null;
  }
}

export async function generateMetadata() {
  return {
    title: "A gift home in Feltville",
    description:
      "Someone saved you a seat in Feltville, a global village of puppets. Open your gift home, make your puppet, and move in.",
    openGraph: {
      title: "A gift home in Feltville",
      description:
        "Someone saved you a seat in Feltville, a global village of puppets. Open your gift home, make your puppet, and move in.",
      siteName: "Feltville",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: "A gift home in Feltville",
      description:
        "Someone saved you a seat in Feltville, a global village of puppets. Open your gift home, make your puppet, and move in.",
    },
  };
}

export default async function GiftPage({ params }) {
  const { token } = await params;
  const gift = await giftFor(token);
  if (!gift) notFound();
  const plot = PLOT_BY_ID[gift.plot_id];
  if (!plot) notFound();
  const zone = zoneById(plot.zoneId);
  const address = `${plot.number} ${plot.street}`;
  const giverName = gift.giver_name || "A friend";

  if (gift.status === "claimed") {
    return (
      <main className="plotLanding">
        <p className="wordmark">Feltville</p>
        <h1>This gift has moved in.</h1>
        <p className="plotLandingSub">
          The home at {address}, {zone?.name}, was a gift from {giverName}, and its resident has claimed it and
          moved in. Come and meet them on their street.
        </p>
        <a className="plotVisitBtn" href={`/p/${plot.id}`}>
          Visit the home in Feltville
        </a>
      </main>
    );
  }

  if (isGiftReleased(gift)) {
    return (
      <main className="plotLanding">
        <p className="wordmark">Feltville</p>
        <h1>This gift's week ran out.</h1>
        <p className="plotLandingSub">
          {giverName} saved you the home at {address}, {zone?.name}, but a gift waits 7 days, and this one was
          never claimed in time. The home has opened up again for the village.
        </p>
        <p className="plotLandingSub">
          Ask {giverName} to send a fresh gift, or come and pick a home of your own.
        </p>
        <a className="plotVisitBtn" href="/">
          Visit Feltville
        </a>
      </main>
    );
  }

  return (
    <main className="plotLanding">
      <p className="wordmark">Feltville</p>
      <div
        className="giftScene"
        style={{ background: `linear-gradient(180deg, #fdf6e3 0%, ${zoneTheme(plot.zoneId).ground} 130%)` }}
        aria-hidden="true"
      >
        <SceneDressing zoneId={plot.zoneId} />
      </div>
      <h1>Someone saved you a seat in Feltville.</h1>
      <p className="plotLandingSub">
        {giverName} gave you a home at {address}. It is yours. No card, no catch.
      </p>
      <p className="plotLandingSub">
        Feltville is a village of puppets on one shared map. Your home is real here: your own address, your own
        sign, your neighbors on your street.
      </p>
      <p className="plotLandingSub">
        Your home is in {zone?.name}. {zone?.blurb}.
      </p>
      <p className="plotLandingSub">
        Add your photo and we will make your puppet. Claim your home, then write your sign inside it and come meet
        your street.
      </p>
      <a className="plotVisitBtn" href={giftBuilderPath(gift)}>
        Make my puppet
      </a>
      <p className="plotLandingNote">Your puppet is part of the gift. It costs you nothing.</p>
    </main>
  );
}
