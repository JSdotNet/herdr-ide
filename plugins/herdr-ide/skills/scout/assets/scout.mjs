// What the scout reads about one repository in a round, and what that points to, printed as JSON:
//   node scout.mjs look [owner/name]      no name: the origin of the folder it runs in
// and what it remembers of its suggestions there (./memory.mjs), each command printing JSON too:
//   node scout.mjs save  <owner/name> @<file>       a round's suggestions, at most three:
//                                                   [{ key, title, evidence, occurrences, latest, links? }]
//   node scout.mjs later <owner/name> <n>
//   node scout.mjs drop  <owner/name> <n> [@<file with the reason>]
//   node scout.mjs shape <owner/name> <n>           starts the Shaping session of one (./shape.mjs)
//   node scout.mjs close <owner/name>               closes the requests for insight whose data arrived
//   node scout.mjs list  <owner/name>
// `look` and `list` only read; the others write the memory, and `shape` starts a session beside it. What
// `look` runs is `git rev-parse`, `git remote get-url`, `gh auth token` (inside github-accounts.mjs), `gh repo view`,
// `gh issue list`, `gh pr list`, `gh run list` and a `gh api` read of one pull request's files. A tool,
// login, Claude folder, transcript, memory or file of .devbook/scout.json that is missing or fails is named in `problems`, what GitHub
// would have given is null, and the rest is still read.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appHomeFrom, claudeFolders, repositoryOfOrigin, settingsFrom, settingsPath } from "./agent-settings.mjs";
import {
  addLine, countedFrom, errorCandidates, folderCandidates, hasFailed, insightState, isAnswered, isFix, issueCandidates, issueRow, newTranscript, promptsFrom, questionsFor, short, stateKey,
  tokensFrom, toolsFrom, withInsight, workflowCandidates,
} from "./decide.mjs";
import { isRepository, runGh } from "./github-accounts.mjs";
import { inRepository } from "./in-repository.mjs";
import { Refusal, answer, close, memoryPath, readMemory, requestNow, save, unanswered, updateMemory } from "./memory.mjs";
import { quotasFrom, quotasPath } from "./quotas.mjs";
import { each, firstLine, folderFacts, git, missing, parsed, readText, run } from "./read-tools.mjs";
import { DECLARATION, readRepositoryData } from "./repository-data.mjs";
import { cloneFolder, shape } from "./shape.mjs";
import { countingPath, isCounting, usageFolder } from "./usage-counting.mjs";

const DAYS = 90;
const ISSUES_MAX = 500;
const PULL_REQUESTS_MAX = 200;
// The most a search of GitHub answers.
const SEARCH_MAX = 1000;
const RUNS_MAX = 200;
// How much of a transcript is read to find the folder its session started in.
const HEAD_BYTES = 256 * 1024;
// The one repository whose errors the IDE records.
const OWN_REPOSITORY = "jsdotnet/herdr-ide";
// How many arguments each command takes after the repository.
const TAKES = { look: [0, 0], save: [1, 1], later: [1, 1], drop: [1, 2], shape: [1, 1], close: [0, 0], list: [0, 0] };
const USAGE = "Usage: scout.mjs look <owner/name> | save <owner/name> @<file> | later <owner/name> <n> | drop <owner/name> <n> [@<file>] | shape <owner/name> <n> | close <owner/name> | list <owner/name>";

// --- GitHub --------------------------------------------------------------------------------------

// gh for one repository: `list` answers the parsed JSON, or null with a problem named.
function githubOf(repository, { appHome, problems }) {
  const gh = (args) => runGh(repository, args, { appHome, run });
  const failed = (r) => {
    if (missing.has("gh")) return { tool: "gh", problem: "gh is not installed or not on the PATH" };
    const login = r.code === 4 || /gh auth login|not signed in|not logged in|HTTP 401/i.test(`${r.error} ${r.stderr}`);
    return { tool: login ? "GitHub login" : "gh", problem: r.error };
  };
  const json = async (args, { otherwise = () => null } = {}) => {
    const r = await gh(args);
    const value = r.ok ? parsed(r.stdout) : otherwise(r);
    if (value === null) problems.push(r.ok ? { tool: "gh", problem: `gh ${args.slice(0, 2).join(" ")} answered no JSON` } : failed(r));
    return value;
  };
  return { gh, json, failed };
}

async function readIssues(repository, { json, problems, sinceDay }) {
  const list = async (state, ...search) => {
    // A repository without issues has none to read, which is no problem.
    const otherwise = (r) => (/disabled issues/i.test(r.stderr) ? [] : null);
    const rows = await json(["issue", "list", "--repo", repository, "--state", state, ...search, "--limit", String(ISSUES_MAX), "--json", "number,title,url,labels,updatedAt"], { otherwise });
    if (rows?.length === ISSUES_MAX) problems.push({ tool: "gh", problem: `only the newest ${ISSUES_MAX} ${state} issues were read` });
    return rows;
  };
  const [open, closed] = await Promise.all([list("open"), list("closed", "--search", `closed:>=${sinceDay}`)]);
  return open && closed ? { open, closed } : null;
}

// The newest pull requests merged into the default branch, with every file. One merged into a plan's
// branch is left out: it reaches the default branch in that plan's own pull request, and counts there.
async function readPullRequests(repository, { gh, json, failed, problems, sinceDay }) {
  const branch = (await json(["repo", "view", repository, "--json", "defaultBranchRef"]))?.defaultBranchRef?.name;
  if (!branch) return null;
  const merged = (since, limit, fields) => json(["pr", "list", "--repo", repository, "--state", "merged", "--base", branch, "--search", `merged:>=${since}`, "--limit", String(limit), "--json", fields]);
  // gh lists by when a pull request was opened, so the newest merged are found first, without files.
  const all = await merged(sinceDay, SEARCH_MAX, "number,mergedAt");
  if (!all?.length) return all;
  const kept = all.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt)).slice(0, PULL_REQUESTS_MAX);
  const rows = await merged(kept.at(-1).mergedAt, PULL_REQUESTS_MAX, "number,title,url,labels,mergedAt,changedFiles,files");
  if (!rows) return null;
  return each(rows, async (pr) => {
    const files = (pr.files ?? []).map((f) => f.path);
    // The list names at most 100 files of a pull request.
    if (files.length >= pr.changedFiles) return { ...pr, files };
    const r = await gh(["api", "--paginate", `repos/${repository}/pulls/${pr.number}/files?per_page=100`, "--jq", ".[].filename"]);
    if (!r.ok) problems.push(failed(r));
    return { ...pr, files: r.ok ? r.stdout.split(/\r?\n/).filter(Boolean) : files };
  });
}

const readRuns = (repository, { json }) =>
  json(["run", "list", "--repo", repository, "--limit", String(RUNS_MAX), "--json", "workflowName,status,conclusion,headBranch,url,updatedAt"]);

// --- Claude's transcripts ------------------------------------------------------------------------

// The folder a transcript's session started in, from its first lines; null when they name none or the
// file cannot be read.
async function startFolder(file) {
  let handle = null;
  try {
    handle = await fs.promises.open(file, "r");
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0);
    return parsed(/"cwd":("(?:[^"\\]|\\.)*")/.exec(buffer.toString("utf8", 0, bytesRead))?.[1] ?? "null");
  } catch {
    // Without its folder nothing tells whether it is this repository's, so it is no problem to name.
    return null;
  } finally {
    await handle?.close();
  }
}

const NEWLINE = 10;
const holds = (line, text) => line.includes(text);

// Hands `take` every line that holds a call, a failed answer or a prompt. A repository can have
// gigabytes of transcripts, so a line is looked through as bytes and only one of these is parsed.
async function readLines(file, take, { prompts = false } = {}) {
  const wanted = (line) => {
    if (holds(line, '"tool_result"')) return holds(line, '"is_error":true');
    return holds(line, '"tool_use"') || (prompts && (holds(line, '"type":"user"') || holds(line, '"queued_command"')));
  };
  const one = (line) => { if (wanted(line)) take(parsed(line.toString("utf8"))); };
  let rest = [];
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 1024 * 1024 })) {
    let from = 0;
    for (let end = chunk.indexOf(NEWLINE); end >= 0; end = chunk.indexOf(NEWLINE, from)) {
      const line = chunk.subarray(from, end);
      one(rest.length ? Buffer.concat([...rest, line]) : line);
      rest = [];
      from = end + 1;
    }
    if (from < chunk.length) rest.push(chunk.subarray(from));
  }
  if (rest.length) one(Buffer.concat(rest));
}

// The .jsonl files under `folder` written since `since`, as paths.
async function transcriptsUnder(folder, since, options) {
  // A Claude folder that never ran a session has no projects, and a session without sub-agents no folder.
  const names = await fs.promises.readdir(folder, options).catch(() => []);
  const files = await each(names.map(String).filter((n) => n.endsWith(".jsonl")), async (name) => {
    const file = path.join(folder, name);
    // Null for a file removed since the folder was read.
    const stat = await fs.promises.stat(file).catch(() => null);
    return stat?.mtimeMs >= since ? file : null;
  });
  return files.filter(Boolean);
}

// What the repository's sessions of the last days hold, from every Claude folder the settings name and
// `ownFolder`, the one this scout runs under. Prompts come from `ownFolder` alone, so no text moves to
// another account. `ownSession`, the scout's own, is left out: each round would be news to the next.
async function readTranscripts(repository, { appHome, home, ownFolder, ownSession, since, problems, belongs }) {
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const named = claudeFolders(settingsFrom(await readText(settingsPath(appHome)), { home }), home);
  const folders = named.some((f) => same(f, ownFolder)) ? named : [...named, ownFolder];
  const found = [];
  for (const folder of folders) {
    if (!fs.existsSync(folder)) {
      problems.push({ tool: "Claude folder", problem: `${folder} cannot be read` });
      continue;
    }
    const projects = await fs.promises.readdir(path.join(folder, "projects")).catch(() => []);
    const files = (await each(projects, (name) => transcriptsUnder(path.join(folder, "projects", name), since))).flat();
    found.push(...files.map((file) => ({ file, prompts: same(folder, ownFolder) })));
  }
  const started = await each(found, async (t) => ({ ...t, session: path.basename(t.file, ".jsonl"), cwd: await startFolder(t.file) }));
  const ours = await belongs(started.map((t) => t.cwd));
  return each(started.filter((t) => ours.has(t.cwd) && t.session !== ownSession), async ({ file, session, prompts }) => {
    const transcript = newTranscript(session);
    const read = (from, options) => readLines(from, (line) => addLine(transcript, line, options), options)
      .catch((e) => {
        // Only a file's own error has a code; anything else is a bug.
        if (!e.code) throw e;
        problems.push({ tool: "transcript", problem: `${from} cannot be read (${e.code})` });
      });
    await read(file, { prompts });
    // A sub-agent's calls are its session's; what it was told is no prompt of the person.
    for (const agent of await transcriptsUnder(path.join(path.dirname(file), session, "subagents"), since, { recursive: true })) {
      await read(agent);
    }
    return transcript;
  });
}

// Tells which of some folders are the repository's, asking git once for each that is still there. A
// removed worktree is known by its path alone.
function folderJudge(repository, problems) {
  const facts = new Map();
  return async (folders) => {
    const all = [...new Set(folders.filter(Boolean))];
    await each(all.filter((f) => !facts.has(f)), async (cwd) => facts.set(cwd, fs.existsSync(cwd) ? await folderFacts(cwd) : { cwd }));
    if (missing.has("git")) problems.push({ tool: "git", problem: "git is not installed or not on the PATH: a session's repository is taken from its folder's name" });
    return new Set(all.filter((f) => inRepository(repository, facts.get(f))));
  };
}

// --- the data that answers its questions ---------------------------------------------------------

const firstDay = (now) => new Date(now - DAYS * 24 * 60 * 60_000).toISOString().slice(0, 10);

// What the source of each of `questions` holds, by the question's id. The one source so far is the count
// of opened tool panes.
async function readCounted(questions, { appHome, now }) {
  if (!questions.length) return {};
  const names = await fs.promises.readdir(usageFolder(appHome)).catch(() => []);
  const days = names.map((name) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1]).filter(Boolean);
  const files = await each(days, async (day) => ({ day, text: await readText(`${usageFolder(appHome)}/${day}.json`) }));
  return { "tool-panes": countedFrom(files, { from: firstDay(now), on: isCounting(await readText(countingPath(appHome))) }) };
}

// --- what it remembers ---------------------------------------------------------------------------

function fileGiven(given) {
  if (!given.startsWith("@")) throw new Refusal(USAGE);
  try {
    return fs.readFileSync(given.slice(1), "utf8").replace(/^\uFEFF/, "");
  } catch (e) {
    throw new Refusal(`${given.slice(1)} cannot be read (${e.code}).`);
  }
}

function numberFrom(given) {
  if (!/^[1-9]\d*$/.test(given)) throw new Refusal(USAGE);
  return Number(given);
}

function remember(command, repository, [first, second]) {
  if (!isRepository(repository)) throw new Refusal(`"${repository ?? ""}" is no owner/name repository.`);
  const file = memoryPath(appHomeFrom(process.env, os.homedir()), repository);
  if (command === "list") return { repository, suggestions: readMemory(file) };
  const at = new Date().toISOString();
  if (command === "save") {
    const given = parsed(fileGiven(first));
    return { repository, saved: updateMemory(file, repository, (held) => save(held, given, at)).saved };
  }
  const n = numberFrom(first);
  const reason = second === undefined ? "" : short(fileGiven(second));
  const { suggestions } = updateMemory(file, repository, (held) => ({ suggestions: answer(held, n, command === "drop" ? "dropped" : "later", reason, at) }));
  return { repository, suggestion: suggestions.find((s) => s.n === n) };
}

async function closeAnswered(repository) {
  if (!isRepository(repository)) throw new Refusal(`"${repository ?? ""}" is no owner/name repository.`);
  const appHome = appHomeFrom(process.env, os.homedir());
  const now = Date.now();
  const questions = questionsFor(repository);
  const counted = await readCounted(questions, { appHome, now });
  const answered = questions.filter((q) => isAnswered(counted[q.id] ?? null));
  if (!answered.length) return { repository, closed: [] };
  return { repository, closed: updateMemory(memoryPath(appHome, repository), repository, (held) => close(held, answered, new Date(now).toISOString())).closed };
}

function startShaping(repository, given) {
  if (!isRepository(repository)) throw new Refusal(`"${repository ?? ""}" is no owner/name repository.`);
  return shape(repository, numberFrom(given), { env: process.env, home: os.homedir(), cwd: process.cwd(), run, git });
}

// --- one round -----------------------------------------------------------------------------------

async function look(given) {
  const home = os.homedir();
  const appHome = appHomeFrom(process.env, home);
  if (quotasFrom(await readText(quotasPath(appHome))).quotas.stopAll) return { stopAll: true };
  const repository = given ?? repositoryOfOrigin(await git(process.cwd(), "remote", "get-url", "origin"));
  if (!isRepository(repository)) {
    throw new Refusal(given ? `"${given}" is no owner/name repository.` : `No repository given, and this folder has no origin on GitHub. ${USAGE}`);
  }
  const problems = [];
  // Null when it cannot be read: without it nothing tells which candidates the person answered already.
  let remembered = null;
  try {
    remembered = readMemory(memoryPath(appHome, repository));
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    problems.push({ tool: "memory", problem: e.message });
  }
  const now = Date.now();
  const since = now - DAYS * 24 * 60 * 60_000;
  const sinceDay = firstDay(now);
  const questions = questionsFor(repository);
  const github = { ...githubOf(repository, { appHome, problems }), problems, sinceDay };
  const belongs = folderJudge(repository, problems);
  const [issues, pullRequests, runs, transcripts, usage, errors, counted, repositoryData] = await Promise.all([
    readIssues(repository, github),
    readPullRequests(repository, github),
    readRuns(repository, github),
    readTranscripts(repository, {
      appHome, home, ownFolder: process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), ownSession: process.env.CLAUDE_CODE_SESSION_ID, since, problems, belongs,
    }),
    // Null for a machine where Agent Usage has not run.
    readText(path.join(home, ".local", "state", "herdr-usage", "history.json")).then((text) => parsed(text)?.rows ?? null),
    // Null for another repository, and where the person has not switched error reporting on.
    repository.toLowerCase() === OWN_REPOSITORY ? readText(`${appHome}/herdr-ide/errors/index.json`).then((text) => parsed(text)?.errors ?? null) : null,
    readCounted(questions, { appHome, now }),
    // Null without a clone on this machine.
    cloneFolder(repository, { appHome, cwd: process.cwd(), git }).then((clone) => clone && readRepositoryData(clone, problems), (e) => {
      // Only a file's own error has a code; anything else is a bug.
      if (!e.code) throw e;
      problems.push({ tool: "Repositories list", problem: `it cannot be read (${e.code}), so the clone folder is not known` });
      return null;
    }),
  ]);
  const spending = usage && await belongs(usage.map((r) => r.project));
  const { tools, candidates, lastFailure } = toolsFrom(transcripts, { since });
  const prompts = promptsFrom(transcripts, { since });
  const suggestions = remembered ?? [];
  const insight = withInsight(unanswered([
    ...issueCandidates(issues?.open ?? []), ...folderCandidates(pullRequests ?? []), ...workflowCandidates(runs ?? []), ...candidates, ...errorCandidates(errors ?? {}),
  ], suggestions), { questions, counted, suggestions, now });
  const told = [...new Map(problems.map((p) => [`${p.tool} ${p.problem}`, p])).values()]
    .sort((a, b) => `${a.tool} ${a.problem}`.localeCompare(`${b.tool} ${b.problem}`));
  return {
    stopAll: false,
    repository,
    state: stateKey({ issues: issues && [...issues.open, ...issues.closed], pullRequests, runs, lastFailure, prompts, errors, remembers: remembered !== null, insight: insightState({ questions, counted, suggestions, now }), repositoryData, refused: told.filter((p) => p.tool === DECLARATION).map((p) => p.problem) }),
    since: sinceDay,
    candidates: remembered && [...insight.candidates, ...requestNow(insight.requests, remembered), ...unanswered(insight.stops, remembered)],
    waiting: insight.waiting,
    answered: insight.answered,
    suggested: remembered && remembered.map(({ at, made, returned, links, session, ...s }) => s),
    issues: issues && { open: issues.open.length, closed: issues.closed.map(issueRow) },
    pullRequests: pullRequests && { merged: pullRequests.length, fixes: pullRequests.filter(isFix).length },
    runs: runs && { read: runs.length, failed: runs.filter(hasFailed).length },
    sessions: { read: transcripts.length, tools },
    prompts,
    tokens: spending && tokensFrom(usage.filter((r) => spending.has(r.project)), sinceDay),
    errors: errors && Object.keys(errors).length,
    repositoryData,
    problems: told,
  };
}

try {
  const [command, repository, ...rest] = process.argv.slice(2);
  const [least, most] = Object.hasOwn(TAKES, command ?? "") ? TAKES[command] : [1, 0];
  if (rest.length < least || rest.length > most) throw new Refusal(USAGE);
  const work = { look: () => look(repository), shape: () => startShaping(repository, rest[0]), close: () => closeAnswered(repository) }[command] ?? (() => remember(command, repository, rest));
  process.stdout.write(`${JSON.stringify(await work(), null, 2)}\n`);
} catch (e) {
  // Anything but a refusal is a bug and shows its stack, which the plugin's tool-failure hook looks for.
  process.stderr.write(`${e instanceof Refusal ? e.message : e.stack}\n`);
  process.exitCode = 1;
}
