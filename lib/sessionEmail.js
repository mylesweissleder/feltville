// One session email for the whole app.
//
// The village asks for an email in a handful of places: the
// workshop's free try, the claim, a gift, settling in, a
// stitch, a Crew Shot. They are all the same ask, the email
// that says who you are here, and a visitor who answered it
// once should never be asked cold again. So the first valid
// email given anywhere is kept in this browser (localStorage,
// beside fv-my-plots and fv-hold-tokens), and every later
// email field arrives already filled with it: prefilled,
// still editable, never locked.
//
// The rules are pure and take the storage as an argument, so
// they are testable off the page; the load and save wrappers
// below are the browser's door to them. Nothing here is a
// credential: the register still checks the email against
// the claim on every gated action, exactly as before. This
// only saves the typing.

export const SESSION_EMAIL_KEY = "fv-session-email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The cleaned form of a would be session email: trimmed,
// lowered, and checked. Anything that is not a plausible
// email cleans to "", which everywhere means "not known".
export function cleanSessionEmail(value) {
  const em = String(value || "").trim().toLowerCase();
  return EMAIL_RE.test(em) ? em : "";
}

// The session email a storage holds, cleaned. A storage that
// is missing, unreadable, or holding junk answers "".
export function readSessionEmail(storage) {
  try {
    if (!storage || typeof storage.getItem !== "function") return "";
    return cleanSessionEmail(storage.getItem(SESSION_EMAIL_KEY));
  } catch {
    return "";
  }
}

// Remember an email in a storage. Only a valid email is
// written; an invalid one writes nothing. Returns the
// cleaned email, or "" when there was nothing to remember.
export function writeSessionEmail(storage, value) {
  const em = cleanSessionEmail(value);
  if (!em) return "";
  try {
    if (storage && typeof storage.setItem === "function") {
      storage.setItem(SESSION_EMAIL_KEY, em);
    }
  } catch {
    // A browser that will not keep it just asks again next time.
  }
  return em;
}

function browserStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

// The browser wrappers the components call. Safe anywhere:
// off the browser, or in a browser that refuses storage,
// load answers "" and save quietly keeps nothing.
export function loadSessionEmail() {
  return readSessionEmail(browserStorage());
}

export function saveSessionEmail(value) {
  return writeSessionEmail(browserStorage(), value);
}
