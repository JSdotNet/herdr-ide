// What cleanup.mjs concludes from what it reads, free of files and processes so the tests can hold it:
// whether a session's agent has ended, whether its pull request is finished, which folder is a linked
// worktree, and which Docker resources are a worktree's.

export const WORKTREE_LABEL = "backlog.worktree";

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
// Windows ignores case, and only there does a path start with a drive.
const placeOf = (p) => (/^[a-z]:/i.test(slashed(p)) ? slashed(p).toLowerCase() : slashed(p));

export const samePlace = (a, b) => placeOf(a) !== "" && placeOf(a) === placeOf(b);
// Whether `place` is `folder` or lies in it.
export const isIn = (folder, place) => samePlace(folder, place) || (placeOf(folder) !== "" && placeOf(place).startsWith(`${placeOf(folder)}/`));

const SHELLS = new Set(["pwsh", "powershell", "cmd", "bash", "sh", "zsh", "fish", "dash", "ksh", "nu"]);
const isShell = (name) => SHELLS.has(slashed(name).split("/").pop().toLowerCase().replace(/^-|\.exe$/g, ""));

// A session that just started or was just resumed is a shell for a moment too.
const GRACE_MS = 120_000;

// Whether a session's agent has ended, from its terminal as `hc get` answers it. `running` are the
// Claudes that run now, [{ sessionId, cwd }]. On Windows hc keeps an ended agent's last status, and a
// shell in the foreground may be a tool of a working agent, so no single sign is enough.
export function agentEnded(terminal, running, now) {
  if (terminal.state === "finished") return true;
  if (terminal.state !== "live" || !isShell(terminal.foreground?.name)) return false;
  if (!["idle", "done", undefined, null].includes(terminal.status?.state)) return false;
  if (now - Math.max(Number(terminal.created_ms) || 0, Number(terminal.status_ms) || 0) < GRACE_MS) return false;
  const id = terminal.labels?.["claude.session"];
  return !running.some((claude) => (id && claude.sessionId === id) || samePlace(claude.cwd, terminal.cwd));
}

// The branch's newest pull request when all of them are merged or closed, else null: with one open, or
// none, the work is not finished. A fork's may carry the same branch name, and is another branch's.
export function finishedPullRequest(listed) {
  const own = listed.filter((pr) => pr.isCrossRepository === false);
  if (own.length === 0 || own.some((pr) => pr.state !== "MERGED" && pr.state !== "CLOSED")) return null;
  return own.reduce((a, b) => (b.number > a.number ? b : a));
}

// `git worktree list --porcelain` as [{ folder, locked }], the clone itself first.
export function worktreesOf(porcelain) {
  const out = [];
  for (const line of String(porcelain ?? "").split(/\r?\n/)) {
    if (line.startsWith("worktree ")) out.push({ folder: line.slice("worktree ".length), locked: false });
    else if (/^locked( |$)/.test(line) && out.length) out.at(-1).locked = true;
  }
  return out;
}

// The labelled resources as [{ id, label }], from Docker's rows of "<id>\t<label>".
export const labelsOf = (rows) => String(rows ?? "").split(/\r?\n/).map((row) => row.split("\t"))
  .filter(([id, label]) => id && label).map(([id, label]) => ({ id, label }));

// The folders git ignores as a whole, from `git status --porcelain --ignored -z`.
export const ignoredFolders = (status) => String(status ?? "").split("\0").filter((row) => /^!! .*\/$/.test(row)).map((row) => row.slice(3, -1));

// The live terminals started, at any depth, from one of `addresses`: closing its tab ends them too.
export function startedFrom(addresses, terminals) {
  const from = new Set(addresses);
  for (let before = -1; before !== from.size;) {
    before = from.size;
    for (const t of terminals) if (from.has(t.parent)) from.add(t.address);
  }
  return terminals.filter((t) => t.state === "live" && from.has(t.address) && !addresses.includes(t.address));
}
