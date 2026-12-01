// Scene dressing for a plot's zone: a few flat SVG shapes, no image
// assets, so a Harbour plot reads coastal and a Barstow plot reads
// desert before a word is read. Shared by the resident card scene
// and the open plot scene in the claim panel.

import { patchColorFor } from "../lib/guestbook";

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
// the scene's way of saying someone lives here. Rust canvas, a
// cream door, dashed stitch seams, and two crossed poles at the
// peak. Rendered right after the zone dressing so the puppet, the
// sign, the shop sign, and the stitch line all paint over it.
export function TentDressing() {
  return (
    <div className="sceneTent" aria-hidden="true">
      <svg viewBox="0 0 120 84">
        <ellipse cx="60" cy="79" rx="47" ry="4" fill="rgba(58, 42, 32, 0.18)" />
        <path d="M16 78 L60 16 L104 78 Z" fill="#b4552d" />
        <path d="M60 16 L104 78 L60 78 Z" fill="#7a3a1e" opacity="0.28" />
        <path d="M23 71 L60 24 L97 71" stroke="#fff6e3" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.9" />
        <path d="M45 78 L60 46 L75 78 Z" fill="#fff6e3" />
        <path d="M51 78 L60 56 L69 78 Z" fill="#7a3a1e" opacity="0.85" />
        <path d="M45 78 L60 46 L75 78" stroke="#7a3a1e" strokeWidth="1.6" strokeDasharray="4 3" fill="none" />
        <path d="M50 18 L70 4 M70 18 L50 4" stroke="#7a5230" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      </svg>
    </div>
  );
}

export function SceneDressing({ zoneId }) {
  const common = {
    className: "sceneDressing",
    viewBox: "0 0 400 140",
    preserveAspectRatio: "none",
    "aria-hidden": true,
  };
  switch (zoneId) {
    case "harbour":
      return (
        <svg {...common}>
          <circle cx="352" cy="26" r="15" fill="#f4cf6a" opacity="0.85" />
          <path d="M0 108 Q 25 98 50 108 T 100 108 T 150 108 T 200 108 T 250 108 T 300 108 T 350 108 T 400 108 V140 H0 Z" fill="#7fb3c8" opacity="0.75" />
          <path d="M0 122 Q 25 114 50 122 T 100 122 T 150 122 T 200 122 T 250 122 T 300 122 T 350 122 T 400 122 V140 H0 Z" fill="#5b8e99" opacity="0.8" />
          <rect x="30" y="58" width="10" height="42" fill="#fdf6e3" />
          <rect x="28" y="52" width="14" height="8" fill="#b4552d" />
          <rect x="28" y="70" width="14" height="8" fill="#b4552d" />
        </svg>
      );
    case "barstow":
      return (
        <svg {...common}>
          <circle cx="46" cy="28" r="17" fill="#f4a950" opacity="0.9" />
          <path d="M0 118 Q 90 100 200 114 T 400 110 V140 H0 Z" fill="#dfb877" opacity="0.8" />
          <path d="M268 96 v22 M268 104 l-9 -8 M268 108 l9 -9" stroke="#4f7d5a" strokeWidth="5" strokeLinecap="round" fill="none" />
          <path d="M330 104 v16 M330 110 l-7 -6 M330 113 l7 -7" stroke="#4f7d5a" strokeWidth="4" strokeLinecap="round" fill="none" />
        </svg>
      );
    case "forest":
      return (
        <svg {...common}>
          <g fill="#4f7d5a">
            <path d="M18 108 L38 52 L58 108 Z" />
            <path d="M52 112 L68 66 L84 112 Z" opacity="0.75" />
            <path d="M318 112 L338 58 L358 112 Z" />
            <path d="M352 110 L368 68 L384 110 Z" opacity="0.75" />
          </g>
          <g fill="#6b4a2a">
            <rect x="34" y="106" width="7" height="12" />
            <rect x="334" y="110" width="7" height="12" />
          </g>
        </svg>
      );
    case "lantern":
      return (
        <svg {...common}>
          <path d="M0 14 Q 200 44 400 12" stroke="#7a5230" strokeWidth="2" fill="none" opacity="0.6" />
          <g fill="#e8a33d">
            <circle cx="52" cy="24" r="6" />
            <circle cx="118" cy="32" r="6" />
            <circle cx="196" cy="36" r="6" />
            <circle cx="276" cy="32" r="6" />
            <circle cx="344" cy="24" r="6" />
          </g>
          <g fill="#f7d774" opacity="0.65">
            <circle cx="52" cy="24" r="11" />
            <circle cx="196" cy="36" r="11" />
            <circle cx="344" cy="24" r="11" />
          </g>
        </svg>
      );
    case "farms":
      return (
        <svg {...common}>
          <g stroke="#b7a86a" strokeWidth="3" opacity="0.8">
            <path d="M0 112 H400" />
            <path d="M0 124 H400" />
            <path d="M0 134 H400" />
          </g>
          <rect x="322" y="66" width="42" height="30" fill="#b4552d" />
          <path d="M318 68 L343 50 L368 68 Z" fill="#7a3a1e" />
          <rect x="338" y="80" width="11" height="16" fill="#fdf6e3" />
        </svg>
      );
    case "downtown":
      return (
        <svg {...common}>
          <g fill="#c9b48c" opacity="0.85">
            <rect x="6" y="52" width="30" height="60" />
            <rect x="42" y="34" width="24" height="78" />
            <rect x="330" y="44" width="28" height="68" />
            <rect x="362" y="62" width="30" height="50" />
          </g>
          <g fill="#fdf6e3" opacity="0.9">
            <rect x="12" y="60" width="6" height="8" />
            <rect x="24" y="60" width="6" height="8" />
            <rect x="48" y="44" width="6" height="8" />
            <rect x="48" y="60" width="6" height="8" />
            <rect x="338" y="54" width="6" height="8" />
            <rect x="368" y="70" width="6" height="8" />
          </g>
        </svg>
      );
    case "overlook":
      return (
        <svg {...common}>
          <path d="M0 66 Q 110 40 220 58 T 400 52 V140 H0 Z" fill="#b7a8c4" opacity="0.55" />
          <path d="M0 96 Q 130 74 260 90 T 400 86 V140 H0 Z" fill="#9a87ad" opacity="0.5" />
          <circle cx="356" cy="26" r="13" fill="#f2b8c6" opacity="0.85" />
        </svg>
      );
    default: // suburbs
      return (
        <svg {...common}>
          <g>
            <rect x="18" y="78" width="40" height="28" fill="#fdf6e3" />
            <path d="M14 80 L38 62 L62 80 Z" fill="#b4552d" />
            <rect x="33" y="90" width="10" height="16" fill="#7a5230" />
          </g>
          <g>
            <rect x="338" y="82" width="36" height="24" fill="#fdf6e3" />
            <path d="M334 84 L356 68 L378 84 Z" fill="#7a5230" />
            <rect x="351" y="92" width="9" height="14" fill="#b4552d" />
          </g>
          <circle cx="200" cy="24" r="12" fill="#f4cf6a" opacity="0.8" />
        </svg>
      );
  }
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
