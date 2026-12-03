// Where an old one page address belongs now that the village
// is pages. Before the split, everything lived at / and the
// address carried the whole visit: a proof letter pointed at
// /?render=<id>#build, a deed's live next to me link at
// /?near=<plotId>, a gift reveal at /?gift=<token>&plot=<id>,
// a crew invite at /?block=<id>&invite=<token>, and Stripe
// sent a paid visitor back to /?paid=1. Those links are out
// in the world and they keep working: the Home page reads the
// address through this helper and sends the visitor on to the
// page that owns the job now. Pure and total: a string in, a
// path or null out, null meaning the address names nothing
// the old page would have acted on.
//
// The order is the meaning. A gift link carries a plot too,
// and the gift wins, because the claim it unlocks lives on
// the Build page. An invite riding a plot or a block is also
// a claim in waiting, so it goes to Build with the token
// intact. A bare plot or a near link is a visit, and visits
// live on The Village page, on the map, zoomed to the home.

export function legacyTargetFor(search = "", hash = "") {
  const raw = typeof search === "string" ? search : "";
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const enc = encodeURIComponent;

  const gift = params.get("gift");
  if (gift) {
    const plot = params.get("plot");
    return `/build?gift=${enc(gift)}${plot ? `&plot=${enc(plot)}` : ""}`;
  }

  const render = params.get("render");
  const hashName = typeof hash === "string" ? hash.replace(/^#/, "") : "";
  if (render || hashName === "build") {
    return render ? `/build?render=${enc(render)}` : "/build";
  }

  if (params.get("paid") === "1") return "/build?paid=1";

  const invite = params.get("invite");
  if (invite) {
    const block = params.get("block");
    const plot = params.get("plot");
    if (block) return `/build?block=${enc(block)}&invite=${enc(invite)}`;
    if (plot) return `/build?plot=${enc(plot)}&invite=${enc(invite)}`;
  }

  const plot = params.get("plot");
  if (plot) return `/village?plot=${enc(plot)}`;

  const near = params.get("near");
  if (near) return `/village?near=${enc(near)}`;

  return null;
}
