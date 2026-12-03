"use client";

import { useEffect } from "react";
import { legacyTargetFor } from "../lib/legacyRedirect";

// The old one page addresses, honored. Links already out in
// the world (proof letters, deed invite links, gift reveals,
// Stripe's return) point at / with the whole visit in the
// address; this reads the address once, on the Home page,
// and replaces it with the page that owns the job now. The
// decision is the pure helper's (lib/legacyRedirect.js);
// this is only the hand that turns it. A plain visit to /
// names nothing, and nothing happens.
export default function LegacyRedirect() {
  useEffect(() => {
    const target = legacyTargetFor(window.location.search, window.location.hash);
    if (target) window.location.replace(target);
  }, []);
  return null;
}
