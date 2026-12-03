"use client";

import { latestBoardEntries, streetLine } from "../lib/landing";
import { signKindShort } from "../lib/signKind";

// The village today: a light slice of the living village on
// the owner's home page, part of the return landing. The
// resident comes back to the world, so under their own home
// the page says what the world is doing: how their street is
// filling, whether their street is celebrating, and the
// newest asks and gives on the board, each one a door to the
// neighbor who posted it. It reads only what the page
// already loaded (the merged residents, the block, the
// parties), and it renders nothing when there is nothing to
// say.
export default function VillageToday({ residents = [], block = null, residentByPlot = {}, party = null }) {
  const entries = latestBoardEntries(residents, 3);
  const plotIds = block && Array.isArray(block.plotIds) ? block.plotIds : [];
  const claimed = plotIds.filter((id) => residentByPlot[id]).length;
  const street = block
    ? streetLine({ street: block.name || block.street || "", claimed, total: plotIds.length })
    : "";
  const partyLive = Boolean(party && party.phase === "live");

  if (!street && !entries.length && !partyLive) return null;

  return (
    <div className="villageToday">
      <h3 className="villageTodayTitle">The village today</h3>
      {street ? <p className="villageTodayLine">{street}</p> : null}
      {partyLive ? (
        <p className="villageTodayLine">
          Your street is having its block party this week.{" "}
          <a href={`/party?block=${encodeURIComponent(party.blockId)}`}>Visit the party wall</a>
        </p>
      ) : null}
      {entries.length ? (
        <>
          <p className="villageTodaySub">Newest on the asks and gives board</p>
          <ul className="villageTodayRows">
            {entries.map((e) => (
              <li key={`${e.plotId}-${e.kind}`}>
                <a className="villageTodayRow" href={`/p/${e.plotId}`}>
                  <span className="villageTodayKind">{signKindShort(e.kind, e.text)}</span>
                  <span className="villageTodayName">{e.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
