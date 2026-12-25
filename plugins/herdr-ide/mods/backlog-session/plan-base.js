// The plan a branch was started from, read from git alone: a plan item's branch lands on its plan's
// integration branch, so that is what it is compared with, also before its pull request exists.
// backlog-session carries a copy, held by tests/shared-copies.test.mjs.

// The integration branch a plan lands on when `.devbook/backlog-tools.json` names no other
// (plugins/backlog-tools/resources/repository-conventions.md, integrationBranch).
export const PLAN_BRANCH = "plan/{slug}";

// A plan's branch by the repository's `integrationBranch` pattern (`config`, parsed), else
// PLAN_BRANCH, with its slug in. Null with no slug, or a pattern that cannot be filled: one without
// {slug}, or with a {ticket}, which nothing here knows.
export function planBranchName(slug, config = null) {
  if (!slug) return null;
  const set = config?.integrationBranch;
  const pattern = typeof set === "string" && set.trim() ? set.trim() : PLAN_BRANCH;
  if (!pattern.includes("{slug}")) return null;
  const name = pattern.split("{slug}").join(slug);
  return /[{}]/.test(name) ? null : name;
}

const nameOf = (ref) => ref.replace(/^refs\/(?:heads|remotes\/[^/]+)\//, "");

// The plan branch, as a full ref, whose work HEAD carries: of the branches the pattern names, the one
// that leaves the fewest of HEAD's commits when it and `base` are taken away. Null when none holds a
// commit of HEAD's that `base` lacks — then comparing with `base` shows the same files. Origin's copy
// wins a tie with the local one, and HEAD's own branch is never its own base. `git(args)` answers
// { code, stdout }; `memo`, a Map the caller keeps, saves the counting while no branch moved.
export async function planBaseOfHead(git, { base, config = null, memo = null }) {
  const glob = planBranchName("*", config);
  if (!glob || !base) return null;
  const [list, head, own] = await Promise.all([
    git(["for-each-ref", "--format=%(objectname) %(refname)", `refs/remotes/origin/${glob}`, `refs/heads/${glob}`]),
    git(["rev-parse", "-q", "--verify", "HEAD"]),
    git(["symbolic-ref", "-q", "--short", "HEAD"]),
  ]);
  if (list?.code !== 0 || head?.code !== 0) return null;
  const branch = own?.code === 0 ? own.stdout.trim() : "";
  const refs = list.stdout.split(/\r?\n/).map((l) => l.trim().split(" ")[1]).filter((ref) => ref && nameOf(ref) !== branch)
    .sort((a, b) => Number(a.startsWith("refs/heads/")) - Number(b.startsWith("refs/heads/")));
  if (!refs.length) return null;
  const at = await git(["rev-parse", "-q", "--verify", `${base}^{commit}`]);
  if (at?.code !== 0) return null;
  const key = [head.stdout.trim(), at.stdout.trim(), branch, list.stdout].join("\0");
  if (memo?.has(key)) return memo.get(key);
  const count = async (...without) => {
    const r = await git(["rev-list", "--count", "HEAD", "--not", ...without]);
    return r?.code === 0 ? Number(r.stdout.trim()) : NaN;
  };
  let least = await count(base), found = null;
  for (const ref of refs) {
    const left = await count(base, ref);
    if (left < least) { least = left; found = ref; }
  }
  memo?.clear();
  memo?.set(key, found);
  return found;
}
