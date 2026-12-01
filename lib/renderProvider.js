// The automated render provider: OpenAI Images, server side only.
//
// The image API is the primary path from day one. When
// OPENAI_API_KEY is set, a render generates here: the resident's
// photo goes to the Images edits endpoint (gpt-image-2) with a
// prompt assembled from their spec and the Feltville style bar, and
// the result comes back as base64. When the key is unset, or the
// call fails, generation simply does not happen: the render stays
// queued and the concierge fallback (a person working the queue
// through the admin endpoints) picks it up. Failures are returned,
// never thrown, so the caller can record them on the render row.
//
// The style bar lives in this prompt, not in a person's head: that
// is what makes the QA pass a standard instead of a bottleneck. The
// binding gate after generation is the resident's own approval.

const EDITS_URL = "https://api.openai.com/v1/images/edits";
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";

export const providerConfigured = Boolean(process.env.OPENAI_API_KEY);

export function buildRenderPrompt(spec = {}) {
  const parts = [
    "Turn the person in this photo into a handmade felt puppet, photographed like a real crafted object.",
    "The face is a puppet face, built from simple smooth felt shapes: smooth felt skin with no pores, no wrinkles, and no lifelike skin texture or facial detail. The features are slightly oversized and simplified, in a warm caricature register: eyes that are simple and warm, felt or bead like, with no realistic iris detail; a nose shaped from one simple piece of felt; and a mouth that is a clear, visible stitched seam.",
    "Needle felted fiber texture shows in the hair, the beard, the clothes and the body. An oversized head about half of the puppet's total height, full body, standing pose.",
    "Likeness by caricature: keep the person's signature features recognisable, their glasses if they wear them, their beard if they have one, their hair shape and hair colour.",
    "Warm golden light, plain soft backdrop, no text, no logos, no brands, family friendly.",
    "This is a puppet, not a portrait: no photoreal face, no lifelike portrait likeness, no realistic skin, no detailed eyes.",
  ];
  if (spec.outfit) parts.push(`Wearing: ${spec.outfit}.`);
  if (spec.prop) parts.push(`Holding or standing with one signature prop: ${spec.prop}.`);
  if (spec.pose) parts.push(`Pose: ${spec.pose}.`);
  if (spec.hair) parts.push(`Hair style: ${spec.hair}.`);
  if (spec.hairColour) parts.push(`Hair colour: ${spec.hairColour}.`);
  if (spec.felt) parts.push(`Felt colour: ${spec.felt}.`);
  if (spec.freeText) parts.push(`Personality note from the resident, for flavour only: ${spec.freeText}.`);
  return parts.join(" ");
}

function parsePhotoData(photoData) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(String(photoData || ""));
  if (!match) return null;
  const mime = match[1];
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return { mime, ext, buffer: Buffer.from(match[2], "base64") };
}

// Returns { ok: true, resultData } with resultData as a base64 data
// URL, or { ok: false, error } with a plain description of what went
// wrong. Never throws.
export async function generatePuppet({ photoData, spec }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, error: "OPENAI_API_KEY is not set." };
  const photo = parsePhotoData(photoData);
  if (!photo) return { ok: false, error: "The stored photo could not be read as an image." };

  const form = new FormData();
  form.append("model", IMAGE_MODEL);
  form.append("image", new Blob([photo.buffer], { type: photo.mime }), `photo.${photo.ext}`);
  form.append("prompt", buildRenderPrompt(spec || {}));
  form.append("quality", "medium");
  form.append("size", "1024x1024");

  let res;
  try {
    res = await fetch(EDITS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(55_000),
    });
  } catch (err) {
    return { ok: false, error: `Image provider call failed: ${err?.message || "network error"}` };
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    // A non JSON error body still gets a plain report below.
  }
  if (!res.ok) {
    const detail = json?.error?.message || `HTTP ${res.status}`;
    return { ok: false, error: `Image provider refused the render: ${detail}` };
  }
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) return { ok: false, error: "Image provider answered without an image." };
  return { ok: true, resultData: `data:image/png;base64,${b64}` };
}
