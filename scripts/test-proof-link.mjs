// Unit checks for the proof ready letter's landing
// (lib/proofView.js): the link in the letter carries a render
// id, and following it has to show the puppet first, in any
// session, with no email typed. These checks pin the rules the
// builder and the renders route share: the id in the address is
// read strictly, the public proof shape carries the generated
// puppet and nothing private, and every render status lands on
// a named view, with a bad id failing soft to the normal
// builder.
//
// Run with: node scripts/test-proof-link.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { renderIdFromParam, proofFetchPath, publicProofOf, proofImageOf, proofViewState } = await import(
  "../lib/proofView.js"
);

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

// The id in the page address: a positive whole number or
// nothing. Junk fails soft, never an error wall.
check("plain id parses", renderIdFromParam("7") === 7);
check("numeric id parses", renderIdFromParam(12) === 12);
check("padded id parses", renderIdFromParam(" 9 ") === 9);
check("zero is no render", renderIdFromParam("0") === null);
check("negative is no render", renderIdFromParam("-3") === null);
check("fraction is no render", renderIdFromParam("7.5") === null);
check("letters are no render", renderIdFromParam("abc") === null);
check("empty is no render", renderIdFromParam("") === null);
check("missing is no render", renderIdFromParam(null) === null && renderIdFromParam(undefined) === null);

// The read the builder makes: one path per real id, no path
// for junk, and no email rides it. Showing the puppet never
// waits on an email; the email belongs to the approve controls.
check("fetch path for a real id", proofFetchPath(7) === "/api/renders?id=7");
check("fetch path carries no email", !proofFetchPath(7).includes("email"));
check("no fetch path for junk", proofFetchPath("abc") === null && proofFetchPath(0) === null);

// The public proof shape: the generated puppet and its status,
// picked field by field off a full register row. The row's
// private fields (the owner's email, the original photo, the
// spec) never cross, even when the row carries them.
const fullRow = {
  id: 7,
  claim_id: null,
  email: "owner@example.com",
  photo_data: "data:image/jpeg;base64,ORIGINALPHOTO",
  spec: { outfit: "harbour sweater", freeText: "put me on the beach" },
  status: "proof_ready",
  result_url: null,
  result_data: "data:image/png;base64,PUPPET",
  rerolls: 1,
  provider_error: null,
  gen_step: "proof_ready",
};
const pub = publicProofOf(fullRow);
check("public shape keeps the id", pub.id === 7);
check("public shape keeps the status", pub.status === "proof_ready");
check("public shape keeps the puppet", pub.result_data === "data:image/png;base64,PUPPET");
check("public shape has no photo", !("photo_data" in pub));
check("public shape has no email", !("email" in pub));
check("public shape has no spec", !("spec" in pub));
check("public shape has no claim id", !("claim_id" in pub));
check("public shape is exactly four fields", Object.keys(pub).length === 4);
check("no row is no proof", publicProofOf(null) === null && publicProofOf(undefined) === null);
check("a row with no id is no proof", publicProofOf({ status: "proof_ready" }) === null);
check(
  "missing image fields read as null",
  publicProofOf({ id: 3, status: "queued" }).result_data === null &&
    publicProofOf({ id: 3, status: "queued" }).result_url === null
);

// The puppet image, from either home it can live in.
check("image prefers the data", proofImageOf(pub) === "data:image/png;base64,PUPPET");
check(
  "image falls back to the url",
  proofImageOf({ result_data: null, result_url: "https://example.com/p.png" }) === "https://example.com/p.png"
);
check("no proof is no image", proofImageOf(null) === "" && proofImageOf({}) === "");

// The landing views, one per thing the register can say. A
// proof shows with its controls; an approved or live puppet
// shows too, with its state on it, never a dead end; the
// workshop's in-between states wait plainly; nothing at all
// is the fail-soft case.
check("proof_ready lands on the proof", proofViewState(pub) === "proof");
check("approved lands on approved", proofViewState({ ...pub, status: "approved" }) === "approved");
check("live lands on live", proofViewState({ ...pub, status: "live" }) === "live");
check("queued waits", proofViewState({ ...pub, status: "queued" }) === "waiting");
check("a remake in flight waits", proofViewState({ ...pub, status: "reroll_requested" }) === "waiting");
check("no proof is missing", proofViewState(null) === "missing");

// The whole landing, walked the way the builder walks it: a
// stubbed register read answers for the id in the link, and
// the view follows. This simulates the fetch; the live click
// is the only proof of the real register answering the same.
async function landingView(stubRow) {
  const path = proofFetchPath(renderIdFromParam("7"));
  if (!path) return "missing";
  const res = stubRow
    ? { status: 200, render: publicProofOf(stubRow) }
    : { status: 404, render: null };
  if (res.status === 404) return "missing";
  return proofViewState(res.render);
}
check("the letter's click lands on the puppet", (await landingView(fullRow)) === "proof");
check("an approved puppet still shows", (await landingView({ ...fullRow, status: "approved" })) === "approved");
check("a live puppet still shows", (await landingView({ ...fullRow, status: "live" })) === "live");
check("an unknown id fails soft", (await landingView(null)) === "missing");

console.log(`test-proof-link: ${checks} checks passed`);
