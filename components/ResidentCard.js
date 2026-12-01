"use client";

import { zoneById, zoneTheme, embedPlatform } from "../lib/village";
import Puppet from "./Puppet";

// The resident card: a claimed plot's page, worn by its zone. It
// carries the puppet, the dual address, the global message, and the
// resident's own links. One link may be featured and renders as the
// big hero button; the rest sit as clean buttons below. An optional
// YouTube, Spotify, or TikTok embed renders as a linked media card
// (no iframed players in v1). Seeded founding cast residents have no
// links and no embed, so those sections simply never render for them.
// The Meet my neighbours strip is ours alone: the nearest claimed
// plots, each one a door into that neighbour's card.

const EMBED_VERB = { YouTube: "Watch on YouTube", Spotify: "Listen on Spotify", TikTok: "Watch on TikTok" };

export default function ResidentCard({ resident, plot, neighbours = [], onOpenPlot }) {
  const theme = zoneTheme(plot.zoneId);
  const zone = zoneById(plot.zoneId);
  const links = Array.isArray(resident.links) ? resident.links : [];
  const featured = links.find((l) => l.featured) || null;
  const rest = links.filter((l) => l !== featured);
  const platform = resident.embedUrl ? embedPlatform(resident.embedUrl) : null;

  return (
    <div className="residentCard" style={{ background: theme.ground }}>
      <div className="cardHead">
        <svg viewBox="-70 -110 140 150" className="cardPuppet" aria-label={`${resident.name} the puppet`}>
          <Puppet resident={resident} x={0} y={20} s={1.1} showSign />
        </svg>
        <div>
          <h3>{resident.name}</h3>
          <p className="cardAddress">
            From {resident.hometown}
            {resident.country ? `, ${resident.country}` : ""}. Now living at {resident.address}, {zone?.name}.
          </p>
          <p className="cardMood">{theme.mood}. Prop: {resident.prop}. Wearing a {resident.outfit}.</p>
          {plot.prestige ? <p className="prestigeNote">{plot.prestige}. One of one, and it has its resident.</p> : null}
        </div>
      </div>

      {resident.globalMessage ? (
        <p className="residentSign">&ldquo;{resident.globalMessage}&rdquo;</p>
      ) : (
        <p className="cardMood">No sign over this puppet. The plot only tier keeps it quiet.</p>
      )}

      {featured ? (
        <a className="featuredLink" href={featured.url} target="_blank" rel="noopener noreferrer">
          {featured.label}
        </a>
      ) : null}

      {platform ? (
        <a className="embedCard" href={resident.embedUrl} target="_blank" rel="noopener noreferrer">
          <span className="embedVerb">{EMBED_VERB[platform]}</span>
          <span className="embedHost">{platform} · tap to open</span>
        </a>
      ) : null}

      {rest.length ? (
        <div className="bioLinks">
          {rest.map((l, i) => (
            <a key={`${l.url}-${i}`} href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label}
            </a>
          ))}
        </div>
      ) : null}

      {neighbours.length ? (
        <div className="neighbourStrip">
          <span className="neighbourTitle">Meet my neighbours</span>
          <div className="neighbourRow">
            {neighbours.map(({ resident: n, plot: np }) => (
              <button
                key={n.id}
                type="button"
                className="neighbourChip"
                onClick={() => onOpenPlot && onOpenPlot(np)}
                title={`${n.name}, ${n.address}`}
              >
                <svg viewBox="-70 -110 140 150" className="neighbourPuppet" aria-hidden="true">
                  <Puppet resident={n} x={0} y={20} s={1} />
                </svg>
                <span>{n.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
