"use client";

import { useCallback, useEffect, useState } from "react";
import { PLOT_BY_ID } from "../lib/village";
import { NOTE_MAX, patchColorFor } from "../lib/guestbook";
import { loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";

// Stitches: the guestbook, as a line of felt patches on the plot.
//
// The hook loads one plot's stitches once and shares them between
// the stitch line in the scene (the latest patches, hanging) and
// the panel below it (the same stitches as patch cards, pinned
// first). Signing is one of two shapes:
// - A resident in this browser signs as themselves: one field, the
//   note. Their name, hometown, and address ride along from their
//   claim, checked again on the server.
// - A guest signs with a name, an email that is never shown, a
//   hometown if they want one, and the note.
// The resident of the plot gets quiet owner tools: hide or pin any
// stitch, and a door they can open or close. The gate for those is
// the claim email, typed or hinted, checked on the server. There is
// ONE email field on this panel, the stitch form's: the door and
// the tools run off that same value, never a second ask.

export function useStitches(plotId) {
  const [notes, setNotes] = useState([]);
  const [count, setCount] = useState(0);
  const [doorOpen, setDoorOpen] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!plotId) return;
    try {
      const res = await fetch(`/api/guestbook?plotId=${encodeURIComponent(plotId)}`);
      if (!res.ok) return;
      const data = await res.json();
      setNotes(Array.isArray(data?.notes) ? data.notes : []);
      setCount(typeof data?.count === "number" ? data.count : 0);
      setDoorOpen(data?.doorOpen !== false);
    } catch {
      // No guestbook list is a fine village too.
    } finally {
      setLoaded(true);
    }
  }, [plotId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // The line in the scene shows the latest stitches, newest first,
  // which is not the panel order (the panel leads with the pin).
  const lineNotes = [...notes].sort((a, b) => {
    const ta = a.created_at ? String(a.created_at) : "";
    const tb = b.created_at ? String(b.created_at) : "";
    if (ta !== tb) return ta < tb ? 1 : -1;
    return (b.id || 0) - (a.id || 0);
  });

  return { notes, count, doorOpen, loaded, lineNotes, reload, setDoorOpen };
}

function stitchWhen(iso) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return "";
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function notePlace(note) {
  if (note.author_plot_id) {
    const p = PLOT_BY_ID[note.author_plot_id];
    if (p) return `from ${p.number} ${p.street}`;
  }
  if (note.author_hometown) return `from ${note.author_hometown}`;
  return "";
}

export default function StitchesPanel({
  plot,
  stitches,
  emailHint = "",
  myResident = null,
  isOwner = false,
  faceForPlotId = null,
}) {
  const { notes, count, doorOpen, reload } = stitches;
  const [name, setName] = useState("");
  const [email, setEmail] = useState(emailHint || "");
  const [hometown, setHometown] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Stitches the owner hid in this sitting. The public list drops
  // them at once, as it should; the owner keeps them here, dimmed,
  // so a hide can be undone without a trip anywhere else.
  const [hiddenHere, setHiddenHere] = useState([]);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [ownerError, setOwnerError] = useState("");
  // The guest's name, hometown, and email live in a sign your
  // patch step that stays tucked away until they start
  // writing: the note leads, the paperwork follows. Collapsing
  // it is presentational only; the email state still drives
  // the owner tools exactly as before.
  const [signOpen, setSignOpen] = useState(false);

  useEffect(() => {
    if (!email && emailHint) setEmail(emailHint);
  }, [emailHint, email]);
  // The session email (lib/sessionEmail.js) fills whatever
  // the hint did not: the email this browser already gave
  // the app, so a stitch is never signed from a cold field.
  useEffect(() => {
    setEmail((prev) => prev || loadSessionEmail());
  }, []);
  useEffect(() => {
    setHiddenHere([]);
    setError("");
    setDone("");
    setNoteBody("");
    setSignOpen(false);
  }, [plot.id]);

  const sign = async () => {
    if (busy) return;
    if (!myResident && (!name.trim() || !email.trim())) {
      setSignOpen(true);
      setError("Sign your patch first, so the stitch can say who stopped by.");
      return;
    }
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: plot.id,
          name: myResident ? myResident.name : name.trim(),
          email: email.trim().toLowerCase(),
          hometown: myResident ? myResident.hometown : hometown.trim(),
          body: noteBody.trim(),
          authorPlotId: myResident ? myResident.plotId : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "That stitch could not be sewn. Try again in a moment.");
        return;
      }
      setNoteBody("");
      setDone("Stitched. Your patch is on the line.");
      saveSessionEmail(email);
      reload();
    } catch {
      setError("That stitch could not be sewn. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const moderate = async (note, action) => {
    if (ownerBusy) return;
    setOwnerBusy(true);
    setOwnerError("");
    try {
      const res = await fetch("/api/guestbook/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: plot.id,
          email: email.trim().toLowerCase(),
          noteId: note.id,
          action,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setOwnerError(data?.error || "That change did not go through. Try again.");
        return;
      }
      if (action === "hide") {
        setHiddenHere((prev) => [...prev.filter((n) => n.id !== note.id), note]);
      }
      if (action === "unhide") {
        setHiddenHere((prev) => prev.filter((n) => n.id !== note.id));
      }
      reload();
    } catch {
      setOwnerError("That change did not go through. Try again.");
    } finally {
      setOwnerBusy(false);
    }
  };

  const moveDoor = async (open) => {
    if (ownerBusy) return;
    setOwnerBusy(true);
    setOwnerError("");
    try {
      const res = await fetch("/api/guestbook/door", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: plot.id,
          email: email.trim().toLowerCase(),
          open,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setOwnerError(data?.error || "The door did not move. Try again.");
        return;
      }
      stitches.setDoorOpen(open);
    } catch {
      setOwnerError("The door did not move. Try again.");
    } finally {
      setOwnerBusy(false);
    }
  };

  const renderNote = (note, index, dimmed = false) => {
    const face = note.author_plot_id && faceForPlotId ? faceForPlotId(note.author_plot_id) : "";
    const place = notePlace(note);
    return (
      <li key={note.id} className={dimmed ? "stitchCard stitchCardHidden" : "stitchCard"}>
        <span className="stitchSwatch" style={{ background: patchColorFor(index) }}>
          {String(note.author_name || "?").charAt(0).toUpperCase()}
        </span>
        <div className="stitchCardMain">
          <p className="stitchMeta">
            <strong>{note.author_name}</strong>
            {note.author_handle ? <span> · @{note.author_handle}</span> : null}
            {place ? <span> · {place}</span> : null}
            <span> · {stitchWhen(note.created_at)}</span>
            {note.pinned ? <span className="pinTag">pinned</span> : null}
            {dimmed ? <span className="pinTag">hidden by you</span> : null}
            {face ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={face} alt="" className="stitchFace" />
            ) : null}
          </p>
          <p className="stitchBody">{note.body}</p>
          {isOwner ? (
            <p className="stitchTools">
              {dimmed ? (
                <button type="button" className="quietBtn" onClick={() => moderate(note, "unhide")} disabled={ownerBusy}>
                  show
                </button>
              ) : (
                <button type="button" className="quietBtn" onClick={() => moderate(note, "hide")} disabled={ownerBusy}>
                  hide
                </button>
              )}
              {!dimmed && note.pinned ? (
                <button type="button" className="quietBtn" onClick={() => moderate(note, "unpin")} disabled={ownerBusy}>
                  unpin
                </button>
              ) : !dimmed ? (
                <button type="button" className="quietBtn" onClick={() => moderate(note, "pin")} disabled={ownerBusy}>
                  pin
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <div className="stitchesPanel">
      <p className="workshopTitle">Stitches</p>
      <p className="placeholderNote">Leave a stitch. Say hi like a neighbor, not a comment.</p>
      <p className="placeholderNote">A stitch is a short note a visitor sews onto a home page.</p>

      {isOwner ? (
        <div className="stitchOwnerBar">
          <span>{doorOpen ? "Your door is open. Neighbors can leave a stitch." : "Your door is closed. No new stitches land."}</span>
          <button type="button" className="quietBtn" onClick={() => moveDoor(!doorOpen)} disabled={ownerBusy}>
            {doorOpen ? "Close my door" : "Open my door"}
          </button>
          {ownerError ? <p className="placeholderNote">{ownerError}</p> : null}
        </div>
      ) : doorOpen ? (
        <div className="stitchOwnerBar">
          <span>This home's door is open. Neighbors can leave a stitch.</span>
        </div>
      ) : null}

      {count ? (
        <ul className="stitchList">
          {notes.map((n, i) => renderNote(n, i))}
          {isOwner ? hiddenHere.map((n, i) => renderNote(n, notes.length + i, true)) : null}
        </ul>
      ) : isOwner && hiddenHere.length ? (
        <ul className="stitchList">{hiddenHere.map((n, i) => renderNote(n, i, true))}</ul>
      ) : (
        <p className="placeholderNote">No stitches yet. The line is bare. Be the first patch on it.</p>
      )}

      {doorOpen ? (
        <div className="stitchForm">
          {myResident ? (
            <p className="placeholderNote">
              Stitching as {myResident.name}, of {myResident.address}. Your patch carries your address.
            </p>
          ) : null}
          <label className="field">
            <span>Your stitch. One short line, like a note on a fence.</span>
            <textarea
              value={noteBody}
              onChange={(e) => {
                setNoteBody(e.target.value);
                if (e.target.value && !myResident) setSignOpen(true);
              }}
              placeholder="Love the new curtains. Welcome to the street."
              maxLength={NOTE_MAX}
              rows={2}
            />
          </label>
          {myResident ? (
            emailHint ? null : (
              <label className="field">
                <span>Email, never shown. No account, no password. Your email is just how we know it is you.</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  maxLength={80}
                />
              </label>
            )
          ) : (
            <>
              <p className="stitchSignRow">
                <button type="button" className="quietBtn" onClick={() => setSignOpen((open) => !open)}>
                  {signOpen ? "Hide the signing step" : "Sign your patch"}
                </button>
                <span className="placeholderNote">Your name goes on the patch. Your email is never shown.</span>
              </p>
              {signOpen ? (
                <>
                  <label className="field">
                    <span>Your name. It goes on your patch.</span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Sam"
                      maxLength={40}
                    />
                  </label>
                  <label className="field">
                    <span>Your hometown, if you want it on the patch.</span>
                    <input
                      type="text"
                      value={hometown}
                      onChange={(e) => setHometown(e.target.value)}
                      placeholder="Omaha"
                      maxLength={60}
                    />
                  </label>
                  <label className="field">
                    <span>Email, never shown. No account, no password. Your email is just how we know it is you.</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      maxLength={80}
                    />
                  </label>
                  <p className="placeholderNote">
                    By stitching, you agree to the <a href="/terms">Terms</a>.
                  </p>
                </>
              ) : null}
            </>
          )}
          <div className="stitchFormFoot">
            <span className="charCount">
              {noteBody.length} of {NOTE_MAX}
            </span>
            <button type="button" className="claimBtn" onClick={sign} disabled={busy || !noteBody.trim()}>
              {busy ? "Stitching..." : "Stitch it"}
            </button>
          </div>
          {error ? <p className="placeholderNote">{error}</p> : null}
          {done ? <p className="renderStatusNote">{done}</p> : null}
        </div>
      ) : (
        <p className="placeholderNote">Their door is closed right now.</p>
      )}
    </div>
  );
}
