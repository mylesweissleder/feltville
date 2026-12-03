// Unit checks for the one session email (lib/sessionEmail.js):
// the cleaning rule, and the read and write over a storage,
// so every email field in the app can arrive prefilled from
// the one email the visitor already gave.
//
// Run with: node scripts/test-session-email.mjs
// No test runner in this repo; this script is the runner. It
// exits non zero on the first failed check and says what failed.

import { register } from "node:module";
register("./_esm-loader.mjs", import.meta.url);

const { SESSION_EMAIL_KEY, cleanSessionEmail, readSessionEmail, writeSessionEmail } =
  await import("../lib/sessionEmail.js");

let checks = 0;
function check(name, cond) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
}

function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

// The cleaning rule: trim, lower, and it has to look like an
// email, or it is not known.
check("a plain email passes", cleanSessionEmail("sam@example.com") === "sam@example.com");
check("padding is trimmed", cleanSessionEmail("  sam@example.com  ") === "sam@example.com");
check("case is lowered", cleanSessionEmail("Sam@Example.COM") === "sam@example.com");
check("empty is not known", cleanSessionEmail("") === "");
check("missing is not known", cleanSessionEmail(null) === "" && cleanSessionEmail(undefined) === "");
check("no at sign is not known", cleanSessionEmail("sam.example.com") === "");
check("no dot after the at sign is not known", cleanSessionEmail("sam@example") === "");
check("spaces inside are not known", cleanSessionEmail("sam @example.com") === "");

// Reading: what the storage holds, cleaned, and every broken
// storage answers "" instead of throwing.
check(
  "a stored email reads back cleaned",
  readSessionEmail(fakeStorage({ [SESSION_EMAIL_KEY]: "  Sam@Example.com " })) === "sam@example.com"
);
check("an empty storage reads as not known", readSessionEmail(fakeStorage()) === "");
check(
  "junk in storage reads as not known",
  readSessionEmail(fakeStorage({ [SESSION_EMAIL_KEY]: "not an email" })) === ""
);
check("no storage reads as not known", readSessionEmail(null) === "" && readSessionEmail(undefined) === "");
check(
  "a throwing storage reads as not known",
  readSessionEmail({
    getItem: () => {
      throw new Error("no");
    },
  }) === ""
);

// Writing: only a valid email lands, under the one key, and
// the write answers the cleaned email it kept.
{
  const s = fakeStorage();
  check("a valid write answers the cleaned email", writeSessionEmail(s, " Sam@Example.com ") === "sam@example.com");
  check("the write lands under the session key", s.map.get(SESSION_EMAIL_KEY) === "sam@example.com");
  check("the written email reads back", readSessionEmail(s) === "sam@example.com");
}
{
  const s = fakeStorage();
  check("an invalid write answers not known", writeSessionEmail(s, "hello") === "");
  check("an invalid write stores nothing", s.map.size === 0);
}
{
  const s = fakeStorage({ [SESSION_EMAIL_KEY]: "first@example.com" });
  writeSessionEmail(s, "second@example.com");
  check("a later email replaces the earlier one", readSessionEmail(s) === "second@example.com");
  writeSessionEmail(s, "junk");
  check("a junk write never erases a known email", readSessionEmail(s) === "second@example.com");
}
check(
  "a throwing storage still answers the cleaned email",
  writeSessionEmail(
    {
      setItem: () => {
        throw new Error("no");
      },
    },
    "sam@example.com"
  ) === "sam@example.com"
);

console.log(`test-session-email: all ${checks} checks passed`);
