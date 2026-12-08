"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PLOTS, PLOT_BY_ID, zoneById, zoneTheme, cleanMessage, cleanLinks, cleanEmbedUrl, MAX_LINKS, BASIC_LINK_LIMIT, BLOCK_BY_ID, BLOCK_BY_PLOT, publishedTextIssue, SIGN_PAINTER_COPY } from "../lib/village";
import { checkoutUrlFor, payStepFor, CHECKOUT_PLACEHOLDER_NOTE } from "../lib/checkout";
import { holdDaysLeft } from "../lib/holds";
import { giftPriceForPlot } from "../lib/gifts";
import { giveawayPhase } from "../lib/giveaway";
import { renderIdFromParam } from "../lib/proofView";
import { claimGuardFor } from "../lib/claimGuard";
import { cleanSessionEmail, loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";
import VillageMap from "./VillageMap";
import MapBoundary from "./MapBoundary";
import Builder from "./Builder";
import { BarePlotScene } from "./PlotScene";
import CrewShotPanel from "./CrewShot";
import SiteFooter from "./SiteFooter";
import HoldPanel from "./HoldPanel";
import HandlePicker from "./HandlePicker";
import MainHomePanel from "./MainHomePanel";
import SiteHeader from "./SiteHeader";
import { useVillageData, tokenForBlockFrom, claimTotal, ClaimPuppetGuard, PlotQr, SocietyDeedBlock } from "./villageCore";

// The Build page: the Builder's own page, all four steps and
// the workshop, and below it the map with the claim panel,
// where a home is picked and claimed. This is where every
// claim in the village happens now: the pay and claim steps,
// the gift claim, the giveaway claim, and the deed that
// follows, exactly as they behaved when they lived on the
// one page. A tap on a home that already has a resident is a
// visit, and it goes to that home's own page.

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
  // No tier field: since the $5 floor there is one level, every home the full set.
  globalMessage: "",
  links: [],
  embedUrl: "",
};


export default function BuildApp() {
  const [draft, setDraft] = useState(DEFAULT_DRAFT);
  const [selectedPlot, setSelectedPlot] = useState(null);
  const [claim, setClaim] = useState(null);
  const [nearPlotId, setNearPlotId] = useState(null);
  const [inviteNotice, setInviteNotice] = useState("");
  const [claimNotice, setClaimNotice] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  // The active agreement: the claim buttons stay off until
  // the Terms box is ticked, and the server refuses a claim
  // without it (lib/terms.js). One state serves every claim
  // panel on this page.
  const [termsAgreed, setTermsAgreed] = useState(false);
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
  const [pendingPlotId, setPendingPlotId] = useState(null);
  const [copied, setCopied] = useState(false);
  // Puppet workshop sends this session: {state, message, renderId,
  // claimId}. claimId is null for a preview puppetize from the
  // builder, and the saved claim's id for a post claim send.
  const [photoSend, setPhotoSend] = useState({ state: "idle", message: "", renderId: null, claimId: null });
  const [invite, setInvite] = useState(null);
  const [pendingBlockId, setPendingBlockId] = useState(null);
  const [giftArrival, setGiftArrival] = useState(null);
  const [giftNotice, setGiftNotice] = useState("");
  const [giftMode, setGiftMode] = useState(false);
  // The giver's intent, carried in the address (/build?give=1,
  // where the homepage gift button points): the page heads
  // itself with the gift, and every open home picked on the
  // map opens its panel in gift mode, so the giver never has
  // to hunt for the "Give this home instead" toggle.
  const [giveIntent, setGiveIntent] = useState(false);
  const [giftName, setGiftName] = useState("");
  const [giftEmail, setGiftEmail] = useState("");
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftError, setGiftError] = useState("");
  const [giftDone, setGiftDone] = useState(null);
  const [giftCopied, setGiftCopied] = useState(false);
  const [recoverRenderId, setRecoverRenderId] = useState(null);

  const {
    residents,
    setResidents,
    claimsLoaded,
    holds,
    giveaway,
    giveawayFailed,
    holdTokens,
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
    imgForResident,
    holdByBlock,
    holdByPlotId,
    giftByPlotId,
    partyByBlock,
    blockClaimCounts,
  } = useVillageData();

  useEffect(() => {
    // The session email (lib/sessionEmail.js): an email this
    // browser gave the app on an earlier visit seeds the
    // draft, so the builder, the claim panel, and every form
    // that takes the draft's email open already knowing it.
    const savedEmail = loadSessionEmail();
    if (savedEmail) {
      setDraft((d) => (d.email ? d : { ...d, email: savedEmail }));
    }
    const params = new URLSearchParams(window.location.search);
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
    // A giver arriving from the homepage gift button:
    // /build?give=1. The intent is kept for the whole visit,
    // and the map is brought into view, because picking the
    // home is the giver's first step here, not the builder.
    if (params.get("give") === "1") {
      setGiveIntent(true);
      window.setTimeout(() => {
        document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
      }, 400);
    }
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

  // Deep link: /build?plot=<plotId> names the home this visit
  // is about (a gift reveal, a Founding Patrons claim door, a
  // tap on an open home on The Village page). Once the register
  // has loaded, an open home opens its claim panel here. A home
  // with a resident is a visit, and visits live on the home's
  // own page now, so the visit goes there instead.
  useEffect(() => {
    if (!pendingPlotId || !claimsLoaded) return;
    const plot = PLOT_BY_ID[pendingPlotId];
    setPendingPlotId(null);
    if (!plot) return;
    if (residentByPlot[plot.id]) {
      window.location.assign(`/p/${plot.id}`);
      return;
    }
    setSelectedPlot(plot);
    setNearPlotId(plot.id);
    document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
  }, [pendingPlotId, claimsLoaded, residentByPlot]);

  // The invite token this browser holds for a block, if any: one it
  // saved earlier, or the one in the link it just arrived with.
  const tokenForBlock = (blockId) => tokenForBlockFrom(holdTokens, invite, blockId);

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
  // so does the claim panel's pay step. A visit that arrived
  // with the gift intent opens each picked home in gift mode
  // from the start, with the giver's email prefilled the way
  // the manual toggle prefills it.
  useEffect(() => {
    setGiftMode(giveIntent);
    if (giveIntent) setGiftEmail((prev) => prev || loadSessionEmail());
    setGiftError("");
    setGiftDone(null);
    setGiftCopied(false);
    setPayClicked(false);
  }, [selectedPlot?.id, giveIntent]);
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
  const total = claimTotal(selectedPlot);
  // The pay step for the claim panel and the deed: the Stripe
  // link for this home's own price, with the amount that link
  // charges (lib/checkout.js payStepFor keeps the two honest
  // together). Null only when no link exists at all.
  const payStep = selectedPlot ? payStepFor(selectedPlot.price) : null;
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
  // The phase the date alone proves (lib/giveaway.js: the
  // date speaks first). Before December 7 it is "before"
  // whatever the register says, so a slow or failed read
  // changes nothing in the panel. From December 7 on, the
  // count decides, and until the read answers the panel does
  // not know whether this home is free: the blocked state.
  // A blocked panel shows no pay step and no claim button,
  // only the honest note and a way to check again, so nobody
  // is charged for a free home on the strength of a read
  // that never landed. The server still decides the claim
  // itself, as it always has.
  const giveawayDatePhase = giveawayPhase(new Date(), 0);
  const giveawayBlocked = !giveaway && giveawayDatePhase !== "before";
  // A Prestige home stands outside the giveaway entirely: the
  // free 100 are standard homes, so for a Prestige home the
  // panel offers no free claim, the pay path stands, and a
  // failed giveaway read never blocks its panel either (the
  // blocked state exists so nobody pays for a free home by
  // mistake, and a Prestige home is never free). The server
  // refuses a giveaway claim on a Prestige home with the same
  // word, so this is the panel keeping step with the register.
  const selectedIsPrestige = Boolean(selectedPlot && selectedPlot.prestige);
  const giveawayOpenHere = giveawayOpen && !selectedIsPrestige;
  const giveawayBlockedHere = giveawayBlocked && !selectedIsPrestige;
  // What a gift of the selected plot costs: the flat $5 gift price
  // at $5 and under, the plot's own price above that.
  const selectedGiftPrice = selectedPlot ? giftPriceForPlot(selectedPlot) : 5;
  const selectedGiftFlat = selectedGiftPrice <= 5;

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
    // since the $5 floor, every home carries the full set in its
    // price, so a paid claim is full level by construction.
    const fullTierClaim = plot.price >= 5;
    // A founding giveaway claim: while the giveaway is open, a
    // claim from this panel asks to be one of the first 100 free
    // homes. The server enforces the cap against the real register
    // count; this flag only asks. The level mirrors the server's
    // giveaway rule: the sign is included at any price, and the
    // rest follows the home's own level, because nothing is paid.
    const isGiveawayClaim = Boolean(!isGiftClaim && !plot.prestige && giveaway && giveaway.phase === "open");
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
      hasSign: isGiveawayClaim ? Boolean(writtenMessage) : true,
      globalMessage: writtenMessage,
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
            termsAccepted: termsAgreed || undefined,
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

  const inviteLink = claim ? `${origin}/village?near=${claim.plot.id}` : "";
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
  const deedPayStep = claim ? payStepFor(claim.plot.price) : null;
  const claimBlockComplete = claim?.plot?.block
    ? PLOTS.filter((p) => p.block === claim.plot.block).every((p) => residentByPlot[p.id])
    : false;

  return (
    <main id="top">
      <SiteHeader />

      {inviteNotice ? <p className="inviteBanner">{inviteNotice}</p> : null}
      {giftNotice ? <p className="inviteBanner">{giftNotice}</p> : null}
      {giveIntent && !claim ? (
        <p className="inviteBanner">
          You are here to give a home. Pick any open home on the map below, and the gift steps open with it:
          your name, your email, and the link to send your friend.
        </p>
      ) : null}
      {claimNotice ? <p className="claimNotice">{claimNotice}</p> : null}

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
          giveawayPhase={giveaway ? giveaway.phase : giveawayFailed ? null : giveawayDatePhase}
        />
      </section>

      {paidReturn && !paidLineInPanel ? (
        <p className="paidBanner">Your payment is in. Pick your home, then claim it.</p>
      ) : null}

      <section id="map" className="section">
        <h2>The Founding District</h2>
        <p className="sectionLede">
          Click any open home to claim it.
        </p>
        <MapBoundary>
          <VillageMap
            plots={PLOTS}
            residentByPlot={residentByPlot}
            selectedPlotId={selectedPlot?.id}
            nearPlotId={nearPlotId}
            holdByPlot={holdByPlotId}
            giftByPlot={giftByPlotId}
            partyByBlock={partyByBlock}
            onSelectPlot={(p) => {
              if (residentByPlot[p.id]) {
                window.location.assign(`/p/${p.id}`);
                return;
              }
              setSelectedPlot(p);
              setClaim(null);
            }}
          />
        </MapBoundary>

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
                <label className="termsCheck">
                  <input type="checkbox" checked={termsAgreed} onChange={(e) => setTermsAgreed(e.target.checked)} />
                  <span>
                    I agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
                  </span>
                </label>
                <button type="button" className="claimBtn" onClick={doClaim} disabled={claimBusy || !termsAgreed}>
                  {claimBusy ? "Saving your claim..." : "Claim your gift home"}
                </button>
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
                    <button
                      type="button"
                      className="giftToggle"
                      onClick={() => {
                        setGiftMode(false);
                        setGiveIntent(false);
                      }}
                    >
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
                {giveawayBlockedHere ? (
                  <>
                    <p className="holdNote">
                      {giveawayFailed
                        ? "We could not check the founding giveaway just now."
                        : "One moment. We are checking the founding giveaway."}
                    </p>
                    <p>
                      The first 100 homes are free while they last, and the giveaway may be open. We will not
                      show a pay step until we can check, so nobody pays for a free home by mistake.
                    </p>
                  </>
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
                {giveawayOpen && selectedIsPrestige ? (
                  <p className="holdNote">Prestige homes are not part of the founding giveaway.</p>
                ) : null}
                {giveawayOpenHere ? (
                  <>
                    <p className="holdNote">This home is free in the founding giveaway.</p>
                    <p>
                      Its price is ${selectedPlot.price}. You pay nothing, and there is no payment step. Your
                      sign comes with it, free. {giveaway.claimed} of {giveaway.total} founding homes are
                      claimed.
                    </p>
                  </>
                ) : giveawayBlockedHere ? null : (
                  <p>
                    Home price ${selectedPlot.price}. The full set comes with it: your sign, the dress up kit,
                    six links with one as a shop sign, a song or video card, a QR code on your deed, three
                    remakes if the proof is not right, and your name on the door.
                  </p>
                )}
                {giveawayOpenHere ? (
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
                {giveawayOpenHere || giveawayBlockedHere || !payStep ? null : payPromoted ? (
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
                {giveawayBlockedHere ? (
                  <p>
                    <button type="button" className="claimBtn" onClick={loadGiveaway}>
                      {giveawayFailed ? "Try again" : "Check again"}
                    </button>
                  </p>
                ) : payStep && !giveawayOpenHere && !payPromoted ? (
                  <button type="button" className="claimStepBtn" onClick={doClaim} disabled={claimBusy || !termsAgreed}>
                    {claimBusy ? "Saving your claim..." : "Step 2: claim this home"}
                  </button>
                ) : (
                  <button type="button" className="claimBtn" onClick={doClaim} disabled={claimBusy || !termsAgreed}>
                    {claimBusy ? "Saving your claim..." : giveawayOpenHere ? "Claim your free home" : "Claim this home"}
                  </button>
                )}
                {giveawayOpenHere || giveawayBlockedHere ? null : <p className="placeholderNote">Pay once. No rent. Your home is yours for good.</p>}
                {giveawayBlockedHere ? null : (
                  <label className="termsCheck">
                    <input type="checkbox" checked={termsAgreed} onChange={(e) => setTermsAgreed(e.target.checked)} />
                    <span>
                      I agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
                    </span>
                  </label>
                )}
                {giveawayOpenHere || giveawayBlockedHere ? null : <p className="placeholderNote">{CHECKOUT_PLACEHOLDER_NOTE}</p>}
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
                  neighbor. Homes start at $5.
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
                    This link and QR code open your home page. Share it, and the card shows your puppet
                    and your home.
                  </p>
                </>
              ) : (
                <p className="placeholderNote">That link opens your home page.</p>
              )}
              {claim.persisted ? (
                <div className="welcomeHome">
                  <p className="workshopTitle">Welcome home. Now pick your name before someone else does.</p>
                  <p className="placeholderNote">
                    Your name on the door is your short link: feltville.com/yourname. It comes with Make yourself
                    at home, and it is first come, first served. Your sign, your links, and your dress up wait in
                    your home: open your home page and settle in.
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

      <SiteFooter />
    </main>
  );
}
