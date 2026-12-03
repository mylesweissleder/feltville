// Your own house: the puppetized house (lib/houseRender.js).
//
// A resident at the $5 level can have a house they love felted
// from a photo, approve the proof, and stand it on their plot.
// This suite holds the rules that keep that honest: the level
// gate reads stored claims the way the handle gate does (a $1
// resident is refused, a $5 resident passes, a Prestige plot
// is out entirely), the owner check is the claim email match,
// proofs cap at three per plot with failed makes never
// counting, the public proof read carries the felted house and
// nothing private, and the display precedence puts the
// resident's own house ahead of the dealt house and the tent,
// with Prestige untouched.
//
// Run with: node scripts/test-house-renders.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const {
  HOUSE_PROOF_LIMIT,
  HOUSE_RENDER_IP_LIMIT,
  claimAtHouseLevel,
  houseLevelOk,
  houseGateDecision,
  proofsUsedOf,
  proofCapDecision,
  houseIpDecision,
  houseRenderIdFromParam,
  publicHouseProofOf,
  ownerHouseRenderOf,
  houseProofViewState,
  displayHouse,
} = await import("../lib/houseRender.js");
const { buildHouseRenderPrompt } = await import("../lib/renderProvider.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

const now = new Date();
function claim(over = {}) {
  return {
    id: 1,
    plot_id: "suburbs-2",
    email: "owner@example.com",
    tier_price: 5,
    payment_status: "paid",
    created_at: now,
    ...over,
  };
}
const PLOT = { id: "suburbs-2", prestige: null };
const PRESTIGE_PLOT = { id: "downtown-1", prestige: "The Castle on the Hill" };

// ---- The level line, read off one claim -------------------------

check("a $5 claim is at the level", claimAtHouseLevel(claim({ tier_price: 5 })) === true);
check("a $25 claim is at the level", claimAtHouseLevel(claim({ tier_price: 25 })) === true);
check("a Prestige claim is at the level", claimAtHouseLevel(claim({ tier_price: 1000 })) === true);
check("a $3 claim is under the level", claimAtHouseLevel(claim({ tier_price: 3 })) === false);
check("a $1 claim is under the level", claimAtHouseLevel(claim({ tier_price: 1 })) === false);
check("no claim is under the level", claimAtHouseLevel(null) === false);

// ---- The level gate over a resident's claims --------------------
// Any live claim at the level opens the maker; a released
// claim holds nothing, so its price opens nothing.

check("one live $5 claim opens the level", houseLevelOk([claim()]) === true);
check(
  "a $5 second home opens the level for a $1 plot",
  houseLevelOk([claim({ tier_price: 1 }), claim({ id: 2, tier_price: 5 })]) === true
);
check("only $1 claims stay under", houseLevelOk([claim({ tier_price: 1 }), claim({ id: 2, tier_price: 3 })]) === false);
check(
  "a released $5 claim opens nothing",
  houseLevelOk([claim({ payment_status: "released" })]) === false
);
check(
  "a stale unpaid $5 claim opens nothing",
  houseLevelOk([
    claim({ payment_status: "awaiting", created_at: new Date(Date.now() - 8 * 24 * 3600 * 1000) }),
  ]) === false
);
check("no claims, no level", houseLevelOk([]) === false && houseLevelOk(null) === false);

// ---- The whole gate: prestige, occupancy, owner, level ----------

check(
  "the $5 owner passes the gate",
  houseGateDecision({ plot: PLOT, claim: claim(), email: "owner@example.com", claims: [claim()] }).ok === true
);
check(
  "the gate reads the email case-insensitively",
  houseGateDecision({ plot: PLOT, claim: claim(), email: "Owner@Example.com", claims: [claim()] }).ok === true
);
check(
  "a $1 resident is refused at the level",
  houseGateDecision({
    plot: PLOT,
    claim: claim({ tier_price: 1 }),
    email: "owner@example.com",
    claims: [claim({ tier_price: 1 })],
  }).reason === "level"
);
check(
  "a $5 claim elsewhere carries a $1 plot's owner",
  houseGateDecision({
    plot: PLOT,
    claim: claim({ tier_price: 1 }),
    email: "owner@example.com",
    claims: [claim({ tier_price: 1 }), claim({ id: 2, plot_id: "farms-3", tier_price: 5 })],
  }).ok === true
);
check(
  "a Prestige plot is out, whatever the level",
  houseGateDecision({
    plot: PRESTIGE_PLOT,
    claim: claim({ tier_price: 1000 }),
    email: "owner@example.com",
    claims: [claim({ tier_price: 1000 })],
  }).reason === "prestige"
);
check(
  "a stranger's email is not the owner",
  houseGateDecision({ plot: PLOT, claim: claim(), email: "other@example.com", claims: [claim()] }).reason ===
    "not-owner"
);
check(
  "an unclaimed plot has no gate to pass",
  houseGateDecision({ plot: PLOT, claim: null, email: "owner@example.com", claims: [] }).reason === "no-claim"
);
check(
  "a released claim no longer gates its plot",
  houseGateDecision({
    plot: PLOT,
    claim: claim({ payment_status: "released" }),
    email: "owner@example.com",
    claims: [claim()],
  }).reason === "no-claim"
);
check(
  "a missing plot is no plot",
  houseGateDecision({ plot: null, claim: claim(), email: "owner@example.com", claims: [claim()] }).reason ===
    "no-plot"
);

// ---- The proof cap ----------------------------------------------
// Three proofs per plot. attempts climbs only when a proof is
// made, so queued rows and failed makes spend nothing.

check("the proof limit is three", HOUSE_PROOF_LIMIT === 3);
check("no rows, no proofs", proofsUsedOf([]) === 0 && proofsUsedOf(null) === 0);
check(
  "attempts add up across rows",
  proofsUsedOf([{ attempts: 1 }, { attempts: 2 }]) === 3
);
check(
  "a queued row spends no proof",
  proofsUsedOf([{ attempts: 0, status: "queued", provider_error: "provider down" }]) === 0
);
check(
  "a rerolled row counts its makes",
  proofsUsedOf([{ attempts: 3, status: "proof_ready" }]) === 3
);
check("the first proof is allowed", proofCapDecision({ proofsUsed: 0 }).allow === true);
check("the first proof leaves two", proofCapDecision({ proofsUsed: 0 }).proofsLeft === 3);
check("the third proof is allowed", proofCapDecision({ proofsUsed: 2 }).allow === true);
check("the third proof leaves none after it", proofCapDecision({ proofsUsed: 2 }).proofsLeft === 1);
check("a fourth proof is refused", proofCapDecision({ proofsUsed: 3 }).allow === false);
check("past the cap stays refused", proofCapDecision({ proofsUsed: 5 }).allow === false);

// ---- The connection backstop ------------------------------------

check("the ip limit mirrors the puppet previews", HOUSE_RENDER_IP_LIMIT === 10);
check("under the ip limit passes", houseIpDecision({ ipCount: 9 }).allow === true);
check("at the ip limit is refused", houseIpDecision({ ipCount: 10 }).allow === false);
check("no address to count stays silent", houseIpDecision({ ipCount: null }).allow === true);

// ---- The public proof shape -------------------------------------
// The felted house and its status, picked field by field off
// a full register row. The owner's email, the original photo,
// and the workshop columns never cross.

const fullRow = {
  id: 7,
  plot_id: "suburbs-2",
  email: "owner@example.com",
  photo_data: "data:image/jpeg;base64,ORIGINALPHOTO",
  result_data: "data:image/png;base64,FELTEDHOUSE",
  status: "proof_ready",
  attempts: 1,
  provider_error: null,
  gen_step: "proof_ready",
  source_ip: "203.0.113.9",
  created_at: now,
  updated_at: now,
};
const pub = publicHouseProofOf(fullRow);
check("the public shape exists", pub !== null);
check("the public shape carries the id", pub.id === 7);
check("the public shape carries the status", pub.status === "proof_ready");
check("the public shape carries the felted house", pub.result_data === "data:image/png;base64,FELTEDHOUSE");
check(
  "the public shape carries exactly three fields",
  JSON.stringify(Object.keys(pub).sort()) === JSON.stringify(["id", "result_data", "status"])
);
const pubText = JSON.stringify(pub);
check("the public shape never names the photo", !pubText.includes("photo"));
check("the public shape never names the email field", !pubText.includes("email"));
check("the public shape never carries an address", !pubText.includes("@"));
check("the public shape never carries the original photo", !pubText.includes("ORIGINALPHOTO"));
check("a junk row has no public shape", publicHouseProofOf({ id: "abc" }) === null && publicHouseProofOf(null) === null);

// The owner's own shape reads their proof and the workshop
// trail, and still never the photo or the email.
const own = ownerHouseRenderOf(fullRow);
check("the owner shape carries the plot", own.plot_id === "suburbs-2");
check("the owner shape carries attempts", own.attempts === 1);
const ownText = JSON.stringify(own);
check("the owner shape never carries the photo", !ownText.includes("ORIGINALPHOTO") && !ownText.includes("photo_data"));
check("the owner shape never carries the email", !ownText.includes("owner@example.com") && !ownText.includes("@"));

// ---- The panel's named states ------------------------------------

check("a waiting proof reads proof", houseProofViewState({ status: "proof_ready" }) === "proof");
check("a standing house reads live", houseProofViewState({ status: "live" }) === "live");
check("a retired house reads approved", houseProofViewState({ status: "approved" }) === "approved");
check("a queued make reads waiting", houseProofViewState({ status: "queued" }) === "waiting");
check("a remake reads waiting", houseProofViewState({ status: "reroll_requested" }) === "waiting");
check("nothing reads missing", houseProofViewState(null) === "missing");

// ---- The id, read strictly ---------------------------------------

check("a plain id parses", houseRenderIdFromParam("7") === 7);
check("a numeric id parses", houseRenderIdFromParam(12) === 12);
check("zero is no render", houseRenderIdFromParam("0") === null);
check("letters are no render", houseRenderIdFromParam("abc") === null);
check("a fraction is no render", houseRenderIdFromParam("7.5") === null);

// ---- Display precedence ------------------------------------------
// The resident's own felted house stands ahead of the dealt
// house and the tent; a Prestige vignette is never displaced;
// an open home stays bare whatever the register says.

const settled = { message: "Be kind, it travels.", globalMessage: "Be kind, it travels.", bio: null, links: [] };
const unsettled = { message: null, globalMessage: null, bio: null, links: [] };
const IMG = "data:image/png;base64,FELTEDHOUSE";

check("a custom house beats the dealt house", displayHouse({ resident: settled, houseImageUrl: IMG }) === "custom");
check("a custom house beats the tent", displayHouse({ resident: unsettled, houseImageUrl: IMG }) === "custom");
check("a settled home without one wears its dealt house", displayHouse({ resident: settled }) === "house");
check("an unsettled home without one wears the tent", displayHouse({ resident: unsettled }) === "tent");
check(
  "a Prestige home keeps its vignette over a custom house",
  displayHouse({ prestige: true, resident: settled, houseImageUrl: IMG }) === "prestige"
);
check("an open home stays bare", displayHouse({ resident: null, houseImageUrl: IMG }) === "bare");
check("an empty image is no custom house", displayHouse({ resident: settled, houseImageUrl: "" }) === "house");

// ---- The house spec the provider hears ----------------------------
// The prompt is the privacy gate's first half: the house stays
// itself, and nothing identifying is asked to survive.

const prompt = buildHouseRenderPrompt();
check("the house prompt keeps the house recognizable", /recognizable/.test(prompt));
check("the house prompt asks for felt", /felt/i.test(prompt));
check("the house prompt asks for a needle felted wool model", /needle-felted wool model/.test(prompt));
check("the house prompt asks for stitched seams", prompt.includes("stitched seams"));
check("the house prompt stands it on a felted ground patch", prompt.includes("patch of felted ground"));
check("the house prompt felts the ground moss green", prompt.includes("moss green felt base"));
check("the house prompt keeps a plain cream backdrop", prompt.includes("plain soft cream backdrop"));
check("the house prompt drops people", prompt.includes("No people"));
check("the house prompt drops readable text", /no readable text/i.test(prompt));
check("the house prompt drops house numbers", prompt.includes("no house numbers"));
check("the house prompt drops license plates", prompt.includes("no license plates"));
check("the house prompt drops street signs", prompt.includes("no street signs"));

console.log(`test-house-renders: ${checks} checks passed`);
