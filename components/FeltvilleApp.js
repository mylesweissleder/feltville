"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { PLOTS, PLOT_BY_ID, RESIDENTS, zoneById, zoneTheme, cleanMessage, cleanLinks, cleanEmbedUrl, MAX_LINKS, BASIC_LINK_LIMIT, BLOCKS, BLOCK_BY_ID, BLOCK_BY_PLOT, founderByResidentId, prestigeStatus, publishedTextIssue, SIGN_PAINTER_COPY } from "../lib/village";
import { checkoutUrlFor, payStepFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout";
import { holdDaysLeft } from "../lib/holds";
import { giftPriceForPlot } from "../lib/gifts";
import { renderIdFromParam } from "../lib/proofView";
import { claimGuardFor } from "../lib/claimGuard";
import { cleanSessionEmail, loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";
import ProofPanel from "./ProofPanel";
import VillageMap from "./VillageMap";
import Builder from "./Builder";
import Directory from "./Directory";
import Census from "./Census";
import { assignFaces } from "../lib/faces";
import { FACES } from "../lib/facesData";
import { BarePlotScene } from "./PlotScene";
import { HouseArt } from "./ZoneBackdrop";
import { resolveHouseVariant } from "../lib/houseVariant";
import { HERO_PUPPET_IMG } from "../lib/heroImages";
import CrewShotPanel from "./CrewShot";
import ResidentCard from "./ResidentCard";
import HoldPanel from "./HoldPanel";
import HandlePicker from "./HandlePicker";
import MainHomePanel from "./MainHomePanel";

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
  outfit: "harbor sweater",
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
    name: c.resident_name || "A New Neighbor",
    handle: c.handle || null,
    // Second homes (lib/mainHome.js), resolved server side
    // where the claim email is known: is this the person's
    // main home, which plot is, and how many homes they hold.
    isMain: c.is_main !== false,
    mainPlotId: c.main_plot_id || c.plot_id,
    homeCount: typeof c.home_count === "number" ? c.home_count : 1,
    tierPrice: typeof c.tier_price === "number" ? c.tier_price : null,
    hometown: c.hometown || "Somewhere",
    country: c.country || "",
    plotId: c.plot_id,
    address: `${plot.number} ${plot.street}`,
    zoneId: plot.zoneId,
    felt: puppet.felt || "#c96f4a",
    hair: puppet.hair || "curls",
    hairColor: puppet.hairColor || "#3a2a20",
    outfit: puppet.outfit || "harbor sweater",
    prop: puppet.prop || "green lawn chair",
    pose: puppet.pose || "wave",
    hasSign: Boolean(c.message),
    globalMessage: c.message || null,
    bio: c.bio || null,
    links: Array.isArray(c.links) ? c.links : [],
    embedUrl: c.embed_url || "",
    // The resident's house picks (lib/houseVariant.js), joined
    // onto the claim by the register read: the scene draws this
    // home's house from them over its dealt variant.
    housePicks: c.house_picks || null,
    // The resident's own felted house (lib/houseRender.js),
    // joined the same way: when one stands on this plot, its
    // picture rides here and the scene stands it on the land
    // ahead of the dealt house.
    houseImageUrl: c.house_image_url || "",
    giftGiverName: c.gift_giver_name || "",
    giveaway: Boolean(c.giveaway),
    createdAt: c.created_at || null,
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
  return <img src={src} alt="QR code for your home link" className="plotQr" />;
}

// The Society list tap, shared by the landing section and
// the deed: one Count Me In button, and the yes lands in the
// consents register as kind 'society' (POST /api/consent). A
// yes is interest only: it starts no membership, takes no
// payment, and leaves nothing to cancel, and the done line
// says exactly that much and no more.
//
// The email is the session email (lib/sessionEmail.js): the
// one the visitor already gave anywhere in the app, in the
// builder, the claim, wherever. When it is known, the ask
// collapses to the one tap it really is: the button, the
// email it will use in small text beside it, and a quiet way
// to use a different email, which opens the field (prefilled,
// editable). When no email is known yet, the form is the
// field and the button, exactly as it always was; a yes
// typed there becomes the session email for everything after.
//
// And the ask retires once it has been answered anywhere:
// before showing itself, it reads the known email's standing
// on the list (GET /api/consent?email=..., just the status).
// Already in, and it is the one line that says so. Stopped,
// and it shows nothing at all. The deed wraps it in
// SocietyDeedBlock so the whole block follows the standing.
export function SocietyCountMeIn({ emailDefault = "", onStandingChange }) {
  const [email, setEmail] = useState(emailDefault || "");
  const [touched, setTouched] = useState(false);
  const [editing, setEditing] = useState(false);
  const [storedEmail, setStoredEmail] = useState("");
  const [state, setState] = useState("ask");
  // The standing of the known email on the Society list,
  // read from the register (GET /api/consent?email=...):
  // "in" (already on the list), "out" (they stopped it),
  // "ask" (asked before, or no row, or the read could not
  // be made: the ask shows, it never hides on a failure),
  // and "unknown" until the read answers. The ask retires
  // the moment any answer exists anywhere, because every
  // surface reads the same row.
  const [standing, setStanding] = useState("unknown");

  useEffect(() => {
    if (!touched && emailDefault) setEmail(emailDefault);
  }, [emailDefault, touched]);

  // The session email this browser already holds, read once
  // on the client: localStorage is not there on the server,
  // so the first paint matches and the tap state fills in.
  useEffect(() => {
    setStoredEmail(loadSessionEmail());
  }, []);

  const known = cleanSessionEmail(emailDefault) || cleanSessionEmail(storedEmail);
  const em = (email || "").trim().toLowerCase();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em);

  useEffect(() => {
    if (!known) {
      setStanding("ask");
      return;
    }
    let live = true;
    setStanding("unknown");
    fetch(`/api/consent?email=${encodeURIComponent(known)}&kind=society`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!live) return;
        const s = data && typeof data.status === "string" ? data.status : null;
        setStanding(s === "opted_in" ? "in" : s === "opted_out" ? "out" : "ask");
      })
      .catch(() => {
        if (live) setStanding("ask");
      });
    return () => {
      live = false;
    };
  }, [known]);

  // A parent that wraps the ask in its own block (the deed)
  // hears the standing, so an answered ask takes its whole
  // block with it when it retires.
  useEffect(() => {
    if (onStandingChange && standing !== "unknown") onStandingChange(standing);
  }, [standing, onStandingChange]);

  const sayYes = async (addr) => {
    const target = cleanSessionEmail(addr);
    if (!target || state === "busy" || state === "done") return;
    setState("busy");
    try {
      const res = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: target, kind: "society" }),
      });
      if (!res.ok) throw new Error("society refused");
      saveSessionEmail(target);
      setStanding("in");
      setState("done");
    } catch {
      setState("error");
    }
  };

  if (state === "done" || (standing === "in" && !editing)) {
    return <p className="renderStatusNote">You are on the Society list.</p>;
  }
  if (standing === "out" && !editing) {
    // They stopped the Society mail. The ask does not show
    // itself again; a fresh yes can still be given from a
    // letter's own link, which is theirs to tap.
    return null;
  }
  if (known && !editing) {
    return (
      <div>
        <div className="emailTapRow">
          <button type="button" className="claimBtn" onClick={() => sayYes(known)} disabled={state === "busy"}>
            {state === "busy" ? "Adding you..." : "Count Me In"}
          </button>
          <span className="emailTapAs">as {known}</span>
          <button
            type="button"
            className="textBtn"
            onClick={() => {
              setTouched(true);
              setEmail(known);
              setEditing(true);
            }}
          >
            Use a different email
          </button>
        </div>
        {state === "error" ? <p className="gateNote">That did not save. Try again in a moment.</p> : null}
      </div>
    );
  }
  return (
    <div>
      <label className="field">
        <span>Your email, for the list. No account, no password. Your email is just how we know it is you. Nothing else is taken.</span>
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setTouched(true);
            setEmail(e.target.value);
          }}
          placeholder="you@example.com"
          maxLength={80}
        />
      </label>
      <button type="button" className="claimBtn" onClick={() => sayYes(email)} disabled={state === "busy" || !emailOk}>
        {state === "busy" ? "Adding you..." : "Count Me In"}
      </button>
      {state === "error" ? <p className="gateNote">That did not save. Try again in a moment.</p> : null}
    </div>
  );
}

// The deed's Society block: the move-in ask, wrapped so it
// can retire whole. It hears the standing of the resident's
// email from the ask inside it (SocietyCountMeIn reads the
// one register row every surface shares): already on the
// list, and the block is the one line that says so, with no
// pitch left around it; stopped, and the block is absent
// entirely. An answer given on the landing page, or by a
// letter tap, retires this block before it is ever seen.
export function SocietyDeedBlock({ emailDefault = "" }) {
  const [standing, setStanding] = useState("ask");
  if (standing === "out") return null;
  if (standing === "in") {
    return (
      <div className="welcomeHome">
        <p className="renderStatusNote">You are on the Society list.</p>
      </div>
    );
  }
  return (
    <div className="welcomeHome">
      <p className="workshopTitle">The Feltville Society</p>
      <p className="placeholderNote">
        Want a little more magic? The Feltville Society is coming. It brings the village paper every month and
        seasonal changes to your home. It brings extra wardrobe for your puppet, and first word on new land.
        The founding rate will be $5 a month. We are making the list now. No payment today.
      </p>
      <SocietyCountMeIn emailDefault={emailDefault} onStandingChange={setStanding} />
    </div>
  );
}

// Sign add on: the $5 tier. Plots under $5 add $4 to reach the tier,
// plots at $5 and up carry the kit and the sign in their price.
export function claimTotal(plot, tier) {
  if (!plot) return 0;
  if (tier === "full" && plot.price < 5) return plot.price + 4;
  return plot.price;
}

// Small counts read better as words on the street report: "Two
// doors left" lands warmer than "2 doors left".
const DOOR_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

// The claim panel's puppet guard (lib/claimGuard.js): what the
// panel says about the visitor's photo puppet before a claim
// proceeds, so a claim never silently goes out with the parts
// spec while the real puppet waits in the workshop. The
// decision is the pure helper's; this is only its voice. The
// parts only path (kind "none") renders nothing at all.
function ClaimPuppetGuard({ kind, render, email, emailOk, making, onMake, onRefresh }) {
  if (kind === "none") return null;
  if (kind === "proof" && render) {
    return (
      <div className="workshopBox">
        <p className="workshopTitle">This is your photo puppet</p>
        <p className="gateNote">
          You made this puppet from your photo. Approve it here and it moves in with this claim. If you claim
          first without approving, your home shows the stand-in look from the builder instead.
        </p>
        <ProofPanel
          renderId={render.id}
          proofUrl={render.result_data || render.result_url || ""}
          emailHint={email}
          emailLabel="The email you used for this puppet. No account, no password. Your email is just how we know it is you. It is how we know this proof is yours."
          onChanged={onRefresh}
        />
      </div>
    );
  }
  if (kind === "making") {
    return (
      <div className="workshopBox">
        <p className="workshopTitle">Your photo puppet is still in the workshop</p>
        <p className="gateNote">
          It is being made from your photo. You can wait for it here, or claim now with the stand-in look from
          the builder. Claiming now is your choice: your home shows the stand-in until your puppet is ready
          and you approve it. We email you when the proof is ready.
        </p>
        <button type="button" className="rerollBtn" onClick={onRefresh}>
          Check for your proof
        </button>
      </div>
    );
  }
  if (kind === "approved") {
    return (
      <p className="holdNote">
        Your photo puppet is approved. It moves in with this claim.
      </p>
    );
  }
  // kind "unmade": a photo was added but the make never ran.
  return (
    <div className="workshopBox">
      <p className="gateNote">You added a photo, but your photo puppet has not been made yet.</p>
      <button type="button" className="rerollBtn" onClick={onMake} disabled={making || !emailOk}>
        {making ? "Making your puppet..." : "Make my photo puppet"}
      </button>
      {!emailOk ? <p className="gateNote">Add your email and the make can start.</p> : null}
    </div>
  );
}

export default function FeltvilleApp() {
  const [residents, setResidents] = useState(RESIDENTS);
  const [draft, setDraft] = useState(DEFAULT_DRAFT);
  const [selectedPlot, setSelectedPlot] = useState(null);
  const [claim, setClaim] = useState(null);
  const [nearPlotId, setNearPlotId] = useState(null);
  // A fly-to request for the map: the plot to center on, plus a
  // nonce that climbs on every request so a repeat tap on the same
  // address flies again instead of reading as no change.
  const [focusPlot, setFocusPlot] = useState(null);
  const [inviteNotice, setInviteNotice] = useState("");
  const [claimNotice, setClaimNotice] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  // The claim panel's pay step, display only: has this visitor
  // pressed the pay button for the plot in front of them? The
  // panel shows one primary action at a time, pay first and
  // then claim, and this tap is what turns the panel from step
  // 1 to step 2. It changes nothing about the claim or the
  // payment: the webhook settles the two in either order.
  const [payClicked, setPayClicked] = useState(false);
  // The Stripe return, display only: the visitor paid at
  // Stripe and its success page sent them back to /?paid=1.
  // Same promoted claim panel as a pay button press, plus a
  // banner over the map until a home is picked. Set once from
  // the address on load (the param is cleared as it is read)
  // and cleared when a claim lands. Like payClicked, it
  // changes no claim or payment logic.
  const [paidReturn, setPaidReturn] = useState(false);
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
  // The plots this browser has claimed, remembered locally for the
  // same reason hold tokens are: the register never hands identity
  // back out (claims return no emails), so the browser remembers
  // what it claimed. This is what lets a returning resident sign a
  // stitch as themselves, from their own address.
  const [myPlotIds, setMyPlotIds] = useState([]);
  // Gifts: the public gift list (plot ids and statuses, never an
  // email or a token), the gift this visitor arrived with, and the
  // give this plot panel state.
  const [gifts, setGifts] = useState([]);
  const [parties, setParties] = useState([]);
  const [giftArrival, setGiftArrival] = useState(null);
  const [giftNotice, setGiftNotice] = useState("");
  const [giftMode, setGiftMode] = useState(false);
  const [giftName, setGiftName] = useState("");
  const [giftEmail, setGiftEmail] = useState("");
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftError, setGiftError] = useState("");
  const [giftDone, setGiftDone] = useState(null);
  const [giftCopied, setGiftCopied] = useState(false);
  // The founding giveaway's public state (phase, claimed, total)
  // from /api/giveaway. The server computes it from the Los
  // Angeles date and the real register count; the client only
  // reads it. Null until it loads: no section, normal claim panel.
  const [giveaway, setGiveaway] = useState(null);
  // A preview render a proof ready letter pointed back at, its
  // id carried in the page address (?render=<id>): the builder
  // picks the proof up and shows it where it was made, since a
  // visitor who has not claimed has no home card to find it on.
  const [recoverRenderId, setRecoverRenderId] = useState(null);

  const rememberMyPlot = useCallback((plotId) => {
    if (!plotId) return;
    setMyPlotIds((prev) => {
      if (prev.includes(plotId)) return prev;
      const next = [...prev, plotId];
      try {
        window.localStorage.setItem("fv-my-plots", JSON.stringify(next));
      } catch {
        // A browser that will not keep it just asks again next time.
      }
      return next;
    });
  }, []);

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

  // The public gift list: which plots are spoken for by a gift.
  // Any failure leaves the village standing with no gifts shown.
  const loadGifts = useCallback(async () => {
    try {
      const res = await fetch("/api/gifts");
      if (!res.ok) return;
      const data = await res.json();
      setGifts(Array.isArray(data?.gifts) ? data.gifts : []);
    } catch {
      // No gift list is a fine village too.
    }
  }, []);

  useEffect(() => {
    loadGifts();
  }, [loadGifts]);

  // Block parties from the register, public shape only. The
  // read is also the trigger: the parties route runs the lazy
  // sweep that schedules a party when a block fills, so a
  // claim that completes a street is followed by this read
  // and the party appears. Any failure leaves the village
  // standing with no parties shown.
  const loadParties = useCallback(async () => {
    try {
      const res = await fetch("/api/parties");
      if (!res.ok) return;
      const data = await res.json();
      setParties(Array.isArray(data?.parties) ? data.parties : []);
    } catch {
      // No parties list is a fine village too.
    }
  }, []);

  useEffect(() => {
    loadParties();
  }, [loadParties]);

  // The founding giveaway's public state. Any failure leaves the
  // village standing with no giveaway shown: the section hides and
  // the claim panel keeps its normal paid shape.
  const loadGiveaway = useCallback(async () => {
    try {
      const res = await fetch("/api/giveaway");
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data.claimed === "number" && typeof data.phase === "string") {
        setGiveaway({ phase: data.phase, claimed: data.claimed, total: data.total || 100 });
      }
    } catch {
      // No giveaway state is a fine village too.
    }
  }, []);

  useEffect(() => {
    loadGiveaway();
  }, [loadGiveaway]);

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const saved = JSON.parse(window.localStorage.getItem("fv-hold-tokens") || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) setHoldTokens(saved);
    } catch {
      // No saved crew tokens in this browser yet.
    }
    try {
      const mine = JSON.parse(window.localStorage.getItem("fv-my-plots") || "[]");
      if (Array.isArray(mine)) setMyPlotIds(mine.filter((x) => typeof x === "string"));
    } catch {
      // No plots claimed in this browser yet.
    }
    // The session email (lib/sessionEmail.js): an email this
    // browser gave the app on an earlier visit seeds the
    // draft, so the builder, the claim panel, and every form
    // that takes the draft's email open already knowing it.
    const savedEmail = loadSessionEmail();
    if (savedEmail) {
      setDraft((d) => (d.email ? d : { ...d, email: savedEmail }));
    }
    const params = new URLSearchParams(window.location.search);
    const near = params.get("near");
    if (near) {
      const r = RESIDENTS.find((x) => x.plotId === near);
      if (r) {
        setNearPlotId(near);
        setInviteNotice(`You are invited to live next to ${r.name} at ${r.address}. Their home is ringed on the map. Pick an open home nearby.`);
      }
    }
    const plotParam = params.get("plot");
    if (plotParam && PLOT_BY_ID[plotParam]) setPendingPlotId(plotParam);
    // A Stripe return: the Payment Links send the visitor back
    // to /?paid=1 after a payment. The links are per price and
    // name no home, so the return is generic: the payment is
    // in, and the claim step is what is left. The param is
    // cleared from the address bar as it is read, so a refresh
    // does not stick the state, and the map is brought into
    // view because the claim area lives with it.
    if (params.get("paid") === "1") {
      setPaidReturn(true);
      params.delete("paid");
      const qs = params.toString();
      window.history.replaceState(
        null,
        "",
        window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash
      );
      window.setTimeout(() => {
        document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
      }, 400);
    }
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
    // A gift reveal link: /?gift=<token>&plot=<plotId>. The token
    // is the recipient's key. Its public state (giver name, plot,
    // still waiting or already claimed) comes from the register;
    // the token itself is kept and sent with the recipient's claim.
    const rid = renderIdFromParam(params.get("render"));
    if (rid) setRecoverRenderId(rid);
    const giftTok = params.get("gift");
    if (giftTok) {
      fetch(`/api/gifts?token=${encodeURIComponent(giftTok)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const g = data?.gift;
          if (!g || !PLOT_BY_ID[g.plot_id]) {
            setGiftNotice("That gift link could not be found. Check the link and try again.");
            return;
          }
          setGiftArrival({ token: giftTok, plotId: g.plot_id, giverName: g.giver_name || "A friend", status: g.status });
          if (g.status === "bought") {
            setGiftNotice(`This home was a gift from ${g.giver_name || "a friend"}. It is yours. No card, no catch.`);
            setPendingPlotId(g.plot_id);
          } else if (g.status === "released") {
            setGiftNotice("This gift waited 7 days and was never claimed, so its home opened up again.");
          } else {
            setGiftNotice("This gift was already claimed. Its resident has moved in.");
          }
        })
        .catch(() => {
          setGiftNotice("That gift link could not be found. Check the link and try again.");
        });
    }
  }, []);

  // The session email, kept: whenever the draft's email is a
  // whole email, it is the email this browser is known by, so
  // no later form in the app asks for it cold. The draft's
  // email is the workshop email and the claim email both, so
  // this one effect covers the two main givings. The gift
  // giver's email is kept the same way.
  useEffect(() => {
    if (cleanSessionEmail(draft.email)) saveSessionEmail(draft.email);
  }, [draft.email]);

  useEffect(() => {
    if (cleanSessionEmail(giftEmail)) saveSessionEmail(giftEmail);
  }, [giftEmail]);

  // A token that arrives in a link becomes this browser's crew key
  // for that block, so the deed and the resident card can show the
  // invite link again later.
  useEffect(() => {
    if (invite?.blockId && invite?.token) rememberHoldToken(invite.blockId, invite.token);
  }, [invite, rememberHoldToken]);

  // A proof ready letter's link lands on the builder, where a
  // preview proof actually waits.
  useEffect(() => {
    if (!recoverRenderId) return;
    document.getElementById("build")?.scrollIntoView({ behavior: "smooth" });
  }, [recoverRenderId]);

  const residentByPlot = useMemo(
    () => Object.fromEntries(residents.map((r) => [r.plotId, r])),
    [residents]
  );

  // Founder titles, computed over real claims only: the earliest
  // saved claim from each town. The founding cast is never in this
  // map, so the first real buyer from a town gets the title even
  // when a cast member shares the town.
  const founderOfById = useMemo(() => founderByResidentId(residents), [residents]);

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
      `You have an invite from the ${hold.crew_name} crew. The open homes on ${block.name} are held for their friends. Pick one and claim it with this invite.`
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

  // The visitor as a resident, when this browser has claimed a
  // plot: the saved claim whose plot this browser remembers
  // claiming. This is the identity the guestbook signs with, so a
  // stitch from a neighbor carries their real address.
  const myResident = useMemo(
    () => residents.find((r) => r.dbClaim && !r.seed && myPlotIds.includes(r.plotId)) || null,
    [residents, myPlotIds]
  );
  const faceForPlotId = useCallback(
    (plotId) => {
      const r = residentByPlot[plotId];
      return r ? imgForResident(r) : "";
    },
    [residentByPlot, imgForResident]
  );

  // The Maple Loop street report for the street section: every home
  // on the block in map order, who lives there, and how many doors
  // are left. All counts come from the merged residents state, so
  // the report stays true the moment a claim lands.
  const mapleLoop = useMemo(() => {
    const block = BLOCKS.find((b) => b.name === "Maple Loop");
    if (!block) return null;
    const rows = block.plotIds
      .map((id) => PLOT_BY_ID[id])
      .filter(Boolean)
      .map((plot) => ({ plot, resident: residentByPlot[plot.id] || null }));
    const inCount = rows.filter((r) => r.resident).length;
    const castCount = rows.filter((r) => r.resident && r.resident.seed).length;
    return { block, rows, total: rows.length, inCount, castCount, left: rows.length - inCount };
  }, [residentByPlot]);

  // The ten Prestige homes with their live status, for the Founding
  // Patrons block in the prices section.
  const prestigeRows = useMemo(() => prestigeStatus(residentByPlot), [residentByPlot]);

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
  // Plots spoken for by an unclaimed gift, by plot id. A claimed
  // gift drops off this list: its plot has a resident by then, and
  // the resident is what marks it taken.
  const giftByPlotId = useMemo(() => {
    const out = {};
    for (const g of gifts) {
      if (g.status === "bought") out[g.plot_id] = g;
    }
    return out;
  }, [gifts]);
  // Parties by block, latest per block: the map's dressing,
  // the Census lines, and the home cards all read from this.
  const partyByBlock = useMemo(() => {
    const out = {};
    for (const p of parties) {
      if (p && p.blockId) out[p.blockId] = p;
    }
    return out;
  }, [parties]);
  // The selected home's own party, and the nearest party on a
  // neighboring street (same part of town, another block):
  // the two lines a home card can carry during a party week.
  const selectedParty = selectedPlot ? partyByBlock[BLOCK_BY_PLOT[selectedPlot.id]] || null : null;
  const selectedNearbyParty = useMemo(() => {
    if (!selectedPlot || selectedParty) return null;
    const ownBlock = BLOCK_BY_ID[BLOCK_BY_PLOT[selectedPlot.id]];
    if (!ownBlock) return null;
    for (const p of parties) {
      if (!p || p.phase !== "live" || p.blockId === ownBlock.id) continue;
      const other = BLOCK_BY_ID[p.blockId];
      if (other && other.zoneId === ownBlock.zoneId) return p;
    }
    return null;
  }, [selectedPlot, selectedParty, parties]);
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
  const selectedGift = selectedPlot ? giftByPlotId[selectedPlot.id] || null : null;
  // The visitor holding this plot's gift reveal link, while the
  // gift still waits: they are the recipient, and the claim panel
  // becomes a gift claim, no price, no pay step.
  const isGiftRecipient = Boolean(
    selectedPlot &&
      giftArrival &&
      giftArrival.plotId === selectedPlot.id &&
      giftArrival.status === "bought"
  );

  // The give this plot panel starts fresh for each plot, and
  // so does the claim panel's pay step.
  useEffect(() => {
    setGiftMode(false);
    setGiftError("");
    setGiftDone(null);
    setGiftCopied(false);
    setPayClicked(false);
  }, [selectedPlot?.id]);
  // The nearest open plot to a claimed one: the plot next door, for
  // the quiet line at the foot of the resident card.
  const nextDoorPlot = useMemo(() => {
    if (!selectedPlot || !selectedResident) return null;
    let best = null;
    let bestDist = Infinity;
    for (const p of PLOTS) {
      if (p.id === selectedPlot.id || residentByPlot[p.id] || giftByPlotId[p.id]) continue;
      const d = (p.x - selectedPlot.x) ** 2 + (p.y - selectedPlot.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }, [selectedPlot, selectedResident, residentByPlot, giftByPlotId]);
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
  // The pay step for the claim panel and the deed: the Stripe
  // link that exists for this claim, with the amount that link
  // charges (lib/checkout.js payStepFor keeps the two honest
  // together). Null only when no link exists at all.
  const payStep = selectedPlot ? payStepFor({ total, plotPrice: selectedPlot.price }) : null;
  // The claim panel's promoted state, one state however the
  // visitor got there: they pressed the pay button in this
  // session, or Stripe sent them back with ?paid=1. Promoted
  // means Claim is the panel's one primary action and the pay
  // button rests as a small link.
  const payPromoted = payClicked || paidReturn;
  // The return line lives at the head of the claim panel when
  // the panel on screen is the plain claim form for an open
  // home; everywhere else the banner over the map carries it.
  const paidLineInPanel = Boolean(
    paidReturn &&
      selectedPlot &&
      !selectedResident &&
      !giftMode &&
      !isGiftRecipient &&
      !selectedGift &&
      payStep &&
      giveaway?.phase !== "open"
  );
  // The claim panel's puppet guard (lib/claimGuard.js): the
  // claiming email's newest unattached preview render, read
  // from the register while an open home's panel is up, so a
  // waiting photo puppet is surfaced before the claim. A make
  // finished in this session is known sooner than any read:
  // photoSend carries its id and state, and stands in until
  // the read catches up.
  const [guardRender, setGuardRender] = useState(null);
  const [guardFetchedEmail, setGuardFetchedEmail] = useState("");
  const guardEmail = (draft.email || "").trim().toLowerCase();
  const guardEmailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardEmail);
  const fetchGuardRender = useCallback(async () => {
    if (!guardEmailOk) {
      setGuardRender(null);
      setGuardFetchedEmail(guardEmail);
      return;
    }
    try {
      const res = await fetch(`/api/renders?email=${encodeURIComponent(guardEmail)}`);
      if (!res.ok) {
        setGuardRender(null);
        return;
      }
      const data = await res.json().catch(() => ({}));
      setGuardRender(data?.render || null);
    } catch {
      setGuardRender(null);
    } finally {
      setGuardFetchedEmail(guardEmail);
    }
  }, [guardEmail, guardEmailOk]);
  const selectedResidentId = selectedResident?.id || null;
  useEffect(() => {
    if (!selectedPlot || selectedResidentId) return;
    const t = window.setTimeout(fetchGuardRender, 350);
    return () => window.clearTimeout(t);
  }, [selectedPlot?.id, selectedResidentId, photoSend.renderId, fetchGuardRender]);
  const sessionRender =
    photoSend.renderId && photoSend.claimId === null &&
    (photoSend.state === "queued" || photoSend.state === "proof_ready" || photoSend.state === "sending")
      ? {
          id: photoSend.renderId,
          status: photoSend.state === "proof_ready" ? "proof_ready" : "queued",
          result_url: null,
          result_data: null,
        }
      : null;
  // Once the read has answered for the email in the panel, its
  // word stands, even when the answer is no render: a render
  // the read no longer returns is spent or attached, and the
  // session's memory of it must not bring it back.
  const guardRenderRow = guardFetchedEmail === guardEmail && guardEmail ? guardRender : sessionRender;
  const claimGuard = claimGuardFor({ hasPhoto: Boolean(draft.photoData), render: guardRenderRow });
  // The giveaway sign field's filter state, mirrored client side
  // exactly as the builder mirrors it: the server enforces the
  // same rules on the claim itself.
  const signIssue = publishedTextIssue(draft.globalMessage);
  // The founding giveaway, as the claim panel reads it: open
  // means a claim here is a free founding home with no payment
  // step (the server enforces the cap against the real count);
  // full means the 100 are gone, the panel says so once, and the
  // home sells at its normal price.
  const giveawayBefore = Boolean(giveaway && giveaway.phase === "before");
  const giveawayOpen = Boolean(giveaway && giveaway.phase === "open");
  const giveawayFull = Boolean(giveaway && giveaway.phase === "full");
  // What a gift of the selected plot costs: the flat $5 gift price
  // at $5 and under, the plot's own price above that.
  const selectedGiftPrice = selectedPlot ? giftPriceForPlot(selectedPlot) : 5;
  const selectedGiftFlat = selectedGiftPrice <= 5;

  const openPlot = (plot) => {
    setSelectedPlot(plot);
    setClaim(null);
    setNearPlotId(plot.id);
    document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
  };

  // The address tap in the Messages rotation: everything openPlot
  // does, plus a fly-to request the map answers by centering on the
  // home at street zoom.
  const visitPlot = (plot) => {
    openPlot(plot);
    setFocusPlot((prev) => ({ plotId: plot.id, nonce: (prev?.nonce || 0) + 1 }));
  };

  // The nearest claimed plots to a resident, for the Meet my
  // neighbors strip on their card.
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
  // preview only behavior, and the deed says so honestly.
  const doClaim = async () => {
    if (!selectedPlot || selectedResident || claimBusy) return;
    const plot = selectedPlot;
    // A gift recipient claims with the gift's token: the server
    // checks it against the register, writes the claim at the
    // gift's stored price tier under the recipient's email, and
    // completes the gift. The recipient is never charged and sees
    // no pay step.
    const isGiftClaim = Boolean(
      giftArrival && giftArrival.plotId === plot.id && giftArrival.status === "bought"
    );
    // Effective tier for link features, mirroring the server rule:
    // plots at $5 and up carry the full set in their price, cheaper
    // plots reach it through the $5 tier choice in the builder.
    const fullTierClaim = plot.price >= 5 || draft.tier === "full";
    // A founding giveaway claim: while the giveaway is open, a
    // claim from this panel asks to be one of the first 100 free
    // homes. The server enforces the cap against the real register
    // count; this flag only asks. The level mirrors the server's
    // giveaway rule: the sign is included at any price, and the
    // rest follows the home's own level, not the builder's paid
    // upgrade choice, because nothing is paid.
    const isGiveawayClaim = Boolean(!isGiftClaim && giveaway && giveaway.phase === "open");
    const levelFull = isGiveawayClaim ? plot.price >= 5 : fullTierClaim;
    const writtenMessage = cleanMessage(draft.globalMessage) || null;
    const resident = {
      id: `resident-you-${plot.id}`,
      name: draft.name.trim() || "A New Neighbor",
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
      hasSign: isGiveawayClaim ? Boolean(writtenMessage) : draft.tier === "full",
      globalMessage: isGiveawayClaim ? writtenMessage : draft.tier === "full" ? writtenMessage : null,
      links: cleanLinks(draft.links, levelFull ? MAX_LINKS : BASIC_LINK_LIMIT, levelFull),
      embedUrl: levelFull ? cleanEmbedUrl(draft.embedUrl) || "" : "",
      seed: false,
      dbClaim: false,
    };

    const email = (draft.email || "").trim().toLowerCase();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    let persisted = false;
    let savedClaimId = null;
    let savedGiveaway = false;
    let savedHandle = null;
    let savedPaymentStatus = null;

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
            giftToken: isGiftClaim ? giftArrival.token : undefined,
            giveaway: isGiveawayClaim || undefined,
            name: resident.name,
            hometown: resident.hometown,
            country: "",
            message: resident.globalMessage || "",
            price: isGiftClaim ? giftPriceForPlot(plot) : isGiveawayClaim ? plot.price : total,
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
          // A 409 carries its own story when the register has one:
          // a gift plot waiting for its person, or a gift already
          // claimed, reads differently from a plain race.
          const data = await res.json().catch(() => null);
          setClaimBusy(false);
          setClaimNotice(
            data?.error ||
              "That home was just claimed by someone else. The map is up to date now, so pick another home and make it yours."
          );
          setSelectedPlot(null);
          loadClaims();
          loadGifts();
          // A giveaway refusal can mean the 100th home just went:
          // refresh the count so the section and panel agree.
          if (isGiveawayClaim) loadGiveaway();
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
          rememberMyPlot(plot.id);
          const data = await res.json().catch(() => null);
          if (typeof data?.claim?.id === "number") {
            savedClaimId = data.claim.id;
            resident.claimId = savedClaimId;
          }
          if (data?.claim?.giveaway) {
            savedGiveaway = true;
            resident.giveaway = true;
          }
          if (data?.claim?.handle) {
            savedHandle = data.claim.handle;
            resident.handle = savedHandle;
          }
          // Where this home stands among the person's homes
          // (lib/mainHome.js): a first live claim is their main
          // home; a later one is a second home, and the deed
          // says which this is.
          if (typeof data?.claim?.is_main === "boolean") resident.isMain = data.claim.is_main;
          if (data?.claim?.main_plot_id) resident.mainPlotId = data.claim.main_plot_id;
          if (typeof data?.claim?.home_count === "number") resident.homeCount = data.claim.home_count;
          if (data?.claim?.payment_status) {
            savedPaymentStatus = data.claim.payment_status;
          }
          // A claim that arrived with its approved preview
          // attached wears the puppet from the start: the
          // register's answer carries the live state and the
          // image, so the home card shows the puppet at once
          // and the deed asks for no workshop step.
          if (data?.claim?.render_status) {
            resident.renderStatus = data.claim.render_status;
          }
          if (data?.claim?.puppet_image_url) {
            resident.puppetImageUrl = data.claim.puppet_image_url;
          }
          if (typeof data?.claim?.render_id === "number") {
            resident.renderId = data.claim.render_id;
          }
          if (typeof data?.claim?.tier_price === "number") {
            resident.tierPrice = data.claim.tier_price;
          }
        }
      } catch {
        // Register unreachable: preview fallback below.
      }
      setClaimBusy(false);
    }

    if (isGiftClaim) resident.giftGiverName = giftArrival.giverName;
    setResidents((rs) => [...rs, resident]);
    setClaim({
      resident,
      plot,
      total: isGiftClaim ? giftPriceForPlot(plot) : isGiveawayClaim ? 0 : total,
      persisted,
      fullTier: isGiftClaim ? true : levelFull,
      claimId: savedClaimId,
      handle: savedHandle,
      isMain: resident.isMain !== false,
      mainPlotId: resident.mainPlotId || plot.id,
      homeCount: resident.homeCount || 1,
      paymentStatus: savedPaymentStatus,
      giftGiverName: isGiftClaim ? giftArrival.giverName : null,
      giveaway: savedGiveaway || (isGiveawayClaim && !persisted),
    });
    setSelectedPlot(null);
    setPaidReturn(false);
    // A claim can fill a held block (which releases its hold) or be
    // the claim that makes a block ready to hold. Refresh either way.
    if (persisted) loadHolds();
    // A saved claim also refreshes the register's residents, so
    // every home of a returning resident reads its main home and
    // home count as they now stand (lib/mainHome.js).
    if (persisted) loadClaims();
    // A saved claim can also fill a block, and filling a block
    // starts its party: the parties read runs the sweep that
    // schedules it, so the dressing and the Census line land.
    if (persisted) loadParties();
    // A saved giveaway claim moves the public count.
    if (persisted && savedGiveaway) loadGiveaway();
    // A saved gift claim completes the gift: the banner and the map
    // should stop treating the plot as a waiting gift.
    if (isGiftClaim && persisted) {
      setGiftArrival((g) => (g ? { ...g, status: "claimed" } : g));
      setGiftNotice("");
      loadGifts();
    }
  };

  // Give this plot: the giver's name and email save the gift in the
  // register, and the panel answers with the two things the giver
  // needs: the Stripe link for the gift's price to pay with, and
  // the reveal link to send. Payment is its own step, like a normal
  // claim: the gift is saved at confirm, and the money moves
  // through the link.
  const doGift = async () => {
    if (!selectedPlot || giftBusy) return;
    setGiftBusy(true);
    setGiftError("");
    try {
      const res = await fetch("/api/gifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: selectedPlot.id,
          giverEmail: (giftEmail || "").trim().toLowerCase(),
          giverName: (giftName || "").trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setGiftError(data?.error || "That gift could not be saved. Try again in a moment.");
        setGiftBusy(false);
        return;
      }
      setGiftDone({
        revealPath: data.revealPath || "",
        price: typeof data?.gift?.price === "number" ? data.gift.price : selectedGiftPrice,
      });
      loadGifts();
    } catch {
      setGiftError("That gift could not be saved. Try again in a moment.");
    }
    setGiftBusy(false);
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
  // The home link is the shareable address: the resident's handle
  // when they hold one (feltville.com/<handle>, which lands on the
  // same home), else the /p/<plotId> route. Both carry the
  // resident's own OG card into every share, and land humans in
  // the village on this plot. The deed shows it and the QR
  // encodes it.
  const plotLink = claim ? (claim.handle ? `${origin}/${claim.handle}` : `${origin}/p/${claim.plot.id}`) : "";
  // The deed's pay step, for a saved claim on the paid path: the
  // same Stripe link the panel offered, shown again here until
  // the home is paid. Gift and giveaway claims owe nothing and
  // never see it; the gate lives at the render, this is just the
  // link and its true amount.
  const deedPayStep = claim ? payStepFor({ total: claim.total, plotPrice: claim.plot.price }) : null;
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
          <a href="#build">Build</a>
          <a href="#census">Census</a>
          <a href="#directory">Directory</a>
        </nav>
      </header>

      <section className="hero">
        <h1>The internet lost its neighborhoods. Here&apos;s yours.</h1>
        <p className="heroSub">
          Feltville is a global village of puppets. Upload your photo, become a puppet, claim your home, and live
          next to your people.
        </p>
        {/* The pair: a real style-bar portrait (Maggie, the
            lawnchair portrait) and the home her address wears.
            Her Feltville address is 3 Clover Court, plot
            suburbs-9 in The Suburbs, so the home shown is that
            plot's own house: the cottage with a porch, wearing
            suburbs-9's dealt variant (lib/houseVariant.js),
            drawn by the same art the plot's scene uses. */}
        <div className="heroPair">
          <figure className="heroPairCard">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={HERO_PUPPET_IMG}
              alt="A Feltville puppet with red curls, holding her green lawn chair"
              className="heroPairImg"
            />
            <figcaption>Your puppet</figcaption>
          </figure>
          <figure className="heroPairCard">
            <div
              className="heroHomeScene"
              style={{ background: `linear-gradient(180deg, #fdf8ec 0%, ${zoneTheme("suburbs").ground} 78%)` }}
            >
              <div className="heroHomeHouse">
                <HouseArt zoneId="suburbs" variant={resolveHouseVariant("suburbs-9")} />
              </div>
            </div>
            <figcaption>Your home</figcaption>
          </figure>
        </div>
        <a href="#build" className="claimBtn heroCta">Get Felt Up!</a>
        <p className="heroPrice">Free puppet. Homes from $1. Pay once. No rent.</p>
      </section>

      {inviteNotice ? <p className="inviteBanner">{inviteNotice}</p> : null}
      {giftNotice ? <p className="inviteBanner">{giftNotice}</p> : null}
      {claimNotice ? <p className="claimNotice">{claimNotice}</p> : null}

      {giveaway ? (
        <section className="section giveawaySection">
          <h2>{giveaway.phase === "open" ? "The founding giveaway is open" : "The founding giveaway"}</h2>
          <div className="streetRow giveawayFaces" aria-hidden="true">
            {residents.slice(0, 12).map((r) => (
              <span key={r.id} className="streetFace" style={{ background: r.felt }} title={r.name}>
                {imgForResident(r) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgForResident(r)} alt="" />
                ) : (
                  r.name.charAt(0)
                )}
              </span>
            ))}
          </div>
          {giveaway.phase === "before" ? (
            <>
              <p className="sectionLede">
                <strong>The first 100 homes are free. Doors open December 7.</strong>
              </p>
              <p className="sectionLede">Pick your spot. Your sign comes with it.</p>
              <a href="#map" className="claimBtn">See the map</a>
            </>
          ) : giveaway.phase === "open" ? (
            <>
              <p className="streetReportHead">
                <strong>
                  {giveaway.claimed} of {giveaway.total} founding homes claimed.
                </strong>
              </p>
              <p className="sectionLede">The rest are free while they last. Pick your spot. Your sign comes with it.</p>
              <a href="#map" className="claimBtn">Pick your free home</a>
            </>
          ) : (
            <>
              <p className="sectionLede">
                <strong>All 100 founding homes are claimed.</strong>
              </p>
              <p className="sectionLede">The village is still growing. Homes from $1, and every one is for good.</p>
              <a href="#map" className="claimBtn">See the map</a>
            </>
          )}
          <p className="sectionLede founderLine">
            <strong>Every hometown needs a Founder. Be the first from yours.</strong>
          </p>
        </section>
      ) : null}

      <section id="build" className="section">
        <h2>Build your puppet</h2>
        <p className="feltCute">Felt cute. Might move in.</p>
        <p className="sectionLede">
          Free to build. Start with a photo, see yourself in felt, then pick a home.
        </p>
        <Builder
          draft={draft}
          onChange={setDraft}
          onSendPhoto={() => sendToWorkshop(null)}
          photoSend={photoSend.claimId === null ? photoSend : { state: "idle", message: "" }}
          recoverRenderId={recoverRenderId}
          giveawayPhase={giveaway ? giveaway.phase : null}
        />
      </section>

      <section className="section">
        <h2>Why would you do this?</h2>
        <ul className="whyGrid">
          <li>
            <strong>Your people can find you.</strong>
            <span>Your links, your sign, and your face, at an address that stays yours. Say yours is feltville.com/maggie. It never moves.</span>
          </li>
          <li>
            <strong>You pick your neighbors.</strong>
            <span>Claim the home next to your best friend.</span>
          </li>
          <li>
            <strong>You get to say your piece.</strong>
            <span>Your sign speaks to the whole village.</span>
          </li>
          <li>
            <strong>Early counts.</strong>
            <span>
              The first person from any hometown is that town&apos;s Founder here.
            </span>
          </li>
        </ul>
        <p className="founderQuote">
          &ldquo;I built Feltville because I miss the old web, when you knew your neighbors online.&rdquo;
          <span>Myles, founder</span>
        </p>
        <h3 className="sectionSubhead">What living here comes with</h3>
        <ul className="featureList">
          <li>
            <strong>Your sign</strong>
            <span>Say it to the whole village.</span>
          </li>
          <li>
            <strong>Your page</strong>
            <span>Your home is your link in bio, with better neighbors.</span>
          </li>
          <li>
            <strong>Stitches</strong>
            <span>Leave a stitch. Say hi like a neighbor, not a comment.</span>
            <span>Stitches are short notes visitors leave on a home.</span>
          </li>
          <li>
            <strong>Crew Shot</strong>
            <span>Get your people in one picture.</span>
          </li>
          <li>
            <strong>Prestige</strong>
            <span>The Castle is still available.</span>
          </li>
        </ul>
      </section>

      <section className="section">
        <h2>The street is the prize</h2>
        {mapleLoop ? (
          <div className="streetReport">
            <p className="streetReportHead">
              <strong>Maple Loop</strong>, {zoneById(mapleLoop.block.zoneId)?.name}. {mapleLoop.inCount} of{" "}
              {mapleLoop.total} in,{" "}
              {mapleLoop.castCount === mapleLoop.inCount
                ? "all founding cast"
                : `${mapleLoop.castCount} founding cast and ${mapleLoop.inCount - mapleLoop.castCount} real resident${
                    mapleLoop.inCount - mapleLoop.castCount === 1 ? "" : "s"
                  }`}
              .{" "}
              {mapleLoop.left === 0
                ? "No doors left."
                : `${DOOR_WORDS[mapleLoop.left] || mapleLoop.left} door${mapleLoop.left === 1 ? "" : "s"} left.`}
            </p>
            <div className="streetRow">
              {mapleLoop.rows.map(({ plot, resident }) =>
                resident ? (
                  <span
                    key={plot.id}
                    className="streetFace"
                    style={{ background: resident.felt }}
                    title={`${resident.name}, ${plot.number} ${plot.street}`}
                  >
                    {imgForResident(resident) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imgForResident(resident)} alt={resident.name} />
                    ) : (
                      resident.name.charAt(0)
                    )}
                  </span>
                ) : (
                  <span key={plot.id} className="streetSlot" title={`Open home at ${plot.number} ${plot.street}, $${plot.price}`}>
                    ${plot.price}
                  </span>
                )
              )}
            </div>
          </div>
        ) : null}
        <ul className="streetRules">
          <li>A full street stays full.</li>
          <li>Each street is a block: the homes on one street.</li>
          <li>Three neighbors can hold the rest of their block for their crew, for 14 days.</li>
        </ul>
        <p className="streetClose">You are not buying a page. You are picking your neighbors.</p>
      </section>

      {paidReturn && !paidLineInPanel ? (
        <p className="paidBanner">Your payment is in. Pick your home, then claim it.</p>
      ) : null}

      <section id="map" className="section">
        <h2>The Founding District</h2>
        <p className="sectionLede">
          Click any open home to claim it.
        </p>
        <VillageMap
          plots={PLOTS}
          residentByPlot={residentByPlot}
          selectedPlotId={selectedPlot?.id}
          nearPlotId={nearPlotId}
          holdByPlot={holdByPlotId}
          giftByPlot={giftByPlotId}
          partyByBlock={partyByBlock}
          focusPlot={focusPlot}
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
                A Prestige home: one of one, on one of the biggest homes on the map, with a gold deed. When it goes,
                it is gone for good.
              </p>
            ) : null}
            {selectedGift && !isGiftRecipient ? (
              <>
                <p className="holdNote">This home was given as a gift. It is waiting for its person.</p>
                <p className="placeholderNote">
                  If the giver sent you the reveal link, open it and this home is yours.
                </p>
              </>
            ) : isGiftRecipient ? (
              <>
                <p className="holdNote">This home was a gift from {giftArrival.giverName}. It costs you nothing.</p>
                <p>
                  Build your puppet below, then claim this home. It comes with everything: your sign, your page,
                  and your puppet from your photo.
                </p>
                <label className="field">
                  <span>Your email. No account, no password. Your email is just how we know it is you. It saves your claim and proves the home is yours.</span>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    placeholder="you@example.com"
                    maxLength={80}
                  />
                </label>
                <ClaimPuppetGuard
                  kind={claimGuard}
                  render={guardRenderRow}
                  email={draft.email}
                  emailOk={guardEmailOk}
                  making={photoSend.state === "sending"}
                  onMake={() => sendToWorkshop(null)}
                  onRefresh={fetchGuardRender}
                />
                <button type="button" className="claimBtn" onClick={doClaim} disabled={claimBusy}>
                  {claimBusy ? "Saving your claim..." : "Claim your gift home"}
                </button>
                <p className="placeholderNote">
                  By claiming you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
                </p>
              </>
            ) : giftMode ? (
              <>
                <p className="holdNote">Give this home for ${selectedGiftPrice}.</p>
                {selectedGiftFlat ? (
                  <p>
                    You get a link to send. Your friend opens it, adds a photo, and moves in. Their puppet is part
                    of your gift. It costs them nothing.
                  </p>
                ) : (
                  <p>
                    A gift of this home costs its price, ${selectedPlot.price}. The flat $5 gift covers homes at
                    $5 and under. You get a link to send. Your friend opens it, adds a photo, and moves in. It
                    costs them nothing.
                  </p>
                )}
                {giftDone ? (
                  <>
                    <label className="field">
                      <span>Your reveal link. Send it to your friend:</span>
                      <input readOnly value={`${origin}${giftDone.revealPath}`} onFocus={(e) => e.target.select()} />
                    </label>
                    <button
                      type="button"
                      className="claimBtn"
                      onClick={() => {
                        if (navigator.clipboard) navigator.clipboard.writeText(`${origin}${giftDone.revealPath}`);
                        setGiftCopied(true);
                      }}
                    >
                      {giftCopied ? "Copied" : "Copy reveal link"}
                    </button>
                    <p className="placeholderNote">
                      Your gift is saved. One step left: pay the ${giftDone.price} through Stripe to finish it.
                      Until you pay, the home is held for your friend, and the gift is not paid for yet.
                    </p>
                    {checkoutUrlFor(giftDone.price) ? (
                      <p className="placeholderNote">
                        Pay for the gift:{" "}
                        <a href={checkoutUrlFor(giftDone.price)} target="_blank" rel="noreferrer">
                          {checkoutUrlFor(giftDone.price)}
                        </a>
                      </p>
                    ) : null}
                  </>
                ) : (
                  <>
                    <label className="field">
                      <span>Your name. It signs the gift, so your friend knows who it is from.</span>
                      <input
                        type="text"
                        value={giftName}
                        onChange={(e) => setGiftName(e.target.value)}
                        placeholder="Your name"
                        maxLength={40}
                      />
                    </label>
                    <label className="field">
                      <span>Your email. No account, no password. Your email is just how we know it is you. It proves the gift is yours.</span>
                      <input
                        type="email"
                        value={giftEmail}
                        onChange={(e) => setGiftEmail(e.target.value)}
                        placeholder="you@example.com"
                        maxLength={80}
                      />
                    </label>
                    {giftError ? <p className="placeholderNote">{giftError}</p> : null}
                    <button type="button" className="claimBtn" onClick={doGift} disabled={giftBusy}>
                      {giftBusy ? "Saving your gift..." : "Save the gift and get the link"}
                    </button>
                    <button type="button" className="giftToggle" onClick={() => setGiftMode(false)}>
                      Claim this home for myself instead
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                {selectedHold ? (
                  <p className="holdNote">
                    {tokenForBlock(BLOCK_BY_PLOT[selectedPlot.id])
                      ? `You have the ${selectedHold.crew_name} crew invite for this block. You can claim this home.`
                      : `This home is held for the ${selectedHold.crew_name} crew. You need their invite link to claim it. The hold has ${holdDaysLeft(selectedHold)} ${holdDaysLeft(selectedHold) === 1 ? "day" : "days"} left.`}
                  </p>
                ) : null}
                {giveawayBefore ? (
                  <p className="holdNote">
                    From December 7, the first 100 homes are free in the founding giveaway. This home sells at its
                    normal price until then.
                  </p>
                ) : null}
                {giveawayFull ? (
                  <p className="holdNote">All 100 founding homes are claimed. This home is its normal price now.</p>
                ) : null}
                {giveawayOpen ? (
                  <>
                    <p className="holdNote">This home is free in the founding giveaway.</p>
                    <p>
                      Its price is ${selectedPlot.price}. You pay nothing, and there is no payment step. Your
                      sign comes with it, free. {giveaway.claimed} of {giveaway.total} founding homes are
                      claimed.
                    </p>
                  </>
                ) : (
                  <p>
                    Home price ${selectedPlot.price}.{" "}
                    {draft.tier === "full"
                      ? `Make yourself at home: $${total} all in. Your sign, the dress up kit, six links with one as a shop sign, a song or video card, a QR code on your deed, three remakes if the proof is not right, and your name on the door.`
                      : selectedPlot.price >= 5
                        ? "This home carries the full set in its price: your sign, the dress up kit, six links with one as a shop sign, a song or video card, a QR code on your deed, three remakes if the proof is not right, and your name on the door."
                        : "Just the home: no sign. Pick Make yourself at home in the builder to add your sign and the dress up kit."}
                  </p>
                )}
                {giveawayOpen ? (
                  <label className="field">
                    <span>Your sign. It comes with your free home: write it now, or later inside your home.</span>
                    <input
                      type="text"
                      value={draft.globalMessage}
                      onChange={(e) => setDraft({ ...draft, globalMessage: e.target.value })}
                      placeholder="Be kind, it travels."
                      maxLength={90}
                      className={signIssue && !signIssue.mild ? "fieldWarn" : undefined}
                    />
                    <span className="charCount">
                      {(draft.globalMessage || "").length} / 90
                      {signIssue && !signIssue.mild
                        ? ` · ${SIGN_PAINTER_COPY}`
                        : signIssue
                          ? " · one mild word there will be starred by the sign painter"
                          : ""}
                    </span>
                  </label>
                ) : null}
                <label className="field">
                  <span>Your email. No account, no password. Your email is just how we know it is you. It saves your claim and proves the home is yours.</span>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    placeholder="you@example.com"
                    maxLength={80}
                  />
                </label>
                <ClaimPuppetGuard
                  kind={claimGuard}
                  render={guardRenderRow}
                  email={draft.email}
                  emailOk={guardEmailOk}
                  making={photoSend.state === "sending"}
                  onMake={() => sendToWorkshop(null)}
                  onRefresh={fetchGuardRender}
                />
                {giveawayOpen || !payStep ? null : payPromoted ? (
                  <>
                    {paidReturn ? (
                      <p className="paidLine">Your payment is in. One step left: claim this home.</p>
                    ) : (
                      <p className="placeholderNote">
                        Two steps: pay at Stripe, then claim here. The pay button opens Stripe. Come back and press
                        Claim this home, and your deed shows here.
                      </p>
                    )}
                    <p className="placeholderNote">
                      Step 1 is behind you. Still need the pay page?{" "}
                      <a href={payStep.url} target="_blank" rel="noreferrer">
                        Pay again at Stripe
                      </a>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="placeholderNote">
                      Two steps: pay at Stripe, then claim here. The pay button opens Stripe. Come back and press
                      Claim this home, and your deed shows here.
                    </p>
                    <p>
                      <a
                        className="claimBtn payBtn"
                        href={payStep.url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setPayClicked(true)}
                      >
                        Pay ${payStep.amount} at Stripe
                      </a>
                    </p>
                  </>
                )}
                {payStep && !giveawayOpen && !payPromoted ? (
                  <button type="button" className="claimStepBtn" onClick={doClaim} disabled={claimBusy}>
                    {claimBusy ? "Saving your claim..." : "Step 2: claim this home"}
                  </button>
                ) : (
                  <button type="button" className="claimBtn" onClick={doClaim} disabled={claimBusy}>
                    {claimBusy ? "Saving your claim..." : giveawayOpen ? "Claim your free home" : "Claim this home"}
                  </button>
                )}
                {giveawayOpen ? null : <p className="placeholderNote">Pay once. No rent. Your home is yours for good.</p>}
                <p className="placeholderNote">
                  By claiming you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
                </p>
                {giveawayOpen ? null : <p className="placeholderNote">{CHECKOUT_PLACEHOLDER_NOTE}</p>}
                <button
                  type="button"
                  className="giftToggle"
                  onClick={() => {
                    setGiftMode(true);
                    setGiftEmail((prev) => prev || draft.email || loadSessionEmail());
                  }}
                >
                  Give this home instead, ${selectedGiftPrice}
                </button>
              </>
            )}
          </div>
        ) : null}

        {selectedPlot && selectedResident ? (
          <ResidentCard
            resident={selectedResident}
            founderOf={founderOfById.get(selectedResident.id) || null}
            plot={selectedPlot}
            neighbours={neighboursFor(selectedResident).map((x) => ({ ...x, imgSrc: imgForResident(x.resident) }))}
            imgSrc={imgForResident(selectedResident)}
            shareUrl={origin ? `${origin}/p/${selectedPlot.id}` : ""}
            nextDoor={nextDoorPlot}
            onOpenPlot={openPlot}
            emailHint={draft.email}
            myResident={myResident}
            isOwner={Boolean(selectedResident.dbClaim && myResident && myResident.plotId === selectedPlot.id)}
            faceForPlotId={faceForPlotId}
            onRenderChanged={loadClaims}
            onDressUpSaved={(puppet) => setDraft((d) => ({ ...d, ...puppet }))}
            block={BLOCK_BY_ID[BLOCK_BY_PLOT[selectedPlot.id]] || null}
            hold={holdByBlock[BLOCK_BY_PLOT[selectedPlot.id]] || null}
            party={selectedParty}
            nearbyParty={selectedNearbyParty}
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
                  ? claim.giveaway || claim.giftGiverName
                    ? claim.plot.prestige
                      ? `Feltville gold deed for ${claim.plot.prestige}. Your home is saved. No payment taken`
                      : "Feltville deed. Your home is saved. No payment taken"
                    : claim.paymentStatus === "paid"
                      ? claim.plot.prestige
                        ? `Feltville gold deed for ${claim.plot.prestige}. Your home is saved`
                        : "Feltville deed. Your home is saved"
                      : claim.plot.prestige
                        ? `Feltville gold deed for ${claim.plot.prestige}. Your home is saved. It is yours once the payment lands`
                        : "Feltville deed. Your home is saved. It is yours once the payment lands"
                  : claim.plot.prestige
                    ? `Feltville gold deed for ${claim.plot.prestige}. Not saved yet. No payment taken`
                    : "Feltville deed. Not saved yet. No payment taken"}
              </p>
              {!claim.persisted ? (
                <p className="placeholderNote">
                  We could not save your home, so this deed is only a first look. The home is not held for you.
                  Add your email in the builder. Then pick this home on the map and claim it again to save it.
                </p>
              ) : null}
              {claim.persisted && !claim.giveaway && !claim.giftGiverName && claim.paymentStatus === "paid" ? (
                <p className="deedMessage">Paid. This home is yours.</p>
              ) : null}
              {claim.persisted && !claim.giveaway && !claim.giftGiverName && claim.paymentStatus !== "paid" && deedPayStep ? (
                <>
                  <p className="placeholderNote">
                    Still to pay: paying is its own step, at Stripe. The home is yours once the payment lands.
                  </p>
                  <p>
                    <a className="claimBtn payBtn" href={deedPayStep.url} target="_blank" rel="noreferrer">
                      Pay ${deedPayStep.amount} at Stripe
                    </a>
                  </p>
                </>
              ) : null}
              <h3>{claim.resident.name}</h3>
              <p>
                From {claim.resident.hometown}. Now living at {claim.resident.address}, {zoneById(claim.plot.zoneId)?.name}.
              </p>
              {claim.persisted && founderOfById.get(claim.resident.id) ? (
                <p className="deedMessage">
                  You are the first person from {founderOfById.get(claim.resident.id)} to join Feltville. That
                  makes you its Founder here, for good.
                </p>
              ) : null}
              {claim.plot.prestige ? (
                <p className="prestigeNote">
                  {claim.plot.prestige}: the only one in all of Feltville. Claimed at ${claim.plot.price}.
                </p>
              ) : null}
              <p>
                Home · {claim.giveaway ? "Founding giveaway, free" : `$${claim.total}`} ·{" "}
                {claim.giveaway
                  ? claim.resident.hasSign
                    ? "With your sign"
                    : "With your sign, ready to write inside your home"
                  : claim.resident.hasSign
                    ? "With your sign and dress up kit"
                    : "Home only"}
              </p>
              {claim.persisted && claim.homeCount > 1 ? (
                <MainHomePanel
                  plotId={claim.plot.id}
                  email={draft.email}
                  isMain={claim.isMain}
                  onChanged={() => {
                    setClaim((c) => (c ? { ...c, isMain: true, mainPlotId: claim.plot.id } : c));
                    loadClaims();
                  }}
                />
              ) : null}
              {claim.giveaway ? (
                <p className="deedMessage">A founding giveaway home. It cost nothing, and it is yours for good.</p>
              ) : null}
              {claim.plot.prestige ? null : (
                <p className="placeholderNote">
                  Your home starts as a tent on your land, pitched beside your puppet, so the whole village can see
                  someone lives there. Settle in, with a sign, a link, or a few words about you, and a house goes
                  up in the tent's place.
                </p>
              )}
              {claim.resident.globalMessage ? (
                <p className="deedMessage">Their message to the world: &ldquo;{claim.resident.globalMessage}&rdquo;</p>
              ) : null}
              {claim.giftGiverName ? (
                <p className="deedMessage">
                  This home was a gift from {claim.giftGiverName}. Say thanks the Feltville way: bring the next
                  neighbor. Homes start at $1. A full gift home is $5.
                </p>
              ) : null}
              <label className="field">
                <span>Your home link, put it in your bio:</span>
                <input readOnly value={plotLink} onFocus={(e) => e.target.select()} />
              </label>
              <p className="placeholderNote">Your home page: your links, your sign, your neighbors. It never moves. An address here looks like feltville.com/maggie.</p>
              {claim.fullTier ? (
                <>
                  <PlotQr value={plotLink} />
                  <p className="placeholderNote">
                    This link and QR code open the map right on your home. Share it, and the card shows your puppet
                    and your home.
                  </p>
                </>
              ) : (
                <p className="placeholderNote">
                  That link opens the map right on your home. Make yourself at home adds a QR code of it here on
                  your deed.
                </p>
              )}
              {claim.persisted ? (
                <div className="welcomeHome">
                  <p className="workshopTitle">Welcome home. Now pick your name before someone else does.</p>
                  <p className="placeholderNote">
                    Your name on the door is your short link: feltville.com/yourname. It comes with Make yourself
                    at home, and it is first come, first served. Your sign, your links, and your dress up wait in
                    your home: open it on the map and settle in.
                  </p>
                  <HandlePicker
                    email={draft.email}
                    currentHandle={claim.handle || null}
                    onChanged={(h) => {
                      setClaim((c) => (c ? { ...c, handle: h, resident: { ...c.resident, handle: h } } : c));
                      loadClaims();
                    }}
                  />
                </div>
              ) : null}
              {claim.persisted ? <SocietyDeedBlock emailDefault={draft.email} /> : null}
              {claim.claimId ? (
                <div className="workshopBox">
                  <p className="workshopTitle">Your puppet</p>
                  {claim.resident.renderStatus === "live" && claim.resident.puppetImageUrl ? (
                    <p className="renderStatusNote">
                      Your puppet is made and moved in. It is the face on your home card above.
                    </p>
                  ) : photoSend.claimId === claim.claimId && (photoSend.state === "queued" || photoSend.state === "proof_ready") ? (
                    <p className="renderStatusNote">
                      {photoSend.state === "proof_ready"
                        ? "Your proof is ready. It is on your home card above, waiting for your approval."
                        : "Puppet in the workshop. Your puppet is being made, and you approve the proof before your puppet moves in."}
                    </p>
                  ) : draft.photoData ? (
                    <>
                      <p className="placeholderNote">
                        Make your puppet right here. It takes about half a minute. Your proof shows up on this
                        page, and we email you when it is ready. You approve it before your puppet moves in.
                      </p>
                      <button
                        type="button"
                        className="claimBtn"
                        onClick={() => sendToWorkshop(claim.claimId)}
                        disabled={photoSend.state === "sending"}
                      >
                        {photoSend.state === "sending" && photoSend.claimId === claim.claimId
                          ? "Making your puppet..."
                          : "Make my puppet"}
                      </button>
                      {photoSend.state === "sending" && photoSend.claimId === claim.claimId ? (
                        <p className="renderStatusNote">
                          The workshop is making your puppet. This takes about half a minute.
                        </p>
                      ) : null}
                      {photoSend.state === "error" && photoSend.claimId === claim.claimId ? (
                        <p className="placeholderNote">{photoSend.message}</p>
                      ) : null}
                    </>
                  ) : (
                    <p className="placeholderNote">
                      Add a photo in the builder above, then make your puppet here. You approve the proof before
                      your puppet moves in.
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
              <p className="placeholderNote">When three homes on your block are claimed by real residents, one of you can hold the rest of the block for your crew.</p>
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
            residents={residents}
            emailDefault={draft.email}
            seedPlotId={claim.resident.plotId}
            blockFirst={claimBlockComplete}
          />
          </>
        ) : null}
      </section>

      <section id="census" className="section">
        <h2>The Puppet Census</h2>
        <Census
          plots={PLOTS}
          residents={residents}
          residentByPlot={residentByPlot}
          parties={parties}
          giftedPlotIds={Object.keys(giftByPlotId)}
          onOpenResident={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) openPlot(p);
          }}
          onVisitAddress={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) visitPlot(p);
          }}
        />
      </section>

      <section id="directory" className="section">
        <h2>The Directory</h2>
        <p className="sectionLede">Every neighbor, their hometown, their address, their sign.</p>
        <Directory
          residents={residents}
          founderOfById={founderOfById}
          imgForResident={imgForResident}
          onOpenResident={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) openPlot(p);
          }}
        />
      </section>

      <section className="section">
        <h2>Prices follow the land</h2>
        <ul className="priceList">
          <li>
            <span>
              <span className="eyebrow priceEyebrow">Entry level</span>
              <strong>A little place of your own</strong> · Your puppet, your address, three links on your door.
            </span>
            <span>$1 to $3</span>
          </li>
          <li>
            <span>
              <span className="eyebrow priceEyebrow">The $5 level</span>
              <strong>Make yourself at home</strong> · Your sign, the dress up kit, six links, your name on the
              door. On a home under $5, add $4.
            </span>
            <span>$5</span>
          </li>
          <li>
            <span>
              <span className="eyebrow priceEyebrow">Top level</span>
              <strong>The best addresses in town</strong> · The biggest homes on the map, the full set in the
              price.
            </span>
            <span>$10 to $1,000</span>
          </li>
        </ul>
        <div className="patronBlock">
          <h3>Founding Patrons</h3>
          <p>
            None of the ten is ever reissued. Patrons get their name in the village registry, on the town map,
            and the gold seal on their deed page.
          </p>
          <ul className="patronList">
            {prestigeRows.map(({ name, price, plot, resident }) => (
              <li key={plot.id}>
                <span>
                  <strong>{name}</strong> · {plot.number} {plot.street}, {zoneById(plot.zoneId)?.name}
                </span>
                {resident ? (
                  <span className="patronTaken">Claimed by {resident.name}</span>
                ) : (
                  <>
                    <span className="patronOpen">Open · ${price}</span>
                    <button type="button" className="claimBtn patronClaim" onClick={() => openPlot(plot)}>
                      Claim yours
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="patronClose">Bragging rights are free. These come with the gold seal.</p>
        </div>
      </section>

      <section className="section">
        <h2>The Feltville Society</h2>
        <p className="sectionLede">
          Members get the Gazette every month, seasonal changes to their home, extra wardrobe, first word on
          new land, and a vote on new district names.
        </p>
        <p className="sectionLede">The founding rate will be $5 a month.</p>
        <p className="sectionLede">
          No membership required, ever. Join or leave whenever you like; your home is yours either way.
        </p>
        <p className="sectionLede">We are making a list now. No payment, no sign up charge, nothing to cancel.</p>
        <SocietyCountMeIn emailDefault={draft.email} />
      </section>

      <section className="section">
        <h2>Give a home. Bring your person.</h2>
        <p className="sectionLede">Some gifts get used up. This one moves in.</p>
        <p className="sectionLede">
          For $5, your friend gets a home, a puppet from their photo, and their own sign. You pick the home.
          They do the rest.
        </p>
        <p className="sectionLede">
          Pricier homes gift at their own price.
        </p>
        <button
          type="button"
          className="claimBtn"
          onClick={() => {
            setGiftNotice("Pick any open home on the map. In its panel, choose Give this home.");
            document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          Pick a home to gift
        </button>
      </section>

      <section className="section">
        <h2>One town, growing</h2>
        <p className="sectionLede">
          One town, one map, with room for 10,000 homes in all. The Founding District is open now.
        </p>
        <p className="sectionLede">
          When a district runs about 80 percent full, the next opens beside it: residents get two days to pick
          one home first, at the normal price, and half of the best homes wait for the public opening.
        </p>
      </section>

      <footer className="siteFooter">
        <p className="footerTagline">Real people. Felt lives. Good neighbors.</p>
        <p>Feltville. An invented place, still growing.</p>
        <p>
          <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a>
        </p>
      </footer>
    </main>
  );
}
