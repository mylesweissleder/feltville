"use client";

import { FELT_COLORS, HAIR_STYLES, HAIR_COLORS, OUTFITS, PROPS, POSES, echoZoneFor, zoneById, hasBlockedWord } from "../lib/village";
import Puppet from "./Puppet";

function ChipRow({ label, options, value, onPick, swatch }) {
  return (
    <div className="chipRow">
      <span className="chipLabel">{label}</span>
      <div className="chipSet">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            className={value === opt ? "chip chipActive" : "chip"}
            onClick={() => onPick(opt)}
            style={swatch ? { background: opt, color: "transparent" } : undefined}
            aria-label={swatch ? opt : undefined}
          >
            {swatch ? "●" : opt}
          </button>
        ))}
      </div>
    </div>
  );
}

// The guided builder. Free to use, nothing renders for real until a
// plot is claimed. One free text line plus chips, never a raw prompt:
// the builder shows its translation before anything is final.
export default function Builder({ draft, onChange }) {
  const set = (patch) => onChange({ ...draft, ...patch });
  const echo = zoneById(echoZoneFor(draft.hometown));
  const blocked = hasBlockedWord(draft.globalMessage);
  const previewResident = {
    felt: draft.felt,
    hairColor: draft.hairColor,
    globalMessage: draft.tier === "full" ? draft.globalMessage : "",
  };

  const lineHint = (() => {
    const t = (draft.line || "").toLowerCase();
    if (t.includes("beach")) return "Translation: beach look. Sunglasses energy, holiday shirt, and we will point you at a Harbour plot. The beach itself comes from the land, not the puppet.";
    if (t.includes("spandex")) return "Translation: outfit slot. Bright felt spandex, family friendly, no notes.";
    if (t.trim()) return "Translation: noted as personality. It shapes outfit and prop picks, it never changes your face.";
    return "One line about you. Example: put me on the beach, or, wearing spandex.";
  })();

  return (
    <div className="builder">
      <section className="builderStep">
        <h3>1. Who is moving in?</h3>
        <label className="field">
          <span>Your name, as it goes in the Directory</span>
          <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Your name" maxLength={40} />
        </label>
        <label className="field">
          <span>Where are you from, or where do you live now?</span>
          <input value={draft.hometown} onChange={(e) => set({ hometown: e.target.value })} placeholder="Omaha, Lisbon, Block Island..." maxLength={60} />
        </label>
        {draft.hometown.trim() ? (
          <p className="echoNote">
            Your Feltville echo: <strong>{echo.name}</strong>. Your deed will read: From {draft.hometown}. Now living in Feltville.
            First person from {draft.hometown} to claim becomes its Founder here.
          </p>
        ) : null}
      </section>

      <section className="builderStep">
        <h3>2. Build your puppet</h3>
        <ChipRow label="Felt" options={FELT_COLORS} value={draft.felt} onPick={(v) => set({ felt: v })} swatch />
        <ChipRow label="Hair" options={HAIR_STYLES} value={draft.hair} onPick={(v) => set({ hair: v })} />
        <ChipRow label="Hair colour" options={HAIR_COLORS} value={draft.hairColor} onPick={(v) => set({ hairColor: v })} swatch />
        <ChipRow label="Outfit" options={OUTFITS} value={draft.outfit} onPick={(v) => set({ outfit: v })} />
        <ChipRow label="One signature prop" options={PROPS} value={draft.prop} onPick={(v) => set({ prop: v })} />
        <ChipRow label="Pose" options={POSES} value={draft.pose} onPick={(v) => set({ pose: v })} />
        <label className="field">
          <span>Say it in your words (optional, one line)</span>
          <input value={draft.line} onChange={(e) => set({ line: e.target.value })} placeholder="put me on the beach" maxLength={90} />
        </label>
        <p className="echoNote">{lineHint}</p>
        <div className="previewBox">
          <svg viewBox="-70 -110 140 150" className="previewSvg" aria-label="Your puppet preview">
            <Puppet resident={previewResident} x={0} y={20} s={1.15} showSign />
          </svg>
          <p className="previewCaption">
            {draft.name || "You"}, in a {draft.outfit}, holding a {draft.prop}. Likeness comes from caricature and signature
            features, the way the best felt portraits work. The final render happens once, when you claim your plot.
          </p>
        </div>
      </section>

      <section className="builderStep messageStep">
        <h3 className="messageHeadline">3. What&apos;s your global message?</h3>
        <p>
          The sign over your puppet is not an add on, it is half of who you are in Feltville. It renders over your puppet on
          the map at street level, it prints on your deed and your share card, and it sits under your name in the Directory
          for the whole world to read.
        </p>
        <div className="tierCards">
          <button type="button" className={draft.tier === "plot" ? "tierCard tierActive" : "tierCard"} onClick={() => set({ tier: "plot" })}>
            <strong>Plot only</strong>
            <span>Your puppet on your plot, name in the Directory. No sign.</span>
          </button>
          <button type="button" className={draft.tier === "full" ? "tierCard tierActive" : "tierCard"} onClick={() => set({ tier: "full" })}>
            <strong>The $5 tier</strong>
            <span>Everything, plus the full dress up kit and your sign with your global message.</span>
          </button>
        </div>
        {draft.tier === "full" ? (
          <label className="field">
            <span>Your message to the world (about 90 characters)</span>
            <input
              value={draft.globalMessage}
              onChange={(e) => set({ globalMessage: e.target.value })}
              placeholder="Be kind, it travels."
              maxLength={90}
            />
            <span className="charCount">{draft.globalMessage.length} / 90{blocked ? " · that wording will be softened by the sign painter" : ""}</span>
          </label>
        ) : (
          <p className="echoNote">Pick the $5 tier and the sign is yours to write on.</p>
        )}
      </section>
    </div>
  );
}
