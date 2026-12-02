// Privacy Policy: feltville.com/privacy.
//
// Written from what the code actually does. Claims store the
// checkout email server side and the public API never returns it.
// Photos live in the renders table and go to OpenAI's image API to
// become puppets; the result is stored and shown on the plot.
// Public words pass the published text filter on the way in.

export const metadata = {
  title: "Privacy Policy · Feltville",
  description:
    "What Feltville collects, why, and what you can do about it, in plain words. Your email stays private and we never sell your data.",
};

export default function PrivacyPage() {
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
        <h1>Privacy Policy</h1>
        <p className="legalDate">Last updated November 30, 2026</p>
        <p>
          Feltville is a small village on the web, run by a small team. This page says what we collect, why we
          collect it, and what you can do about it. The short version: we collect only what your home needs, your
          email stays private, and we never sell your data.
        </p>

        <h2>No accounts, no passwords</h2>
        <p>
          There are no accounts in Feltville, and no passwords. The email you use at checkout is who you are in the
          village. Your claim, your puppet, and your crew invites all hang on that email.
        </p>

        <h2>What we collect, and why</h2>
        <ul>
          <li>
            <strong>Your email.</strong> It saves your claim, proves the home is yours, and lets us match your
            puppet proof to you.
          </li>
          <li>
            <strong>Your photo and puppet choices.</strong> If you send a photo to be puppetized, we keep the
            photo. We also keep the choices you pick with it: outfit, prop, pose, and one short note.
          </li>
          <li>
            <strong>The words you post.</strong> Your resident name, your hometown and country, the message on your
            sign, and your crew name if you start a block hold.
          </li>
          <li>
            <strong>Your links.</strong> Your home page is a link page. The links you add are saved with your
            claim. So is one media link, if your home comes with one.
          </li>
          <li>
            <strong>Hold details.</strong> If you hold a block for your crew, we keep your email as the hold lead,
            plus the crew name and the invite key.
          </li>
          <li>
            <strong>Your stitches.</strong> If you leave a note on a home, we keep the note, the name you signed
            with, your hometown if you gave one, and your email. The note and your name are public. Your email is
            not.
          </li>
        </ul>

        <h2>Your photo and your puppet</h2>
        <p>
          When you send a photo, we send it to OpenAI, the company whose image tool makes our puppets. The tool turns
          your photo into a felt puppet in the Feltville style. We keep your photo and the finished puppet in our
          records. Your puppet shows on your home. Keeping the photo lets us fix or remake a puppet if something
          goes wrong. The people who run Feltville can see photos and puppets in the workshop, so they can help when
          a puppet does not come out right.
        </p>
        <p>
          If you want your photo and puppet deleted, email us and we will delete them. What OpenAI keeps is covered
          by OpenAI&apos;s own privacy policy.
        </p>


        <h2>What is public</h2>
        <p>
          Your home is a public page. Anyone who visits can see your resident name, your hometown and country, the
          message on your sign, your links and media card, and your puppet. Your crew name is public while your hold
          runs. Stitches you leave on a home are public too, under the name you signed with.
        </p>
        <p>
          The first residents on the map are the founding cast. They are invented neighbors with made up names and
          stories. They are there so the village feels alive from day one. They are not real people, and the site
          says so.
        </p>

        <h2>What is never public</h2>
        <p>
          Your email. It stays in our records and never shows on your home, your home page, or any public list. The
          same goes for a crew&apos;s invite key: it only travels in the link the crew shares itself.
        </p>

        <h2>The sign painter check</h2>
        <p>
          Every word that goes up in public passes a word check first. It looks for hate, slurs, adult words, drug
          words, scams, and contact details painted on signs. If a word fails the check, the sign does not go up, and
          we ask you to say it another way. The check runs when you save, and it is part of how we keep the village
          kind.
        </p>

        <h2>Cookies and your browser</h2>
        <p>
          Feltville sets only what it needs to work. If you arrive with a crew invite, your browser keeps the invite
          key on your own device, so held homes can open for you. When you pay, you pay on Stripe&apos;s pages, and
          Stripe sets its own cookies there. We do not run ad trackers.
        </p>

        <h2>We do not sell your data</h2>
        <p>
          We do not sell your personal data. We do not trade it, rent it, or hand it to advertisers. The only outside
          hands it passes through are the ones that run the village: Stripe for payments, OpenAI for puppet making,
          Vercel to host the site, and Neon to store its records.
        </p>

        <h2>Kids</h2>
        <p>Feltville is for people aged 13 and older. If you are under 13, please do not claim a home or send a photo.</p>

        <h2>Your choices</h2>
        <p>
          You can ask us to show you what we hold about you, fix what is wrong, or delete it all. Deleting means your
          claim, your photo, and your puppet come down, and your home opens up for someone else. Email{" "}
          <a href="mailto:hello@feltville.com">hello@feltville.com</a> and we will take care of it.
        </p>

        <h2>Changes to this policy</h2>
        <p>
          If we change this policy, we update this page and move the date at the top. If a change is big, we will say
          so on the site.
        </p>

        <h2>Talk to us</h2>
        <p>
          Questions, or a request about your data: <a href="mailto:hello@feltville.com">hello@feltville.com</a>. That
          address forwards to the person who runs Feltville, and a real person reads it.
        </p>

        <p className="legalFoot">
          See also the <a href="/terms">Terms</a>. <a href="/">Back to the village</a>.
        </p>
      </main>
    </>
  );
}
