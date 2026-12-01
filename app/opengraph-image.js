// Homepage OG image: the village level share card. The hero line,
// the wordmark, and a row of felt medallions standing in for the
// crowd, each in a resident's felt colour with their initial, the
// same medallion language the plot cards use until a puppet render
// exists.

import { ImageResponse } from "next/og";
import { RESIDENTS } from "../lib/village";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Feltville, a global village of puppets";

const INK = "#26221c";
const MUTED = "#6f6455";
const ACCENT = "#b4552d";
const FONT = "DM Sans, Avenir Next, Segoe UI, sans-serif";

export default function HomeOgImage() {
  const faces = RESIDENTS.slice(0, 7);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#faf6ef",
          color: INK,
          fontFamily: FONT,
          padding: "56px 64px",
        }}
      >
        <div style={{ display: "flex", fontSize: 36, fontWeight: 700, letterSpacing: 5 }}>
          FELTVILLE
        </div>

        <div
          style={{
            display: "flex",
            fontSize: 68,
            fontWeight: 700,
            lineHeight: 1.14,
            marginTop: 34,
            maxWidth: 980,
          }}
        >
          The internet lost its neighborhoods. Here&apos;s yours.
        </div>

        <div style={{ display: "flex", marginTop: 44 }}>
          {faces.map((r, i) => (
            <div
              key={r.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 104,
                height: 104,
                borderRadius: "50%",
                background: r.felt,
                border: "4px dashed rgba(255,255,255,0.9)",
                color: "#ffffff",
                fontSize: 50,
                fontWeight: 700,
                marginLeft: i === 0 ? 0 : -18,
              }}
            >
              {r.name.charAt(0)}
            </div>
          ))}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: 27,
              color: MUTED,
              marginLeft: 30,
            }}
          >
            {`${RESIDENTS.length} founding cast members live here while the village fills`}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: "auto",
            fontSize: 25,
            color: MUTED,
          }}
        >
          <div style={{ display: "flex", maxWidth: 860, lineHeight: 1.35 }}>
            A global village of puppets. Become a puppet, claim your home, live next to your people.
          </div>
          <div style={{ display: "flex", fontWeight: 700, color: ACCENT }}>feltville.com</div>
        </div>
      </div>
    ),
    { ...size }
  );
}
