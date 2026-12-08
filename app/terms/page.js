// Terms: feltville.com/terms.
//
// Written from what the code actually does. Plots are digital
// items on an invented map. Payments run through Stripe Payment
// Links, so Feltville never touches a card number. Public words
// and links pass the published text filter, and adult and gambling
// domains are blocked in cleanLinks. A block hold is 14 days
// (lib/holds.js HOLD_DAYS) and claims no ownership of open plots.

export const metadata = {
  title: "Terms · Feltville",
  description:
    "The rules of the village in plain words: what a home is, how paying works, the sign painter rules, and how crew holds work.",
};

export default function TermsPage() {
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
        <h1>Terms</h1>
        <p className="legalDate">Last updated December 7, 2026</p>
        <p>
          These are the rules of the village, in plain words. By claiming a home, you agree to them.
        </p>

        <h2>What a home is</h2>
        <p>
          A Feltville home is a digital spot in an invented village. It is a picture on a shared map, and a page of
          your own. It is not real land and not real property. It has no cash value. It is not an investment, and we
          make no promise that you can resell it or get any money back from it. You are buying a place in a made up
          place, because it is fun and because your people are there.
        </p>
        <p>
          The village itself is invented too. Its first residents, the founding cast, are made up neighbors, and the
          site marks them as such.
        </p>

        <h2>Paying</h2>
        <p>
          Prices are in US dollars. You pay through Stripe. Feltville never sees or stores your card number. Stripe
          handles the card, and Stripe&apos;s own terms cover that part.
        </p>
        <p>
          A home is a digital good, made for you. Once your puppet is made and your home is claimed, we cannot unmake
          it, so sales are final. If we fail to deliver your home or your puppet, we refund what you paid. If a
          payment goes wrong, email us and we will sort it out.
        </p>

        <h2>Your words and your links</h2>
        <p>
          The words, links, and media you post are yours. You keep your rights in them. By posting them in Feltville,
          you give Feltville a license to show them in the village. The showing covers the map, your home page,
          your deed, and share cards. The license lasts while your home is live. If you ask us to delete your claim, the showing
          stops.
        </p>
        <p>
          They are your words, and you are responsible for them. Feltville shows what its residents and guests
          post. It does not write it, and posting here does not make it ours. When you claim a home, you tick a
          box that says you agree to these terms, and we keep that agreement with your claim: the time, and the
          version you agreed to.
        </p>
        <p>
          Photos count too. Send only photos you have the right to use: your own photos, or a photo of someone
          else with that person&apos;s OK. A parent sending a photo of their own child is fine.
        </p>

        <h2>The sign painter rules</h2>
        <p>Public words and links follow simple rules:</p>
        <ul>
          <li>No hate and no slurs.</li>
          <li>No scams, no spam, and no lies that take money.</li>
          <li>No adult or gambling links.</li>
          <li>No phone numbers, emails, or web addresses painted on signs. Put web links in your links, where they belong.</li>
        </ul>
        <p>
          Your sign may carry your own views, including your views on politics and causes. The painter checks that
          a sign is civil. It never checks which side a sign takes.
        </p>
        <p>
          We check public words when you save them. We can refuse a sign or a link that breaks these rules, and we
          can take one down later if it breaks them. If your words or links keep breaking the rules, we can remove
          your claim.
        </p>

        <h2>Stitches: the guestbook</h2>
        <p>
          Every home has a line of stitches: short notes from neighbors and guests, 140 letters at most. A stitch
          is public. It shows on the home with the name you signed and where you are from. Your email never shows.
        </p>
        <p>
          The same civility rules as signs apply. The stitch kit cannot sew hate, slurs, or ads, and it never checks
          which side a stitch takes. The resident of the home can hide any stitch on their line, pin one to the top,
          or close their door. A closed door means no new stitches until they open it again.
        </p>

        <h2>Holds and crews</h2>
        <p>
          Three real claims can land on one block. Then a resident on that block can hold its open homes for
          their crew, for 14 days. A hold is a courtesy window, not ownership of the unclaimed homes. Held homes
          are not yours until your friends claim them. Only the crew&apos;s invite link can claim one while the
          hold runs. When the 14 days end, or the block fills up, the hold ends. Any open homes go back on the
          open map, for anyone.
        </p>

        <h2>A young village</h2>
        <p>
          Feltville is young. Things may change, break, or close for a while. We keep your homes and puppets for as
          long as Feltville runs, and we work to keep the village up. Features may change as the village grows. If
          Feltville ever has to shut down for good, we will say so on the site first.
        </p>

        <h2>The limit, in plain words</h2>
        <p>
          Feltville is a small, fun project, offered as it is. If something goes wrong, we will try to fix it, and
          our duty to you tops out at a refund of what you paid for the home in question. Nothing in these terms takes
          away rights the law gives you.
        </p>

        <h2 id="report">If something should not be here</h2>
        <p>
          Tell us, and we will act. The <a href="/report">report page</a> has the three doors. In short:
        </p>
        <ul>
          <li>
            Something illegal, or anything that breaks the rules on this page: email{" "}
            <a href="mailto:hello@feltville.com">hello@feltville.com</a> with the home&apos;s address or a link
            to the page. We read every report ourselves.
          </li>
          <li>
            An intimate photo or video of you, shared without your OK: email the same address with the subject
            line Intimate image. We take it down within 48 hours of a clear report, usually much faster.
          </li>
          <li>
            Your work, posted without your rights: a copyright note to the same address. Say what the work is,
            where it sits in Feltville, who you are, and that you have a good faith belief the use is not
            allowed. We take down what a clear note points at.
          </li>
        </ul>
        <p>
          One thing stands apart. If we ever see what looks like child abuse material, the law is plain: we
          report it to the National Center for Missing and Exploited Children and keep it for them, and we do
          not warn the person who posted it. There are no exceptions to that one.
        </p>
        <p>
          Reporting is never held against the person who reports. A resident who keeps posting what should not
          be here can lose their claim, and their agreement record goes with it.
        </p>

        <h2>Talk to us</h2>
        <p>
          Questions about these terms: <a href="mailto:hello@feltville.com">hello@feltville.com</a>. That address
          forwards to the person who runs Feltville, and a real person reads it.
        </p>

        <p className="legalFoot">
          See also the <a href="/privacy">Privacy Policy</a>. <a href="/">Back to the village</a>.
        </p>
      </main>
    </>
  );
}
