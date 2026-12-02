// The consent landing page: /consent.
//
// The one tap links in Feltville's letters (the Gazette ask
// in the welcome, the stop link in the weekly roundup) land
// here after the answer is recorded at /api/consent. No form,
// no settings, nothing to manage: the page just says, in
// plain words, what the tap did. The state word arrives as
// ?state=in or ?state=out; anything else gets the short
// explainer of how village mail works.

export const metadata = {
  title: "Village mail · Feltville",
  description:
    "What your tap just did, in plain words: the Gazette, the weekly roundup, and how to stop either one.",
};

export default async function ConsentPage({ searchParams }) {
  const params = (await searchParams) || {};
  const state = params.state === "in" || params.state === "out" ? params.state : null;
  const doorbell = params.list === "doorbell";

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

      <main className="legalPage">
        {state === "in" && (
          <>
            <h1>You are in.</h1>
            <p>
              The Gazette, the village paper, will come to your email when there is news worth sending. That is
              the whole deal: no noise, and nothing else changes.
            </p>
            <p>
              Changed your mind? Every roundup letter carries a stop link, and one tap there stops the paper
              too.
            </p>
          </>
        )}
        {state === "out" && doorbell && (
          <>
            <h1>It is stopped.</h1>
            <p>
              Your name is off the doorbell list for good. That list only ever had the one email in it, the
              morning the founding giveaway opened, and it sends nothing else.
            </p>
            <p>
              Nothing else changes. If you live here, letters about your own home still come, like a stitch
              left on your door or your puppet proof.
            </p>
          </>
        )}
        {state === "out" && !doorbell && (
          <>
            <h1>It is stopped.</h1>
            <p>
              The weekly roundup will not come to you any more, and neither will the Gazette. The tap is
              recorded, and no later letter asks you again or turns it back on.
            </p>
            <p>
              Your home is still yours. Letters about your own home still come, like a stitch left on your door
              or your puppet proof. Those are your doorbell, not the paper.
            </p>
          </>
        )}
        {state === null && (
          <>
            <h1>Village mail, in plain words.</h1>
            <p>
              Feltville sends a few letters. Some are about your own home: your deed, your puppet proof, a
              stitch on your door, and a short roundup when the village moves around your home. Those come
              because you live here.
            </p>
            <p>
              One thing is asked, never assumed: the Gazette, the village paper. The welcome letter asks once,
              with a yes link. No tap means no paper, and every roundup carries a stop link that stops the
              roundup and the paper both.
            </p>
          </>
        )}

        <p className="legalFoot">
          <a href="/">Back to the village</a>
        </p>
      </main>
    </>
  );
}
