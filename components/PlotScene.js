// Scene dressing for a plot's zone: the homestead backdrop behind
// the puppet, drawn from the zone alone (components/ZoneBackdrop.js),
// so a Harbour plot reads coastal and a Barstow plot reads desert
// before a word is read. Shared by the resident card scene and the
// open plot scene in the claim panel.

import { patchColorFor } from "../lib/guestbook";
import { SceneFeltDefs, BackdropLayers, FenceLine, StreetEdge, LinePosts } from "./ZoneBackdrop";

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
// centre ridge, a small mustard repair patch stitched onto one
// face, and two crossed poles at the peak. Same silhouette, size,
// and spot as always. Rendered right after the zone dressing so
// the puppet, the sign, the shop sign, and the stitch line all
// paint over it.
export function TentDressing() {
  const silhouette = "M16 78 L60 16 L104 78 Z";
  return (
    <div className="sceneTent" aria-hidden="true">
      <svg viewBox="0 0 120 84">
        <SceneFeltDefs />
        <ellipse cx="60" cy="79" rx="47" ry="4" fill="rgba(58, 42, 32, 0.18)" />
        <path d={silhouette} fill="#b4552d" />
        <path d="M60 16 L104 78 L60 78 Z" fill="#7a3a1e" opacity="0.28" />
        <path d="M60 16 L16 78 L60 78 Z" fill="#ffffff" opacity="0.07" />
        <path d="M45 78 L60 46 L75 78 Z" fill="#fff6e3" />
        <path d="M51 78 L60 56 L69 78 Z" fill="#7a3a1e" opacity="0.85" />
        {/* A repair patch, stitched on with cream thread. */}
        <g transform="translate(76 50) rotate(8)">
          <rect x="-7" y="-6" width="14" height="12" fill="#e8a33d" opacity="0.95" />
          <rect x="-4.6" y="-3.6" width="9.2" height="7.2" fill="none" stroke="#fff6e3" strokeWidth="1.1" strokeDasharray="3 2.4" />
        </g>
        {/* The felt grain, over canvas, door, and patch alike. */}
        <path d={silhouette} filter="url(#sceneFeltDark)" opacity="0.18" />
        <path d={silhouette} filter="url(#sceneFeltLight)" opacity="0.13" />
        {/* The stitching, drawn last so the thread stays crisp. */}
        <path d="M23 71 L60 24 L97 71" stroke="#fff6e3" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.9" />
        <path d="M45 78 L60 46 L75 78" stroke="#7a3a1e" strokeWidth="1.6" strokeDasharray="4 3" fill="none" />
        <path d="M21 74 H99" stroke="#fff6e3" strokeWidth="1.6" strokeDasharray="5 4" fill="none" opacity="0.8" />
        <path d="M60 19 V43" stroke="#fff6e3" strokeWidth="1.4" strokeDasharray="4 3" fill="none" opacity="0.7" />
        <path d="M50 18 L70 4 M70 18 L50 4" stroke="#7a5230" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      </svg>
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
