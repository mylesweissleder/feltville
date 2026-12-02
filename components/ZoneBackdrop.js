// The homestead backdrop: what stands behind a puppet in its home
// scene, drawn from what is already true about the plot. Every
// layer derives from the zone alone (never from the person), so a
// Harbour home reads coastal and a Farms home reads fields whether
// the resident is founding cast or a claim that landed today.
//
// Pure SVG groups in the scene's 400x140 space, no hooks and no
// imports beyond React, so the same groups serve the resident card
// scene (components/PlotScene.js) and the per plot OG share image
// (app/p/[plotId]/opengraph-image.js), where the band is laid
// behind the puppet at card scale.
//
// Layers, back to front:
//   BackdropLayers  the zone's distant and middle ground
//   FenceLine       the fence the yard wears, one style per zone
//   LinePosts       two clothesline poles at the Stitches string's
//                   anchor points (11% and 89% of the scene width),
//                   so the guestbook line reads as strung between
//                   them where a home has stitches
//   StreetEdge      the street the home fronts: paved with a
//                   stitched center line, a boardwalk at the
//                   Harbour, a dirt track in the country zones

export function SceneFeltDefs() {
  return (
    <defs>
      {/* Felt grain filters, the map's recipe (feltGrainDark and
          feltGrainLight in VillageMap.js) under scene local ids, so
          the scene and the map never fight over one definition. */}
      <filter id="sceneFeltDark" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" stitchTiles="stitch" />
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 0" />
        <feComposite operator="in" in2="SourceAlpha" />
      </filter>
      <filter id="sceneFeltLight" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="29" stitchTiles="stitch" />
        <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.9 0 0 0 0" />
        <feComposite operator="in" in2="SourceAlpha" />
      </filter>
    </defs>
  );
}

const range = (from, to, step) => {
  const out = [];
  for (let x = from; x <= to; x += step) out.push(x);
  return out;
};

export function BackdropLayers({ zoneId }) {
  switch (zoneId) {
    case "harbour":
      return (
        <g>
          <circle cx="352" cy="26" r="24" fill="#f4cf6a" opacity="0.25" />
          <circle cx="352" cy="26" r="15" fill="#f4cf6a" opacity="0.85" />
          {/* The far shore of the bay, low across the left. */}
          <path d="M0 86 Q 70 60 150 80 L 214 94 V116 H0 Z" fill="#8fb0ba" opacity="0.45" />
          {/* Gulls, two pen strokes each. */}
          <g stroke="#2e2620" strokeWidth="1.6" fill="none" opacity="0.45" strokeLinecap="round">
            <path d="M104 30 Q 109 25 114 30 Q 119 25 124 30" />
            <path d="M168 20 Q 172 16 176 20 Q 180 16 184 20" />
          </g>
          {/* The water, two wave bands down to the boardwalk. */}
          <path d="M0 100 Q 25 92 50 100 T 100 100 T 150 100 T 200 100 T 250 100 T 300 100 T 350 100 T 400 100 V128 H0 Z" fill="#7fb3c8" opacity="0.75" />
          <path d="M0 114 Q 25 107 50 114 T 100 114 T 150 114 T 200 114 T 250 114 T 300 114 T 350 114 T 400 114 V128 H0 Z" fill="#5b8e99" opacity="0.8" />
          {/* Two small sailboats riding the bay. */}
          <g opacity="0.9">
            <path d="M246 108 L254 96 L254 108 Z" fill="#fff6e3" />
            <path d="M242 110 H258 L255 114 H245 Z" fill="#b4552d" />
            <path d="M306 112 L312 103 L312 112 Z" fill="#fff6e3" />
            <path d="M303 114 H315 L313 117 H305 Z" fill="#7a5230" />
          </g>
          {/* The lighthouse, standing on this shore. */}
          <rect x="30" y="58" width="10" height="42" fill="#fdf6e3" />
          <rect x="28" y="52" width="14" height="8" fill="#b4552d" />
          <rect x="28" y="70" width="14" height="8" fill="#b4552d" />
          <path d="M22 102 Q 35 96 48 102 L 50 106 H20 Z" fill="#9db8bf" opacity="0.8" />
        </g>
      );
    case "barstow":
      return (
        <g>
          <circle cx="46" cy="28" r="26" fill="#f4a950" opacity="0.22" />
          <circle cx="46" cy="28" r="17" fill="#f4a950" opacity="0.9" />
          {/* Mesas on the horizon, flat tops in soft rust. */}
          <path d="M196 108 L206 76 H286 L296 108 Z" fill="#c98a5a" opacity="0.5" />
          <path d="M282 108 L290 84 H362 L370 108 Z" fill="#bd7a4c" opacity="0.42" />
          <path d="M138 108 L144 90 H196 L202 108 Z" fill="#c98a5a" opacity="0.35" />
          {/* Dunes, two swells. */}
          <path d="M0 112 Q 90 96 200 108 T 400 104 V128 H0 Z" fill="#dfb877" opacity="0.8" />
          <path d="M0 122 Q 110 110 230 120 T 400 118 V130 H0 Z" fill="#d3a860" opacity="0.5" />
          {/* Cacti, rocks, and a tumbleweed. */}
          <path d="M268 92 v24 M268 100 l-9 -8 M268 104 l9 -9" stroke="#4f7d5a" strokeWidth="5" strokeLinecap="round" fill="none" />
          <path d="M330 100 v18 M330 106 l-7 -6 M330 109 l7 -7" stroke="#4f7d5a" strokeWidth="4" strokeLinecap="round" fill="none" />
          <ellipse cx="92" cy="120" rx="9" ry="4" fill="#a98a68" opacity="0.8" />
          <ellipse cx="152" cy="124" rx="6" ry="3" fill="#a98a68" opacity="0.7" />
          <g stroke="#b98d54" strokeWidth="1.4" fill="none" opacity="0.75">
            <circle cx="120" cy="106" r="7" />
            <path d="M114 102 Q 120 106 126 102 M114 110 Q 120 106 126 110" />
          </g>
        </g>
      );
    case "forest":
      return (
        <g>
          {/* Two treelines behind, soft with distance. */}
          <g fill="#4f7d5a" opacity="0.22">
            {range(6, 386, 24).map((x, i) => (
              <path key={x} d={`M${x} 112 L${x + 10} ${76 + (i % 3) * 5} L${x + 20} 112 Z`} />
            ))}
          </g>
          <g fill="#4f7d5a" opacity="0.32">
            {range(-4, 380, 34).map((x, i) => (
              <path key={x} d={`M${x} 114 L${x + 13} ${70 + (i % 2) * 6} L${x + 26} 114 Z`} />
            ))}
          </g>
          {/* The near pines at the edges of the clearing. */}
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
          {/* Bushes and one small mushroom by the path. */}
          <ellipse cx="118" cy="114" rx="15" ry="7" fill="#5d8a64" opacity="0.8" />
          <ellipse cx="282" cy="116" rx="12" ry="6" fill="#5d8a64" opacity="0.75" />
          <g>
            <rect x="71" y="118" width="3" height="5" fill="#fdf6e3" />
            <path d="M66 119 Q 72.5 112 79 119 Z" fill="#b4552d" />
          </g>
        </g>
      );
    case "lantern":
      return (
        <g>
          {/* Shopfronts across the back of the market street. */}
          <g opacity="0.4">
            <rect x="0" y="58" width="70" height="52" fill="#b98a5e" />
            <rect x="64" y="48" width="56" height="62" fill="#a87a52" />
            <rect x="116" y="62" width="64" height="48" fill="#b98a5e" />
            <rect x="176" y="52" width="52" height="58" fill="#a87a52" />
            <rect x="224" y="60" width="68" height="50" fill="#b98a5e" />
            <rect x="288" y="50" width="58" height="60" fill="#a87a52" />
            <rect x="342" y="58" width="58" height="52" fill="#b98a5e" />
          </g>
          <g fill="#f7d774" opacity="0.5">
            <rect x="14" y="70" width="7" height="9" />
            <rect x="82" y="62" width="7" height="9" />
            <rect x="136" y="74" width="7" height="9" />
            <rect x="192" y="66" width="7" height="9" />
            <rect x="246" y="72" width="7" height="9" />
            <rect x="308" y="64" width="7" height="9" />
            <rect x="362" y="70" width="7" height="9" />
          </g>
          {/* Striped awnings over three shop doors. */}
          <g opacity="0.9">
            {[
              [38, 96],
              [168, 96],
              [298, 96],
            ].map(([x, y]) => (
              <g key={x}>
                <path d={`M${x} ${y} H${x + 62} L${x + 56} ${y + 10} H${x + 6} Z`} fill="#b4552d" />
                <path d={`M${x + 12} ${y} H${x + 22} L${x + 19} ${y + 10} H${x + 15} Z`} fill="#fff6e3" />
                <path d={`M${x + 34} ${y} H${x + 44} L${x + 38} ${y + 10} H${x + 34} Z`} fill="#fff6e3" />
              </g>
            ))}
          </g>
          {/* The lantern string the lane is named for. */}
          <path d="M0 14 Q 200 44 400 12" stroke="#7a5230" strokeWidth="2" fill="none" opacity="0.6" />
          <g fill="#f7d774" opacity="0.65">
            <circle cx="52" cy="24" r="11" />
            <circle cx="196" cy="36" r="11" />
            <circle cx="344" cy="24" r="11" />
          </g>
          <g fill="#e8a33d">
            <circle cx="52" cy="24" r="6" />
            <circle cx="118" cy="32" r="6" />
            <circle cx="196" cy="36" r="6" />
            <circle cx="276" cy="32" r="6" />
            <circle cx="344" cy="24" r="6" />
          </g>
        </g>
      );
    case "farms":
      return (
        <g>
          {/* Rolling field bands in the distance. */}
          <path d="M0 74 Q 130 54 260 68 T 400 64 V104 H0 Z" fill="#a9bc7a" opacity="0.5" />
          <path d="M0 90 Q 150 76 280 86 T 400 84 V108 H0 Z" fill="#c2b280" opacity="0.45" />
          {/* A windmill, small and far. */}
          <g stroke="#8a7a5c" strokeWidth="2" opacity="0.8" strokeLinecap="round">
            <path d="M44 98 L52 60 L60 98" fill="none" />
            <path d="M52 56 L52 44 M52 56 L63 48 M52 56 L41 48 M52 56 L60 65 M52 56 L44 65" />
          </g>
          <circle cx="52" cy="56" r="2.6" fill="#8a7a5c" />
          {/* The crop rows, running to the track. */}
          <g stroke="#b7a86a" strokeWidth="3" opacity="0.8">
            <path d="M0 104 H400" />
            <path d="M0 112 H400" />
            <path d="M0 120 H400" />
          </g>
          {/* Hay bales in the near field. */}
          <g fill="#d9b45c" stroke="#b98d54" strokeWidth="1.4">
            <circle cx="118" cy="112" r="8" />
            <circle cx="150" cy="117" r="6" />
          </g>
          <circle cx="118" cy="112" r="3.6" fill="none" stroke="#b98d54" strokeWidth="1.2" />
          {/* The barn, and its silo. */}
          <rect x="372" y="54" width="14" height="42" fill="#cfc4ae" />
          <path d="M372 54 A 7 6 0 0 1 386 54 Z" fill="#b4552d" opacity="0.85" />
          <rect x="322" y="66" width="42" height="30" fill="#b4552d" />
          <path d="M318 68 L343 50 L368 68 Z" fill="#7a3a1e" />
          <rect x="338" y="80" width="11" height="16" fill="#fdf6e3" />
        </g>
      );
    case "downtown":
      return (
        <g>
          {/* The far skyline, a full width of soft towers. */}
          <g fill="#b3a58c" opacity="0.35">
            <rect x="0" y="38" width="34" height="74" />
            <rect x="38" y="24" width="26" height="88" />
            <rect x="96" y="44" width="30" height="68" />
            <rect x="150" y="30" width="24" height="82" />
            <rect x="206" y="48" width="32" height="64" />
            <rect x="262" y="26" width="26" height="86" />
            <rect x="316" y="42" width="30" height="70" />
            <rect x="372" y="34" width="28" height="78" />
          </g>
          {/* The near buildings at the edges of the plaza. */}
          <g fill="#c9b48c" opacity="0.85">
            <rect x="6" y="52" width="30" height="60" />
            <rect x="42" y="34" width="24" height="78" />
            <rect x="88" y="64" width="22" height="48" />
            <rect x="292" y="58" width="24" height="54" />
            <rect x="330" y="44" width="28" height="68" />
            <rect x="362" y="62" width="30" height="50" />
          </g>
          <g fill="#fdf6e3" opacity="0.9">
            <rect x="12" y="60" width="6" height="8" />
            <rect x="24" y="60" width="6" height="8" />
            <rect x="48" y="44" width="6" height="8" />
            <rect x="48" y="60" width="6" height="8" />
            <rect x="94" y="72" width="6" height="8" />
            <rect x="298" y="66" width="6" height="8" />
            <rect x="338" y="54" width="6" height="8" />
            <rect x="368" y="70" width="6" height="8" />
          </g>
          {/* Plaza lamps. */}
          <g>
            <rect x="149" y="84" width="3" height="28" fill="#4a4238" />
            <circle cx="150.5" cy="81" r="8" fill="#f7d774" opacity="0.35" />
            <circle cx="150.5" cy="81" r="4" fill="#f7d774" />
            <rect x="249" y="84" width="3" height="28" fill="#4a4238" />
            <circle cx="250.5" cy="81" r="8" fill="#f7d774" opacity="0.35" />
            <circle cx="250.5" cy="81" r="4" fill="#f7d774" />
          </g>
        </g>
      );
    case "overlook":
      return (
        <g>
          {/* Ridge behind ridge, and the dusk sun. */}
          <path d="M0 48 Q 120 26 240 42 T 400 38 V112 H0 Z" fill="#c9bccd" opacity="0.4" />
          <path d="M0 66 Q 110 40 220 58 T 400 52 V116 H0 Z" fill="#b7a8c4" opacity="0.55" />
          <circle cx="356" cy="26" r="13" fill="#f2b8c6" opacity="0.85" />
          <path d="M0 96 Q 130 74 260 90 T 400 86 V122 H0 Z" fill="#9a87ad" opacity="0.5" />
          {/* The village below, tiny roofs in the valley. */}
          <g fill="#8a76a0" opacity="0.6">
            <rect x="284" y="102" width="12" height="8" />
            <path d="M282 103 L290 96 L298 103 Z" />
            <rect x="314" y="106" width="10" height="7" />
            <path d="M312 107 L319 101 L326 107 Z" />
          </g>
          {/* A path winding up through the yard to the gate. */}
          <path d="M206 128 Q 196 116 208 104" stroke="#e8dcc0" strokeWidth="7" fill="none" opacity="0.75" strokeLinecap="round" />
          {/* Grass tufts. */}
          <g stroke="#7d9a6a" strokeWidth="1.8" strokeLinecap="round" opacity="0.85">
            <path d="M58 120 l-3 -7 M60 120 l0 -8 M62 120 l3 -7" />
            <path d="M138 123 l-3 -7 M140 123 l0 -8 M142 123 l3 -7" />
            <path d="M348 121 l-3 -7 M350 121 l0 -8 M352 121 l3 -7" />
          </g>
        </g>
      );
    default: // suburbs
      return (
        <g>
          <circle cx="200" cy="24" r="19" fill="#f4cf6a" opacity="0.25" />
          <circle cx="200" cy="24" r="12" fill="#f4cf6a" opacity="0.8" />
          {/* The street behind, a soft row of rooftops. */}
          <g fill="#aebba0" opacity="0.45">
            {[
              [56, 84],
              [128, 80],
              [204, 85],
              [272, 81],
              [332, 84],
            ].map(([x, y]) => (
              <g key={x}>
                <rect x={x} y={y} width="36" height="24" />
                <path d={`M${x - 3} ${y + 1} L${x + 18} ${y - 12} L${x + 39} ${y + 1} Z`} />
              </g>
            ))}
          </g>
          {/* One big tree in the back yard. */}
          <rect x="94" y="82" width="6" height="30" fill="#7a5230" />
          <g fill="#6d9a5f" opacity="0.85">
            <circle cx="84" cy="72" r="16" />
            <circle cx="104" cy="62" r="19" />
            <circle cx="120" cy="76" r="14" />
          </g>
          {/* The neighbors' houses at the edges. */}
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
          {/* A mailbox by the fence. */}
          <g>
            <rect x="302" y="108" width="3.5" height="12" fill="#7a5230" />
            <rect x="296" y="100" width="16" height="9" rx="3" fill="#b4552d" />
            <rect x="309" y="95" width="3" height="6" fill="#c9a227" />
          </g>
        </g>
      );
  }
}

// The fence each zone wears, drawn across the yard at the same
// height in every scene, in front of the backdrop and behind the
// puppet, the tent, and the signs (all HTML overlays above it).
export function FenceLine({ zoneId }) {
  switch (zoneId) {
    case "harbour":
      // Posts and a sagging rope, the harbour way.
      return (
        <g>
          {range(10, 370, 60).map((x) => (
            <rect key={x} x={x} y="104" width="5" height="17" fill="#7a5230" />
          ))}
          <path d="M12 109 Q 42 117 72 109 T 132 109 T 192 109 T 252 109 T 312 109 T 372 109" stroke="#e8dcc0" strokeWidth="2.5" fill="none" opacity="0.9" />
          <path d="M12 116 Q 42 122 72 116 T 132 116 T 192 116 T 252 116 T 312 116 T 372 116" stroke="#e8dcc0" strokeWidth="2" fill="none" opacity="0.65" />
        </g>
      );
    case "barstow":
      // Sparse posts and two wires.
      return (
        <g>
          {range(8, 392, 64).map((x) => (
            <rect key={x} x={x} y="100" width="4" height="19" fill="#6f5133" />
          ))}
          <g stroke="#54432e" strokeWidth="1.1" opacity="0.75">
            <path d="M0 105 H400" />
            <path d="M0 112 H400" />
          </g>
        </g>
      );
    case "downtown":
      // A slim iron railing for the plaza.
      return (
        <g fill="#3f382f">
          <rect x="0" y="102" width="400" height="2.6" />
          {range(4, 396, 10).map((x) => (
            <rect key={x} x={x} y="102" width="1.6" height="15" opacity="0.85" />
          ))}
          {range(2, 352, 50).map((x) => (
            <rect key={x} x={x} y="100" width="3.4" height="19" />
          ))}
        </g>
      );
    case "overlook":
      // A low stone wall, with a gap where the path comes through.
      return (
        <g>
          <rect x="0" y="107" width="194" height="12" fill="#a99bb8" opacity="0.9" />
          <rect x="214" y="107" width="186" height="12" fill="#a99bb8" opacity="0.9" />
          <rect x="0" y="104" width="194" height="4" fill="#bfb2cc" />
          <rect x="214" y="104" width="186" height="4" fill="#bfb2cc" />
          <g stroke="#8f81a3" strokeWidth="1" opacity="0.5">
            {range(24, 180, 26).map((x) => (
              <path key={x} d={`M${x} 108 v10`} />
            ))}
            {range(238, 380, 26).map((x) => (
              <path key={x} d={`M${x} 108 v10`} />
            ))}
          </g>
        </g>
      );
    case "lantern":
      // A low market rail.
      return (
        <g>
          {range(6, 366, 40).map((x) => (
            <rect key={x} x={x} y="103" width="4.5" height="16" fill="#7a5230" />
          ))}
          <rect x="0" y="106" width="400" height="3.5" fill="#a9743f" />
          <rect x="0" y="113" width="400" height="3" fill="#a9743f" opacity="0.8" />
        </g>
      );
    case "farms":
    case "forest": {
      // Split rail, lighter wood in the Farms, darker in Pinewood.
      const post = zoneId === "farms" ? "#7d5f39" : "#6f5133";
      const rail = zoneId === "farms" ? "#9a7a4e" : "#8a6a44";
      return (
        <g>
          <rect x="0" y="104" width="400" height="4.5" fill={rail} />
          <rect x="0" y="112" width="400" height="4.5" fill={rail} />
          {range(4, 380, 46).map((x) => (
            <rect key={x} x={x} y="99" width="6" height="22" fill={post} />
          ))}
        </g>
      );
    }
    default: // suburbs: white pickets
      return (
        <g>
          <rect x="0" y="106" width="400" height="3" fill="#f3ead6" />
          <rect x="0" y="114" width="400" height="3" fill="#f3ead6" />
          {range(6, 390, 14).map((x) => (
            <path key={x} d={`M${x} 119 V103 L${x + 2.5} 100 L${x + 5} 103 V119 Z`} fill="#fdf6e3" stroke="#ddd0b4" strokeWidth="0.6" />
          ))}
        </g>
      );
  }
}

// Two clothesline poles at the Stitches string's anchor points.
// The string itself is an HTML overlay pinned at 11% and 89% of
// the scene width and about 6% from its top, which in this 400x140
// space is x 44 and x 356, tops at y 8. The poles run from there
// down to the fence, so a home with stitches reads as a line strung
// in its own yard.
export function LinePosts() {
  return (
    <g fill="#7a5230" opacity="0.85">
      {[44, 354].map((x) => (
        <g key={x}>
          <rect x={x - 2} y="8" width="4" height="98" />
          <rect x={x - 9} y="6" width="18" height="3.6" />
          <circle cx={x} cy="11" r="2.4" fill="#5d3d22" />
        </g>
      ))}
    </g>
  );
}

// The street edge at the bottom of the scene: the home fronts it,
// the puppet and the tent stand just behind it. Paved streets get a
// sidewalk and a stitched center line, the Harbour gets its
// boardwalk, and the country zones get a dirt track.
export function StreetEdge({ zoneId }) {
  if (zoneId === "harbour") {
    return (
      <g>
        <rect x="0" y="125" width="400" height="15" fill="#b98d5f" />
        <rect x="0" y="125" width="400" height="2.4" fill="#8a6238" />
        {range(14, 392, 16).map((x) => (
          <path key={x} d={`M${x} 127 v13`} stroke="#8a6238" strokeWidth="1.4" opacity="0.7" />
        ))}
        <path d="M0 131 H400 M0 137 H400" stroke="#8a6238" strokeWidth="1" opacity="0.45" />
      </g>
    );
  }
  if (zoneId === "farms" || zoneId === "forest" || zoneId === "barstow") {
    const fill = zoneId === "farms" ? "#c9ad72" : zoneId === "forest" ? "#c2ab7e" : "#cfa96e";
    const rut = zoneId === "barstow" ? "#b98d54" : "#a98f5f";
    return (
      <g>
        <rect x="0" y="126" width="400" height="14" fill={fill} />
        <path d="M0 131 H400 M0 137 H400" stroke={rut} strokeWidth="2.2" opacity="0.5" />
        <g fill={rut} opacity="0.55">
          <circle cx="60" cy="134" r="1.3" />
          <circle cx="168" cy="129" r="1.1" />
          <circle cx="252" cy="135" r="1.4" />
          <circle cx="338" cy="130" r="1.1" />
        </g>
      </g>
    );
  }
  return (
    <g>
      <rect x="0" y="125" width="400" height="1.8" fill="#d8cbae" />
      <rect x="0" y="126" width="400" height="7" fill="#ece1c8" />
      {range(48, 360, 50).map((x) => (
        <path key={x} d={`M${x} 126.5 v6`} stroke="#cbbfa4" strokeWidth="1" opacity="0.8" />
      ))}
      <rect x="0" y="133" width="400" height="7" fill="#77685c" />
      <path d="M0 136.5 H400" stroke="#fff6e3" strokeWidth="1.6" strokeDasharray="12 9" opacity="0.75" />
    </g>
  );
}

// ------------------------------------------------------------------
// The dwellings: what stands on the land itself, in front of the
// backdrop above. The tent is the move in state of every claimed
// home; once the resident settles in (a sign, a link, or a bio:
// lib/dwelling.js), a felt house in the zone's own architecture
// stands in its place. Both are drawn in the same felt language
// as the backdrop and the map: flat felt shapes, the scene grain
// laid over the silhouette, dashed thread seams, and the village
// palette. The grain is optional only so the OG image's flattened
// twin (lib/backdropData.js, whose renderer takes no filters) can
// drop it, the same way the flattened backdrop drops its grain.

export function TentArt({ grain = true }) {
  const silhouette = "M16 78 L60 16 L104 78 Z";
  return (
    <svg viewBox="0 0 120 84">
      {grain ? <SceneFeltDefs /> : null}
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
      {grain ? (
        <>
          {/* The felt grain, over canvas, door, and patch alike. */}
          <path d={silhouette} filter="url(#sceneFeltDark)" opacity="0.18" />
          <path d={silhouette} filter="url(#sceneFeltLight)" opacity="0.13" />
        </>
      ) : null}
      {/* The stitching, drawn last so the thread stays crisp. */}
      <path d="M23 71 L60 24 L97 71" stroke="#fff6e3" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.9" />
      <path d="M45 78 L60 46 L75 78" stroke="#7a3a1e" strokeWidth="1.6" strokeDasharray="4 3" fill="none" />
      <path d="M21 74 H99" stroke="#fff6e3" strokeWidth="1.6" strokeDasharray="5 4" fill="none" opacity="0.8" />
      <path d="M60 19 V43" stroke="#fff6e3" strokeWidth="1.4" strokeDasharray="4 3" fill="none" opacity="0.7" />
      <path d="M50 18 L70 4 M70 18 L50 4" stroke="#7a5230" strokeWidth="3.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

// One lit window, the same wherever it hangs: a cream frame, a
// warm pane, and the cross of the sash in cream thread.
function FeltWindow({ x, y, w = 13, h = 14 }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#fff6e3" />
      <rect x={x + 1.6} y={y + 1.6} width={w - 3.2} height={h - 3.2} fill="#f7d774" />
      <path
        d={`M${x + w / 2} ${y + 1.6} V${y + h - 1.6} M${x + 1.6} ${y + h / 2} H${x + w - 1.6}`}
        stroke="#fff6e3"
        strokeWidth="1.2"
        fill="none"
      />
    </g>
  );
}

// The felt grain over a house silhouette, the tent's own recipe.
function HouseGrain({ d }) {
  return (
    <>
      <path d={d} filter="url(#sceneFeltDark)" opacity="0.18" />
      <path d={d} filter="url(#sceneFeltLight)" opacity="0.13" />
    </>
  );
}

// The eight zone houses, each in its zone's architecture, drawn
// in a shared 160x120 space with the ground at y 114, the spot
// the tent's base already owns in the scene. Which house a zone
// wears is ruled in lib/dwelling.js (HOUSE_TREATMENTS); this is
// only the drawing of them.
function HouseBody({ zoneId, grain = true }) {
  switch (zoneId) {
    case "downtown":
      // A brick home over a shop: two floors of windows over a
      // shopfront with a striped awning and a blank sign board.
      return (
        <g>
          <rect x="44" y="16" width="72" height="98" fill="#9c4a2c" />
          <g stroke="#e8dcc0" strokeWidth="1.2" opacity="0.26">
            {range(27, 103, 11).map((y) => (
              <path key={y} d={`M44 ${y} H116`} />
            ))}
          </g>
          <rect x="40" y="11" width="80" height="6" fill="#7a3a1e" />
          <path d="M44 22 H116" stroke="#fff6e3" strokeWidth="1.4" strokeDasharray="5 4" opacity="0.75" />
          <FeltWindow x={54} y={28} w={12} h={15} />
          <FeltWindow x={94} y={28} w={12} h={15} />
          <FeltWindow x={54} y={48} w={12} h={15} />
          <FeltWindow x={94} y={48} w={12} h={15} />
          <rect x="52" y="66" width="56" height="10" fill="#fdf6e3" />
          <rect x="54.5" y="68.5" width="51" height="5" fill="none" stroke="#7a5230" strokeWidth="1" strokeDasharray="3 2.4" />
          <path d="M48 82 H112 L106 92 H54 Z" fill="#b4552d" />
          <path d="M62 82 H70 L67 92 H61 Z" fill="#fff6e3" />
          <path d="M88 82 H96 L95 92 H88 Z" fill="#fff6e3" />
          <rect x="50" y="92" width="36" height="22" fill="#fff6e3" />
          <rect x="52.6" y="94.6" width="30.8" height="16.8" fill="#f7d774" />
          <rect x="94" y="92" width="14" height="22" fill="#3f382f" />
          <rect x="97" y="95" width="8" height="9" fill="#f7d774" opacity="0.85" />
          {grain ? <HouseGrain d="M44 16 H116 V114 H44 Z" /> : null}
        </g>
      );
    case "lantern":
      // A townhouse: tall and narrow, windows stacked three
      // floors up, a round top door, and a lit lantern beside it.
      return (
        <g>
          <rect x="54" y="16" width="52" height="98" fill="#b98a5e" />
          <g stroke="#8a6238" strokeWidth="1.1" opacity="0.45">
            <path d="M54 44 H106 M54 66 H106 M54 88 H106" />
          </g>
          <path d="M50 18 L80 4 L110 18 L104 28 H56 Z" fill="#54432e" />
          <rect x="58" y="20" width="44" height="90" fill="none" stroke="#fff6e3" strokeWidth="1.3" strokeDasharray="5 4" opacity="0.5" />
          <FeltWindow x={61} y={34} w={11} h={14} />
          <FeltWindow x={88} y={34} w={11} h={14} />
          <FeltWindow x={61} y={56} w={11} h={14} />
          <FeltWindow x={88} y={56} w={11} h={14} />
          <FeltWindow x={61} y={76} w={11} h={13} />
          <FeltWindow x={88} y={76} w={11} h={13} />
          <path d="M71 114 V94 Q78.5 86 86 94 V114 Z" fill="#7a3a1e" />
          <circle cx="83" cy="104" r="1.3" fill="#c9a227" />
          <rect x="69" y="109" width="19" height="3" fill="#8a7a5c" />
          <rect x="67" y="112" width="23" height="2.4" fill="#a99b84" />
          <rect x="62" y="96" width="2.4" height="13" fill="#3f382f" />
          <circle cx="63.2" cy="92" r="5.5" fill="#f7d774" opacity="0.4" />
          <circle cx="63.2" cy="92" r="2.8" fill="#f7d774" stroke="#3f382f" strokeWidth="0.8" />
          {grain ? <HouseGrain d="M54 16 H106 V114 H54 Z" /> : null}
        </g>
      );
    case "harbour":
      // A shingled cottage: scalloped shingle rows under a steep
      // roof, a round window, and a buoy hung by the door.
      return (
        <g>
          <rect x="42" y="52" width="76" height="62" fill="#8a7a63" />
          <g stroke="#6f5f4a" strokeWidth="1.3" fill="none" opacity="0.85">
            {[62, 72, 82, 92, 102].map((y) => {
              let d = `M42 ${y}`;
              for (let x = 42; x < 118; x += 9.5) d += " a4.75 4.75 0 0 0 9.5 0";
              return <path key={y} d={d} />;
            })}
          </g>
          <path d="M34 54 L80 22 L126 54 L116 54 L80 31 L44 54 Z" fill="#54432e" />
          <path d="M44 50 L80 27 L116 50" stroke="#fff6e3" strokeWidth="1.5" strokeDasharray="5 4" fill="none" opacity="0.8" />
          <rect x="100" y="30" width="9" height="16" fill="#6f5f4a" />
          <circle cx="80" cy="68" r="7.5" fill="#f7d774" stroke="#fff6e3" strokeWidth="2.2" />
          <FeltWindow x={50} y={76} w={12} h={13} />
          <rect x="94" y="88" width="14" height="26" fill="#b4552d" />
          <circle cx="105" cy="102" r="1.3" fill="#fff6e3" />
          <circle cx="88" cy="95" r="4.6" fill="#b4552d" />
          <circle cx="88" cy="95" r="2.1" fill="#fff6e3" />
          {grain ? <HouseGrain d="M42 114 V54 L80 26 L118 54 V114 Z" /> : null}
        </g>
      );
    case "farms":
      // A farmhouse: two stories in cream felt, a rust roof, and
      // a porch across the front on three posts.
      return (
        <g>
          <rect x="46" y="44" width="68" height="70" fill="#fdf6e3" />
          <path d="M38 46 L80 18 L122 46 L112 46 L80 27 L48 46 Z" fill="#b4552d" />
          <path d="M47 42 L80 22 L113 42" stroke="#fff6e3" strokeWidth="1.5" strokeDasharray="5 4" fill="none" opacity="0.85" />
          <rect x="98" y="24" width="9" height="15" fill="#9a8a76" />
          <FeltWindow x={55} y={54} w={11} h={13} />
          <FeltWindow x={94} y={54} w={11} h={13} />
          <path d="M51 74 H109" stroke="#c9a877" strokeWidth="1.3" strokeDasharray="5 4" opacity="0.9" />
          <rect x="40" y="84" width="80" height="6" fill="#7a3a1e" />
          <g fill="#7a5230">
            <rect x="44" y="90" width="3.2" height="24" />
            <rect x="78" y="90" width="3.2" height="24" />
            <rect x="112" y="90" width="3.2" height="24" />
          </g>
          <rect x="40" y="112" width="80" height="2.2" fill="#a9743f" />
          <FeltWindow x={54} y={94} w={11} h={12} />
          <rect x="74" y="92" width="13" height="22" fill="#b4552d" />
          <circle cx="84" cy="104" r="1.3" fill="#c9a227" />
          {grain ? <HouseGrain d="M46 114 V44 L80 20 L114 44 V114 Z" /> : null}
        </g>
      );
    case "barstow":
      // An adobe: a flat roof behind a rounded parapet, viga beam
      // ends along the front, a round top door, and a potted
      // cactus standing by it.
      return (
        <g>
          <path d="M46 114 V54 Q46 42 58 42 H102 Q114 42 114 54 V114 Z" fill="#d9a066" />
          <path d="M52 50 Q52 46.5 58 46.5 H102 Q108 46.5 108 50" stroke="#fff6e3" strokeWidth="1.5" strokeDasharray="5 4" fill="none" opacity="0.85" />
          <g fill="#7a5230">
            <rect x="52" y="53" width="7" height="4" />
            <rect x="66" y="53" width="7" height="4" />
            <rect x="80" y="53" width="7" height="4" />
            <rect x="94" y="53" width="7" height="4" />
            <rect x="105" y="53" width="6" height="4" />
          </g>
          <rect x="53" y="62" width="15" height="3.4" fill="#7a5230" />
          <rect x="55" y="66" width="11" height="13" fill="#54432e" stroke="#fff6e3" strokeWidth="1.2" />
          <rect x="94" y="62" width="15" height="3.4" fill="#7a5230" />
          <rect x="96" y="66" width="11" height="13" fill="#54432e" stroke="#fff6e3" strokeWidth="1.2" />
          <path d="M73 114 V86 Q80 78 87 86 V114 Z" fill="#7a5230" />
          <path d="M76.5 114 V88 Q80 82.5 83.5 88 V114" stroke="#fff6e3" strokeWidth="1.2" strokeDasharray="4 3" fill="none" opacity="0.8" />
          <path d="M122 114 L124 102 H136 L138 114 Z" fill="#b4552d" />
          <path d="M130 102 v-12 M130 96 l-5 -5 M130 98 l5 -6" stroke="#4f7d5a" strokeWidth="3.4" strokeLinecap="round" fill="none" />
          {grain ? <HouseGrain d="M46 114 V54 Q46 42 58 42 H102 Q114 42 114 54 V114 Z" /> : null}
        </g>
      );
    case "overlook":
      // A stone cottage: rounded stones in the dusk grays of the
      // hill, a steep plum roof, and a round top door.
      return (
        <g>
          <rect x="44" y="56" width="72" height="58" fill="#a99bb8" />
          <g stroke="#8f81a3" strokeWidth="1">
            <rect x="47" y="60" width="20" height="11" rx="4" fill="#b3a5c2" />
            <rect x="70" y="60" width="18" height="11" rx="4" fill="#9d8fb2" />
            <rect x="91" y="60" width="20" height="11" rx="4" fill="#b3a5c2" />
            <rect x="47" y="74" width="14" height="11" rx="4" fill="#9d8fb2" />
            <rect x="64" y="74" width="20" height="11" rx="4" fill="#b3a5c2" />
            <rect x="87" y="74" width="24" height="11" rx="4" fill="#9d8fb2" />
            <rect x="47" y="88" width="22" height="11" rx="4" fill="#b3a5c2" />
            <rect x="72" y="88" width="16" height="11" rx="4" fill="#9d8fb2" />
            <rect x="91" y="88" width="20" height="11" rx="4" fill="#b3a5c2" />
            <rect x="47" y="102" width="17" height="10" rx="4" fill="#9d8fb2" />
            <rect x="67" y="102" width="22" height="10" rx="4" fill="#b3a5c2" />
            <rect x="92" y="102" width="19" height="10" rx="4" fill="#9d8fb2" />
          </g>
          <path d="M36 58 L80 26 L124 58 L114 58 L80 35 L46 58 Z" fill="#5d4a66" />
          <path d="M46 53 L80 31 L114 53" stroke="#e8dcc0" strokeWidth="1.5" strokeDasharray="5 4" fill="none" opacity="0.8" />
          <rect x="100" y="32" width="10" height="16" fill="#8f81a3" stroke="#776a8c" strokeWidth="1" />
          <FeltWindow x={53} y={70} w={12} h={13} />
          <FeltWindow x={95} y={70} w={12} h={13} />
          <path d="M73 114 V90 Q80 81 87 90 V114 Z" fill="#7a5230" />
          <circle cx="84" cy="103" r="1.3" fill="#c9a227" />
          {grain ? <HouseGrain d="M44 114 V56 L80 28 L116 56 V114 Z" /> : null}
        </g>
      );
    case "forest":
      // A log cabin: horizontal logs with their round ends at the
      // corners, a stone chimney, and a small porch.
      return (
        <g>
          <rect x="42" y="56" width="76" height="58" fill="#8a6a44" />
          <g stroke="#54432e" strokeWidth="2" opacity="0.8">
            <path d="M42 65 H118 M42 75 H118 M42 85 H118 M42 95 H118 M42 105 H118" />
          </g>
          <g fill="#c9a877" stroke="#54432e" strokeWidth="1">
            {[61, 71, 81, 91, 101, 111].map((cy) => (
              <circle key={`l${cy}`} cx="44" cy={cy} r="3.2" />
            ))}
            {[61, 71, 81, 91, 101, 111].map((cy) => (
              <circle key={`r${cy}`} cx="116" cy={cy} r="3.2" />
            ))}
          </g>
          <path d="M32 58 L80 28 L128 58 L117 58 L80 37 L43 58 Z" fill="#6f5133" />
          <ellipse cx="58" cy="44" rx="6" ry="2.4" fill="#5d8a64" opacity="0.55" />
          <ellipse cx="98" cy="40" rx="5" ry="2" fill="#5d8a64" opacity="0.55" />
          <rect x="102" y="34" width="11" height="18" fill="#a99bb8" />
          <path d="M102 43 H113 M102 49 H113" stroke="#8f81a3" strokeWidth="1.2" />
          <FeltWindow x={50} y={68} w={12} h={13} />
          <FeltWindow x={99} y={68} w={12} h={13} />
          <rect x="66" y="86" width="30" height="5" fill="#54432e" />
          <g fill="#6f5133">
            <rect x="68" y="91" width="3" height="23" />
            <rect x="91" y="91" width="3" height="23" />
          </g>
          <rect x="75" y="90" width="12" height="24" fill="#54432e" />
          <circle cx="84" cy="103" r="1.3" fill="#c9a227" />
          {grain ? <HouseGrain d="M42 114 V56 L80 30 L118 56 V114 Z" /> : null}
        </g>
      );
    default: // suburbs
      // A cottage with a porch: cream walls under a rust gable,
      // and a porch across the front where the neighbors sit.
      return (
        <g>
          <rect x="40" y="54" width="80" height="60" fill="#fdf6e3" />
          <path d="M30 57 L80 22 L130 57 L118 57 L80 33 L42 57 Z" fill="#b4552d" />
          <path d="M41 52 L80 27 L119 52" stroke="#fff6e3" strokeWidth="1.6" strokeDasharray="5 4" fill="none" opacity="0.9" />
          <rect x="102" y="28" width="10" height="18" fill="#a0522d" />
          <rect x="100" y="26" width="14" height="4" fill="#7a3a1e" />
          <FeltWindow x={50} y={64} w={13} h={14} />
          <FeltWindow x={97} y={64} w={13} h={14} />
          <path d="M46 82 H114" stroke="#c9a877" strokeWidth="1.3" strokeDasharray="5 4" opacity="0.9" />
          <rect x="34" y="86" width="92" height="6" fill="#7a3a1e" />
          <g fill="#7a5230">
            <rect x="38" y="92" width="3.5" height="22" />
            <rect x="78" y="92" width="3.5" height="22" />
            <rect x="118" y="92" width="3.5" height="22" />
          </g>
          <rect x="34" y="112" width="92" height="2.4" fill="#a9743f" />
          <rect x="73" y="90" width="14" height="24" fill="#7a5230" />
          <circle cx="84" cy="103" r="1.4" fill="#c9a227" />
          {grain ? <HouseGrain d="M40 114 V54 L80 26 L120 54 V114 Z" /> : null}
        </g>
      );
  }
}

// A zone's house as a standalone felt drawing, in the shared
// 160x120 space. The scene lays it where the tent stood; the OG
// image lays its flattened twin over the backdrop band.
export function HouseArt({ zoneId, grain = true }) {
  return (
    <svg viewBox="0 0 160 120">
      {grain ? <SceneFeltDefs /> : null}
      <ellipse cx="80" cy="111" rx="58" ry="4.5" fill="rgba(58, 42, 32, 0.18)" />
      <HouseBody zoneId={zoneId} grain={grain} />
    </svg>
  );
}
