// The person's repositories in the herdr IDE: which ones Reviews polls, New session offers, the
// GitHub account rows list and the bell names its groups by, each with its clone folder. The IDE's
// own list: no mod asks the Backlog app for it.
//
// Stored in <herdr app home>/backlog/repositories.json, which the Repositories tab of the Backlog
// settings dialog (backlog-area) writes:
//   { "repositories": [{ "repository": "<owner/name>", "alias": "<short name>",
//                        "folder": "<absolute clone folder>" | null, "shown": true | false,
//                        "scout": true | false }] }
// The scout may look at a repository only while its `scout` is true: any other value, or none, is off.
// A missing or broken file reads as an empty list, with `state` saying which, and a list with a
// `problem` is never written over but by replacing it on purpose (the dialog's Replace).
//
// Free of herdr and Node. The canonical copy lives in mods/backlog-area; backlog-projects,
// backlog-reviews, backlog-topbar and backlog-sessions hold byte for byte copies, held by tests/shared-copies.test.mjs.

export const REPOSITORIES_FILE = "backlog/repositories.json";
// Set to { at } after each change the dialog keeps: a mod that sees a new one reads the file again.
export const REPOSITORIES_CHANGED = "backlog.repositories";
// How a mod opens the dialog on its tab: backlog-area's SETTINGS_TAB (its buttons.js).
export const SETTINGS_ASK = "backlog.settingsTab";
export const REPOSITORIES_TAB = "repositories";

const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
// Forward slashes and no trailing one, except a drive root's.
export const slashed = (p) => {
  const s = String(p ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return /^[A-Za-z]:$/.test(s) ? `${s}/` : s;
};
const isAbsolute = (folder) => /^[A-Za-z]:\//.test(folder) || folder.startsWith("/");
const keyOf = (repository) => String(repository ?? "").trim().toLowerCase();

export const repositoriesPath = (appHome) => `${slashed(appHome)}/${REPOSITORIES_FILE}`;
export const isRepository = (value) => typeof value === "string" && REPOSITORY.test(value.trim());
// The short name a repository gets until the person gives it one.
export const defaultAlias = (repository) => repository.trim().split("/")[1];

// One entry, checked; throws why it is not one.
function entryFrom(value) {
  const repository = value?.repository;
  if (!isRepository(repository)) throw new Error(`"${repository ?? ""}" is no owner/name repository.`);
  const alias = typeof value.alias === "string" && value.alias.trim() ? value.alias.trim() : defaultAlias(repository);
  const folder = slashed(value.folder) || null;
  if (folder && !isAbsolute(folder)) throw new Error(`${value.folder} is not an absolute folder.`);
  return { repository: repository.trim(), alias, folder, shown: value.shown !== false, scout: value.scout === true };
}

// The stored list from its text (null: no file): { state, repositories, problem }. `state` is
// "missing", "broken" or "ok"; `problem` says what cannot be read, an entry left out included, and is
// null when nothing is wrong.
export function listFrom(text) {
  if (text === null || text === undefined) return { state: "missing", repositories: [], problem: null };
  let given = null;
  try {
    given = JSON.parse(String(text).replace(/^\uFEFF/, ""));
  } catch {
    return { state: "broken", repositories: [], problem: "it is not JSON." };
  }
  if (!Array.isArray(given?.repositories)) return { state: "broken", repositories: [], problem: "it holds no list of repositories." };
  const repositories = [];
  const problems = [];
  for (const value of given.repositories) {
    try {
      const entry = entryFrom(value);
      if (entryOf(repositories, entry.repository)) throw new Error(`${entry.repository} is listed twice.`);
      repositories.push(entry);
    } catch (e) {
      problems.push(e.message);
    }
  }
  return { state: "ok", repositories, problem: problems.length ? problems.join(" ") : null };
}

export const listText = (repositories) => `${JSON.stringify({ repositories }, null, 2)}\n`;

// The list read through `read(path)` (herdr's readTextFile: text, or null when absent). A file that
// is there and cannot be read is broken, not missing.
export async function readList({ read, appHome }) {
  try {
    return listFrom(await read(repositoriesPath(appHome)));
  } catch (e) {
    return { state: "broken", repositories: [], problem: String(e?.message ?? e) };
  }
}

// One repository's entry, matched without regard to case as GitHub does, or null.
export const entryOf = (repositories, repository) => (repositories ?? []).find((r) => keyOf(r.repository) === keyOf(repository)) ?? null;

// The ones the mods list: not hidden, in the list's order.
export const shownOf = (repositories) => (repositories ?? []).filter((r) => r.shown);

// The clone folder kept for a repository, hidden or not, or null.
export const folderOf = (repositories, repository) => entryOf(repositories, repository)?.folder ?? null;

// The list with a repository added at its end: { repository, alias?, folder?, shown?, scout? }.
export function withRepository(repositories, value) {
  const entry = entryFrom(value);
  if (entryOf(repositories, entry.repository)) throw new Error(`${entry.repository} is already in the list.`);
  return [...repositories, entry];
}

// The list with one repository's `alias`, `folder` (null: none), `shown` or `scout` changed, and the
// rest of its entry kept. An empty alias is the repository's own name.
export function withChange(repositories, repository, change) {
  const entry = entryOf(repositories, repository);
  if (!entry) throw new Error(`${repository} is not in the list.`);
  const next = entryFrom({ ...entry, ...change });
  return repositories.map((r) => (r === entry ? { ...next, repository: entry.repository } : r));
}

export const withoutRepository = (repositories, repository) => repositories.filter((r) => keyOf(r.repository) !== keyOf(repository));
