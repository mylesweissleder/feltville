"use client";

// The party wall: one shared guestbook for a street during
// its block party week, and a readable keepsake after it.
//
// The wall is the stitches idea at street scale: short
// notes on felt patches, the same civility filter behind
// them, and the same words when a note cannot be sewn. It
// has no owner, so it has no door and no moderation tools:
// anyone in the village can leave a note while the party
// runs. After the week the form goes away and the notes
// stay, the way stitches stay on a home.
//
// The portrait hangs at the top when the workshop has made
// it: the prize picture of every puppet on the street.

import { useCallback, useEffect, useState } from "react";
import { loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";

function dateLabel(iso) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
}

export default function PartyWall({ blockId, street }) {
  const [party, setParty] = useState(null);
  const [notes, setNotes] = useState([]);
  const [count, setCount] = useState(0);
  const [wallOpen, setWallOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [form, setForm] = useState({ name: "", hometown: "", email: "", body: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [thanks, setThanks] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/parties/wall?blockId=${encodeURIComponent(blockId)}`);
      const data = await res.json().catch(() => ({}));
      setParty(data.party || null);
      setNotes(Array.isArray(data.notes) ? data.notes : []);
      setCount(Number(data.count) || 0);
      setWallOpen(Boolean(data.wallOpen));
    } catch {
      // The wall stays as it was; a failed read is quiet.
    } finally {
      setLoaded(true);
    }
  }, [blockId]);

  useEffect(() => {
    load();
  }, [load]);

  // The session email (lib/sessionEmail.js): the email this
  // browser already gave the app fills the wall's field, so
  // a neighbor is not asked cold to sign a note.
  useEffect(() => {
    const s = loadSessionEmail();
    if (s) setForm((f) => (f.email ? f : { ...f, email: s }));
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/parties/wall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockId,
          name: form.name,
          hometown: form.hometown,
          email: form.email,
          body: form.body,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "That note could not be sewn on. Try again in a bit.");
        return;
      }
      setForm((f) => ({ ...f, body: "" }));
      saveSessionEmail(form.email);
      setThanks(true);
      load();
    } catch {
      setError("That note could not be sewn on. Try again in a bit.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) {
    return <p className="placeholderNote">The party wall is being hung up...</p>;
  }

  if (!party) {
    return (
      <section className="stitchBlock">
        <h2 className="workshopTitle">No party here yet</h2>
        <p className="stitchEmpty">
          {street} has not filled up yet. When every home on the street has a resident, the party
          starts on its own and the wall opens here.
        </p>
      </section>
    );
  }

  const portrait = party.portrait && party.portrait.status === "approved" ? party.portrait : null;
  const live = party.phase === "live";

  return (
    <div>
      <section className="partyMeta">
        {live ? (
          <p>
            The party runs from {dateLabel(party.startsAt)} to {dateLabel(party.endsAt)}. The wall
            below is open while the party runs.
          </p>
        ) : (
          <p>
            This party ran from {dateLabel(party.startsAt)} to {dateLabel(party.endsAt)}. The wall
            stays up to read.
          </p>
        )}
      </section>

      {portrait ? (
        <figure className="partyPortrait">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={portrait.resultData || portrait.resultUrl} alt={`The ${street} block party portrait`} />
          <figcaption>
            The {street} block party portrait. Every puppet on the street, in one picture.
          </figcaption>
        </figure>
      ) : (
        <p className="stitchEmpty">
          The portrait of every puppet on the street is the prize. The workshop makes it during the
          party week.
        </p>
      )}

      <section className="stitchBlock" aria-label="The party wall">
        <h2 className="workshopTitle">The party wall</h2>
        {notes.length ? (
          <div className="stitchList">
            {notes.map((n) => (
              <article className="stitchCard" key={n.id}>
                <p className="stitchBody">{n.body}</p>
                <p className="stitchBy">
                  {n.author_handle ? (
                    <a className="stitchByLink" href={`/${n.author_handle}`}>
                      {n.author_name}
                    </a>
                  ) : (
                    n.author_name
                  )}
                  {n.author_address ? <> · {n.author_address}</> : null}
                  {n.author_hometown ? <> · from {n.author_hometown}</> : null}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <p className="stitchEmpty">No notes yet. The wall is bare felt, waiting.</p>
        )}
        {count > notes.length ? (
          <p className="stitchCount">{count} notes on the wall.</p>
        ) : null}

        {wallOpen ? (
          <form className="stitchForm" onSubmit={submit}>
            <label className="field">
              <span>Your note, up to 140 characters</span>
              <textarea
                value={form.body}
                maxLength={140}
                rows={2}
                placeholder="Happy party week, neighbors."
                onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Your name</span>
              <input
                value={form.name}
                maxLength={60}
                placeholder="Sam"
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Your hometown (if you like)</span>
              <input
                value={form.hometown}
                maxLength={60}
                placeholder="Omaha"
                onChange={(e) => setForm((f) => ({ ...f, hometown: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Your email</span>
              <input
                type="email"
                value={form.email}
                placeholder="you@example.com"
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
              <small>
                No account, no password. Your email is just how we know it is you. It is never
                shown.
              </small>
            </label>
            {error ? <p className="formError">{error}</p> : null}
            {thanks ? <p className="formOk">Your note is on the wall.</p> : null}
            <button className="claimBtn" type="submit" disabled={busy}>
              {busy ? "Sewing it on..." : "Leave a note on the wall"}
            </button>
          </form>
        ) : (
          <p className="stitchEmpty">The party week is over. The wall stays up to read.</p>
        )}
      </section>
    </div>
  );
}
