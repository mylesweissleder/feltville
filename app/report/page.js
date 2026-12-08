// Report: feltville.com/report.
//
// The public door for things that should not be in the
// village: illegal content, an intimate image shared
// without consent, and copyright. Each door is an email to
// hello@feltville.com with the subject set, because a real
// person reads that inbox, and the Terms (#report) carry
// the same promises in the legal words: a clear intimate
// image report comes down within 48 hours, and apparent
// child abuse material is reported to NCMEC as federal law
// requires. This page is the plain words version.

export const metadata = {
  title: "Report a concern · Feltville",
  description:
    "How to report something that should not be in Feltville: illegal content, an intimate image shared without consent, or your work used without your rights.",
};

export default function ReportPage() {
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
        <h1>Report a concern</h1>
        <p>
          Feltville is a small village run by a real person. If something here should not be here, tell us and we
          will act. Pick the door that fits. Each one opens an email with the subject set; add the home&apos;s
          address or a link to the page, and anything else that helps us find it fast.
        </p>

        <h2>Something illegal, or against the rules</h2>
        <p>
          Scams, threats, hate, or anything the law does not allow. We read every report ourselves and take down
          what breaks the rules in the <a href="/terms">Terms</a>.
        </p>
        <p>
          <a className="claimBtn" href="mailto:hello@feltville.com?subject=Report%3A%20something%20that%20should%20not%20be%20here">
            Report it
          </a>
        </p>

        <h2>An intimate image of you, shared without your OK</h2>
        <p>
          A photo or video of you that someone posted without your consent. We take it down within 48 hours of a
          clear report, usually much faster. You do not need a Feltville home to report one.
        </p>
        <p>
          <a className="claimBtn" href="mailto:hello@feltville.com?subject=Intimate%20image">
            Report an intimate image
          </a>
        </p>

        <h2>Your work, used without your rights</h2>
        <p>
          Copyright. In your email, say what the work is, where it sits in Feltville, who you are, and that you
          have a good faith belief the use is not allowed. We take down what a clear note points at.
        </p>
        <p>
          <a className="claimBtn" href="mailto:hello@feltville.com?subject=Copyright%20note">
            Send a copyright note
          </a>
        </p>

        <p>
          One thing stands apart from all three doors. If we ever see what looks like child abuse material, we
          report it to the National Center for Missing and Exploited Children and keep it for them, as federal
          law requires. No warning to the person who posted it, no exceptions.
        </p>

        <p className="legalFoot">
          See also the <a href="/terms">Terms</a> and the <a href="/privacy">Privacy Policy</a>.{" "}
          <a href="/">Back to the village</a>.
        </p>
      </main>
    </>
  );
}
