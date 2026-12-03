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
    "Likeness by caricature: keep the person's signature features recognizable, their glasses if they wear them, their beard if they have one, their hair shape and hair color.",
    "Warm golden light, plain soft backdrop, no text, no logos, no brands, family friendly.",
    "This is a puppet, not a portrait: no photoreal face, no lifelike portrait likeness, no realistic skin, no detailed eyes.",
  ];
  if (spec.outfit) parts.push(`Wearing: ${spec.outfit}.`);
  if (spec.prop) parts.push(`Holding or standing with one signature prop: ${spec.prop}.`);
  if (spec.pose) parts.push(`Pose: ${spec.pose}.`);
  if (spec.hair) parts.push(`Hair style: ${spec.hair}.`);
  if (spec.hairColour) parts.push(`Hair color: ${spec.hairColour}.`);
  if (spec.felt) parts.push(`Felt color: ${spec.felt}.`);
  if (spec.freeText) parts.push(`Personality note from the resident, for flavor only: ${spec.freeText}.`);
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

// ----------------------------------------------------------------
// Your own house: a resident's photo of a house they love, felted.
//
// The same edits call as the puppets, with a house spec instead
// of a person spec. The bar is the wool standard, the same one
// the house style bar (house-style-bar.png) sets: the house in
// the photo stays itself, its shape, roofline, and colors
// recognizable, re-made as a needle-felted wool model, a small
// handmade diorama standing on its own patch of felted ground.
// Prompt v1 asked for felt as a material swap and got back a
// flat, almost photographic applique on a cream card; v2 asks
// for the diorama itself: sculpted wool forms, stitched seams,
// the moss ground patch under the house. Nothing identifying
// rides along: the prompt drops people, readable text, house
// numbers, license plates, and street signs, and the resident's
// own proof approval is the second gate, the same discipline
// as the puppets. Failures are returned, never thrown, so the
// caller records them on the house render row.

export function buildHouseRenderPrompt() {
  return [
    "Turn the house in this photo into a needle-felted wool model of that same house, a handmade felt diorama photographed like a real crafted object.",
    "Keep the house itself recognizable: the same shape, the same roofline, the same colors, the same windows and door in the same places. Only the material and the making change: every surface rebuilt from wool, with visible felt texture and stitched seams, soft sculpted forms a little plump at the edges, like a small model a person needle felted by hand.",
    "The house stands on its own patch of felted ground: a moss green felt base under the house, soft and a little uneven, with tiny felt flowers at its edge. Behind the house, a plain soft cream backdrop and nothing else in the picture, seen straight on from the front, warm golden light.",
    "No people, no animals, no readable text of any kind, no house numbers, no license plates, no street signs, no logos, no brands. Family friendly.",
  ].join(" ");
}

// Returns { ok: true, resultData } with resultData as a base64
// data URL, or { ok: false, error }. Never throws.
export async function generateHouse({ photoData }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, error: "OPENAI_API_KEY is not set." };
  const photo = parsePhotoData(photoData);
  if (!photo) return { ok: false, error: "The stored photo could not be read as an image." };

  const form = new FormData();
  form.append("model", IMAGE_MODEL);
  form.append("image", new Blob([photo.buffer], { type: photo.mime }), `photo.${photo.ext}`);
  form.append("prompt", buildHouseRenderPrompt());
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
    return { ok: false, error: `Image provider refused the house: ${detail}` };
  }
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) return { ok: false, error: "Image provider answered without an image." };
  return { ok: true, resultData: `data:image/png;base64,${b64}` };
}

// ----------------------------------------------------------------
// Crew Shots: several finished puppets, one group portrait.
//
// The compose takes the members' finished puppet images (the
// very pictures their home pages wear) into one images/edits
// call and asks for the crew standing together on a Feltville
// street. The style bar is the single puppet bar, widened to a
// group: each puppet keeps its own look, outfit, and prop, the
// world is felt, and there is no text anywhere in the picture.
// Same contract as generatePuppet: failures are returned,
// never thrown, so the caller records them on the order row
// and the workshop queue picks the order up by hand.

export function buildCrewPrompt(memberCount) {
  const n = Number.isInteger(memberCount) && memberCount > 0 ? memberCount : 2;
  return [
    `Take these ${n} handmade felt puppets and photograph them together as one group portrait, standing side by side on a cozy felt village street in Feltville.`,
    "Every puppet keeps its own look exactly: the same face, hair, felt colors, outfit, and the one signature prop it holds or stands with. Nobody trades clothes, faces, or props with a neighbor.",
    "Full bodies, oversized heads about half of each puppet's total height, simple smooth felt faces with stitched mouth seams, needle felted fiber texture in the hair and clothes. The street, the houses, the fence, and the trees are all handmade felt too, stitched and soft.",
    "Warm golden light, family friendly, photographed like real crafted objects on a set.",
    "No text, no words, no signs with writing, no logos, no brands. This is a portrait of puppets, not people: no photoreal faces, no lifelike skin, no realistic eyes.",
  ].join(" ");
}

// A member image arrives as the claim wears it: usually a
// base64 data URL (the v1 register carries the render inline),
// sometimes a plain URL (a result_url the workshop set). Both
// become bytes here; anything else is unreadable and reported.
async function parsePuppetImage(image) {
  if (typeof image !== "string" || !image) return null;
  const inline = parsePhotoData(image);
  if (inline) return inline;
  if (/^https?:\/\//i.test(image)) {
    try {
      const res = await fetch(image, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      const mime = (res.headers.get("content-type") || "image/png").split(";")[0].trim();
      if (!mime.startsWith("image/")) return null;
      const buffer = Buffer.from(await res.arrayBuffer());
      const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
      return { mime, ext, buffer };
    } catch {
      return null;
    }
  }
  return null;
}

// puppetImages: the members' finished puppet images, in crew
// order. Returns { ok: true, resultData } or { ok: false,
// error }, never throws.
export async function generateCrewShot({ puppetImages } = {}) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, error: "OPENAI_API_KEY is not set." };
  const list = Array.isArray(puppetImages) ? puppetImages.filter(Boolean) : [];
  if (list.length < 2) return { ok: false, error: "A Crew Shot needs at least two finished puppets." };

  const images = [];
  for (const image of list) {
    const parsed = await parsePuppetImage(image);
    if (!parsed) return { ok: false, error: "One of the finished puppets could not be read as an image." };
    images.push(parsed);
  }

  const form = new FormData();
  form.append("model", IMAGE_MODEL);
  images.forEach((img, i) => {
    form.append("image[]", new Blob([img.buffer], { type: img.mime }), `puppet-${i + 1}.${img.ext}`);
  });
  form.append("prompt", buildCrewPrompt(images.length));
  form.append("quality", "medium");
  form.append("size", "1536x1024");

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
    return { ok: false, error: `Image provider refused the Crew Shot: ${detail}` };
  }
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) return { ok: false, error: "Image provider answered without an image." };
  return { ok: true, resultData: `data:image/png;base64,${b64}` };
}
