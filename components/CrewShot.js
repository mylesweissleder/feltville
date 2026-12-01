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
            One composed portrait of every puppet on the block, standing on your own street, signature props and global
            message signs included. It is the block&apos;s keepsake and the picture the next crew will wish was theirs.
          </p>
        </>
      ) : variant === "directory" ? (
        <>
          <h3>Crew Shot: get your people in one picture</h3>
          <p>
            Crews in this Directory can commission a Crew Shot: a family scattered across the map, the founders of one
            hometown, the neighbours on one street. One composed group portrait of your puppets together in Feltville,
            built from your finished resident renders, never a fresh invention of the people in it.
          </p>
        </>
      ) : (
        <>
          <h3>Crew Shot: your crew, one portrait</h3>
          <p>
            When a crew completes a block, the block Crew Shot comes with the completion. Any crew can also commission
            one on its own: your people, together, in front of your street. One composed portrait, made from the finished
            resident renders so everyone looks like themselves.
          </p>
        </>
      )}
      <p className="crewNote">
        Crew Shots arrive with the render pipeline. They are not generated yet, and no stand-in picture will be passed off
        as one. When the pipeline opens, completed blocks get theirs first.
      </p>
    </div>
  );
}
