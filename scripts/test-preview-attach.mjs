// Unit checks for the preview attach rule (lib/previewAttach.js):
// when a claim is written, which preview render, if any, moves
// in with it. Approval is the binding gate, the email is the
// owner, and one render attaches to exactly one claim, ever.
// The claims route's register writes are not exercised here:
// the pick is the contract, the way the other suites treat
// their pure rules.
//
// Run with: node scripts/test-preview-attach.mjs

import { renderImageFor, renderAttachable, pickRenderToAttach, attachedClaimState } from "../lib/previewAttach.js";

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}
function eq(name, a, b) {
  check(`${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, a === b);
}

const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);
const at = (ms) => new Date(T0 + ms);

// An approved preview render row, the shape the claims route
// selects from the renders register.
function preview(over = {}) {
  return {
    id: 1,
    claim_id: null,
    email: "maya@example.com",
    status: "approved",
    result_url: null,
    result_data: "data:image/png;base64,PROOF",
    created_at: at(0),
    updated_at: at(1000),
    ...over,
  };
}

// ---- The image a render carries: the workshop's url wins,
// the generated data is the fallback, and a row with neither
// carries nothing.
{
  eq("a result url wins", renderImageFor(preview({ result_url: "https://img.example/p.png" })), "https://img.example/p.png");
  eq("result data is the fallback", renderImageFor(preview()), "data:image/png;base64,PROOF");
  eq("no image at all reads null", renderImageFor(preview({ result_data: null })), null);
  eq("an empty image reads null", renderImageFor(preview({ result_data: "  " })), null);
  eq("no render reads null", renderImageFor(null), null);
}

// ---- The guards, one by one.
{
  check("an approved preview attaches", renderAttachable(preview(), "maya@example.com"));
  check("the email match ignores case", renderAttachable(preview(), "Maya@Example.COM"));
  check("the email match ignores padding", renderAttachable(preview(), "  maya@example.com "));
  check("a row email in mixed case still matches", renderAttachable(preview({ email: "Maya@Example.com" }), "maya@example.com"));

  check("proof_ready is not enough: approval is the gate", !renderAttachable(preview({ status: "proof_ready" }), "maya@example.com"));
  check("a queued render never attaches", !renderAttachable(preview({ status: "queued" }), "maya@example.com"));
  check("a live render is already somewhere", !renderAttachable(preview({ status: "live" }), "maya@example.com"));
  check("a reroll in flight never attaches", !renderAttachable(preview({ status: "reroll_requested" }), "maya@example.com"));

  check("another email's render never attaches", !renderAttachable(preview(), "sam@example.com"));
  check("a missing email never attaches", !renderAttachable(preview(), ""));
  check("a spent render never attaches again", !renderAttachable(preview({ claim_id: 42 }), "maya@example.com"));
  check("an approved render with no image cannot move in", !renderAttachable(preview({ result_data: null }), "maya@example.com"));
  check("no render is not attachable", !renderAttachable(null, "maya@example.com"));
}

// ---- The pick: latest approved wins, the rest stay waiting.
{
  eq("nothing waiting, nothing attaches", pickRenderToAttach([], "maya@example.com"), null);
  eq("no rows at all, nothing attaches", pickRenderToAttach(null, "maya@example.com"), null);

  const only = preview({ id: 7 });
  eq("the one approved preview is picked", pickRenderToAttach([only], "maya@example.com")?.id, 7);

  const older = preview({ id: 3, updated_at: at(1000), result_data: "data:OLDER" });
  const newer = preview({ id: 5, updated_at: at(5000), result_data: "data:NEWER" });
  eq("the latest approved wins", pickRenderToAttach([older, newer], "maya@example.com")?.id, 5);
  eq("the pick does not depend on row order", pickRenderToAttach([newer, older], "maya@example.com")?.id, 5);

  const tieLow = preview({ id: 4, updated_at: at(5000) });
  const tieHigh = preview({ id: 9, updated_at: at(5000) });
  eq("a tie on the stamp breaks to the later row", pickRenderToAttach([tieLow, tieHigh], "maya@example.com")?.id, 9);

  // A proof_ready row newer than the approved one is still
  // not the pick: the gate is approval, not recency.
  const freshProof = preview({ id: 8, status: "proof_ready", updated_at: at(9000) });
  eq("a newer unapproved proof does not jump the queue", pickRenderToAttach([newer, freshProof], "maya@example.com")?.id, 5);

  // A spent render is invisible to the pick, however new.
  const spent = preview({ id: 11, claim_id: 42, updated_at: at(99000) });
  eq("a spent render is skipped for an older waiting one", pickRenderToAttach([spent, older], "maya@example.com")?.id, 3);
  eq("only spent renders means no attach", pickRenderToAttach([spent], "maya@example.com"), null);

  // Someone else's approved preview is invisible too.
  const theirs = preview({ id: 12, email: "sam@example.com", updated_at: at(99000) });
  eq("another maker's render is skipped", pickRenderToAttach([theirs, older], "maya@example.com")?.id, 3);
}

// ---- The second claim: the render the first claim took is
// spent, so the same person's next claim attaches nothing
// (or the next approved preview, if they made another).
{
  const first = preview({ id: 21, updated_at: at(1000) });
  eq("the first claim takes the approved preview", pickRenderToAttach([first], "maya@example.com")?.id, 21);
  const afterAttach = { ...first, claim_id: 100, status: "live" };
  eq("the second claim cannot re-attach it", pickRenderToAttach([afterAttach], "maya@example.com"), null);

  const second = preview({ id: 22, updated_at: at(2000), result_data: "data:SECOND" });
  eq(
    "a second approved preview attaches to the second claim",
    pickRenderToAttach([afterAttach, second], "maya@example.com")?.id,
    22
  );
}

// ---- The state the claim is written with: live, wearing
// the render's image from the start.
{
  const state = attachedClaimState(preview({ result_url: "https://img.example/p.png" }));
  eq("an attached claim is live at once", state.render_status, "live");
  eq("an attached claim wears the render's image", state.puppet_image_url, "https://img.example/p.png");
  eq(
    "the generated data rides when there is no url",
    attachedClaimState(preview()).puppet_image_url,
    "data:image/png;base64,PROOF"
  );
}

console.log(`test-preview-attach: all ${checks} checks passed`);
