"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { PLOTS, PLOT_BY_ID, RESIDENTS, ZONES, zoneById, cleanMessage, cleanLinks, cleanEmbedUrl, MAX_LINKS, BASIC_LINK_LIMIT } from "../lib/village";
import { checkoutUrlFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout";
import VillageMap from "./VillageMap";
import Builder from "./Builder";
import Directory from "./Directory";
import Census from "./Census";
import Puppet from "./Puppet";
import CrewShotPanel from "./CrewShot";
import ResidentCard from "./ResidentCard";

const DEFAULT_DRAFT = {
  name: "",
  hometown: "",
  email: "",
  usePhoto: true,
  photoUrl: "",
  photoName: "",
  photoData: "",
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
  links: [],
  embedUrl: "",
};

// A saved claim from the village register, shaped like a seeded
// resident so the map, Directory, and Census treat it identically.
// DB claims carry links and an embed; seeded residents never do.
function claimToResident(c) {
  const plot = PLOT_BY_ID[c.plot_id];
  if (!plot) return null;
  const puppet = c.puppet && typeof c.puppet === "object" ? c.puppet : {};
  return {
    id: `claim-${c.plot_id}`,
    claimId: typeof c.id === "number" ? c.id : null,
    renderStatus: c.render_status || "none",
    puppetImageUrl: c.puppet_image_url || "",
    renderId: c.render_id || null,
    proofUrl: c.proof_url || "",
    name: c.resident_name || "A New Neighbour",
    hometown: c.hometown || "Somewhere",
    country: c.country || "",
    plotId: c.plot_id,
    address: `${plot.number} ${plot.street}`,
    zoneId: plot.zoneId,
    felt: puppet.felt || "#c96f4a",
    hair: puppet.hair || "curls",
    hairColor: puppet.hairColor || "#3a2a20",
    outfit: puppet.outfit || "harbour sweater",
    prop: puppet.prop || "green lawn chair",
    pose: puppet.pose || "wave",
    hasSign: Boolean(c.message),
    globalMessage: c.message || null,
    links: Array.isArray(c.links) ? c.links : [],
    embedUrl: c.embed_url || "",
    seed: false,
    dbClaim: true,
  };
}

// QR code for the plot link, drawn locally by the qrcode package.
// No external QR service is ever called.
function PlotQr({ value }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: 168 }, (err, url) => {
      if (live && !err && url) setSrc(url);
    });
    return () => {
      live = false;
    };
  }, [value]);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR code for your plot link" className="plotQr" />;
}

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
  const [claimNotice, setClaimNotice] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimsLoaded, setClaimsLoaded] = useState(false);
  const [pendingPlotId, setPendingPlotId] = useState(null);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  // Puppet workshop sends this session: {state, message, renderId,
  // claimId}. claimId is null for a preview puppetize from the
  // builder, and the saved claim's id for a post claim send.
  const [photoSend, setPhotoSend] = useState({ state: "idle", message: "", renderId: null, claimId: null });

  // Load saved claims from the village register and merge them over
  // the seeded cast: a DB claim wins its plot, everywhere on the site.
  // Any failure (no database, network down) leaves the seeded village
  // standing exactly as it was.
  const loadClaims = useCallback(async () => {
    try {
      const res = await fetch("/api/claims");
      if (!res.ok) return;
      const data = await res.json();
      const claimResidents = (Array.isArray(data?.claims) ? data.claims : [])
        .map(claimToResident)
        .filter(Boolean);
      if (claimResidents.length) {
        const claimedPlots = new Set(claimResidents.map((r) => r.plotId));
        setResidents((prev) => [...prev.filter((r) => !claimedPlots.has(r.plotId)), ...claimResidents]);
      }
    } catch {
      // Seeded only is a fine village.
    } finally {
      setClaimsLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  useEffect(() => {
    setOrigin(window.location.origin);
    const params = new URLSearchParams(window.location.search);
    const near = params.get("near");
    if (near) {
      const r = RESIDENTS.find((x) => x.plotId === near);
      if (r) {
        setNearPlotId(near);
        setInviteNotice(`You have been invited to live next to ${r.name} at ${r.address}. Their plot is ringed on the map. Pick an open plot nearby and make it yours.`);
      }
    }
    const plotParam = params.get("plot");
    if (plotParam && PLOT_BY_ID[plotParam]) setPendingPlotId(plotParam);
  }, []);

  // Deep link: /?plot=<plotId> is the bio link a resident pastes into
  // their social profiles. Once the register has loaded, open the map
  // on that plot with its card showing.
  useEffect(() => {
    if (!pendingPlotId || !claimsLoaded) return;
    const plot = PLOT_BY_ID[pendingPlotId];
    setPendingPlotId(null);
    if (!plot) return;
    setSelectedPlot(plot);
    setNearPlotId(plot.id);
    document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
  }, [pendingPlotId, claimsLoaded]);

  const residentByPlot = useMemo(
    () => Object.fromEntries(residents.map((r) => [r.plotId, r])),
    [residents]
  );

  const selectedResident = selectedPlot ? residentByPlot[selectedPlot.id] : null;
  const total = claimTotal(selectedPlot, draft.tier);
  const checkoutUrl = selectedPlot ? checkoutUrlFor(total) || checkoutUrlFor(selectedPlot.price) : null;

  const openPlot = (plot) => {
    setSelectedPlot(plot);
    setClaim(null);
    setNearPlotId(plot.id);
    document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
  };

  // The nearest claimed plots to a resident, for the Meet my
  // neighbours strip on their card.
  const neighboursFor = (resident) => {
    const mine = PLOT_BY_ID[resident.plotId];
    if (!mine) return [];
    const dist = (p) => (p.x - mine.x) ** 2 + (p.y - mine.y) ** 2;
    return residents
      .filter((r) => r.plotId !== resident.plotId)
      .map((r) => ({ resident: r, plot: PLOT_BY_ID[r.plotId] }))
      .filter((x) => x.plot)
      .sort((a, b) => dist(a.plot) - dist(b.plot))
      .slice(0, 4);
  };

  // Confirm step: the claim is saved to the village register BEFORE
  // the deed is shown. A 409 means someone claimed the plot first:
  // say so plainly and send them back to the map. Any other failure
  // (register unreachable, no email yet) falls back to the previous
  // preview only behaviour, and the deed says so honestly.
  const doClaim = async () => {
    if (!selectedPlot || selectedResident || claimBusy) return;
    const plot = selectedPlot;
    // Effective tier for link features, mirroring the server rule:
    // plots at $5 and up carry the full set in their price, cheaper
    // plots reach it through the $5 tier choice in the builder.
    const fullTierClaim = plot.price >= 5 || draft.tier === "full";
    const resident = {
      id: `resident-you-${plot.id}`,
      name: draft.name.trim() || "A New Neighbour",
      hometown: draft.hometown.trim() || "Somewhere",
      country: "",
      plotId: plot.id,
      address: `${plot.number} ${plot.street}`,
      zoneId: plot.zoneId,
      felt: draft.felt,
      hair: draft.hair,
      hairColor: draft.hairColor,
      outfit: draft.outfit,
      prop: draft.prop,
      pose: draft.pose,
      hasSign: draft.tier === "full",
      globalMessage: draft.tier === "full" ? cleanMessage(draft.globalMessage) || null : null,
      links: cleanLinks(draft.links, fullTierClaim ? MAX_LINKS : BASIC_LINK_LIMIT, fullTierClaim),
      embedUrl: fullTierClaim ? cleanEmbedUrl(draft.embedUrl) || "" : "",
      seed: false,
      dbClaim: false,
    };

    const email = (draft.email || "").trim().toLowerCase();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    let persisted = false;
    let savedClaimId = null;

    if (emailOk) {
      setClaimBusy(true);
      try {
        const res = await fetch("/api/claims", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plotId: plot.id,
            email,
            name: resident.name,
            hometown: resident.hometown,
            country: "",
            message: resident.globalMessage || "",
            price: total,
            puppet: {
              felt: resident.felt,
              hair: resident.hair,
              hairColor: resident.hairColor,
              outfit: resident.outfit,
              prop: resident.prop,
              pose: resident.pose,
            },
            links: resident.links,
            embedUrl: resident.embedUrl,
          }),
        });
        if (res.status === 409) {
          setClaimBusy(false);
          setClaimNotice(
            "That plot was just claimed by someone else. The register has been refreshed, so pick another plot and make it yours."
          );
          setSelectedPlot(null);
          loadClaims();
          return;
        }
        if (res.status === 400) {
          // A refused field (the published text filter, a tier rule)
          // is shown, never silently swallowed into a preview claim.
          const data = await res.json().catch(() => null);
          setClaimBusy(false);
          setClaimNotice(data?.error || "That claim could not be saved. Check the builder and try again.");
          return;
        }
        if (res.ok) {
          persisted = true;
          resident.dbClaim = true;
          resident.id = `claim-${plot.id}`;
          const data = await res.json().catch(() => null);
          if (typeof data?.claim?.id === "number") {
            savedClaimId = data.claim.id;
            resident.claimId = savedClaimId;
          }
        }
      } catch {
        // Register unreachable: preview fallback below.
      }
      setClaimBusy(false);
    }

    setResidents((rs) => [...rs, resident]);
    setClaim({ resident, plot, total, persisted, fullTier: fullTierClaim, claimId: savedClaimId });
    setSelectedPlot(null);
  };

  // Send the uploaded photo plus the current puppet spec to the
  // workshop. Generation is automated against the Feltville style
  // bar, so the proof usually comes straight back; the resident
  // approving that proof is the gate, and nothing moves in without
  // it. If generation cannot run, the render waits in the queue.
  const sendToWorkshop = async (claimId) => {
    const email = (draft.email || "").trim().toLowerCase();
    if (!draft.photoData || !email || photoSend.state === "sending") return;
    setPhotoSend({ state: "sending", message: "", renderId: null, claimId: claimId ?? null });
    try {
      const res = await fetch("/api/renders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          claimId: claimId ?? undefined,
          photoData: draft.photoData,
          spec: {
            outfit: draft.outfit,
            prop: draft.prop,
            pose: draft.pose,
            freeText: draft.line,
            felt: draft.felt,
            hair: draft.hair,
            hairColour: draft.hairColor,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPhotoSend({
          state: "error",
          message: data?.error || "The workshop could not take your photo just now. Try again in a moment.",
          renderId: null,
          claimId: claimId ?? null,
        });
        return;
      }
      setPhotoSend({
        state: data.status === "proof_ready" ? "proof_ready" : "queued",
        message: "",
        renderId: data.id,
        claimId: claimId ?? null,
      });
      if (claimId) loadClaims();
    } catch {
      setPhotoSend({
        state: "error",
        message: "The workshop could not take your photo just now. Try again in a moment.",
        renderId: null,
        claimId: claimId ?? null,
      });
    }
  };

  const inviteLink = claim ? `${origin}/?near=${claim.plot.id}` : "";
  // The plot link is the shareable /p/<plotId> route: it carries the
  // resident's own OG card into every share, and lands humans in the
  // village on this plot. The deed shows it and the QR encodes it.
  const plotLink = claim ? `${origin}/p/${claim.plot.id}` : "";
  const claimBlockComplete = claim?.plot?.block
    ? PLOTS.filter((p) => p.block === claim.plot.block).every((p) => residentByPlot[p.id])
    : false;

  return (
    <main id="top">
      <header className="siteHeader">
        <a href="#top" className="brandHome" aria-label="Feltville home">
          <img className="brandLockup" src="/brand/feltville-lockup-horizontal.svg" alt="Feltville" width="144" height="40" />
        </a>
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
      {claimNotice ? <p className="claimNotice">{claimNotice}</p> : null}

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
            <label className="field">
              <span>Your email. It is your resident identity, no password, and it saves your claim in the village register.</span>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                placeholder="you@example.com"
                maxLength={80}
              />
            </label>
            <button type="button" className="claimBtn" onClick={doClaim} disabled={claimBusy}>
              {claimBusy ? "Saving your claim..." : "Claim this plot"}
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
          <ResidentCard
            resident={selectedResident}
            plot={selectedPlot}
            neighbours={neighboursFor(selectedResident)}
            onOpenPlot={openPlot}
            emailHint={draft.email}
            onRenderChanged={loadClaims}
          />
        ) : null}

        {claim ? (
          <>
          <div className="deedWrap">
            <div className={claim.plot.prestige ? "deed deedGold" : "deed"}>
              <p className="deedEyebrow">
                {claim.persisted
                  ? claim.plot.prestige
                    ? `Feltville gold deed, ${claim.plot.prestige}, claim saved in the village register, no payment taken`
                    : "Feltville deed, claim saved in the village register, no payment taken"
                  : claim.plot.prestige
                    ? `Feltville gold deed, ${claim.plot.prestige}, preview claim, no payment taken`
                    : "Feltville deed, preview claim, no payment taken"}
              </p>
              {!claim.persisted ? (
                <p className="placeholderNote">
                  The village register could not save this claim just now, so this deed is a preview only and the plot is
                  not reserved yet. Add your email in the claim panel and claim again to save it for real.
                </p>
              ) : null}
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
              <label className="field">
                <span>Your plot link, put it in your bio:</span>
                <input readOnly value={plotLink} onFocus={(e) => e.target.select()} />
              </label>
              {claim.fullTier ? (
                <>
                  <PlotQr value={plotLink} />
                  <p className="placeholderNote">
                    That link and its QR code open the map right on your plot, with your page showing. Anywhere you
                    share it, the preview card shows your puppet and your plot. Stick it in your social profiles and
                    let people come visit.
                  </p>
                </>
              ) : (
                <p className="placeholderNote">
                  That link opens the map right on your plot, with your page showing. Stick it in your social profiles
                  and let people come visit. The $5 tier adds a QR code of it here on your deed.
                </p>
              )}
              {claim.claimId ? (
                <div className="workshopBox">
                  <p className="workshopTitle">Your puppet</p>
                  {photoSend.claimId === claim.claimId && (photoSend.state === "queued" || photoSend.state === "proof_ready") ? (
                    <p className="renderStatusNote">
                      {photoSend.state === "proof_ready"
                        ? "Your proof is ready. It is on your plot card above, waiting for your approval."
                        : "Puppet in the workshop. Your puppet is being made, and you approve the proof before your puppet moves in."}
                    </p>
                  ) : draft.photoData ? (
                    <>
                      <p className="placeholderNote">
                        Your puppet is made to the Feltville standard, from your photo. Send the photo now and the proof
                        comes back here, to this plot. You approve the proof before your puppet moves in.
                      </p>
                      <button
                        type="button"
                        className="claimBtn"
                        onClick={() => sendToWorkshop(claim.claimId)}
                        disabled={photoSend.state === "sending"}
                      >
                        {photoSend.state === "sending" && photoSend.claimId === claim.claimId
                          ? "Sending to the workshop..."
                          : "Send my photo to be puppetized"}
                      </button>
                      {photoSend.state === "error" && photoSend.claimId === claim.claimId ? (
                        <p className="placeholderNote">{photoSend.message}</p>
                      ) : null}
                    </>
                  ) : (
                    <p className="placeholderNote">
                      Add a photo in the builder above and send it to the workshop, and your puppet gets made to the
                      Feltville standard. You approve the proof before your puppet moves in.
                    </p>
                  )}
                </div>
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
        <Builder
          draft={draft}
          onChange={setDraft}
          linkTierFull={draft.tier === "full" || (selectedPlot?.price ?? 0) >= 5}
          onSendPhoto={() => sendToWorkshop(null)}
          photoSend={photoSend.claimId === null ? photoSend : { state: "idle", message: "" }}
        />
      </section>

      <section id="census" className="section">
        <h2>The Puppet Census</h2>
        <Census plots={PLOTS} residents={residents} residentByPlot={residentByPlot} />
      </section>

      <section id="directory" className="section">
        <h2>The Directory</h2>
        <p className="sectionLede">Every resident, their real hometown, their Feltville address, and the message on their sign.</p>
        <Directory
          residents={residents}
          onOpenResident={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) openPlot(p);
          }}
        />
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
