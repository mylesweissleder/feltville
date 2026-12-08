"use client";

// The one small footer for the built pages (the homepage
// keeps its own moss band footer in HomeApp.js, carrying the
// same lines). Tagline, the legal doors, and the copyright
// line, identical everywhere so the lock-up never drifts.

export default function SiteFooter() {
  return (
    <footer className="siteFooter">
      <p className="footerTagline">Real people. Felt lives. Good neighbors.</p>
      <p>
        <a href="/about">About</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a> · <a href="/report">Report</a>
      </p>
      <p>© 2026 Feltville. All rights reserved.</p>
    </footer>
  );
}
