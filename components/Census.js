"use client";

import { useEffect, useMemo, useState } from "react";
import { ZONES, normalizeHometownKey, blockCounts } from "../lib/village";

// The Puppet Census. Public momentum is local life and local scarcity:
// blocks completed and how few landmark plots are left. There is
// deliberately no global goal denominator here. The population is
// always two honest numbers, never one merged count: residents who
// joined (real people who claimed a plot) and the founding cast
// (invented neighbors who live on the map while the village fills,
// never counted as buyers).
export default function Census({ plots, residents, residentByPlot, giftedPlotIds = [], onOpenResident, onVisitAddress, parties = [], claimsLoaded = true, claimsFailed = false, onRetryClaims = null }) {
  // Gifted plots that still wait for their person are spoken for:
  // not open, and not residents either, until the recipient claims
  // and becomes a resident like anyone else.
  const gifted = useMemo(() => new Set(giftedPlotIds), [giftedPlotIds]);
  const messengers = useMemo(() => residents.filter((r) => r.globalMessage), [residents]);
  const prestige = useMemo(() => plots.filter((p) => p.prestige), [plots]);
  const [msgIdx, setMsgIdx] = useState(0);
  const [prestigeIdx, setPrestigeIdx] = useState(0);

  useEffect(() => {
    if (messengers.length < 2) return;
    const t = setInterval(() => setMsgIdx((i) => (i + 1) % messengers.length), 4000);
    return () => clearInterval(t);
  }, [messengers.length]);

  useEffect(() => {
    if (prestige.length < 2) return;
    const t = setInterval(() => setPrestigeIdx((i) => (i + 1) % prestige.length), 5000);
    return () => clearInterval(t);
  }, [prestige.length]);

  const joined = residents.filter((r) => !r.seed);
  const cast = residents.filter((r) => r.seed);
  const countries = new Set(joined.map((r) => r.country).filter(Boolean)).size;
  const hometowns = new Set(joined.map((r) => normalizeHometownKey(r.hometown)).filter(Boolean)).size;
  const openHomes = plots.length - Object.keys(residentByPlot).length - gifted.size;
  const pa = plots.filter((p) => p.zoneId === "downtown" && p.price >= 15 && !p.prestige);
  const wf = plots.filter((p) => p.zoneId === "harbour" && p.price >= 15 && !p.prestige);
  const openCount = (list) => list.filter((p) => !residentByPlot[p.id] && !gifted.has(p.id)).length;
  const current = messengers[msgIdx % Math.max(messengers.length, 1)];
  const prestigeNow = prestige[prestigeIdx % Math.max(prestige.length, 1)];
  const prestigeResident = prestigeNow ? residentByPlot[prestigeNow.id] : null;
  // Street lines are computed from the same merged residents the
  // rest of the Census counts, never written by hand: a street is
  // named fully claimed only when real claims hold every home on
  // it, and Clover Court reports its true count either way.
  const streets = blockCounts(residentByPlot);
  const fullStreet = streets.find((s) => s.fullyClaimed) || null;
  const cloverCourt = streets.find((s) => s.block.name === "Clover Court") || null;

  // Until the register read lands, the residents here are
  // the founding cast alone, and every count below would
  // read as a false, emptier village (zero joined, every
  // home open). Hold the whole count in a quiet loading
  // state rather than paint numbers that are not true yet.
  // A failed read says so, with a way to try again: a count
  // that never comes is not a loading state, it is a fact.
  if (claimsFailed) {
    return (
      <div className="census">
        <p className="censusScarcity">
          We could not count the village just now. The register is not answering.{" "}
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
      <div className="census">
        <p className="censusScarcity">One moment. We are counting the village.</p>
      </div>
    );
  }

  return (
    <div className="census">
      <div className="censusStats">
        <div className="stat"><strong>{joined.length}</strong><span>{joined.length === 1 ? "resident joined" : "residents joined"}</span></div>
        <div className="stat"><strong>{cast.length}</strong><span>founding cast</span></div>
        <div className="stat"><strong>{countries}</strong><span>{countries === 1 ? "country" : "countries"}</span></div>
        <div className="stat"><strong>{hometowns}</strong><span>{hometowns === 1 ? "hometown" : "hometowns"}</span></div>
        <div className="stat"><strong>{openHomes}</strong><span>{openHomes === 1 ? "Founding District home still open" : "Founding District homes still open"}</span></div>
      </div>

      <p className="censusScarcity">
        Founding cast: invented neighbors, never counted as buyers. Residents joined: real people who claimed a
        home.
      </p>

      <p className="censusScarcity">
        Counts are by district; land that has not opened is not counted.
      </p>

      {/* Block parties, named while they run: a street that
          filled up is celebrating this week, and the Census
          says so in the same plain voice as its other lines.
          The parties arrive in public shape from the register;
          only live ones are named. */}
      {(Array.isArray(parties) ? parties : [])
        .filter((p) => p && p.phase === "live")
        .map((p) => (
          <p className="censusScarcity" key={p.id}>
            {p.street} is holding a block party this week.
          </p>
        ))}

      {current ? (
        <p className="censusMessage">
          Messages to the world: &ldquo;{current.globalMessage}&rdquo;{" "}
          <span className="censusFrom">
            ,{" "}
            {onOpenResident ? (
              <button
                type="button"
                className="censusNameLink"
                title="Open their home page"
                onClick={() => onOpenResident(current)}
              >
                {current.name}
              </button>
            ) : (
              current.name
            )}
            ,{" "}
            {onVisitAddress ? (
              <button
                type="button"
                className="censusAddrLink"
                title="See this home on the map"
                onClick={() => onVisitAddress(current)}
              >
                {current.address}
              </button>
            ) : (
              current.address
            )}
          </span>
        </p>
      ) : null}

      {prestigeNow ? (
        <p className="censusPrestige">
          Prestige watch:{" "}
          {prestigeResident
            ? `${prestigeNow.prestige} is home to ${prestigeResident.name}. One of one, gone for good.`
            : `${prestigeNow.prestige}: still available, $${prestigeNow.price}. One of one, and when it goes, it goes forever.`}
        </p>
      ) : null}

      <ul className="censusZones">
        {ZONES.map((z) => {
          const zp = plots.filter((p) => p.zoneId === z.id);
          const claimed = zp.filter((p) => residentByPlot[p.id]).length;
          return (
            <li key={z.id}>
              <span>{z.name}</span>
              <span>{claimed} of {zp.length} lived on</span>
            </li>
          );
        })}
      </ul>

      <p className="censusScarcity">
        Founding District: Park Avenue homes still open: {openCount(pa)} of {pa.length}. Waterfront homes still open: {openCount(wf)} of {wf.length}.
        {fullStreet ? ` ${fullStreet.block.name} is fully claimed.` : ""}
        {cloverCourt && (!fullStreet || fullStreet.block.name !== "Clover Court")
          ? ` Clover Court: ${cloverCourt.livedOn} of ${cloverCourt.total} lived on.`
          : ""}
      </p>
    </div>
  );
}
