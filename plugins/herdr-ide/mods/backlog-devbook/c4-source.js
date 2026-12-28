// Where the C4 view (./c4-artboard.js) reads its inputs — the workspace, its includes, the code
// listing and the code files: a session's worktree as it stands, else the repository checkout's
// remote default branch (a project manager's tab has no worktree, only the local checkout). Each
// source is { root, from, label, read(path), list(paths) }: `read` resolves to the file's text or
// null, `list` to the tracked files under the paths or null when git cannot list them. `from` is
// "worktree" or the ref read. No herdr import: the caller passes `exec` and `readTextFile`, so
// node --test drives it with fakes.

import { WORKSPACES } from "./c4-model.js";

export const FALLBACK_REF = "origin/main";
const TIMEOUT = 20_000;

const lines = (stdout) => String(stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// The session's worktree: files read off the disk, the listing what git tracks plus the untracked
// files it does not ignore.
export function worktreeSource(root, { exec, readTextFile }) {
  return {
    root,
    from: "worktree",
    label: "this worktree",
    read: (path) => readTextFile(`${root}/${path}`).catch(() => null),
    async list(paths) {
      const out = await exec("git", ["-C", root, "-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard", "--", ...paths], { timeout: TIMEOUT }).catch(() => null);
      return out?.code === 0 ? lines(out.stdout) : null;
    },
  };
}

// A ref of the checkout at root: files through `git show`, the listing through `git ls-tree`.
export function refSource(root, ref, { exec }) {
  return {
    root,
    from: ref,
    label: ref,
    async read(path) {
      const out = await exec("git", ["-C", root, "show", `${ref}:${path}`], { timeout: TIMEOUT }).catch(() => null);
      return out?.code === 0 ? String(out.stdout ?? "") : null;
    },
    async list(paths) {
      const out = await exec("git", ["-C", root, "-c", "core.quotePath=false", "ls-tree", "-r", "--full-tree", "--name-only", ref, "--", ...paths], { timeout: TIMEOUT }).catch(() => null);
      return out?.code === 0 ? lines(out.stdout) : null;
    },
  };
}

// The remote default branch of the checkout at root — origin/HEAD, else origin/main — or null
// when root is no git checkout or neither resolves to a commit.
export async function defaultRef(root, exec) {
  const git = (args) => exec("git", ["-C", root, ...args], { timeout: TIMEOUT }).catch(() => null);
  const head = await git(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  const named = head?.code === 0 ? lines(head.stdout)[0] : null;
  for (const ref of named && named !== FALLBACK_REF ? [named, FALLBACK_REF] : [FALLBACK_REF]) {
    const ok = await git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
    if (ok?.code === 0) return ref;
  }
  return null;
}

// The workspace file a source holds, under either name of the architecture folder:
// { workspace, text }. Throws when it holds none.
export async function workspaceOf(source) {
  for (const workspace of WORKSPACES) {
    const text = await source.read(workspace);
    if (text !== null) return { workspace, text };
  }
  throw new Error(`${source.from === "worktree" ? "This worktree" : source.label} has no ${WORKSPACES[0]}.`);
}

// The source a tab's C4 view reads: its worktree, else the default branch of its checkout; null
// when the tab has neither.
export async function c4SourceOf(tab, io) {
  if (!tab?.root) return null;
  if (tab.source === "worktree") return worktreeSource(tab.root, io);
  const ref = await defaultRef(tab.root, io.exec);
  return ref ? refSource(tab.root, ref, io) : null;
}

export const NO_SOURCE = "The C4 view reads the workspace from the session's worktree, or else from the repository's remote default branch, and this session has neither: no worktree with a devbook, and no checkout whose origin/HEAD or origin/main can be read.";
