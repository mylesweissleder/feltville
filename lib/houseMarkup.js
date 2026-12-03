// House markup: the eight zone houses as SVG strings, drawn
// from a plot's variant (lib/houseVariant.js).
//
// One source for every surface. The resident card scene renders
// this markup inside the live HouseArt component, the OG share
// image lays the same string down as a picture, and the hero's
// cottage is suburbs-9's variant through the same door. Before
// variants, the houses were JSX in components/ZoneBackdrop.js
// and the OG image used a flattened copy; the copy could not
// carry per plot variation, so the drawing moved here, where a
// string is the native form. Geometry is the ladder's own: the
// same silhouettes, the same windows, the same porches. What the
// variant changes is color, light, garden, and one small detail,
// never the architecture.
//
// Pure strings only, no imports beyond the variant tables: the
// scene, the server share image, and the tests all build from
// here. The felt grain paths ride along only when grain is
// asked for (the scene); the OG renderer takes no filters, so
// its strings drop them, the way the flattened backdrop does.

import {
  roofColorFor,
  doorColorFor,
  trimColorFor,
  FLOWER_COLORS,
} from "./houseVariant.js";

const n = (v) => Math.round(v * 100) / 100;
const range = (from, to, step) => {
  const out = [];
  for (let x = from; x <= to; x += step) out.push(x);
  return out;
};

// The shade of window i of count, at center cx, under this
// pattern. Four shades, so every pattern reads differently on
// every house, even a two window cottage where a plain on and
// off would alias: all warm, cross dim (candlelight), left and
// right leave the far side deep dusk, odd and even leave the
// rest pale daylight glass.
function litShade(pattern, i, count, cx) {
  switch (pattern) {
    case "cross":
      return "dim";
    case "left":
      return cx < 80 ? "warm" : "deep";
    case "right":
      return cx >= 80 ? "warm" : "deep";
    case "odd":
      return i % 2 === 1 ? "warm" : "pale";
    case "even":
      return i % 2 === 0 ? "warm" : "pale";
    default:
      return "warm";
  }
}
const PANE_SHADES = { warm: "#f7d774", dim: "#eec96f", pale: "#ccd6cf", deep: "#93a8ad" };

// One window: a frame, a pane in its dealt shade, and the cross
// of the sash in frame thread.
function feltWindow(x, y, w, h, { shade = "warm", frame = "#fff6e3" } = {}) {
  const pane = PANE_SHADES[shade] || PANE_SHADES.warm;
  return (
    `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${frame}"/>` +
    `<rect x="${n(x + 1.6)}" y="${n(y + 1.6)}" width="${n(w - 3.2)}" height="${n(h - 3.2)}" fill="${pane}"/>` +
    `<path d="M${n(x + w / 2)} ${n(y + 1.6)} V${n(y + h - 1.6)} M${n(x + 1.6)} ${n(y + h / 2)} H${n(x + w - 1.6)}" stroke="${frame}" stroke-width="1.2" fill="none"/></g>`
  );
}

// A set of windows under the variant's lit pattern, in drawing
// order. frame overrides the cream frame where the zone's trim
// colors its frames.
function windowSet(list, variant, frame) {
  return list
    .map(([x, y, w, h], i) =>
      feltWindow(x, y, w, h, {
        shade: litShade(variant.lit, i, list.length, x + w / 2),
        frame: frame || "#fff6e3",
      })
    )
    .join("");
}

// The felt grain over a house silhouette, the tent's own recipe,
// by silhouette path.
function grainMarkup(d) {
  return (
    `<path d="${d}" filter="url(#sceneFeltDark)" opacity="0.18"/>` +
    `<path d="${d}" filter="url(#sceneFeltLight)" opacity="0.13"/>`
  );
}

// ----------------------------------------------------------------
// Gardens. What grows at the foot of the house, in the dealt
// pair of flower colors, at the dealt (or picked) fullness. Each
// zone grows its own kind: flowers in the yard zones, planters
// Downtown, pots in Barstow, ferns and toadstools in Pinewood.

function bloom(x, y, color, tall = 7) {
  return (
    `<path d="M${x} 114 V${n(y + tall)}" stroke="#5d8a64" stroke-width="1.4"/>` +
    `<circle cx="${x}" cy="${y}" r="2.6" fill="${color}"/>` +
    `<circle cx="${x}" cy="${y}" r="1" fill="#fff6e3"/>`
  );
}
function bush(x, color) {
  return `<ellipse cx="${x}" cy="110" rx="6" ry="4" fill="#5d8a64" opacity="0.85"/><circle cx="${n(x - 2)}" cy="107.5" r="1.7" fill="${color}"/><circle cx="${n(x + 2.5)}" cy="108.5" r="1.4" fill="${color}"/>`;
}

function flowerGarden(spots, variant) {
  const A = FLOWER_COLORS[variant.gardenA];
  const B = FLOWER_COLORS[variant.gardenB];
  const style = variant.gardenStyle;
  if (style === "bare") return "";
  const count = style === "little" ? 3 : style === "lush" ? spots.length : Math.min(spots.length, 5);
  const tall = style === "wild" ? 10 : 7;
  let out = "";
  spots.slice(0, count).forEach((x, i) => {
    out += bloom(x, 114 - tall - 2, i % 2 === 0 ? A : B, tall);
  });
  if (style !== "little") {
    out += bush(spots[0] - 5, B) + bush(spots[spots.length - 1] + 5, A);
  }
  return `<g>${out}</g>`;
}

function gardenMarkup(zoneId, variant) {
  const A = FLOWER_COLORS[variant.gardenA];
  const B = FLOWER_COLORS[variant.gardenB];
  const style = variant.gardenStyle;
  if (style === "bare") return "";
  switch (zoneId) {
    case "downtown": {
      // Planters under the shopfront, blooms over the rim.
      const blooms = style === "little" ? 3 : style === "lush" ? 6 : 5;
      let out = `<rect x="48" y="108" width="64" height="6" fill="#7a5230"/>`;
      for (let i = 0; i < blooms; i++) {
        const x = 54 + i * 11;
        out += bloom(x, 103, i % 2 === 0 ? A : B, 5);
      }
      return `<g>${out}</g>`;
    }
    case "barstow": {
      // Pots with small blooms, and stones between them. Both
      // dealt colors show at every fullness: one pot carries
      // the pair on its own.
      const pots = style === "little" ? [58] : style === "lush" ? [54, 66, 96] : [56, 100];
      let out = "";
      pots.forEach((x, i) => {
        out += `<path d="M${x - 4} 114 L${x - 3} 106 H${x + 3} L${x + 4} 114 Z" fill="#b4552d"/>`;
        out += bloom(x - 1.5, 101, i % 2 === 0 ? A : B, 4);
        out += bloom(x + 2, 102, i % 2 === 0 ? B : A, 3);
      });
      out += `<ellipse cx="80" cy="112" rx="4" ry="1.8" fill="#a98a68" opacity="0.8"/>`;
      if (style !== "little") out += `<ellipse cx="46" cy="112" rx="3" ry="1.5" fill="#a98a68" opacity="0.7"/>`;
      return `<g>${out}</g>`;
    }
    case "forest": {
      // Ferns and toadstools at the foot of the logs, the caps
      // alternating the dealt pair so both colors always show.
      const spots = style === "little" ? [52, 106] : style === "lush" ? [48, 58, 100, 110] : [50, 104];
      let out = "";
      spots.forEach((x, i) => {
        out += `<path d="M${x} 114 Q ${x - 4} 106 ${x - 6} 105 M${x} 114 Q ${x} 105 ${x} 103 M${x} 114 Q ${x + 4} 106 ${x + 6} 105" stroke="#4f7d5a" stroke-width="1.6" fill="none"/>`;
        out += `<rect x="${n(x + 6)}" y="110" width="2.4" height="4" fill="#fdf6e3"/><path d="M${n(x + 3.5)} 111 Q ${n(x + 7.2)} 106 ${n(x + 10.5)} 111 Z" fill="${i % 2 === 0 ? A : B}"/>`;
      });
      if (style === "lush") out += bloom(66, 105, B, 6) + bloom(94, 105, A, 6);
      return `<g>${out}</g>`;
    }
    case "suburbs":
      return flowerGarden([46, 56, 98, 108, 118, 64, 92], variant);
    case "lantern":
      return flowerGarden([58, 64, 96, 102, 70, 90], variant);
    case "harbour":
      return flowerGarden([48, 56, 64, 72, 80, 52, 68], variant);
    case "farms":
      return flowerGarden([48, 56, 100, 108, 116, 64, 94], variant);
    case "overlook":
      return flowerGarden([48, 56, 100, 108, 114, 64, 94], variant);
    default:
      return "";
  }
}

// ----------------------------------------------------------------
// The signature details, one per house, in the zone's language.

function detailMarkup(zoneId, variant) {
  const trim = trimColorFor(zoneId, variant.trim);
  switch (zoneId) {
    case "suburbs":
      if (variant.detail === "swing") {
        return `<g><path d="M48 92 V101 M62 92 V101" stroke="#54432e" stroke-width="1.3"/><rect x="44" y="101" width="22" height="3" fill="${trim}"/><rect x="44" y="95" width="22" height="2.4" fill="${trim}" opacity="0.75"/></g>`;
      }
      if (variant.detail === "chairs") {
        return `<g fill="${trim}"><rect x="46" y="100" width="9" height="3"/><rect x="46" y="92" width="2.6" height="11"/><rect x="98" y="100" width="9" height="3"/><rect x="104.4" y="92" width="2.6" height="11"/></g>`;
      }
      return `<g><path d="M104 92 V97" stroke="#54432e" stroke-width="1.3"/><path d="M97 97 H111 L108 104 H100 Z" fill="#b4552d"/><circle cx="101" cy="96" r="2.2" fill="${FLOWER_COLORS[variant.gardenA]}"/><circle cx="107" cy="96" r="2.2" fill="${FLOWER_COLORS[variant.gardenB]}"/></g>`;
    case "downtown": {
      if (variant.detail === "plain") return "";
      if (variant.detail === "star") {
        return `<path d="M80 66.5 L81.6 69.8 L85.2 70.2 L82.5 72.7 L83.3 76.2 L80 74.3 L76.7 76.2 L77.5 72.7 L74.8 70.2 L78.4 69.8 Z" fill="#c9a227"/>`;
      }
      return `<path d="M83.5 67.5 A 4.6 4.6 0 1 0 83.5 75.5 A 3.6 3.6 0 1 1 83.5 67.5 Z" fill="#c9a227"/>`;
    }
    case "lantern":
      if (variant.detail === "string") {
        return `<g><path d="M64 84 Q 80 90 96 84" stroke="#7a5230" stroke-width="1.1" fill="none"/><circle cx="68" cy="86" r="2.4" fill="#e8a33d"/><circle cx="80" cy="88" r="2.4" fill="#f7d774"/><circle cx="92" cy="86" r="2.4" fill="#e8a33d"/></g>`;
      }
      if (variant.detail === "round") {
        return `<circle cx="80" cy="79" r="4.6" fill="#f7d774" stroke="${trim}" stroke-width="1.8"/>`;
      }
      return `<g><rect x="58" y="89" width="17" height="4" fill="#7a5230"/><circle cx="62" cy="87.5" r="2" fill="${FLOWER_COLORS[variant.gardenA]}"/><circle cx="67" cy="86.8" r="2.2" fill="${FLOWER_COLORS[variant.gardenB]}"/><circle cx="72" cy="87.5" r="2" fill="${FLOWER_COLORS[variant.gardenA]}"/></g>`;
    case "harbour":
      if (variant.detail === "board") {
        return `<g><rect x="45" y="93" width="19" height="7" fill="#7a5230"/><path d="M48 96.5 H61 M48 99 H58" stroke="#fff6e3" stroke-width="1.1"/></g>`;
      }
      if (variant.detail === "ring") {
        return `<g><circle cx="101" cy="68" r="5.6" fill="none" stroke="${trim}" stroke-width="3"/><path d="M101 62.4 V66 M101 70 V73.6 M95.4 68 H99 M103 68 H106.6" stroke="#fff6e3" stroke-width="1.6"/></g>`;
      }
      return `<g fill="none" stroke="#e8dcc0"><circle cx="112" cy="107" r="4.2" stroke-width="1.8"/><circle cx="112" cy="107" r="2.2" stroke-width="1.4"/></g>`;
    case "farms":
      if (variant.detail === "vane") {
        return `<g stroke="#54432e" stroke-width="1.6" stroke-linecap="round"><path d="M80 18 V7"/><path d="M73 9.5 H87"/><path d="M87 9.5 L83.5 7 M87 9.5 L83.5 12" fill="none"/></g><circle cx="80" cy="13" r="1.6" fill="#54432e"/>`;
      }
      if (variant.detail === "sun") {
        return `<g><circle cx="80" cy="35" r="5.4" fill="#e8a33d"/><g stroke="#e8a33d" stroke-width="1.5" stroke-linecap="round"><path d="M80 27.5 V25 M80 42.5 V45 M72.5 35 H70 M87.5 35 H90 M74.7 29.7 L73 28 M85.3 29.7 L87 28 M74.7 40.3 L73 42 M85.3 40.3 L87 42"/></g></g>`;
      }
      return `<g><rect x="93" y="95" width="12" height="12" fill="#fdf6e3"/><path d="M99 97 L103 101 L99 105 L95 101 Z" fill="${trim}"/><rect x="93" y="95" width="12" height="12" fill="none" stroke="#7a5230" stroke-width="1"/></g>`;
    case "barstow":
      if (variant.detail === "sun") {
        return `<g><circle cx="80" cy="68" r="5.2" fill="#e8a33d"/><g stroke="#e8a33d" stroke-width="1.4" stroke-linecap="round"><path d="M80 60.5 V58.5 M80 75.5 V77.5 M72.5 68 H70.5 M87.5 68 H89.5 M74.7 62.7 L73.3 61.3 M85.3 62.7 L86.7 61.3"/></g></g>`;
      }
      if (variant.detail === "ristra") {
        return `<g><path d="M91.5 84 V104" stroke="#7a5230" stroke-width="1.1"/><ellipse cx="91.5" cy="89" rx="2" ry="3" fill="#b23a1e"/><ellipse cx="90" cy="95" rx="2" ry="3" fill="#c9452a"/><ellipse cx="93" cy="100" rx="2" ry="3" fill="#b23a1e"/></g>`;
      }
      return `<g><path d="M50 114 L51 106 H59 L60 114 Z" fill="#b4552d"/><path d="M62 114 L62.8 108 H68.2 L69 114 Z" fill="#a0522d"/><path d="M55 106 v-6 M55 102 l-3.4 -3.4 M55 103.4 l3.4 -3.8" stroke="#4f7d5a" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>`;
    case "overlook":
      if (variant.detail === "box") {
        return `<g><rect x="51" y="83.5" width="16" height="4" fill="#7a5230"/><circle cx="55" cy="82" r="2" fill="${FLOWER_COLORS[variant.gardenA]}"/><circle cx="60" cy="81.3" r="2.2" fill="${FLOWER_COLORS[variant.gardenB]}"/><circle cx="64" cy="82" r="2" fill="${FLOWER_COLORS[variant.gardenA]}"/></g>`;
      }
      if (variant.detail === "lamp") {
        return `<g><rect x="99.4" y="100" width="2.4" height="12" fill="#54432e"/><circle cx="100.6" cy="96.5" r="5" fill="#f7d774" opacity="0.35"/><circle cx="100.6" cy="96.5" r="2.9" fill="#f7d774" stroke="#54432e" stroke-width="0.9"/></g>`;
      }
      return `<path d="M83.5 33 A 5 5 0 1 0 83.5 43 A 4 4 0 1 1 83.5 33 Z" fill="#e8dcc0"/>`;
    case "forest":
      if (variant.detail === "woodpile") {
        return `<g fill="#c9a877" stroke="#54432e" stroke-width="0.9"><circle cx="50" cy="109" r="3.1"/><circle cx="57" cy="109" r="3.1"/><circle cx="53.5" cy="103" r="3.1"/><circle cx="60" cy="104" r="2.8"/></g>`;
      }
      if (variant.detail === "antler") {
        return `<g><ellipse cx="80" cy="84" rx="4.6" ry="3" fill="#7a5230"/><path d="M77 82 Q 72 74 70 70 M77 82 Q 76 75 73.5 71.5 M83 82 Q 88 74 90 70 M83 82 Q 84 75 86.5 71.5" stroke="#e8dcc0" stroke-width="1.7" fill="none" stroke-linecap="round"/></g>`;
      }
      return `<g><path d="M70 91 V95" stroke="#54432e" stroke-width="1.4"/><rect x="66.8" y="95" width="6.4" height="7" fill="#f7d774" stroke="#54432e" stroke-width="1"/><path d="M66.8 98.5 H73.2" stroke="#54432e" stroke-width="0.9"/></g>`;
    default:
      return "";
  }
}

// ----------------------------------------------------------------
// The eight houses. Geometry is the ladder's own, transcribed
// from the original drawings; the variant drives the roof, the
// door, the trim, the chimney, the lit windows, the garden at
// the foot, and the signature detail.

function houseBody(zoneId, variant, grain) {
  const roof = roofColorFor(zoneId, variant.roof);
  const door = doorColorFor(variant.door);
  const trim = trimColorFor(zoneId, variant.trim);
  const garden = gardenMarkup(zoneId, variant);
  const detail = detailMarkup(zoneId, variant);
  switch (zoneId) {
    case "downtown": {
      // A brick home over a shop: two floors of windows over a
      // shopfront with a striped awning and a sign board. The
      // roof axis colors the cornice band; trim colors the
      // awning; the detail rides the sign board.
      const rows = range(27, 103, 11).map((y) => `<path d="M44 ${y} H116"/>`).join("");
      return (
        `<g><rect x="44" y="16" width="72" height="98" fill="#9c4a2c"/>` +
        `<g stroke="#e8dcc0" stroke-width="1.2" opacity="0.26">${rows}</g>` +
        `<rect x="40" y="11" width="80" height="6" fill="${roof}"/>` +
        `<path d="M44 22 H116" stroke="#fff6e3" stroke-width="1.4" stroke-dasharray="5 4" opacity="0.75"/>` +
        windowSet([[54, 28, 12, 15], [94, 28, 12, 15], [54, 48, 12, 15], [94, 48, 12, 15]], variant) +
        `<rect x="52" y="66" width="56" height="10" fill="#fdf6e3"/>` +
        `<rect x="54.5" y="68.5" width="51" height="5" fill="none" stroke="#7a5230" stroke-width="1" stroke-dasharray="3 2.4"/>` +
        detail +
        `<path d="M48 82 H112 L106 92 H54 Z" fill="${trim}"/>` +
        `<path d="M62 82 H70 L67 92 H61 Z" fill="#fff6e3"/>` +
        `<path d="M88 82 H96 L95 92 H88 Z" fill="#fff6e3"/>` +
        `<rect x="50" y="92" width="36" height="22" fill="#fff6e3"/>` +
        `<rect x="52.6" y="94.6" width="30.8" height="16.8" fill="#f7d774"/>` +
        `<rect x="94" y="92" width="14" height="22" fill="${door}"/>` +
        `<rect x="97" y="95" width="8" height="9" fill="#f7d774" opacity="0.85"/>` +
        garden +
        (grain ? grainMarkup("M44 16 H116 V114 H44 Z") : "") +
        `</g>`
      );
    }
    case "lantern": {
      // A townhouse: tall and narrow, windows stacked three
      // floors up, a round top door, and a lit lantern beside
      // it. Trim colors the window frames.
      return (
        `<g><rect x="54" y="16" width="52" height="98" fill="#b98a5e"/>` +
        `<g stroke="#8a6238" stroke-width="1.1" opacity="0.45"><path d="M54 44 H106 M54 66 H106 M54 88 H106"/></g>` +
        `<path d="M50 18 L80 4 L110 18 L104 28 H56 Z" fill="${roof}"/>` +
        `<rect x="58" y="20" width="44" height="90" fill="none" stroke="#fff6e3" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.5"/>` +
        windowSet(
          [[61, 34, 11, 14], [88, 34, 11, 14], [61, 56, 11, 14], [88, 56, 11, 14], [61, 76, 11, 13], [88, 76, 11, 13]],
          variant,
          trim
        ) +
        `<path d="M71 114 V94 Q78.5 86 86 94 V114 Z" fill="${door}"/>` +
        `<circle cx="83" cy="104" r="1.3" fill="#c9a227"/>` +
        `<rect x="69" y="109" width="19" height="3" fill="#8a7a5c"/>` +
        `<rect x="67" y="112" width="23" height="2.4" fill="#a99b84"/>` +
        `<rect x="62" y="96" width="2.4" height="13" fill="#3f382f"/>` +
        `<circle cx="63.2" cy="92" r="5.5" fill="#f7d774" opacity="0.4"/>` +
        `<circle cx="63.2" cy="92" r="2.8" fill="#f7d774" stroke="#3f382f" stroke-width="0.8"/>` +
        detail +
        garden +
        (grain ? grainMarkup("M54 16 H106 V114 H54 Z") : "") +
        `</g>`
      );
    }
    case "harbour": {
      // A shingled cottage: scalloped shingle rows under a steep
      // roof, a round window, and a buoy hung by the door. Trim
      // colors the buoy.
      const shingles = [62, 72, 82, 92, 102]
        .map((y) => {
          let d = `M42 ${y}`;
          for (let x = 42; x < 118; x += 9.5) d += " a4.75 4.75 0 0 0 9.5 0";
          return `<path d="${d}"/>`;
        })
        .join("");
      return (
        `<g><rect x="42" y="52" width="76" height="62" fill="#8a7a63"/>` +
        `<g stroke="#6f5f4a" stroke-width="1.3" fill="none" opacity="0.85">${shingles}</g>` +
        `<path d="M34 54 L80 22 L126 54 L116 54 L80 31 L44 54 Z" fill="${roof}"/>` +
        `<path d="M44 50 L80 27 L116 50" stroke="#fff6e3" stroke-width="1.5" stroke-dasharray="5 4" fill="none" opacity="0.8"/>` +
        (variant.chimney ? `<rect x="100" y="30" width="9" height="16" fill="#6f5f4a"/>` : "") +
        `<circle cx="80" cy="68" r="7.5" fill="#f7d774" stroke="#fff6e3" stroke-width="2.2"/>` +
        windowSet([[50, 76, 12, 13]], variant) +
        `<rect x="94" y="88" width="14" height="26" fill="${door}"/>` +
        `<circle cx="105" cy="102" r="1.3" fill="#fff6e3"/>` +
        `<circle cx="88" cy="95" r="4.6" fill="${trim}"/>` +
        `<circle cx="88" cy="95" r="2.1" fill="#fff6e3"/>` +
        detail +
        garden +
        (grain ? grainMarkup("M42 114 V54 L80 26 L118 54 V114 Z") : "") +
        `</g>`
      );
    }
    case "farms": {
      // A farmhouse: two stories in cream felt, a colored roof,
      // and a porch across the front on three posts. Trim
      // colors the porch wood.
      return (
        `<g><rect x="46" y="44" width="68" height="70" fill="#fdf6e3"/>` +
        `<path d="M38 46 L80 18 L122 46 L112 46 L80 27 L48 46 Z" fill="${roof}"/>` +
        `<path d="M47 42 L80 22 L113 42" stroke="#fff6e3" stroke-width="1.5" stroke-dasharray="5 4" fill="none" opacity="0.85"/>` +
        (variant.chimney ? `<rect x="98" y="24" width="9" height="15" fill="#9a8a76"/>` : "") +
        windowSet([[55, 54, 11, 13], [94, 54, 11, 13]], variant) +
        `<path d="M51 74 H109" stroke="#c9a877" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.9"/>` +
        detail +
        `<rect x="40" y="84" width="80" height="6" fill="${trim}"/>` +
        `<g fill="${trim}"><rect x="44" y="90" width="3.2" height="24"/><rect x="78" y="90" width="3.2" height="24"/><rect x="112" y="90" width="3.2" height="24"/></g>` +
        `<rect x="40" y="112" width="80" height="2.2" fill="#a9743f"/>` +
        windowSet([[54, 94, 11, 12]], variant) +
        `<rect x="74" y="92" width="13" height="22" fill="${door}"/>` +
        `<circle cx="84" cy="104" r="1.3" fill="#c9a227"/>` +
        garden +
        (grain ? grainMarkup("M46 114 V44 L80 20 L114 44 V114 Z") : "") +
        `</g>`
      );
    }
    case "barstow": {
      // An adobe: a flat roof behind a rounded parapet, viga
      // beam ends along the front, a round top door, and a
      // potted cactus standing by it. The roof axis colors the
      // parapet's stitched stripe; trim colors the lintels; a
      // lit window glows warm instead of dark.
      // The adobe's windows are openings, not framed glass: the
      // dealt shade reads as lamplight, candlelight, pale
      // daylight, or the dark of the thick wall itself.
      const adobeShades = { warm: "#f7d774", dim: "#eec96f", pale: "#b08a5e", deep: "#54432e" };
      const win = (x, i) =>
        `<rect x="${x - 2}" y="62" width="15" height="3.4" fill="${trim}"/>` +
        `<rect x="${x}" y="66" width="11" height="13" fill="${adobeShades[litShade(variant.lit, i, 2, x + 5.5)]}" stroke="#fff6e3" stroke-width="1.2"/>`;
      return (
        `<g><path d="M46 114 V54 Q46 42 58 42 H102 Q114 42 114 54 V114 Z" fill="#d9a066"/>` +
        `<path d="M52 50 Q52 46.5 58 46.5 H102 Q108 46.5 108 50" stroke="${roof}" stroke-width="1.5" stroke-dasharray="5 4" fill="none" opacity="0.85"/>` +
        `<g fill="#7a5230"><rect x="52" y="53" width="7" height="4"/><rect x="66" y="53" width="7" height="4"/><rect x="80" y="53" width="7" height="4"/><rect x="94" y="53" width="7" height="4"/><rect x="105" y="53" width="6" height="4"/></g>` +
        win(55, 0) +
        win(96, 1) +
        `<path d="M73 114 V86 Q80 78 87 86 V114 Z" fill="${door}"/>` +
        `<path d="M76.5 114 V88 Q80 82.5 83.5 88 V114" stroke="#fff6e3" stroke-width="1.2" stroke-dasharray="4 3" fill="none" opacity="0.8"/>` +
        detail +
        `<path d="M122 114 L124 102 H136 L138 114 Z" fill="#b4552d"/>` +
        `<path d="M130 102 v-12 M130 96 l-5 -5 M130 98 l5 -6" stroke="#4f7d5a" stroke-width="3.4" stroke-linecap="round" fill="none"/>` +
        garden +
        (grain ? grainMarkup("M46 114 V54 Q46 42 58 42 H102 Q114 42 114 54 V114 Z") : "") +
        `</g>`
      );
    }
    case "overlook": {
      // A stone cottage: rounded stones in the dusk grays of
      // the hill, a steep colored roof, and a round top door.
      // Trim colors the window frames.
      const stones =
        `<rect x="47" y="60" width="20" height="11" rx="4" fill="#b3a5c2"/><rect x="70" y="60" width="18" height="11" rx="4" fill="#9d8fb2"/><rect x="91" y="60" width="20" height="11" rx="4" fill="#b3a5c2"/>` +
        `<rect x="47" y="74" width="14" height="11" rx="4" fill="#9d8fb2"/><rect x="64" y="74" width="20" height="11" rx="4" fill="#b3a5c2"/><rect x="87" y="74" width="24" height="11" rx="4" fill="#9d8fb2"/>` +
        `<rect x="47" y="88" width="22" height="11" rx="4" fill="#b3a5c2"/><rect x="72" y="88" width="16" height="11" rx="4" fill="#9d8fb2"/><rect x="91" y="88" width="20" height="11" rx="4" fill="#b3a5c2"/>` +
        `<rect x="47" y="102" width="17" height="10" rx="4" fill="#9d8fb2"/><rect x="67" y="102" width="22" height="10" rx="4" fill="#b3a5c2"/><rect x="92" y="102" width="19" height="10" rx="4" fill="#9d8fb2"/>`;
      return (
        `<g><rect x="44" y="56" width="72" height="58" fill="#a99bb8"/>` +
        `<g stroke="#8f81a3" stroke-width="1">${stones}</g>` +
        `<path d="M36 58 L80 26 L124 58 L114 58 L80 35 L46 58 Z" fill="${roof}"/>` +
        `<path d="M46 53 L80 31 L114 53" stroke="#e8dcc0" stroke-width="1.5" stroke-dasharray="5 4" fill="none" opacity="0.8"/>` +
        (variant.chimney
          ? `<rect x="100" y="32" width="10" height="16" fill="#8f81a3" stroke="#776a8c" stroke-width="1"/>`
          : "") +
        windowSet([[53, 70, 12, 13], [95, 70, 12, 13]], variant, trim) +
        `<path d="M73 114 V90 Q80 81 87 90 V114 Z" fill="${door}"/>` +
        `<circle cx="84" cy="103" r="1.3" fill="#c9a227"/>` +
        detail +
        garden +
        (grain ? grainMarkup("M44 114 V56 L80 28 L116 56 V114 Z") : "") +
        `</g>`
      );
    }
    case "forest": {
      // A log cabin: horizontal logs with their round ends at
      // the corners, a stone chimney, and a small porch. Trim
      // colors the porch wood.
      const ends = [61, 71, 81, 91, 101, 111]
        .map(
          (cy) =>
            `<circle cx="44" cy="${cy}" r="3.2"/><circle cx="116" cy="${cy}" r="3.2"/>`
        )
        .join("");
      return (
        `<g><rect x="42" y="56" width="76" height="58" fill="#8a6a44"/>` +
        `<g stroke="#54432e" stroke-width="2" opacity="0.8"><path d="M42 65 H118 M42 75 H118 M42 85 H118 M42 95 H118 M42 105 H118"/></g>` +
        `<g fill="#c9a877" stroke="#54432e" stroke-width="1">${ends}</g>` +
        `<path d="M32 58 L80 28 L128 58 L117 58 L80 37 L43 58 Z" fill="${roof}"/>` +
        `<ellipse cx="58" cy="44" rx="6" ry="2.4" fill="#5d8a64" opacity="0.55"/>` +
        `<ellipse cx="98" cy="40" rx="5" ry="2" fill="#5d8a64" opacity="0.55"/>` +
        (variant.chimney
          ? `<rect x="102" y="34" width="11" height="18" fill="#a99bb8"/><path d="M102 43 H113 M102 49 H113" stroke="#8f81a3" stroke-width="1.2"/>`
          : "") +
        windowSet([[50, 68, 12, 13], [99, 68, 12, 13]], variant, trim) +
        `<rect x="66" y="86" width="30" height="5" fill="${trim}"/>` +
        `<g fill="${trim}"><rect x="68" y="91" width="3" height="23"/><rect x="91" y="91" width="3" height="23"/></g>` +
        `<rect x="75" y="90" width="12" height="24" fill="${door}"/>` +
        `<circle cx="84" cy="103" r="1.3" fill="#c9a227"/>` +
        detail +
        garden +
        (grain ? grainMarkup("M42 114 V56 L80 30 L118 56 V114 Z") : "") +
        `</g>`
      );
    }
    default: {
      // suburbs: a cottage with a porch, cream walls under a
      // colored gable, and a porch across the front where the
      // neighbors sit. Trim colors the porch wood.
      return (
        `<g><rect x="40" y="54" width="80" height="60" fill="#fdf6e3"/>` +
        `<path d="M30 57 L80 22 L130 57 L118 57 L80 33 L42 57 Z" fill="${roof}"/>` +
        `<path d="M41 52 L80 27 L119 52" stroke="#fff6e3" stroke-width="1.6" stroke-dasharray="5 4" fill="none" opacity="0.9"/>` +
        (variant.chimney
          ? `<rect x="102" y="28" width="10" height="18" fill="#a0522d"/><rect x="100" y="26" width="14" height="4" fill="#7a3a1e"/>`
          : "") +
        windowSet([[50, 64, 13, 14], [97, 64, 13, 14]], variant) +
        `<path d="M46 82 H114" stroke="#c9a877" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.9"/>` +
        `<rect x="34" y="86" width="92" height="6" fill="${trim}"/>` +
        `<g fill="${trim}"><rect x="38" y="92" width="3.5" height="22"/><rect x="78" y="92" width="3.5" height="22"/><rect x="118" y="92" width="3.5" height="22"/></g>` +
        `<rect x="34" y="112" width="92" height="2.4" fill="#a9743f"/>` +
        `<rect x="73" y="90" width="14" height="24" fill="${door}"/>` +
        `<circle cx="84" cy="103" r="1.4" fill="#c9a227"/>` +
        detail +
        garden +
        (grain ? grainMarkup("M40 114 V54 L80 26 L120 54 V114 Z") : "") +
        `</g>`
      );
    }
  }
}

// The house body as inner SVG markup, in the shared 160x120
// space with the ground at y 114: what the scene's HouseArt
// renders and what the flattened string below is made of.
export function houseBodyMarkup(zoneId, variant, { grain = true } = {}) {
  if (!variant) return "";
  return houseBody(zoneId, variant, grain);
}

// One plot's house as a standalone SVG string, for the OG share
// image, whose renderer takes no live components and no
// filters: the ground shadow and the body, grain dropped.
export function houseSvgString(zoneId, variant, { width = 480, height = 360 } = {}) {
  return (
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120">` +
    `<ellipse cx="80" cy="111" rx="58" ry="4.5" fill="rgba(58, 42, 32, 0.18)"/>` +
    houseBody(zoneId, variant, false) +
    `</svg>`
  );
}
