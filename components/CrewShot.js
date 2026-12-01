// Crew Shot entry points. A Crew Shot is one composed group portrait
// of a crew of resident puppets, made from their finished individual
// renders so likenesses, outfits, props, and signs carry over. Crew
// Shots are made by the render pipeline, which is not open yet, so
// these panels explain and take the intent. Nothing here generates a
// picture, and no placeholder image pretends to be one.
export default function CrewShotPanel({ variant = "commission", blockName = null }) {
  return (
    <div className="crewPanel">
      {variant === "block" ? (
        <>
          <h3>Crew Shot: your block, together</h3>
          <p>
            {blockName ? `${blockName} is fully claimed, so its Crew Shot is unlocked. ` : "Your block is fully claimed, so its Crew Shot is unlocked. "}
            One group portrait of every puppet on the block, standing on your own street, with their props and their
            signs. It is the block&apos;s keepsake. The next crew will wish it was theirs.
          </p>
        </>
      ) : variant === "directory" ? (
        <>
          <h3>Crew Shot: get your people in one picture</h3>
          <p>
            Any crew in this Directory can order a Crew Shot: a family spread across the map, the founders of one
            hometown, the neighbours on one street. It is one group portrait of your puppets together in Feltville. It
            is made from your finished puppets, so everyone looks like themselves.
          </p>
        </>
      ) : (
        <>
          <h3>Crew Shot: your crew, one portrait</h3>
          <p>
            When a crew claims a whole block, the block Crew Shot comes with it. Any crew can also order one on its
            own: your people, together, in front of your street. One group portrait, made from your finished puppets,
            so everyone looks like themselves.
          </p>
        </>
      )}
      <p className="crewNote">
        Crew Shots are not made yet. No stand-in picture will be passed off as one. When they open, blocks that are
        fully claimed get theirs first.
      </p>
    </div>
  );
}
