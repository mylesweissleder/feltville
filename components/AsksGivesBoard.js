"use client";

import { boardFromResidents } from "../lib/signKind";

// Asks and gives: the village board. Every sign that carries a
// kind (lib/signKind.js) stands here in one of two lists, the
// asks and the gives, so a neighbor looking for a chess partner
// and a neighbor offering one can find each other. A row is the
// resident's name and their words; tapping it goes to their
// home, where a stitch is how you answer. The board is a read
// over the same residents every surface reads, assembled by
// boardFromResidents: real claims first, the founding cast
// after, and nobody stands here without a kind and words.
export default function AsksGivesBoard({ residents, onOpenResident }) {
  const { asks, gives } = boardFromResidents(residents);
  if (!asks.length && !gives.length) return null;

  const openable = Boolean(onOpenResident);
  const Row = ({ row }) => (
    <li key={`${row.plotId}-${row.text}`}>
      <button
        type="button"
        className="boardRow"
        onClick={openable ? () => onOpenResident(row) : undefined}
        title={openable ? "Visit their home" : undefined}
      >
        <span className="boardName">{row.name}</span>
        <span className="boardText">{row.text}</span>
      </button>
    </li>
  );

  return (
    <div className="boardLists">
      <div className="boardList">
        <h3 className="boardListTitle">Asks</h3>
        {asks.length ? (
          <ul className="boardRows">
            {asks.map((row) => (
              <Row key={`ask-${row.plotId}`} row={row} />
            ))}
          </ul>
        ) : (
          <p className="boardEmpty">No asks yet. The first one could be yours.</p>
        )}
      </div>
      <div className="boardList">
        <h3 className="boardListTitle">Gives</h3>
        {gives.length ? (
          <ul className="boardRows">
            {gives.map((row) => (
              <Row key={`give-${row.plotId}`} row={row} />
            ))}
          </ul>
        ) : (
          <p className="boardEmpty">No gives yet. The first one could be yours.</p>
        )}
      </div>
    </div>
  );
}
