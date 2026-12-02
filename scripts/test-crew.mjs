// Unit checks for Crew Shots (lib/crew.js): one group
// portrait of 2 to 8 residents' finished puppets, ordered by
// one resident for a flat $10, judged at the orderer's own
// proof gate, with fully claimed blocks first in the workshop
// queue. These checks pin the shape of the offer: the size
// bounds, who can be in the picture (real claims with a
// finished puppet only; the founding cast have faces, not
// puppets, and are out), the flat price and the $10 pay step,
// the two included remakes, the owner only gate, the queue
// priority, and the public shape's honesty (no email, no
// picture before it is finished).
//
// Run with: node scripts/test-crew.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

import { BLOCKS, BLOCK_BY_PLOT, PLOT_BY_ID, PLOTS, RESIDENT_BY_PLOT } from "../lib/village.js";
import { PAYMENT_LINKS } from "../lib/checkout.js";
import { buildCrewPrompt } from "../lib/renderProvider.js";

// lib/crewCompose.js imports its neighbors the Next way,
// without extensions, so it loads through the test loader.
const { runCrewGeneration } = await import("../lib/crewCompose.js");
import {
  CREW_PRICE,
  CREW_MIN,
  CREW_MAX,
  CREW_REROLL_LIMIT,
  CREW_STATUSES,
  crewMemberIssue,
  crewMemberIssueCopy,
  eligibleCrewMembers,
  crewOrderDecision,
  crewOwnerDecision,
  crewRerollDecision,
  crewPayStep,
  fullyClaimedBlockIds,
  crewOrderHasPriority,
  sortCrewQueue,
  crewMemberSnapshot,
  publicCrewOrder,
  crewFirstNames,
  CREW_SNAG_COPY,
} from "../lib/crew.js";

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}
function eq(name, got, want) {
  checks++;
  if (got !== want) {
    console.error(`FAIL: ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    process.exit(1);
  }
}

// Resident shaped fixtures, the way the client and the
// register resolver build them.
function claimResident(plotId, over = {}) {
  return {
    plotId,
    name: `Resident ${plotId}`,
    address: `1 ${plotId} Street`,
    seed: false,
    dbClaim: true,
    puppetImageUrl: "data:image/png;base64,AAAA",
    ...over,
  };
}
function castResident(plotId) {
  return {
    plotId,
    name: `Cast ${plotId}`,
    address: `2 ${plotId} Street`,
    seed: true,
    dbClaim: false,
    puppetImageUrl: "",
  };
}
function byPlot(residents) {
  return Object.fromEntries(residents.map((r) => [r.plotId, r]));
}
function picks(n, start = 1) {
  return Array.from({ length: n }, (_, i) => `pick-${start + i}`);
}
function residentsFor(ids, over = {}) {
  return ids.map((id) => claimResident(id, over));
}

// ----------------------------------------------------------
// The offer's constants.

eq("the price is a flat $10", CREW_PRICE, 10);
eq("a crew starts at two", CREW_MIN, 2);
eq("a crew holds at most eight", CREW_MAX, 8);
eq("two remakes are included", CREW_REROLL_LIMIT, 2);
check(
  "the statuses walk the render discipline",
  ["queued", "proof_ready", "approved", "live", "reroll_requested"].every((s) => CREW_STATUSES.includes(s))
);

// ----------------------------------------------------------
// Who can be in the picture.

eq("a claim with a finished puppet can be picked", crewMemberIssue(claimResident("a-1")), null);
eq("a cast resident is refused as cast", crewMemberIssue(castResident("a-2")), "cast");
eq(
  "a claim with no puppet yet is refused as no-puppet",
  crewMemberIssue(claimResident("a-3", { puppetImageUrl: "" })),
  "no-puppet"
);
eq(
  "a claim whose puppet is only spaces is refused as no-puppet",
  crewMemberIssue(claimResident("a-4", { puppetImageUrl: "   " })),
  "no-puppet"
);
eq("a missing resident is refused as cast", crewMemberIssue(null), "cast");
check(
  "the cast copy says why, plainly",
  crewMemberIssueCopy("cast").includes("felt faces, not finished puppets")
);
check(
  "the no-puppet copy says why, plainly",
  crewMemberIssueCopy("no-puppet").includes("not finished yet")
);
{
  const mixed = [claimResident("m-1"), castResident("m-2"), claimResident("m-3", { puppetImageUrl: "" }), claimResident("m-4")];
  const eligible = eligibleCrewMembers(mixed);
  eq("the eligible list keeps only pickable residents", eligible.length, 2);
  eq("the eligible list keeps their order", eligible[0].plotId, "m-1");
  eq("the eligible list keeps the second pickable one", eligible[1].plotId, "m-4");
}

// ----------------------------------------------------------
// Size bounds.

{
  const one = picks(1);
  const d1 = crewOrderDecision({ memberPlotIds: one, residentByPlotId: byPlot(residentsFor(one)) });
  eq("one person is refused", d1.ok, false);
  eq("one person is too few", d1.reason, "too-few");

  const none = crewOrderDecision({ memberPlotIds: [], residentByPlotId: {} });
  eq("an empty pick is refused as too few", none.reason, "too-few");

  const two = picks(2);
  const d2 = crewOrderDecision({ memberPlotIds: two, residentByPlotId: byPlot(residentsFor(two)) });
  eq("two people pass", d2.ok, true);
  eq("two people come back as members", d2.members.length, 2);

  const eight = picks(8);
  const d8 = crewOrderDecision({ memberPlotIds: eight, residentByPlotId: byPlot(residentsFor(eight)) });
  eq("eight people pass", d8.ok, true);
  eq("eight people come back as members", d8.members.length, 8);

  const nine = picks(9);
  const d9 = crewOrderDecision({ memberPlotIds: nine, residentByPlotId: byPlot(residentsFor(nine)) });
  eq("nine people are refused", d9.ok, false);
  eq("nine people are too many", d9.reason, "too-many");
}

// ----------------------------------------------------------
// Ineligible members and bad picks.

{
  const ids = ["keep-1", "cast-1"];
  const map = byPlot([claimResident("keep-1"), castResident("cast-1")]);
  const d = crewOrderDecision({ memberPlotIds: ids, residentByPlotId: map });
  eq("a crew with a cast member is refused", d.ok, false);
  eq("the refusal names the cast rule", d.reason, "cast");
  check("the refusal carries the plain cast words", d.error.includes("founding cast"));
}
{
  const ids = ["keep-1", "bare-1"];
  const map = byPlot([claimResident("keep-1"), claimResident("bare-1", { puppetImageUrl: "" })]);
  const d = crewOrderDecision({ memberPlotIds: ids, residentByPlotId: map });
  eq("a crew with an unfinished puppet is refused", d.ok, false);
  eq("the refusal names the no-puppet rule", d.reason, "no-puppet");
}
{
  const d = crewOrderDecision({
    memberPlotIds: ["keep-1", "ghost-1"],
    residentByPlotId: byPlot([claimResident("keep-1")]),
  });
  eq("a crew with a home nobody holds is refused", d.ok, false);
  eq("the refusal names the unknown home", d.reason, "unknown");
}
{
  const d = crewOrderDecision({
    memberPlotIds: ["keep-1", "keep-1"],
    residentByPlotId: byPlot([claimResident("keep-1")]),
  });
  eq("the same person twice is refused", d.ok, false);
  eq("the refusal names the duplicate", d.reason, "duplicate");
}
{
  // Pick order is the picture order: members come back as picked.
  const ids = ["ord-3", "ord-1", "ord-2"];
  const d = crewOrderDecision({ memberPlotIds: ids, residentByPlotId: byPlot(residentsFor(ids)) });
  eq("members keep the pick order", d.members.map((m) => m.plotId).join(","), "ord-3,ord-1,ord-2");
}

// ----------------------------------------------------------
// The pay step: the existing $10 link, honestly read.

{
  const step = crewPayStep();
  check("a pay step exists at the crew price", Boolean(step));
  eq("the pay step charges $10", step.amount, 10);
  eq("the pay step is the checkout $10 link", step.url, PAYMENT_LINKS[10]);
}

// ----------------------------------------------------------
// The owner gate: only the orderer decides.

{
  const order = { orderer_email: "Maya@Example.com" };
  eq("the orderer's own email passes", crewOwnerDecision({ order, email: "maya@example.com" }).ok, true);
  eq("the match trims and folds case", crewOwnerDecision({ order, email: "  MAYA@example.com " }).ok, true);
  eq("a member who is not the orderer is refused", crewOwnerDecision({ order, email: "tom@example.com" }).ok, false);
  eq("an empty email is refused", crewOwnerDecision({ order, email: "" }).ok, false);
  eq("a missing order is refused", crewOwnerDecision({ order: null, email: "maya@example.com" }).ok, false);
  eq("the refusal names the gate", crewOwnerDecision({ order, email: "tom@example.com" }).reason, "not-owner");
}

// ----------------------------------------------------------
// Remakes: two included, then the last proof stands.

{
  eq("no remakes used, a remake is allowed", crewRerollDecision({ rerolls: 0 }).allow, true);
  eq("no remakes used, two are left", crewRerollDecision({ rerolls: 0 }).left, 2);
  eq("one remake used, one is left", crewRerollDecision({ rerolls: 1 }).left, 1);
  eq("one remake used, a remake is allowed", crewRerollDecision({ rerolls: 1 }).allow, true);
  eq("two remakes used, no remake is allowed", crewRerollDecision({ rerolls: 2 }).allow, false);
  eq("two remakes used, none are left", crewRerollDecision({ rerolls: 2 }).left, 0);
  eq("past the limit stays refused", crewRerollDecision({ rerolls: 5 }).allow, false);
  eq("a bad count reads as none used", crewRerollDecision({ rerolls: "many" }).used, 0);
}

// ----------------------------------------------------------
// Priority: fully claimed blocks first.

{
  // The smallest real block, claimed end to end.
  const block = [...BLOCKS].sort((a, b) => a.plotIds.length - b.plotIds.length)[0];
  check("the fixture block exists", Boolean(block) && block.plotIds.length > 0);
  const full = fullyClaimedBlockIds(block.plotIds);
  check("a block claimed end to end is fully claimed", full.has(block.id));
  const partial = fullyClaimedBlockIds(block.plotIds.slice(1));
  check("a block missing one home is not fully claimed", !partial.has(block.id));
  check("no claims at all, nothing is fully claimed", fullyClaimedBlockIds([]).size === 0);

  const insidePlot = block.plotIds[0];
  const outsidePlot = PLOT_BY_ID[Object.keys(PLOT_BY_ID).find((id) => BLOCK_BY_PLOT[id] !== block.id)];
  check("the fixture plots sit where the test thinks", BLOCK_BY_PLOT[insidePlot] === block.id && Boolean(outsidePlot));

  const older = {
    id: 1,
    orderer_plot_id: outsidePlot.id,
    created_at: "2026-12-01T10:00:00.000Z",
  };
  const newerPriority = {
    id: 2,
    orderer_plot_id: insidePlot,
    created_at: "2026-12-01T12:00:00.000Z",
  };
  eq("an order on a fully claimed block has priority", crewOrderHasPriority(newerPriority, full), true);
  eq("an order elsewhere has no priority", crewOrderHasPriority(older, full), false);
  eq("an order with no home has no priority", crewOrderHasPriority({ id: 3, orderer_plot_id: null }, full), false);
  eq("an order on an unknown plot has no priority", crewOrderHasPriority({ id: 4, orderer_plot_id: "nope-1" }, full), false);

  const sorted = sortCrewQueue([older, newerPriority], full);
  eq("the priority order jumps the queue", sorted[0].id, 2);
  eq("the plain order follows", sorted[1].id, 1);

  const p1 = { id: 5, orderer_plot_id: insidePlot, created_at: "2026-12-01T09:00:00.000Z" };
  const p2 = { id: 6, orderer_plot_id: insidePlot, created_at: "2026-12-01T08:00:00.000Z" };
  const sortedP = sortCrewQueue([p1, p2], full);
  eq("inside the priority group, the oldest goes first", sortedP[0].id, 6);

  const input = [older, newerPriority];
  sortCrewQueue(input, full);
  eq("sorting never touches the input list", input[0].id, 1);
}

// ----------------------------------------------------------
// The public shape: no email, no picture before its time.

{
  const row = {
    id: 7,
    orderer_email: "secret@example.com",
    orderer_plot_id: "suburbs-2",
    member_plot_ids: ["suburbs-2", "suburbs-10"],
    members: [
      { plotId: "suburbs-2", name: "Maya Chen", address: "2 Maple Loop" },
      { plotId: "suburbs-10", name: "Tom Reed", address: "10 Maple Loop" },
    ],
    status: "queued",
    rerolls: 0,
    price: 10,
    payment_status: "awaiting",
    result_data: "data:image/png;base64,ZZZ",
    result_url: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
  };
  const pub = publicCrewOrder(row);
  check("the public shape carries no email anywhere", !JSON.stringify(pub).includes("secret@example.com"));
  eq("an unfinished order shows no picture", pub.image, null);
  eq("the public shape defaults the payment word to awaiting", pub.paymentStatus, "awaiting");
  const proof = publicCrewOrder(row, { includeImage: true });
  eq("the orderer's read includes the proof picture", proof.image, "data:image/png;base64,ZZZ");
  const done = publicCrewOrder({ ...row, status: "approved" });
  eq("a finished order shows its picture in public", done.image, "data:image/png;base64,ZZZ");
  const live = publicCrewOrder({ ...row, status: "live", result_data: null, result_url: "https://example.com/crew.png" });
  eq("a live order can wear a result url", live.image, "https://example.com/crew.png");
  eq("the members ride the public shape", pub.members.length, 2);
  eq("the member plot ids ride the public shape", pub.memberPlotIds.join(","), "suburbs-2,suburbs-10");
}

// ----------------------------------------------------------
// Snapshots and captions.

{
  const snap = crewMemberSnapshot(claimResident("snap-1", { name: "Maya Chen", address: "2 Maple Loop" }));
  eq("a snapshot keeps the plot", snap.plotId, "snap-1");
  eq("a snapshot keeps the name", snap.name, "Maya Chen");
  eq("a snapshot keeps the address", snap.address, "2 Maple Loop");
  eq("first names, one", crewFirstNames([{ name: "Maya Chen" }]), "Maya");
  eq("first names, two", crewFirstNames([{ name: "Maya Chen" }, { name: "Tom Reed" }]), "Maya and Tom");
  eq(
    "first names, three",
    crewFirstNames([{ name: "Maya Chen" }, { name: "Tom Reed" }, { name: "June Park" }]),
    "Maya, Tom and June"
  );
  eq("first names, none", crewFirstNames([]), "");
}

// ----------------------------------------------------------
// The compose prompt: a group, each puppet themselves, no text.

{
  const prompt = buildCrewPrompt(4);
  check("the prompt names the crew size", prompt.includes("4"));
  check("the prompt keeps each puppet's own look", /keeps its own look/i.test(prompt));
  check("the prompt asks for full bodies", /full bodies/i.test(prompt));
  check("the prompt puts them on a Feltville street", /Feltville/i.test(prompt));
  check("the prompt bans text", /no text/i.test(prompt));
  check("the prompt holds the puppet bar", /not people/i.test(prompt) || /no photoreal/i.test(prompt));
}

// ----------------------------------------------------------
// The snag line: when a stored failure stands on an order,
// the orderer's own read carries the flag that shows it, and
// the public read never does. The error's words ride neither.

{
  eq(
    "the snag copy is the honest line",
    CREW_SNAG_COPY,
    "The workshop hit a snag with your picture. We know, and we are on it."
  );
  const failedRow = {
    id: 5,
    status: "queued",
    members: [],
    member_plot_ids: [],
    provider_error: "The maker timed out.",
  };
  check(
    "the orderer's read carries the snag flag",
    publicCrewOrder(failedRow, { includeImage: true }).workshopSnag === true
  );
  check("the public read never carries the snag flag", publicCrewOrder(failedRow).workshopSnag === false);
  check(
    "no stored failure, no snag flag",
    publicCrewOrder({ ...failedRow, provider_error: null }, { includeImage: true }).workshopSnag === false
  );
  check(
    "the error's words ride no public shape",
    !JSON.stringify(publicCrewOrder(failedRow, { includeImage: true })).includes("timed out")
  );
}

// ----------------------------------------------------------
// The compose run's safeguard: a failed making fires the ops
// alert, a made picture does not. The register is a stub
// that answers the claims read with one resident row per
// pick and records the order updates; the provider and the
// alerter are injected, the seams lib/crewCompose.js offers.

{
  const openIds = PLOTS.filter((p) => !RESIDENT_BY_PLOT[p.id])
    .slice(0, 2)
    .map((p) => p.id);
  check("two open plots exist for the compose checks", openIds.length === 2);

  function fakeSql({ puppetImage = "data:image/png;base64,AAAA" } = {}) {
    const sql = async (strings) => {
      const text = strings.join(" ");
      if (text.includes("FROM claims")) {
        return [
          {
            resident_name: "Test Resident",
            payment_status: "paid",
            created_at: new Date(),
            puppet_image: puppetImage,
          },
        ];
      }
      return [];
    };
    return sql;
  }
  const order = { id: 42, status: "queued", member_plot_ids: openIds };
  const collect = (alerts) => async (info) => {
    alerts.push(info);
  };

  {
    const alerts = [];
    const status = await runCrewGeneration(fakeSql(), order, {
      generate: async () => ({ ok: false, error: "The maker timed out." }),
      alert: collect(alerts),
    });
    eq("a failed compose leaves the order in its status", status, "queued");
    eq("a failed compose fires one alert", alerts.length, 1);
    eq("the alert names the order", alerts[0].orderId, 42);
    eq("the alert names the crew size", alerts[0].crewSize, 2);
    eq("the alert carries the provider error", alerts[0].error, "The maker timed out.");
  }

  {
    const alerts = [];
    await runCrewGeneration(fakeSql(), order, {
      generate: async () => {
        throw new Error("socket went away");
      },
      alert: collect(alerts),
    });
    eq("a thrown compose fires one alert", alerts.length, 1);
    check("the thrown alert carries the throw", String(alerts[0].error).includes("socket went away"));
  }

  {
    const alerts = [];
    await runCrewGeneration(fakeSql({ puppetImage: null }), order, {
      generate: async () => ({ ok: true, resultData: "data:image/png;base64,BBBB" }),
      alert: collect(alerts),
    });
    eq("a crew without two puppets fires one alert", alerts.length, 1);
    check("the missing puppet alert says why", String(alerts[0].error).includes("two finished puppets"));
  }

  {
    const alerts = [];
    const status = await runCrewGeneration(fakeSql(), order, {
      generate: async () => ({ ok: true, resultData: "data:image/png;base64,BBBB" }),
      alert: collect(alerts),
    });
    eq("a made picture lands as proof ready", status, "proof_ready");
    eq("a made picture fires no alert", alerts.length, 0);
  }
}

console.log(`test-crew: all ${checks} checks passed`);
