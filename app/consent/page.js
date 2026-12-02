// The consent landing page: /consent.
//
// The one tap links in Feltville's letters (the Gazette ask
// and the Society ask in the welcome, the stop link in the
// weekly roundup) land here after the answer is recorded at
// /api/consent. No form, no settings, nothing to manage: the
// page just says, in plain words, what the tap did. The state
// word arrives as ?state=in or ?state=out; a tap about one
// list carries its list word too (?list=doorbell, ?list=society),
// and that list gets words of its own. Anything else gets the
// short explainer of how village mail works.

export const metadata = {
  title: "Village mail · Feltville",
  description:
    "What your tap just did, in plain words. The Gazette, the weekly roundup, the Society list, and how to stop any of them.",
};

export default async function ConsentPage({ searchParams }) {
  const params = (await searchParams) || {};
  const state = params.state === "in" || params.state === "out" ? params.state : null;
  const doorbell = params.list === "doorbell";
  const society = params.list === "society";
  const party = params.list === "party";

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
        {state === "in" && society && (
          <>
            <h1>You are on the Society list.</h1>
            <p>
              That is the whole of it for now. The Feltville Society is still being made, and your name is on
              the list for the day it opens. No payment was taken, no membership started, and there is nothing
              to cancel.
            </p>
            <p>
              Your home is yours either way. The Society is a little more magic for neighbors who want it,
              never a key to your own door.
            </p>
          </>
        )}
        {state === "in" && !society && (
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
        {state === "out" && society && (
          <>
            <h1>It is stopped.</h1>
            <p>
              Your name is off the Society list. No later letter puts it back; only your own fresh tap can.
              Being off the list changes nothing else: you were never charged, and there was never anything
              to cancel.
            </p>
            <p>
              Your home is still yours. Letters about your own home still come, like a stitch left on your door
              or your puppet proof.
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
        {state === "out" && party && (
          <>
            <h1>You are out of the portrait.</h1>
            <p>
              The workshop will leave you out of your street's block party portrait. That tap is about the
              portrait only.
            </p>
            <p>
              You are still in the party. The wall, the week, and your home are yours either way, and letters
              about your own home still come.
            </p>
          </>
        )}
        {state === "out" && !doorbell && !society && !party && (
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
            <p>
              The Feltville Society keeps a list the same way. It is asked once, with a yes link, and a yes is
              interest only: it starts no membership and charges nothing. No tap means you are not on the list.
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
