// What the Repositories tab learns of folders on this computer, through git alone: which GitHub
// repository a folder is a clone of, whether a kept clone folder still fits its repository, and the
// repositories to offer while the list is empty. Free of herdr: the caller passes herdr's exec.

import { repositoryOfOrigin } from "./agent-settings.js";
import { defaultAlias, entryOf, isRepository, slashed } from "./repositories.js";

const GIT_MS = 10_000;
// How many folders git is asked about at once for the offer.
const AT_ONCE = 8;

// `check` run over every item, AT_ONCE of them together: its answers, in the items' order.
export async function inBatches(items, check) {
  const out = [];
  for (let i = 0; i < items.length; i += AT_ONCE) out.push(...await Promise.all(items.slice(i, i + AT_ONCE).map(check)));
  return out;
}

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

const NO_CLONE = "is no git clone.";
// Why git named no clone in a folder: a folder it could not look into is not called one without a clone.
function whyNone(result) {
  if (!result) return "could not be checked: git did not answer.";
  const said = String(result.stderr ?? "").trim().split(/\r?\n/)[0].replace(/^fatal:\s*/, "");
  if (/cannot change to/i.test(said)) return "is not there, or cannot be opened.";
  return !said || /not a git repository/i.test(said) ? NO_CLONE : `could not be checked: ${said}`;
}

// What `folder` is: { clone, repository, reason }. `clone` is the clone's own folder, also for a folder
// inside it or one of its worktrees, null when git names none there, with `reason` saying why;
// `repository` the owner/name its origin names on GitHub, null when it names none.
export async function inspect(folder, { exec }) {
  let last = null;
  const git = async (...args) => {
    last = await exec("git", ["-C", folder, ...args], { timeout: GIT_MS }).catch(() => null);
    return last?.code === 0 ? String(last.stdout ?? "").trim() : "";
  };
  const common = slashed(await git("rev-parse", "--path-format=absolute", "--git-common-dir"));
  const clone = !common || common.endsWith("/.git") ? common.slice(0, -5) : slashed(await git("rev-parse", "--show-toplevel"));
  if (!clone) return { clone: null, repository: null, reason: whyNone(last) };
  return { clone, repository: repositoryOfOrigin(await git("remote", "get-url", "origin")) };
}

// Why a folder does not fit `repository`, from inspect's answer, or null when it does.
export function folderProblem(folder, repository, { clone, repository: origin, reason = NO_CLONE }) {
  if (!clone) return `${folder} ${reason}`;
  if (!origin) return `${folder} has no GitHub origin, so it cannot be checked against ${repository}.`;
  return same(origin, repository) ? null : `${folder} is a clone of ${origin}, not ${repository}.`;
}

// The repositories the IDE already knows, for an empty list: [{ repository, alias, folder }] by name.
// `folders` are asked of git, each once; `names` ([{ repository, alias? }]) are ones known without a
// folder, whose alias wins. None of it asks Backlog.
export async function offerOf({ folders = [], names = [], listed = [] }, { exec }) {
  const out = [];
  const add = ({ repository, alias = null, folder = null }) => {
    if (!isRepository(repository) || entryOf(listed, repository)) return;
    const known = entryOf(out, repository);
    if (!known) out.push({ repository: repository.trim(), alias: alias || defaultAlias(repository), folder });
    else known.folder ??= folder;
  };
  for (const n of names) add(n);
  const unique = [...new Map(folders.map(slashed).filter(Boolean).map((f) => [f.toLowerCase(), f])).values()];
  for (const { clone, repository } of await inBatches(unique, (f) => inspect(f, { exec }))) if (clone && repository) add({ repository, folder: clone });
  return out.sort((a, b) => a.repository.localeCompare(b.repository));
}
