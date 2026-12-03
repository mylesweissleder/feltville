// Privacy Policy: feltville.com/privacy.
//
// Written from what the code actually does, with the GDPR layer
// added on December 2, 2026: who the controller is, the rule
// (lawful basis) that covers each kind of data, how long things
// are kept stated as rules, the rights with a 30 day answer
// promise, and the full list of companies that handle data for
// us (Stripe, OpenAI, Vercel, Neon, Resend, ImprovMX). Claims
// store the checkout email server side and the public API never
// returns it. Photos live in the renders and house_renders
// tables and go to OpenAI's image API to become puppets and
// felt houses; the results are stored and shown on the plot.
// Public words pass the published text filter on the way in.
// The app sets no cookies; the browser notes live in
// localStorage (fv-my-plots, fv-hold-tokens, fv-session-email,
// and the fv-seen wave stamps).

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
        <p className="legalDate">Last updated December 2, 2026</p>
        <p>
          Feltville is a small village on the web, run by a small team. This page says what we collect, why we
          collect it, and what you can do about it. The short version: we collect only what your home needs, your
          email stays private, and we never sell your data.
        </p>
        <p>
          Feltville runs this village, and Feltville decides how your data is used. In the words of privacy law,
          we are the controller of your data. For any question or request about your data, write to{" "}
          <a href="mailto:hello@feltville.com">hello@feltville.com</a>. A real person reads that address.
        </p>

        <h2>No accounts, no passwords</h2>
        <p>
          There are no accounts in Feltville, and no passwords. The email you use at checkout is who you are in the
          village. Your claim, your puppet, and your crew invites all hang on that email.
        </p>

        <h2>What we collect, why, and the rule that covers it</h2>
        <p>
          Privacy law asks us to name the rule that covers each thing we keep. There are three rules in this
          village, in plain words. <strong>The deal</strong>: what we need to run the home you claimed (lawyers
          call this a contract). <strong>Your yes</strong>: you chose it, and you can take it back (consent).{" "}
          <strong>The good of the village</strong>: keeping Feltville safe and running for everyone (legitimate
          interest).
        </p>
        <ul>
          <li>
            <strong>Your email and your claim.</strong> Your email saves your claim, proves the home is yours, and
            lets us match your puppet proof to you. We also keep the facts of your claim: which home, what it cost,
            and whether the payment settled. The rule: the deal.
          </li>
          <li>
            <strong>Your photo and puppet choices.</strong> If you send a photo to be puppetized, we keep the
            photo. We also keep the choices you pick with it: outfit, prop, pose, and one short note. The rule: the
            deal.
          </li>
          <li>
            <strong>A photo of your house.</strong> If you ask us to make your house in felt, we keep that photo
            too, and the felt house it becomes. The rule: the deal.
          </li>
          <li>
            <strong>The words you post.</strong> Your resident name, your hometown and country, the message on your
            sign, a few words about you if you write them, and your crew name if you start a block hold. The rule:
            the deal.
          </li>
          <li>
            <strong>Your links.</strong> Your home page is a link page. The links you add are saved with your
            claim. So is one media link, if your home comes with one. The rule: the deal.
          </li>
          <li>
            <strong>Hold details.</strong> If you hold a block for your crew, we keep your email as the hold lead,
            plus the crew name and the invite key. The rule: the deal.
          </li>
          <li>
            <strong>Your stitches.</strong> If you leave a note on a home, we keep the note, the name you signed
            with, your hometown if you gave one, and your email. The note and your name are public. Your email is
            not. We read your email to hold the count of one stitch a day, and the home&apos;s owner can hide a
            stitch or close the door. The rule: the good of the village.
          </li>
          <li>
            <strong>Your waves.</strong> A wave is a one tap hello on a home. We keep who waved, by email if you
            gave one and by connection address if not, so one person cannot wave a hundred times and the home&apos;s
            owner can see that new waves came in. The rule: the good of the village.
          </li>
          <li>
            <strong>The lists you join.</strong> The village paper (the Gazette), the doorbell list for opening
            day, and the Feltville Society list. We keep your email and your yes. The rule: your yes. Every letter
            carries a one tap way to stop, and stopping sticks.
          </li>
          <li>
            <strong>Your connection address.</strong> When you claim a home, make a puppet or a house, or wave, we
            note the internet address your connection came from. Our safety limits read it to stop one connection
            from farming free puppets or flooding the village with claims. The counts only look back a few hours,
            or a day at most. The rule: the good of the village.
          </li>
          <li>
            <strong>Your payment.</strong> You pay Stripe, not us. We never see or store your card number. Stripe
            keeps the payment record. The rule: the deal.
          </li>
        </ul>

        <h2>Your photo, your puppet, and your house</h2>
        <p>
          When you send a photo, we send it to OpenAI, the company whose image tool makes our puppets. The tool turns
          your photo into a felt puppet in the Feltville style. A photo of your house goes to the same tool and
          comes back as a felt house. We keep your photo and the finished puppet or house in our records. Your
          puppet shows on your home. Keeping the photo lets us fix or remake a puppet or a house if something goes
          wrong. The people who run Feltville can see photos and puppets in the workshop, so they can help when one
          does not come out right.
        </p>
        <p>
          If you order a Crew Shot, the finished puppets of your crew go back to the same tool, so they can stand
          together in one picture.
        </p>
        <p>
          If you want your photo, puppet, or house deleted, email us and we will delete them. What OpenAI keeps is
          covered by OpenAI&apos;s own privacy policy.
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

        <h2>How long we keep things</h2>
        <p>
          Your home, your puppet, your words, and your links stay while your home is live. That is the deal at
          work.
        </p>
        <p>
          Your original photo stays while your home is live too. That is what lets us fix or remake a puppet, or a
          felt house, that comes out wrong.
        </p>
        <p>
          If you ask us to delete your data, we delete your photo, your puppets and felt houses, and your claim
          data within 30 days. Your home comes down, and the plot opens for someone else. One thing stays: the
          record of a payment itself, like the amount and the date, which the law makes us keep. Those records sit
          with Stripe.
        </p>
        <p>
          The small notes in your own browser stay on your own device until you clear them. We cannot see them, and
          we cannot clear them for you.
        </p>

        <h2>Who helps us run Feltville</h2>
        <p>We cannot run the village alone. These companies handle data for us, each for one job:</p>
        <ul>
          <li>
            <strong>Stripe</strong> takes your payment. We never see your card number.
          </li>
          <li>
            <strong>OpenAI</strong> runs the image tool that turns photos into puppets and felt houses.
          </li>
          <li>
            <strong>Vercel</strong> hosts the site, and counts visits for us.
          </li>
          <li>
            <strong>Neon</strong> stores the village records: claims, puppets, stitches, and lists.
          </li>
          <li>
            <strong>Resend</strong> sends our letters, like your deed and your proof ready note.
          </li>
          <li>
            <strong>ImprovMX</strong> receives mail sent to hello@feltville.com and passes it to a real inbox.
          </li>
        </ul>
        <p>
          These companies process data in the United States, under their standard data protection terms. We do not
          hand your data to anyone else.
        </p>

        <h2>Cookies and your browser</h2>
        <p>
          Feltville sets no cookies of its own, and no tracking cookies at all. Instead, your browser keeps a few
          small notes on your own device: which homes are yours, crew invite keys, the email you gave us so we do
          not ask for it again, and when you last looked at your waves. They stay on your device, and you can clear
          them in your browser at any time.
        </p>
        <p>
          We count visits with Vercel Analytics. It uses no cookies, and it does not follow you around the web. It
          tells us simple counts, like how many people came and which pages they read.
        </p>
        <p>
          The headline letters on our pages load from Google Fonts, so your browser asks Google for that font file,
          the way it asks any host for a file. When you pay, you pay on Stripe&apos;s pages, and Stripe may set its
          own cookies there. Stripe&apos;s own policy covers those.
        </p>

        <h2>We do not sell your data</h2>
        <p>
          We do not sell your personal data. We do not trade it, rent it, or hand it to advertisers. The only
          outside hands it passes through are the helpers listed above, each doing one job for the village.
        </p>

        <h2>Kids</h2>
        <p>Feltville is for people aged 13 and older. If you are under 13, please do not claim a home or send a photo.</p>

        <h2>Your rights</h2>
        <p>
          You have rights in your data. Each one is one email away: write to{" "}
          <a href="mailto:hello@feltville.com">hello@feltville.com</a> and we answer within 30 days.
        </p>
        <ul>
          <li>The right to see what we hold about you.</li>
          <li>The right to get a copy of it.</li>
          <li>The right to fix anything that is wrong.</li>
          <li>The right to have it deleted.</li>
          <li>The right to ask us to limit how we use it.</li>
          <li>The right to object to a use that rests on the good of the village.</li>
          <li>
            The right to take back a yes. If you joined a list, one tap in any letter stops it, and stopping sticks.
          </li>
          <li>
            The right to complain to the data authority where you live, if you think we got it wrong. We would
            rather you wrote to us first, so we can fix it.
          </li>
        </ul>
        <p>
          Deleting your data means your claim, your photo, and your puppet come down, and your home opens up for
          someone else.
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
