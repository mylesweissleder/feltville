"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { capturePhotoData } from "./Builder";
import {
  HOUSE_LEVEL_COPY,
  HOUSE_PROOF_CAP_COPY,
  HOUSE_PROOF_LIMIT,
  houseProofViewState,
} from "../lib/houseRender";

// Your own house: the house maker, inside Settling in.
//
// A resident at the $5 level shows the workshop a photo of a
// house they love; the workshop felts it; the proof lands here,
// in place, and the resident decides: stand it on the home, or
// try again. Three proofs per home. A house that stands can
// come back down with one tap, and the dealt village house,
// in the resident's own colors, takes its place again.
//
// The panel's rules are the server's (app/api/house-renders):
// this component only shapes what the resident sees. The gate
// email is Settling in's own field, passed down; the panel
// reads its state from the register once that email looks
// whole, and every answer it shows came from the server.

const EMAIL_LOOK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function HouseRenderPanelView({ vm, handlers }) {
  const { phase, latest, live, proofsLeft, photoData, busy, note } = vm;
  const latestState = houseProofViewState(latest);
  const proofWaiting = latestState === "proof";
  const waiting = latestState === "waiting";

  return (
    <div>
      <p className="echoNote">Have a house you love? Show us a photo and we will make it in felt.</p>

      {phase === "needemail" ? (
        <p className="gateNote">Add your claim email above, and the house maker opens here.</p>
      ) : null}
      {phase === "loading" ? <p className="gateNote">Opening the house maker...</p> : null}
      {phase === "notowner" ? (
        <p className="gateNote">That email does not match this home. Use the email you claimed with.</p>
      ) : null}
      {phase === "nolevel" ? <p className="gateNote">{HOUSE_LEVEL_COPY}</p> : null}

      {phase === "ready" ? (
        <>
          {live ? (
            <div>
              <p className="echoNote">This is the house on your home now, made from your photo.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={live.result_data} alt="Your house, made in felt" className="houseStandingImg" />
              <button type="button" className="textBtn" onClick={handlers.onRevert} disabled={busy}>
                Use the village house instead
              </button>
            </div>
          ) : null}

          {proofWaiting && latest ? (
            <div className="proofPanel">
              <p className="proofTitle">Your house proof is ready</p>
              <p className="gateNote">
                Your house, made in felt. If it feels like the house you love, stand it on your home. If
                something is off, try again and we make it once more.
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={latest.result_data} alt="Your house proof, made in felt" className="proofImg" />
              <div className="proofBtns">
                <button type="button" className="claimBtn" onClick={handlers.onApprove} disabled={busy}>
                  Use this house
                </button>
                <button
                  type="button"
                  className="rerollBtn"
                  onClick={handlers.onReroll}
                  disabled={busy || proofsLeft <= 0}
                >
                  Try again
                </button>
              </div>
              {proofsLeft <= 0 ? (
                <p className="gateNote">That was the last proof on this home. The one above is the keeper.</p>
              ) : (
                <p className="gateNote">
                  You have {proofsLeft} house proof{proofsLeft === 1 ? "" : "s"} left on this home.
                </p>
              )}
            </div>
          ) : null}

          {waiting && latest ? (
            <p className="gateNote">
              Your house is in the workshop. The making can take a little while; look in again soon. Your
              photo is saved, and no proof is spent until one is ready.
            </p>
          ) : null}

          {!proofWaiting && proofsLeft > 0 ? (
            <div>
              <label className="field">
                <span>A photo of the house. The front of it works best, with the whole house in the frame.</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files && e.target.files[0];
                    if (file) handlers.onPhoto(file);
                  }}
                />
              </label>
              {photoData ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoData} alt="The house photo you picked" className="houseStandingImg" />
              ) : null}
              <p className="gateNote">
                Your photo goes to our house maker to make your house in felt, and we keep it in our records
                so we can fix a house that comes out wrong. The full story is in our{" "}
                <a href="/privacy">Privacy Policy</a>.
              </p>
              <button
                type="button"
                className="claimBtn"
                onClick={handlers.onMake}
                disabled={busy || !photoData}
              >
                {busy ? "Making your house..." : "Make my house"}
              </button>
              {proofsLeft < HOUSE_PROOF_LIMIT ? (
                <p className="gateNote">
                  You have {proofsLeft} house proof{proofsLeft === 1 ? "" : "s"} left on this home.
                </p>
              ) : null}
            </div>
          ) : null}

          {!proofWaiting && proofsLeft <= 0 && !live ? (
            <p className="gateNote">{HOUSE_PROOF_CAP_COPY}</p>
          ) : null}

          {note ? <p className="placeholderNote">{note}</p> : null}
        </>
      ) : null}
    </div>
  );
}

export default function HouseRenderPanel({ plot, email = "", onSaved }) {
  const [state, setState] = useState(null);
  const [notOwner, setNotOwner] = useState(false);
  const [photoData, setPhotoData] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const em = (email || "").trim().toLowerCase();
  const emailReady = EMAIL_LOOK.test(em);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    if (!emailReady || !plot?.id) return;
    const seq = ++loadSeq.current;
    try {
      const res = await fetch(
        `/api/house-renders?plotId=${encodeURIComponent(plot.id)}&email=${encodeURIComponent(em)}`
      );
      const data = await res.json().catch(() => null);
      if (seq !== loadSeq.current) return;
      if (res.status === 403) {
        setNotOwner(true);
        setState(null);
        return;
      }
      if (!res.ok || !data) return;
      setNotOwner(false);
      setState(data);
    } catch {
      // A quiet failure leaves the panel where it was; the
      // resident can still settle everything else in the room.
    }
  }, [emailReady, em, plot?.id]);

  useEffect(() => {
    if (!emailReady) {
      setState(null);
      setNotOwner(false);
      return undefined;
    }
    const t = setTimeout(load, 500);
    return () => clearTimeout(t);
  }, [load, emailReady]);

  const phase = !emailReady
    ? "needemail"
    : notOwner
      ? "notowner"
      : state === null
        ? "loading"
        : state.level === false
          ? "nolevel"
          : "ready";

  const act = async (action, id) => {
    if (busy || !id) return;
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/house-renders/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, email: em, action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setNote(data?.error || "That did not go through. Try again in a moment.");
        return;
      }
      await load();
      if (action === "approve" || action === "revert") {
        if (onSaved) onSaved();
      }
    } catch {
      setNote("That did not go through. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const make = async () => {
    if (busy || !photoData) return;
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/house-renders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plotId: plot.id, email: em, photoData }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setNote(data?.error || "That could not be made. Try again in a moment.");
        return;
      }
      setPhotoData("");
      setState({
        level: true,
        houseRender: data.houseRender || null,
        live: data.live || null,
        proofsUsed: data.proofsUsed || 0,
        proofsLeft: typeof data.proofsLeft === "number" ? data.proofsLeft : 0,
      });
    } catch {
      setNote("That could not be made. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const vm = {
    phase,
    latest: state?.houseRender || null,
    live: state?.live || null,
    proofsUsed: state?.proofsUsed || 0,
    proofsLeft: typeof state?.proofsLeft === "number" ? state.proofsLeft : HOUSE_PROOF_LIMIT,
    photoData,
    busy,
    note,
  };

  const handlers = {
    onPhoto: (file) => capturePhotoData(file, (data) => setPhotoData(data || "")),
    onMake: make,
    onApprove: () => act("approve", state?.houseRender?.id),
    onReroll: () => act("reroll", state?.houseRender?.id),
    onRevert: () => act("revert", state?.live?.id),
  };

  return <HouseRenderPanelView vm={vm} handlers={handlers} />;
}
