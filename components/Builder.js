"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FELT_COLORS, HAIR_STYLES, HAIR_COLORS, OUTFITS, PROPS, POSES, echoZoneFor, zoneById, publishedTextIssue, SIGN_PAINTER_COPY, BASIC_LINK_LIMIT, MAX_LINKS } from "../lib/village";
import { FACES } from "../lib/facesData";
import { BUILDER_YOU_IMG, BUILDER_FELT_IMG } from "../lib/heroImages";
import { matchFace } from "../lib/faceMatch";
import { revealKindFor } from "../lib/reveal";
import { proofFetchPath, publicProofOf, proofImageOf, proofViewState } from "../lib/proofView";
import { cleanSessionEmail, loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";
import ProofPanel from "./ProofPanel";

// Preview gating, client side for now and structured so a server can
// enforce the same rules later against the resident record:
// - Free workshop tries per email, capped by the server at three
//   a day (lib/renderCaps.js); this browser gate spends one in a
//   visit (draft.previewEmail records the email that spent it,
//   draft.previewsUsed counts spends). The spend is marked by
//   the workshop's one Make my puppet button, the only primary
//   button in that state: the email field sits right above it
//   in the workshop box, and the tap both marks the spend and
//   sends the photo to the workshop.
// - Redos of the parts look: the first two are free
//   (FREE_REROLLS), every redo beyond that requires the $5 tier
//   (draft.tier === "full"). A redo only restyles the stand-in
//   face; the workshop's remakes of the photo puppet are a
//   separate thing, and the copy names them apart.
// - No download and no share card exist before a claim. The share card
//   is only rendered after claiming, in the deed area, on purpose.
const FREE_REROLLS = 1;

export function ChipRow({ label, options, value, onPick, swatch }) {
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

// The guided builder, flipped. Desire first: a photo, the reveal,
// your name, a home. Everything that used to be steps here (the
// sign, the links, the dress up) is not gone, it moved: it waits
// inside the home, and the resident adds it after the claim, from
// their own home page. The claim succeeds with all of it unset.
//
// Step 1 is a photo upload: we puppetize you. The parts chips are
// the fallback for no photo, and the instant free path: a parts
// look is matched to a stand-in face at once, no workshop, no
// waiting. The uploaded
// photo also gets captured as a data URL the workshop can
// receive. Big phone photos are shrunk on a canvas first (longest
// side 1024, JPEG) so they land well under the workshop size cap.
// If anything about that fails, the raw file read is the fallback.
export function capturePhotoData(file, done) {
  const fallback = () => {
    const reader = new FileReader();
    reader.onload = () => done(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => done("");
    reader.readAsDataURL(file);
  };
  try {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        done(canvas.toDataURL("image/jpeg", 0.85));
      } catch {
        fallback();
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fallback();
    };
    img.src = url;
  } catch {
    fallback();
  }
}

// The doorbell list, offered once, right at the proof: while
// the founding giveaway is still in its before days, the
// puppet's maker can ask for the one email the list exists
// for, the morning doors open on December 7. The tap posts
// the render id and the proof's email to /api/giveaway/alert,
// which checks the two against the render's own row and
// checks the phase again server side; this block only shows
// while the app's giveaway state says "before", and a no is
// just never tapping. After a yes, the block is replaced by
// the one line that says they are on the list.
//
// The email is the session email (lib/sessionEmail.js): the
// proof's own email where the visit knows it, the email this
// browser already gave the app everywhere else. When one is
// known, the ask is the one tap it really is, with the email
// in small text beside the button and a quiet way to use a
// different one, which opens a field. When none is known,
// the block is what it always was: the button waits, dark,
// until an email exists somewhere it can read.
export function GiveawayDoorbell({ renderId, email }) {
  const [state, setState] = useState("ask");
  const [mail, setMail] = useState(email || "");
  const [editing, setEditing] = useState(false);

  // The proof's email, when the visit hands it down, fills an
  // untouched field; the session email this browser holds
  // fills whatever is still empty after that.
  useEffect(() => {
    if (email) setMail((prev) => prev || email);
  }, [email]);
  useEffect(() => {
    setMail((prev) => prev || loadSessionEmail());
  }, []);

  const em = cleanSessionEmail(mail);

  const sayYes = async () => {
    if (!renderId || !em || state === "busy" || state === "done") return;
    setState("busy");
    try {
      const res = await fetch("/api/giveaway/alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ renderId, email: em }),
      });
      if (!res.ok) throw new Error("doorbell refused");
      saveSessionEmail(em);
      setState("done");
    } catch {
      setState("error");
    }
  };

  if (state === "done") {
    return <p className="renderStatusNote">You are on the list. Watch your inbox on December 7.</p>;
  }
  if (em && !editing) {
    return (
      <div>
        <p className="workshopTitle">Doors open December 7.</p>
        <p className="gateNote">The first 100 homes are free. Tap yes and we email you the morning doors open.</p>
        <div className="emailTapRow">
          <button type="button" className="rerollBtn" onClick={sayYes} disabled={state === "busy"}>
            {state === "busy" ? "Adding you..." : "Email me on December 7"}
          </button>
          <span className="emailTapAs">as {em}</span>
          <button type="button" className="textBtn" onClick={() => setEditing(true)}>
            Use a different email
          </button>
        </div>
        {state === "error" ? <p className="gateNote">That did not save. Try again in a moment.</p> : null}
      </div>
    );
  }
  if (editing) {
    return (
      <div>
        <p className="workshopTitle">Doors open December 7.</p>
        <p className="gateNote">The first 100 homes are free. Tap yes and we email you the morning doors open.</p>
        <label className="field">
          <span>Your email</span>
          <input
            type="email"
            value={mail}
            onChange={(e) => setMail(e.target.value)}
            placeholder="you@example.com"
            maxLength={80}
          />
        </label>
        <button type="button" className="rerollBtn" onClick={sayYes} disabled={state === "busy" || !em}>
          {state === "busy" ? "Adding you..." : "Email me on December 7"}
        </button>
        {state === "error" ? <p className="gateNote">That did not save. Try again in a moment.</p> : null}
      </div>
    );
  }
  return (
    <div>
      <p className="workshopTitle">Doors open December 7.</p>
      <p className="gateNote">The first 100 homes are free. Tap yes and we email you the morning doors open.</p>
      <button type="button" className="rerollBtn" onClick={sayYes} disabled={state === "busy" || !em}>
        {state === "busy" ? "Adding you..." : "Email me on December 7"}
      </button>
      {state === "error" ? <p className="gateNote">That did not save. Try again in a moment.</p> : null}
    </div>
  );
}

// A preview render's proof, shown right in the workshop box
// where it was made. A puppet made before claiming has no home
// card yet, so the builder is where its proof lives. The proof
// is read in public (lib/proofView.js): the render id in the
// page address is enough to show the puppet, because the
// generated puppet is the picture that becomes the resident's
// public portrait, and the read never carries the original
// photo, the owner's email, or the spec. So the puppet shows
// first, before any email is typed. Acting on it is the gated
// part: the proof panel below carries the approve and one
// change controls, and those take the owner's email, checked
// by the approve route. It serves two arrivals: a puppet made
// in this visit, whose id rides in on photoSend, and a
// returning visitor whose proof ready letter linked here with
// the render id in the page address, in a new session, on any
// device: nothing here leans on state from the visit that made
// the puppet. A render id that names nothing fails soft:
// onMissing hands it back and the builder opens as normal.
function WorkshopProof({ renderId, email, giveawayPhase = null, onMissing }) {
  const [mail, setMail] = useState(email || "");
  const [proof, setProof] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const missingTold = useRef(false);
  const missingRef = useRef(onMissing);
  missingRef.current = onMissing;

  const tellMissing = useCallback(() => {
    if (missingTold.current) return;
    missingTold.current = true;
    if (missingRef.current) missingRef.current();
  }, []);

  const fetchProof = useCallback(async () => {
    const path = proofFetchPath(renderId);
    if (!path) {
      tellMissing();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(path);
      if (res.status === 404) {
        tellMissing();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.render) throw new Error("proof read failed");
      setProof(publicProofOf(data.render));
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setBusy(false);
    }
  }, [renderId, tellMissing]);

  useEffect(() => {
    fetchProof();
  }, [fetchProof]);

  // The builder's email, when this visit knows it, still seeds
  // the doorbell and the proof panel's own email field. The
  // session email this browser holds (lib/sessionEmail.js)
  // seeds whatever is still empty: a proof ready letter can
  // land in a fresh visit, and the email from the visit that
  // made the puppet is the one this proof wants.
  useEffect(() => {
    if (email) setMail(email);
  }, [email]);
  useEffect(() => {
    setMail((prev) => prev || loadSessionEmail());
  }, []);

  const view = proofViewState(proof);
  const img = proofImageOf(proof);

  if (view === "proof") {
    return (
      <div>
        <p className="renderStatusNote">
          Here is your proof. If it feels like you, claim your home and it moves in with you.
        </p>
        <ProofPanel
          renderId={renderId}
          proofUrl={img}
          emailHint={mail}
          emailLabel="The email you used for this puppet. No account, no password. Your email is just how we know it is you. It is how we know this proof is yours."
          onChanged={() => fetchProof()}
        />
        {giveawayPhase === "before" ? <GiveawayDoorbell renderId={renderId} email={mail} /> : null}
      </div>
    );
  }
  if (view === "approved") {
    return (
      <div>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="Your puppet proof" className="proofImg" />
        ) : null}
        <p className="renderStatusNote">
          You approved this proof. Claim your home and it moves in with you.
        </p>
        {giveawayPhase === "before" ? <GiveawayDoorbell renderId={renderId} email={mail} /> : null}
      </div>
    );
  }
  if (view === "live") {
    return (
      <div>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="Your puppet" className="proofImg" />
        ) : null}
        <p className="renderStatusNote">This puppet is finished and live.</p>
      </div>
    );
  }
  if (view === "waiting") {
    return (
      <div>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="Your puppet proof" className="proofImg" />
        ) : null}
        <p className="renderStatusNote">
          Your puppet is in the workshop. You approve the proof before your puppet moves in, and we email you
          when it is ready.
        </p>
        <button type="button" className="rerollBtn" onClick={() => fetchProof()} disabled={busy}>
          {busy ? "Checking..." : "Check for your proof"}
        </button>
      </div>
    );
  }
  if (loadError) {
    return (
      <div>
        <p className="gateNote">Your proof could not be fetched just now.</p>
        <button type="button" className="claimBtn" onClick={() => fetchProof()} disabled={busy}>
          {busy ? "Looking..." : "Try again"}
        </button>
      </div>
    );
  }
  return <p className="renderStatusNote">Looking up your puppet...</p>;
}

export default function Builder({ draft, onChange, onSendPhoto, photoSend, recoverRenderId, giveawayPhase = null }) {
  const set = (patch) => onChange({ ...draft, ...patch });
  const echo = zoneById(echoZoneFor(draft.hometown));
  // Published text filter, mirrored client side so a field is
  // highlighted here long before the server has to refuse it. The
  // server enforces the same rules on every public field.
  const nameIssue = publishedTextIssue(draft.name);
  const hometownIssue = publishedTextIssue(draft.hometown);
  const lineIssue = publishedTextIssue(draft.line);
  // What step 2 shows is decided by lib/reveal.js: on the
  // photo path, the visitor's own photo (the felt tint quick
  // look); on the parts path, a stand-in, the real felt face
  // from the village library that best matches the parts
  // picked so far (lib/faceMatch.js). The stand-in is a
  // rendition of the description, never the visitor's puppet,
  // and it never shows on the photo path.
  const revealKind = revealKindFor(draft);
  const standinIdx = matchFace({ felt: draft.felt, hair: draft.hair, hairColor: draft.hairColor });

  const emailKey = (draft.email || "").trim().toLowerCase();
  // The preview render this visitor can be shown a proof for:
  // one made in this visit (its id rides in on photoSend), or one
  // a proof ready letter pointed back at, its id carried in the
  // page address and handed down by the app. An id the register
  // does not know is set aside (deadRenderId) so a stale or
  // mistyped letter link fails soft into the normal builder.
  const [deadRenderId, setDeadRenderId] = useState(null);
  const activeRenderId = photoSend?.renderId || recoverRenderId || null;
  const liveRenderId = activeRenderId && activeRenderId !== deadRenderId ? activeRenderId : null;
  const previewSpentHere = !!emailKey && draft.previewEmail === emailKey;
  // The workshop's one primary action. The tap marks the free
  // try spend for this email (the bookkeeping the old second
  // "Get Felt Up!" button did on its own) and sends the photo
  // to the workshop in the same tap, so the visitor never has
  // to guess which button is the real one.
  const makePuppet = () => {
    if (!onSendPhoto || !draft.photoData || !emailKey) return;
    if (!previewSpentHere && !draft.puppetized) {
      set({ previewEmail: emailKey, previewsUsed: (draft.previewsUsed || 0) + 1, puppetized: true });
    }
    onSendPhoto();
  };

  // When a photo lands in the draft, bring step 2 into view:
  // the quick look and the workshop live there, and a visitor
  // who just picked a photo should not have to guess where to
  // look next. A reduced motion setting gets an instant jump
  // instead of the glide.
  const step2Ref = useRef(null);
  const seenPhotoRef = useRef("");
  useEffect(() => {
    const url = draft.photoUrl || "";
    const hadPhoto = !!seenPhotoRef.current;
    seenPhotoRef.current = url;
    if (!url || hadPhoto) return;
    const el = step2Ref.current;
    if (!el || typeof el.scrollIntoView !== "function") return;
    const reduce =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [draft.photoUrl]);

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
    set({ photoUrl: URL.createObjectURL(file), photoName: file.name, photoData: "", puppetized: false });
    capturePhotoData(file, (dataUrl) => {
      onChange((current) => ({ ...(current || draft), photoData: dataUrl }));
    });
  };

  const lineHint = (() => {
    const t = (draft.line || "").toLowerCase();
    if (t.includes("beach")) return "Translation: beach look. Sunglasses, a holiday shirt, and we will point you to a Harbor home. The beach comes from the land, not the puppet.";
    if (t.includes("spandex")) return "Translation: outfit pick. Bright felt spandex. Family friendly.";
    if (t.trim()) return "Translation: we read it as personality. It shapes your outfit and prop picks. It never changes your face.";
    return "One line about you. Example: put me on the beach, or, wearing spandex.";
  })();

  return (
    <div className="builder">
      <section className="builderStep">
        <h3>1. Get Felt Up!</h3>
        <p className="gateNote">Start with your photo. We puppetize you.</p>
        {draft.usePhoto ? (
          <>
            <p className="gateNote">Any clear photo of your face works. We build the body, the outfit, and the prop.</p>
            <p className="gateNote">Your photo becomes your real puppet here, free.</p>
            {/* A real before and after: the founder's own profile
                photo and the puppet the workshop made from it
                (render id 8). No stand-ins here; this is the true
                pair, so a first visitor sees the real trade. */}
            <div className="beforeAfter">
              <figure className="beforeAfterCard">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={BUILDER_YOU_IMG} alt="Myles, the founder, in his profile photo" />
                <figcaption>You</figcaption>
              </figure>
              <figure className="beforeAfterCard">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={BUILDER_FELT_IMG} alt="Myles as a felt puppet, denim jacket, coffee cup in hand" />
                <figcaption>Felt you</figcaption>
              </figure>
            </div>
            <label className="field">
              <span>Your photo. A clear selfie works best, glasses, beard, big hair and all.</span>
              <input type="file" accept="image/*" onChange={onPhoto} />
            </label>
            <p className="gateNote">
              Your photo goes to our puppet maker to make your puppet, and we keep it in our records so we can fix
              a puppet that comes out wrong. The full story is in our <a href="/privacy">Privacy Policy</a>.
            </p>
            <button type="button" className="textBtn" onClick={() => set({ usePhoto: false })}>
              No photo? Build from parts instead
            </button>
          </>
        ) : (
          <>
            <p className="echoNote">
              No photo? Build from parts. Pick your felt, your hair, your outfit, and your prop. You see the
              look right away, free, and you can change every bit of it after you move in.
            </p>
            <ChipRow label="Felt" options={FELT_COLORS} value={draft.felt} onPick={(v) => set({ felt: v })} swatch />
            <ChipRow label="Hair" options={HAIR_STYLES} value={draft.hair} onPick={(v) => set({ hair: v })} />
            <ChipRow label="Hair color" options={HAIR_COLORS} value={draft.hairColor} onPick={(v) => set({ hairColor: v })} swatch />
            <ChipRow label="Outfit" options={OUTFITS} value={draft.outfit} onPick={(v) => set({ outfit: v })} />
            <ChipRow label="One signature prop" options={PROPS} value={draft.prop} onPick={(v) => set({ prop: v })} />
            <ChipRow label="Pose" options={POSES} value={draft.pose} onPick={(v) => set({ pose: v })} />
            <button type="button" className="textBtn" onClick={() => set({ usePhoto: true })}>
              Use a photo instead
            </button>
          </>
        )}
      </section>

      <section className="builderStep" ref={step2Ref}>
        <h3>2. Look at you!</h3>
        {revealKind === "photo" ? (
          <div className="previewBox">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={draft.photoUrl} alt="Your photo with a felt tint, a quick look only" className="photoPreview" />
            <div>
              <p className="previewCaption">
                Your photo, with a felt tint. This is just a quick look, not your puppet. Your real puppet is
                made in the workshop below.
              </p>
            </div>
          </div>
        ) : revealKind === "standin" ? (
          <div className="previewBox">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={FACES[standinIdx]}
              alt="A felt face from the village, matched to the look you picked"
              className="standinFace"
            />
            <div>
              <p className="previewCaption">
                A stand-in face from the village, picked to match the look you chose: a {draft.outfit}, holding
                a {draft.prop}. It is not your face, just the look. Add a photo in step 1 and the workshop makes
                your real puppet from it.
              </p>
              <button type="button" className="rerollBtn" onClick={doReroll} disabled={!canReroll}>
                {canReroll
                  ? `Redo the look${draft.tier === "full" ? "" : ` (${freeRerollsLeft} free redo${freeRerollsLeft === 1 ? "" : "s"} left)`}`
                  : "More redos come with Make yourself at home ($5)"}
              </button>
              {canReroll && draft.tier !== "full" ? (
                <p className="gateNote">Your first two redos are free.</p>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="gateNote">Add your photo in step 1 and your quick look shows up here.</p>
        )}
        <label className="field">
          <span>Say it in your words (optional, one line)</span>
          <input value={draft.line} onChange={(e) => set({ line: e.target.value })} placeholder="put me on the beach" maxLength={90} className={lineIssue ? "fieldWarn" : undefined} />
          {lineIssue ? <span className="charCount">{SIGN_PAINTER_COPY}</span> : null}
        </label>
        <p className="echoNote">{lineHint}</p>
        <p className="gateNote">
          You can make up to three puppets a day, free. Built yours from parts? You can redo the look twice
          free; more redos come with Make yourself at home ($5). Downloads and share cards unlock once your
          puppet has a home. A puppet needs somewhere to live first.
        </p>
        {onSendPhoto && (draft.photoUrl || liveRenderId) ? (
          <div className="workshopBox">
            <p className="workshopTitle">The puppet workshop</p>
            <p className="gateNote">
              We make your puppet right here on this page, in felt. It keeps the things that make you you:
              your glasses, your beard, your hair. It takes about half a minute. Your proof shows up here, and we
              email you when it is ready. Nothing moves in until you say it feels like you.
            </p>
            {photoSend?.state === "sending" ? (
              <>
                <button type="button" className="claimBtn" disabled>
                  Making your puppet...
                </button>
                <p className="renderStatusNote">
                  The workshop is making your puppet. This takes about half a minute.
                </p>
              </>
            ) : liveRenderId ? (
              <WorkshopProof
                renderId={liveRenderId}
                email={draft.email}
                giveawayPhase={giveawayPhase}
                onMissing={() => setDeadRenderId(liveRenderId)}
              />
            ) : (
              <>
                <label className="field">
                  <span>Email for your free try. No account, no password. Your email is just how we know it is you. It is how we count your free daily tries, and how we reach you when your proof is ready.</span>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => set({ email: e.target.value })}
                    placeholder="you@example.com"
                    maxLength={80}
                  />
                </label>
                <button
                  type="button"
                  className="claimBtn"
                  onClick={makePuppet}
                  disabled={!draft.photoData || !emailKey}
                >
                  Make my puppet
                </button>
                {!draft.photoData ? (
                  <p className="gateNote">Your photo is still being prepared for the workshop. One moment.</p>
                ) : !emailKey ? (
                  <p className="gateNote">Add your email and the button turns on. We email you when your proof is ready.</p>
                ) : null}
                {photoSend?.state === "error" ? <p className="gateNote">{photoSend.message}</p> : null}
              </>
            )}
          </div>
        ) : null}
      </section>

      <section className="builderStep">
        <h3>3. Who is moving in?</h3>
        <label className="field">
          <span>Your name, as it goes in the Directory</span>
          <input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Your name" maxLength={40} className={nameIssue ? "fieldWarn" : undefined} />
          {nameIssue ? <span className="charCount">The village sign painter cannot paint that name. Try another way of writing it.</span> : null}
        </label>
        <label className="field">
          <span>Where are you from, or where do you live now?</span>
          <input value={draft.hometown} onChange={(e) => set({ hometown: e.target.value })} placeholder="Omaha, Lisbon, Block Island..." maxLength={60} className={hometownIssue ? "fieldWarn" : undefined} />
          {hometownIssue ? <span className="charCount">The village sign painter cannot paint that hometown. Try another way of writing it.</span> : null}
        </label>
        {draft.hometown.trim() ? (
          <p className="echoNote">
            Your Feltville echo: <strong>{echo.name}</strong>, the part of town your hometown sounds like. Its homes
            are on the map below. Your deed will read: From {draft.hometown}. Now living at your new address in
            Feltville. First person from {draft.hometown} to claim becomes its Founder here.
          </p>
        ) : null}
      </section>

      <section className="builderStep">
        <h3>4. Pick your home</h3>
        <p>Last choice before the map. You set everything up once you have moved in.</p>
        <div className="tierCards">
          <button type="button" className={draft.tier === "plot" ? "tierCard tierActive" : "tierCard"} onClick={() => set({ tier: "plot" })}>
            <span className="tierEyebrow">Entry level</span>
            <strong>Just the home</strong>
            <span>
              Your puppet on your home, your name in the Directory, and {BASIC_LINK_LIMIT} links on your door.
              No sign at this level. Homes at $5 and up carry the full set in their price.
            </span>
          </button>
          <button type="button" className={draft.tier === "full" ? "tierCard tierActive" : "tierCard"} onClick={() => set({ tier: "full" })}>
            <span className="tierEyebrow">The $5 level</span>
            <strong>Make yourself at home</strong>
            <span>
              Everything, plus your sign, the dress up kit, three remakes of your photo puppet if the proof is
              not right, {MAX_LINKS} links with one hung as a shop sign in your scene, a song or video card, a QR
              code on your deed, and your name on the door. On a home under $5, add $4 and the level is yours. On
              a $5 home and up, it is in the price.
            </span>
          </button>
        </div>
        <a href="#map" className="claimBtn">See the map and pick your home</a>
      </section>
    </div>
  );
}
