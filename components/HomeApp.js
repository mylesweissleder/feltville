"use client";

import { useMemo } from "react";
import { BLOCKS, PLOT_BY_ID, zoneById, zoneTheme, prestigeStatus } from "../lib/village";
import { HouseArt } from "./ZoneBackdrop";
import { resolveHouseVariant } from "../lib/houseVariant";
import { HERO_PUPPET_IMG } from "../lib/heroImages";
import SiteHeader from "./SiteHeader";
import LegacyRedirect from "./LegacyRedirect";
import { GiveawayDoorbell } from "./Builder";
import { giveawayPhase } from "../lib/giveaway";
import { SocietyCountMeIn, DOOR_WORDS, useVillageData } from "./villageCore";

// Home: the story only, short. The hero, the founding
// giveaway, why you would do this, the street, prices in
// brief with the Founding Patrons, the Society list, the
// gift pointer, and the growing town. The Builder lives on
// /build, the map and its Census and Directory on /village,
// and every home on its own page: nothing here unfolds a
// resident card, and the page ends where the story does.
// Old one page addresses (a proof letter's /?render= link, a
// deed's /?near= link) land here first, and LegacyRedirect
// sends them on to the page that owns them now.
export default function HomeApp() {
  const {
    residents,
    residentByPlot,
    giveaway,
    giveawayFailed,
    loadGiveaway,
    claimsLoaded,
    claimsFailed,
    loadClaims,
    imgForResident,
  } = useVillageData();

  // The giveaway section's shape while the register read is
  // still out, or has failed. The date speaks first in the
  // giveaway's own rule (lib/giveaway.js), so before
  // December 7 in Los Angeles the phase is "before" on the
  // date's word alone, and the before copy (which never
  // quotes the claimed count) is true without the read. The
  // section renders from that view until the read lands and
  // replaces it with the real count. Past the opening date
  // there is no date only view: the count decides, so the
  // section waits for the read, and a failed read gets a
  // could not load line with a retry, never silence.
  const giveawayView =
    giveaway || (giveawayPhase(new Date(), 0) === "before" ? { phase: "before", claimed: 0, total: 100 } : null);

  // The Maple Loop street report for the street section: every home
  // on the block in map order, who lives there, and how many doors
  // are left. All counts come from the merged residents state, so
  // the report stays true the moment a claim lands.
  const mapleLoop = useMemo(() => {
    const block = BLOCKS.find((b) => b.name === "Maple Loop");
    if (!block) return null;
    const rows = block.plotIds
      .map((id) => PLOT_BY_ID[id])
      .filter(Boolean)
      .map((plot) => ({ plot, resident: residentByPlot[plot.id] || null }));
    const inCount = rows.filter((r) => r.resident).length;
    const castCount = rows.filter((r) => r.resident && r.resident.seed).length;
    return { block, rows, total: rows.length, inCount, castCount, left: rows.length - inCount };
  }, [residentByPlot]);


  // The ten Prestige homes with their live status, for the Founding
  // Patrons block in the prices section.
  const prestigeRows = useMemo(() => prestigeStatus(residentByPlot), [residentByPlot]);


  return (
    <main id="top">
      <LegacyRedirect />
      <SiteHeader />

      <section className="hero">
        <h1>The internet lost its neighborhoods. Here&apos;s yours.</h1>
        <p className="heroSub">
          Feltville is a global village of puppets. Upload your photo, become a puppet, claim your home, and live
          next to your people.
        </p>
        {/* The pair: a real style-bar portrait (Maggie, the
            lawnchair portrait) and the home her address wears.
            Her Feltville address is 3 Clover Court, plot
            suburbs-9 in The Suburbs, so the home shown is that
            plot's own house: the cottage with a porch, wearing
            suburbs-9's dealt variant (lib/houseVariant.js),
            drawn by the same art the plot's scene uses. */}
        <div className="heroPair">
          <figure className="heroPairCard">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={HERO_PUPPET_IMG}
              alt="A Feltville puppet with red curls, holding her green lawn chair"
              className="heroPairImg"
            />
            <figcaption>Your puppet</figcaption>
          </figure>
          <figure className="heroPairCard">
            <div
              className="heroHomeScene"
              style={{ background: `linear-gradient(180deg, #fdf8ec 0%, ${zoneTheme("suburbs").ground} 78%)` }}
            >
              <div className="heroHomeHouse">
                <HouseArt zoneId="suburbs" variant={resolveHouseVariant("suburbs-9")} />
              </div>
            </div>
            <figcaption>Your home</figcaption>
          </figure>
        </div>
        <a href="/build" className="claimBtn heroCta">Get Felt Up!</a>
        <p className="heroPrice">Free puppet. Homes from $5. Pay once. No rent.</p>
      </section>

      {giveawayView ? (
        <section className="section giveawaySection">
          <h2>{giveawayView.phase === "open" ? "The founding giveaway is open" : "The founding giveaway"}</h2>
          <div className="streetRow giveawayFaces" aria-hidden="true">
            {residents.slice(0, 12).map((r) => (
              <span key={r.id} className="streetFace" style={{ background: r.felt }} title={r.name}>
                {imgForResident(r) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgForResident(r)} alt="" />
                ) : (
                  r.name.charAt(0)
                )}
              </span>
            ))}
          </div>
          {giveawayView.phase === "before" ? (
            <>
              <p className="sectionLede">
                <strong>The first 100 homes are free. Doors open December 7.</strong>
              </p>
              <p className="sectionLede">Pick your spot. Your sign comes with it.</p>
              <a href="/village" className="claimBtn">See the map</a>
              {/* The doorbell list, on the homepage at last:
                  a reader who has not made a puppet yet can
                  still be on the list for the morning doors
                  open. The same block the builder proof
                  carries, the same tap, the same server side
                  phase check (components/Builder.js). */}
              <div className="doorbellHome">
                <GiveawayDoorbell />
              </div>
            </>
          ) : giveawayView.phase === "open" ? (
            <>
              <p className="streetReportHead">
                <strong>
                  {giveawayView.claimed} of {giveawayView.total} founding homes claimed.
                </strong>
              </p>
              <p className="sectionLede">The rest are free while they last. Pick your spot. Your sign comes with it.</p>
              <a href="/build" className="claimBtn">Pick your free home</a>
            </>
          ) : (
            <>
              <p className="sectionLede">
                <strong>All 100 founding homes are claimed.</strong>
              </p>
              <p className="sectionLede">The village is still growing. Homes from $5, and every one is for good.</p>
              <a href="/village" className="claimBtn">See the map</a>
            </>
          )}
          <p className="sectionLede founderLine">
            <strong>Every hometown needs a Founder. Be the first from yours.</strong>
          </p>
        </section>
      ) : giveawayFailed ? (
        <section className="section giveawaySection">
          <h2>The founding giveaway</h2>
          <p className="sectionLede">
            We could not check the giveaway just now. Nothing is lost: the first 100 homes are free, and the
            doors open December 7.
          </p>
          <button type="button" className="claimBtn" onClick={loadGiveaway}>
            Try again
          </button>
          <p className="sectionLede founderLine">
            <strong>Every hometown needs a Founder. Be the first from yours.</strong>
          </p>
        </section>
      ) : (
        <section className="section giveawaySection">
          <h2>The founding giveaway</h2>
          <p className="sectionLede">One moment. We are checking the giveaway.</p>
          <p className="sectionLede founderLine">
            <strong>Every hometown needs a Founder. Be the first from yours.</strong>
          </p>
        </section>
      )}

      <section className="section">
        <h2>Why would you do this?</h2>
        <ul className="whyGrid">
          <li>
            <strong>Your people can find you.</strong>
            <span>Your links, your sign, and your face, at an address that stays yours. Say yours is feltville.com/maggie. It never moves.</span>
          </li>
          <li>
            <strong>You pick your neighbors.</strong>
            <span>Claim the home next to your best friend.</span>
          </li>
          <li>
            <strong>You get to say your piece.</strong>
            <span>Your sign speaks to the whole village.</span>
          </li>
          <li>
            <strong>Early counts.</strong>
            <span>
              The first person from any hometown is that town&apos;s Founder here.
            </span>
          </li>
        </ul>
        <p className="founderQuote">
          &ldquo;I built Feltville because I miss the old web, when you knew your neighbors online.&rdquo;
          <span>Myles, founder</span>
        </p>
        <h3 className="sectionSubhead">What living here comes with</h3>
        <ul className="featureList">
          <li>
            <strong>Your sign</strong>
            <span>Say it to the whole village.</span>
          </li>
          <li>
            <strong>Your page</strong>
            <span>Your home is your link in bio, with better neighbors.</span>
          </li>
          <li>
            <strong>Stitches</strong>
            <span>Leave a stitch. Say hi like a neighbor, not a comment.</span>
            <span>Stitches are short notes visitors leave on a home.</span>
          </li>
          <li>
            <strong>Crew Shot</strong>
            <span>Get your people in one picture.</span>
          </li>
          <li>
            <strong>Prestige</strong>
            <span>The Castle is still available.</span>
          </li>
        </ul>
      </section>

      <section className="section">
        <h2>The street is the prize</h2>
        {claimsFailed ? (
          <p className="sectionLede">
            We could not check the street just now.{" "}
            <button type="button" className="textBtn" onClick={loadClaims}>
              Try again
            </button>
          </p>
        ) : !claimsLoaded ? (
          <p className="sectionLede">One moment. The street is waking up.</p>
        ) : mapleLoop ? (
          <div className="streetReport">
            <p className="streetReportHead">
              <strong>Maple Loop</strong>, {zoneById(mapleLoop.block.zoneId)?.name}. {mapleLoop.inCount} of{" "}
              {mapleLoop.total} in,{" "}
              {mapleLoop.castCount === mapleLoop.inCount
                ? "all founding cast"
                : `${mapleLoop.castCount} founding cast and ${mapleLoop.inCount - mapleLoop.castCount} real resident${
                    mapleLoop.inCount - mapleLoop.castCount === 1 ? "" : "s"
                  }`}
              .{" "}
              {mapleLoop.left === 0
                ? "No doors left."
                : `${DOOR_WORDS[mapleLoop.left] || mapleLoop.left} door${mapleLoop.left === 1 ? "" : "s"} left.`}
            </p>
            <div className="streetRow">
              {mapleLoop.rows.map(({ plot, resident }) =>
                resident ? (
                  <span
                    key={plot.id}
                    className="streetFace"
                    style={{ background: resident.felt }}
                    title={`${resident.name}, ${plot.number} ${plot.street}`}
                  >
                    {imgForResident(resident) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imgForResident(resident)} alt={resident.name} />
                    ) : (
                      resident.name.charAt(0)
                    )}
                  </span>
                ) : (
                  <span key={plot.id} className="streetSlot" title={`Open home at ${plot.number} ${plot.street}, $${plot.price}`}>
                    ${plot.price}
                  </span>
                )
              )}
            </div>
          </div>
        ) : null}
        <ul className="streetRules">
          <li>A full street stays full.</li>
          <li>Each street is a block: the homes on one street.</li>
          <li>Three neighbors can hold the rest of their block for their crew, for 14 days.</li>
        </ul>
        <p className="streetClose">You are not buying a page. You are picking your neighbors.</p>
      </section>

      <section className="section">
        <h2>Prices follow the land</h2>
        <ul className="priceList">
          <li>
            <span>
              <span className="eyebrow priceEyebrow">The standard home</span>
              <strong>Make yourself at home</strong> · Your puppet on your home. Your sign to the whole village.
              The dress up kit. Six links, one hung as a shop sign. Your @name on the door.
            </span>
            <span>$5</span>
          </li>
          <li>
            <span>
              <span className="eyebrow priceEyebrow">Top level</span>
              <strong>The best addresses in town</strong> · The biggest homes on the map, the full set in the
              price.
            </span>
            <span>$10 to $1,000</span>
          </li>
        </ul>
        <div className="patronBlock">
          <h3>Founding Patrons</h3>
          <p>
            None of the ten is ever reissued. Patrons get their name in the village registry, on the town map,
            and the gold seal on their deed page.
          </p>
          {claimsFailed ? (
            <p className="sectionLede">
              We could not check the ten homes just now.{" "}
              <button type="button" className="textBtn" onClick={loadClaims}>
                Try again
              </button>
            </p>
          ) : !claimsLoaded ? (
            <p className="sectionLede">One moment. We are checking the ten homes.</p>
          ) : (
          <ul className="patronList">
            {prestigeRows.map(({ name, price, plot, resident }) => (
              <li key={plot.id}>
                <span>
                  <strong>{name}</strong> · {plot.number} {plot.street}, {zoneById(plot.zoneId)?.name}
                </span>
                {resident ? (
                  <span className="patronTaken">Claimed by {resident.name}</span>
                ) : (
                  <>
                    <span className="patronOpen">Open · ${price}</span>
                    <a href={`/build?plot=${plot.id}`} className="claimBtn patronClaim">
                      Claim yours
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
          )}
          <p className="patronClose">Bragging rights are free. These come with the gold seal.</p>
        </div>
      </section>

      <section className="section">
        <h2>The Feltville Society</h2>
        <p className="sectionLede">
          Members get the Gazette every month, seasonal changes to their home, extra wardrobe, first word on
          new land, and a vote on new district names.
        </p>
        <p className="sectionLede">The founding rate will be $5 a month.</p>
        <p className="sectionLede">
          No membership required, ever. Join or leave whenever you like; your home is yours either way.
        </p>
        <p className="sectionLede">We are making a list now. No payment, no sign up charge, nothing to cancel.</p>
        <SocietyCountMeIn />
      </section>

      <section className="section">
        <h2>Give a home. Bring your person.</h2>
        <p className="sectionLede">Some gifts get used up. This one moves in.</p>
        <p className="sectionLede">
          For $5, your friend gets a home, a puppet from their photo, and their own sign. You pick the home.
          They do the rest.
        </p>
        <p className="sectionLede">
          Pricier homes gift at their own price.
        </p>
        <a href="/build?give=1" className="claimBtn">
          Pick a home to gift
        </a>
      </section>

      <section className="section">
        <h2>One town, growing</h2>
        <p className="sectionLede">
          One town, one map, with room for 10,000 homes in all. The Founding District is open now.
        </p>
        <p className="sectionLede">
          When a district runs about 80 percent full, the next opens beside it: residents get two days to pick
          one home first, at the normal price, and half of the best homes wait for the public opening.
        </p>
      </section>

      <footer className="siteFooter">
        <p className="footerTagline">Real people. Felt lives. Good neighbors.</p>
        <p>Feltville. An invented place, still growing.</p>
        <p>
          <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a>
        </p>
      </footer>
    </main>
  );
}
