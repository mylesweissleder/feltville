"use client";

import { useState } from "react";

// The name on the door: pick it, or change it.
//
// The handle belongs to the resident (their claim email), one per
// person, and it is part of the $5 level. The server checks
// everything that matters: that the email owns a claim, that a
// claim sits at the level, that the name is well shaped, unreserved,
// civil, and free. This form just carries the answer back in plain
// words. A change keeps the old name working: it becomes a
// redirect to the new one, which the copy below says out loud.

export default function HandlePicker({ email = "", currentHandle = null, onChanged }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async () => {
    const handle = value.trim().toLowerCase();
    if (!handle || busy) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch("/api/handles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: (email || "").trim().toLowerCase(), handle }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "That name could not be saved. Try again in a moment.");
        return;
      }
      setValue("");
      setDone(
        data.changed === false
          ? `That is already your name. feltville.com/${data.handle} is yours.`
          : `Your name is yours: @${data.handle}. Share it as feltville.com/${data.handle}.`
      );
      if (onChanged) onChanged(data.handle);
    } catch {
      setError("That name could not be saved. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="handlePicker">
      {currentHandle ? (
        <p className="gateNote">
          Your name on the door is <strong>@{currentHandle}</strong>. Your link: feltville.com/{currentHandle}.
          Pick a new one and the old one keeps working: it sends people to the new name.
        </p>
      ) : null}
      <label className="field">
        <span>
          {currentHandle ? "A new name" : "Your name on the door"}. Small letters, numbers, and hyphens, 3 to
          20. First come, first served: once it is yours, it is yours.
        </span>
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="yourname"
          maxLength={20}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <button type="button" className="claimBtn" onClick={submit} disabled={busy || !value.trim()}>
        {busy ? "Checking the name..." : currentHandle ? "Change my name" : "Claim my name"}
      </button>
      {error ? <p className="placeholderNote">{error}</p> : null}
      {done ? <p className="renderStatusNote">{done}</p> : null}
    </div>
  );
}
