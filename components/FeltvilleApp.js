"use client";

import { useEffect, useMemo, useState } from "react";
import { PLOTS, RESIDENTS, ZONES, zoneById, cleanMessage } from "../lib/village";
import { checkoutUrlFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout";
import VillageMap from "./VillageMap";
import Builder from "./Builder";
import Directory from "./Directory";
import Census from "./Census";
import Puppet from "./Puppet";
import CrewShotPanel from "./CrewShot";

const DEFAULT_DRAFT = {
  name: "",
  hometown: "",
  email: "",
  usePhoto: true,
  photoUrl: "",
  photoName: "",
  puppetized: false,
  previewEmail: "",
  previewsUsed: 0,
  rerollsUsed: 0,
  felt: "#c96f4a",
  hair: "curls",
  hairColor: "#3a2a20",
  outfit: "harbour sweater",
  prop: "green lawn chair",
  pose: "wave",
  line: "",
  tier: "full",
  globalMessage: "",
};

// Sign add on: the $5 tier. Plots under $5 add $4 to reach the tier,
// plots at $5 and up carry the kit and the sign in their price.
export function claimTotal(plot, tier) {
  if (!plot) return 0;
  if (tier === "full" && plot.price < 5) return plot.price + 4;
  return plot.price;
}

export default function FeltvilleApp() {
  const [residents, setResidents] = useState(RESIDENTS);
  const [draft, setDraft] = useState(DEFAULT_DRAFT);
  const [selectedPlot, setSelectedPlot] = useState(null);
  const [claim, setClaim] = useState(null);
  const [nearPlotId, setNearPlotId] = useState(null);
  const [inviteNotice, setInviteNotice] = useState("");
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    const near = new URLSearchParams(window.location.search).get("near");
    if (near) {
      const r = RESIDENTS.find((x) => x.plotId === near);
      if (r) {
        setNearPlotId(near);
        setInviteNotice(`You have been invited to live next to ${r.name} at ${r.address}. Their plot is ringed on the map. Pick an open plot nearby and make it yours.`);
      }
    }
  }, []);

  const residentByPlot = useMemo(
    () => Object.fromEntries(residents.map((r) => [r.plotId, r])),
    [residents]
  );

  const selectedResident = selectedPlot ? residentByPlot[selectedPlot.id] : null;
  const total = claimTotal(selectedPlot, draft.tier);
  const checkoutUrl = selectedPlot ? checkoutUrlFor(total) || checkoutUrlFor(selectedPlot.price) : null;

  const doClaim = () => {
    if (!selectedPlot || selectedResident) return;
    const resident = {
      id: `resident-you-${selectedPlot.id}`,
      name: draft.name.trim() || "A New Neighbour",
      hometown: draft.hometown.trim() || "Somewhere",
      country: "",
      plotId: selectedPlot.id,
      address: `${selectedPlot.number} ${selectedPlot.street}`,
      zoneId: selectedPlot.zoneId,
      felt: draft.felt,
      hair: draft.hair,
      hairColor: draft.hairColor,
      outfit: draft.outfit,
      prop: draft.prop,
      pose: draft.pose,
      hasSign: draft.tier === "full",
      globalMessage: draft.tier === "full" ? cleanMessage(draft.globalMessage) || null : null,
      seed: false,
    };
    setResidents((rs) => [...rs, resident]);
    setClaim({ resident, plot: selectedPlot, total });
    setSelectedPlot(null);
  };

  const inviteLink = claim ? `${origin}/?near=${claim.plot.id}` : "";
  const claimBlockComplete = claim?.plot?.block
    ? PLOTS.filter((p) => p.block === claim.plot.block).every((p) => residentByPlot[p.id])
    : false;

  return (
    <main>
      <header className="siteHeader">
        <span className="wordmark">Feltville</span>
        <nav>
          <a href="#map">Map</a>
          <a href="#build">Build your puppet</a>
          <a href="#census">Census</a>
          <a href="#directory">Directory</a>
        </nav>
      </header>

      <section className="hero">
        <p className="eyebrow">Feltville. A global village of puppets.</p>
        <h1>The internet lost its neighborhoods. Here&apos;s yours.</h1>
        <p className="heroSub">
          Feltville is a village of puppetized humans on one shared map. Everyone gets a place: your own plot, at your own
          address, with your people living next to you, and a sign over your puppet carrying your message to the world.
        </p>
        <p className="heroSteps">Pick your geography. Build your puppet. Claim your plot.</p>
        <p className="heroPrice">The puppet is free. The land is what you pay for, from $1 at the desert edge to $25 on Park Avenue, and one Castle on the Hill at $1,000.</p>
      </section>

      {inviteNotice ? <p className="inviteBanner">{inviteNotice}</p> : null}

      <section id="map" className="section">
        <h2>The village</h2>
        <p className="sectionLede">
          One open map, every plot claimable from day one. Downtown and the Harbour are filling first, the suburbs travel in
          crews, and Barstow has a proud little cluster nobody expected. Click any open plot to claim it.
        </p>
        <VillageMap
          plots={PLOTS}
          residentByPlot={residentByPlot}
          selectedPlotId={selectedPlot?.id}
          nearPlotId={nearPlotId}
          onSelectPlot={(p) => {
            setSelectedPlot(p);
            setClaim(null);
          }}
        />

        {selectedPlot && !selectedResident ? (
          <div className="claimPanel">
            <h3>
              {selectedPlot.prestige ? `${selectedPlot.prestige}, ` : ""}
              {selectedPlot.number} {selectedPlot.street}, {zoneById(selectedPlot.zoneId)?.name}
            </h3>
            {selectedPlot.prestige ? (
              <p className="prestigeNote">
                A Prestige property: one of one, the largest kind of plot on the map, with the landmark vignette and a gold
                deed. When it goes, it goes forever.
              </p>
            ) : null}
            <p>
              Plot price ${selectedPlot.price}.{" "}
              {draft.tier === "full"
                ? `With the $5 tier (dress up kit and your global message sign): $${total} all in.`
                : "Plot only tier: no sign. Switch to the $5 tier in the builder to add the dress up kit and your sign."}
            </p>
            <button type="button" className="claimBtn" onClick={doClaim}>
              Claim this plot, preview
            </button>
            {selectedPlot.prestige && !checkoutUrl ? (
              <p className="placeholderNote">
                Prestige checkout links are not live yet, so a claim here is a preview only: no payment is taken and the
                property is not reserved. The standard plot links below are live.
              </p>
            ) : (
              <p className="placeholderNote">{CHECKOUT_PLACEHOLDER_NOTE}</p>
            )}
            {checkoutUrl ? <p className="placeholderNote">Checkout: {checkoutUrl}</p> : null}
          </div>
        ) : null}

        {selectedPlot && selectedResident ? (
          <div className="claimPanel">
            <h3>
              {selectedResident.name} lives here, {selectedPlot.number} {selectedPlot.street}
            </h3>
            {selectedPlot.prestige ? (
              <p className="prestigeNote">{selectedPlot.prestige}. One of one, and it has its resident.</p>
            ) : null}
            <p>
              From {selectedResident.hometown}
              {selectedResident.country ? `, ${selectedResident.country}` : ""}. Prop: {selectedResident.prop}. Wearing a{" "}
              {selectedResident.outfit}.
            </p>
            {selectedResident.globalMessage ? (
              <p className="residentSign">&ldquo;{selectedResident.globalMessage}&rdquo;</p>
            ) : (
              <p>No sign over this puppet. The plot only tier keeps it quiet.</p>
            )}
          </div>
        ) : null}

        {claim ? (
          <>
          <div className="deedWrap">
            <div className={claim.plot.prestige ? "deed deedGold" : "deed"}>
              <p className="deedEyebrow">
                {claim.plot.prestige
                  ? `Feltville gold deed, ${claim.plot.prestige}, preview claim, no payment taken`
                  : "Feltville deed, preview claim, no payment taken"}
              </p>
              <h3>{claim.resident.name}</h3>
              <p>
                From {claim.resident.hometown}. Now living at {claim.resident.address}, {zoneById(claim.plot.zoneId)?.name}.
              </p>
              {claim.plot.prestige ? (
                <p className="prestigeNote">
                  {claim.plot.prestige}: one of one in all of Feltville, claimed at ${claim.plot.price} with the landmark
                  vignette included.
                </p>
              ) : null}
              <p>
                Plot {claim.plot.id} · ${claim.total} · {claim.resident.hasSign ? "With dress up kit and sign" : "Plot only"}
              </p>
              {claim.resident.globalMessage ? (
                <p className="deedMessage">Their message to the world: &ldquo;{claim.resident.globalMessage}&rdquo;</p>
              ) : null}
            </div>
            <div className="shareCard">
              <svg viewBox="-70 -110 140 150" className="shareSvg" aria-label="Your puppet on its share card">
                <Puppet resident={claim.resident} x={0} y={20} s={1.1} showSign />
              </svg>
              <p>
                <strong>I live in Feltville.</strong> {claim.resident.address}. From {claim.resident.hometown}.
              </p>
              {claim.resident.globalMessage ? <p>&ldquo;{claim.resident.globalMessage}&rdquo;</p> : null}
              <label className="field">
                <span>Your live next to me link. Send it to your people:</span>
                <input readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
              </label>
              <button
                type="button"
                className="claimBtn"
                onClick={() => {
                  if (navigator.clipboard) navigator.clipboard.writeText(inviteLink);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy invite link"}
              </button>
              <p className="placeholderNote">When three neighbours move in next to you, you earn Founder of the Block status. Status, never cash.</p>
            </div>
          </div>
          <CrewShotPanel
            variant={claimBlockComplete ? "block" : "commission"}
            blockName={claimBlockComplete ? claim.plot.block : null}
          />
          </>
        ) : null}
      </section>

      <section id="build" className="section">
        <h2>Build your puppet</h2>
        <p className="sectionLede">
          Free to build, free to play with. Guided choices, not a blank prompt box, and the final puppetized render happens
          once, when you claim your plot.
        </p>
        <Builder draft={draft} onChange={setDraft} />
      </section>

      <section id="census" className="section">
        <h2>The Puppet Census</h2>
        <Census plots={PLOTS} residents={residents} residentByPlot={residentByPlot} />
      </section>

      <section id="directory" className="section">
        <h2>The Directory</h2>
        <p className="sectionLede">Every resident, their real hometown, their Feltville address, and the message on their sign.</p>
        <Directory residents={residents} />
      </section>

      <section className="section">
        <h2>Prices follow the land</h2>
        <ul className="priceList">
          {ZONES.map((z) => {
            const prices = PLOTS.filter((p) => p.zoneId === z.id).map((p) => p.price);
            const lo = Math.min(...prices);
            const hi = Math.max(...prices);
            return (
              <li key={z.id}>
                <span>
                  <strong>{z.name}</strong> · {z.blurb}
                </span>
                <span>{lo === hi ? `$${lo}` : `$${lo} to $${hi}`}</span>
              </li>
            );
          })}
        </ul>
        <p className="sectionLede">
          The $5 tier adds the full dress up kit and the sign with your global message. A crew that claims every plot on one
          block gets the block banner. Gift a plot for $5 and the recipient gets the reveal link and builds their own puppet.
        </p>
        <p className="sectionLede">
          Above every tier sits Prestige: ten one of one named properties at fixed prices, from The Oasis in Barstow at $100
          to The Castle on the Hill at $1,000. Each includes the largest plots on the map, a landmark vignette, and a gold
          deed. None of the ten is ever seeded, all ten open for buyers.
        </p>
      </section>

      <section className="section">
        <h2>The village grows</h2>
        <p className="sectionLede">
          When a neighbourhood fills up, the world grows: new territory, more plots, same village, attached to the same map.
          Residents get first dibs on new territory, bounded on purpose: one plot per resident, in a 48 hour residents only
          window, at normal prices, and half of the new territory&apos;s landmark tier is held back for the public opening.
          Nobody whales the new map, and being an early resident is worth something real.
        </p>
        <p className="sectionLede">
          No password accounts. Your email at checkout is your resident identity, and a magic link in your inbox is what
          unlocks your dibs claim when new land opens.
        </p>
      </section>

      <footer className="siteFooter">
        <p>Feltville. A global village of puppets. An invented place, drawn once and lived in by everyone.</p>
        <p>Seeded residents on this map are the founding cast. They are neighbours, not sales figures, and the Census never counts them as paying customers.</p>
      </footer>
    </main>
  );
}
