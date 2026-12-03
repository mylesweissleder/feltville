"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newsLine } from "../lib/waves";
import { ownerNewsText, newestStitchSince, countStitchesSince } from "../lib/landing";

// Waves: the wordless hello, on the resident card.
//
// The bar sits above the stitches: one tap, no words, no
// form. A resident in this browser waves as themselves and
// their wave carries their @name when they hold one; a guest
// waves with no name at all. The server holds the real rule
// (one wave per person per home per day); the browser keeps
// a per home hint so the button can settle into its waved
// state when the visitor comes back the same day.
//
// The owner news line lives here too: when the owner opens
// their own home, a quiet line says what landed since their
// last visit, counted by the register. The last visit lives
// in localStorage, one stamp per home, and moves forward
// each time the owner looks. No news, no line.

const DAY_MS = 24 * 3600 * 1000;

function wavedKey(plotId) {
  return `fv-waved-${plotId}`;
}
function seenKey(plotId) {
  return `fv-seen-${plotId}`;
}

function readStamp(key) {
  try {
    const raw = window.localStorage.getItem(key);
    const t = raw ? new Date(raw).getTime() : NaN;
    return Number.isFinite(t) ? t : null;
  } catch {
    return null;
  }
}

function writeStamp(key, t) {
  try {
    window.localStorage.setItem(key, new Date(t).toISOString());
  } catch {
    // A browser that will not keep it just waves fresh next time.
  }
}

// Who waved lately, in one short line: "@myles waved", or
// "@myles and @sam waved", or a small crowd of three.
export function waversLine(handles) {
  const list = (Array.isArray(handles) ? handles : []).filter(Boolean).slice(0, 3);
  if (!list.length) return "";
  const names = list.map((h) => `@${h}`);
  if (names.length === 1) return `${names[0]} waved`;
  if (names.length === 2) return `${names[0]} and ${names[1]} waved`;
  return `${names[0]}, ${names[1]} and ${names[2]} waved`;
}

export function useWaves(plotId) {
  const [counts, setCounts] = useState({ total: 0, week: 0, recentWavers: [] });
  const [waved, setWaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!plotId) return;
    try {
      const res = await fetch(`/api/waves?plotId=${encodeURIComponent(plotId)}`);
      if (!res.ok) return;
      const data = await res.json();
      setCounts({
        total: typeof data?.total === "number" ? data.total : 0,
        week: typeof data?.week === "number" ? data.week : 0,
        recentWavers: Array.isArray(data?.recentWavers) ? data.recentWavers : [],
      });
    } catch {
      // No wave counts is a fine village too.
    }
  }, [plotId]);

  useEffect(() => {
    reload();
    const t = readStamp(wavedKey(plotId));
    setWaved(t !== null && Date.now() - t < DAY_MS);
  }, [plotId, reload]);

  const wave = useCallback(
    async (email) => {
      if (busy || waved) return;
      setBusy(true);
      try {
        const res = await fetch("/api/waves", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plotId, email: email || undefined }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return { ok: false, error: data?.error || "That wave did not land. Try again in a moment." };
        }
        setCounts({
          total: typeof data?.total === "number" ? data.total : counts.total,
          week: typeof data?.week === "number" ? data.week : counts.week,
          recentWavers: Array.isArray(data?.recentWavers) ? data.recentWavers : counts.recentWavers,
        });
        setWaved(true);
        writeStamp(wavedKey(plotId), Date.now());
        return { ok: true, already: Boolean(data?.already) };
      } catch {
        return { ok: false, error: "That wave did not land. Try again in a moment." };
      } finally {
        setBusy(false);
      }
    },
    [busy, waved, plotId, counts]
  );

  return { counts, waved, busy, wave };
}

export function WavesBar({ plot, waves, email = "" }) {
  const { counts, waved, busy, wave } = waves;
  const [error, setError] = useState("");

  const tap = async () => {
    setError("");
    const out = await wave(email);
    if (out && !out.ok) setError(out.error);
  };

  const line = waversLine(counts.recentWavers);

  return (
    <div className="wavesBar">
      <button
        type="button"
        className={waved ? "waveBtn waveBtnDone" : "waveBtn"}
        onClick={tap}
        disabled={busy || waved}
      >
        {waved ? "Waved" : busy ? "Waving..." : "Wave hello"}
      </button>
      <div className="wavesMeta">
        {/* The public counter: every wave this home has ever
            had, in plain words, once there is at least one.
            Below one, nothing shows, so no home wears a zero. */}
        {counts.total ? (
          <span>
            {counts.total} {counts.total === 1 ? "wave" : "waves"}
          </span>
        ) : null}
        {line ? <span className="wavesWho">{line}</span> : null}
        {error ? <span className="wavesError">{error}</span> : null}
      </div>
    </div>
  );
}

// The owner's quiet news: what landed on this home since the
// last time the owner stood here. The stamp is read once,
// the counts are asked for, and the stamp moves to this
// visit whether or not there was news, so the same stitch
// is never announced twice. A first visit sets the stamp
// and says nothing.
export function OwnerNewsLine({ plot }) {
  const [line, setLine] = useState("");
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current || !plot?.id) return;
    asked.current = true;
    const last = readStamp(seenKey(plot.id));
    const now = Date.now();
    if (last === null) {
      writeStamp(seenKey(plot.id), now);
      return;
    }
    (async () => {
      try {
        const since = new Date(last).toISOString();
        const res = await fetch(
          `/api/waves?plotId=${encodeURIComponent(plot.id)}&since=${encodeURIComponent(since)}`
        );
        if (res.ok) {
          const data = await res.json();
          const sc = data?.sinceCounts;
          if (sc) {
            const text = newsLine({ stitches: sc.stitches, waves: sc.waves });
            if (text) setLine(text);
          }
        }
      } catch {
        // Quiet news can stay quiet.
      } finally {
        writeStamp(seenKey(plot.id), now);
      }
    })();
  }, [plot]);

  if (!line) return null;
  return <p className="ownerNewsLine">{line}</p>;
}

// The return landing's news: the same seen stamp and the
// same register counts as the owner's news line above, read
// a little deeper. The line always lands once the page's
// stitches have loaded: with news, the counts plus the
// newest stitch's first words; with none, the quiet line,
// "All quiet on your street." A first visit sets the stamp
// and is quiet by definition. The counts come from the
// register (the waves route's since counts, which count
// stitches server side); if that read fails, the stitches
// are counted from the notes the page itself loaded, so the
// owner still hears what landed on their door.
export function OwnerLandingNews({ plot, notes = [], notesLoaded = false }) {
  const [line, setLine] = useState("");
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current || !plot?.id || !notesLoaded) return;
    asked.current = true;
    const last = readStamp(seenKey(plot.id));
    const now = Date.now();
    if (last === null) {
      writeStamp(seenKey(plot.id), now);
      setLine(ownerNewsText({}));
      return;
    }
    const newest = newestStitchSince(notes, last);
    (async () => {
      let counts = null;
      try {
        const since = new Date(last).toISOString();
        const res = await fetch(
          `/api/waves?plotId=${encodeURIComponent(plot.id)}&since=${encodeURIComponent(since)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.sinceCounts) counts = data.sinceCounts;
        }
      } catch {
        // The page's own notes carry the stitch half below.
      }
      if (counts) {
        setLine(
          ownerNewsText({ stitches: counts.stitches, waves: counts.waves, newestStitch: newest })
        );
      } else {
        setLine(
          ownerNewsText({
            stitches: countStitchesSince(notes, last),
            waves: 0,
            newestStitch: newest,
          })
        );
      }
      writeStamp(seenKey(plot.id), now);
    })();
  }, [plot, notes, notesLoaded]);

  if (!line) return null;
  return <p className="ownerNewsLine">{line}</p>;
}
