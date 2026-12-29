// Which repository a folder belongs to, free of files and processes. The project manager and the scout
// each hold a copy (../../../shared-files.json).

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const lower = (v) => String(v ?? "").toLowerCase();

// The repository name of a folder, by the rules of repositoryOf in mods/backlog-projects/projects.js;
// tests/project-manager.test.mjs holds the two equal. `common` is git's common dir, null when git did not answer.
export function repositoryNameOf(cwd, common = null) {
  const git = slashed(common).split("/").filter(Boolean);
  if (git.at(-1) === ".git" && git.length > 1) return git.at(-2);
  if (git.at(-1)?.endsWith(".git")) return git.at(-1).slice(0, -4) || null;
  const parts = slashed(cwd).split("/").filter(Boolean);
  const claude = parts.lastIndexOf(".claude");
  if (claude > 0 && parts[claude + 1] === "worktrees") return parts[claude - 1];
  const worktrees = parts.lastIndexOf("worktrees");
  if (worktrees >= 0 && parts.length >= worktrees + 4) return parts[worktrees + 2];
  return parts.at(-1) ?? null;
}

// Whether a folder belongs to `repository` (owner/name): by its origin on GitHub when it has one,
// else by its folder's name alone.
export function inRepository(repository, { cwd, common = null, origin = null }) {
  if (origin) return lower(origin) === lower(repository);
  return lower(repositoryNameOf(cwd, common)) === lower(String(repository).split("/").pop());
}
