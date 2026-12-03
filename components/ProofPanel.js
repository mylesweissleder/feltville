"use client";

import { useEffect, useState } from "react";
import { loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";

// The resident side of the proof gate, and the binding gate in the
// whole pipeline. The puppet was generated against the Feltville
// style bar and checked against that standard; from here, only the
// resident can move it on. The credential is the claim email: type
// the email you claimed with and the server checks it against the
// render before anything changes. Approve moves the puppet in. Ask
// for one change re-runs the making with the same spec.

export default function ProofPanel({ renderId, proofUrl, emailHint = "", onChanged, emailLabel }) {
  const [email, setEmail] = useState(emailHint);
  const [busy, setBusy] = useState(false);

  // The hint fills an untouched field when it arrives, and
  // the session email (lib/sessionEmail.js) fills whatever
  // is still empty: the email this browser already gave the
  // app is the email this proof wants, so it is not asked
  // cold. The server still checks it against the render.
  useEffect(() => {
    if (!email && emailHint) setEmail(emailHint);
  }, [emailHint, email]);
  useEffect(() => {
    setEmail((prev) => prev || loadSessionEmail());
  }, []);
  const [note, setNote] = useState("");
  const [done, setDone] = useState("");

  const act = async (action) => {
    if (busy || !renderId) return;
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/renders/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: renderId, email: email.trim().toLowerCase(), action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNote(data?.error || "That did not go through. Try again.");
        return;
      }
      saveSessionEmail(email);
      if (action === "approve") {
        setDone("Approved. Your puppet is moving in.");
      } else if (data?.status === "proof_ready") {
        // The re-roll already re-ran and a fresh proof is on its
        // way in through the reload below; keep the panel open so
        // the new proof lands in front of the resident.
        setDone("");
        setNote("A fresh proof has been made. Take a look and decide again.");
      } else {
        const left = typeof data?.rerollLimit === "number" ? data.rerollLimit - (data.rerolls || 0) : null;
        setDone(
          left !== null && left > 0
            ? `Change requested. Your puppet is being made again, and you have ${left} change${left === 1 ? "" : "s"} left after this one.`
            : "Change requested. Your puppet is being made again."
        );
      }
      if (onChanged) onChanged();
    } catch {
      setNote("That did not go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done) return <p className="renderStatusNote">{done}</p>;

  return (
    <div className="proofPanel">
      <p className="proofTitle">Your proof is ready</p>
      <p className="gateNote">
        This proof was made in the Feltville style: real felt, a stitched seam, and the things that make you you.
        You decide. If it feels like you, approve it and it moves in. If something is off, ask for one change and we
        make it again.
      </p>
      {proofUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={proofUrl} alt="Your puppet proof" className="proofImg" />
      ) : null}
      <label className="field">
        <span>{emailLabel || "The email you claimed with. No account, no password. Your email is just how we know it is you. It is how we know this proof is yours."}</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          maxLength={80}
        />
      </label>
      <div className="proofBtns">
        <button type="button" className="claimBtn" onClick={() => act("approve")} disabled={busy || !email.trim()}>
          Approve my puppet
        </button>
        <button type="button" className="rerollBtn" onClick={() => act("reroll")} disabled={busy || !email.trim()}>
          Ask for one change
        </button>
      </div>
      {note ? <p className="gateNote">{note}</p> : null}
    </div>
  );
}
