"use client";

import { useEffect, useState } from "react";
import {
  FELT_COLORS,
  HAIR_STYLES,
  HAIR_COLORS,
  OUTFITS,
  PROPS,
  POSES,
  publishedTextIssue,
  SIGN_PAINTER_COPY,
  cleanEmbedUrl,
  isBlockedLinkDomain,
  labelFromUrl,
  MAX_LINKS,
  BASIC_LINK_LIMIT,
} from "../lib/village";
import { claimLevel, BIO_MAX } from "../lib/settle";
import { SIGN_WALL } from "../lib/signKind";
import { loadSessionEmail, saveSessionEmail } from "../lib/sessionEmail";
import { HOUSE_OPTIONS, dealtHouseVariant } from "../lib/houseVariant";
import { ChipRow } from "./Builder";
import HandlePicker from "./HandlePicker";
import HouseRenderPanel from "./HouseRenderPanel";
import MainHomePanel from "./MainHomePanel";

// One row of house colors: a felt dot in the color and its
// plain name, the dress up chips' shape with names a person
// would say out loud.
function HouseSwatches({ label, options, value, onPick }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <span className="chipLabel">{label}</span>
      <div className="chipSet">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            className={value === o.key ? "chip chipActive" : "chip"}
            aria-pressed={value === o.key}
            onClick={() => onPick(o.key)}
          >
            <span className="houseSwatch" style={{ background: o.color }} aria-hidden="true" />
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

// Settling in: the inside of the home, after the claim.
//
// The flip moved the sign, the links, the song or video card, and
// the dress up out of the builder. They live here now, on the
// resident's own home card, behind the same gate as the Stitches
// door: the claim email. The level rules are the claim's own,
// read off its stored tier price by claimLevel in lib/settle.js
// and enforced again on the server by /api/claims/settle; this
// panel only shapes what the resident sees. The handle picker
// sits at the top: the name on the door is the first thing a new
// resident reaches for.

export default function SettleIn({ resident, plot, emailHint = "", ownEmailField = true, onSaved, onDressUpSaved }) {
  const level = claimLevel({ tier_price: resident.tierPrice, giveaway: resident.giveaway });
  const [email, setEmail] = useState(emailHint || "");

  // The session email (lib/sessionEmail.js): when no hint
  // rides in, the email this browser already gave the app
  // fills the gate field, so the owner is not asked cold for
  // the email they claimed with an hour ago. Prefilled only;
  // the field stays theirs to edit, and the server still
  // checks it against the claim on every save.
  useEffect(() => {
    setEmail((prev) => prev || loadSessionEmail());
  }, []);
  // The page's one identity, arriving after the panel opens:
  // on the home page the Tend door's shared field at the top
  // feeds this panel, so a hint that lands (or changes) while
  // the panel stands is adopted as the gate email, and the
  // rooms inside the panel (the main home switch, the name
  // on the door, the house maker) follow it down.
  useEffect(() => {
    if (emailHint) setEmail(emailHint);
  }, [emailHint]);
  const [message, setMessage] = useState(resident.globalMessage || "");
  // The sign's kind (lib/signKind.js): an ask, a give, or no
  // kind, a plain message. It starts from the sign the home
  // already wears and saves beside the message, under the
  // sign's own gate, on the same one save button.
  const [signKind, setSignKind] = useState(resident.signKind || null);
  const [bio, setBio] = useState(resident.bio || "");
  const [links, setLinks] = useState(() => {
    const rows = (Array.isArray(resident.links) ? resident.links : []).map((l) => ({
      label: l.label || "",
      url: l.url || "",
      featured: Boolean(l.featured),
    }));
    // A home with no links yet opens with one empty row
    // showing, so the links part of this panel always looks
    // like what it is: fields for links. A blank row is
    // stripped by the save (cleanLinks), never stored.
    return rows.length ? rows : [{ label: "", url: "", featured: false }];
  });
  const [embedUrl, setEmbedUrl] = useState(resident.embedUrl || "");
  // The house picks start from what the home wears now: the
  // resident's saved picks where they made them, the dealt
  // variant everywhere else (lib/houseVariant.js), so the panel
  // opens on their own house, not a default.
  const dealtHouse = dealtHouseVariant(plot.id);
  const [house, setHouse] = useState(() => ({
    roof: resident.housePicks?.roof || dealtHouse?.roof || "",
    door: resident.housePicks?.door || dealtHouse?.door || "",
    garden: resident.housePicks?.garden || dealtHouse?.gardenStyle || "little",
  }));
  const setH = (patch) => setHouse((h) => ({ ...h, ...patch }));
  const [puppet, setPuppet] = useState({
    felt: resident.felt,
    hair: resident.hair,
    hairColor: resident.hairColor,
    outfit: resident.outfit,
    prop: resident.prop,
    pose: resident.pose,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Save confidence: the panel keeps a snapshot of the last
  // saved values (the opening values, until a save lands).
  // Anything in the room differing from the snapshot is an
  // unsaved change, and the one save button says so plainly:
  // "Save my home" while there is something to save, "Saved"
  // and still while there is not. The email is the gate, not
  // a value: changing it alone dirties nothing.
  const currentSnap = JSON.stringify({ message, signKind, bio, links, embedUrl, puppet, house });
  const [savedSnap, setSavedSnap] = useState(currentSnap);
  const [justSaved, setJustSaved] = useState(false);
  const dirty = currentSnap !== savedSnap;

  const messageIssue = publishedTextIssue(message);
  const bioIssue = publishedTextIssue(bio);
  const labelIssue = links.some((l) => publishedTextIssue(l.label || ""));
  const setP = (patch) => setPuppet((p) => ({ ...p, ...patch }));

  // The song or video field holds one embed from three
  // places: YouTube, Spotify, TikTok. Anything else typed
  // there is sorted in words, not just refused. A plain web
  // link is offered a move into the links above, where the
  // link rules meet it like any other link. A blocked domain
  // (adult, gambling) keeps the plain refusal, here and
  // there. Typed words that are not a link at all keep the
  // refusal too.
  const embedTyped = embedUrl.trim();
  let embedParsed = null;
  if (embedTyped && !cleanEmbedUrl(embedTyped)) {
    try {
      embedParsed = new URL(embedTyped);
    } catch {
      try {
        embedParsed = new URL(`https://${embedTyped}`);
      } catch {
        embedParsed = null;
      }
    }
    if (embedParsed && embedParsed.protocol !== "http:" && embedParsed.protocol !== "https:") {
      embedParsed = null;
    }
  }
  const embedBlocked = embedParsed ? isBlockedLinkDomain(embedParsed.hostname) : false;
  const embedIsWebLink = Boolean(embedParsed && embedParsed.hostname.includes(".") && !embedBlocked);
  const moveEmbedToLinks = () => {
    if (!embedParsed || links.length >= level.linkLimit) return;
    setLinks([...links, { label: labelFromUrl(embedParsed.toString()), url: embedTyped, featured: false }]);
    setEmbedUrl("");
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/claims/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: plot.id,
          email: email.trim().toLowerCase(),
          message,
          signKind,
          bio,
          links,
          embedUrl,
          puppet,
          house,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "That could not be saved. Try again in a moment.");
        return;
      }
      setSavedSnap(currentSnap);
      setJustSaved(true);
      saveSessionEmail(email);
      if (onDressUpSaved) onDressUpSaved(puppet);
      if (onSaved) onSaved();
    } catch {
      setError("That could not be saved. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settlePanel">
      <p className="workshopTitle">Settle in</p>
      <p className="placeholderNote">
        This is your home from the inside. Add your bio, your sign, your links, and your dress up here, any time.
      </p>
      {/* The gate field stands only where the page gives this
          panel no shared ask of its own (ownEmailField). On the
          home page the Tend door asks once at its top and this
          panel works off that answer, so no second field ever
          stands here. */}
      {ownEmailField && !emailHint ? (
        <label className="field">
          <span>The email you claimed with. No account, no password. Your email is just how we know it is you. It works everything in this room.</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            maxLength={80}
          />
        </label>
      ) : null}

      {/* MAIN HOME: only a resident with more than one home has
          a main home to name. The switch moves the flag, and
          the handle follows it (lib/mainHome.js). */}
      {resident.homeCount > 1 ? (
        <>
          <p className="settleHead">Your main home</p>
          <MainHomePanel
            plotId={plot.id}
            email={email}
            isMain={resident.isMain !== false}
            onChanged={() => onSaved && onSaved()}
          />
        </>
      ) : null}

      <p className="settleHead">Your name on the door</p>
      <HandlePicker email={email} currentHandle={resident.handle || null} onChanged={() => onSaved && onSaved()} />

      <p className="settleHead">Your sign</p>
      {level.signIncluded ? (
        <>
          {/* THE KIND: a sign is a plain message, or it is an
              ask (what you are looking for in the village) or
              a give (what you offer it). Asks and gives are how
              strangers find each other here; they gather on
              the board on the Village page. */}
          <div style={{ marginBottom: 10 }}>
            <span className="chipLabel">What kind of sign is it?</span>
            <div className="chipSet">
              <button
                type="button"
                className={signKind === null ? "chip chipActive" : "chip"}
                aria-pressed={signKind === null}
                onClick={() => setSignKind(null)}
              >
                Just a message
              </button>
              <button
                type="button"
                className={signKind === "ask" ? "chip chipActive" : "chip"}
                aria-pressed={signKind === "ask"}
                onClick={() => setSignKind("ask")}
              >
                An ask
              </button>
              <button
                type="button"
                className={signKind === "give" ? "chip chipActive" : "chip"}
                aria-pressed={signKind === "give"}
                onClick={() => setSignKind("give")}
              >
                A give
              </button>
            </div>
          </div>
          {/* THE WALL: the picks an ask or a give can be, in
              three groups. One wall serves both kinds; a pick
              fills the sign, and the sign stays yours to edit
              or replace with your own words. */}
          {signKind ? (
            <div style={{ marginBottom: 10 }}>
              <span className="chipLabel">
                {signKind === "ask"
                  ? "Pick what you are looking for, or write your own in the sign below."
                  : "Pick what you offer, or write your own in the sign below."}
              </span>
              {SIGN_WALL.map((g) => (
                <div key={g.group} style={{ marginBottom: 6 }}>
                  <span className="chipLabel">{g.group}</span>
                  <div className="chipSet">
                    {g.picks.map((pick) => (
                      <button
                        key={pick}
                        type="button"
                        className={message === pick ? "chip chipActive" : "chip"}
                        aria-pressed={message === pick}
                        onClick={() => setMessage(pick)}
                      >
                        {pick}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          <label className="field">
            <span>Your message to the world (about 90 characters). It hangs over your puppet, for the whole village.</span>
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Be kind, it travels."
              maxLength={90}
              className={messageIssue && !messageIssue.mild ? "fieldWarn" : undefined}
            />
            <span className="charCount">
              {message.length} / 90
              {messageIssue && !messageIssue.mild
                ? ` · ${SIGN_PAINTER_COPY}`
                : messageIssue
                  ? " · one mild word there will be starred by the sign painter"
                  : ""}
            </span>
          </label>
        </>
      ) : (
        <p className="gateNote">
          The sign comes with Make yourself at home. This home is not at that level, so the fence stays bare for
          now.
        </p>
      )}

      <p className="settleHead">Your bio</p>
      <label className="field">
        <span>Your bio. A line or two about you. It sits under your name on your home page.</span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="I mend fences, grow tomatoes, and wave at trains."
          maxLength={BIO_MAX}
          rows={3}
          className={bioIssue && !bioIssue.mild ? "fieldWarn" : undefined}
        />
        <span className="charCount">
          {bio.length} / {BIO_MAX}
          {bioIssue && !bioIssue.mild
            ? ` · ${SIGN_PAINTER_COPY}`
            : bioIssue
              ? " · one mild word there will be starred"
              : ""}
        </span>
      </label>

      {/* YOUR HOUSE: the colors of the house itself. Every home
          is dealt a house no other home in its zone wears
          (lib/houseVariant.js); these picks lay the resident's
          own roof, door, and garden over the deal. Free at every
          level: the house is earned by settling in, not bought.
          A Prestige home wears its own vignette, so it has no
          colors to pick and the panel stays away. */}
      {!plot.prestige ? (
        <>
          <p className="settleHead">Your house</p>
          <p className="echoNote">Pick the colors. It is your home.</p>
          <HouseSwatches
            label="Roof"
            options={HOUSE_OPTIONS.roof[plot.zoneId] || []}
            value={house.roof}
            onPick={(v) => setH({ roof: v })}
          />
          <HouseSwatches
            label="Door"
            options={HOUSE_OPTIONS.door[plot.zoneId] || []}
            value={house.door}
            onPick={(v) => setH({ door: v })}
          />
          <div style={{ marginBottom: 10 }}>
            <span className="chipLabel">Garden</span>
            <div className="chipSet">
              {HOUSE_OPTIONS.garden.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  className={house.garden === g.key ? "chip chipActive" : "chip"}
                  aria-pressed={house.garden === g.key}
                  onClick={() => setH({ garden: g.key })}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}

      {/* YOUR OWN HOUSE: the house maker (lib/houseRender.js).
          A resident at the $5 level can have a house they love
          felted from a photo and stood on this plot, ahead of
          the dealt house above. The panel runs its own gate
          against the server; Prestige homes keep their
          vignette and never see it, like the picks. */}
      {!plot.prestige ? (
        <>
          <p className="settleHead">Your own house</p>
          <HouseRenderPanel plot={plot} email={email} onSaved={() => onSaved && onSaved()} />
        </>
      ) : null}

      <p className="settleHead">Your links</p>
      {level.fullTier ? (
        <p className="echoNote">
          Your home is your page. Add up to {MAX_LINKS} links: your shop, your social pages, your other home on
          the web. Star one to hang it in your scene as your shop sign. Leave a label blank and we name it for you.
          instagram.com becomes Instagram.
        </p>
      ) : (
        <p className="echoNote">
          Your home is your page, with {BASIC_LINK_LIMIT} links on your door. Make yourself at home carries the
          full set: {MAX_LINKS} links, one shop sign in your scene, and a song or video card. Leave a label blank
          and we name it for you. instagram.com becomes Instagram.
        </p>
      )}
      {links.map((link, i) => (
        <div className="linkRow" key={i}>
          <input
            className={publishedTextIssue(link.label || "") ? "linkLabelInput fieldWarn" : "linkLabelInput"}
            value={link.label}
            onChange={(e) => setLinks(links.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))}
            placeholder="Label"
            maxLength={40}
            aria-label={`Link ${i + 1} label`}
          />
          <input
            className="linkUrlInput"
            value={link.url}
            onChange={(e) => setLinks(links.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))}
            onBlur={(e) => {
              if (!link.label.trim() && e.target.value.trim()) {
                const auto = labelFromUrl(e.target.value.trim());
                if (auto) setLinks(links.map((l, j) => (j === i ? { ...l, label: auto } : l)));
              }
            }}
            placeholder="https://your-link.example"
            inputMode="url"
            maxLength={500}
            aria-label={`Link ${i + 1} address`}
          />
          {level.fullTier ? (
            <button
              type="button"
              className={link.featured ? "starBtn starActive" : "starBtn"}
              aria-pressed={!!link.featured}
              title={link.featured ? "Featured link" : "Feature this link"}
              onClick={() =>
                setLinks(links.map((l, j) => ({ ...l, featured: j === i ? !l.featured : false })))
              }
            >
              {link.featured ? "★" : "☆"}
            </button>
          ) : null}
          <button type="button" className="textBtn" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      {labelIssue ? <p className="gateNote">{SIGN_PAINTER_COPY}</p> : null}
      {links.length < level.linkLimit ? (
        <button
          type="button"
          className="rerollBtn"
          onClick={() => setLinks([...links, { label: "", url: "", featured: false }])}
        >
          Add a link
        </button>
      ) : (
        <p className="gateNote">
          {level.fullTier
            ? `That is the full set of ${MAX_LINKS}. A short page beats a long one.`
            : `That is your ${BASIC_LINK_LIMIT} links. Make yourself at home carries ${MAX_LINKS}.`}
        </p>
      )}

      {/* YOUR SONG OR VIDEO: its own headed part, below the
          links and never confused with them. One embed from
          YouTube, Spotify, or TikTok. A plain web link typed
          here is offered a move up into the links instead of
          a flat no. */}
      <p className="settleHead">Your song or video</p>
      {level.fullTier ? (
        <>
          <label className="field">
            <span>One song or video for your home page (optional): a YouTube, Spotify, or TikTok link.</span>
            <input
              value={embedUrl}
              onChange={(e) => setEmbedUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              inputMode="url"
              maxLength={500}
            />
          </label>
          {embedTyped && !cleanEmbedUrl(embedTyped) ? (
            embedIsWebLink ? (
              <div>
                <p className="gateNote">That is a web link, not a song or video. Add it as one of your links instead?</p>
                {links.length < level.linkLimit ? (
                  <button type="button" className="rerollBtn" onClick={moveEmbedToLinks}>
                    Add it to my links
                  </button>
                ) : (
                  <p className="gateNote">Your links are full right now. Take one off and this can move up.</p>
                )}
              </div>
            ) : (
              <p className="gateNote">That link is not from YouTube, Spotify, or TikTok, so it cannot go on your home page.</p>
            )
          ) : null}
        </>
      ) : (
        <p className="gateNote">
          The song or video card comes with Make yourself at home: one YouTube, Spotify, or TikTok link, right on
          your home page.
        </p>
      )}

      <p className="settleHead">Dress up</p>
      <ChipRow label="Felt" options={FELT_COLORS} value={puppet.felt} onPick={(v) => setP({ felt: v })} swatch />
      <ChipRow label="Hair" options={HAIR_STYLES} value={puppet.hair} onPick={(v) => setP({ hair: v })} />
      <ChipRow label="Hair color" options={HAIR_COLORS} value={puppet.hairColor} onPick={(v) => setP({ hairColor: v })} swatch />
      <ChipRow label="Outfit" options={OUTFITS} value={puppet.outfit} onPick={(v) => setP({ outfit: v })} />
      <ChipRow label="One signature prop" options={PROPS} value={puppet.prop} onPick={(v) => setP({ prop: v })} />
      <ChipRow label="Pose" options={POSES} value={puppet.pose} onPick={(v) => setP({ pose: v })} />

      <div className="settleSaveRow">
        <button
          type="button"
          className="claimBtn"
          onClick={save}
          disabled={busy || !email.trim() || !dirty}
        >
          {busy ? "Saving..." : dirty ? "Save my home" : "Saved"}
        </button>
        {!email.trim() ? <span className="gateNote">Add your claim email above to save.</span> : null}
      </div>
      {justSaved && !dirty ? <p className="renderStatusNote">Saved. Your home shows it now.</p> : null}
      {error ? <p className="placeholderNote">{error}</p> : null}
    </div>
  );
}
