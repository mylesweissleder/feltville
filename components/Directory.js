"use client";

import { useMemo, useState } from "react";
import { zoneById } from "../lib/village";
import { signKindShort } from "../lib/signKind";

// The world directory. Searchable by name and hometown. Every
// resident's global message shows under their name and address, that
// is the point of the sign. Two kinds of neighbors live here and
// the list says which is which: real residents who joined, and the
// founding cast, the invented neighbors who live on the map while
// the village fills. Joined residents sort above the cast. The
// first real claimant from any town is that town's Founder in
// Feltville; the title is computed over real claims only (see
// founderByResidentId in lib/village.js) and the cast never
// carries it. A person with more than one home has a row per
// home: the main home's row wears their @handle badge, and a
// second home's row is badged Second home instead (the handle
// lands on the main home, lib/mainHome.js). Every row, cast or
// joined, opens that resident's card through onOpenResident,
// the same card the map opens. The
// list starts short (PREVIEW_COUNT rows) so the page does not
// scroll forever; a button opens the full list. Each row wears
// the resident's felt face, the same one the map gives them.
// Until the claims register has answered, the list holds in a
// loading state rather than show the cast alone as if final,
// and a search that matches nobody says so in one line
// instead of leaving a blank under the search box.
const PREVIEW_COUNT = 8;

export default function Directory({ residents, founderOfById, onOpenResident, imgForResident, claimsLoaded = true, claimsFailed = false, onRetryClaims = null }) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? residents.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.hometown.toLowerCase().includes(q) ||
            r.country.toLowerCase().includes(q) ||
            (r.handle && `@${r.handle}`.includes(q)) ||
            (r.handle && r.handle.includes(q))
        )
      : residents;
    // Joined residents first, founding cast after. The sort is
    // stable, so each group keeps its own order.
    return [...base].sort((a, b) => (a.seed ? 1 : 0) - (b.seed ? 1 : 0));
  }, [residents, query]);

  const joinedShown = filtered.filter((r) => !r.seed).length;
  const castShown = filtered.length - joinedShown;
  const visible = expanded ? filtered : filtered.slice(0, PREVIEW_COUNT);

  // Until the register read lands, this list is the founding
  // cast alone: a partial Directory that reads as final, with
  // a count of zero joined that is not true yet. Hold it in a
  // quiet loading state instead. A failed read says so, with
  // a way to try again.
  if (claimsFailed) {
    return (
      <div className="directory">
        <p className="directoryEmpty">
          We could not open the Directory just now. The register is not answering.{" "}
          {onRetryClaims ? (
            <button type="button" className="textBtn" onClick={onRetryClaims}>
              Try again
            </button>
          ) : null}
        </p>
      </div>
    );
  }
  if (!claimsLoaded) {
    return (
      <div className="directory">
        <p className="directoryEmpty">One moment. The Directory is opening.</p>
      </div>
    );
  }

  return (
    <div className="directory">
      <div className="directoryHead">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setExpanded(false);
          }}
          placeholder="Search a name or a hometown, try Omaha"
          className="directorySearch"
        />
        <span className="directoryCount">
          {filtered.length} {filtered.length === 1 ? "neighbor" : "neighbors"}: {joinedShown} joined, {castShown} founding cast
        </span>
      </div>
      {filtered.length === 0 ? (
        <p className="directoryEmpty">No neighbors match that yet.</p>
      ) : null}
      <ul className="directoryList">
        {visible.map((r) => {
          const hasLinks = Array.isArray(r.links) && r.links.length > 0;
          const openable = Boolean(onOpenResident);
          const founderOf = founderOfById ? founderOfById.get(r.id) : null;
          const face = imgForResident ? imgForResident(r) : "";
          return (
            <li
              key={r.id}
              className={openable ? "directoryItem directoryItemClickable" : "directoryItem"}
              onClick={openable ? () => onOpenResident(r) : undefined}
              title={openable ? "Open their home page" : undefined}
            >
              {face ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="avatarFace" src={face} alt="" aria-hidden="true" />
              ) : (
                <span className="avatarDot" style={{ background: r.felt }} aria-hidden="true" />
              )}
              <div className="directoryText">
                <div className="directoryName">
                  {r.name}
                  {r.handle && r.isMain !== false ? <span className="handleBadge">@{r.handle}</span> : null}
                  {r.dbClaim && r.isMain === false ? <span className="secondHomeBadge">Second home</span> : null}
                  {founderOf ? <span className="founderBadge">Founder, {founderOf}</span> : null}
                  {r.seed ? <span className="castBadge">Founding cast</span> : null}
                  {hasLinks ? <span className="linksBadge">Links on their home</span> : null}
                </div>
                <div className="directoryAddr">
                  {r.address}, {zoneById(r.zoneId)?.name} · From {r.hometown}
                  {r.country ? `, ${r.country}` : ""}
                </div>
                {/* A sign with a kind reads as the kind, small:
                    "Asks: a chess partner", "Gives: guitar
                    lessons". A plain message keeps its quotes,
                    exactly as it always has. */}
                {signKindShort(r.signKind, r.globalMessage) ? (
                  <div className="directoryKind">{signKindShort(r.signKind, r.globalMessage)}</div>
                ) : r.globalMessage ? (
                  <div className="directoryMessage">&ldquo;{r.globalMessage}&rdquo;</div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {filtered.length > PREVIEW_COUNT ? (
        <button type="button" className="showMore" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Show fewer" : `Show all ${filtered.length} neighbors`}
        </button>
      ) : null}
    </div>
  );
}
