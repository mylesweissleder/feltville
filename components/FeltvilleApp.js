"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { PLOTS, PLOT_BY_ID, RESIDENTS, ZONES, zoneById, zoneTheme, cleanMessage, cleanLinks, cleanEmbedUrl, MAX_LINKS, BASIC_LINK_LIMIT, BLOCK_BY_ID, BLOCK_BY_PLOT } from "../lib/village";
import { checkoutUrlFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout";
import { holdDaysLeft } from "../lib/holds";
import VillageMap from "./VillageMap";
import Builder from "./Builder";
import Directory from "./Directory";
import Census from "./Census";
import { assignFaces } from "../lib/faces";
import { FACES } from "../lib/facesData";
import { BarePlotScene } from "./PlotScene";
import CrewShotPanel from "./CrewShot";
import ResidentCard from "./ResidentCard";
import HoldPanel from "./HoldPanel";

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
  // Block holds: the active holds from the register (public shape,
  // never a token among them), the crew invite this visitor arrived
  // with, and the hold tokens this browser itself holds. Tokens live
  // in localStorage because the register never hands them back out:
  // having the token is what makes you crew.
  const [holds, setHolds] = useState([]);
  const [invite, setInvite] = useState(null);
  const [pendingBlockId, setPendingBlockId] = useState(null);
  const [holdTokens, setHoldTokens] = useState({});

  const rememberHoldToken = useCallback((blockId, token) => {
    if (!blockId || !token) return;
    setHoldTokens((prev) => {
      if (prev[blockId] === token) return prev;
      const next = { ...prev, [blockId]: token };
      try {
        window.localStorage.setItem("fv-hold-tokens", JSON.stringify(next));
      } catch {
        // A browser that will not keep it just asks again next time.
      }
      return next;
    });
  }, []);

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

  // Active block holds from the register, public shape only. Any
  // failure leaves the village standing with no holds shown.
  const loadHolds = useCallback(async () => {
    try {
      const res = await fetch("/api/holds");
      if (!res.ok) return;
      const data = await res.json();
      setHolds(Array.isArray(data?.holds) ? data.holds : []);
    } catch {
      // No holds list is a fine village too.
    }
  }, []);

  useEffect(() => {
    loadHolds();
  }, [loadHolds]);

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const saved = JSON.parse(window.localStorage.getItem("fv-hold-tokens") || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) setHoldTokens(saved);
    } catch {
      // No saved crew tokens in this browser yet.
    }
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
    // A crew invite link: /?block=<blockId>&invite=<token>, or the
    // same token riding a plot link, /?plot=<plotId>&invite=<token>.
    // The token is kept and sent with any claim on that block; the
    // server checks it against the hold.
    const inviteTok = params.get("invite");
    const blockParam = params.get("block");
    if (inviteTok && blockParam && BLOCK_BY_ID[blockParam]) {
      setInvite({ blockId: blockParam, token: inviteTok });
      setPendingBlockId(blockParam);
    } else if (inviteTok && plotParam && PLOT_BY_ID[plotParam]) {
      setInvite({ blockId: BLOCK_BY_PLOT[plotParam], token: inviteTok });
    }
  }, []);

  // A token that arrives in a link becomes this browser's crew key
  // for that block, so the deed and the resident card can show the
  // invite link again later.
  useEffect(() => {
    if (invite?.blockId && invite?.token) rememberHoldToken(invite.blockId, invite.token);
  }, [invite, rememberHoldToken]);

  const residentByPlot = useMemo(
    () => Object.fromEntries(residents.map((r) => [r.plotId, r])),
    [residents]
  );

  // A block invite lands the friend on the block itself: once the
  // register has loaded, open the first open plot there.
  useEffect(() => {
    if (!pendingBlockId || !claimsLoaded) return;
    const block = BLOCK_BY_ID[pendingBlockId];
    setPendingBlockId(null);
    if (!block) return;
    const firstOpen = block.plotIds.map((id) => PLOT_BY_ID[id]).find((p) => p && !residentByPlot[p.id]);
    if (firstOpen) setPendingPlotId(firstOpen.id);
  }, [pendingBlockId, claimsLoaded, residentByPlot]);

  // Name the crew in the banner once the holds list lands.
  useEffect(() => {
    if (!invite?.blockId) return;
    const block = BLOCK_BY_ID[invite.blockId];
    const hold = holds.find((h) => h.block_id === invite.blockId);
    if (!block || !hold) return;
    setInviteNotice(
      `You have an invite from the ${hold.crew_name} crew. The open plots on ${block.name} are held for their friends. Pick a held plot on that block and claim it with this invite.`
    );
  }, [invite, holds]);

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

  // Felt faces, assigned exactly as the map assigns them, so a
  // resident wears the same face on their card as on their plot.
  // A finished workshop render wins over the felt face, as on the map.
  const faceByResident = useMemo(() => assignFaces(residents, PLOT_BY_ID), [residents]);
  const imgForResident = useCallback(
    (r) => (r ? r.puppetImageUrl || FACES[faceByResident[r.id] ?? 0] : ""),
    [faceByResident]
  );

  const holdByBlock = useMemo(
    () => Object.fromEntries(holds.map((h) => [h.block_id, h])),
    [holds]
  );
  const holdByPlotId = useMemo(() => {
    const out = {};
    for (const h of holds) {
      for (const pid of h.held_plot_ids || []) out[pid] = h;
    }
    return out;
  }, [holds]);
  // Real claims per block: saved register claims only. The seeded
  // founding cast never counts toward starting a hold.
  const blockClaimCounts = useMemo(() => {
    const counts = {};
    for (const r of residents) {
      if (!r.dbClaim || r.seed) continue;
      const b = BLOCK_BY_PLOT[r.plotId];
      if (b) counts[b] = (counts[b] || 0) + 1;
    }
    return counts;
  }, [residents]);
  // The invite token this browser holds for a block, if any: one it
  // saved earlier, or the one in the link it just arrived with.
  const tokenForBlock = (blockId) =>
    holdTokens[blockId] || (invite && invite.blockId === blockId ? invite.token : null);

  const selectedResident = selectedPlot ? residentByPlot[selectedPlot.id] : null;
  const selectedHold = selectedPlot ? holdByPlotId[selectedPlot.id] || null : null;
  // The nearest open plot to a claimed one: the plot next door, for
  // the quiet line at the foot of the resident card.
  const nextDoorPlot = useMemo(() => {
    if (!selectedPlot || !selectedResident) return null;
    let best = null;
    let bestDist = Infinity;
    for (const p of PLOTS) {
      if (p.id === selectedPlot.id || residentByPlot[p.id]) continue;
      const d = (p.x - selectedPlot.x) ** 2 + (p.y - selectedPlot.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }, [selectedPlot, selectedResident, residentByPlot]);
  // The nearest resident to an open plot: who you would live next
  // to, shown in the open plot's scene.
  const nearestResident = useMemo(() => {
    if (!selectedPlot || selectedResident) return null;
    let best = null;
    let bestDist = Infinity;
    for (const r of residents) {
      const p = PLOT_BY_ID[r.plotId];
      if (!p) continue;
      const d = (p.x - selectedPlot.x) ** 2 + (p.y - selectedPlot.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }, [selectedPlot, selectedResident, residents]);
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
            inviteToken: tokenForBlock(BLOCK_BY_PLOT[plot.id]) || undefined,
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
            "That plot was just claimed by someone else. The map is up to date now, so pick another plot and make it yours."
          );
          setSelectedPlot(null);
          loadClaims();
          return;
        }
        if (res.status === 400 || res.status === 403) {
          // A refused field (the published text filter, a tier rule)
          // or a held plot claimed without its crew invite is shown,
          // never silently swallowed into a preview claim.
          const data = await res.json().catch(() => null);
          setClaimBusy(false);
          setClaimNotice(data?.error || "That claim could not be saved. Check the builder and try again.");
          loadHolds();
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
    // A claim can fill a held block (which releases its hold) or be
    // the claim that makes a block ready to hold. Refresh either way.
    if (persisted) loadHolds();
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
          Feltville is a village on one shared map, full of people turned into puppets. You get your own plot and your
          own address. Your friends can live right next to you. A sign over your puppet shows your message to the world.
        </p>
        <p className="heroSteps">Pick your geography. Build your puppet. Claim your plot.</p>
        <p className="heroPrice">Your puppet is free. You pay for the land. Plots run from $1 at the desert edge to $25 on Park Avenue. The Castle on the Hill is $1,000.</p>
      </section>

      {inviteNotice ? <p className="inviteBanner">{inviteNotice}</p> : null}
      {claimNotice ? <p className="claimNotice">{claimNotice}</p> : null}

      <section id="map" className="section">
        <h2>The village</h2>
        <p className="sectionLede">
          One open map. Every plot can be claimed from day one. Downtown and the Harbour are filling up first. Friends
          tend to move into the Suburbs in groups. Barstow has a proud little cluster of its own. Click any open plot
          to claim it.
        </p>
        <VillageMap
          plots={PLOTS}
          residentByPlot={residentByPlot}
          selectedPlotId={selectedPlot?.id}
          nearPlotId={nearPlotId}
          holdByPlot={holdByPlotId}
          onSelectPlot={(p) => {
            setSelectedPlot(p);
            setClaim(null);
          }}
        />

        {selectedPlot && !selectedResident ? (
          <div className="claimPanel">
            <BarePlotScene
              zoneId={selectedPlot.zoneId}
              ground={zoneTheme(selectedPlot.zoneId).ground}
              neighbourName={nearestResident ? nearestResident.name : ""}
              neighbourImgSrc={nearestResident ? imgForResident(nearestResident) : ""}
            />
            <h3>
              {selectedPlot.prestige ? `${selectedPlot.prestige}, ` : ""}
              {selectedPlot.number} {selectedPlot.street}, {zoneById(selectedPlot.zoneId)?.name}
            </h3>
            {selectedPlot.prestige ? (
              <p className="prestigeNote">
                A Prestige home. There is only one like it. It sits on one of the biggest plots on the map, and it comes
                with a gold deed. When it goes, it is gone for good.
              </p>
            ) : null}
            {selectedHold ? (
              <p className="holdNote">
                {tokenForBlock(BLOCK_BY_PLOT[selectedPlot.id])
                  ? `You have the ${selectedHold.crew_name} crew invite for this block. You can claim this plot.`
                  : `This plot is held for the ${selectedHold.crew_name} crew. You need their invite link to claim it. The hold has ${holdDaysLeft(selectedHold)} ${holdDaysLeft(selectedHold) === 1 ? "day" : "days"} left.`}
              </p>
            ) : null}
            <p>
              Plot price ${selectedPlot.price}.{" "}
              {draft.tier === "full"
                ? `With the $5 tier (dress up kit and your global message sign): $${total} all in.`
                : "Plot only tier: no sign. Switch to the $5 tier in the builder to add the dress up kit and your sign."}
            </p>
            <label className="field">
              <span>Your email. No password needed. It saves your claim and proves the plot is yours.</span>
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
            <p className="placeholderNote">
              By claiming you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
            </p>
            {selectedPlot.prestige && !checkoutUrl ? (
              <p className="placeholderNote">
                You cannot pay for a Prestige home yet, so this claim is just a preview. No money is taken and the home
                is not held for you. The normal plot links below do work.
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
            neighbours={neighboursFor(selectedResident).map((x) => ({ ...x, imgSrc: imgForResident(x.resident) }))}
            imgSrc={imgForResident(selectedResident)}
            shareUrl={origin ? `${origin}/p/${selectedPlot.id}` : ""}
            nextDoor={nextDoorPlot}
            onOpenPlot={openPlot}
            emailHint={draft.email}
            onRenderChanged={loadClaims}
            block={BLOCK_BY_ID[BLOCK_BY_PLOT[selectedPlot.id]] || null}
            hold={holdByBlock[BLOCK_BY_PLOT[selectedPlot.id]] || null}
            blockClaimCount={blockClaimCounts[BLOCK_BY_PLOT[selectedPlot.id]] || 0}
            holdToken={tokenForBlock(BLOCK_BY_PLOT[selectedPlot.id])}
            onHoldChanged={(h) => {
              if (h?.token) rememberHoldToken(h.block_id, h.token);
              loadHolds();
            }}
          />
        ) : null}

        {claim ? (
          <>
          <div className="deedWrap">
            <div className={claim.plot.prestige ? "deed deedGold" : "deed"}>
              <p className="deedEyebrow">
                {claim.persisted
                  ? claim.plot.prestige
                    ? `Feltville gold deed for ${claim.plot.prestige}. Your claim is saved. No payment taken`
                    : "Feltville deed. Your claim is saved. No payment taken"
                  : claim.plot.prestige
                    ? `Feltville gold deed for ${claim.plot.prestige}. Preview claim. No payment taken`
                    : "Feltville deed. Preview claim. No payment taken"}
              </p>
              {!claim.persisted ? (
                <p className="placeholderNote">
                  We could not save this claim, so this deed is just a preview. The plot is not held for you yet. Add
                  your email in the panel above and claim again to save it for real.
                </p>
              ) : null}
              <h3>{claim.resident.name}</h3>
              <p>
                From {claim.resident.hometown}. Now living at {claim.resident.address}, {zoneById(claim.plot.zoneId)?.name}.
              </p>
              {claim.plot.prestige ? (
                <p className="prestigeNote">
                  {claim.plot.prestige}: the only one in all of Feltville. Claimed at ${claim.plot.price}.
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
                    This link and QR code open the map right on your plot. When you share the link, the preview card
                    shows your puppet and your plot. Put it in your social profiles and let people come visit.
                  </p>
                </>
              ) : (
                <p className="placeholderNote">
                  That link opens the map right on your plot, with your page showing. Put it in your social profiles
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
                        Your puppet is made from your photo, in the Feltville style. Send the photo now and the proof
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
                      Add a photo in the builder above and send it to the workshop. Your puppet is made in the
                      Feltville style. You approve the proof before your puppet moves in.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
            <div className="shareCard">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imgForResident(claim.resident)} alt="Your puppet on its share card" className="shareFace" />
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
          {claim.persisted ? (
            <HoldPanel
              block={BLOCK_BY_ID[BLOCK_BY_PLOT[claim.plot.id]]}
              hold={holdByBlock[BLOCK_BY_PLOT[claim.plot.id]] || null}
              realClaimCount={blockClaimCounts[BLOCK_BY_PLOT[claim.plot.id]] || 0}
              emailDefault={draft.email}
              token={tokenForBlock(BLOCK_BY_PLOT[claim.plot.id])}
              onChanged={(h) => {
                if (h?.token) rememberHoldToken(h.block_id, h.token);
                loadHolds();
              }}
            />
          ) : null}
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
          Free to build. Free to play with. You pick from simple choices, not a blank box. Your final puppet is made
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
          The $5 tier adds the full dress up kit and the sign with your message to the world. If your crew claims every
          plot on one block, your block gets its own banner. You can gift a plot for $5. The person who gets it opens a
          reveal link and builds their own puppet.
        </p>
        <p className="sectionLede">
          Above all of that sits Prestige: ten named homes, each the only one of its kind, at set prices. They run from
          The Oasis in Barstow at $100 to The Castle on the Hill at $1,000. Each one sits on one of the biggest plots on
          the map and comes with a gold deed. None of the ten is given to the founding cast. All ten are open for buyers.
        </p>
      </section>

      <section className="section">
        <h2>The village grows</h2>
        <p className="sectionLede">
          When a part of the village fills up, the world grows. New land opens on the same map, with more plots. People
          who already live here get first pick, with fair limits: one plot each, at normal prices, during a 48 hour
          window for residents only. Half of the best new plots are held back for the public opening, so no one can grab
          them all. Being an early resident is worth something real.
        </p>
        <p className="sectionLede">
          There are no password accounts. Your email at checkout is who you are in Feltville. When new land opens, we
          email you a link that lets you claim your first pick plot.
        </p>
      </section>

      <footer className="siteFooter">
        <p>Feltville. A global village of puppets. An invented place, drawn once and lived in by everyone.</p>
        <p>The first residents on this map are the founding cast. They are neighbours, not sales. The Census never counts them as paying customers.</p>
        <p>
          <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a>
        </p>
      </footer>
    </main>
  );
}
