"use client";

import { useMemo, useState } from "react";
import { zoneById } from "../lib/village";
import CrewShotPanel from "./CrewShot";

// The world directory. Searchable by name and real hometown. Every
// resident's global message shows under their name and address, that
// is the point of the sign. The first claimant from any real town is
// that town's Founder in Feltville.
export default function Directory({ residents, onOpenResident }) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(60);

  const founders = useMemo(() => {
    const seen = new Map();
    for (const r of residents) {
      if (!seen.has(r.hometown.toLowerCase())) seen.set(r.hometown.toLowerCase(), r.id);
    }
    return seen;
  }, [residents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return residents;
    return residents.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.hometown.toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q)
    );
  }, [residents, query]);

  return (
    <div className="directory">
      <div className="directoryHead">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(60);
          }}
          placeholder="Search a name or a hometown, try Omaha"
          className="directorySearch"
        />
        <span className="directoryCount">{filtered.length} residents</span>
      </div>
      <ul className="directoryList">
        {filtered.slice(0, shown).map((r) => {
          const hasLinks = Array.isArray(r.links) && r.links.length > 0;
          const openable = Boolean(r.dbClaim && onOpenResident);
          return (
            <li
              key={r.id}
              className={openable ? "directoryItem directoryItemClickable" : "directoryItem"}
              onClick={openable ? () => onOpenResident(r) : undefined}
              title={openable ? "Open their plot page" : undefined}
            >
              <span className="avatarDot" style={{ background: r.felt }} aria-hidden="true" />
              <div>
                <div className="directoryName">
                  {r.name}
                  {founders.get(r.hometown.toLowerCase()) === r.id ? <span className="founderBadge">Founder, {r.hometown}</span> : null}
                  {hasLinks ? <span className="linksBadge">Links on their plot</span> : null}
                </div>
                <div className="directoryAddr">
                  {r.address}, {zoneById(r.zoneId)?.name} · From {r.hometown}, {r.country}
                </div>
                {r.globalMessage ? <div className="directoryMessage">&ldquo;{r.globalMessage}&rdquo;</div> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {filtered.length > shown ? (
        <button type="button" className="showMore" onClick={() => setShown((s) => s + 60)}>
          Show more residents
        </button>
      ) : null}
      <CrewShotPanel variant="directory" />
    </div>
  );
}
