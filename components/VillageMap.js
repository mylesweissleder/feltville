"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ZONES, BLOCKS, zoneById, mulberry32 } from "../lib/village";
import { FACES } from "../lib/facesData";
import { assignFaces } from "../lib/faces";

// The village map, drawn like a place, not a diagram. One landmass:
// the Harbour sits on a real bay with a curved shore, a river runs
// from the Overlook hills down to that bay, Pinewood is a tree mass,
// the Farms are patchwork fields, Barstow fades into sand at the
// edge. Zone edges follow the land. A main road loops through town,
// smaller streets branch off it, and every resident is a real felt
// face at every zoom. Open plots stay quiet until street level.

const ZONE_FILL = {
  downtown: "#e8dcc3",
  suburbs: "#dce8cf",
  harbour: "#eadfc2",
  lantern: "#f0dfba",
  overlook: "#ddd3e0",
  farms: "#e3e6c8",
  forest: "#cfe0cd",
  barstow: "#eed9b8",
};
const ZONE_EDGE = {
  downtown: "#d5c5a2",
  suburbs: "#bccfae",
  lantern: "#dec491",
  overlook: "#c9bcd4",
  farms: "#ccd2a4",
  forest: "#a9c4a4",
  harbour: "#d3c096",
  barstow: "#dec49a",
};

// Organic zone shapes: center, radii, wobble seed per zone. The
// shapes reach a little past the plot regions so neighboring zones
// sit on one shared landmass instead of floating as boxes.
const ZONE_BLOBS = {
  overlook: { cx: 205, cy: 120, rx: 168, ry: 90, seed: 11, wobble: 0.09 },
  forest: { cx: 175, cy: 370, rx: 148, ry: 166, seed: 22, wobble: 0.1 },
  downtown: { cx: 600, cy: 285, rx: 172, ry: 164, seed: 33, wobble: 0.07 },
  suburbs: { cx: 985, cy: 190, rx: 188, ry: 142, seed: 44, wobble: 0.09 },
  lantern: { cx: 985, cy: 405, rx: 188, ry: 68, seed: 55, wobble: 0.11 },
  farms: { cx: 475, cy: 615, rx: 166, ry: 138, seed: 66, wobble: 0.09 },
  harbour: { cx: 995, cy: 615, rx: 178, ry: 140, seed: 77, wobble: 0.09 },
  barstow: { cx: 170, cy: 650, rx: 165, ry: 102, seed: 88, wobble: 0.1 },
};

// Zone titles live in clear space: map margins, the shore, the water.
// Never under a marker if it can be helped, and each wears a soft
// pill so it stays readable wherever it lands.
const ZONE_TITLES = {
  overlook: { x: 205, y: 203 },
  forest: { x: 24, y: 370, rotate: -90 },
  downtown: { x: 600, y: 122 },
  suburbs: { x: 985, y: 36 },
  lantern: { x: 985, y: 334 },
  farms: { x: 475, y: 774 },
  harbour: { x: 1000, y: 784, water: true },
  barstow: { x: 150, y: 774 },
};

function smoothOpen(pts) {
  if (pts.length < 2) return "";
  if (pts.length === 2) return `M ${pts[0][0]} ${pts[0][1]} L ${pts[1][0]} ${pts[1][1]}`;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function smoothClosed(pts) {
  const n = pts.length;
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + " Z";
}

function blobPath({ cx, cy, rx, ry, seed, wobble }, scale = 1, points = 14) {
  const rand = mulberry32(seed);
  const pts = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const w = 1 + (rand() * 2 - 1) * wobble;
    pts.push([cx + Math.cos(a) * rx * scale * w, cy + Math.sin(a) * ry * scale * w]);
  }
  return smoothClosed(pts);
}

function circlePath(cx, cy, r) {
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`;
}

function pinePath(cx, cy, s) {
  const p = (dx, dy) => `${(cx + dx * s).toFixed(1)} ${(cy + dy * s).toFixed(1)}`;
  return `M ${p(0, -8)} L ${p(5, 1)} L ${p(2, 1)} L ${p(4, 7)} L ${p(-4, 7)} L ${p(-2, 1)} L ${p(-5, 1)} Z`;
}

// One street: the plots that carry its name, threaded into a gentle
// lane. Sorted along whichever way the street mostly runs, binned
// into a few averaged points so the lane wanders like a real road
// instead of zigzagging house to house.
function streetPath(group) {
  if (group.length < 3) return "";
  const xs = group.map((p) => p.x);
  const ys = group.map((p) => p.y);
  const vertical = Math.max(...ys) - Math.min(...ys) >= Math.max(...xs) - Math.min(...xs);
  const sorted = [...group].sort((a, b) => (vertical ? a.y - b.y : a.x - b.x));
  const binCount = Math.min(5, Math.max(2, Math.floor(sorted.length / 3)));
  const pts = [];
  for (let b = 0; b < binCount; b++) {
    const slice = sorted.slice(
      Math.floor((b * sorted.length) / binCount),
      Math.floor(((b + 1) * sorted.length) / binCount)
    );
    if (!slice.length) continue;
    pts.push([
      Math.round(slice.reduce((s, p) => s + p.x, 0) / slice.length),
      Math.round(slice.reduce((s, p) => s + p.y, 0) / slice.length),
    ]);
  }
  return pts.length >= 2 ? smoothOpen(pts) : "";
}

// A block's street points, binned the way streetPath bins
// them, returned as points: the party bunting hangs along
// the same gentle line the street itself is drawn on.
function blockStreetPoints(group) {
  if (group.length < 2) return [];
  const xs = group.map((p) => p.x);
  const ys = group.map((p) => p.y);
  const vertical = Math.max(...ys) - Math.min(...ys) >= Math.max(...xs) - Math.min(...xs);
  const sorted = [...group].sort((a, b) => (vertical ? a.y - b.y : a.x - b.x));
  const binCount = Math.min(5, Math.max(2, Math.floor(sorted.length / 3)));
  const pts = [];
  for (let b = 0; b < binCount; b++) {
    const slice = sorted.slice(
      Math.floor((b * sorted.length) / binCount),
      Math.floor(((b + 1) * sorted.length) / binCount)
    );
    if (!slice.length) continue;
    pts.push([
      Math.round(slice.reduce((s, p) => s + p.x, 0) / slice.length),
      Math.round(slice.reduce((s, p) => s + p.y, 0) / slice.length),
    ]);
  }
  return pts;
}

// The party dressing: bunting strung over one street and one
// small party sign for the whole block. Felt flag colors, the
// village palette's bright end. The sign is one sign per
// block, never one per home, so the sign crowding rules the
// resident boards live under are untouched. It hangs only
// while the party is live (the caller passes live parties
// only) and only at street zoom, where a street reads as a
// street. Tapping the sign goes to the party page and its wall.
const PARTY_FLAG_COLORS = ["#b4552d", "#d9a441", "#7d9b76", "#5b8e99", "#a2678a"];

function PartyDressing({ party, pts }) {
  if (!pts || pts.length < 2) return null;
  // The bunting line rides above the street, sagging a
  // little between its anchor points the way strung felt does.
  const line = [];
  pts.forEach(([x, y], i) => {
    line.push([x, y - 17]);
    if (i < pts.length - 1) {
      const [nx, ny] = pts[i + 1];
      line.push([(x + nx) / 2, (y + ny) / 2 - 10]);
    }
  });
  const flags = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [x1, y1] = line[i];
    const [x2, y2] = line[i + 1];
    for (const t of [0.3, 0.62]) {
      flags.push({
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        color: PARTY_FLAG_COLORS[flags.length % PARTY_FLAG_COLORS.length],
      });
    }
  }
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const topY = Math.min(...pts.map((p) => p[1]));
  const signW = Math.max(86, party.street.length * 7.4 + 22);
  const signX = Math.max(48, Math.min(1152 - signW, cx - signW / 2));
  const signY = Math.max(16, topY - 66);
  return (
    <g className="partyDressing" aria-hidden="false">
      <path d={smoothOpen(line)} fill="none" stroke="#8a6b45" strokeWidth="1.4" strokeLinecap="round" />
      {flags.map((f, i) => (
        <path
          key={i}
          d={`M ${f.x - 4.4} ${f.y} L ${f.x + 4.4} ${f.y} L ${f.x} ${f.y + 8.5} Z`}
          fill={f.color}
          stroke="#2e2620"
          strokeOpacity="0.25"
          strokeWidth="0.6"
        />
      ))}
      <a href={`/party?block=${encodeURIComponent(party.blockId)}`} aria-label={`Block party on ${party.street}. Visit the party wall.`}>
        <g transform={`translate(${signX + signW / 2} ${signY})`} style={{ cursor: "pointer" }}>
          <line x1={-signW / 2 + 12} y1="24" x2={-signW / 2 + 12} y2="34" stroke="#8a6b45" strokeWidth="2.4" />
          <line x1={signW / 2 - 12} y1="24" x2={signW / 2 - 12} y2="34" stroke="#8a6b45" strokeWidth="2.4" />
          <rect x={-signW / 2} y="0" width={signW} height="26" rx="5" fill="#fffdf4" stroke="#b4552d" strokeWidth="1.6" />
          <rect x={-signW / 2 + 3} y="3" width={signW - 6} height="20" rx="3.5" fill="none" stroke="#b4552d" strokeWidth="0.8" strokeDasharray="3 2.4" opacity="0.65" />
          <text textAnchor="middle" y="12" fontSize="9.5" fontWeight="800" fill="#b4552d" letterSpacing="0.4">
            BLOCK PARTY!
          </text>
          <text textAnchor="middle" y="21.5" fontSize="8" fontWeight="700" fill="#4a4234">
            {party.street}
          </text>
          <title>{`Block party on ${party.street} this week. Tap for the party wall.`}</title>
        </g>
      </a>
    </g>
  );
}

// The main road: one route through the whole village. Barstow in the
// west, up through the Farms, into Downtown, east along the top,
// down through the Suburbs and Lantern Lane, and south to the
// Harbour shore. Hand laid through the gaps between plot rows where
// the land allows, like a road that was there before the houses.
const MAIN_ROAD =
  "M 6 650 C 110 640, 210 656, 315 668 C 430 680, 530 664, 612 632 " +
  "C 688 602, 748 548, 756 472 C 762 414, 724 366, 672 332 " +
  "C 624 302, 606 258, 608 200 C 604 168, 598 140, 640 124 " +
  "C 720 108, 850 118, 950 132 C 1000 138, 1024 144, 1030 150 " +
  "C 1044 152, 1046 220, 1040 300 C 1036 360, 1032 420, 1030 470 " +
  "C 1028 545, 1020 625, 1010 724";
const OVERLOOK_SPUR =
  "M 608 200 C 540 168, 460 148, 388 138 C 320 128, 240 122, 168 120";
const BOARDWALK = "M 836 742 C 920 730, 1010 746, 1096 736 C 1130 732, 1158 736, 1176 728";

// The river: off the Overlook hills, down the west corridor, east
// along the mid band, then south through the open land to the bay.
const RIVER =
  "M 314 40 C 306 140, 316 240, 314 330 C 313 400, 330 448, 400 456 " +
  "C 500 466, 620 458, 700 470 C 745 478, 752 560, 762 640 " +
  "C 768 695, 782 730, 796 752";
// ============================================================
// THE MAP, SEWN. The whole village wears the appliqué
// treatment: three layers over the flat vector shapes.
//   1. Felt grain: fiber speckle (the feltGrainDark and
//      feltGrainLight filters in defs) laid over every zone's
//      ground and over all the water, bay and river alike.
//   2. Stitched seams: dashed thread binding the whole
//      shoreline (a cream stitch on the water side, a
//      charcoal stitch on the land side), down the center of
//      every street and the boardwalk, and just inside every
//      zone border, echoing the dashed stitch ring on the
//      logo.
//   3. Hand-cut edge: the shore walked point by point with a
//      hand jitter of a few units, so no stretch of coast
//      runs true and the water's edge looks cut from cloth.
// The river keeps its drawn line: it is a stroked ribbon, not
// a cut edge, and jittering its centerline would wander it
// into the plots it passes. Its banks take the grain instead.
// ============================================================

// The shore walked point by point with a hand jitter of a few
// units, so no stretch runs true. Smoothed by the same curve
// helper the streets use.
const SHORE_PTS = [
  [1187, 428], [1181, 478], [1185, 528], [1180, 578], [1184, 628],
  [1181, 678], [1187, 714], [1184, 738], [1173, 752], [1148, 746],
  [1136, 753], [1090, 744], [1041, 743], [995, 750], [941, 755],
  [905, 749], [853, 753], [833, 746], [820, 750], [806, 751],
  [793, 765],
];
const SHORE = smoothOpen(SHORE_PTS);
// The bay and the east coast, drawn on the cut edge: one water
// shape, a shore that curves along the bottom of the Harbour
// and a coast running up the east edge of the map, so the
// village ends in water like a real place.
const WATER =
  "M 1200 428 L 1187 428" +
  SHORE.slice(SHORE.indexOf(" C")) +
  " L 786 800 L 1200 800 Z";

// Patchwork fields for the Farms, clipped inside the farms blob.
const FARM_FIELDS = [
  { d: "M338 500 L472 494 L478 578 L344 584 Z", fill: "#e8ebc2" },
  { d: "M472 494 L612 498 L606 580 L478 578 Z", fill: "#dfe3b2" },
  { d: "M344 584 L478 578 L482 656 L350 660 Z", fill: "#e2d9ae" },
  { d: "M478 578 L606 580 L600 658 L482 656 Z", fill: "#e6eac4" },
  { d: "M350 660 L482 656 L486 732 L356 734 Z", fill: "#dde2b4" },
  { d: "M482 656 L600 658 L596 730 L486 732 Z", fill: "#eaecca" },
];

const TREE_GREENS = ["#6f9e5f", "#7fae6d", "#5d8f57", "#8fbf7f"];

// Static terrain, built once from the plot layout: zone shapes,
// water, fields, tree masses, streets, set dressing. Everything here
// is decoration under the plots; nothing in it changes with state.
function buildTerrain(plots) {
  const byZone = {};
  for (const p of plots) (byZone[p.zoneId] = byZone[p.zoneId] || []).push(p);

  // Streets from the data: one lane per street name per zone.
  const streetGroups = new Map();
  for (const p of plots) {
    const key = `${p.zoneId}|${p.street}`;
    if (!streetGroups.has(key)) streetGroups.set(key, []);
    streetGroups.get(key).push(p);
  }
  const streets = [];
  for (const [key, group] of streetGroups) {
    const d = streetPath(group);
    if (d) streets.push({ key, d, zoneId: key.split("|")[0] });
  }

  // Pinewood tree mass: seeded scatter inside the forest shape,
  // kept out of the clearings where plots sit.
  const forestPlots = byZone.forest || [];
  const rand = mulberry32(7701);
  let pinesA = "";
  let pinesB = "";
  let placed = 0;
  for (let i = 0; i < 220 && placed < 110; i++) {
    const x = 58 + rand() * 234;
    const y = 240 + rand() * 260;
    const e = ((x - 175) / 146) ** 2 + ((y - 370) / 164) ** 2;
    if (e > 0.92) continue;
    if (forestPlots.some((p) => Math.hypot(p.x - x, p.y - y) < 17)) continue;
    if (placed % 2 === 0) pinesA += pinePath(x, y, 0.8 + rand() * 0.6);
    else pinesB += pinePath(x, y, 0.8 + rand() * 0.6);
    placed++;
  }

  // Round trees for farms corners, the hill, and suburb lawns.
  const roundTrees = (zoneId, count, seed, rMin, rMax) => {
    const zp = byZone[zoneId] || [];
    const z = ZONES.find((zz) => zz.id === zoneId);
    const r2 = mulberry32(seed);
    let d = "";
    let n = 0;
    for (let i = 0; i < count * 4 && n < count; i++) {
      const x = z.region.x + 8 + r2() * (z.region.w - 16);
      const y = z.region.y + 8 + r2() * (z.region.h - 16);
      if (zp.some((p) => Math.hypot(p.x - x, p.y - y) < 16)) continue;
      d += circlePath(x, y, rMin + r2() * (rMax - rMin));
      n++;
    }
    return d;
  };

  // Lanterns hang along Lantern Lane itself: a warm dot just off
  // each plot on that street.
  const lanternPlots = (byZone.lantern || []).filter((p) => p.street === "Lantern Lane");
  const lanterns = lanternPlots.map((p) => ({ x: p.x + 11, y: p.y - 11 }));

  // Barstow scrub: tiny dry dots scattered over the flats.
  const r3 = mulberry32(5150);
  let scrub = "";
  for (let i = 0; i < 20; i++) {
    const x = 56 + r3() * 224;
    const y = 572 + r3() * 156;
    if ((byZone.barstow || []).some((p) => Math.hypot(p.x - x, p.y - y) < 14)) continue;
    scrub += circlePath(x, y, 1.8 + r3() * 1.1);
  }

  return {
    streets,
    pinesA,
    pinesB,
    lanterns,
    scrub,
    farmTrees: roundTrees("farms", 12, 331, 4, 6.5),
    hillTrees: roundTrees("overlook", 7, 332, 3.5, 5.5),
    lawnTrees: roundTrees("suburbs", 12, 333, 3.5, 6),
  };
}

// Long prestige names split across two lines at wide zoom, so a
// label like The Castle on the Hill fits in half the width.
function splitLabel(name) {
  if (name.length <= 16) return [name];
  const words = name.split(" ");
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const score = Math.abs(a.length - b.length);
    if (!best || score < best.score) best = { lines: [a, b], score };
  }
  return best.lines;
}

// Prestige name labels: at wide zoom a label shows only if a spot
// around its marker is free of zone titles and other labels, and
// mostly clear of other plots. Candidates are tried above, below,
// right, left of the marker; hard clashes (titles, chosen labels,
// off map) disqualify, plot overlaps cost. A label with no decent
// spot waits for zoom or select.
function placePrestigeLabels(plots) {
  const titleBoxes = ZONES.map((z) => {
    const t = ZONE_TITLES[z.id];
    const w = z.name.length * 9.2 + 28;
    if (t.rotate) return { x: t.x - 13, y: t.y - w / 2, w: 26, h: w };
    return { x: t.x - w / 2, y: t.y - 14, w, h: 28 };
  });
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const placed = [];
  const result = {};
  for (const plot of plots.filter((p) => p.prestige)) {
    const lines = splitLabel(plot.prestige);
    const w = Math.max(...lines.map((l) => l.length)) * 6.4 + 12;
    const h = lines.length === 2 ? 27 : 15;
    const candidates = [
      { cx: plot.x, cy: plot.y - (h / 2 + 20) },
      { cx: plot.x, cy: plot.y + (h / 2 + 22) },
      { cx: plot.x + (w / 2 + 22), cy: plot.y },
      { cx: plot.x - (w / 2 + 22), cy: plot.y },
    ];
    let best = null;
    for (const c of candidates) {
      const box = { x: c.cx - w / 2, y: c.cy - h / 2, w, h };
      if (box.x < 4 || box.x + box.w > 1196 || box.y < 4 || box.y + box.h > 796) continue;
      if (titleBoxes.some((t) => overlap(box, t))) continue;
      if (placed.some((t) => overlap(box, t))) continue;
      let cost = 0;
      for (const p of plots) {
        if (p.id === plot.id) continue;
        const r = p.prestige ? 17 : 13;
        const nx = Math.max(box.x, Math.min(p.x, box.x + box.w));
        const ny = Math.max(box.y, Math.min(p.y, box.y + box.h));
        if (Math.hypot(p.x - nx, p.y - ny) < r) cost += 10;
      }
      if (!best || cost < best.cost) best = { cx: c.cx, cy: c.cy, cost };
    }
    if (best && best.cost <= 30) {
      result[plot.id] = { cx: best.cx, cy: best.cy, lines, wide: true };
      placed.push({ x: best.cx - w / 2, y: best.cy - h / 2, w, h });
    } else {
      result[plot.id] = { cx: plot.x, cy: plot.y + 34, lines, wide: false };
    }
  }
  return result;
}

// Signs at street level. A dense street cannot carry a full board
// over every face, so only a few boards open at once: the selected
// resident's, the hovered resident's, and up to AMBIENT_BOARDS
// nearest neighbors whose boards win a clear spot. Everyone else
// with a message gets a small stub, a short pill with a quote mark
// and the first few words, on a three level stagger. A stub is
// a peek: tapping it (or the face) selects the resident, which
// opens the full board and the card. An open board wraps its words
// over at most two lines and never cuts a word in half; the whole
// message always lives on the resident's card.
const AMBIENT_BOARDS = 3;
const SIGN_CHAR_W = 6.1; // per character at font size 10
const SIGN_MAX_W = 248;
const STUB_CHAR_W = 4.6; // per character at font size 8.5

function wrapSignLines(message, firstName) {
  const words = String(message || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const full = words.join(" ");
  if (full.length <= 30) return [full];
  const maxChars = Math.floor((SIGN_MAX_W - 20) / SIGN_CHAR_W);
  const wrap = (perLine) => {
    const lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? line + " " + w : w;
      if (line && next.length > perLine) {
        lines.push(line);
        line = w;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  };
  const longest = Math.max(...words.map((w) => w.length));
  let lines = wrap(Math.min(maxChars, Math.max(20, Math.ceil(full.length / 2), longest)));
  if (lines.length > 2) lines = wrap(maxChars);
  if (lines.length > 2) {
    // Too long even for a wide board. Keep whole words on line two
    // and close with the resident's name, never a cut word.
    const first = lines[0];
    const used = first.split(" ").length;
    let second = "";
    for (const w of words.slice(used)) {
      const cand = second ? second + " " + w : w;
      if ((cand + " · " + firstName).length <= maxChars) second = cand;
      else break;
    }
    lines = second ? [first, second + " · " + firstName] : [first, firstName];
  }
  return lines;
}

function boardDims(lines) {
  const longest = Math.max(...lines.map((l) => l.length));
  return {
    w: Math.min(300, Math.max(46, longest * SIGN_CHAR_W + 20)),
    h: lines.length * 13 + 11,
  };
}

function stubTextFor(message) {
  const words = String(message || "").trim().split(/\s+/).filter(Boolean);
  let t = "";
  for (const w of words.slice(0, 3)) {
    const next = t ? t + " " + w : w;
    if (next.length > 16) break;
    t = next;
  }
  return t;
}
function stubWidth(label) {
  return Math.max(20, label.length * STUB_CHAR_W + 11);
}

// A full sign board: post up from the face, words wrapped over one
// or two lines. Level staggers neighboring boards.
function SignBoard({ lines, w, h, level = 0, faceR = 16 }) {
  const bottom = -(faceR + 6 + level * 52);
  const top = bottom - h;
  const firstBase = top + (h - (lines.length - 1) * 13) / 2 + 3.5;
  return (
    <g>
      <rect x="-1.5" y={bottom} width="3" height={-faceR + 2 - bottom} fill="#7a5230" />
      <rect x={-w / 2} y={top} width={w} height={h} rx="4" fill="#fdf6e3" stroke="#7a5230" strokeWidth="1.4" />
      <text x="0" y={firstBase} textAnchor="middle" fontSize="10" fill="#3a2a20">
        {lines.map((line, i) => (
          <tspan key={i} x="0" dy={i === 0 ? 0 : 13}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

// A collapsed sign stub: a small pill on a short post, quote mark
// first, then the opening words. Tapping it selects the resident.
function SignStub({ label, w, level = 0, faceR = 16 }) {
  const bottom = -(faceR + 4 + level * 21);
  const top = bottom - 15;
  return (
    <g>
      <rect x="-1" y={bottom} width="2" height={-faceR + 1 - bottom} fill="#7a5230" />
      <rect x={-w / 2} y={top} width={w} height="15" rx="7.5" fill="#fdf6e3" stroke="#7a5230" strokeWidth="1.1" />
      <text x="0" y={top + 11} textAnchor="middle" fontSize="8.5" fill="#3a2a20">
        {label}
      </text>
    </g>
  );
}

// Sign placement at street level. Forced boards (selected, near,
// hovered) place first and always show. Ambient boards go to the
// nearest remaining sign holders in view, up to AMBIENT_BOARDS, and
// only where a board fits without hitting another board or stub.
// Stubs fill the rest, three levels, same rule. Placement prefers the
// level that covers the fewest other faces. A sign with no clear
// spot at either level stays down; its words still live on the
// resident's card, the Directory, and the deed.
function placeSigns(plots, residentByPlot, focus) {
  const { selectedPlotId, nearPlotId, hoverPlotId, anchor, viewport } = focus;
  const placed = [];
  // At street level a prestige name sits under its marker; keep
  // signs out of that spot.
  for (const plot of plots) {
    if (!plot.prestige) continue;
    const lines = splitLabel(plot.prestige);
    const w = Math.max(...lines.map((l) => l.length)) * 6.4 + 12;
    const cy = plot.y + 16 + 12 + (lines.length === 2 ? 7 : 0);
    placed.push({ x: plot.x - w / 2, y: cy - (lines.length === 2 ? 13 : 7), w, h: lines.length === 2 ? 27 : 15 });
  }
  const result = {};
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const faceCost = (box, selfId) => {
    let cost = 0;
    for (const p of plots) {
      if (p.id === selfId) continue;
      const nx = Math.max(box.x, Math.min(p.x, box.x + box.w));
      const ny = Math.max(box.y, Math.min(p.y, box.y + box.h));
      if (Math.hypot(p.x - nx, p.y - ny) < 14) cost++;
    }
    return cost;
  };
  const pickLevel = (plot, makeBox, forced, levels = [0, 1]) => {
    let best = null;
    for (const level of levels) {
      const box = makeBox(level);
      const cand = { level, box, hard: placed.some((b) => overlap(box, b)), cost: faceCost(box, plot.id) };
      if (!best || (best.hard && !cand.hard) || (best.hard === cand.hard && cand.cost < best.cost)) best = cand;
    }
    if (best.hard && !forced) return null;
    placed.push(best.box);
    return best.level;
  };
  const boardBox = (plot, w, h, level) => {
    const bottom = plot.y - 16 - 6 - level * 52;
    return { x: plot.x - w / 2, y: bottom - h, w, h };
  };
  const stubBox = (plot, w, level) => {
    const bottom = plot.y - 16 - 4 - level * 21;
    return { x: plot.x - w / 2, y: bottom - 15, w, h: 15 };
  };
  const signHolders = plots.filter((plot) => {
    const r = residentByPlot[plot.id];
    return r && r.hasSign && r.globalMessage;
  });
  const placeBoard = (plot, forced) => {
    const resident = residentByPlot[plot.id];
    const lines = wrapSignLines(resident.globalMessage, (resident.name || "").split(" ")[0] || "Resident");
    const { w, h } = boardDims(lines);
    const level = pickLevel(plot, (lv) => boardBox(plot, w, h, lv), forced);
    if (level === null) return false;
    result[plot.id] = { kind: "board", level, lines, w, h };
    return true;
  };

  const forcedIds = [...new Set([selectedPlotId, nearPlotId, hoverPlotId].filter(Boolean))];
  for (const id of forcedIds) {
    const plot = plots.find((p) => p.id === id);
    if (plot && residentByPlot[id]?.hasSign && residentByPlot[id]?.globalMessage) placeBoard(plot, true);
  }

  const inView = (p) => p.x >= viewport.x0 && p.x <= viewport.x1 && p.y >= viewport.y0 && p.y <= viewport.y1;
  const ambient = signHolders
    .filter((p) => !result[p.id] && !forcedIds.includes(p.id) && inView(p))
    .sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y));
  let boards = 0;
  for (const plot of ambient) {
    if (boards >= AMBIENT_BOARDS) break;
    if (placeBoard(plot, false)) boards++;
  }

  for (const plot of signHolders) {
    if (result[plot.id]) continue;
    const stubText = stubTextFor(residentByPlot[plot.id].globalMessage);
    const label = stubText ? "“ " + stubText : "“";
    const w = stubWidth(label);
    // Stubs get a third, higher level: they are small, and a tall
    // post beats no sign at all on a crowded street.
    const level = pickLevel(plot, (lv) => stubBox(plot, w, lv), false, [0, 1, 2]);
    if (level !== null) result[plot.id] = { kind: "stub", level, label, w };
  }
  return result;
}

// One felt boat: rust hull, cream sail, the shape the harbour
// dressing has always used. The ambient layer sets it drifting.
function FeltBoat({ scale = 1 }) {
  return (
    <g transform={`scale(${scale})`}>
      <path d="M -9 0 L 9 0 L 6 5 L -6 5 Z" fill="#b4552d" />
      <line x1="0" y1="0" x2="0" y2="-13" stroke="#7a5230" strokeWidth="1.4" />
      <path d="M 0 -13 L 8 -1 L 0 -1 Z" fill="#fffdf4" stroke="#d8c9a3" strokeWidth="0.6" />
    </g>
  );
}

// One soft cloud: overlapping cream ellipses, no blur filter, so it
// costs nothing to move. The ambient layer drifts it on CSS.
function CloudPuff() {
  return (
    <g fill="#fffdf6">
      <ellipse cx="0" cy="0" rx="48" ry="14" />
      <ellipse cx="36" cy="4" rx="36" ry="11" />
      <ellipse cx="-38" cy="5" rx="32" ry="10" />
      <ellipse cx="4" cy="-9" rx="30" ry="11" />
    </g>
  );
}

// One felt face marker: the resident's real puppet face, round
// cropped, with a thin ring. Drawn at unit size and scaled, so the
// same clip works at every zoom.
function FaceMarker({ src, ring, ringWidth = 1.4 }) {
  return (
    <g>
      <circle r="10.9" fill="#fff8ea" />
      <image
        href={src}
        x="-10.2"
        y="-10.2"
        width="20.4"
        height="20.4"
        clipPath="url(#faceClip)"
        preserveAspectRatio="xMidYMid slice"
      />
      <circle r="10.2" fill="none" stroke={ring} strokeWidth={ringWidth} />
    </g>
  );
}

// Every write to the view goes through here. Zoom stays in its
// range, pan keeps a slice of the village in frame at all times
// (a hard fling can no longer throw the whole map into empty
// cream and lose it), and a view that ever came out non-finite,
// from a zero-size rect or a bad gesture, resets to the whole
// village instead of poisoning every later frame.
const VIEW_W = 1200;
const VIEW_H = 800;
const KEEP_X = 240;
const KEEP_Y = 160;
function clampView(v) {
  if (!v || !Number.isFinite(v.k) || !Number.isFinite(v.x) || !Number.isFinite(v.y)) {
    return { k: 1, x: 0, y: 0 };
  }
  const k = Math.min(4.5, Math.max(0.9, v.k));
  return {
    k,
    x: Math.min(VIEW_W - KEEP_X, Math.max(KEEP_X - VIEW_W * k, v.x)),
    y: Math.min(VIEW_H - KEEP_Y, Math.max(KEEP_Y - VIEW_H * k, v.y)),
  };
}

export default function VillageMap({ plots, residentByPlot, selectedPlotId, nearPlotId, onSelectPlot, focusZoneId, focusPlot = null, holdByPlot = {}, giftByPlot = {}, partyByBlock = {} }) {
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [hoverPlotId, setHoverPlotId] = useState(null);
  const drag = useRef(null);
  const svgRef = useRef(null);

  const terrain = useMemo(() => buildTerrain(plots), [plots]);
  // Sign placement keys off the selected plot when there is one,
  // else the view center, quantized so small pans do not reshuffle
  // which boards are open.
  const selectedPlotObj = plots.find((p) => p.id === selectedPlotId) || null;
  const anchorX = selectedPlotObj ? selectedPlotObj.x : Math.round(((600 - view.x) / view.k) / 80) * 80;
  const anchorY = selectedPlotObj ? selectedPlotObj.y : Math.round(((400 - view.y) / view.k) / 80) * 80;
  const vpX0 = Math.floor(((0 - view.x) / view.k - 160) / 80) * 80;
  const vpY0 = Math.floor(((0 - view.y) / view.k - 160) / 80) * 80;
  const vpX1 = Math.ceil(((1200 - view.x) / view.k + 160) / 80) * 80;
  const vpY1 = Math.ceil(((800 - view.y) / view.k + 160) / 80) * 80;
  const signPlace = useMemo(
    () =>
      placeSigns(plots, residentByPlot, {
        selectedPlotId,
        nearPlotId,
        hoverPlotId,
        anchor: { x: anchorX, y: anchorY },
        viewport: { x0: vpX0, y0: vpY0, x1: vpX1, y1: vpY1 },
      }),
    [plots, residentByPlot, selectedPlotId, nearPlotId, hoverPlotId, anchorX, anchorY, vpX0, vpY0, vpX1, vpY1]
  );
  const prestigeLabels = useMemo(() => placePrestigeLabels(plots), [plots]);
  // Party dressing geometry: for each block with a live
  // party, the binned street points its bunting hangs along.
  // Ended parties dress nothing: the week is over and the
  // street goes back to being a street, lazily, by the phase
  // the register already computed.
  const partyDressing = useMemo(() => {
    const out = [];
    for (const block of BLOCKS) {
      const party = partyByBlock[block.id];
      if (!party || party.phase !== "live") continue;
      const group = plots.filter((p) => block.plotIds.includes(p.id));
      const pts = blockStreetPoints(group);
      if (pts.length >= 2) out.push({ party, pts });
    }
    return out;
  }, [plots, partyByBlock]);
  const faceByResident = useMemo(() => {
    const plotById = Object.fromEntries(plots.map((p) => [p.id, p]));
    const residents = plots.map((p) => residentByPlot[p.id]).filter(Boolean);
    return assignFaces(residents, plotById);
  }, [plots, residentByPlot]);

  // Ambient life anchors. The lighthouse beam turns around the
  // Lighthouse Point plot itself, so it follows the data. Smoke
  // rises over a handful of claimed homes: every sixth resident,
  // capped at five chimneys, steady across renders.
  const lighthouse = plots.find((p) => p.prestige === "Lighthouse Point") || null;
  const smokeSpots = useMemo(() => {
    const claimed = plots.filter((p) => residentByPlot[p.id]);
    const spots = [];
    for (let i = 2; i < claimed.length && spots.length < 5; i += 6) {
      const p = claimed[i];
      spots.push({ id: p.id, x: p.x - 7, y: p.y - 12 });
    }
    return spots;
  }, [plots, residentByPlot]);

  const zoomAt = (factor, cx = 600, cy = 400) => {
    setView((v) => {
      const k = Math.min(4.5, Math.max(0.9, v.k * factor));
      const ratio = k / v.k;
      return clampView({ k, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio });
    });
  };

  const flyToZone = (zoneId) => {
    const z = zoneById(zoneId);
    if (!z) return;
    const cx = z.region.x + z.region.w / 2;
    const cy = z.region.y + z.region.h / 2;
    const k = 2.1;
    setView(clampView({ k, x: 600 - cx * k, y: 400 - cy * k }));
  };

  // Fly-to requests from the parent (the Messages rotation address
  // tap): center the view on the one plot at street zoom, with the
  // same centering math as flyToZone. The nonce is the trigger: a
  // request whose nonce was already answered is ignored, so repeat
  // taps on the same address fly again and plain re-renders never do.
  const answeredFocusNonce = useRef(0);
  useEffect(() => {
    if (!focusPlot || focusPlot.nonce === answeredFocusNonce.current) return;
    answeredFocusNonce.current = focusPlot.nonce;
    const plot = plots.find((p) => p.id === focusPlot.plotId);
    if (!plot) return;
    const k = 2.6;
    setView(clampView({ k, x: 600 - plot.x * k, y: 400 - plot.y * k }));
  }, [focusPlot, plots]);

  if (focusZoneId) {
    // Focus requests arrive as a changing prop; applied on click in the
    // parent through key change, so nothing to do here.
  }

  const onWheel = (e) => {
    e.preventDefault();
    zoomAt(e.deltaY < 0 ? 1.12 : 0.89);
  };
  const onPointerDown = (e) => {
    drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
  };
  const onPointerMove = (e) => {
    // Snapshot the drag state NOW, in the event handler. The
    // setView updater below must never read drag.current: React
    // runs queued updaters during a later render, and by then
    // endDrag may have nulled the ref (finger lifted, pointer
    // cancelled), which threw "Cannot read properties of null
    // (reading 'x')" inside the updater and took the whole page
    // down. Numbers captured here cannot go stale in a way that
    // throws; at worst one last move lands after the drag ended.
    const d = drag.current;
    if (!d || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    // A zero-size rect (map mid-layout, or hidden) would turn
    // the scale below into Infinity and the new view into NaN,
    // which no later frame could recover from. Skip the move.
    if (!rect.width || !rect.height) return;
    const sx = 1200 / rect.width;
    const sy = 800 / rect.height;
    const nx = d.x + (e.clientX - d.px) * sx;
    const ny = d.y + (e.clientY - d.py) * sy;
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    setView((v) => clampView({ ...v, x: nx, y: ny }));
  };
  const endDrag = () => (drag.current = null);

  const streetZoom = view.k >= 2.4;
  const midZoom = view.k >= 1.7;
  const showSigns = streetZoom;
  const showPrices = streetZoom;
  const faceR = streetZoom ? 16 : midZoom ? 13 : 10.5;

  return (
    <div className="mapWrap">
      <div className="mapToolbar">
        <div className="zoneChips">
          {ZONES.map((z) => (
            <button key={z.id} type="button" className="chip" onClick={() => flyToZone(z.id)}>
              {z.name}
            </button>
          ))}
        </div>
        <div className="zoomBtns">
          <button type="button" onClick={() => zoomAt(1.3)} aria-label="Zoom in">+</button>
          <button type="button" onClick={() => zoomAt(0.77)} aria-label="Zoom out">-</button>
          <button type="button" onClick={() => setView({ k: 1, x: 0, y: 0 })}>Whole village</button>
        </div>
      </div>
      <svg
        ref={svgRef}
        viewBox="0 0 1200 800"
        className="villageSvg"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
        role="img"
        aria-label="Map of Feltville"
      >
        <defs>
          <clipPath id="faceClip">
            <circle r="10.2" />
          </clipPath>
          <clipPath id="ambientClip">
            <rect x="0" y="0" width="1200" height="800" />
          </clipPath>
          <clipPath id="farmsClip">
            <path d={blobPath(ZONE_BLOBS.farms)} />
          </clipPath>
          <linearGradient id="waterGrad" x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0" stopColor="#c6dfe4" />
            <stop offset="0.55" stopColor="#a5cbd8" />
            <stop offset="1" stopColor="#8fbecf" />
          </linearGradient>
          <linearGradient id="beamGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffe9a8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="barstowFade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#f3ecd9" />
            <stop offset="0.3" stopColor="#eed9b8" />
            <stop offset="1" stopColor="#eed9b8" />
          </linearGradient>
          <radialGradient id="vignette" cx="0.5" cy="0.44" r="0.78">
            <stop offset="0.62" stopColor="#5d4826" stopOpacity="0" />
            <stop offset="1" stopColor="#5d4826" stopOpacity="0.14" />
          </radialGradient>
          <radialGradient id="hillShade" cx="0.38" cy="0.3" r="0.85">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.32" />
            <stop offset="0.7" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <filter id="feltGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 0" />
          </filter>
          {/* Felt grain filters: fiber speckle, dark and light,
              masked to the shape they are laid over. One pair
              serves the whole map. */}
          <filter id="feltGrainDark" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 0" />
            <feComposite operator="in" in2="SourceAlpha" />
          </filter>
          <filter id="feltGrainLight" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="29" stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.9 0 0 0 0" />
            <feComposite operator="in" in2="SourceAlpha" />
          </filter>
        </defs>

        <rect x="0" y="0" width="1200" height="800" fill="#f1e8d2" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {/* The land: one soft sheet under everything. */}
          <rect x="14" y="14" width="1172" height="772" rx="56" fill="#f7f0dd" />
          <rect x="14" y="14" width="1172" height="772" rx="56" filter="url(#feltGrain)" opacity="0.05" pointerEvents="none" />

          {/* Zone ground: organic shapes, soft shadow first. */}
          {ZONES.map((z) => {
            const b = ZONE_BLOBS[z.id];
            const d = blobPath(b);
            return (
              <g key={z.id}>
                <path d={d} transform="translate(0 5)" fill="#d8c7a2" opacity="0.3" />
                <path d={d} fill={z.id === "barstow" ? "url(#barstowFade)" : ZONE_FILL[z.id]} stroke={ZONE_EDGE[z.id]} strokeWidth="1.2" strokeOpacity="0.6" />
              </g>
            );
          })}

          {/* The Overlooks are high ground: shade and contour rings. */}
          <path d={blobPath(ZONE_BLOBS.overlook)} fill="url(#hillShade)" />
          {[0.8, 0.58, 0.36].map((s) => (
            <path key={s} d={blobPath(ZONE_BLOBS.overlook, s)} fill="none" stroke="#c4b4cc" strokeWidth="1.3" opacity="0.5" />
          ))}

          {/* Farms patchwork, held inside the farms shape. */}
          <g clipPath="url(#farmsClip)">
            {FARM_FIELDS.map((f, i) => (
              <path key={i} d={f.d} fill={f.fill} stroke="#d3d8b2" strokeWidth="1" />
            ))}
          </g>

          {/* Downtown plaza and its fountain. */}
          <rect x="545" y="245" width="110" height="84" rx="12" fill="#f4ead0" opacity="0.85" stroke="#e0d0a8" strokeWidth="0.8" />
          <circle cx="600" cy="287" r="7" fill="#a9ccd6" stroke="#fffdf4" strokeWidth="1.5" />
          <circle cx="600" cy="287" r="3" fill="#8fbecf" />

          {/* Water: the bay, the coast, and the river over the
              land. The bay wears its hand-cut edge; the old flat
              shore highlight strokes are gone, replaced by the
              stitched seam binding in the sewn overlay below. */}
          <path d={WATER} fill="url(#waterGrad)" />
          <path d={RIVER} fill="none" stroke="#9ec4d2" strokeWidth="13" strokeLinecap="round" />
          <path d={RIVER} fill="none" stroke="#b7d7df" strokeWidth="8.5" strokeLinecap="round" />

          {/* Streets from the data, then the main road over them. */}
          {streetZoom
            ? terrain.streets.map((s) => (
                <path key={`c-${s.key}`} d={s.d} fill="none" stroke="#d8c9a3" strokeWidth="10.5" strokeLinecap="round" opacity="0.9" />
              ))
            : null}
          {terrain.streets.map((s) => (
            <path
              key={s.key}
              d={s.d}
              fill="none"
              stroke="#f8f1de"
              strokeWidth="7.5"
              strokeLinecap="round"
              opacity="0.75"
              strokeDasharray={s.zoneId === "barstow" ? "1 7" : undefined}
            />
          ))}
          <path d={OVERLOOK_SPUR} fill="none" stroke="#d8c9a3" strokeWidth="9" strokeLinecap="round" opacity="0.8" />
          <path d={OVERLOOK_SPUR} fill="none" stroke="#f8f1de" strokeWidth="6" strokeLinecap="round" opacity="0.8" />
          <path d={MAIN_ROAD} fill="none" stroke="#d3bf96" strokeWidth="13" strokeLinecap="round" />
          <path d={MAIN_ROAD} fill="none" stroke="#f9f2df" strokeWidth="10" strokeLinecap="round" />
          {streetZoom ? (
            <path d={MAIN_ROAD} fill="none" stroke="#e7d6ab" strokeWidth="1.6" strokeDasharray="10 8" strokeLinecap="round" />
          ) : null}
          <path d={BOARDWALK} fill="none" stroke="#dcbc8d" strokeWidth="5" strokeLinecap="round" opacity="0.95" />

          {/* The sewn overlay: grain and thread over the whole
              terrain. Grain first (the bay, the river, then
              every zone's ground), then the seams: the seam
              binding along the whole shore, a stitch just
              inside every zone border, and thread down the
              center of every street and the boardwalk.
              Decoration only: never takes a click, sits under
              the set dressing, titles, tiles, faces, and signs. */}
          <g className="feltSewn" pointerEvents="none" aria-hidden="true">
            <path d={WATER} filter="url(#feltGrainDark)" opacity="0.13" />
            <path d={WATER} filter="url(#feltGrainLight)" opacity="0.1" />
            <path
              d={RIVER}
              fill="none"
              stroke="#000000"
              strokeWidth="13"
              strokeLinecap="round"
              filter="url(#feltGrainDark)"
              opacity="0.1"
            />
            <path
              d={RIVER}
              fill="none"
              stroke="#ffffff"
              strokeWidth="13"
              strokeLinecap="round"
              filter="url(#feltGrainLight)"
              opacity="0.08"
            />
            {ZONES.map((z) => (
              <g key={`grain-${z.id}`}>
                <path d={blobPath(ZONE_BLOBS[z.id])} filter="url(#feltGrainDark)" opacity="0.1" />
                <path d={blobPath(ZONE_BLOBS[z.id])} filter="url(#feltGrainLight)" opacity="0.08" />
              </g>
            ))}
            <path
              d={SHORE}
              transform="translate(4 4)"
              fill="none"
              stroke="#fff6e3"
              strokeWidth="2.2"
              strokeDasharray="7 5"
              opacity="0.9"
            />
            <path
              d={SHORE}
              transform="translate(-5 -5)"
              fill="none"
              stroke="#2e2620"
              strokeWidth="1.8"
              strokeDasharray="7 5"
              opacity="0.45"
            />
            {ZONES.map((z) => (
              <path
                key={`seam-${z.id}`}
                d={blobPath(ZONE_BLOBS[z.id], 0.965)}
                fill="none"
                stroke="#2e2620"
                strokeWidth="1.6"
                strokeDasharray="6 5"
                opacity="0.4"
              />
            ))}
            {terrain.streets.map((s) => (
              <path
                key={`stitch-${s.key}`}
                d={s.d}
                fill="none"
                stroke="#2e2620"
                strokeWidth="1.7"
                strokeDasharray="6 4.5"
                strokeLinecap="round"
                opacity="0.38"
              />
            ))}
            <path
              d={BOARDWALK}
              fill="none"
              stroke="#2e2620"
              strokeWidth="1.7"
              strokeDasharray="6 4.5"
              strokeLinecap="round"
              opacity="0.45"
            />
          </g>

          {/* Set dressing: forest mass, trees, scrub, lanterns.
              The boats live in the ambient layer below. */}
          <path d={terrain.pinesA} fill="#7fae6d" opacity="0.8" />
          <path d={terrain.pinesB} fill="#59854f" opacity="0.75" />
          <path d={terrain.farmTrees} fill="#8ab573" opacity="0.85" />
          <path d={terrain.hillTrees} fill="#7fae6d" opacity="0.8" />
          <path d={terrain.lawnTrees} fill="#8ab573" opacity="0.8" />
          <path d={terrain.scrub} fill="#cdb287" opacity="0.85" />
          {terrain.lanterns.map((l, i) => (
            <g key={i}>
              <circle cx={l.x} cy={l.y} r="6.5" fill="#f6b93b" opacity="0.3" />
              <circle cx={l.x} cy={l.y} r="2.8" fill="#f7c948" stroke="#d9932c" strokeWidth="0.8" />
            </g>
          ))}
          {/* Printed map finish: a soft vignette over the land. */}
          <rect x="0" y="0" width="1200" height="800" fill="url(#vignette)" pointerEvents="none" />

          {/* Ambient life, Map Iteration 1: the village breathes a
              little. A slow lighthouse beam, boats drifting the bay,
              chimney smoke over a few claimed homes, soft cloud
              drifting over the land, and a flock that crosses now
              and then. Pure decoration: the layer never takes a
              click, sits under titles, tiles, and faces, animates
              transform and opacity only, and CSS hides it whole
              for reduced motion. */}
          <g className="ambientLayer" clipPath="url(#ambientClip)" pointerEvents="none" aria-hidden="true">
            {lighthouse ? (
              <g transform={`translate(${lighthouse.x} ${lighthouse.y})`}>
                <g opacity="0.5">
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0"
                    to="360"
                    dur="64s"
                    repeatCount="indefinite"
                  />
                  <path d="M 0 0 L 215 -42 L 215 42 Z" fill="url(#beamGrad)" />
                </g>
              </g>
            ) : null}

            <g transform="translate(880 778)">
              <g className="boatDriftA">
                <g className="boatBob">
                  <FeltBoat scale={0.9} />
                </g>
              </g>
            </g>
            <g transform="translate(1152 786)">
              <g className="boatDriftB">
                <g className="boatBob">
                  <FeltBoat scale={0.62} />
                </g>
              </g>
            </g>
            <g transform="translate(808 784)">
              <g className="boatDriftC">
                <g className="boatBob">
                  <FeltBoat scale={0.5} />
                </g>
              </g>
            </g>

            {smokeSpots.map((s) => (
              <g key={s.id} transform={`translate(${s.x} ${s.y})`}>
                {[0, 1, 2].map((i) => (
                  <circle
                    key={i}
                    className="smokePuff"
                    r={4.6 - i * 0.5}
                    fill="#fffaf0"
                    style={{ animationDelay: `${(i * 2.2).toFixed(1)}s` }}
                  />
                ))}
              </g>
            ))}

            <g transform="translate(300 74)" opacity="0.32">
              <g className="cloudDriftA">
                <CloudPuff />
              </g>
            </g>
            <g transform="translate(880 150)" opacity="0.24">
              <g className="cloudDriftB">
                <CloudPuff />
              </g>
            </g>
            <g transform="translate(520 330)" opacity="0.18">
              <g className="cloudDriftC">
                <CloudPuff />
              </g>
            </g>

            <g className="birdFlock">
              <g className="birdBob">
                {[
                  [0, 0],
                  [30, 12],
                  [58, 4],
                  [24, -14],
                  [54, -12],
                ].map(([bx, by], i) => (
                  <path
                    key={i}
                    transform={`translate(${bx} ${by})`}
                    d="M -6 0 Q -3 -3.5 0 0 Q 3 -3.5 6 0"
                    fill="none"
                    stroke="#6b5b3e"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity="0.6"
                  />
                ))}
              </g>
            </g>
          </g>

          {/* Zone titles in clear space, each on a soft pill. */}
          {ZONES.map((z) => {
            const t = ZONE_TITLES[z.id];
            const w = z.name.length * 9.2 + 28;
            return (
              <g
                key={z.id}
                transform={t.rotate ? `translate(${t.x} ${t.y}) rotate(${t.rotate})` : `translate(${t.x} ${t.y})`}
                pointerEvents="none"
              >
                <rect x={-w / 2} y={-13} width={w} height={26} rx={13} fill={t.water ? "#e6f2f2" : "#f7f1df"} opacity="0.88" />
                <text textAnchor="middle" dy="5.5" fontSize="15.5" fontWeight="700" fill="#4a4234" letterSpacing="0.4">
                  {z.name}
                </text>
              </g>
            );
          })}

          {/* Open plots: quiet tiles. Prices wait for street level. */}
          {plots.map((plot) => {
            if (residentByPlot[plot.id]) return null;
            const isSelected = plot.id === selectedPlotId;
            const isNear = plot.id === nearPlotId;
            if (plot.prestige) {
              const gift = giftByPlot[plot.id];
              return (
                <g key={plot.id} onClick={() => onSelectPlot(plot)} style={{ cursor: "pointer" }}>
                  <rect
                    x="-14"
                    y="-14"
                    width="28"
                    height="28"
                    rx="7"
                    transform={`translate(${plot.x} ${plot.y})`}
                    fill={isSelected ? "#c9a227" : "#f7e7bd"}
                    stroke={isNear ? "#b4552d" : "#c9a227"}
                    strokeWidth={isSelected || isNear ? 3 : 2.2}
                  />
                  {!gift && (showPrices || isSelected) ? (
                    <text x={plot.x} y={plot.y + 4} textAnchor="middle" fontSize="10" fontWeight="700" fill={isSelected ? "#fff" : "#7a5b12"}>
                      ${plot.price}
                    </text>
                  ) : null}
                  {gift && streetZoom ? (
                    <text
                      x={plot.x}
                      y={plot.y + 24}
                      textAnchor="middle"
                      fontSize="8"
                      fontWeight="700"
                      letterSpacing="0.6"
                      fill="#7a5b12"
                      style={{ paintOrder: "stroke", stroke: "#fdf6dd", strokeWidth: 3 }}
                    >
                      GIFT
                    </text>
                  ) : null}
                  <title>
                    {gift
                      ? `${plot.prestige}, one of one, ${plot.number} ${plot.street}. Given as a gift, waiting for its person.`
                      : `${plot.prestige}, one of one, ${plot.number} ${plot.street}, $${plot.price}`}
                  </title>
                </g>
              );
            }
            const hold = holdByPlot[plot.id];
            const gift = giftByPlot[plot.id];
            return (
              <g key={plot.id} onClick={() => onSelectPlot(plot)} style={{ cursor: "pointer" }}>
                <rect
                  x={plot.x - 10}
                  y={plot.y - 10}
                  width="20"
                  height="20"
                  rx="5"
                  fill={isSelected ? "#b4552d" : gift ? "#c9a227" : hold ? "#b4552d" : ZONE_FILL[plot.zoneId]}
                  fillOpacity={isSelected ? 1 : gift ? 0.3 : hold ? 0.22 : 0.5}
                  stroke={isNear ? "#b4552d" : isSelected ? "#b4552d" : gift ? "#c9a227" : hold ? "#b4552d" : "#b3a284"}
                  strokeWidth={isSelected || isNear ? 2.4 : 1.1}
                  strokeDasharray={isSelected ? "" : "3.5 3"}
                />
                {!gift && (showPrices || isSelected) ? (
                  <text x={plot.x} y={plot.y + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={isSelected ? "#fff" : "#6b5b3e"}>
                    ${plot.price}
                  </text>
                ) : null}
                {gift && streetZoom ? (
                  <text
                    x={plot.x}
                    y={plot.y + 19}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="700"
                    letterSpacing="0.6"
                    fill="#7a5b12"
                    style={{ paintOrder: "stroke", stroke: "#fdf6dd", strokeWidth: 3 }}
                  >
                    GIFT
                  </text>
                ) : null}
                {!gift && hold && streetZoom ? (
                  <text
                    x={plot.x}
                    y={plot.y + 19}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="700"
                    letterSpacing="0.6"
                    fill="#b4552d"
                    style={{ paintOrder: "stroke", stroke: "#fdf6dd", strokeWidth: 3 }}
                  >
                    HELD
                  </text>
                ) : null}
                <title>
                  {gift
                    ? `A gift home, ${plot.number} ${plot.street}. It was given as a gift and is waiting for its person.`
                    : hold
                      ? `Held for the ${hold.crew_name} crew, ${plot.number} ${plot.street}, $${plot.price}. You need their invite link to claim it.`
                      : `Open home, ${plot.number} ${plot.street}, $${plot.price}`}
                </title>
              </g>
            );
          })}

          {/* Residents: real felt faces at every zoom. */}
          {plots.map((plot) => {
            const resident = residentByPlot[plot.id];
            if (!resident) return null;
            const isSelected = plot.id === selectedPlotId;
            const isNear = plot.id === nearPlotId;
            const src = resident.puppetImageUrl || FACES[faceByResident[resident.id] ?? 0];
            const sign = showSigns && resident.hasSign ? signPlace[plot.id] : null;
            return (
              <g
                key={plot.id}
                onClick={() => onSelectPlot(plot)}
                onMouseEnter={() => setHoverPlotId(plot.id)}
                onMouseLeave={() => setHoverPlotId((h) => (h === plot.id ? null : h))}
                style={{ cursor: "pointer" }}
              >
                {isNear || isSelected ? (
                  <circle cx={plot.x} cy={plot.y} r={faceR + 5} fill="none" stroke="#b4552d" strokeWidth="2.6" />
                ) : null}
                <g transform={`translate(${plot.x} ${plot.y}) scale(${faceR / 10.2})`}>
                  <FaceMarker
                    src={src}
                    ring={plot.prestige ? "#c9a227" : "#fff8ea"}
                    ringWidth={plot.prestige ? 2 : 1.4}
                  />
                </g>
                {sign ? (
                  <g transform={`translate(${plot.x} ${plot.y})`}>
                    {sign.kind === "board" ? (
                      <SignBoard lines={sign.lines} w={sign.w} h={sign.h} level={sign.level} faceR={faceR} />
                    ) : (
                      <SignStub label={sign.label} w={sign.w} level={sign.level} faceR={faceR} />
                    )}
                  </g>
                ) : null}
                <title>{`${resident.name}, ${plot.number} ${plot.street}`}</title>
              </g>
            );
          })}

          {/* Block party dressing: bunting and one party sign
              per celebrating street, street zoom only, drawn
              over the faces so the street reads dressed. It
              takes its week from the party register: when the
              phase turns ended, this renders nothing. */}
          {streetZoom
            ? partyDressing.map(({ party, pts }) => <PartyDressing key={party.id} party={party} pts={pts} />)
            : null}

          {/* Prestige names: placed to never collide at wide zoom. */}
          {plots.map((plot) => {
            if (!plot.prestige) return null;
            const label = prestigeLabels[plot.id];
            if (!label) return null;
            const isSelected = plot.id === selectedPlotId;
            const isNear = plot.id === nearPlotId;
            const show = midZoom || isSelected || isNear || label.wide;
            if (!show) return null;
            const pos =
              midZoom || isSelected || isNear
                ? { cx: plot.x, cy: plot.y + faceR + 12 + (label.lines.length === 2 ? 7 : 0), lines: label.lines }
                : label;
            return (
              <text
                key={plot.id}
                x={pos.cx}
                y={pos.cy - (pos.lines.length - 1) * 6.5 + 4}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="#7a5b12"
                pointerEvents="none"
                style={{ paintOrder: "stroke", stroke: "#fdf6dd", strokeWidth: 3.5 }}
              >
                {pos.lines.map((line, i) => (
                  <tspan key={i} x={pos.cx} dy={i === 0 ? 0 : 13}>
                    {line}
                  </tspan>
                ))}
              </text>
            );
          })}
        </g>

        {/* Compass rose: map chrome, fixed while the village moves. */}
        <g transform="translate(1156 48)" pointerEvents="none">
          <circle r="17" fill="#fffdf4" opacity="0.92" stroke="#cbbfa5" />
          <path d="M 0 -11 L 4.5 3 L 0 0.5 L -4.5 3 Z" fill="#b4552d" />
          <path d="M 0 11 L 3.5 -2 L 0 -0.5 L -3.5 -2 Z" fill="#8a7a5c" />
          <text y="-23" textAnchor="middle" fontSize="11" fontWeight="700" fill="#4a4234">
            N
          </text>
        </g>
      </svg>
      <p className="mapHint">
        Drag to wander. Zoom in close to see faces, signs, and prices. A small sign is a short peek: tap it to read the
        whole message and open the card. Pale dashed tiles are open homes. Gold tiles are Prestige homes. Rust tinted
        tiles are held for a crew, and need their invite link. Pale gold tiles with a gift tag are gift homes,
        waiting for their person.
      </p>
    </div>
  );
}
