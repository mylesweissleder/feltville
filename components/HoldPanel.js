"use client";

import { useEffect, useState } from "react";
import { MIN_BLOCK_CLAIMS, holdDaysLeft, invitePathFor } from "../lib/holds";
import { loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";

// The block hold panel. One panel, three states, shared by the
// resident card and the deed so the words stay the same everywhere:
//
// - A hold is running: it names the crew, says how many days are
//   left, and shows the invite link to anyone holding the crew's
//   token (the lead who made the hold, or a friend who arrived
//   through the link). Without the token it says who to ask.
// - No hold, but the block has enough real claims: the form to
//   start one. It asks for a crew name and the email on your claim,
//   nothing else.
// - No hold yet and not enough claims: one plain line about how a
//   hold starts, so the idea is planted without a dead form.
//
// The token never comes from the public holds list. It is shown
// here only when this browser already has it: from the create
// response, or from the invite link itself.

export default function HoldPanel({ block, hold, realClaimCount = 0, emailDefault = "", token = null, onChanged }) {
  const [origin, setOrigin] = useState("");
  const [crewName, setCrewName] = useState("");
  const [email, setEmail] = useState(emailDefault || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justCreated, setJustCreated] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  useEffect(() => {
    if (!email && emailDefault) setEmail(emailDefault);
  }, [emailDefault, email]);
  // The session email (lib/sessionEmail.js) fills whatever
  // the default did not: the email this browser already gave
  // the app, prefilled and still editable.
  useEffect(() => {
    setEmail((prev) => prev || loadSessionEmail());
  }, []);

  const shownHold = justCreated || hold;
  const shownToken = justCreated?.token || token;
  const inviteLink = shownHold && shownToken ? `${origin}${invitePathFor(block.id, shownToken)}` : "";

  const createHold = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), blockId: block.id, crewName: crewName.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "That hold could not be saved. Try again in a moment.");
        return;
      }
      setJustCreated(data.hold);
      saveSessionEmail(email);
      if (onChanged) onChanged(data.hold);
    } catch {
      setError("That hold could not be saved. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  if (shownHold) {
    const days = holdDaysLeft(shownHold);
    return (
      <div className="holdPanel">
        <p className="workshopTitle">Held for the {shownHold.crew_name} crew</p>
        <p className="placeholderNote">
          The open homes on {block.name} are held for friends of this crew. The hold has{" "}
          {days === 1 ? "1 day" : `${days} days`} left. Only people with the invite link can claim a held home, at the
          normal price.
        </p>
        {inviteLink ? (
          <>
            <label className="field">
              <span>Your crew invite link. Send it to your friends:</span>
              <input readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
            </label>
            <button
              type="button"
              className="claimBtn"
              onClick={() => {
                if (navigator.clipboard) navigator.clipboard.writeText(inviteLink);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy invite link"}
            </button>
          </>
        ) : (
          <p className="placeholderNote">Ask the lead of the crew for the invite link.</p>
        )}
      </div>
    );
  }

  if (realClaimCount >= MIN_BLOCK_CLAIMS) {
    return (
      <div className="holdPanel">
        <p className="workshopTitle">Hold this block for your crew</p>
        <p className="placeholderNote">
          {realClaimCount} homes on {block.name} are claimed by real residents. You can hold the open homes on this
          block for your friends. The hold lasts 14 days. Friends claim with your invite link, at the normal price.
        </p>
        <label className="field">
          <span>Your crew name. It goes on the block for the whole village to see.</span>
          <input
            type="text"
            value={crewName}
            onChange={(e) => setCrewName(e.target.value)}
            placeholder="The Clover Court crew"
            maxLength={40}
          />
        </label>
        <label className="field">
          <span>Your email. No account, no password. Your email is just how we know it is you. It must match the email on your claim.</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            maxLength={80}
          />
        </label>
        <button type="button" className="claimBtn" onClick={createHold} disabled={busy}>
          {busy ? "Saving your hold..." : "Hold this block"}
        </button>
        {error ? <p className="placeholderNote">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="holdPanel">
      <p className="workshopTitle">Blocks can be held for a crew</p>
      <p className="placeholderNote">
        When {MIN_BLOCK_CLAIMS} homes on {block.name} are claimed by real residents, one of you can hold the open homes
        on the block for your friends, for 14 days. This block has {realClaimCount} so far.
      </p>
    </div>
  );
}
