"use client";

import { Component } from "react";

// Insurance for the map: if anything in the map subtree ever
// throws while rendering, the page survives. The visitor gets
// a plain note and a reload button in the map's place instead
// of the whole app falling over. This is a backstop, not the
// fix for any specific bug; the drag crash it first stood
// behind was fixed at the root in VillageMap's pointer move.
export default class MapBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    // Keep the error where a person debugging can find it.
    console.error("VillageMap failed:", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="mapWrap">
          <p className="mapHint">
            The map hit a snag. The rest of the village is fine.{" "}
            <button type="button" className="chip" onClick={() => window.location.reload()}>
              Reload the page
            </button>
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
