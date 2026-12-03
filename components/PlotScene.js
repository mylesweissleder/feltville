// Scene dressing for a plot's zone: the homestead backdrop behind
// the puppet, drawn from the zone alone (components/ZoneBackdrop.js),
// so a Harbour plot reads coastal and a Barstow plot reads desert
// before a word is read. Shared by the resident card scene and the
// open plot scene in the claim panel.

import { patchColorFor } from "../lib/guestbook";
import { SceneFeltDefs, BackdropLayers, FenceLine, StreetEdge, LinePosts, TentArt, HouseArt } from "./ZoneBackdrop";

// The stitch line: the guestbook made visible in the scene. A
// string sags across the top of the plot, and the latest stitches
// hang on it as small felt patches, each with its author's first
// initial and a dashed stitch border. Up to 8 patches ride the
// line; past that, a small counter carries the true count. The
// patches follow the sag of the string, so the middle hangs lowest,
// the way a real line of laundry does.
export function StitchLine({ notes = [], count = 0 }) {
  if (!count) return null;
  const shown = notes.slice(0, 8);
  return (
    <div className="stitchLine" aria-hidden="true">
      <svg className="stitchString" viewBox="0 0 400 34" preserveAspectRatio="none">
        <path d="M2 5 Q 200 32 398 5" stroke="#7a5230" strokeWidth="2.5" fill="none" opacity="0.55" />
      </svg>
      {shown.map((n, i) => {
        const f = (i + 1) / (shown.length + 1);
        const sag = 5 + 22 * (1 - Math.pow(2 * f - 1, 2));
        return (
          <span
            key={n.id}
            className="stitchPatch"
            style={{
              left: `${f * 100}%`,
              top: `${sag - 3}px`,
              background: patchColorFor(i),
              transform: `translateX(-50%) rotate(${i % 2 === 0 ? -4 : 3}deg)`,
            }}
          >
            <span className="stitchPatchInner">{String(n.author_name || "?").charAt(0).toUpperCase()}</span>
          </span>
        );
      })}
      {count > shown.length ? <span className="stitchCount">{count} stitches</span> : null}
    </div>
  );
}

// The tent: every claimed home that is not a Prestige property
// starts as a tent on the land, pitched beside the puppet. It is
// the scene's way of saying someone lives here. It is a FELT tent,
// sewn like the map is sewn: rust canvas with the scene's grain
// filters laid over the whole silhouette (door and patch too),
// dashed thread seams along the edges, the door, the base, and the
// center ridge, a small mustard repair patch stitched onto one
// face, and two crossed poles at the peak. Same silhouette, size,
// and spot as always. The drawing itself lives with the other
// scene art in components/ZoneBackdrop.js (TentArt), so the OG
// image's flattened twin is the same tent. Rendered right after
// the zone dressing so the puppet, the sign, the shop sign, and
// the stitch line all paint over it.
export function TentDressing() {
  return (
    <div className="sceneTent" aria-hidden="true">
      <TentArt />
    </div>
  );
}

// The house: once the resident settles in (a sign, a link, or a
// bio: the rule is lib/dwelling.js), the tent comes down and a
// felt house in the zone's own architecture stands in its place:
// a cottage with a porch in the Suburbs, a log cabin in Pinewood,
// an adobe in Barstow Flats. It stands where the tent stood, a
// little larger, and paints under the same things the tent did.
// The variant is the plot's own (lib/houseVariant.js): dealt by
// plot, with the resident's picks laid over it, so the house in
// this scene is the house on the share card and nobody else's.
export function HouseDressing({ zoneId, variant = null }) {
  return (
    <div className="sceneHouse" aria-hidden="true">
      <HouseArt zoneId={zoneId} variant={variant} />
    </div>
  );
}

// The resident's own house: a house they love, felted by the
// workshop from their photo and approved by them
// (lib/houseRender.js). It stands in the slot the dealt house
// stands in, only bigger, and unframed: no border, no cream
// box, its edges feathered like applique so the felted house
// sits in the scene, grounded on the same ground line the
// dealt house and the tent rest on. When one stands, it
// stands ahead of the dealt house and the tent: the resident
// made this house, so this is the house.
export function HouseRenderDressing({ imageUrl }) {
  if (!imageUrl) return null;
  return (
    <div className="sceneHouse sceneHouseRender" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageUrl} alt="" />
    </div>
  );
}

export function SceneDressing({ zoneId }) {
  return (
    <svg
      className="sceneDressing"
      viewBox="0 0 400 140"
      preserveAspectRatio="none"
      aria-hidden={true}
    >
      <SceneFeltDefs />
      {/* The yard's ground shade, so the backdrop sits in the scene
          instead of floating on the card's gradient. */}
      <rect x="0" y="100" width="400" height="40" fill="#3a2a20" opacity="0.05" />
      <BackdropLayers zoneId={zoneId} />
      <FenceLine zoneId={zoneId} />
      <LinePosts />
      <StreetEdge zoneId={zoneId} />
      {/* A whisper of the felt grain over the whole backdrop, the
          same speckle the map and the tent wear. */}
      <rect x="0" y="0" width="400" height="140" filter="url(#sceneFeltDark)" opacity="0.05" />
      <rect x="0" y="0" width="400" height="140" filter="url(#sceneFeltLight)" opacity="0.045" />
    </svg>
  );
}

// The open plot scene: bare land in its zone, one small sign with no
// name on it, and, when someone already lives nearby, their face and
// the plain reason to move in next door.
export function BarePlotScene({ zoneId, ground, neighbourName = "", neighbourImgSrc = "" }) {
  return (
    <div className="plotScene" style={{ background: `linear-gradient(180deg, #fdf8ec 0%, ${ground} 78%)` }}>
      <SceneDressing zoneId={zoneId} />
      <div className="sceneSign sceneSignBare">
        <span>This could be you</span>
      </div>
      {neighbourName ? (
        <div className="sceneNeighbour">
          {neighbourImgSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={neighbourImgSrc} alt="" className="sceneNeighbourFace" />
          ) : null}
          <span>Live next to {neighbourName}</span>
        </div>
      ) : null}
    </div>
  );
}
