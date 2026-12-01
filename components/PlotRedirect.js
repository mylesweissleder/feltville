"use client";

import { useEffect } from "react";

// Progressive enhancement for the /p/<plotId> share landing: after a
// brief moment, take the visitor into the village itself, map open
// on the plot. The visible link on the page is the no-JS path and
// stays the primary call to action either way.
export default function PlotRedirect({ plotId }) {
  useEffect(() => {
    const t = setTimeout(() => {
      window.location.replace(`/?plot=${plotId}`);
    }, 1600);
    return () => clearTimeout(t);
  }, [plotId]);
  return null;
}
