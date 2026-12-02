"use client";

import { useState } from "react";
import { zoneById, zoneTheme, embedPlatform } from "../lib/village";
import ProofPanel from "./ProofPanel";
import SettleIn from "./SettleIn";
import HoldPanel from "./HoldPanel";
import { SceneDressing, StitchLine, TentDressing } from "./PlotScene";
import StitchesPanel, { useStitches } from "./Stitches";
import { useWaves, WavesBar, OwnerNewsLine } from "./Waves";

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

// The resident card: what opens when a plot is clicked. It is built
// as a scene first, because the scene is the whole pitch: you, as a
// puppet, standing on land that is yours.
//
//   THE SCENE   the puppet (their finished render when they have
//               one, else their real felt face in a stitched ring,
//               the same face the map shows), their global message
//               on a big wooden sign, and their one featured link
//               hanging in the scene as a shop sign.
//   WHO         name, dual address, prestige note.
//   THEIR LINKS the rest of their links as clean rows, plus the
//               optional video or song card (a linked media card,
//               no iframed players in v1).
//   WAVES       the wordless hello above the stitches: one tap,
//               a count, and the latest wavers by their @names.
//   STITCHES    the guestbook as a line of felt patches across the
//               scene, and the patch cards with the sign form below
//               it. Leave a stitch: say hi like a neighbour.
//   THE BLOCK   Meet my neighbours, each with their real felt face,
//               and the block hold panel when this block has one.
//   THE DOOR    share this plot, and the open plot next door.
//
// Seeded founding cast residents have no links and no embed, so
// those parts simply never render for them.

const EMBED_VERB = { YouTube: "Watch on YouTube", Spotify: "Listen on Spotify", TikTok: "Watch on TikTok" };

function linkHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export default function ResidentCard({ resident, founderOf = null, plot, neighbours = [], onOpenPlot, emailHint = "", onRenderChanged, onDressUpSaved, block = null, hold = null, blockClaimCount = 0, holdToken = null, onHoldChanged, imgSrc = "", shareUrl = "", nextDoor = null, myResident = null, isOwner = false, faceForPlotId = null }) {
  const [copied, setCopied] = useState(false);
  const stitches = useStitches(plot.id);
  const waves = useWaves(plot.id);
  const theme = zoneTheme(plot.zoneId);
  const zone = zoneById(plot.zoneId);
  const links = Array.isArray(resident.links) ? resident.links : [];
  const featured = links.find((l) => l.featured) || null;
  const rest = links.filter((l) => l !== featured);
  const platform = resident.embedUrl ? embedPlatform(resident.embedUrl) : null;

  const sharePlot = () => {
    if (shareUrl && navigator.clipboard) navigator.clipboard.writeText(shareUrl);
    setCopied(true);
  };

  return (
    <div className="residentCard" style={{ background: theme.ground }}>
      {/* THE SCENE: you, as a puppet, on land that is yours. */}
      <div className="plotScene" style={{ background: `linear-gradient(180deg, #fdf8ec 0%, ${theme.ground} 78%)` }}>
        <SceneDressing zoneId={plot.zoneId} />
        {plot.prestige ? null : <TentDressing />}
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

      {/* WHO LIVES HERE */}
      <div className="cardHead">
        <div>
          <h3>{resident.name}</h3>
          <p className="cardAddress">
            From {resident.hometown}
            {resident.country ? `, ${resident.country}` : ""}. Now living at {resident.address}, {zone?.name}.
          </p>
          {resident.handle ? (
            <p className="cardHandle">
              @{resident.handle} · feltville.com/{resident.handle}
            </p>
          ) : null}
          {!isOwner ? (
            <p className="cardMood">This is their home page. Wave, leave a stitch, or meet the neighbours.</p>
          ) : null}
          <p className="cardMood">{theme.mood}. Prop: {resident.prop}. Wearing a {resident.outfit}.</p>
          {resident.seed ? (
            <p className="cardMood">Founding cast. An invented neighbour, here while the village fills.</p>
          ) : founderOf ? (
            <p className="cardMood">Founder, {founderOf}. The first person from their town to move in.</p>
          ) : null}
          {resident.giftGiverName ? (
            <p className="cardMood">This home was a gift from {resident.giftGiverName}.</p>
          ) : null}
          {plot.prestige ? <p className="prestigeNote">{plot.prestige}. The only one of its kind, and it has its resident.</p> : null}
        </div>
      </div>

      {resident.globalMessage ? null : (
        <p className="cardMood">No sign yet over this puppet.</p>
      )}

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
          when there is nothing new. */}
      {isOwner && resident.dbClaim ? <OwnerNewsLine plot={plot} /> : null}

      {/* SETTLING IN: the owner's room. The sign, the links, the
          dress up, and the name on the door live here now, behind
          the claim email, not in the builder. */}
      {isOwner && resident.dbClaim ? (
        <SettleIn
          key={resident.claimId || resident.id}
          resident={resident}
          plot={plot}
          emailHint={emailHint}
          onSaved={onRenderChanged}
          onDressUpSaved={onDressUpSaved}
        />
      ) : null}

      {/* THEIR LINKS: their work, one tap away. */}
      {platform ? (
        <a className="embedCard" href={resident.embedUrl} target="_blank" rel="noopener noreferrer">
          <span className="embedVerb">{EMBED_VERB[platform]}</span>
          <span className="embedHost">{platform} · tap to open</span>
        </a>
      ) : null}

      {rest.length ? (
        <div className="linkRows">
          {rest.map((l, i) => (
            <a key={`${l.url}-${i}`} href={l.url} target="_blank" rel="noopener noreferrer">
              <span className="linkRowLabel">{l.label}</span>
              <span className="linkRowHost">{linkHost(l.url)}</span>
            </a>
          ))}
        </div>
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
          <span className="neighbourTitle">Meet my neighbours</span>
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
