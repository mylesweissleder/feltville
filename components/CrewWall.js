"use client";

import { useEffect, useState } from "react";
import { crewFirstNames } from "../lib/crew";

// The crew picture wall: the finished Crew Shots this home's
// resident ordered, hanging on their home page under their
// links. Read from the public crew read (approved and live
// orders for this plot only, no emails in the shape). A home
// with no Crew Shot renders nothing at all: the wall is a
// picture that exists, never a frame waiting to be filled.
export default function CrewWall({ plotId }) {
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    if (!plotId) return undefined;
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/crew?plotId=${encodeURIComponent(plotId)}`);
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        if (live && Array.isArray(data?.orders)) setOrders(data.orders);
      } catch {
        // A quiet wall is the honest fallback: no picture, no noise.
      }
    })();
    return () => {
      live = false;
    };
  }, [plotId]);

  const shown = orders.filter((o) => o.image);
  if (!shown.length) return null;

  return (
    <div className="crewWall">
      {shown.map((o) => (
        <figure key={o.id} className="crewWallCard">
          <a href={`/crew/${o.id}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={o.image} alt={`Crew Shot: ${o.members.map((m) => m.name).join(", ")}`} />
          </a>
          <figcaption>
            <strong>Crew Shot</strong> · {crewFirstNames(o.members)}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
