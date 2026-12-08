"use client";

import { useEffect, useMemo, useState } from "react";
import { PLOTS, PLOT_BY_ID, BLOCK_BY_ID, BLOCK_BY_PLOT, zoneById, zoneTheme } from "../lib/village";
import { cleanSessionEmail, loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";
import { capturePhotoData } from "./Builder";
import ResidentCard from "./ResidentCard";
import SiteFooter from "./SiteFooter";
import SettleIn from "./SettleIn";
import VillageToday from "./VillageToday";
import { BarePlotScene } from "./PlotScene";
import HandlePicker from "./HandlePicker";
import MainHomePanel from "./MainHomePanel";
import CrewShotPanel from "./CrewShot";
import SiteHeader from "./SiteHeader";
import { useVillageData, tokenForBlockFrom, PlotQr, SocietyDeedBlock } from "./villageCore";

// One home, its own page: feltville.com/p/<plotId>, and the
// resident's handle lands here too. The resident card is the
// page (the scene, their links, stitches, waves, the
// neighbors strip). A visitor meets exactly that. The owner
// meets the return landing: the same card bent to the
// experience (the news under the scene, their home as the
// world sees it), a slice of the village today under it,
// and every tool, Settling in, the deed room (the home link
// and its QR, the name on the door, the Society block, the
// puppet workshop for this home's claim), and the Crew Shot
// studio, behind one door labeled Tend your home, closed on
// arrival. An open home shows its bare land and the way to
// claim it, which lives on the Build page.
export default function HomePageApp({ plotId, visitedText = "" }) {
  const plot = PLOT_BY_ID[plotId];
  const {
    residents,
    claimsLoaded,
    claimsFailed,
    residentByPlot,
    founderOfById,
    imgForResident,
    faceForPlotId,
    myResident,
    holdByBlock,
    partyByBlock,
    blockClaimCounts,
    holdTokens,
    origin,
    loadClaims,
    loadHolds,
    rememberHoldToken,
    rememberMyPlot,
  } = useVillageData();
  // The email this browser already gave the app, the owner's
  // hint for every gated room on the page.
  const [emailHint, setEmailHint] = useState("");
  // The puppet spec the workshop send uses, seeded from the
  // resident and kept current by the dress up inside
  // Settling in, the same sync the builder draft kept.
  const [spec, setSpec] = useState(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoData, setPhotoData] = useState("");
  const [photoSend, setPhotoSend] = useState({ state: "idle", message: "" });
  const [copied, setCopied] = useState(false);
  // The owner door: an owner who arrives on a browser that does
  // not remember the claim (the welcome letter opened on a
  // phone, a cleared browser) sees their home as a stranger.
  // The door asks for the claim email, checks it against the
  // register (the settle route's owner gate), and on a match
  // remembers the plot in this browser, so Settling in and the
  // deed open exactly as they do for the claiming browser.
  const [doorOpen, setDoorOpen] = useState(false);
  const [doorEmail, setDoorEmail] = useState("");
  const [doorState, setDoorState] = useState("idle");
  const [doorOwner, setDoorOwner] = useState(false);
  // The Tend your home door: closed on arrival, always. The
  // owner lands in the experience; the tools wait behind this
  // one door until they are wanted.
  const [tendOpen, setTendOpen] = useState(false);
  // The one identity field for the whole door. Every room
  // behind the door used to ask for the claim email in its
  // own field (Settling in, the Society block, the puppet
  // workshop, the Crew Studio), four asks for one answer.
  // Now the door itself asks, once, at its top, when this
  // browser does not already hold the session email; the
  // moment the typed address is a whole email it becomes
  // the session email, and every room below works off it
  // without a field of its own.
  const [identityDraft, setIdentityDraft] = useState("");
  const identityKnown = Boolean(cleanSessionEmail(emailHint));
  const onIdentityDraft = (value) => {
    setIdentityDraft(value);
    const cleaned = cleanSessionEmail(value);
    if (cleaned) {
      saveSessionEmail(cleaned);
      setEmailHint(cleaned);
    }
  };

  useEffect(() => {
    setEmailHint(loadSessionEmail());
  }, []);

  const resident = plot ? residentByPlot[plot.id] || null : null;

  useEffect(() => {
    if (resident && !spec) {
      setSpec({
        outfit: resident.outfit,
        prop: resident.prop,
        pose: resident.pose,
        felt: resident.felt,
        hair: resident.hair,
        hairColor: resident.hairColor,
        line: "",
      });
    }
  }, [resident, spec]);

  // The nearest claimed plots to a resident, for the Meet my
  // neighbors strip on their card.
  const neighboursFor = (r) => {
    const mine = PLOT_BY_ID[r.plotId];
    if (!mine) return [];
    const dist = (p) => (p.x - mine.x) ** 2 + (p.y - mine.y) ** 2;
    return residents
      .filter((x) => x.plotId !== r.plotId)
      .map((x) => ({ resident: x, plot: PLOT_BY_ID[x.plotId] }))
      .filter((x) => x.plot)
      .sort((a, b) => dist(a.plot) - dist(b.plot))
      .slice(0, 4);
  };

  // The nearest open plot to this home: the plot next door,
  // for the quiet line at the foot of the resident card.
  const nextDoorPlot = useMemo(() => {
    if (!plot || !resident) return null;
    let best = null;
    let bestDist = Infinity;
    for (const p of PLOTS) {
      if (p.id === plot.id || residentByPlot[p.id]) continue;
      const d = (p.x - plot.x) ** 2 + (p.y - plot.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }, [plot, resident, residentByPlot]);

  // The nearest resident to an open plot: who you would live
  // next to, shown in the open plot's scene.
  const nearestResident = useMemo(() => {
    if (!plot || resident) return null;
    let best = null;
    let bestDist = Infinity;
    for (const r of residents) {
      const p = PLOT_BY_ID[r.plotId];
      if (!p) continue;
      const d = (p.x - plot.x) ** 2 + (p.y - plot.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }, [plot, resident, residents]);

  const blockId = plot ? BLOCK_BY_PLOT[plot.id] : null;
  const block = blockId ? BLOCK_BY_ID[blockId] || null : null;
  const party = blockId ? partyByBlock[blockId] || null : null;
  const nearbyParty = useMemo(() => {
    if (!plot || party) return null;
    const ownBlock = blockId ? BLOCK_BY_ID[blockId] : null;
    if (!ownBlock) return null;
    for (const [bid, p] of Object.entries(partyByBlock)) {
      if (!p || p.phase !== "live" || bid === ownBlock.id) continue;
      const other = BLOCK_BY_ID[bid];
      if (other && other.zoneId === ownBlock.zoneId) return p;
    }
    return null;
  }, [plot, party, blockId, partyByBlock]);

  const isOwner =
    Boolean(resident && resident.dbClaim && myResident && myResident.plotId === plot.id) || doorOwner;

  // The owner door's tap: check the typed email against this
  // home's claim. A match remembers the plot in this browser
  // (the same keepsake the claim wrote) and makes the email
  // the session email, so every gated room on the page opens
  // with it. A wrong email gets a plain no, and the visitor
  // view does not change at all.
  const tryDoor = async () => {
    const addr = (doorEmail || "").trim().toLowerCase();
    if (!plot || !addr || doorState === "busy") return;
    setDoorState("busy");
    try {
      const res = await fetch(
        `/api/claims/settle?plotId=${encodeURIComponent(plot.id)}&email=${encodeURIComponent(addr)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDoorState("error");
        return;
      }
      if (data?.owner) {
        saveSessionEmail(addr);
        setEmailHint(addr);
        rememberMyPlot(plot.id);
        setDoorOwner(true);
        setDoorState("idle");
      } else {
        setDoorState("no");
      }
    } catch {
      setDoorState("error");
    }
  };
  const founderOf = resident ? founderOfById.get(resident.id) || null : null;

  const onOpenPlot = (p) => {
    if (!p) return;
    if (residentByPlot[p.id]) {
      window.location.assign(`/p/${p.id}`);
    } else {
      window.location.assign(`/build?plot=${p.id}`);
    }
  };

  const onPhoto = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setPhotoUrl(URL.createObjectURL(file));
    setPhotoData("");
    capturePhotoData(file, (dataUrl) => setPhotoData(dataUrl));
  };

  // Send the uploaded photo plus this home's puppet spec to
  // the workshop, for this claim. The resident approving the
  // proof is the gate; the proof panel at the top of the card
  // is where it lands.
  const sendClaimPuppet = async () => {
    const email = (emailHint || "").trim().toLowerCase();
    if (!photoData || !email || photoSend.state === "sending" || !resident?.claimId) return;
    setPhotoSend({ state: "sending", message: "" });
    try {
      const res = await fetch("/api/renders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          claimId: resident.claimId,
          photoData,
          spec: {
            outfit: spec?.outfit || resident.outfit,
            prop: spec?.prop || resident.prop,
            pose: spec?.pose || resident.pose,
            freeText: spec?.line || "",
            felt: spec?.felt || resident.felt,
            hair: spec?.hair || resident.hair,
            hairColour: spec?.hairColor || resident.hairColor,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPhotoSend({
          state: "error",
          message: data?.error || "The workshop could not take your photo just now. Try again in a moment.",
        });
        return;
      }
      setPhotoSend({ state: data.status === "proof_ready" ? "proof_ready" : "queued", message: "" });
      loadClaims();
    } catch {
      setPhotoSend({
        state: "error",
        message: "The workshop could not take your photo just now. Try again in a moment.",
      });
    }
  };

  if (!plot) return null;

  const zone = zoneById(plot.zoneId);
  // The home link is the shareable address: the resident's
  // handle when they hold one, else this page's own /p/
  // address. The deed shows it and the QR encodes it.
  const plotLink = resident
    ? resident.handle
      ? `${origin}/${resident.handle}`
      : `${origin}/p/${plot.id}`
    : "";
  const inviteLink = `${origin}/village?near=${plot.id}`;
  const fullTier = Boolean(resident && ((resident.tierPrice ?? 0) >= 5 || plot.prestige));
  const blockComplete = PLOTS.filter((p) => p.block === plot.block).every((p) => residentByPlot[p.id]);

  return (
    <main id="top">
      <SiteHeader />
      <section className="section">
        {resident ? (
          <>
            <ResidentCard
              resident={resident}
              founderOf={founderOf}
              plot={plot}
              neighbours={neighboursFor(resident).map((x) => ({ ...x, imgSrc: imgForResident(x.resident) }))}
              imgSrc={imgForResident(resident)}
              shareUrl={origin ? `${origin}/p/${plot.id}` : ""}
              nextDoor={nextDoorPlot}
              onOpenPlot={onOpenPlot}
              emailHint={emailHint}
              myResident={myResident}
              isOwner={isOwner}
              faceForPlotId={faceForPlotId}
              onRenderChanged={loadClaims}
              onDressUpSaved={(puppet) => setSpec((s) => ({ ...(s || {}), ...puppet }))}
              block={block}
              hold={blockId ? holdByBlock[blockId] || null : null}
              party={party}
              nearbyParty={nearbyParty}
              blockClaimCount={blockId ? blockClaimCounts[blockId] || 0 : 0}
              holdToken={blockId ? tokenForBlockFrom(holdTokens, null, blockId) : null}
              onHoldChanged={(h) => {
                if (h?.token) rememberHoldToken(h.block_id, h.token);
                loadHolds();
              }}
              landing={isOwner}
            />

            {/* The owner door: shown only on a claimed home, and
                only to a viewer this browser does not already
                know as the owner. Quiet by design: a stranger
                reads one small line, the owner gets their rooms. */}
            {resident.dbClaim && claimsLoaded && !isOwner ? (
              <div className="ownerDoor">
                {doorOpen ? (
                  <>
                    <p className="workshopTitle">This is my home</p>
                    <label className="field">
                      <span>The email you claimed with. No account, no password. Your email is just how we know it is you.</span>
                      <input
                        type="email"
                        value={doorEmail}
                        onChange={(e) => {
                          setDoorEmail(e.target.value);
                          setDoorState("idle");
                        }}
                        placeholder="you@example.com"
                        maxLength={80}
                      />
                    </label>
                    <button
                      type="button"
                      className="claimBtn"
                      onClick={tryDoor}
                      disabled={doorState === "busy" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((doorEmail || "").trim())}
                    >
                      {doorState === "busy" ? "Checking..." : "Open my home"}
                    </button>
                    {doorState === "no" ? (
                      <p className="gateNote">That email does not match this home. Try the email you claimed with.</p>
                    ) : null}
                    {doorState === "error" ? (
                      <p className="gateNote">That did not go through. Try again in a moment.</p>
                    ) : null}
                  </>
                ) : (
                  <p className="ownerDoorLine">
                    Is this your home?{" "}
                    <button
                      type="button"
                      className="textBtn"
                      onClick={() => {
                        setDoorEmail(emailHint || "");
                        setDoorOpen(true);
                      }}
                    >
                      This is my home
                    </button>
                  </p>
                )}
              </div>
            ) : null}

            {/* The hit counter, counted on the server as this
                page loaded (lib/pageViews.js). The line arrives
                ready made and is empty until the first counted
                visit, so no home wears a zero. */}
            {visitedText ? <p className="visitedLine">{visitedText}</p> : null}

            {/* THE VILLAGE TODAY: the owner's slice of the
                living village, under their own home. Their
                street's state, a party on it, and the newest
                asks and gives on the board. */}
            {isOwner ? (
              <VillageToday
                residents={residents}
                block={block}
                residentByPlot={residentByPlot}
                party={party}
              />
            ) : null}

            {/* TEND YOUR HOME: every tool the owner has, behind
                one door, closed on arrival. Settling in, the
                deed room, and the Crew Studio live in here,
                exactly as they worked when they greeted the
                owner at the top of the page. A resident returns
                to the world and visits the tools; the tools do
                not greet them. */}
            {isOwner ? (
              <div className="tendDoor">
                <button
                  type="button"
                  className="tendToggle"
                  aria-expanded={tendOpen}
                  onClick={() => setTendOpen((v) => !v)}
                >
                  <span>Tend your home</span>
                  <span className="tendCaret" aria-hidden="true">
                    {tendOpen ? "−" : "+"}
                  </span>
                </button>
                {!tendOpen ? (
                  <p className="tendHint">
                    Your sign, your links, your deed, and the workshop live in here, one tap away.
                  </p>
                ) : null}
                {tendOpen ? (
                  <div className="tendBody">
                    {/* THE ONE ASK: when this browser holds no
                        session email, the door asks for it here,
                        once, and every room below (Settling in,
                        the deed, the workshop, the studio) works
                        off what is typed. When the email is
                        known, no field stands here and none
                        stands below. */}
                    {!identityKnown ? (
                      <label className="field">
                        <span>No account, no password. Your email is just how we know it is you.</span>
                        <input
                          type="email"
                          value={identityDraft}
                          onChange={(e) => onIdentityDraft(e.target.value)}
                          placeholder="you@example.com"
                          maxLength={80}
                        />
                      </label>
                    ) : null}
                    <SettleIn
                      key={resident.claimId || resident.id}
                      resident={resident}
                      plot={plot}
                      emailHint={emailHint}
                      ownEmailField={false}
                      onSaved={loadClaims}
                      onDressUpSaved={(puppet) => setSpec((s) => ({ ...(s || {}), ...puppet }))}
                    />
                <div className="deedWrap">
                  <div className={plot.prestige ? "deed deedGold" : "deed"}>
                    <p className="deedEyebrow">
                      {plot.prestige
                        ? `Feltville gold deed for ${plot.prestige}. Your home is saved`
                        : "Feltville deed. Your home is saved"}
                    </p>
                    <h3>{resident.name}</h3>
                    <p>
                      From {resident.hometown}. Now living at {resident.address}, {zone?.name}.
                    </p>
                    {founderOf ? (
                      <p className="deedMessage">
                        You are the first person from {founderOf} to join Feltville. That makes you its Founder
                        here, for good.
                      </p>
                    ) : null}
                    {plot.prestige ? (
                      <p className="prestigeNote">
                        {plot.prestige}: the only one in all of Feltville. Claimed at ${plot.price}.
                      </p>
                    ) : null}
                    {resident.homeCount > 1 ? (
                      <MainHomePanel
                        plotId={plot.id}
                        email={emailHint}
                        isMain={resident.isMain !== false}
                        onChanged={loadClaims}
                      />
                    ) : null}
                    {plot.prestige ? null : (
                      <p className="placeholderNote">
                        Your home starts as a tent on your land, pitched beside your puppet, so the whole village
                        can see someone lives there. Settle in, with a sign, a link, or a few words about you,
                        and a house goes up in the tent&apos;s place.
                      </p>
                    )}
                    {resident.globalMessage ? (
                      <p className="deedMessage">
                        Their message to the world: &ldquo;{resident.globalMessage}&rdquo;
                      </p>
                    ) : null}
                    {resident.giftGiverName ? (
                      <p className="deedMessage">
                        This home was a gift from {resident.giftGiverName}. Say thanks the Feltville way: bring
                        the next neighbor. Homes start at $5.
                      </p>
                    ) : null}
                    <label className="field">
                      <span>Your home link, put it in your bio:</span>
                      <input readOnly value={plotLink} onFocus={(e) => e.target.select()} />
                    </label>
                    <p className="placeholderNote">Your home page: your links, your sign, your neighbors. It never moves. An address here looks like feltville.com/maggie.</p>
                    {fullTier ? (
                      <>
                        <PlotQr value={plotLink} />
                        <p className="placeholderNote">
                          This link and QR code open your home page. Share it, and the card shows your
                          puppet and your home.
                        </p>
                      </>
                    ) : (
                      <p className="placeholderNote">That link opens your home page.</p>
                    )}
                    <div className="welcomeHome">
                      <p className="workshopTitle">Welcome home. Now pick your name before someone else does.</p>
                      <p className="placeholderNote">
                        Your name on the door is your short link: feltville.com/yourname. It comes with Make
                        yourself at home, and it is first come, first served. Your sign, your links, and your
                        dress up wait in Settling in, right on this page.
                      </p>
                      <HandlePicker
                        email={emailHint}
                        currentHandle={resident.handle || null}
                        onChanged={() => loadClaims()}
                      />
                    </div>
                    <SocietyDeedBlock emailDefault={emailHint} emailAbove />
                    <div className="workshopBox">
                      <p className="workshopTitle">Your puppet</p>
                      {resident.renderStatus === "live" && resident.puppetImageUrl ? (
                        <p className="renderStatusNote">
                          Your puppet is made and moved in. It is the face on your home card above.
                        </p>
                      ) : resident.renderStatus === "proof_ready" ? (
                        <p className="renderStatusNote">
                          Your proof is ready. It is on your home card above, waiting for your approval.
                        </p>
                      ) : photoSend.state === "queued" || photoSend.state === "proof_ready" ? (
                        <p className="renderStatusNote">
                          {photoSend.state === "proof_ready"
                            ? "Your proof is ready. It is on your home card above, waiting for your approval."
                            : "Puppet in the workshop. Your puppet is being made, and you approve the proof before your puppet moves in."}
                        </p>
                      ) : (
                        <>
                          <p className="placeholderNote">
                            Make your puppet right here. It takes about half a minute. Your proof shows up on
                            this page, and we email you when it is ready. You approve it before your puppet
                            moves in.
                          </p>
                          {/* No email field here: the workshop
                              works off the one email the door
                              holds (the session email), the way
                              every room behind the door does
                              now. Without one, one quiet line
                              points up to the door's own ask. */}
                          {!emailHint ? (
                            <p className="gateNote">Add your email above to make your puppet.</p>
                          ) : null}
                          <label className="field">
                            <span>Your photo. A clear selfie works best, glasses, beard, big hair and all.</span>
                            <input type="file" accept="image/*" onChange={onPhoto} />
                          </label>
                          {photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={photoUrl} alt="Your photo, ready for the workshop" className="photoPreview" />
                          ) : null}
                          <button
                            type="button"
                            className="claimBtn"
                            onClick={sendClaimPuppet}
                            disabled={photoSend.state === "sending" || !photoData || !emailHint}
                          >
                            {photoSend.state === "sending" ? "Making your puppet..." : "Make my puppet"}
                          </button>
                          {photoSend.state === "sending" ? (
                            <p className="renderStatusNote">
                              The workshop is making your puppet. This takes about half a minute.
                            </p>
                          ) : null}
                          {photoSend.state === "error" ? <p className="placeholderNote">{photoSend.message}</p> : null}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="shareCard">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imgForResident(resident)} alt="Your puppet on its share card" className="shareFace" />
                    <p>
                      <strong>I live in Feltville.</strong> {resident.address}. From {resident.hometown}.
                    </p>
                    {resident.globalMessage ? <p>&ldquo;{resident.globalMessage}&rdquo;</p> : null}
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
                <CrewShotPanel
                  variant={blockComplete ? "block" : "commission"}
                  blockName={blockComplete ? plot.block : null}
                  residents={residents}
                  emailDefault={emailHint}
                  emailAbove
                  seedPlotId={resident.plotId}
                  blockFirst={blockComplete}
                />
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : claimsFailed ? (
          <div className="claimPanel">
            <h3>The village register is not answering</h3>
            <p className="plotLandingSub">
              We could not check who lives at {plot.number} {plot.street} just now, so we will not guess.
              Someone may already live here.
            </p>
            <button type="button" className="claimBtn" onClick={loadClaims}>
              Try again
            </button>
          </div>
        ) : claimsLoaded ? (
          <div className="claimPanel">
            <BarePlotScene
              zoneId={plot.zoneId}
              ground={zoneTheme(plot.zoneId).ground}
              neighbourName={nearestResident ? nearestResident.name : ""}
              neighbourImgSrc={nearestResident ? imgForResident(nearestResident) : ""}
            />
            <h3>
              {plot.prestige ? `${plot.prestige}, ` : ""}
              {plot.number} {plot.street}, {zone?.name}
            </h3>
            <p className="plotLandingSub">
              {zone?.name}, Feltville. {zone?.blurb}.
            </p>
            <p className="plotLandingSub">
              {plot.prestige
                ? `${plot.prestige}, the only one of its kind, is still open for $${plot.price}.`
                : `Still open for $${plot.price}. Claim it and move your puppet in.`}
            </p>
            <a className="claimBtn" href={`/build?plot=${plot.id}`}>
              Claim this home
            </a>
          </div>
        ) : (
          <p className="sectionLede">Opening this home...</p>
        )}
      </section>
      <SiteFooter />
    </main>
  );
}
