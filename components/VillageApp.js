"use client";

import { useEffect, useState } from "react";
import { PLOTS, PLOT_BY_ID } from "../lib/village";
import VillageMap from "./VillageMap";
import MapBoundary from "./MapBoundary";
import Census from "./Census";
import Directory from "./Directory";
import AsksGivesBoard from "./AsksGivesBoard";
import SiteHeader from "./SiteHeader";
import SiteFooter from "./SiteFooter";
import { useVillageData } from "./villageCore";

// The Village page: the map in full, the Puppet Census, the
// Directory, and the asks and gives board. A link that names a home (the old /?plot=
// and /?near= addresses, rerouted here) opens the map already
// zoomed to that home at street zoom, ringed, free to explore
// from there. Nothing on this page unfolds a resident card:
// a tap on a home with a resident goes to that home's own
// page, and a tap on an open home goes to the Build page,
// where its claim panel waits.
export default function VillageApp() {
  const {
    residents,
    claimsLoaded,
    claimsFailed,
    loadClaims,
    parties,
    residentByPlot,
    founderOfById,
    imgForResident,
    holdByPlotId,
    giftByPlotId,
    partyByBlock,
    giveaway,
  } = useVillageData();
  const [nearPlotId, setNearPlotId] = useState(null);
  const [focusPlot, setFocusPlot] = useState(null);
  const [focusHomeId, setFocusHomeId] = useState(null);

  // The home this visit names, read once from the address:
  // the map opens on it, zoomed to its street, and the home
  // is ringed so a visitor lands with their bearings.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("plot") || params.get("near");
    if (id && PLOT_BY_ID[id]) {
      setNearPlotId(id);
      setFocusHomeId(id);
      setFocusPlot({ plotId: id, nonce: 1 });
    }
  }, []);

  const goHome = (plot) => {
    if (!plot) return;
    if (residentByPlot[plot.id]) {
      window.location.assign(`/p/${plot.id}`);
    } else {
      window.location.assign(`/build?plot=${plot.id}`);
    }
  };

  // The address tap in the Messages rotation: fly this map
  // to the home at street zoom and ring it, right here.
  const visitPlot = (plot) => {
    setNearPlotId(plot.id);
    setFocusHomeId(plot.id);
    setFocusPlot((prev) => ({ plotId: plot.id, nonce: (prev?.nonce || 0) + 1 }));
    document.getElementById("map")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <main id="top">
      <SiteHeader />

      {/* The launch strip: a cold visitor who lands here first
          (a shared link, a search result) learns where the
          village stands before they meet the map. It renders
          only from a giveaway read that landed: while the read
          is out, and if it failed, there is no strip at all,
          never a wrong count. Before opening day it points at
          the doorbell list in the homepage giveaway section;
          once open it carries the live count; once full it
          says so. */}
      {giveaway ? (
        <div className="launchStrip">
          {giveaway.phase === "before" ? (
            <p>
              The Founding District opens December 7. The first 100 homes are free.{" "}
              <a href="/#giveaway">Get on the list</a>
            </p>
          ) : giveaway.phase === "open" ? (
            <p>
              {giveaway.claimed} of {giveaway.total} founding homes claimed.
            </p>
          ) : (
            <p>All 100 founding homes are claimed.</p>
          )}
        </div>
      ) : null}

      <section id="map" className="section mossBand">
        <h2>The Founding District</h2>
        <p className="sectionLede">
          Click any open home to claim it.
        </p>
        <MapBoundary>
          <VillageMap
            plots={PLOTS}
            residentByPlot={residentByPlot}
            selectedPlotId={focusHomeId}
            nearPlotId={nearPlotId}
            holdByPlot={holdByPlotId}
            giftByPlot={giftByPlotId}
            partyByBlock={partyByBlock}
            focusPlot={focusPlot}
            onSelectPlot={goHome}
          />
        </MapBoundary>
      </section>

      <section id="census" className="section">
        <h2>The Puppet Census</h2>
        <Census
          plots={PLOTS}
          residents={residents}
          claimsLoaded={claimsLoaded}
          claimsFailed={claimsFailed}
          onRetryClaims={loadClaims}
          residentByPlot={residentByPlot}
          parties={parties}
          giftedPlotIds={Object.keys(giftByPlotId)}
          onOpenResident={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) goHome(p);
          }}
          onVisitAddress={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) visitPlot(p);
          }}
        />
      </section>

      <section id="directory" className="section">
        <h2>The Directory</h2>
        <p className="sectionLede">Every neighbor, their hometown, their address, their sign.</p>
        <Directory
          residents={residents}
          claimsLoaded={claimsLoaded}
          claimsFailed={claimsFailed}
          onRetryClaims={loadClaims}
          founderOfById={founderOfById}
          imgForResident={imgForResident}
          onOpenResident={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) goHome(p);
          }}
        />
      </section>

      {/* ASKS AND GIVES: the board. Signs that carry a kind
          gather here, asks on one side and gives on the other,
          so neighbors can find each other. A tap goes to the
          home, where a stitch answers. */}
      <section id="asks-gives" className="section">
        <h2>Asks and gives</h2>
        <p className="sectionLede">
          What neighbors are looking for, and what they offer. Visit a home and leave a stitch to answer.
        </p>
        <AsksGivesBoard
          residents={residents}
          onOpenResident={(r) => {
            const p = PLOT_BY_ID[r.plotId];
            if (p) goHome(p);
          }}
        />
      </section>
      <SiteFooter />
    </main>
  );
}
