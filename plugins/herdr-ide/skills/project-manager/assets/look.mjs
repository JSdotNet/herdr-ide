// Everything the project-manager skill reads in one turn, printed as JSON:
//   node look.mjs [owner/name]      no name: the origin of the folder it runs in
// It only reads. What it runs is `hc ls`, `hc get`, `git rev-parse`, `git remote get-url`,
// `gh auth token` (inside github-accounts.mjs), `gh pr list` and `gh pr view`; it writes no file. A
// tool that is missing or fails is named in `problems`, and the rest is still read.
import os from "node:os";
import { appHomeFrom, repositoryOfOrigin } from "./agent-settings.mjs";
import { mayCleanUp, mayNudge, mergeOrder, nudgedAt, pullRequestRow, sentPath, stateKey } from "./decide.mjs";
import { isRepository, runGh } from "./github-accounts.mjs";
import * as files from "./json-files.mjs";
import { readManagers, settingsOf } from "./manager-settings.mjs";
import { quotasFrom, quotasPath } from "./quotas.mjs";
import { each, git, missing, parsed, readSessions, readText, run } from "./sessions.mjs";

const LIST_MAX = 100;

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
  const settings = settingsOf(await readManagers({ read: files.readText, appHome }), repository);
  const sent = await files.readJson(sentPath(appHome, repository));
  const [listed, pullRequests] = await Promise.all([
    readSessions(repository, { appHome, home, own: process.env.HC_TERMINAL_ID ?? null, now, stuckMs: settings.stuckMinutes * 60_000, problems }),
    readPullRequests(repository, { appHome, problems }),
  ]);
  const sessions = listed?.map((s) => (s.row.state === "stuck" ? { ...s.row, nudgedAt: nudgedAt(sent, s) } : s.row)) ?? null;
  const told = [...new Map(problems.map((p) => [`${p.tool} ${p.problem}`, p])).values()]
    .sort((a, b) => `${a.tool} ${a.problem}`.localeCompare(`${b.tool} ${b.problem}`));
  const order = mergeOrder(pullRequests ?? []);
  return {
    stopAll: false, repository, at: new Date(now).toISOString(),
    settings: { questions: settings.questions, nudge: mayNudge(settings) ? "on" : "off", cleanup: mayCleanUp(settings) ? "on" : "off", paceMinutes: settings.paceMinutes, stuckMinutes: settings.stuckMinutes, problems: settings.problems },
    state: stateKey({ sessions, pullRequests, order, problems: told }),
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
