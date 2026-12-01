"use client";

import { useEffect, useMemo, useState } from "react";
import { ZONES, normalizeHometownKey } from "../lib/village";

// The Puppet Census. Public momentum is local life and local scarcity:
// blocks completed and how few landmark plots are left. There is
// deliberately no global goal denominator here. The population is
// always two honest numbers, never one merged count: residents who
// joined (real people who claimed a plot) and the founding cast
// (invented neighbours who live on the map while the village fills,
// never counted as buyers).
export default function Census({ plots, residents, residentByPlot, giftedPlotIds = [] }) {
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
  const pa = plots.filter((p) => p.zoneId === "downtown" && p.price >= 15 && !p.prestige);
  const wf = plots.filter((p) => p.zoneId === "harbour" && p.price >= 15 && !p.prestige);
  const openCount = (list) => list.filter((p) => !residentByPlot[p.id] && !gifted.has(p.id)).length;
  const current = messengers[msgIdx % Math.max(messengers.length, 1)];
  const prestigeNow = prestige[prestigeIdx % Math.max(prestige.length, 1)];
  const prestigeResident = prestigeNow ? residentByPlot[prestigeNow.id] : null;

  return (
    <div className="census">
      <div className="censusStats">
        <div className="stat"><strong>{joined.length}</strong><span>residents joined</span></div>
        <div className="stat"><strong>{cast.length}</strong><span>founding cast</span></div>
        <div className="stat"><strong>{countries}</strong><span>countries joined from</span></div>
        <div className="stat"><strong>{hometowns}</strong><span>hometowns joined from</span></div>
        <div className="stat"><strong>{plots.length - Object.keys(residentByPlot).length - gifted.size}</strong><span>Founding District plots still open</span></div>
      </div>

      <p className="censusScarcity">
        The founding cast are invented neighbours. They live on the map while the village fills, and they are
        never counted as buyers. Residents joined are real people who claimed a plot.
      </p>

      <p className="censusScarcity">
        Counts are by district, so you can always see what is open and where. Land that has not opened yet is not
        counted.
      </p>

      {current ? (
        <p className="censusMessage">
          Messages to the world: &ldquo;{current.globalMessage}&rdquo; <span className="censusFrom">, {current.name}, {current.address}</span>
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
              <span>{claimed} of {zp.length} plots lived on</span>
            </li>
          );
        })}
      </ul>

      <p className="censusScarcity">
        Founding District: Park Avenue tier still open: {openCount(pa)} of {pa.length}. Waterfront tier still open: {openCount(wf)} of {wf.length}.
        Clover Court is fully claimed, banner up. When a block fills, the whole village hears about it.
      </p>
    </div>
  );
}
