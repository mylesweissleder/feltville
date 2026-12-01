"use client";

import { useRef, useState } from "react";
import { ZONES, zoneById } from "../lib/village";
import Puppet from "./Puppet";

const ZONE_FILL = {
  downtown: "#e8dcc3",
  suburbs: "#dce8cf",
  harbour: "#cfe4e6",
  lantern: "#f0dfba",
  overlook: "#ddd3e0",
  farms: "#e3e6c8",
  forest: "#cfe0cd",
  barstow: "#eed9b8",
};

// The one shared map. Pan by dragging, zoom with buttons, the wheel, or
// the zone chips. Zoomed out, residents render as felt head markers so
// the village stays legible. Zoomed in, full puppets appear, and at
// street level their signs render with their global messages.
export default function VillageMap({ plots, residentByPlot, selectedPlotId, nearPlotId, onSelectPlot, focusZoneId }) {
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef(null);
  const svgRef = useRef(null);

  const zoomAt = (factor, cx = 600, cy = 400) => {
    setView((v) => {
      const k = Math.min(4.5, Math.max(0.9, v.k * factor));
      const ratio = k / v.k;
      return { k, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });
  };

  const flyToZone = (zoneId) => {
    const z = zoneById(zoneId);
    if (!z) return;
    const cx = z.region.x + z.region.w / 2;
    const cy = z.region.y + z.region.h / 2;
    const k = 2.1;
    setView({ k, x: 600 - cx * k, y: 400 - cy * k });
  };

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
    if (!drag.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = 1200 / rect.width;
    const sy = 800 / rect.height;
    setView((v) => ({
      ...v,
      x: drag.current.x + (e.clientX - drag.current.px) * sx,
      y: drag.current.y + (e.clientY - drag.current.py) * sy,
    }));
  };
  const endDrag = () => (drag.current = null);

  const lod = view.k >= 1.7 ? "full" : "dots";
  const showSigns = view.k >= 2.4;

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
        onPointerLeave={endDrag}
        role="img"
        aria-label="Map of Feltville"
      >
        <rect x="0" y="0" width="1200" height="800" fill="#f3ecd9" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {ZONES.map((z) => (
            <g key={z.id}>
              <rect
                x={z.region.x - 14}
                y={z.region.y - 14}
                width={z.region.w + 28}
                height={z.region.h + 28}
                rx="26"
                fill={ZONE_FILL[z.id]}
                stroke="#cbbfa5"
                strokeWidth="1.5"
              />
              <text
                x={z.region.x + 6}
                y={z.region.y + 8}
                fontSize="17"
                fontWeight="600"
                fill="#4a4234"
                style={{ paintOrder: "stroke", stroke: "#f7f1df", strokeWidth: 4 }}
              >
                {z.name}
              </text>
            </g>
          ))}
          {plots.map((plot) => {
            const resident = residentByPlot[plot.id];
            const isSelected = plot.id === selectedPlotId;
            const isNear = plot.id === nearPlotId;
            // Prestige plots carry their name at every zoom, widest
            // included, ringed or stroked in gold.
            const prestigeLabel = plot.prestige ? (
              <text
                x={plot.x}
                y={plot.y + 30}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="#7a5b12"
                style={{ paintOrder: "stroke", stroke: "#fdf6dd", strokeWidth: 3.5 }}
              >
                {plot.prestige}
              </text>
            ) : null;
            if (resident) {
              return (
                <g key={plot.id} onClick={() => onSelectPlot(plot)} style={{ cursor: "pointer" }}>
                  {isNear ? <circle cx={plot.x} cy={plot.y} r="30" fill="none" stroke="#b4552d" strokeWidth="3" /> : null}
                  {plot.prestige ? (
                    <circle cx={plot.x} cy={plot.y - 8} r={lod === "full" ? 20 : 12} fill="none" stroke="#c9a227" strokeWidth="2.6" />
                  ) : null}
                  {lod === "full" ? (
                    <Puppet resident={resident} x={plot.x} y={plot.y} s={0.62} showSign={showSigns} />
                  ) : (
                    <circle cx={plot.x} cy={plot.y - 8} r={plot.prestige ? 9.5 : 7} fill={resident.felt} stroke={plot.prestige ? "#c9a227" : "#fff8ea"} strokeWidth={plot.prestige ? 2.2 : 1.6} />
                  )}
                  {prestigeLabel}
                  <title>{`${resident.name}, ${plot.number} ${plot.street}`}</title>
                </g>
              );
            }
            if (plot.prestige) {
              return (
                <g key={plot.id} onClick={() => onSelectPlot(plot)} style={{ cursor: "pointer" }}>
                  <rect
                    x={plot.x - 16}
                    y={plot.y - 16}
                    width="32"
                    height="32"
                    rx="7"
                    fill={isSelected ? "#c9a227" : "#f7e7bd"}
                    stroke={isNear ? "#b4552d" : "#c9a227"}
                    strokeWidth={isSelected || isNear ? 3 : 2.4}
                  />
                  <text x={plot.x} y={plot.y + 4.5} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={isSelected ? "#fff" : "#7a5b12"}>
                    ${plot.price}
                  </text>
                  {prestigeLabel}
                  <title>{`${plot.prestige}, one of one, ${plot.number} ${plot.street}, $${plot.price}`}</title>
                </g>
              );
            }
            return (
              <g key={plot.id} onClick={() => onSelectPlot(plot)} style={{ cursor: "pointer" }}>
                <rect
                  x={plot.x - 11}
                  y={plot.y - 11}
                  width="22"
                  height="22"
                  rx="5"
                  fill={isSelected ? "#b4552d" : "#fffdf4"}
                  stroke={isNear ? "#b4552d" : "#8a7a5c"}
                  strokeWidth={isSelected || isNear ? 2.6 : 1.4}
                  strokeDasharray={isSelected ? "" : "4 3"}
                />
                <text x={plot.x} y={plot.y + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={isSelected ? "#fff" : "#6b5b3e"}>
                  ${plot.price}
                </text>
                <title>{`Open plot, ${plot.number} ${plot.street}, $${plot.price}`}</title>
              </g>
            );
          })}
        </g>
      </svg>
      <p className="mapHint">
        Drag to wander. Zoom in to street level and the puppets get bigger, signs and all. Dashed squares are open plots, priced on the square.
      </p>
    </div>
  );
}
