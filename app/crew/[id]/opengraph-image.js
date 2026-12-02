// Per Crew Shot OG image: the share card a Crew Shot page
// carries into iMessage, X, Facebook, and Discord. The
// finished portrait itself when there is one, the crew's
// first names under it, and the Feltville wordmark. An order
// still in the workshop gets the plain village card: no
// stand-in picture is ever passed off as the portrait.

import { ImageResponse } from "next/og";
import { dbConfigured, getSql, ensureSchema } from "../../../lib/db";
import { getCrewOrder, publicCrewOrder, crewFirstNames } from "../../../lib/crew";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A Crew Shot in Feltville";

const INK = "#26221c";
const MUTED = "#6f6455";
const FONT = "DM Sans, Avenir Next, Segoe UI, sans-serif";

async function loadCrew(idSegment) {
  const id = Number(idSegment);
  if (!Number.isInteger(id) || id <= 0 || !dbConfigured) return null;
  try {
    await ensureSchema();
    const row = await getCrewOrder(getSql(), id);
    return row ? publicCrewOrder(row) : null;
  } catch {
    return null;
  }
}

export default async function CrewOgImage({ params }) {
  const { id } = await params;
  const order = await loadCrew(id).catch(() => null);
  const finished = order && (order.status === "approved" || order.status === "live") && order.image;
  const names = order ? crewFirstNames(order.members) : "";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#faf6ef",
          color: INK,
          fontFamily: FONT,
          padding: 48,
        }}
      >
        <div
          style={{
            fontSize: 30,
            fontWeight: 700,
            letterSpacing: 4,
            color: MUTED,
            marginBottom: 24,
          }}
        >
          FELTVILLE
        </div>
        {finished ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={order.image} alt="" width={880} height={440} style={{ objectFit: "cover", borderRadius: 24 }} />
        ) : (
          <div style={{ fontSize: 84, fontWeight: 700 }}>Crew Shot</div>
        )}
        <div style={{ fontSize: 40, fontWeight: 600, marginTop: 28, textAlign: "center" }}>
          {names ? `Crew Shot: ${names}` : "A Crew Shot in Feltville"}
        </div>
      </div>
    ),
    { ...size }
  );
}
