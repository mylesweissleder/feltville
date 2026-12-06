"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { PLOT_BY_ID, RESIDENTS, BLOCK_BY_PLOT, founderByResidentId } from "../lib/village";
import { cleanSessionEmail, loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";
import { assignFaces } from "../lib/faces";
import { FACES } from "../lib/facesData";
import ProofPanel from "./ProofPanel";

// The shared core of every Feltville page, split out of the old
// one page app when the village became pages (Home, Build, The
// Village, and each home its own page). What lives here is what
// every page needs the same way: how a saved claim reads as a
// resident, the Society ask and its retirement, the claim
// panel's puppet guard, and one hook that loads the village
// registers (claims, holds, gifts, parties, the giveaway) and
// derives the maps every surface reads from. Pages keep their
// own state; this is the ground they all stand on.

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
    // The sign's kind (lib/signKind.js): an ask, a give, or no
    // kind, a plain message. It rides the sign everywhere the
    // sign goes: the card, the Directory, the board.
    signKind: c.sign_kind || null,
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
export function PlotQr({ value }) {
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
export function SocietyCountMeIn({ emailDefault = "", onStandingChange, emailAbove = false }) {
  const inputRef = useRef(null);
  const inputId = useId();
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
  // Behind the Tend door on a home page (emailAbove), the
  // page asks for the email once, at the door's top, and this
  // ask never stands a second field under it: with no email
  // known yet, one quiet line points up, and the moment the
  // door's answer lands, the one tap row above takes over.
  if (emailAbove && !known) {
    return <p className="gateNote">Add your email above to join the list.</p>;
  }
  // The pill's tap: the button stands at full strength even
  // with an empty or unfinished address (no washed disabled
  // look), and a tap then just focuses the input.
  const tapYes = () => {
    if (!emailOk) {
      if (inputRef.current) inputRef.current.focus();
      return;
    }
    sayYes(email);
  };

  return (
    <div>
      <label className="field" htmlFor={inputId}>
        <span>Your email, for the list. No account, no password. Your email is just how we know it is you. Nothing else is taken.</span>
      </label>
      <div className="emailPill">
        <input
          id={inputId}
          ref={inputRef}
          type="email"
          value={email}
          onChange={(e) => {
            setTouched(true);
            setEmail(e.target.value);
          }}
          placeholder="you@example.com"
          maxLength={80}
        />
        <button type="button" className="emailPillBtn" onClick={tapYes} disabled={state === "busy"}>
          {state === "busy" ? "Adding you..." : "Count Me In"}
        </button>
      </div>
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
export function SocietyDeedBlock({ emailDefault = "", emailAbove = false }) {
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
      <SocietyCountMeIn emailDefault={emailDefault} onStandingChange={setStanding} emailAbove={emailAbove} />
    </div>
  );
}


// What a claim costs: the home's price, full stop. Since the
// $5 floor (2026-12-02) every home carries the full set in its
// price, so there is no level add-on left to add.
export function claimTotal(plot) {
  if (!plot) return 0;
  return plot.price;
}


// Small counts read better as words on the street report: "Two
// doors left" lands warmer than "2 doors left".
export const DOOR_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

// The claim panel's puppet guard (lib/claimGuard.js): what the
// panel says about the visitor's photo puppet before a claim
// proceeds, so a claim never silently goes out with the parts
// spec while the real puppet waits in the workshop. The
// decision is the pure helper's; this is only its voice. The
// parts only path (kind "none") renders nothing at all.
export function ClaimPuppetGuard({ kind, render, email, emailOk, making, onMake, onRefresh }) {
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


// The invite token this browser holds for a block, if any: one it
// saved earlier, or the one in the link it just arrived with.
export function tokenForBlockFrom(holdTokens, invite, blockId) {
  return holdTokens[blockId] || (invite && invite.blockId === blockId ? invite.token : null);
}

// The village registers, loaded once per page and merged over
// the seeded cast, with every derived map the surfaces read.
// Any register that fails to load leaves the seeded village
// standing exactly as it was; the claims and giveaway reads
// also report their failure, so a surface that would present
// the seeded village as final can say so instead.
export function useVillageData() {
  const [residents, setResidents] = useState(RESIDENTS);
  const [claimsLoaded, setClaimsLoaded] = useState(false);
  // Whether the claims read has failed at least once and not
  // yet succeeded since. Loaded and failed are different
  // answers: a page that cannot read the register must say
  // so, never present the seeded village as the whole truth
  // (an open looking home that is really claimed, a count of
  // zero that is really unknown).
  const [claimsFailed, setClaimsFailed] = useState(false);
  const [holds, setHolds] = useState([]);
  const [gifts, setGifts] = useState([]);
  const [parties, setParties] = useState([]);
  // The founding giveaway's public state (phase, claimed,
  // total) from /api/giveaway. The server computes it from
  // the Los Angeles date and the real register count; the
  // client only reads it. Null until it loads.
  const [giveaway, setGiveaway] = useState(null);
  // Whether the giveaway read has failed and not yet
  // succeeded since. A failed read is not the same as no
  // giveaway: surfaces that would act on the phase (above
  // all the claim panel's pay step) must know the read
  // failed and say so, with a way to try again.
  const [giveawayFailed, setGiveawayFailed] = useState(false);
  // Block holds: the crew invite tokens this browser itself
  // holds. Tokens live in localStorage because the register
  // never hands them back out: having the token is what makes
  // you crew.
  const [holdTokens, setHoldTokens] = useState({});
  // The plots this browser has claimed, remembered locally for
  // the same reason hold tokens are: the register never hands
  // identity back out (claims return no emails), so the browser
  // remembers what it claimed. This is what lets a returning
  // resident sign a stitch as themselves, from their own
  // address.
  const [myPlotIds, setMyPlotIds] = useState([]);
  const [origin, setOrigin] = useState("");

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
  // standing exactly as it was, and is remembered as a failure
  // (claimsFailed) so a surface that would present the seeded
  // village as final can say the register is not answering instead.
  // A later success clears the failure.
  const loadClaims = useCallback(async () => {
    try {
      const res = await fetch("/api/claims");
      if (!res.ok) {
        setClaimsFailed(true);
        return;
      }
      const data = await res.json();
      setClaimsFailed(false);
      const claimResidents = (Array.isArray(data?.claims) ? data.claims : [])
        .map(claimToResident)
        .filter(Boolean);
      if (claimResidents.length) {
        const claimedPlots = new Set(claimResidents.map((r) => r.plotId));
        setResidents((prev) => [...prev.filter((r) => !claimedPlots.has(r.plotId)), ...claimResidents]);
      }
    } catch {
      // Seeded only is a fine village, but the failure is named.
      setClaimsFailed(true);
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

  // The founding giveaway's public state. A failure is
  // remembered (giveawayFailed), not swallowed: the homepage
  // section shows a could not load line with a retry, and the
  // claim panel will not present a pay step on the strength
  // of a read that never answered. A later success clears it.
  const loadGiveaway = useCallback(async () => {
    try {
      const res = await fetch("/api/giveaway");
      if (!res.ok) {
        setGiveawayFailed(true);
        return;
      }
      const data = await res.json();
      if (data && typeof data.claimed === "number" && typeof data.phase === "string") {
        setGiveaway({ phase: data.phase, claimed: data.claimed, total: data.total || 100 });
        setGiveawayFailed(false);
      } else {
        setGiveawayFailed(true);
      }
    } catch {
      setGiveawayFailed(true);
    }
  }, []);

  useEffect(() => {
    loadGiveaway();
  }, [loadGiveaway]);


  // This browser's own keepsakes: where the page lives (for
  // the links a deed hands out), the crew tokens it holds,
  // and the plots it remembers claiming.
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
  }, []);

  const residentByPlot = useMemo(
    () => Object.fromEntries(residents.map((r) => [r.plotId, r])),
    [residents]
  );

  // Founder titles, computed over real claims only: the earliest
  // saved claim from each town. The founding cast is never in this
  // map, so the first real buyer from a town gets the title even
  // when a cast member shares the town.
  const founderOfById = useMemo(() => founderByResidentId(residents), [residents]);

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

  return {
    residents,
    setResidents,
    claimsLoaded,
    claimsFailed,
    holds,
    gifts,
    parties,
    giveaway,
    giveawayFailed,
    holdTokens,
    myPlotIds,
    origin,
    loadClaims,
    loadHolds,
    loadGifts,
    loadParties,
    loadGiveaway,
    rememberMyPlot,
    rememberHoldToken,
    residentByPlot,
    founderOfById,
    faceByResident,
    imgForResident,
    faceForPlotId,
    myResident,
    holdByBlock,
    holdByPlotId,
    giftByPlotId,
    partyByBlock,
    blockClaimCounts,
  };
}
