"use client";

import CrewStudio from "./CrewStudio";

// Crew Shot entry points. A Crew Shot is one group portrait of
// 2 to 8 residents' finished puppets together on a Feltville
// street, ordered by one resident for $10 once. It is made
// from the members' finished puppets, so everyone looks like
// themselves, and it is judged at the same proof gate as a
// single puppet: the orderer approves it, or sends it back
// for one of two included remakes.
//
// The panel carries the open offer and the studio, and it
// lives in exactly one place: a resident's own deed view,
// where the studio starts with their own home already
// picked and, on a fully claimed block, the first in line
// promise already true. The landing page carries no second
// copy of the pitch; the Why list's one feature line is the
// only mention there.
export default function CrewShotPanel({
  variant = "commission",
  blockName = null,
  residents = [],
  emailDefault = "",
  emailAbove = false,
  seedPlotId = null,
  blockFirst = false,
}) {
  const firstInLine = blockFirst || variant === "block";
  return (
    <div className="crewPanel">
      <h3>Crew Shot: get your people in one picture</h3>
      <p>
        One group portrait of your crew as puppets, standing together on a Feltville street. It is made from your
        finished puppets, so everyone looks like themselves.
      </p>
      <p>
        Pick 2 to 8 residents with finished puppets. $10, once, with two remakes included.{" "}
        {firstInLine
          ? `Your block${blockName ? `, ${blockName},` : ""} is fully claimed, so your crew is first in line.`
          : "Blocks that are fully claimed get theirs first."}
      </p>
      <CrewStudio
        residents={residents}
        emailDefault={emailDefault}
        emailAbove={emailAbove}
        seedPlotId={seedPlotId}
        blockFirst={firstInLine}
      />
    </div>
  );
}
