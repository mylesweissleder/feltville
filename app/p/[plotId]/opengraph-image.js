// Per plot OG image: the share card a resident's plot link carries
// into iMessage, X, Facebook, and Discord. Zone themed background,
// the resident's own puppet when the workshop has made one, a felt
// initial medallion until then, and the dual address plus global
// message that make the card theirs and nobody else's. Across the
// bottom runs the same homestead backdrop the home scene draws
// (components/ZoneBackdrop.js): the zone's landscape, its fence,
// and its street, so the traveling picture says "my place" before
// a word is read. On the yard stands the home's dwelling, the
// tent or the zone's house, by the same settled in rule the home
// scene reads (lib/dwelling.js).

import { ImageResponse } from "next/og";
import { getPlotShare, firstName } from "../../../lib/plotResident";
import { zoneTheme } from "../../../lib/village";
import { BACKDROP_SVGS, TENT_SVG } from "../../../lib/backdropData";
import { dwellingKind } from "../../../lib/dwelling";
import { houseSvgString } from "../../../lib/houseMarkup";
import { resolveHouseVariant } from "../../../lib/houseVariant";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A resident and their home in Feltville";

const INK = "#26221c";
const MUTED = "#6f6455";
const ACCENT = "#b4552d";
const GOLD = "#c9a227";
const FONT = "DM Sans, Avenir Next, Segoe UI, sans-serif";

export default async function PlotOgImage({ params }) {
  const { plotId } = await params;
  const share = await getPlotShare(plotId).catch(() => null);

  if (!share) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#faf6ef",
            color: INK,
            fontFamily: FONT,
            fontSize: 72,
            fontWeight: 700,
            letterSpacing: 2,
          }}
        >
          FELTVILLE
        </div>
      ),
      { ...size }
    );
  }

  const { plot, zone, resident, address } = share;
  const theme = zoneTheme(plot.zoneId);
  // The backdrop is the home scene's own layers (landscape, fence,
  // street from components/ZoneBackdrop.js), flattened to a
  // standalone SVG string in lib/backdropData.js, because the image
  // renderer cannot take live components inside an <svg>. It is
  // laid across the bottom of the card as an image.
  const backdropSvg = BACKDROP_SVGS[plot.zoneId] || BACKDROP_SVGS.suburbs;
  const backdropSrc =
    "data:image/svg+xml;base64," + Buffer.from(backdropSvg).toString("base64");
  // The dwelling the home wears (lib/dwelling.js, the same rule
  // the resident card scene reads): a settled in resident's house
  // in the zone's style, the tent for a home not yet settled, and
  // nothing for an open home or a Prestige property, whose
  // vignette travels inside its puppet's own picture. The tent
  // SVG is the scene art flattened (lib/backdropData.js); the
  // house is built here, per plot, from the same markup source
  // the scene renders (lib/houseMarkup.js), wearing this plot's
  // own variant, dealt plus the resident's picks, so the card
  // and the scene never show two different houses. The SVG
  // boxes rest their ground 18px above the box's bottom edge,
  // so one bottom offset puts either of them on the yard at
  // the fence line of the backdrop band; the felted house's
  // own box sits a touch lower, so its felted ground patch
  // lands on the same yard line.
  const dwelling = dwellingKind({ prestige: Boolean(plot.prestige), resident });
  // The resident's own felted house (lib/houseRender.js) stands
  // in the dwelling slot ahead of the dealt house and the tent,
  // the same precedence the home scene runs (displayHouse in
  // lib/houseRender.js). It is a raster picture, like the
  // puppet's own image on this card, so it composites straight
  // into the house box, cropped to fill it. On the card it
  // stands bigger than the dealt house and unframed, its edges
  // feathered with the same radial mask the home scene wears,
  // so the felted house sits in the card's yard instead of
  // inside a picture frame. A Prestige home never takes one:
  // its vignette rule stands.
  const customHouse =
    !plot.prestige && resident && resident.houseImageUrl ? resident.houseImageUrl : null;
  const dwellingSvg =
    dwelling === "house"
      ? houseSvgString(plot.zoneId, resolveHouseVariant(plot.id, resident?.housePicks))
      : dwelling === "tent"
        ? TENT_SVG
        : null;
  const dwellingSrc = customHouse
    ? customHouse
    : dwellingSvg
      ? "data:image/svg+xml;base64," + Buffer.from(dwellingSvg).toString("base64")
      : null;
  const dwellingBox = customHouse
    ? { width: 500, height: 430, left: 640, bottom: 60 }
    : dwelling === "house"
      ? { width: 440, height: 330, left: 672, bottom: 72 }
      : { width: 360, height: 252, left: 708, bottom: 72 };
  const chip = plot.prestige
    ? plot.prestige
    : resident
      ? `$${resident.tierPrice ?? plot.price} home`
      : `Open, $${plot.price}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          background: theme.ground,
          color: INK,
          fontFamily: FONT,
        }}
      >
        {/* The homestead backdrop, the home scene's own layers laid
            across the bottom of the card: landscape, fence, street.
            The puppet and the words stand in front of it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={backdropSrc}
          width={1200}
          height={420}
          style={{ position: "absolute", left: 0, bottom: 0 }}
          alt=""
        />

        {/* The dwelling, standing on the yard at the right of the
            band, the way it stands beside the puppet in the home
            scene. The words and the footer strip paint over it. */}
        {dwellingSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={dwellingSrc}
            width={dwellingBox.width}
            height={dwellingBox.height}
            style={{
              position: "absolute",
              left: dwellingBox.left,
              bottom: dwellingBox.bottom,
              ...(customHouse
                ? {
                    objectFit: "cover",
                    maskImage:
                      "radial-gradient(ellipse at center, black 52%, rgba(0,0,0,0.5) 76%, transparent 96%)",
                    WebkitMaskImage:
                      "radial-gradient(ellipse at center, black 52%, rgba(0,0,0,0.5) 76%, transparent 96%)",
                  }
                : null),
            }}
            alt=""
          />
        ) : null}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            position: "relative",
            flex: 1,
            padding: "52px 64px",
          }}
        >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: 4 }}>
            FELTVILLE
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 24,
              fontWeight: 700,
              color: plot.prestige ? "#7a5b12" : ACCENT,
              background: plot.prestige ? "#fdf6dd" : "rgba(255,255,255,0.55)",
              border: `2px solid ${plot.prestige ? GOLD : ACCENT}`,
              borderRadius: 999,
              padding: "8px 22px",
            }}
          >
            {chip}
          </div>
        </div>

        <div style={{ display: "flex", flex: 1, alignItems: "center", marginTop: 28 }}>
          {resident && resident.puppetImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resident.puppetImageUrl}
              width={300}
              height={300}
              style={{
                width: 300,
                height: 300,
                objectFit: "cover",
                borderRadius: 36,
                border: "4px dashed rgba(255,255,255,0.85)",
                background: "#fffdf6",
              }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 300,
                height: 300,
                borderRadius: "50%",
                background: resident ? resident.felt : ACCENT,
                border: "5px dashed rgba(255,255,255,0.85)",
                color: "#ffffff",
                fontSize: 150,
                fontWeight: 700,
              }}
            >
              {resident ? resident.name.charAt(0) : "$"}
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginLeft: 52,
              flex: 1,
            }}
          >
            <div style={{ display: "flex", fontSize: 66, fontWeight: 700, lineHeight: 1.08 }}>
              {resident ? resident.name : "An open home"}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 31,
                color: MUTED,
                marginTop: 16,
                lineHeight: 1.35,
              }}
            >
              {resident
                ? `From ${resident.hometown}. Now living at ${address}, Feltville.`
                : `At ${address}, ${zone?.name || "Feltville"}. ${zone?.blurb || ""}`}
            </div>
            {resident && resident.message ? (
              <div
                style={{
                  display: "flex",
                  fontSize: 36,
                  fontWeight: 600,
                  marginTop: 24,
                  lineHeight: 1.3,
                }}
              >
                {`"${resident.message}"`}
              </div>
            ) : null}
            {plot.prestige && resident ? (
              <div
                style={{
                  display: "flex",
                  fontSize: 27,
                  fontWeight: 700,
                  color: "#7a5b12",
                  marginTop: 20,
                }}
              >
                {`${firstName(resident.name)} holds ${plot.prestige}, one of one.`}
              </div>
            ) : null}
            {resident && resident.secondHome ? (
              <div
                style={{
                  display: "flex",
                  fontSize: 27,
                  fontWeight: 700,
                  color: ACCENT,
                  marginTop: 20,
                }}
              >
                {`A second home of ${firstName(resident.name)}.`}
              </div>
            ) : null}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 25,
            color: MUTED,
            // A cream label strip, sewn across the street at the
            // bottom of the card, so the footer words stay readable
            // over the backdrop's road.
            background: "rgba(250,246,239,0.94)",
            borderRadius: 10,
            padding: "10px 18px",
            marginTop: 12,
          }}
        >
          <div style={{ display: "flex" }}>A global village of puppets</div>
          <div style={{ display: "flex", fontWeight: 700, color: INK }}>feltville.com</div>
        </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
