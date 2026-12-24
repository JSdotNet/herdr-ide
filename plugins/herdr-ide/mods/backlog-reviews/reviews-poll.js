// The Reviews poll: running reviews.mjs and publishing its document as backlog.reviews. The top bar
// runs it every POLL_MS while the window is visible, so it runs in every mode and with the Menu
// collapsed, as the bell's poll does; the Reviews mode runs it when it opens on a list older than
// STALE_MS, and for a group's Try again; both read again after the
// repository list changed. Until the first read of a herdr start answers, the list reviews.mjs kept
// on disk stands in (readKept). Free of herdr: the caller passes herdr's exec and
// readTextFile. The canonical copy lives in mods/backlog-reviews; backlog-topbar holds a byte for
// byte copy, held by tests/shared-copies.test.mjs.

import { readList, shownOf } from "./repositories.js";

export const REVIEWS = "backlog.reviews";
export const REVIEWS_MOD = "backlog-reviews";
export const POLL_MS = 120_000;
export const STALE_MS = 30_000;
// One gh call per repository and its account's token, each given up after 30 s by the script.
export const READ_TIMEOUT_MS = 600_000;

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

export const scriptPath = (appHome) => `${slashed(appHome)}/mods/${REVIEWS_MOD}/reviews.mjs`;

// The repositories to poll, from readList's answer: [{ repository, alias }] of the shown ones, or null
// while there is no list to go by — none made yet, or a broken file.
export const polledFrom = (list) => (list.state === "ok" ? shownOf(list.repositories).map(({ repository, alias }) => ({ repository, alias })) : null);

// The script's arguments: `repositories` null reads the repositories of the kept document again,
// `only` one repository for its Try again.
export function scriptArgs(appHome, repositories, only = null) {
  const args = [scriptPath(appHome), "--app-home", slashed(appHome)];
  if (Array.isArray(repositories)) args.push("--repositories", JSON.stringify(repositories));
  if (only) args.push("--only", only);
  return args;
}

// The document the script printed, or null for anything else.
export function documentFrom(stdout) {
  try {
    const doc = JSON.parse(String(stdout ?? "").trim());
    return doc?.v === 1 && Array.isArray(doc.projects) ? doc : null;
  } catch {
    return null;
  }
}

// Where reviews.mjs keeps its last document (its REVIEWS_FILE).
export const keptPath = (appHome) => `${slashed(appHome)}/backlog/reviews.json`;

// The kept document, read through `read(path)` (herdr's readTextFile), or null: no file yet, or one
// that is no document.
export async function readKept({ read, appHome }) {
  try {
    return documentFrom(await read(keptPath(appHome)));
  } catch {
    return null;
  }
}

// Whether the list is old enough to read again as the mode opens.
export const isStale = (doc, now) => !doc || !Number.isFinite(doc.readAt) || now - doc.readAt >= STALE_MS;

// Reads once: the person's repository list through `read(path)`, then the script. Answers
// the document, or null when the script gave none (no node, no mod installed).
export async function readReviews({ exec, appHome, read, only = null }) {
  const repositories = polledFrom(await readList({ read, appHome }));
  const r = await exec("node", scriptArgs(appHome, repositories, only), { timeout: READ_TIMEOUT_MS }).catch(() => null);
  return r && r.code === 0 ? documentFrom(r.stdout) : null;
}
