"use client";

import { useState } from "react";

// Which home this is, in the owner's rooms (the deed, and
// Settling in on the home card). A resident with more than one
// home has exactly one main home (lib/mainHome.js): the one
// their puppet and handle live at. A second home says so, and
// carries the switch; the main home just says so. The switch
// itself is one gated write (POST /api/claims/main-home, the
// claim email is the gate, the same discipline as settling
// in); onChanged lets the parent refresh, so the line, the
// Directory badge, and the handle all land on the new main
// home together.
export default function MainHomePanel({ plotId, email = "", isMain = true, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  if (isMain) {
    return <p className="mainHomeLine">This is your main home.</p>;
  }

  const em = String(email || "").trim().toLowerCase();
  const makeMain = async () => {
    if (busy || !em) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch("/api/claims/main-home", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plotId, email: em }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "That could not be saved. Try again in a moment.");
        return;
      }
      setDone("Done. This is your main home now.");
      if (onChanged) onChanged();
    } catch {
      setError("That could not be saved. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mainHomePanel">
      <p className="mainHomeLine">This is a second home.</p>
      <button type="button" className="claimBtn" onClick={makeMain} disabled={busy || !em}>
        {busy ? "Moving..." : "Make this my main home"}
      </button>
      {!em ? <span className="gateNote"> Add your claim email to make the switch.</span> : null}
      {error ? <p className="placeholderNote">{error}</p> : null}
      {done ? <p className="renderStatusNote">{done}</p> : null}
    </div>
  );
}
