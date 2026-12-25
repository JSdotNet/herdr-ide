// The followed session's checkout, read with git, gh and the files Claude Code keeps: its parts with
// their counts and bases, its branch's pull request, and the folder the session works in now.
// main.js follows it; checkout.test.mjs holds it.
import { baseRefOf, branchSource, countStatus, latestCwd, partsOf, planBaseOf, planBranchOf, planSource, sessionCwd } from "./changes.js";
import { planBaseOfHead } from "./plan-base.js";

// A read writes nothing under .git: the pane watches that folder. And a path is that file and
// no other: without `--literal-pathspecs` git reads `*`, `[` and a first `:` as a pattern.
export const READ = ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
export const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"];
// A pull request's base is asked through gh at most this often per checkout and branch.
const PR_BASE_EVERY = 300000;
// How much of a transcript's end is read for its latest cwd.
const TAIL = 256 * 1024;

// UTF-8 bytes as a string (this runtime's Buffer can't decode, and there's no TextDecoder).
function utf8(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  try { return decodeURIComponent(escape(bin)); } catch { return ""; }
}

// `tools` are herdr's exec, `claude` the Claude folder, and fs/promises' readFile, readdir and exists.
export class Checkouts {
  constructor({ exec, claude, readFile, readdir, exists }) {
    Object.assign(this, { exec, claude, readFile, readdir, exists });
    this.prs = new Map(); this.transcripts = new Map(); this.planBases = new Map();
  }

  // The parts of a checkout: its uncommitted files, counted, and its branch against its base from
  // their merge base, counted, unless it is on the base or detached. For a plan session (`plan`,
  // its slug) also the plan's integration branch on origin against origin's HEAD, else origin/main,
  // from their merge base, counted, once that branch exists.
  async partsFor(root, plan = null) {
    const git = (args) => this.exec("git", [...READ, ...args], { cwd: root });
    const [status, head, originHead] = await Promise.all([
      git(["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]),
      git(["symbolic-ref", "-q", "--short", "HEAD"]),
      git(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"]),
    ]);
    const work = status.code === 0 ? countStatus(status.stdout) : 0;
    const branchName = head.code === 0 ? head.stdout.trim() || null : null;
    const pr = branchName ? await this.pullRequest(root, branchName) : null, prBase = pr?.base ?? null;
    const origin = originHead.code === 0 ? originHead.stdout.trim() || null : null;
    const candidates = [prBase ? `refs/remotes/origin/${prBase}` : null, origin, "refs/remotes/origin/main"].filter(Boolean);
    const resolved = await Promise.all(candidates.map((ref) => git(["rev-parse", "-q", "--verify", "--end-of-options", `${ref}^{commit}`])));
    const ok = new Set(candidates.filter((_ref, i) => resolved[i].code === 0));
    const trunk = baseRefOf({ originHead: origin, exists: (ref) => ok.has(ref) });
    let config = null;
    try { config = JSON.parse(await this.readFile(`${root}/.devbook/backlog-tools.json`, "utf8")); } catch { config = null; }
    if (!this.planBases.has(root)) this.planBases.set(root, new Map());
    const planBase = branchName && !(prBase && ok.has(candidates[0]))
      ? await planBaseOfHead(git, { base: trunk, config, memo: this.planBases.get(root) }) : null;
    if (planBase) ok.add(planBase);
    const base = baseRefOf({ prBase, planBase, originHead: origin, exists: (ref) => ok.has(ref) });
    const source = branchSource({ head: branchName, base });
    let branch = null;
    if (source) {
      const fork = await git(["merge-base", base, "HEAD"]);
      const names = fork.code === 0 ? await git([...DIFF, "--name-only", "-z", fork.stdout.trim(), "HEAD", "--"]) : null;
      if (names?.code === 0) branch = names.stdout.split("\0").filter(Boolean).length;
    }
    const planned = plan ? await this.planPart(git, config, plan, planBaseOf({ originHead: origin, exists: (ref) => ok.has(ref) })) : null;
    // Which commits each branch part is between, so one that moved is read again.
    const tipsOf = async (of) => (of ? (await git(["rev-parse", of.branch, of.base])).stdout : null);
    return {
      tips: { branch: await tipsOf(source), plan: await tipsOf(planned?.source) },
      pr,
      ...partsOf({ work, branch, base: branch === null ? null : base, plan: planned?.count ?? null }),
      source: branch === null ? null : source,
      planSource: planned?.source ?? null,
    };
  }

  // A plan's part: its integration branch — named by the checkout's .devbook/backlog-tools.json
  // when that overrides plan/{slug} — against `base`, counted; null until the branch is on origin.
  async planPart(git, config, slug, base) {
    const source = planSource({ branch: planBranchOf(slug, config), base });
    if (!source) return null;
    const tip = await git(["rev-parse", "-q", "--verify", "--end-of-options", `${source.branch}^{commit}`]);
    if (tip.code !== 0) return null;
    const fork = await git(["merge-base", base, source.branch]);
    const names = fork.code === 0 ? await git([...DIFF, "--name-only", "-z", fork.stdout.trim(), source.branch, "--"]) : null;
    return names?.code === 0 ? { source, count: names.stdout.split("\0").filter(Boolean).length } : null;
  }

  // The pull request whose head is `branch`, as { base, number, state, url }, through gh in the
  // checkout, asked at most every PR_BASE_EVERY; null with no pull request, no gh, or a failure.
  async pullRequest(root, branch) {
    const key = `${root}\0${branch}`, held = this.prs.get(key);
    if (held && Date.now() - held.at < PR_BASE_EVERY) return held.pr;
    const answer = await this.exec("gh", ["pr", "view", branch, "--json", "baseRefName,number,state,url"], { cwd: root, timeout: 15000 }).catch(() => null);
    let pr = null;
    try {
      const said = answer?.code === 0 ? JSON.parse(answer.stdout) : null;
      if (said) pr = { base: said.baseRefName || null, number: said.number, state: said.state, url: said.url };
    } catch { pr = null; }
    this.prs.set(key, { at: Date.now(), pr });
    return pr;
  }

  // The latest main-thread cwd of the session's transcript (<claude>/projects/*/<id>.jsonl), read
  // from its last TAIL bytes; null without one.
  async transcriptCwd(id) {
    if (!id) return null;
    let file = this.transcripts.get(id);
    if (!file) {
      for (const dir of await this.readdir(`${this.claude}/projects`).catch(() => [])) {
        const guess = `${this.claude}/projects/${dir}/${id}.jsonl`;
        if (await this.exists(guess)) { file = guess; break; }
      }
      if (!file) return null;
      this.transcripts.set(id, file);
    }
    const bytes = await this.readFile(file).catch(() => null);
    if (!bytes) return null;
    const from = Math.max(0, bytes.length - TAIL);
    // Whole lines only: from the first line that starts inside the tail.
    const start = from === 0 ? 0 : bytes.indexOf(10, from) + 1;
    return start > 0 || from === 0 ? latestCwd(utf8(bytes.subarray(start))) : null;
  }

  // The cwd Claude Code records for the session in <claude>/sessions/<pid>.json; null without one.
  async sessionFileCwd(id) {
    if (!id) return null;
    const folder = `${this.claude}/sessions`;
    const names = (await this.readdir(folder).catch(() => [])).filter((f) => f.endsWith(".json"));
    const files = await Promise.all(names.map(async (name) => {
      try { return JSON.parse(await this.readFile(`${folder}/${name}`, "utf8")); } catch { return null; }
    }));
    return sessionCwd(files, id);
  }
}
