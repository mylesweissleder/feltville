"use client";

import { FELT_COLORS, HAIR_STYLES, HAIR_COLORS, OUTFITS, PROPS, POSES, echoZoneFor, zoneById, publishedTextIssue, SIGN_PAINTER_COPY, cleanEmbedUrl, labelFromUrl, MAX_LINKS, BASIC_LINK_LIMIT } from "../lib/village";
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
// The uploaded photo also gets captured as a data URL the workshop
// can receive. Big phone photos are shrunk on a canvas first (longest
// side 1024, JPEG) so they land well under the workshop size cap. If
// anything about that fails, the raw file read is the fallback.
function capturePhotoData(file, done) {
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

export default function Builder({ draft, onChange, linkTierFull, onSendPhoto, photoSend }) {
  const set = (patch) => onChange({ ...draft, ...patch });
  // Link features ride the tiers: the full set (MAX_LINKS links, one
  // featured, the media card) comes with the $5 tier, which the parent
  // computes from the chosen tier and the selected plot's price. The
  // basic set is BASIC_LINK_LIMIT plain links.
  const fullLinks = linkTierFull !== undefined ? linkTierFull : draft.tier === "full";
  const linkLimit = fullLinks ? MAX_LINKS : BASIC_LINK_LIMIT;
  const echo = zoneById(echoZoneFor(draft.hometown));
  // Published text filter, mirrored client side so the field is
  // highlighted here long before the server has to refuse it. The
  // server enforces the same rules on every public field.
  const messageIssue = publishedTextIssue(draft.globalMessage);
  const nameIssue = publishedTextIssue(draft.name);
  const hometownIssue = publishedTextIssue(draft.hometown);
  const lineIssue = publishedTextIssue(draft.line);
  const labelIssue = (draft.links || []).some((l) => publishedTextIssue(l.label || ""));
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
    set({ photoUrl: URL.createObjectURL(file), photoName: file.name, photoData: "", puppetized: false });
    capturePhotoData(file, (dataUrl) => {
      onChange((current) => ({ ...(current || draft), photoData: dataUrl }));
    });
  };

  const lineHint = (() => {
    const t = (draft.line || "").toLowerCase();
    if (t.includes("beach")) return "Translation: beach look. Sunglasses, a holiday shirt, and we will point you to a Harbour plot. The beach comes from the land, not the puppet.";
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
                    This is your photo with a warm felt look and a stitched frame, so you can feel the style. It is just
                    a preview. Your real puppet is made from this photo once, when you claim your plot. It will look like
                    you, in felt: your glasses, your beard, your big hair. Never a copy of your skin.
                  </p>
                  {draft.puppetized ? (
                    <p className="gateNote">
                      Preview made for {draft.previewEmail}. Your finished puppet is made once, when you claim. The
                      choices in step 3 dress it.
                    </p>
                  ) : previewSpentHere ? (
                    <p className="gateNote">This email has used its free preview. Your full puppet comes with your claim.</p>
                  ) : (
                    <>
                      <label className="field">
                        <span>Email for your free preview. It is also how Feltville knows you. No password.</span>
                        <input
                          type="email"
                          value={draft.email}
                          onChange={(e) => set({ email: e.target.value })}
                          placeholder="you@example.com"
                          maxLength={80}
                        />
                      </label>
                      <button type="button" className="claimBtn" onClick={doPuppetize} disabled={!canPuppetize}>
                        Get Felt Up!
                      </button>
                      {!emailKey ? <p className="gateNote">Add your email to use your one free preview.</p> : null}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <p className="echoNote">Your puppet starts as you. Upload a photo and we do the puppetizing.</p>
            )}
            <p className="gateNote">
              How the preview works: one free preview per email. Your first re-roll is free too. More re-rolls come with
              the $5 tier. You cannot download anything, and there is no share card, until you claim a plot. A puppet
              needs somewhere to live first.
            </p>
            {onSendPhoto && draft.photoUrl ? (
              <div className="workshopBox">
                <p className="workshopTitle">The puppet workshop</p>
                <p className="gateNote">
                  Send your photo in and we make your puppet in the Feltville style: real felt, a stitched seam, and the
                  things that make you you. Your glasses. Your beard. Your hair. Then the proof comes back to you.
                  Nothing moves in with your name on it until you say it feels like you.
                </p>
                {photoSend?.state === "queued" ? (
                  <p className="renderStatusNote">
                    Your puppet is being made. You approve the proof before your puppet moves in.
                  </p>
                ) : photoSend?.state === "proof_ready" ? (
                  <p className="renderStatusNote">
                    Your proof is ready. Find it on your plot card and approve it there, or ask for one change.
                  </p>
                ) : (
                  <>
                    <button
                      type="button"
                      className="claimBtn"
                      onClick={onSendPhoto}
                      disabled={photoSend?.state === "sending" || !draft.photoData || !emailKey}
                    >
                      {photoSend?.state === "sending" ? "Sending to the workshop..." : "Send my photo to be puppetized"}
                    </button>
                    {!draft.photoData ? (
                      <p className="gateNote">Your photo is still being prepared for the workshop. One moment.</p>
                    ) : !emailKey ? (
                      <p className="gateNote">Add your email above so your proof can find its way back to you.</p>
                    ) : null}
                    {photoSend?.state === "error" ? <p className="gateNote">{photoSend.message}</p> : null}
                  </>
                )}
              </div>
            ) : null}
            <button type="button" className="textBtn" onClick={() => set({ usePhoto: false })}>
              No photo? Build from parts instead
            </button>
          </>
        ) : (
          <>
            <p className="echoNote">
              Building from parts instead. No photo? No problem. The choices in step 3 become your face, your hair, your
              outfit, and your prop. You can switch back any time.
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
          <input value={draft.line} onChange={(e) => set({ line: e.target.value })} placeholder="put me on the beach" maxLength={90} className={lineIssue ? "fieldWarn" : undefined} />
          {lineIssue ? <span className="charCount">{SIGN_PAINTER_COPY}</span> : null}
        </label>
        <p className="echoNote">{lineHint}</p>
        <div className="previewBox">
          <svg viewBox="-70 -110 140 150" className="previewSvg" aria-label="Your puppet preview">
            <Puppet resident={previewResident} x={0} y={20} s={1.15} showSign />
          </svg>
          <div>
            <p className="previewCaption">
              {draft.name || "You"}, in a {draft.outfit}, holding a {draft.prop}. Your puppet looks like you the way a
              good felt portrait does: big features, clear and kind. Your final puppet is made once, when you claim
              your plot.
            </p>
            <button type="button" className="rerollBtn" onClick={doReroll} disabled={!canReroll}>
              {canReroll
                ? `Re-roll my puppet${draft.tier === "full" ? "" : ` (${freeRerollsLeft} free re-roll left)`}`
                : "More re-rolls come with the $5 tier"}
            </button>
            {canReroll && draft.tier !== "full" ? (
              <p className="gateNote">You get one free re-roll. After that, re-rolls come with the $5 tier and the dress up kit.</p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="builderStep messageStep">
        <h3 className="messageHeadline">4. What&apos;s your global message?</h3>
        <p>
          The sign over your puppet is half of who you are in Feltville. It shows over your puppet on the map when you
          zoom in close. It prints on your deed and your share card. It sits under your name in the Directory, for the
          whole world to read.
        </p>
        <div className="tierCards">
          <button type="button" className={draft.tier === "plot" ? "tierCard tierActive" : "tierCard"} onClick={() => set({ tier: "plot" })}>
            <strong>Plot only</strong>
            <span>Your puppet on your plot, name in the Directory, and up to {BASIC_LINK_LIMIT} links on your plot page. No sign.</span>
          </button>
          <button type="button" className={draft.tier === "full" ? "tierCard tierActive" : "tierCard"} onClick={() => set({ tier: "full" })}>
            <strong>The $5 tier</strong>
            <span>Everything, plus the full dress up kit, extra re-rolls, your sign with your global message, up to {MAX_LINKS} links with one featured, a media card, and a QR code on your deed.</span>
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
              className={messageIssue && !messageIssue.mild ? "fieldWarn" : undefined}
            />
            <span className="charCount">
              {draft.globalMessage.length} / 90
              {messageIssue && !messageIssue.mild
                ? ` · ${SIGN_PAINTER_COPY}`
                : messageIssue
                  ? " · one mild word there will be starred by the sign painter"
                  : ""}
            </span>
          </label>
        ) : (
          <p className="echoNote">Pick the $5 tier and the sign is yours to write on.</p>
        )}
      </section>

      <section className="builderStep">
        <h3>5. Your links</h3>
        {fullLinks ? (
          <p className="echoNote">
            Your plot is your page. Add up to {MAX_LINKS} links and every visitor sees them: your shop, your social
            pages, your other home on the web. Star one link to make it the big button at the top of your page. If you
            paste a link and leave the label blank, we name it for you. So instagram.com becomes Instagram.
          </p>
        ) : (
          <p className="echoNote">
            Your plot is your page. Every claimed plot can carry up to {BASIC_LINK_LIMIT} links. The full set comes
            with the $5 tier. It is a one time upgrade, never a subscription: up to {MAX_LINKS} links, one big button
            link, a media card, and a QR code on your deed. If you paste a link and leave the label blank, we name it
            for you. So instagram.com becomes Instagram.
          </p>
        )}
        {(draft.links || []).map((link, i) => (
          <div className="linkRow" key={i}>
            <input
              className={publishedTextIssue(link.label || "") ? "linkLabelInput fieldWarn" : "linkLabelInput"}
              value={link.label}
              onChange={(e) =>
                set({ links: draft.links.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)) })
              }
              placeholder="Label"
              maxLength={40}
              aria-label={`Link ${i + 1} label`}
            />
            <input
              className="linkUrlInput"
              value={link.url}
              onChange={(e) =>
                set({ links: draft.links.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)) })
              }
              onBlur={(e) => {
                if (!link.label.trim() && e.target.value.trim()) {
                  const auto = labelFromUrl(e.target.value.trim());
                  if (auto) {
                    set({ links: draft.links.map((l, j) => (j === i ? { ...l, label: auto } : l)) });
                  }
                }
              }}
              placeholder="https://your-link.example"
              inputMode="url"
              maxLength={500}
              aria-label={`Link ${i + 1} address`}
            />
            {fullLinks ? (
              <button
                type="button"
                className={link.featured ? "starBtn starActive" : "starBtn"}
                aria-pressed={!!link.featured}
                title={link.featured ? "Featured link" : "Feature this link"}
                onClick={() =>
                  set({
                    links: draft.links.map((l, j) => ({ ...l, featured: j === i ? !l.featured : false })),
                  })
                }
              >
                {link.featured ? "★" : "☆"}
              </button>
            ) : null}
            <button
              type="button"
              className="textBtn"
              onClick={() => set({ links: draft.links.filter((_, j) => j !== i) })}
            >
              Remove
            </button>
          </div>
        ))}
        {labelIssue ? <p className="gateNote">{SIGN_PAINTER_COPY}</p> : null}
        {(draft.links || []).length < linkLimit ? (
          <button
            type="button"
            className="textBtn"
            onClick={() => set({ links: [...(draft.links || []), { label: "", url: "" }] })}
          >
            Add a link
          </button>
        ) : (
          <p className="gateNote">
            {fullLinks
              ? `That is the full set of ${MAX_LINKS}. A short page beats a long one.`
              : `That is the basic set of ${BASIC_LINK_LIMIT}. The $5 tier carries up to ${MAX_LINKS}.`}
          </p>
        )}
        {fullLinks ? (
          <>
            <label className="field">
              <span>One song or video for your plot page (optional). A YouTube, Spotify, or TikTok link, shown as a clean media card.</span>
              <input
                value={draft.embedUrl || ""}
                onChange={(e) => set({ embedUrl: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=..."
                inputMode="url"
                maxLength={500}
              />
            </label>
            {draft.embedUrl && !cleanEmbedUrl(draft.embedUrl) ? (
              <p className="gateNote">That link is not from YouTube, Spotify, or TikTok, so it cannot go on your plot page.</p>
            ) : null}
          </>
        ) : (
          <p className="gateNote">
            The media card comes with the $5 tier: one YouTube, Spotify, or TikTok link, shown right on your plot page.
          </p>
        )}
      </section>
    </div>
  );
}
