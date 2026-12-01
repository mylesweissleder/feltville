"use client";

import { useEffect, useMemo, useState } from "react";
import { ZONES } from "../lib/village";

// The Puppet Census. Public momentum is local life and local scarcity:
// population, countries, blocks completed, and how few landmark plots
// are left. There is deliberately no global goal denominator here.
export default function Census({ plots, residents, residentByPlot }) {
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

  const countries = new Set(residents.map((r) => r.country)).size;
  const hometowns = new Set(residents.map((r) => r.hometown.toLowerCase())).size;
  const pa = plots.filter((p) => p.zoneId === "downtown" && p.price >= 15 && !p.prestige);
  const wf = plots.filter((p) => p.zoneId === "harbour" && p.price >= 15 && !p.prestige);
  const openCount = (list) => list.filter((p) => !residentByPlot[p.id]).length;
  const current = messengers[msgIdx % Math.max(messengers.length, 1)];
  const prestigeNow = prestige[prestigeIdx % Math.max(prestige.length, 1)];
  const prestigeResident = prestigeNow ? residentByPlot[prestigeNow.id] : null;

  return (
    <div className="census">
      <div className="censusStats">
        <div className="stat"><strong>{residents.length}</strong><span>residents</span></div>
        <div className="stat"><strong>{countries}</strong><span>countries</span></div>
        <div className="stat"><strong>{hometowns}</strong><span>hometowns</span></div>
        <div className="stat"><strong>{plots.length - Object.keys(residentByPlot).length}</strong><span>plots still open</span></div>
      </div>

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
        Park Avenue tier still open: {openCount(pa)} of {pa.length}. Waterfront tier still open: {openCount(wf)} of {wf.length}.
        Clover Court is fully claimed, banner up. When a block fills, the whole village hears about it.
      </p>
    </div>
  );
}
