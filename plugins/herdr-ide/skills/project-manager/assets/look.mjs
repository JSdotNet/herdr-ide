// Everything the project-manager skill reads in one turn, printed as JSON:
//   node look.mjs [owner/name]      no name: the origin of the folder it runs in
// It only reads. What it runs is `hc ls`, `hc get`, `git rev-parse`, `git remote get-url`,
// `gh auth token` (inside github-accounts.mjs), `gh pr list` and `gh pr view`; it writes no file. A
// tool that is missing or fails is named in `problems`, and the rest is still read.
import fs from "node:fs/promises";
import os from "node:os";
import { appHomeFrom, claudeFolders, repositoryOfOrigin, settingsFrom, settingsPath } from "./agent-settings.mjs";
import { agentSkillsOf, conversationsOf, inRepository, isSession, mergeOrder, pullRequestRow, sessionRow, stateKey } from "./decide.mjs";
import { isRepository, runGh } from "./github-accounts.mjs";
import { quotasFrom, quotasPath } from "./quotas.mjs";
import { each, firstLine, folderFacts, git, missing, parsed, readText, run } from "./read-tools.mjs";
import { skillChoicesFrom, sourcesPath } from "./sources-settings.mjs";

const LIST_MAX = 100;

// Null for a file that is not there: a session's transcript is in one of the folders asked.
const writtenAt = (file) => fs.stat(file).then((s) => s.mtimeMs, () => null);

// When a session's transcript was last written, its sub-agents' included: a turn that waits on a
// sub-agent writes nothing in its own. Null when no Claude folder holds it.
async function activityOf(folders, id, cwd) {
  if (!/^[\w-]+$/.test(id)) return null;
  const projects = String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");
  const candidates = folders.map((f) => `${f}/projects/${projects}`);
  for (const folder of folders) {
    // An account that never ran a session has no projects folder, and a session without sub-agents none for them.
    for (const name of await fs.readdir(`${folder}/projects`).catch(() => [])) candidates.push(`${folder}/projects/${name}`);
  }
  for (const candidate of candidates) {
    const at = await writtenAt(`${candidate}/${id}.jsonl`);
    if (at === null) continue;
    const agents = `${candidate}/${id}/subagents`;
    const names = (await fs.readdir(agents).catch(() => [])).filter((n) => n.endsWith(".jsonl"));
    return Math.max(at, ...(await each(names, (n) => writtenAt(`${agents}/${n}`))).map(Number));
  }
  return null;
}

// The Claudes the account folders list as running, as [{ sessionId, cwd }], from sessions/<pid>.json.
async function runningIn(folders) {
  const out = [];
  for (const folder of folders) {
    // A folder without a list adds nothing: the terminal's own label is then used.
    for (const name of await fs.readdir(`${folder}/sessions`).catch(() => [])) {
      const one = name.endsWith(".json") ? parsed(await readText(`${folder}/sessions/${name}`)) : null;
      if (one) out.push({ sessionId: one.sessionId, cwd: one.cwd });
    }
  }
  return out;
}

async function readSessions(repository, { appHome, home, own, now, problems }) {
  const failed = (r, what) => problems.push({ tool: "hc", problem: missing.has("hc") ? "hc is not installed or not on the PATH" : `${what} failed: ${firstLine(r.stderr) || firstLine(r.stdout) || `exit ${r.code}`}` });
  const ls = await run("hc", ["ls", "--json"]);
  const listed = ls.code === 0 ? parsed(ls.stdout)?.terminals : null;
  if (!Array.isArray(listed)) {
    failed(ls, "hc ls");
    return null;
  }
  const folders = await each([...new Set(listed.map((t) => t.cwd).filter(Boolean))], folderFacts);
  if (missing.has("git")) problems.push({ tool: "git", problem: "git is not installed or not on the PATH: a session's repository is taken from its folder's name" });
  const ours = new Set(folders.filter((f) => inRepository(repository, f)).map((f) => f.cwd));
  const terminals = await each(listed.filter((t) => ours.has(t.cwd)), async (t) => {
    const r = await run("hc", ["get", t.address, "--json"]);
    const terminal = r.code === 0 ? parsed(r.stdout) : null;
    // A terminal closed since the list was read is no problem.
    if (!terminal && !`${r.stdout}${r.stderr}`.includes('"not_found"')) failed(r, `hc get ${t.address}`);
    return terminal;
  });
  const claude = claudeFolders(settingsFrom(await readText(settingsPath(appHome)), { home }), home);
  const running = await runningIn(claude);
  const agentSkills = agentSkillsOf(skillChoicesFrom(await readText(sourcesPath(appHome))));
  return each(terminals.filter((t) => isSession(t, own, agentSkills)), async (t) => {
    if (t.status?.state !== "working") return sessionRow(t, null, now);
    const written = (await each(conversationsOf(t, running), (id) => activityOf(claude, id, t.cwd))).filter((at) => at !== null);
    return sessionRow(t, written.length ? Math.max(...written) : null, now);
  });
}

async function readPullRequests(repository, { appHome, problems }) {
  const gh = (args) => runGh(repository, args, { appHome, run });
  const failed = (r) => {
    if (missing.has("gh")) return { tool: "gh", problem: "gh is not installed or not on the PATH" };
    const login = r.code === 4 || /gh auth login|not signed in|not logged in|HTTP 401/i.test(`${r.error} ${r.stderr}`);
    return { tool: login ? "GitHub login" : "gh", problem: r.error };
  };
  const answer = await gh(["pr", "list", "--repo", repository, "--state", "open", "--limit", String(LIST_MAX), "--json", "number,title,url,isDraft,baseRefName"]);
  const listed = answer.ok ? parsed(answer.stdout) : null;
  if (!Array.isArray(listed)) {
    problems.push(answer.ok ? { tool: "gh", problem: "gh pr list answered no JSON" } : failed(answer));
    return null;
  }
  if (listed.length === LIST_MAX) problems.push({ tool: "gh", problem: `only the newest ${LIST_MAX} open pull requests were read` });
  return each(listed, async (pr) => {
    const r = await gh(["pr", "view", String(pr.number), "--repo", repository, "--json", "mergeable,statusCheckRollup,files,changedFiles"]);
    const view = r.ok ? parsed(r.stdout) : null;
    if (!view) problems.push(r.ok ? { tool: "gh", problem: `gh pr view ${pr.number} answered no JSON` } : failed(r));
    return pullRequestRow(pr, view);
  });
}

async function look(given) {
  const home = os.homedir();
  const appHome = appHomeFrom(process.env, home);
  if (quotasFrom(await readText(quotasPath(appHome))).quotas.stopAll) return { stopAll: true };
  const repository = given ?? repositoryOfOrigin(await git(process.cwd(), "remote", "get-url", "origin"));
  if (!isRepository(repository)) {
    throw new Error(given ? `"${given}" is no owner/name repository.` : "No repository given, and this folder has no origin on GitHub. Usage: look.mjs <owner/name>");
  }
  const problems = [];
  const now = Date.now();
  const [sessions, pullRequests] = await Promise.all([
    readSessions(repository, { appHome, home, own: process.env.HC_TERMINAL_ID ?? null, now, problems }),
    readPullRequests(repository, { appHome, problems }),
  ]);
  const told = [...new Map(problems.map((p) => [`${p.tool} ${p.problem}`, p])).values()]
    .sort((a, b) => `${a.tool} ${a.problem}`.localeCompare(`${b.tool} ${b.problem}`));
  const order = mergeOrder(pullRequests ?? []);
  return {
    stopAll: false, repository, state: stateKey({ sessions, pullRequests, order, problems: told }),
    sessions, pullRequests: pullRequests?.map(({ files, filesComplete, ...row }) => row) ?? null, suggestedMergeOrder: order, problems: told,
  };
}

try {
  process.stdout.write(`${JSON.stringify(await look(process.argv[2]), null, 2)}\n`);
} catch (e) {
  // The one expected failure is a repository it cannot name; anything else is a bug and shows its
  // stack, which the plugin's tool-failure hook looks for.
  process.stderr.write(`${e.name === "Error" && /repository/i.test(e.message) ? e.message : e.stack}\n`);
  process.exitCode = 1;
}
