import Link from "next/link";
import SiteHeader from "../components/SiteHeader";

// The village's own 404. Every wrong door lands here: an
// unknown gift token, an unknown crew id, a handle or plot
// that does not exist, a plain typo. Before this page, those
// addresses got the framework's bare default, with no village
// voice and no way back but the browser button. This one
// says what happened in plain words and offers the same
// three doors the header offers, so a lost visitor is one
// tap from somewhere real.
export default function NotFound() {
  return (
    <main id="top">
      <SiteHeader />
      <section className="section">
        <h2>That address is not in the village</h2>
        <p className="sectionLede">
          The link may be mistyped, or it may point to a home that was never built. No harm done, and nothing
          was changed by opening it.
        </p>
        <p>
          <Link href="/" className="claimBtn">
            Back to the village
          </Link>
        </p>
        <p className="sectionLede notFoundLinks">
          Or go straight to <Link href="/village">the map and the Directory</Link>, or{" "}
          <Link href="/build">build your puppet</Link>.
        </p>
      </section>
    </main>
  );
}
