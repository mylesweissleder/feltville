"use client";

import { useState } from "react";
import { PLOT_BY_ID, zoneById, zoneTheme, embedPlatform } from "../lib/village";
import ProofPanel from "./ProofPanel";
import SettleIn from "./SettleIn";
import HoldPanel from "./HoldPanel";
import { SceneDressing, StitchLine, TentDressing, HouseDressing, HouseRenderDressing } from "./PlotScene";
import { dwellingKind } from "../lib/dwelling";
import { signKindLine, signKindTag } from "../lib/signKind";
import { displayHouse } from "../lib/houseRender";
import { resolveHouseVariant } from "../lib/houseVariant";
import StitchesPanel, { useStitches } from "./Stitches";
import { useWaves, WavesBar, OwnerNewsLine, OwnerLandingNews } from "./Waves";
import CrewWall from "./CrewWall";

// Render status lines, in plain village language. Queued means the
// puppet is being made against the Feltville standard; proof_ready
// means the resident has the decision, and their approval is the
// gate. No status here waits on anyone else.
const RENDER_STATUS_LINE = {
  queued: "Puppet in the workshop",
  proof_ready: "Your proof is ready",
  reroll_requested: "Your puppet is being made again, with your change",
  approved: "Proof approved. Your puppet is in. This is the face your home wears.",
  live: "Puppet moved in",
};

// The resident card: a person's home on the web, and what opens
// when a plot is clicked or a bio link lands. It reads the way a
// stranger needs it to read, in this order:
//
//   WHOSE HOME  the identity block at the top: the resident's
//               name set large,
//               their @handle and Feltville address as a real
//               address line, the dual address, their short bio in
//               their own voice when they have written one, and a
//               strip of felt chips carrying their personality
//               (the zone mood, their prop, their outfit, where
//               they are from). The honesty lines live here too:
//               founding cast, Founder of a town, a gifted home,
//               prestige, and a second home, with the way to the
//               main home it belongs to.
//   THE OWNER'S machinery next, for owners only: the proof panel
//               or render status, the news line, and SettleIn.
//               On the return landing (the landing prop, set by
//               the home page for its owner) the order bends to
//               the ruling that a resident returns to the world:
//               SettleIn leaves the card for the Tend your home
//               door below it, and the news line runs deeper,
//               under the scene.
//   THEIR LINKS one headed block with every link in it: the
//               featured link first with a Start here tag (it also
//               hangs in the scene as the shop sign), the rest as
//               clean rows, and the song or video card inside the
//               same block.
//   CREW WALL   under the links, a finished Crew Shot this
//               resident ordered, framed with its crew's names.
//   THE SCENE   the puppet on its land (their finished render when
//               they have one, else their real felt face in a
//               stitched ring, the same face the map shows), their
//               global message on a big wooden sign, the featured
//               link as a shop sign, and the stitch line. A sign
//               with a kind (lib/signKind.js) wears a stitched
//               ASK or GIVE tag on the board, and a plain words
//               line under the scene reads it as what it is.
//   WAVES       the wordless hello above the stitches: one tap,
//               a count, and the latest wavers by their @names.
//   STITCHES    the guestbook as a line of felt patches across the
//               scene, and the patch cards with the sign form below
//               it. Leave a stitch: say hi like a neighbor.
//   THE BLOCK   Meet my neighbors, each with their real felt face,
//               and the block hold panel when this block has one.
//   THE DOOR    share this plot, and the open plot next door.
//
// Seeded founding cast residents have no links and no embed, so
// the links block simply never renders for them.

const EMBED_VERB = { YouTube: "Watch on YouTube", Spotify: "Listen on Spotify", TikTok: "Watch on TikTok" };

function linkHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export default function ResidentCard({ resident, founderOf = null, plot, neighbours = [], onOpenPlot, emailHint = "", onRenderChanged, onDressUpSaved, block = null, hold = null, blockClaimCount = 0, holdToken = null, onHoldChanged, imgSrc = "", shareUrl = "", nextDoor = null, myResident = null, isOwner = false, faceForPlotId = null, party = null, nearbyParty = null, landing = false }) {
  const [copied, setCopied] = useState(false);
  const stitches = useStitches(plot.id);
  const waves = useWaves(plot.id);
  const theme = zoneTheme(plot.zoneId);
  const zone = zoneById(plot.zoneId);
  const links = Array.isArray(resident.links) ? resident.links : [];
  const featured = links.find((l) => l.featured) || null;
  const rest = links.filter((l) => l !== featured);
  const platform = resident.embedUrl ? embedPlatform(resident.embedUrl) : null;
  // The dwelling on the land (lib/dwelling.js): a Prestige home
  // wears its own vignette, a settled in resident's home is a
  // house in the zone's style, and everyone else starts as a tent.
  const dwelling = dwellingKind({ prestige: Boolean(plot.prestige), resident });
  // This home's own house (lib/houseVariant.js): the dealt
  // variant for the plot, with the resident's picks over it.
  // The same resolution the OG share image runs, so the scene
  // and the card a neighbor shares always show one house.
  const houseVariant =
    dwelling === "house" ? resolveHouseVariant(plot.id, resident.housePicks) : null;
  // The dwelling with the resident's own felted house in the
  // line (lib/houseRender.js): when a house they love stands
  // on this plot, it stands ahead of the dealt house and the
  // tent. The image rides the claim read like the puppet's.
  const houseDisplay = displayHouse({
    prestige: Boolean(plot.prestige),
    resident,
    houseImageUrl: resident.houseImageUrl || null,
  });
  // A second home (lib/mainHome.js): this person lives at
  // their main home, and this is their other place. The main
  // home's plot is what the line below links to.
  const mainPlot =
    resident.dbClaim && resident.isMain === false && resident.mainPlotId
      ? PLOT_BY_ID[resident.mainPlotId] || null
      : null;
  const mainAddress = mainPlot ? `${mainPlot.number} ${mainPlot.street}` : "";
  const firstName = String(resident.name || "").trim().split(/\s+/)[0] || "";
  const hasLinks = Boolean(featured || rest.length || platform);

  const sharePlot = () => {
    if (shareUrl && navigator.clipboard) navigator.clipboard.writeText(shareUrl);
    setCopied(true);
  };

  return (
    <div className="residentCard" style={{ background: theme.ground }}>
      {/* WHOSE HOME THIS IS: the top of a person's page, not a
          caption under a picture. Name first and large, the web
          address as an address, then the personality chips. */}
      <div className="cardIdentity">
        <h3 className="cardName">{resident.name}</h3>
        {resident.handle ? (
          <p className="cardHandle">
            @{resident.handle} · feltville.com/{resident.handle}
          </p>
        ) : null}
        <p className="cardAddress">
          From {resident.hometown}
          {resident.country ? `, ${resident.country}` : ""}. Now living at {resident.address}, {zone?.name}.
        </p>
        {resident.bio ? <p className="cardBio">{resident.bio}</p> : null}
        <div className="traitChips">
          <span className="traitChip">{theme.mood}</span>
          {resident.prop ? <span className="traitChip">Prop: {resident.prop}</span> : null}
          {resident.outfit ? <span className="traitChip">Wearing a {resident.outfit}</span> : null}
        </div>
        {resident.seed ? (
          <p className="cardMood">Founding cast. An invented neighbor, here while the village fills.</p>
        ) : founderOf ? (
          <p className="cardMood">Founder, {founderOf}. The first person from their town to move in.</p>
        ) : null}
        {resident.giftGiverName ? (
          <p className="cardMood">This home was a gift from {resident.giftGiverName}.</p>
        ) : null}
        {mainPlot ? (
          <p className="cardMood">
            A second home of {resident.name}.{" "}
            <button type="button" className="censusAddrLink" onClick={() => onOpenPlot && onOpenPlot(mainPlot)}>
              They live at {mainAddress}.
            </button>
          </p>
        ) : null}
        {plot.prestige ? <p className="prestigeNote">{plot.prestige}. The only one of its kind, and it has its resident.</p> : null}
      </div>

      {resident.dbClaim && resident.renderStatus === "proof_ready" && resident.renderId ? (
        <ProofPanel
          renderId={resident.renderId}
          proofUrl={resident.proofUrl}
          emailHint={emailHint}
          onChanged={onRenderChanged}
        />
      ) : resident.dbClaim && RENDER_STATUS_LINE[resident.renderStatus] ? (
        <p className="renderStatusNote">{RENDER_STATUS_LINE[resident.renderStatus]}</p>
      ) : null}

      {/* THE OWNER'S NEWS: what landed on this home since the
          owner's last visit, counted by the register. Quiet
          when there is nothing new. On the return landing
          (landing, the owner's own home page) the deeper
          news line runs under the scene instead, and this
          spot stays empty: one news line per home. */}
      {isOwner && resident.dbClaim && !landing ? <OwnerNewsLine plot={plot} /> : null}

      {/* SETTLING IN: the owner's room. The sign, the links, the
          dress up, and the name on the door live here now, behind
          the claim email, not in the builder. On the return
          landing it does not greet the owner at all: the home
          page renders it behind the Tend your home door,
          below the card, and this spot stays empty. */}
      {isOwner && resident.dbClaim && !landing ? (
        <SettleIn
          key={resident.claimId || resident.id}
          resident={resident}
          plot={plot}
          emailHint={emailHint}
          onSaved={onRenderChanged}
          onDressUpSaved={onDressUpSaved}
        />
      ) : null}

      {/* THEIR LINKS: every link in one headed block, the featured
          one first. It keeps its twin in the scene as the shop
          sign; here it is the first row, tagged Start here. */}
      {hasLinks ? (
        <div className="cardLinks">
          <h4 className="cardLinksTitle">{firstName ? `${firstName}'s links` : "Their links"}</h4>
          <div className="linkRows">
            {featured ? (
              <a className="featuredRow" href={featured.url} target="_blank" rel="noopener noreferrer">
                <span className="linkRowLabel">{featured.label}</span>
                <span className="linkRowRight">
                  <span className="startHereTag">Start here</span>
                  <span className="linkRowHost">{linkHost(featured.url)}</span>
                </span>
              </a>
            ) : null}
            {rest.map((l, i) => (
              <a key={`${l.url}-${i}`} href={l.url} target="_blank" rel="noopener noreferrer">
                <span className="linkRowLabel">{l.label}</span>
                <span className="linkRowHost">{linkHost(l.url)}</span>
              </a>
            ))}
          </div>
          {platform ? (
            <a className="embedCard" href={resident.embedUrl} target="_blank" rel="noopener noreferrer">
              <span className="embedVerb">{EMBED_VERB[platform]}</span>
              <span className="embedHost">{platform} · tap to open</span>
            </a>
          ) : null}
        </div>
      ) : null}

      {/* THE CREW PICTURE: a finished Crew Shot this resident
          ordered hangs under their links, framed like the
          keepsake it is. The wall renders nothing until a
          picture exists. */}
      {resident.dbClaim ? <CrewWall plotId={plot.id} /> : null}

      {/* BLOCK PARTY: while this home's street is celebrating,
          one small line says so and points at the party wall.
          A party on a neighboring street in the same part of
          town earns the friendly version of the same line.
          Both arrive as public party shapes from the parent;
          ended parties render nothing. */}
      {party && party.phase === "live" ? (
        <p className="cardMood">
          Block party on {party.street} this week.{" "}
          <a href={`/party?block=${encodeURIComponent(party.blockId)}`}>Visit the party wall</a>
        </p>
      ) : nearbyParty && nearbyParty.phase === "live" ? (
        <p className="cardMood">
          There is a block party on {nearbyParty.street} this week.{" "}
          <a href={`/party?block=${encodeURIComponent(nearbyParty.blockId)}`}>Visit the party wall</a>
        </p>
      ) : null}

      {/* THE SCENE: you, as a puppet, on land that is yours. */}
      <div className="plotScene" style={{ background: `linear-gradient(180deg, #fdf8ec 0%, ${theme.ground} 78%)` }}>
        <SceneDressing zoneId={plot.zoneId} />
        {houseDisplay === "custom" ? (
          <HouseRenderDressing imageUrl={resident.houseImageUrl} />
        ) : dwelling === "house" ? (
          <HouseDressing zoneId={plot.zoneId} variant={houseVariant} />
        ) : dwelling === "tent" ? (
          <TentDressing />
        ) : null}
        {resident.puppetImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resident.puppetImageUrl} alt={`${resident.name} the puppet, made in the workshop`} className="sceneRender" />
        ) : imgSrc ? (
          <span className="sceneFaceRing">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imgSrc} alt={`${resident.name} the puppet`} className="sceneFace" />
          </span>
        ) : null}
        {resident.globalMessage ? (
          <div className="sceneSign">
            {/* The kind, stitched onto the board itself: a
                small felt tag in the sign's corner reading
                ASK or GIVE, so the scene says what kind of
                sign this is before a word is read. A plain
                message wears no tag. */}
            {signKindTag(resident.signKind) ? (
              <span className="sceneSignTag">{signKindTag(resident.signKind)}</span>
            ) : null}
            <span>{resident.globalMessage}</span>
          </div>
        ) : null}
        {featured ? (
          <a className="shopSign" href={featured.url} target="_blank" rel="noopener noreferrer">
            {featured.label}
          </a>
        ) : null}
        <StitchLine notes={stitches.lineNotes} count={stitches.count} />
      </div>

      {/* THE KIND, IN PLAIN WORDS: under the scene, the sign
          read as what it is. "Asking for: a book club."
          "Giving: guitar lessons." A plain message wears no
          line; the sign already says it. */}
      {signKindLine(resident.signKind, resident.globalMessage) ? (
        <p className="signKindLine">{signKindLine(resident.signKind, resident.globalMessage)}</p>
      ) : null}

      {resident.globalMessage ? null : (
        <p className="cardMood">No sign yet over this puppet.</p>
      )}

      {/* THE NEWS, ON THE LANDING: right under the scene, the
          first thing the returning owner reads after their own
          home: what landed while they were gone, with the
          newest stitch's first words, or the quiet line when
          the street is as they left it. */}
      {isOwner && resident.dbClaim && landing ? (
        <OwnerLandingNews plot={plot} notes={stitches.notes} notesLoaded={stitches.loaded} />
      ) : null}

      {/* WAVES: the wordless hello. One tap, no form; a
          resident in this browser waves with their claim
          email, so the wave can carry their @name. */}
      <WavesBar plot={plot} waves={waves} email={myResident ? emailHint : ""} />

      {/* STITCHES: the guestbook, hanging on the plot. */}
      <StitchesPanel
        plot={plot}
        stitches={stitches}
        emailHint={emailHint}
        myResident={myResident}
        isOwner={isOwner}
        faceForPlotId={faceForPlotId}
      />

      {/* THE BLOCK: your people around you. */}
      {neighbours.length ? (
        <div className="neighbourStrip">
          <span className="neighbourTitle">Meet my neighbors</span>
          <div className="neighbourRow">
            {neighbours.map(({ resident: n, plot: np, imgSrc: nImg }) => (
              <button
                key={n.id}
                type="button"
                className="neighbourChip"
                onClick={() => onOpenPlot && onOpenPlot(np)}
                title={`${n.name}, ${n.address}`}
              >
                {n.puppetImageUrl || nImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.puppetImageUrl || nImg} alt="" className="neighbourFace" />
                ) : null}
                <span>{n.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {resident.dbClaim && block && (hold || blockClaimCount >= 3) ? (
        <HoldPanel
          block={block}
          hold={hold}
          realClaimCount={blockClaimCount}
          emailDefault={emailHint}
          token={holdToken}
          onChanged={onHoldChanged}
        />
      ) : null}

      {/* THE DOOR: the next person joins the same way. */}
      <div className="cardDoor">
        {shareUrl ? (
          <button type="button" className="shareBtn" onClick={sharePlot}>
            {copied ? "Link copied" : "Share this home"}
          </button>
        ) : null}
        {nextDoor ? (
          <button type="button" className="nextDoorLine" onClick={() => onOpenPlot && onOpenPlot(nextDoor)}>
            The home next door is open. ${nextDoor.price}.
          </button>
        ) : null}
      </div>
    </div>
  );
}
