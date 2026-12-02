// /party?block=<blockId>: the party page. One street's
// block party, its portrait when the workshop has made it,
// and its wall. A plain server page in the style of the
// consent pages; the wall itself is the client component,
// which reads the wall API and posts to it.
//
// An unknown street gets the friendly lost way copy and
// nothing else. A street that has never had a party says so
// plainly, with the way home.

import PartyWall from "../../components/PartyWall";
import { BLOCK_BY_ID, zoneById } from "../../lib/village";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Block party · Feltville",
  description: "One street in Feltville, filled up and celebrating.",
};

function PageShell({ children }) {
  return (
    <>
      <header className="siteHeader">
        <a href="/" className="brandHome" aria-label="Feltville home">
          <img className="brandLockup" src="/brand/feltville-lockup-horizontal.svg" alt="Feltville" width="144" height="40" />
        </a>
        <nav>
          <a href="/">Back to the village</a>
        </nav>
      </header>
      <main className="legalPage">{children}</main>
    </>
  );
}

export default async function PartyPage({ searchParams }) {
  const params = (await searchParams) || {};
  const blockId = String(params.block || "");
  const block = BLOCK_BY_ID[blockId];

  if (!block) {
    return (
      <PageShell>
        <h1>That street has lost its way.</h1>
        <p>There is no street by that name in the village. Nothing was changed by opening this page.</p>
        <p className="legalFoot">
          <a href="/">Back to the village</a>
        </p>
      </PageShell>
    );
  }

  const zone = zoneById(block.zoneId);

  return (
    <PageShell>
      <p className="deedEyebrow">Feltville · Block party</p>
      <h1>{block.name}</h1>
      <p>
        {block.name} is a street in {zone ? zone.name : "the village"}. When every home on a street has
        a resident, the street throws a block party for a week.
      </p>
      <PartyWall blockId={block.id} street={block.name} />
      <p className="legalFoot">
        <a href="/">Back to the village</a>
      </p>
    </PageShell>
  );
}
