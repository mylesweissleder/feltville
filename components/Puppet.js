// One felt puppet, drawn in SVG. Big head, sculpted hair mass, broad
// grin, one signature prop as a simple shape. When showSign is true and
// the resident carries a global message, the sign renders over the
// puppet: the sign is a core identity element, not decoration.
export default function Puppet({ resident, x, y, s = 1, showSign = false }) {
  const felt = resident.felt || "#c96f4a";
  const hair = resident.hairColor || "#3a2a20";
  const msg = resident.globalMessage || "";
  const signText = msg.length > 22 ? msg.slice(0, 21) + "…" : msg;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {showSign && msg ? (
        <g>
          <rect x="-3" y="-64" width="6" height="26" fill="#7a5230" />
          <rect x="-46" y="-92" width="92" height="30" rx="4" fill="#fdf6e3" stroke="#7a5230" strokeWidth="2" />
          <text x="0" y="-72" textAnchor="middle" fontSize="10.5" fill="#3a2a20" fontFamily="inherit">
            {signText}
          </text>
        </g>
      ) : null}
      {/* body */}
      <rect x="-13" y="-16" width="26" height="30" rx="9" fill={felt} opacity="0.92" />
      {/* head */}
      <circle cx="0" cy="-30" r="17" fill={felt} />
      {/* hair as one sculpted mass */}
      <path d={`M -17 -32 A 17 17 0 0 1 17 -32 L 17 -38 A 17 12 0 0 0 -17 -38 Z`} fill={hair} />
      {/* eyes and grin */}
      <circle cx="-6" cy="-30" r="2.1" fill="#26221e" />
      <circle cx="6" cy="-30" r="2.1" fill="#26221e" />
      <path d="M -6 -22 Q 0 -16 6 -22" stroke="#26221e" strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* stitched mouth seam */}
      <line x1="-1.5" y1="-19.5" x2="1.5" y2="-19.5" stroke="#26221e" strokeWidth="1" />
    </g>
  );
}
