"use client";

import { FELT_COLORS, HAIR_STYLES, HAIR_COLORS, OUTFITS, PROPS, POSES, echoZoneFor, zoneById, hasBlockedWord } from "../lib/village";
import Puppet from "./Puppet";

// Preview gating, client side for now and structured so a server can
// enforce the same rules later against the resident record:
// - One free puppetize preview per email entered (draft.previewEmail
//   records the email that spent it, draft.previewsUsed counts spends).
// - Re-rolls: the first re-roll is free (FREE_REROLLS), every re-roll
//   beyond that requires the $5 tier (draft.tier === "full").
// - No download and no share card exist before a claim. The share card
//   is only rendered after claiming, in the deed area, on purpose.
const FREE_REROLLS = 1;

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

// The guided builder. Step 1 is a photo upload: we puppetize you.
// Free to use, nothing renders for real until a plot is claimed. The
// parts chips are adjustments after the photo, never a raw prompt box:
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

  const emailKey = (draft.email || "").trim().toLowerCase();
  const previewSpentHere = !!emailKey && draft.previewEmail === emailKey;
  const canPuppetize = draft.usePhoto && !!draft.photoUrl && !!emailKey && !previewSpentHere && !draft.puppetized;
  const doPuppetize = () => {
    if (!canPuppetize) return;
    set({ previewEmail: emailKey, previewsUsed: (draft.previewsUsed || 0) + 1, puppetized: true });
  };

  const rerollsUsed = draft.rerollsUsed || 0;
  const freeRerollsLeft = Math.max(0, FREE_REROLLS - rerollsUsed);
  const canReroll = draft.tier === "full" || freeRerollsLeft > 0;
  const doReroll = () => {
    if (!canReroll) return;
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    set({
      felt: pick(FELT_COLORS),
      hair: pick(HAIR_STYLES),
      hairColor: pick(HAIR_COLORS),
      outfit: pick(OUTFITS),
      prop: pick(PROPS),
      pose: pick(POSES),
      rerollsUsed: rerollsUsed + 1,
    });
  };

  const onPhoto = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    set({ photoUrl: URL.createObjectURL(file), photoName: file.name, puppetized: false });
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
        <h3>1. Upload your photo, we puppetize you</h3>
        {draft.usePhoto ? (
          <>
            <label className="field">
              <span>Your photo. A clear selfie works best, glasses, beard, big hair and all.</span>
              <input type="file" accept="image/*" onChange={onPhoto} />
            </label>
            {draft.photoUrl ? (
              <div className="previewBox">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={draft.photoUrl} alt="Your photo with a felt treatment, preview only" className="photoPreview" />
                <div>
                  <p className="previewCaption">
                    Your photo, shown with a warm felt treatment and a stitched frame so you can feel the direction. This
                    treatment is a preview, not the render. Your real puppet is rendered from this photo once, when you
                    claim your plot: proper felt, likeness by caricature and signature features, never a copy of your skin.
                  </p>
                  {draft.puppetized ? (
                    <p className="gateNote">
                      Preview puppetized for {draft.previewEmail}. The finished render happens once, at claim, and the
                      chips in step 3 dress it.
                    </p>
                  ) : previewSpentHere ? (
                    <p className="gateNote">This email has spent its free puppetize preview. The full render comes with your claim.</p>
                  ) : (
                    <>
                      <label className="field">
                        <span>Email for your free preview. It is also your resident identity, no password.</span>
                        <input
                          type="email"
                          value={draft.email}
                          onChange={(e) => set({ email: e.target.value })}
                          placeholder="you@example.com"
                          maxLength={80}
                        />
                      </label>
                      <button type="button" className="claimBtn" onClick={doPuppetize} disabled={!canPuppetize}>
                        Puppetize my preview
                      </button>
                      {!emailKey ? <p className="gateNote">Add your email to spend your one free puppetize preview.</p> : null}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <p className="echoNote">Your puppet starts as you. Upload a photo and we do the puppetizing.</p>
            )}
            <p className="gateNote">
              How the preview works: one free puppetize preview per email, the first re-roll is on us, and re-rolls beyond
              that come with the $5 tier. Nothing downloads and there is no share card until you claim a plot. A puppet
              needs somewhere to live first.
            </p>
            <button type="button" className="textBtn" onClick={() => set({ usePhoto: false })}>
              No photo? Build from parts instead
            </button>
          </>
        ) : (
          <>
            <p className="echoNote">
              Building from parts instead. No photo, no problem: the chips in step 3 are your face, your hair, your outfit,
              your prop. You can switch back any time.
            </p>
            <button type="button" className="textBtn" onClick={() => set({ usePhoto: true })}>
              Use a photo instead
            </button>
          </>
        )}
      </section>

      <section className="builderStep">
        <h3>2. Who is moving in?</h3>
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
        <h3>3. Adjust your puppet</h3>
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
          <div>
            <p className="previewCaption">
              {draft.name || "You"}, in a {draft.outfit}, holding a {draft.prop}. Likeness comes from caricature and signature
              features, the way the best felt portraits work. The final render happens once, when you claim your plot.
            </p>
            <button type="button" className="rerollBtn" onClick={doReroll} disabled={!canReroll}>
              {canReroll
                ? `Re-roll my puppet${draft.tier === "full" ? "" : ` (${freeRerollsLeft} free re-roll left)`}`
                : "More re-rolls come with the $5 tier"}
            </button>
            {canReroll && draft.tier !== "full" ? (
              <p className="gateNote">One free re-roll per builder. After that, re-rolls live in the $5 tier with the dress up kit.</p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="builderStep messageStep">
        <h3 className="messageHeadline">4. What&apos;s your global message?</h3>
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
            <span>Everything, plus the full dress up kit, extra re-rolls, and your sign with your global message.</span>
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
