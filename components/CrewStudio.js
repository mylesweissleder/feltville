"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CREW_PRICE,
  CREW_MIN,
  CREW_MAX,
  CREW_REROLL_LIMIT,
  crewMemberIssue,
  crewPayStep,
  crewFirstNames,
  CREW_CAST_COPY,
  CREW_NO_PUPPET_COPY,
  CREW_SNAG_COPY,
} from "../lib/crew";
import { loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";

// The Crew Shot studio: pick your people, pay, save the
// order, and judge the proof. It opens from the Crew Shot
// panel on a resident's own deed view, the one place the
// offer lives, behind one Start button, so the page stays a
// page until a resident means it.
//
// The flow follows the claim panel's honest two steps: pay
// at Stripe with the $10 link, then save the order here. The
// making starts on the saved order, the proof comes back to
// this panel, and only the orderer can approve it or send it
// back for a remake (two are included). The credential is
// the order email, typed here and checked by the server
// against the order, the same gate as a puppet proof.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STATUS_LINE = {
  queued: "In the workshop queue. Your proof will land here when it is made.",
  proof_ready: "Your proof is ready. You decide.",
  reroll_requested: "Being made again. Your new proof will land here.",
  approved: "Finished. It hangs on your home page and has a page of its own.",
  live: "Finished. It hangs on your home page and has a page of its own.",
};

export default function CrewStudio({ residents = [], emailDefault = "", emailAbove = false, seedPlotId = null, blockFirst = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(() => (seedPlotId ? [seedPlotId] : []));
  const [email, setEmail] = useState(emailDefault);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [orders, setOrders] = useState([]);
  const [activeId, setActiveId] = useState(null);
  // Whether the studio's own email field stands open. It
  // opens only on the resident's own tap (Use a different
  // email), never on arrival: a known email is stated in one
  // line, not asked again in a field.
  const [editing, setEditing] = useState(false);

  // The session email (lib/sessionEmail.js): the email this
  // browser already gave the app fills the field when no
  // default rides in, so the studio never asks a resident
  // cold for the email on their home.
  useEffect(() => {
    setEmail((prev) => prev || loadSessionEmail());
  }, []);
  // The page's email, arriving after the studio opens: on
  // the home page the Tend door's shared field feeds the
  // whole door, so a default that lands while the studio
  // stands is adopted as the order email.
  useEffect(() => {
    if (emailDefault) setEmail(emailDefault);
  }, [emailDefault]);

  const payStep = crewPayStep();
  const eligible = useMemo(
    () => (Array.isArray(residents) ? residents : []).filter((r) => crewMemberIssue(r) === null),
    [residents]
  );
  const byPlot = useMemo(
    () => Object.fromEntries((Array.isArray(residents) ? residents : []).map((r) => [r.plotId, r])),
    [residents]
  );
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return eligible;
    return eligible.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.hometown.toLowerCase().includes(q) ||
        (r.handle && `@${r.handle}`.includes(q)) ||
        (r.handle && r.handle.includes(q))
    );
  }, [eligible, query]);

  const active = orders.find((o) => o.id === activeId) || null;
  const emailOk = EMAIL_RE.test(email.trim());

  const toggle = (plotId) => {
    setNote("");
    setPicked((prev) => {
      if (prev.includes(plotId)) return prev.filter((id) => id !== plotId);
      if (prev.length >= CREW_MAX) {
        setNote(`A Crew Shot holds at most ${CREW_MAX} people.`);
        return prev;
      }
      return [...prev, plotId];
    });
  };

  const loadOrders = async (forEmail) => {
    const res = await fetch(`/api/crew?email=${encodeURIComponent(forEmail)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "That did not go through. Try again.");
    setOrders(Array.isArray(data.orders) ? data.orders : []);
    return Array.isArray(data.orders) ? data.orders : [];
  };

  const findMine = async () => {
    if (busy || !emailOk) return;
    setBusy(true);
    setNote("");
    try {
      const list = await loadOrders(email.trim().toLowerCase());
      saveSessionEmail(email);
      if (!list.length) setNote("No Crew Shots under that email yet. Pick your people and save an order.");
      else if (!activeId) setActiveId(list[0].id);
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveOrder = async () => {
    if (busy) return;
    if (!emailOk) {
      setNote("Enter the email you claimed with. It is how we know the Crew Shot is yours.");
      return;
    }
    if (picked.length < CREW_MIN) {
      setNote(`Pick at least ${CREW_MIN} people. A Crew Shot starts with two.`);
      return;
    }
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/crew", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          memberPlotIds: picked,
          ordererPlotId: seedPlotId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNote(data?.error || "That order did not go through. Try again.");
        return;
      }
      const list = await loadOrders(email.trim().toLowerCase());
      saveSessionEmail(email);
      const mine = list.find((o) => o.id === data?.order?.id) || data?.order;
      if (mine) setActiveId(mine.id);
      setNote(
        data?.order?.status === "proof_ready"
          ? "Your proof is ready below. Take a look."
          : "Your order is saved and the workshop is on it. Your proof will land below."
      );
    } catch {
      setNote("That order did not go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const decide = async (action) => {
    if (busy || !active) return;
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/crew/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: active.id, email: email.trim().toLowerCase(), action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNote(data?.error || "That did not go through. Try again.");
        return;
      }
      await loadOrders(email.trim().toLowerCase());
      setActiveId(active.id);
      setNote(
        action === "approve"
          ? "Approved. Your Crew Shot is finished."
          : data?.status === "proof_ready"
            ? "A fresh proof has been made. Take a look and decide again."
            : "Remake asked for. The new proof will land here."
      );
    } catch {
      setNote("That did not go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="crewStudio">
        <button type="button" className="claimBtn" onClick={() => setOpen(true)}>
          Start a Crew Shot
        </button>
      </div>
    );
  }

  return (
    <div className="crewStudio">
      {/* THE ONE IDENTITY: a known order email is stated, not
          asked. The field stands only when the resident taps
          to use a different email, or where no page above the
          studio holds the ask. Behind the Tend door
          (emailAbove), no email yet means one quiet line
          pointing up to the door's shared field. */}
      {emailOk && !editing ? (
        <div className="emailTapRow">
          <span className="emailTapAs">Ordering as {email.trim().toLowerCase()}</span>
          <button type="button" className="textBtn" onClick={() => setEditing(true)}>
            Use a different email
          </button>
        </div>
      ) : emailAbove && !emailOk && !editing ? (
        <p className="gateNote">Add your email above to order a Crew Shot.</p>
      ) : (
        <label className="field">
          <span>Your email. No account, no password. Your email is just how we know it is you. It must be the email on your home here: Crew Shots are ordered by residents.</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            maxLength={80}
          />
        </label>
      )}
      <p>
        <button type="button" className="rerollBtn" onClick={findMine} disabled={busy || !emailOk}>
          Find my Crew Shots
        </button>
      </p>

      {orders.length ? (
        <div className="crewOrders">
          {orders.map((o) => (
            <button
              key={o.id}
              type="button"
              className={o.id === activeId ? "crewOrderChip crewOrderChipActive" : "crewOrderChip"}
              onClick={() => setActiveId(o.id)}
            >
              Crew Shot #{o.id}: {crewFirstNames(o.members) || `${o.members.length} people`} ·{" "}
              {o.status === "proof_ready"
                ? "proof ready"
                : o.status === "approved" || o.status === "live"
                  ? "finished"
                  : "in the workshop"}
            </button>
          ))}
        </div>
      ) : null}

      {active ? (
        <div className="crewProof">
          <p className="proofTitle">Crew Shot #{active.id}</p>
          <p className="gateNote">{STATUS_LINE[active.status] || ""}</p>
          {active.workshopSnag ? <p className="gateNote">{CREW_SNAG_COPY}</p> : null}
          {active.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={active.image} alt="Your Crew Shot" className="crewProofImg" />
          ) : null}
          <p className="gateNote">
            In the picture: {active.members.map((m) => m.name).join(", ")}. Payment:{" "}
            {active.paymentStatus === "awaiting" ? "we have not matched a payment to this order yet." : active.paymentStatus}
          </p>
          {active.status === "proof_ready" ? (
            <>
              <div className="proofBtns">
                <button type="button" className="claimBtn" onClick={() => decide("approve")} disabled={busy || !emailOk}>
                  Approve this picture
                </button>
                <button type="button" className="rerollBtn" onClick={() => decide("reroll")} disabled={busy || !emailOk}>
                  Make it again
                </button>
              </div>
              <p className="gateNote">
                Two remakes are included. You have {Math.max(0, CREW_REROLL_LIMIT - (active.rerolls || 0))} left.
              </p>
            </>
          ) : null}
          {active.status === "approved" || active.status === "live" ? (
            <p>
              <a className="claimBtn payBtn" href={`/crew/${active.id}`}>
                See your Crew Shot page
              </a>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="crewPicker">
        <p className="proofTitle">Pick your people</p>
        <p className="gateNote">
          Pick {CREW_MIN} to {CREW_MAX} residents with finished puppets. {CREW_CAST_COPY} {CREW_NO_PUPPET_COPY}
        </p>
        <label className="field">
          <span>Search a name or a handle</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your neighbors"
            maxLength={60}
          />
        </label>
        {picked.length ? (
          <div className="crewChips">
            {picked.map((id) => (
              <button key={id} type="button" className="crewChip" onClick={() => toggle(id)} title="Take them out">
                {byPlot[id]?.name || id} ×
              </button>
            ))}
          </div>
        ) : null}
        <p className="gateNote">
          {picked.length} of {CREW_MAX} picked. ${CREW_PRICE}, once.
          {blockFirst ? " Your block is fully claimed, so your crew is first in line." : ""}
        </p>
        <ul className="crewPickList">
          {visible.map((r) => {
            const isPicked = picked.includes(r.plotId);
            return (
              <li key={r.plotId}>
                <button
                  type="button"
                  className={isPicked ? "crewPickItem crewPickItemOn" : "crewPickItem"}
                  onClick={() => toggle(r.plotId)}
                >
                  {r.puppetImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.puppetImageUrl} alt="" className="crewPickFace" aria-hidden="true" />
                  ) : null}
                  <span className="crewPickText">
                    <span className="crewPickName">
                      {r.name}
                      {r.handle ? <span className="handleBadge">@{r.handle}</span> : null}
                    </span>
                    <span className="crewPickAddr">
                      {r.address} · From {r.hometown}
                    </span>
                  </span>
                  <span className="crewPickMark">{isPicked ? "In the picture" : "Add"}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {!visible.length ? (
          <p className="gateNote">
            {eligible.length
              ? "Nobody with a finished puppet matches that search."
              : "No resident has a finished puppet yet, so there is nobody to pick. Crew Shots open for picking as soon as puppets start moving in."}
          </p>
        ) : null}
      </div>

      <div className="crewPay">
        <p className="placeholderNote">
          Two steps: pay at Stripe, then save your order here. The pay button opens Stripe. Come back and press
          Save my order, and the workshop starts on your picture.
        </p>
        {payStep ? (
          <p>
            <a className="claimBtn payBtn" href={payStep.url} target="_blank" rel="noreferrer">
              Pay ${payStep.amount} at Stripe
            </a>
          </p>
        ) : null}
        <button
          type="button"
          className="claimBtn"
          onClick={saveOrder}
          disabled={busy || picked.length < CREW_MIN || !emailOk}
        >
          {busy ? "Saving your order..." : "Save my order"}
        </button>
        <p className="placeholderNote">One picture, ${CREW_PRICE} once. Two remakes included.</p>
      </div>

      {note ? <p className="gateNote">{note}</p> : null}
    </div>
  );
}
