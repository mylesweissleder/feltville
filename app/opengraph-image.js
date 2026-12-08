// Homepage OG image: the village level share card. The crowd is
// the pitch, so the card leads with four real felt faces in a
// two by two grid (the founding portraits, lib/ogPortraits.js),
// the hero line beside them, and one short line under it. No
// initial medallions: they read as alphabet soup to a stranger
// (Myles, 2026-12-07). Ground is the site's raw wool.

import { ImageResponse } from "next/og";
import { OG_FACE_MAGGIE, OG_FACE_WALT, OG_FACE_RUTH, OG_FACE_NIA } from "../lib/ogPortraits";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Feltville, a global village of puppets";

const INK = "#2e2620";
const MUTED = "#6f6455";
const ACCENT = "#b4552d";
const FONT = "DM Sans, Avenir Next, Segoe UI, sans-serif";

const FACES = [OG_FACE_MAGGIE, OG_FACE_WALT, OG_FACE_RUTH, OG_FACE_NIA];

export default function HomeOgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "row",
          background: "#f3e8d2",
          color: INK,
          fontFamily: FONT,
          padding: "64px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", width: 520 }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 6 }}>
            FELTVILLE
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 56,
              fontWeight: 700,
              lineHeight: 1.16,
              marginTop: 34,
            }}
          >
            The internet lost its neighborhoods. Here&apos;s yours.
          </div>

          <div style={{ display: "flex", fontSize: 25, lineHeight: 1.4, color: MUTED, marginTop: 26 }}>
            A global village of puppets. Become a puppet, claim your home, live next to your people.
          </div>

          <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color: ACCENT, marginTop: "auto" }}>
            feltville.com
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            width: 494,
            marginLeft: "auto",
          }}
        >
          {FACES.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={src}
              width={240}
              height={240}
              style={{
                borderRadius: 30,
                objectFit: "cover",
                marginLeft: i % 2 === 1 ? 14 : 0,
                marginTop: i >= 2 ? 14 : 0,
              }}
            />
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
