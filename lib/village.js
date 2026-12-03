// Feltville village data.
// Deterministic generation: the same village renders on the server and
// the client, every visit. 300 plots across 8 zones, 40 seeded
// invented residents. Seeded residents are the founding cast, never
// counted as paying customers anywhere in the copy.
//
// Ruled constraints baked in here:
// - Prime seed cap: seeded puppets hold about a third of each landmark
//   tier. Park Avenue tier (downtown $15 and up, 25 plots): 8 seeded.
//   Waterfront tier (harbour $15 and up, 12 plots): 4 seeded.
//   Overlook $25 summits (11 plots): 4 seeded.
// - Prices follow desire, not density, above a $5 floor (ruled
//   2026-12-02, before the Dec 7 launch): every home starts at
//   $5, the good streets run $10 to $25, Prestige above that.
//   There is no home under $5, so every paid claim carries the
//   full set in its price and the two level world is gone.
// - Prestige tier: ten one of one named properties converted in place
//   from existing prime plots (see PRESTIGE_DEFS). Plot count and zone
//   totals do not change. Prestige plots are never seeded: all ten
//   start open for buyers, and every seeded claim path excludes them.
// - The custom sign ("your global message") is a $5 tier feature.
//   Residents with hasSign carry a globalMessage.
// - A sign can carry a kind, an ask or a give (lib/signKind.js).
//   The first twelve cast sign holders are dealt one wall pick
//   each as their sign, kinds alternating, so the asks and
//   gives board wakes up alive; the rest keep plain messages.

import { castKindDeal } from "./signKind.js";

export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ZONES = [
  { id: "overlook", name: "The Overlooks", blurb: "Hilltop homes above the whole village", region: { x: 50, y: 45, w: 310, h: 150 }, streets: ["Summit Way", "Eagle Point", "Overlook Terrace"] },
  { id: "forest", name: "Pinewood Forest", blurb: "Cabins and clearings under the pines", region: { x: 50, y: 225, w: 250, h: 290 }, streets: ["Pine Hollow", "Fern Path", "Cabin Row"] },
  { id: "downtown", name: "Downtown", blurb: "Park Avenue, the plaza, the main drag", region: { x: 440, y: 140, w: 320, h: 290 }, streets: ["Park Avenue", "Main Street", "Plaza Row", "Fifth Felt"] },
  { id: "suburbs", name: "The Suburbs", blurb: "Cul de sacs a whole crew can claim", region: { x: 810, y: 60, w: 350, h: 260 }, streets: ["Clover Court", "Maple Loop", "Birch Bend", "Wisteria Way"] },
  { id: "lantern", name: "Lantern Lane", blurb: "The market street, lit every night", region: { x: 810, y: 350, w: 350, h: 110 }, streets: ["Lantern Lane", "Market Row", "Paper Moon Alley"] },
  { id: "farms", name: "The Farms", blurb: "Big homes, barns, vineyard rows", region: { x: 330, y: 490, w: 290, h: 250 }, streets: ["Harvest Road", "Vineyard Row", "Orchard Lane"] },
  { id: "harbour", name: "The Harbour", blurb: "Boardwalk, boats, the lighthouse point", region: { x: 830, y: 490, w: 330, h: 250 }, streets: ["Harbour Walk", "Boardwalk", "Lighthouse Point", "Anchor Street"] },
  { id: "barstow", name: "Barstow Flats", blurb: "Desert edge, big sky, proud locals", region: { x: 50, y: 560, w: 240, h: 180 }, streets: ["Route Felt", "Dustline Road", "Tumbleweed Turn"] },
];

// Price plan per zone: [price, count] pairs. Landmark tiers are sized
// so the prime seed caps land on the ruled numbers.
const PRICE_PLAN = {
  downtown: [[25, 11], [15, 14], [10, 12], [5, 15]], // 52 plots, 25 at $15+
  suburbs: [[5, 48]], // 48, at the floor since 2026-12-02
  harbour: [[25, 5], [15, 7], [5, 22]], // 34, 12 waterfront at $15+
  lantern: [[5, 32]], // 32
  overlook: [[25, 11], [10, 11]], // 22, 11 summits at $25
  farms: [[5, 36]], // 36, at the floor since 2026-12-02
  forest: [[5, 28]], // 28, at the floor since 2026-12-02
  barstow: [[5, 48]], // 48, at the floor since 2026-12-02
};

// How many plots per zone the first pass of the founding cast
// selection claims. The kept cast is a thinned subset of this
// selection (KEEP_TARGET below), so every kept resident sits on a
// plot this pass already held and the prime seed caps stay respected.
const CLAIM_TARGET = {
  downtown: 30,
  suburbs: 40,
  harbour: 22,
  lantern: 22,
  overlook: 7,
  farms: 24,
  forest: 16,
  barstow: 14,
}; // total 175, before the thin

// The kept founding cast, per zone (ruled 2026-11-30: cut the cast
// from 175 to about 40; the map read as stuffed with invented
// neighbors, and pioneers should arrive to honestly open land).
// Maple Loop in the Suburbs is the carve out: its 10 cast plots are
// kept whole and its 2 open plots stay open, because the December
// plan stages Maple Loop as the first sellout on exactly those
// numbers. The Suburbs keep 3 more, one on each other street. Every
// other zone keeps a small spread so no zone reads abandoned.
const KEEP_TARGET = {
  downtown: 5,
  suburbs: 13, // Maple Loop's 10, kept whole, plus 1 per other street
  harbour: 4,
  lantern: 4,
  overlook: 2,
  farms: 4,
  forest: 3,
  barstow: 5,
}; // total 40

// Prime seed caps: zone id -> { minPrice, cap }
const PRIME_CAPS = {
  downtown: { minPrice: 15, cap: 8 },
  harbour: { minPrice: 15, cap: 4 },
  overlook: { minPrice: 25, cap: 4 },
};

const FIRST_NAMES = ["Ada", "Marco", "Priya", "Tomas", "June", "Felix", "Amara", "Ruth", "Kenji", "Lena", "Oscar", "Mina", "Hugo", "Sana", "Ellis", "Noor", "Petra", "Diego", "Ingrid", "Sam", "Tara", "Vince", "Alba", "Rory", "Mabel", "Kofi", "Ines", "Walter", "Yuki", "Carmen", "Otto", "Liv", "Anders", "Rosa", "Emmett", "Suki", "Henrik", "Paloma", "Gus", "Freya", "Nils", "Beatriz", "Amos", "Clio", "Ruben", "Hana", "Silas", "Marisol", "Ezra", "Tilda", "Bruno", "Anouk", "Fletcher", "Greta", "Ilya", "Constance", "Mateo", "Wren", "Alistair", "Sanaa"];
const LAST_NAMES = ["Harper", "Okafor", "Lindqvist", "Marsh", "Delgado", "Kimura", "Fenn", "Osei", "Barlow", "Nakamura", "Petrov", "Callahan", "Ibarra", "Novak", "Fielding", "Osei-Bonsu", "Marlowe", "Tanaka", "Vidal", "O'Malley", "Frost", "Herrera", "Lund", "Castillo", "Brandt", "Onyema", "Solberg", "Quill", "Ferraro", "Nystrom", "Bellamy", "Kowalski", "Ashford", "Marek", "Iversen", "Calloway", "Rinaldi", "Ostrom", "Vane", "Halloran", "Mizuno", "Ferreira", "Lindgren", "Osman", "Bell", "Krajcik", "Antoniou", "Mercer", "Lindahl", "Okafor-Ng", "Serrano", "Whitlock", "Brandao", "Ellery", "Moss", "Kjellberg", "Antunes", "Rooker", "Salinas", "Vidal-Roig"];

export const HOMETOWNS = [
  ["Omaha", "United States"], ["Novato", "United States"], ["Block Island", "United States"],
  ["Marfa", "United States"], ["Boise", "United States"], ["Tulsa", "United States"],
  ["Galway", "Ireland"], ["Bath", "England"], ["Inverness", "Scotland"],
  ["Kyoto", "Japan"], ["Sapporo", "Japan"], ["Osaka", "Japan"],
  ["Lisbon", "Portugal"], ["Porto", "Portugal"], ["Granada", "Spain"],
  ["Lyon", "France"], ["Bergen", "Norway"], ["Gothenburg", "Sweden"],
  ["Turku", "Finland"], ["Aarhus", "Denmark"], ["Gdansk", "Poland"],
  ["Brno", "Czechia"], ["Ljubljana", "Slovenia"], ["Cusco", "Peru"],
  ["Valparaiso", "Chile"], ["Mendoza", "Argentina"], ["Havana", "Cuba"],
  ["Reykjavik", "Iceland"], ["Queenstown", "New Zealand"], ["Hobart", "Australia"],
  ["Fremantle", "Australia"], ["Cape Town", "South Africa"], ["Accra", "Ghana"],
  ["Marrakech", "Morocco"], ["Izmir", "Turkey"], ["Thessaloniki", "Greece"],
  ["Naples", "Italy"], ["Turin", "Italy"], ["Antwerp", "Belgium"],
  ["Utrecht", "Netherlands"], ["Freiburg", "Germany"], ["Innsbruck", "Austria"],
  ["Tallinn", "Estonia"], ["Riga", "Latvia"], ["Kaunas", "Lithuania"],
  ["Halifax", "Canada"], ["Yellowknife", "Canada"], ["Nelson", "Canada"],
];

export const GLOBAL_MESSAGES = [
  "Be kind, it travels.",
  "From Omaha, with love.",
  "Plant something and stay.",
  "Dance first, worry later.",
  "Home is where your people are.",
  "Make things by hand.",
  "Leave every place softer.",
  "Sing like the neighbors can hear.",
  "Slow down, you live here now.",
  "Bring a chair, stay a while.",
  "Kindness is the local currency.",
  "Grow where you are planted.",
  "Wave at everyone on this street.",
  "Save me a seat at the harbour.",
  "Small town, big heart.",
  "We made it out of felt and hope.",
  "Tea solves most of it.",
  "Look up, the sky is doing something.",
  "Be the neighbor you want.",
  "Forever starts on this home.",
  "Keep the lanterns lit.",
  "Rooting for everyone here.",
  "Build the block you want to live on.",
  "Hello from the quiet end of town.",
  "New here. Still waving at everyone.",
  "I fix bikes and bad days.",
  "Baker. Up before the sun.",
  "My door is open. Come by.",
  "I grow tomatoes and tall tales.",
  "Here for the long way around.",
  "I keep bees. They keep me calm.",
  "Singer in the shower, star on the porch.",
  "I write postcards to strangers.",
  "Coffee first. Then we talk.",
  "I mend nets and old coats.",
  "Proud of this little street.",
  "I teach kids to whistle.",
  "Retired. Busier than ever.",
  "I paint signs and front doors.",
  "Here because home felt far.",
  "I run slow and wave fast.",
  "Keeper of the lost and found.",
  "I trade songs for supper.",
  "My garden feeds half the block.",
  "I read the sky like a book.",
  "New home, same old heart.",
  "I build chairs that last.",
  "Here to listen more than talk.",
  "I sweep my step every morning.",
  "Proud auntie of this whole street.",
  "I make soup when it rains.",
  "Sailor on weekends, neighbor always.",
  "I keep the path clear for everyone.",
  "Here for good neighbors and bad jokes.",
  "I plant trees I will never sit under.",
  "My porch light is on for you.",
  "I learn names fast and keep them.",
  "Baker of the Sunday loaf.",
  "I walk the long way home on purpose.",
  "Here since the felt was fresh.",
  "I tell the tide hello each day.",
  "Maker of small, useful things.",
  "I keep a spare chair by the door.",
  "Quiet home, loud laugh.",
  "I trade seeds every spring.",
  "Here to grow old kindly.",
  "I hum while I work.",
  "My windows face the sunrise.",
  "I lend tools and tell the truth.",
  "New to town. Open for tea.",
  "I count stars, not worries.",
  "Keeper of the block's lost cats.",
  "I make jam and give it away.",
  "Here because my people are here.",
  "I wave at boats and strangers alike.",
  "Retired teacher. Still handing out stars.",
  "I fix what the wind breaks.",
  "My fence is low on purpose.",
  "I bring the chairs, you bring the news.",
  "Here for the quiet hours.",
  "I grow sunflowers taller than me.",
  "Singer of lullabies, any age.",
  "I keep the lantern by my gate lit.",
  "New neighbor. Old soul.",
  "I make maps of where I have been kind.",
  "Here to stay awhile.",
  "I bake on Fridays. Follow your nose.",
  "My dog knows everyone here.",
  "I read poems on the porch.",
  "Here because this street called me.",
  "I trade work for stories.",
  "Keeper of the spare key.",
  "I paint rocks and hide them for kids.",
  "Here for second chances.",
  "I mind the harbour lights.",
  "My hands are busy, my door is open.",
  "I teach the little ones to plant.",
  "Here since before the banner went up.",
  "I make quilts out of old shirts.",
  "Wave back. It matters.",
  "I keep soup on for whoever knocks.",
  "New here. Learning the shortcuts.",
  "I grow herbs for the whole street.",
  "Here to be a good ancestor.",
  "I mend fences and friendships.",
  "My porch is the block's library.",
  "I walk dogs and hear everything.",
  "Here for the music on warm nights.",
  "I keep the step swept and the welcome warm.",
  "Baker's hands, sailor's heart.",
  "I plant flowers where no one asked.",
  "Here because home is a choice.",
  "I tell bedtime stories on the steps.",
  "My gate is never locked.",
  "I trade honey for help.",
  "Here to watch the seasons turn.",
  "I make the tea strong and the talk easy.",
  "New home. Big plans. Small steps.",
  "I keep a bench for tired walkers.",
  "Here, and glad of it.",
];

export const FELT_COLORS = ["#c96f4a", "#d9a441", "#7d9b76", "#5b8e99", "#a2678a", "#c44f4f", "#e0b184", "#8a6fb8", "#4f7d5a", "#d97b8f"];
export const HAIR_STYLES = ["bun", "curls", "flat top", "waves", "bob", "mohawk felt", "long sweep", "buzz"];
export const HAIR_COLORS = ["#3a2a20", "#7a4a21", "#c9c9c9", "#b5541e", "#222222", "#8a8a5a", "#5a3a6e", "#d9d9d9"];
export const OUTFITS = ["harbor sweater", "plaza blazer", "farm overalls", "lantern coat", "desert vest", "forest flannel", "suburb cardigan", "overlook parka"];
export const PROPS = ["green lawn chair", "guitar", "fishing rod", "coffee cup", "dog leash", "lantern", "watering can", "sketchbook", "trumpet", "bicycle bell"];
export const POSES = ["wave", "hands on hips", "one arm up", "holding prop high", "mid stride"];

function shuffled(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildPlots() {
  const rand = mulberry32(20261130);
  const plots = [];
  const streetCounts = new Map();
  for (const zone of ZONES) {
    const prices = [];
    for (const [price, count] of PRICE_PLAN[zone.id]) {
      for (let i = 0; i < count; i++) prices.push(price);
    }
    const { x, y, w, h } = zone.region;
    const n = prices.length;
    const cols = Math.ceil(Math.sqrt(n * (w / h)));
    const rows = Math.ceil(n / cols);
    const cellW = w / cols;
    const cellH = h / rows;
    let idx = 0;
    for (let r = 0; r < rows && idx < n; r++) {
      for (let c = 0; c < cols && idx < n; c++) {
        const jx = (rand() - 0.5) * cellW * 0.36;
        const jy = (rand() - 0.5) * cellH * 0.36;
        const street = zone.streets[idx % zone.streets.length];
        const streetKey = `${zone.id}:${street}`;
        const number = (streetCounts.get(streetKey) || 0) + 1;
        streetCounts.set(streetKey, number);
        plots.push({
          id: `${zone.id}-${idx + 1}`,
          zoneId: zone.id,
          price: prices[idx],
          x: Math.round(x + cellW * (c + 0.5) + jx),
          y: Math.round(y + cellH * (r + 0.5) + jy),
          street,
          number,
          // A block is the plots that share one street in one zone,
          // and the block takes the street's name. Clover Court in
          // the Suburbs was the first block the village named (the
          // founding cast fills it), and every street is a block in
          // the same way. Block completion, the block banner, Crew
          // Shots, and block holds all read this one field.
          block: street,
          prestige: null,
        });
        idx++;
      }
    }
  }
  applyPrestige(plots);
  return plots;
}

// Prestige tier: ten named properties, each exactly one of one, fixed
// prices, no auctions. Each converts an existing prime plot in place,
// so the map keeps 300 plots and every zone keeps its plot count.
// Selection is deterministic: filters and sorts run over the seeded
// layout, so the same ten plots are prestige on every render.
const byTopLeft = (a, b) => a.y - b.y || a.x - b.x;
const byRightFirst = (a, b) => b.x - a.x || a.y - b.y;

export const PRESTIGE_DEFS = [
  { name: "The Castle on the Hill", price: 1000, zoneId: "overlook", filter: (p) => p.price === 25, sort: byTopLeft },
  { name: "Lighthouse Point", price: 500, zoneId: "harbour", filter: (p) => p.street === "Lighthouse Point", sort: (a, b) => b.price - a.price || byRightFirst(a, b) },
  { name: "The Mayor's House", price: 250, zoneId: "downtown", filter: (p) => p.street === "Plaza Row" && p.price === 25, sort: byTopLeft },
  { name: "The Observatory", price: 250, zoneId: "overlook", filter: (p) => p.price === 25, sort: byRightFirst },
  { name: "The Windmill", price: 250, zoneId: "farms", filter: (p) => p.street === "Harvest Road", sort: byTopLeft },
  { name: "Harbor Master's House", price: 100, zoneId: "harbour", filter: (p) => p.price >= 15, sort: byTopLeft },
  { name: "Park Avenue Corner", price: 100, zoneId: "downtown", filter: (p) => p.street === "Park Avenue" && p.price >= 15, sort: (a, b) => b.x + b.y - (a.x + a.y) },
  { name: "Vineyard Estate", price: 100, zoneId: "farms", filter: (p) => p.street === "Vineyard Row", sort: byRightFirst },
  { name: "Alpine Lodge", price: 100, zoneId: "forest", filter: () => true, sort: byTopLeft },
  {
    name: "The Oasis", price: 100, zoneId: "barstow", filter: () => true,
    sort: (a, b) => {
      const z = ZONES.find((zz) => zz.id === "barstow");
      const cx = z.region.x + z.region.w / 2;
      const cy = z.region.y + z.region.h / 2;
      const d = (p) => (p.x - cx) ** 2 + (p.y - cy) ** 2;
      return d(a) - d(b);
    },
  },
];

function applyPrestige(plots) {
  const used = new Set();
  for (const def of PRESTIGE_DEFS) {
    const candidates = plots
      .filter((p) => p.zoneId === def.zoneId && !used.has(p.id) && def.filter(p))
      .sort(def.sort);
    const plot = candidates[0];
    if (!plot) continue;
    plot.prestige = def.name;
    plot.price = def.price;
    used.add(plot.id);
  }
}

// The thin: cut the first pass selection down to the kept cast.
// Deterministic: its own seeded rand, and the pick inside each zone
// is dealt round robin across the zone's streets, so the kept few
// spread along different streets instead of clumping on one.
// Maple Loop's claimed plots are kept whole before the dealing
// starts (the carve out in KEEP_TARGET), and the Suburbs target
// counts them toward its total.
function thinClaimedIds(plots, claimedIds) {
  const rand = mulberry32(334455);
  const kept = new Set();
  const claimedByZone = {};
  for (const p of plots) {
    if (claimedIds.has(p.id)) {
      (claimedByZone[p.zoneId] = claimedByZone[p.zoneId] || []).push(p);
    }
  }
  for (const zone of ZONES) {
    const zoneClaimed = claimedByZone[zone.id] || [];
    let pool = zoneClaimed;
    if (zone.id === "suburbs") {
      for (const p of zoneClaimed) {
        if (p.block === "Maple Loop") kept.add(p.id);
      }
      pool = zoneClaimed.filter((p) => p.block !== "Maple Loop");
    }
    const keptInZone = zoneClaimed.filter((p) => kept.has(p.id)).length;
    const want = Math.max(0, (KEEP_TARGET[zone.id] || 0) - keptInZone);
    if (want === 0) continue;
    const byStreet = new Map();
    for (const p of pool) {
      if (!byStreet.has(p.street)) byStreet.set(p.street, []);
      byStreet.get(p.street).push(p);
    }
    const queues = zone.streets
      .filter((s) => byStreet.has(s))
      .map((s) => shuffled(byStreet.get(s), rand));
    let added = 0;
    for (let round = 0; added < want; round++) {
      let progressed = false;
      for (const q of queues) {
        if (added >= want) break;
        if (round < q.length) {
          kept.add(q[round].id);
          added++;
          progressed = true;
        }
      }
      if (!progressed) break;
    }
  }
  return kept;
}

function buildResidents(plots) {
  const rand = mulberry32(112233);
  const byZone = {};
  for (const p of plots) (byZone[p.zoneId] = byZone[p.zoneId] || []).push(p);

  const claimedIds = new Set();
  for (const zone of ZONES) {
    // Prestige plots are never seeded: the founding cast cannot hold
    // them, all ten start open for buyers.
    const zonePlots = (byZone[zone.id] || []).filter((p) => !p.prestige);
    const target = CLAIM_TARGET[zone.id];
    const capRule = PRIME_CAPS[zone.id];
    let chosen = [];
    if (zone.id === "suburbs") {
      // Clover Court: the founding cast fills this whole block.
      const court = zonePlots.filter((p) => p.block === "Clover Court");
      chosen.push(...court);
    }
    const prime = capRule ? zonePlots.filter((p) => p.price >= capRule.minPrice) : [];
    const primeChosen = capRule ? shuffled(prime, rand).slice(0, capRule.cap) : [];
    chosen.push(...primeChosen);
    const rest = shuffled(
      zonePlots.filter((p) => !chosen.includes(p) && !prime.includes(p)),
      rand
    );
    for (const p of rest) {
      if (chosen.length >= target) break;
      chosen.push(p);
    }
    // If still short (should not happen), top up from unchosen prime.
    if (chosen.length < target) {
      for (const p of prime) {
        if (chosen.length >= target) break;
        if (!chosen.includes(p)) chosen.push(p);
      }
    }
    for (const p of chosen) claimedIds.add(p.id);
  }

  const keptIds = thinClaimedIds(plots, claimedIds);

  // Surnames: one shuffled order of the whole list, walked with a
  // stride. Each pass through the list starts seven names later, so
  // across the cast every surname shows up two or three times, no
  // surname ever sits next to itself, and full names never repeat.
  // The old index divided the resident number by the list length,
  // which only ever reached the first three surnames in the list:
  // the whole village read as Harpers, Okafors, and Lindqvists.
  // A separate seeded rand keeps the plot and puppet draws above
  // exactly as they were.
  const surnameOrder = shuffled(LAST_NAMES, mulberry32(445566));
  // Sign messages: a shuffled deck of the whole pool, dealt one per
  // sign holder, so a message repeats only once the deck runs out.
  // The old cycle dealt the same 24 lines to 95 sign holders.
  const messageDeck = shuffled(GLOBAL_MESSAGES, mulberry32(778899));
  let signsDealt = 0;

  const claimedPlots = plots.filter((p) => keptIds.has(p.id));
  const residents = claimedPlots.map((plot, i) => {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last =
      surnameOrder[
        ((i % FIRST_NAMES.length) + 7 * Math.floor(i / FIRST_NAMES.length)) %
          surnameOrder.length
      ];
    const hometown = HOMETOWNS[i % HOMETOWNS.length];
    const hasSign = rand() < 0.55;
    return {
      id: `resident-${i + 1}`,
      name: `${first} ${last}`,
      hometown: hometown[0],
      country: hometown[1],
      plotId: plot.id,
      address: `${plot.number} ${plot.street}`,
      zoneId: plot.zoneId,
      felt: FELT_COLORS[i % FELT_COLORS.length],
      hair: HAIR_STYLES[Math.floor(rand() * HAIR_STYLES.length)],
      hairColor: HAIR_COLORS[Math.floor(rand() * HAIR_COLORS.length)],
      outfit: OUTFITS[Math.floor(rand() * OUTFITS.length)],
      prop: PROPS[Math.floor(rand() * PROPS.length)],
      pose: POSES[Math.floor(rand() * POSES.length)],
      hasSign,
      globalMessage: hasSign ? messageDeck[signsDealt++ % messageDeck.length] : null,
      signKind: null,
      seed: true,
    };
  });

  // Asks and gives, dealt to the cast (lib/signKind.js): the
  // first sign holders in cast order take the deal, one wall
  // pick each as their sign, kinds alternating ask and give
  // down the wall. One pick per resident, because no two cast
  // sign holders ever share a sign line; the holders past the
  // deal keep the plain messages the deck gave them. The deal
  // is fixed data, not a draw, so the cast's other numbers
  // (faces, surnames, signs dealt) stand exactly as they were.
  const kindDeal = castKindDeal();
  let kindsDealt = 0;
  for (const r of residents) {
    if (!r.hasSign || kindsDealt >= kindDeal.length) continue;
    const dealt = kindDeal[kindsDealt++];
    r.signKind = dealt.kind;
    r.globalMessage = dealt.pick;
  }
  return residents;
}

export const PLOTS = buildPlots();
export const RESIDENTS = buildResidents(PLOTS);

export const PLOT_BY_ID = Object.fromEntries(PLOTS.map((p) => [p.id, p]));
export const RESIDENT_BY_PLOT = Object.fromEntries(RESIDENTS.map((r) => [r.plotId, r]));

// Founder: the first REAL resident from a town is that town's
// Founder in Feltville, one per town, for good. The title is
// computed over saved claims only. The seeded founding cast never
// carries it: they are invented neighbors, and a title spent on an
// invented person is a title a real first buyer cannot have.
export function normalizeHometownKey(hometown) {
  return String(hometown || "").trim().replace(/\s+/g, " ").toLowerCase();
}

// Given a mixed resident list (seeded cast plus claim shaped
// residents), returns a Map of resident id to the hometown as that
// resident wrote it, for the one real claim per town that arrived
// first. Claims are ordered by their created_at when they carry
// one; a claim with no timestamp sorts after timestamped ones, and
// list order breaks any remaining ties. Only residents flagged
// dbClaim count: a preview claim that never saved is not a
// resident, let alone a Founder.
export function founderByResidentId(residents) {
  const claims = (Array.isArray(residents) ? residents : [])
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => r && !r.seed && r.dbClaim);
  claims.sort((a, b) => {
    const ta = a.r.createdAt ? String(a.r.createdAt) : "";
    const tb = b.r.createdAt ? String(b.r.createdAt) : "";
    if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
    if (ta && !tb) return -1;
    if (!ta && tb) return 1;
    return a.idx - b.idx;
  });
  const firstByTown = new Map();
  for (const { r } of claims) {
    const key = normalizeHometownKey(r.hometown);
    if (!key || firstByTown.has(key)) continue;
    firstByTown.set(key, {
      id: r.id,
      hometown: String(r.hometown).trim().replace(/\s+/g, " "),
    });
  }
  const out = new Map();
  for (const { id, hometown } of firstByTown.values()) out.set(id, hometown);
  return out;
}

// Blocks: the one grouping the whole village reads. A block is the
// plots that share one street in one zone (plot.block carries the
// name, which is the street's name). The block id is zone plus
// street, so it stays unique even if two zones ever share a street
// name. Block completion for the Crew Shot panel, the block banner,
// and block holds (lib/holds.js, app/api/holds) all derive from
// BLOCKS, never from a second grouping invented elsewhere.
export function blockIdOf(plot) {
  return `${plot.zoneId}:${plot.street}`;
}

function buildBlocks() {
  const byId = new Map();
  for (const p of PLOTS) {
    const id = blockIdOf(p);
    if (!byId.has(id)) {
      byId.set(id, { id, name: p.block, zoneId: p.zoneId, street: p.street, plotIds: [] });
    }
    byId.get(id).plotIds.push(p.id);
  }
  return [...byId.values()];
}

export const BLOCKS = buildBlocks();
export const BLOCK_BY_ID = Object.fromEntries(BLOCKS.map((b) => [b.id, b]));
export const BLOCK_BY_PLOT = Object.fromEntries(PLOTS.map((p) => [p.id, blockIdOf(p)]));

export function zoneById(id) {
  return ZONES.find((z) => z.id === id);
}

export function tierOpenStats() {
  const pa = PLOTS.filter((p) => p.zoneId === "downtown" && p.price >= 15 && !p.prestige);
  const wf = PLOTS.filter((p) => p.zoneId === "harbour" && p.price >= 15 && !p.prestige);
  const open = (list) => list.filter((p) => !RESIDENT_BY_PLOT[p.id]).length;
  return {
    parkAvenue: { total: pa.length, open: open(pa) },
    waterfront: { total: wf.length, open: open(wf) },
  };
}

// The ten prestige properties with their live status against a
// resident map: open with a price, or claimed with its resident.
export function prestigeStatus(residentByPlot) {
  return PLOTS.filter((p) => p.prestige).map((p) => ({
    name: p.prestige,
    price: p.price,
    plot: p,
    resident: residentByPlot[p.id] || null,
  }));
}

// Per street counts for the Census, computed from the blocks and
// whoever lives on them, never written by hand. A block is one
// street in one zone, so a block count is a street count. Two
// numbers per street, kept apart on purpose: livedOn counts every
// resident on the street, the founding cast included (the Census
// counts homes lived on the same way in its zone list), while
// realClaimed counts saved claims by real people only, cast never
// included. A street is fullyClaimed only when real claims hold
// every home on it: a street full of cast is lived on, not
// claimed, and the Census may not say otherwise.
export function blockCounts(residentByPlot) {
  const byPlot = residentByPlot || {};
  return BLOCKS.map((block) => {
    let livedOn = 0;
    let realClaimed = 0;
    for (const id of block.plotIds) {
      const r = byPlot[id];
      if (!r) continue;
      livedOn++;
      if (!r.seed && r.dbClaim) realClaimed++;
    }
    const total = block.plotIds.length;
    return {
      block,
      total,
      livedOn,
      realClaimed,
      fullyClaimed: total > 0 && realClaimed === total,
    };
  });
}

// The published text filter. Everything a resident puts in front of
// the village passes through here: the global message on the sign,
// their name and hometown, their link labels, and the free text line
// in a render spec. Categories: profanity, sexual terms, drug terms,
// slurs and hate terms, and contact info or URLs inside the sign
// itself (the sign is a message, not a billboard for a phone number).
//
// Behavior is deliberately not silent mangling. The API checks each
// public field with publishedTextIssue and answers a 400 with the
// sign painter copy when a field trips, so the resident rewrites it
// in their own words. One soft exception, for the global message
// only: a single mild word (damn, hell, crap) is borderline rather
// than banned, and the server stars it and lets the sign go up.
// cleanMessage below keeps the old client side preview behavior of
// starring what it finds, so the builder preview matches.
export const SIGN_PAINTER_COPY = "The village sign painter cannot paint that one. Try another way of saying it.";

const MILD_WORDS = ["damn", "hell", "crap"];
const PROFANITY_WORDS = ["shit", "fuck", "bitch", "bastard", "piss", "dick", "cock", "cunt", "pussy", "whore", "slut", "asshole", "bullshit", "motherfucker"];
const SEXUAL_WORDS = ["sex", "porn", "porno", "xxx", "nude", "nudes", "naked", "horny", "erotic", "blowjob", "blow job", "handjob", "orgasm", "dildo", "vibrator", "boobs", "semen", "onlyfans"];
const DRUG_WORDS = ["marijuana", "weed", "cannabis", "cocaine", "heroin", "meth", "methamphetamine", "fentanyl", "mdma", "ecstasy", "lsd", "shrooms", "ketamine", "dope", "opioid", "opioids", "stoner", "stoned"];
const HATE_WORDS = ["nigger", "nigga", "faggot", "fag", "retard", "retarded", "kike", "spic", "chink", "tranny", "dyke"];

const HARD_CATEGORIES = [
  ["profanity", PROFANITY_WORDS],
  ["sexual", SEXUAL_WORDS],
  ["drugs", DRUG_WORDS],
  ["hate", HATE_WORDS],
];
const ALL_FILTER_WORDS = [...MILD_WORDS, ...PROFANITY_WORDS, ...SEXUAL_WORDS, ...DRUG_WORDS, ...HATE_WORDS];

function wordHit(text, word) {
  return new RegExp(`\\b${word}\\b`).test(text);
}

// Contact info and URLs do not belong on the sign: an email address,
// a web address, or a phone number shaped run of digits.
const CONTACT_PATTERNS = [
  /https?:\/\//,
  /\bwww\./,
  /\b[a-z0-9-]+\.(com|net|org|io|co|me|tv|gg|xyz|info|biz)\b/,
  /[^\s@]+@[^\s@]+\.[^\s@]+/,
  /(\+?\d[\s().-]*){7,}\d/,
];

// Inspect one public field. Returns null when the field is clean, or
// { category, mild } describing the trip. mild is true only when the
// field's sole offense is mild word(s); any hard category or contact
// info makes it a full trip.
export function publishedTextIssue(text) {
  const t = String(text || "").toLowerCase();
  if (!t.trim()) return null;
  for (const [category, words] of HARD_CATEGORIES) {
    if (words.some((w) => wordHit(t, w))) return { category, mild: false };
  }
  if (CONTACT_PATTERNS.some((re) => re.test(t))) return { category: "contact", mild: false };
  if (MILD_WORDS.some((w) => wordHit(t, w))) return { category: "profanity", mild: true };
  return null;
}

function starWords(text, words) {
  let out = String(text || "");
  for (const w of words) {
    out = out.replace(new RegExp(`\\b${w}\\b`, "gi"), "***");
  }
  return out;
}

// The one cleaned fallback: star just the mild words. Used server
// side for a borderline global message, nowhere else.
export function starMildWords(text) {
  return starWords(text, MILD_WORDS).trim();
}

export function cleanMessage(text) {
  return starWords(String(text || "").slice(0, 90), ALL_FILTER_WORDS).trim();
}
// Resident bio links: the plot doubles as a link in bio page. Links
// are public by design (they render on the plot for every visitor),
// so they are validated hard on the way in: at most 6, labels capped
// at 40 characters, urls must parse and be http or https. Anything
// else is stripped, never stored. A label left blank is prefilled
// from the domain (instagram.com becomes Instagram). One link may
// carry featured: true and renders as the big hero button on the
// resident card; the first flagged link wins. Entries are plain
// { label, url, featured? } objects today; a clicks count per link
// joins the shape in phase two analytics, nothing else changes.
export const MAX_LINKS = 6;
// Link features ride the plot tiers, bundled, never a subscription:
// a claim under the $5 tier gets the basic set (BASIC_LINK_LIMIT
// links, no featured flag, no embed). The $5 tier and everything
// above it, Prestige included, gets the full set.
export const BASIC_LINK_LIMIT = 3;

export function labelFromUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").replace(/^m\./, "");
    const first = host.split(".")[0];
    if (!first) return "";
    return first.charAt(0).toUpperCase() + first.slice(1);
  } catch {
    return "";
  }
}

// Well known adult and gambling domains never ride a plot page.
// Matching is on the hostname itself or any subdomain of it. Links
// to these are stripped by cleanLinks like any other invalid link.
const BLOCKED_LINK_DOMAINS = [
  "pornhub.com", "xvideos.com", "xhamster.com", "onlyfans.com", "chaturbate.com",
  "livejasmin.com", "brazzers.com", "redtube.com", "youporn.com",
  "bet365.com", "draftkings.com", "fanduel.com", "pokerstars.com", "bovada.com",
  "stake.com", "betway.com", "888casino.com", "williamhill.com",
];
export function isBlockedLinkDomain(hostname) {
  const host = String(hostname || "").toLowerCase();
  return BLOCKED_LINK_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

export function cleanLinks(input, limit = MAX_LINKS, allowFeatured = true) {
  if (!Array.isArray(input)) return [];
  const out = [];
  let featuredTaken = false;
  for (const entry of input) {
    if (out.length >= limit) break;
    if (!entry || typeof entry !== "object") continue;
    const url = String(entry.url || "").trim().slice(0, 500);
    if (!url) continue;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    if (isBlockedLinkDomain(parsed.hostname)) continue;
    let label = String(entry.label || "").trim().slice(0, 40);
    if (!label) label = labelFromUrl(url);
    if (!label) continue;
    const link = { label, url: parsed.toString() };
    if (allowFeatured && entry.featured && !featuredTaken) {
      link.featured = true;
      featuredTaken = true;
    }
    out.push(link);
  }
  return out;
}

// One optional media embed per resident: a YouTube, Spotify, or
// TikTok url. Rendered in v1 as a clean linked media card, never an
// iframed third party player. Anything off the allowlist is refused.
const EMBED_HOSTS = {
  "youtube.com": "YouTube",
  "www.youtube.com": "YouTube",
  "m.youtube.com": "YouTube",
  "youtu.be": "YouTube",
  "open.spotify.com": "Spotify",
  "spotify.com": "Spotify",
  "tiktok.com": "TikTok",
  "www.tiktok.com": "TikTok",
  "vm.tiktok.com": "TikTok",
};
export function embedPlatform(url) {
  try {
    return EMBED_HOSTS[new URL(url).hostname] || null;
  } catch {
    return null;
  }
}
export function cleanEmbedUrl(input) {
  const url = String(input || "").trim().slice(0, 500);
  if (!url) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!embedPlatform(parsed.toString())) return null;
  return parsed.toString();
}

// Resident card scenery: the card wears its plot's zone. Ground
// colors match the map's zone fills, so a Harbour card reads
// coastal and a Barstow card reads desert before a word is read.
export const ZONE_THEMES = {
  downtown: { ground: "#e8dcc3", mood: "City felt, plaza light" },
  suburbs: { ground: "#dce8cf", mood: "Lawn green, cul de sac calm" },
  harbour: { ground: "#cfe4e6", mood: "Coastal felt, harbour light" },
  lantern: { ground: "#f0dfba", mood: "Market glow, lantern warm" },
  overlook: { ground: "#ddd3e0", mood: "Hilltop dusk, long views" },
  farms: { ground: "#e3e6c8", mood: "Field felt, harvest light" },
  forest: { ground: "#cfe0cd", mood: "Pine shade, cabin quiet" },
  barstow: { ground: "#eed9b8", mood: "Desert felt, big sky" },
};
export function zoneTheme(zoneId) {
  return ZONE_THEMES[zoneId] || ZONE_THEMES.suburbs;
}

export function hasBlockedWord(text) {
  return publishedTextIssue(text) !== null;
}

// Hometown echo: typing a real place suggests the Feltville geography
// that echoes it. Simple keyword map, used by the builder and finder.
const ECHO_RULES = [
  { zone: "harbour", words: ["beach", "coast", "island", "maine", "florida", "seattle", "san diego", "honolulu", "cape", "bay", "port", "sail"] },
  { zone: "barstow", words: ["barstow", "desert", "arizona", "phoenix", "vegas", "nevada", "palm springs", "tucson", "mojave"] },
  { zone: "downtown", words: ["manhattan", "new york", "chicago", "boston", "downtown", "city", "brooklyn", "london", "tokyo"] },
  { zone: "farms", words: ["omaha", "iowa", "kansas", "nebraska", "farm", "fresno", "boise", "oklahoma", "tulsa", "amarillo"] },
  { zone: "forest", words: ["vermont", "oregon", "asheville", "boulder", "tahoe", "maine woods", "bend"] },
  { zone: "overlook", words: ["denver", "colorado", "utah", "salt lake", "reno", "bozeman", "jackson"] },
  { zone: "lantern", words: ["kyoto", "taipei", "hanoi", "bangkok", "seoul", "osaka", "lantern"] },
];
export function echoZoneFor(hometown) {
  const t = String(hometown || "").toLowerCase();
  for (const rule of ECHO_RULES) {
    if (rule.words.some((w) => t.includes(w))) return rule.zone;
  }
  return "suburbs";
}
