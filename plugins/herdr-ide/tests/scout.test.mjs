// The scout's script: what it concludes about issues, folders, workflows, tool calls and prompts, what
// a round runs, and that it writes nothing. What it remembers is in scout-memory.test.mjs.
//   node --test plugins/herdr-ide/tests/scout.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  NAMED, PROMPTS_MAX, PROMPT_LENGTH, addLine, errorCandidates, folderCandidates, isFix, newTranscript, promptsFrom, stateKey, toolsFrom, typedText, workflowCandidates,
} from "../skills/scout/assets/decide.mjs";
import { programOf } from "../skills/scout/assets/shell-program.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "scout", "assets", "scout.mjs");
const DAY = 24 * 60 * 60_000;
const daysAgo = (days) => new Date(Date.now() - days * DAY).toISOString();

// --- folders -------------------------------------------------------------------------------------

let next = 1;
const merged = (title, ...files) => ({ number: next++, title, labels: [], files });
const fix = (...files) => merged("fix: it", ...files);
const feat = (...files) => merged("feat: it", ...files);
const folders = (prs) => folderCandidates(prs).map((c) => c.subject);

test("a fix opens with fix, or has the label bug", () => {
  const is = (title, ...labels) => isFix({ title, labels: labels.map((name) => ({ name })) });
  assert.deepEqual(["fix: a", "fix(app): a", "Fix a", "Fixes a"].map((t) => is(t)), [true, true, true, true]);
  assert.deepEqual(["feat: fix a", "fixture: a", "prefix a"].map((t) => is(t)), [false, false, false]);
  assert.equal(is("Repair a", "Bug"), true);
  assert.equal(is("Repair a", "debug"), false);
});

test("a folder needs three merged fixes", () => {
  const rest = Array.from({ length: 6 }, () => feat("other/b.js"));
  assert.deepEqual(folders([fix("src/a.js"), fix("src/a.js"), ...rest]), []);
  assert.deepEqual(folders([fix("src/a.js"), fix("src/a.js"), fix("src/a.js"), ...rest]), ["src"]);
});

test("a folder's share of fixes is at least 1.5 times the repository's", () => {
  // The repository: 4 fixes of 12. src: 3 of 6, exactly 1.5 times that; with a seventh it is less.
  const prs = [...Array.from({ length: 3 }, () => fix("src/a.js")), ...Array.from({ length: 3 }, () => feat("src/a.js")), fix("b.js"), ...Array.from({ length: 5 }, () => feat("b.js"))];
  assert.deepEqual(folders(prs), ["src"]);
  assert.deepEqual(folders([...prs.slice(0, -1), feat("src/a.js")]), []);
});

test("of a folder and its parent that rest on the same pull requests only the deeper one is reported", () => {
  const rest = Array.from({ length: 12 }, () => feat("other/b.js"));
  const deep = Array.from({ length: 3 }, () => fix("src/ui/a.js"));
  assert.deepEqual(folders([...deep, ...rest]), ["src/ui"]);
  assert.deepEqual(folders([...deep, fix("src/c.js"), ...rest]), ["src", "src/ui"]);
});

test("a folder's candidate names its fixes and both shares", () => {
  const prs = [fix("src/a.js", "src/b.js"), fix("src/a.js"), fix("src/a.js"), ...Array.from({ length: 3 }, () => feat("b.js"))];
  const [found] = folderCandidates(prs);
  assert.deepEqual([found.key, found.occurrences, found.evidence.pullRequests, found.evidence.repository], ["folder:src", 3, 3, { fixes: 3, pullRequests: 6 }]);
  assert.deepEqual(found.evidence.fixes.map((f) => f.number), prs.slice(0, 3).map((p) => p.number));
});

test("a folder's newest occurrence is its last fix, not a later feature", () => {
  const at = (pr, day) => ({ ...pr, mergedAt: `2026-12-0${day}T00:00:00Z` });
  const prs = [at(fix("src/a.js"), 1), at(fix("src/a.js"), 3), at(fix("src/a.js"), 2), at(feat("src/a.js"), 4), ...Array.from({ length: 4 }, () => at(feat("b.js"), 5))];
  assert.deepEqual(folderCandidates(prs).map((c) => c.latest), ["2026-12-03T00:00:00Z"]);
});

// --- workflows and errors ------------------------------------------------------------------------

const ran = (workflowName, conclusion, days = 1) => ({ workflowName, conclusion, status: "completed", headBranch: "main", url: "u", updatedAt: daysAgo(days) });

test("a workflow is a candidate when it failed three times", () => {
  const runs = [ran("CI", "failure"), ran("CI", "timed_out"), ran("CI", "startup_failure"), ran("CI", "success"), ran("Lint", "failure"), ran("Lint", "failure"), ran("Lint", "cancelled")];
  assert.deepEqual(workflowCandidates(runs).map((c) => [c.key, c.occurrences, c.evidence.runs]), [["workflow:CI", 3, 4]]);
});

test("a recorded error is a candidate when it was seen three times", () => {
  const error = (count) => ({ component: "backlog-area", operation: "load", message: "x is not a function", count, firstSeen: daysAgo(3), lastSeen: daysAgo(1) });
  assert.deepEqual(errorCandidates({ aa: error(3), bb: error(2) }).map((c) => c.key), ["error:aa"]);
});

// --- transcripts ---------------------------------------------------------------------------------

const call = (id, command, tool = "Bash", at = daysAgo(1)) => ({ type: "assistant", timestamp: at, message: { content: [{ type: "tool_use", id, name: tool, input: { command } }] } });
const answer = (id, failed, content = "Exit code 1") => ({ type: "user", timestamp: daysAgo(1), message: { content: [{ type: "tool_result", tool_use_id: id, is_error: failed, content }] } });
const transcript = (session, lines, options) => {
  const t = newTranscript(session);
  for (const line of lines) addLine(t, line, options);
  return t;
};

test("a tool is a candidate when the same kind of call failed in three sessions", () => {
  const session = (n, command) => transcript(`s${n}`, [call(`c${n}`, command), answer(`c${n}`, true)]);
  const three = [session(1, "git push"), session(2, "cd /x && git push origin main"), session(3, "git -C /x push")];
  assert.deepEqual(toolsFrom(three).candidates.map((c) => [c.key, c.occurrences]), [["tool:Bash: git push", 3]]);
  assert.deepEqual(toolsFrom([...three.slice(0, 2), session(4, "git pull")]).candidates, []);
  const often = transcript("s1", [1, 2, 3].flatMap((n) => [call(`o${n}`, "git push"), answer(`o${n}`, true)]));
  assert.deepEqual(toolsFrom([often]).candidates, []);
});

test("a candidate counts every session and names the newest five", () => {
  const seven = Array.from({ length: 7 }, (_, i) => transcript(`s${i}`, [call(`c${i}`, "git push", "Bash", daysAgo(i)), answer(`c${i}`, true)]));
  const [found] = toolsFrom(seven).candidates;
  assert.deepEqual([NAMED, found.occurrences, found.evidence.sessions], [5, 7, ["s0", "s1", "s2", "s3", "s4"]]);
});

test("a session that goes on failing is no newer occurrence, another session is", () => {
  const failed = (session, ...days) => transcript(session, days.flatMap((d) => [call(`${session}-${d}`, "git push", "Bash", `2026-12-0${d}T00:00:00Z`), answer(`${session}-${d}`, true)]));
  const latest = (...sessions) => toolsFrom(sessions).candidates[0].latest;
  const [a, b] = [failed("a", 1), failed("b", 2)];
  assert.equal(latest(a, b, failed("c", 3)), "2026-12-03T00:00:00Z");
  assert.equal(latest(a, b, failed("c", 3, 5)), "2026-12-03T00:00:00Z");
  assert.equal(latest(a, b, failed("c", 3, 5), failed("d", 4)), "2026-12-04T00:00:00Z");
});

test("calls and failed calls are counted per tool, one copied into another session once", () => {
  const lines = [call("a", "ls"), answer("a", true), call("b", "ls"), answer("b", false), call("c", "", "Read"), answer("c", true)];
  const { tools } = toolsFrom([transcript("s1", lines), transcript("s2", lines), transcript("s3", lines)]);
  assert.deepEqual(tools, [{ tool: "Bash", calls: 2, failed: 1 }, { tool: "Read", calls: 1, failed: 1 }]);
});

test("a call the person refused, or that was skipped, did not fail", () => {
  const refusals = ["The user doesn't want to proceed with this tool use.", "[Tool call skipped: the turn paused]", "<tool_use_error>Cancelled: parallel tool call Bash errored</tool_use_error>"];
  const lines = refusals.flatMap((text, i) => [call(`r${i}`, "ls"), answer(`r${i}`, true, text)]);
  assert.deepEqual(toolsFrom([transcript("s1", lines)]).tools, [{ tool: "Bash", calls: 3, failed: 0 }]);
});

test("no text of a call or its answer is passed on", () => {
  const three = [1, 2, 3].map((n) => transcript(`s${n}`, [call(`c${n}`, "curl https://secret.example --token abc"), answer(`c${n}`, true, "the secret answer")]));
  const said = JSON.stringify(toolsFrom(three));
  assert.match(said, /tool:Bash: curl/);
  assert.doesNotMatch(said, /secret|abc/);
});

test("a shell call is known by the program that decided how it ended", () => {
  const bash = (command) => programOf("Bash", { command });
  const known = {
    "npm test": "npm test", "cat a; git status": "git status", "cat a\ngh pr view 3 --json x | head -5": "head", "A=1 timeout 60 node x.mjs && echo ok": "node",
    "/usr/bin/grep 'a; b' c": "grep", "python - <<'E'\nimport x; y\nE": "python", "cat <<E > f\na\nE\nnode f": "node", "ls # then; git push": "ls", "echo $(git push; ls)": null,
    "for f in *; do cat $f; done": null, "cd /x": null, "": null,
  };
  for (const [command, program] of Object.entries(known)) assert.equal(bash(command), program, command);
  assert.equal(programOf("PowerShell", { command: "Set-Location C:\\x; & 'C:\\bin\\git.exe' push" }), "git push");
  assert.equal(programOf("Read", { file_path: "/x" }), "");
});

// --- prompts -------------------------------------------------------------------------------------

const said = (text, over = {}) => ({ type: "user", timestamp: daysAgo(1), origin: { kind: "human" }, turnOrigin: "human", message: { content: text }, ...over });
const prompts = (lines) => promptsFrom([transcript("s1", lines, { prompts: true })]).map((p) => p.text);

test("only what the person typed is a prompt", () => {
  const not = [
    said("meta", { isMeta: true }), said("a sub-agent's", { isSidechain: true }), said("a summary", { isCompactSummary: true }),
    said("the app's", { hostSaysNotTyped: true }), said("a button's", { textNotTyped: true }), said("a comment's", { mayNotBeTyped: true }),
    said("a peer's", { origin: { kind: "peer" } }), said("a task's", { origin: { kind: "task-notification" } }), said("the session that started it", { origin: undefined, turnOrigin: "host_synthetic" }),
    said("a nested session's", { origin: undefined, nestedSession: true }),
    said('<hc from="t4 lead">merged</hc>'), said("<local-command-stdout>output</local-command-stdout>"), said("<bash-stdout>output</bash-stdout><bash-stderr></bash-stderr>"),
    said("[Request interrupted by user]"), said("A review note waits on a.js: act on it"), said("<ci-monitor-event>failed</ci-monitor-event>"),
    { type: "attachment", timestamp: daysAgo(1), attachment: { type: "queued_command", prompt: "a peer's", origin: { kind: "peer" } } },
  ];
  assert.deepEqual(prompts(not), []);
  assert.deepEqual(prompts([...not, said("fix it")]), ["fix it"]);
});

test("a prompt is read from every form it is kept in", () => {
  assert.deepEqual(prompts([said([{ type: "text", text: "<system-reminder>\nx\n</system-reminder>" }, { type: "text", text: "open\nthe PR" }, { type: "image" }])]), ["open the PR"]);
  assert.deepEqual(prompts([said("<command-message>loop</command-message>\n<command-name>/loop</command-name>\n<command-args>/my:pm o/app</command-args>")]), ["/loop /my:pm o/app"]);
  assert.deepEqual(prompts([said("an old version's", { origin: undefined, turnOrigin: undefined })]), ["an old version's"]);
  assert.deepEqual(prompts([{ type: "attachment", timestamp: daysAgo(1), attachment: { type: "queued_command", prompt: "wait", origin: { kind: "human" } } }]), ["wait"]);
});

test("the newest 200 prompts are given, each once and cut at 300 characters, with their session", () => {
  const lines = Array.from({ length: 230 }, (_, i) => said(`p${i}`, { timestamp: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }));
  const all = promptsFrom([transcript("s1", lines, { prompts: true }), transcript("copy", lines, { prompts: true })]);
  assert.deepEqual([all.length, all[0].text, all.at(-1).text, all[0].session], [PROMPTS_MAX, "p229", "p30", "s1"]);
  assert.deepEqual([PROMPTS_MAX, PROMPT_LENGTH, typedText("x".repeat(400)).length], [200, 300, 300]);
});

// --- the state -----------------------------------------------------------------------------------

test("the state changes with something new in a source, and not when an old row drops out", () => {
  const base = {
    issues: [{ updatedAt: daysAgo(5) }, { updatedAt: daysAgo(80) }], pullRequests: [{ mergedAt: daysAgo(4) }, { mergedAt: daysAgo(89) }],
    runs: [ran("CI", "success", 2), ran("CI", "failure", 9)], lastFailure: daysAgo(3), prompts: [{ at: daysAgo(3) }, { at: daysAgo(70) }], errors: { aa: { lastSeen: daysAgo(6) } },
  };
  const key = stateKey(base);
  for (const source of ["issues", "pullRequests", "runs", "prompts"]) assert.equal(stateKey({ ...base, [source]: base[source].slice(0, 1) }), key, source);
  assert.equal(stateKey({ ...base, runs: [{ ...ran("CI", "", 0), status: "in_progress" }, ...base.runs] }), key);
  const now = daysAgo(0);
  const news = {
    issues: [{ updatedAt: now }], pullRequests: [{ mergedAt: now }], runs: [ran("CI", "success", 0)], lastFailure: now, prompts: [{ at: now }], errors: { aa: { lastSeen: now } },
  };
  for (const [source, value] of Object.entries(news)) assert.notEqual(stateKey({ ...base, [source]: value }), key, source);
  assert.notEqual(stateKey({ ...base, issues: null }), key);
  assert.notEqual(stateKey({ ...base, remembers: false }), key);
});

// --- the script, run as a session runs it, with stand-ins for git and gh -------------------------

// The only commands scout.mjs may run.
const READS = [
  /^git -C \S+ rev-parse --path-format=absolute --git-common-dir$/, /^git -C \S+ remote get-url origin$/,
  /^gh auth token --hostname github\.com( --user \S+)?$/,
  /^gh repo view o\/app --json defaultBranchRef$/,
  /^gh issue list --repo o\/app --state open --limit 500 --json [\w,]+$/,
  /^gh issue list --repo o\/app --state closed --search closed:>=[\d-]+ --limit 500 --json [\w,]+$/,
  /^gh pr list --repo o\/app --state merged --base main --search merged:>=[\w:.-]+ --limit \d+ --json [\w,]+$/,
  /^gh api --paginate repos\/o\/app\/pulls\/\d+\/files\?per_page=100 --jq \.\[\]\.filename$/,
  /^gh run list --repo o\/app --limit 200 --json [\w,]+$/,
];

// Loaded before the script: every program it starts and every call that could write a file is logged,
// and execFile answers from the scenario instead of starting anything. An answer belongs to the first
// key its command line opens with.
const STAND_INS = `
import child from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const { answers, missing, log } = JSON.parse(process.env.STAND_INS);
const write = fs.writeSync;
const to = fs.openSync(log, "a");
const say = (kind, text) => write(to, JSON.stringify([kind, text]) + "\\n");
child.execFile = (command, args, options, done) => {
  const line = [command, ...args].join(" ").replaceAll("\\\\", "/");
  say("run", line);
  if (!options.timeout) say("write", "no time limit on " + line);
  if (missing.includes(command)) return void setImmediate(done, Object.assign(new Error("spawn " + command + " ENOENT"), { code: "ENOENT" }), "", "");
  const a = answers.find(([start]) => line.startsWith(start))?.[1] ?? { code: 1, stderr: "no answer for " + line };
  setImmediate(done, a.code ? Object.assign(new Error("exit"), { code: a.code }) : null, a.stdout ?? "", a.stderr ?? "");
};
for (const name of ["exec", "spawn", "fork", "execSync", "execFileSync", "spawnSync"]) child[name] = (c) => { say("run", name + " " + c); throw new Error(name); };
const writes = ["writeFile", "appendFile", "mkdir", "mkdtemp", "rm", "rmdir", "unlink", "rename", "copyFile", "cp", "truncate", "ftruncate", "write", "writev", "symlink", "link", "chmod", "chown", "utimes", "createWriteStream"];
const refuse = (name) => (target) => { say("write", name + " " + target); throw new Error(name); };
for (const name of writes) {
  if (fs[name]) fs[name] = refuse(name);
  if (fs[name + "Sync"]) fs[name + "Sync"] = refuse(name + "Sync");
  if (fs.promises[name]) fs.promises[name] = refuse("promises." + name);
}
for (const [on, name] of [[fs, "open"], [fs, "openSync"], [fs.promises, "open"]]) {
  const real = on[name];
  on[name] = (file, flags, ...rest) => (flags === undefined || typeof flags === "function" || flags === "r" || flags === fs.constants.O_RDONLY ? real.call(on, file, flags, ...rest) : refuse(name)(file));
}
syncBuiltinESMExports();
`;

const ok = (value) => ({ code: 0, stdout: typeof value === "string" ? `${value}\n` : JSON.stringify(value) });
const jsonl = (cwd, lines) => [{ type: "queue-operation" }, ...lines].map((l) => JSON.stringify({ ...l, cwd })).join("\n");
const failing = (id, prompt) => [said(prompt), call(id, "git push"), answer(id, true)];

// One round over a home folder with the Default account, an account "work", and sessions of o/app and
// of another repository. `answers` go before the scenario's own, by the start of a command line.
function scenario({ missing = [], answers = [], files = {}, env = {}, args = ["look", "o/app"], cwd = "", dated = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scout-"));
  const home = path.join(root, "home");
  try {
    const put = (file, text, days = 0) => {
      fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
      fs.writeFileSync(path.join(home, file), text);
      const at = new Date(Date.now() - days * DAY);
      fs.utimesSync(path.join(home, file), at, at);
    };
    const clone = path.join(home, "clones", "renamed");
    fs.mkdirSync(clone, { recursive: true });
    put("herdr/backlog/agent-settings.json", JSON.stringify({ accounts: [{ id: "work", name: "Work", provider: "claude", configDir: path.join(home, "work") }] }));
    // One in a clone whose origin is o/app, one in a removed worktree, one of the other account.
    put(".claude/projects/clone/s1.jsonl", jsonl(clone, failing("c1", "typed in s1")));
    put(".claude/projects/gone/s2.jsonl", jsonl("/worktrees/claude/app/gone", [said("typed in s2")]));
    put(".claude/projects/gone/s2/subagents/agent-a.jsonl", jsonl("/worktrees/claude/app/gone", failing("c2", "told to a sub-agent")));
    put("work/projects/gone/s3.jsonl", jsonl("/worktrees/claude/app/gone", failing("c3", "typed under work")));
    put(".claude/projects/other/s4.jsonl", jsonl("/worktrees/claude/other/x", failing("c4", "typed elsewhere")));
    put(".claude/projects/clone/own.jsonl", jsonl(clone, failing("c5", "typed to the scout")));
    put(".claude/projects/clone/old.jsonl", jsonl(clone, failing("c6", "typed long ago")), 100);
    const row = (project, model) => ({ d: daysAgo(1).slice(0, 10), project, model, n: 1, in: 2, out: 3, cr: 4, cw: 5 });
    put(".local/state/herdr-usage/history.json", JSON.stringify({ v: 1, rows: [row("/worktrees/claude/app/gone", "m1"), row("/worktrees/claude/other/x", "m2")] }));
    for (const [file, text] of Object.entries(files)) put(file, text);
    for (const [file, [text, days]] of Object.entries(dated)) put(file, text, days);

    const pr = (number, over = {}) => ({ number, title: "fix: it", url: `p${number}`, labels: [], mergedAt: daysAgo(number), changedFiles: 1, files: [{ path: "src/a.js" }], ...over });
    const all = [
      ...answers,
      ["gh repo view", ok({ defaultBranchRef: { name: "main" } })],
      ["gh issue list --repo o/app --state open", ok([{ number: 7, title: "It breaks", url: "u7", labels: [], updatedAt: daysAgo(2) }])],
      ["gh issue list --repo o/app --state closed", ok([{ number: 5, title: "It broke", url: "u5", labels: [{ name: "bug" }], updatedAt: daysAgo(9) }])],
      ["gh pr list", ok([pr(1), pr(2), pr(3, { changedFiles: 101, files: [{ path: "b.js" }] }), ...[4, 5, 6].map((n) => pr(n, { title: "feat: it", files: [{ path: "b.js" }] }))])],
      ["gh api", ok("src/a.js\nsrc/b.js")],
      ["gh run list", ok([1, 2, 3].map(() => ran("CI", "failure")))],
      [`git -C ${clone.replaceAll("\\", "/")} rev-parse`, ok(`${clone}/.git`)],
      [`git -C ${clone.replaceAll("\\", "/")} remote`, ok("git@github.com:o/app.git")],
    ];
    fs.writeFileSync(path.join(root, "stand-ins.mjs"), STAND_INS);
    const log = path.join(root, "log");
    fs.writeFileSync(log, "");
    const tree = () => fs.readdirSync(home, { recursive: true }).map(String).sort();
    const before = tree();
    const { CLAUDE_CONFIG_DIR, ...base } = process.env;
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(path.join(root, "stand-ins.mjs")).href, SCRIPT, ...args], {
      cwd: path.join(home, cwd), encoding: "utf8",
      env: {
        ...base, HOME: home, USERPROFILE: home, HERDR_APP_HOME: path.join(home, "herdr"), CLAUDE_CODE_SESSION_ID: "own", STAND_INS: JSON.stringify({ answers: all, missing, log }),
        ...Object.fromEntries(Object.entries(env).map(([name, folder]) => [name, path.join(home, folder)])),
      },
    });
    const logged = fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    return {
      code: r.status, stderr: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null,
      ran: logged.filter(([kind]) => kind === "run").map(([, line]) => line),
      wrote: [...logged.filter(([kind]) => kind === "write").map(([, line]) => line), ...tree().filter((f) => !before.includes(f))],
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const texts = (out) => out.prompts.map((p) => p.text).sort();

test("a round names a candidate from every source", () => {
  const { out, stderr } = scenario();
  assert.ok(out, stderr);
  assert.deepEqual(out.candidates.map((c) => c.key), ["issue:7", "folder:src", "workflow:CI", "tool:Bash: git push"]);
  assert.deepEqual(out.candidates.at(-1).evidence.sessions.sort(), ["s1", "s2", "s3"]);
  assert.deepEqual(out.candidates[1].evidence.fixes.map((f) => f.url), ["p1", "p2", "p3"]);
  assert.deepEqual([out.issues.open, out.issues.closed.map((i) => i.number), out.pullRequests, out.runs], [1, [5], { merged: 6, fixes: 3 }, { read: 3, failed: 3 }]);
  assert.deepEqual(out.tokens, [{ model: "m1", replies: 1, input: 2, output: 3, cacheRead: 4, cacheWrite: 5 }]);
  assert.deepEqual(out.problems, []);
});

const MEMORY = "herdr/backlog/scout/o__app.json";
const memory = (...suggestions) => JSON.stringify({ version: 1, repository: "o/app", suggestions });
const held = (n, key, over = {}) => ({ n, key, title: `t${n}`, evidence: "e", occurrences: 3, latest: daysAgo(1), status: "open", at: daysAgo(1), ...over });

test("a candidate suggested before is left out, one that may come back says what it was", () => {
  const { out, stderr } = scenario({ files: { [MEMORY]: memory(
    held(1, "issue:7", { occurrences: 1 }), held(2, "folder:src", { status: "later", latest: daysAgo(50) }),
    held(3, "workflow:CI", { status: "dropped", occurrences: 2 }), held(4, "tool:Bash: git push", { status: "dropped", occurrences: 1, reason: "no" }), held(5, "request:open-prs"),
  ) } });
  assert.ok(out, stderr);
  assert.deepEqual(out.candidates.map((c) => [c.key, c.remembered]), [
    ["folder:src", { n: 2, title: "t2", status: "later", occurrences: 3 }], ["tool:Bash: git push", { n: 4, title: "t4", status: "dropped", occurrences: 1, reason: "no" }],
  ]);
  assert.deepEqual(out.suggested.map((s) => [s.n, s.key]), [[1, "issue:7"], [2, "folder:src"], [3, "workflow:CI"], [4, "tool:Bash: git push"], [5, "request:open-prs"]]);
});

test("a memory that cannot be read gives no candidates, is named, and stays as it is", () => {
  const { out, wrote } = scenario({ files: { [MEMORY]: "{ not json" } });
  assert.deepEqual([out.candidates, out.suggested, out.problems.map((p) => p.tool), out.issues.open, wrote], [null, null, ["memory"], 1, []]);
});

test("prompts come only from the Claude folder the scout runs under, and never from its own session", () => {
  assert.deepEqual(texts(scenario().out), ["typed in s1", "typed in s2"]);
  assert.deepEqual(texts(scenario({ env: { CLAUDE_CONFIG_DIR: "work" } }).out), ["typed under work"]);
});

test("the script runs nothing outside its read-only list, limits each call and writes no file", () => {
  const chosen = { "herdr/backlog/github-accounts.json": JSON.stringify({ "o/app": "me" }) };
  for (const given of [{}, { files: chosen, answers: [["gh auth token", ok("gho_standin")]] }, { missing: ["git"] }, { missing: ["gh"] }]) {
    const { code, stderr, ran: lines, wrote } = scenario(given);
    assert.equal(code, 0, stderr);
    assert.ok(lines.length > 0);
    assert.deepEqual(lines.filter((line) => !READS.some((read) => read.test(line))), []);
    assert.deepEqual(wrote, []);
  }
});

test("only pull requests into the default branch are read, so a plan's change counts once", () => {
  const { ran: lines } = scenario({ answers: [["gh repo view", ok({ defaultBranchRef: { name: "trunk" } })]] });
  const lists = lines.filter((l) => l.startsWith("gh pr list"));
  assert.equal(lists.length, 2);
  for (const line of lists) assert.match(line, / --base trunk /);
});

test("of more than 200 merged pull requests the newest 200 are read", () => {
  const many = Array.from({ length: 230 }, (_, i) => ({ number: i + 1, mergedAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
  const { ran: lines } = scenario({ answers: [["gh pr list --repo o/app --state merged --base main --search merged:>=2026-12-01T00:30:00.000Z --limit 200", ok([])], ["gh pr list", ok(many)]] });
  assert.ok(lines.some((l) => l.includes("merged:>=2026-12-01T00:30:00.000Z --limit 200 ")), lines.join("\n"));
});

test("without gh, or without a GitHub login, the sessions are still read", () => {
  const signedOut = { code: 4, stderr: "To get started with GitHub CLI, please run:  gh auth login" };
  for (const [given, tool] of [[{ missing: ["gh"] }, "gh"], [{ answers: [["gh ", signedOut]] }, "GitHub login"]]) {
    const { out } = scenario(given);
    assert.deepEqual([out.issues, out.pullRequests, out.runs, [...new Set(out.problems.map((p) => p.tool))]], [null, null, null, [tool]]);
    assert.deepEqual(out.candidates.map((c) => c.kind), ["tool"]);
  }
});

test("one GitHub read that fails is named, and the others stand", () => {
  const { out } = scenario({ answers: [["gh run list", { code: 1, stderr: "HTTP 502" }]] });
  assert.deepEqual([out.runs, out.issues.open, out.pullRequests.merged, out.problems.map((p) => p.tool)], [null, 1, 6, ["gh"]]);
});

test("a repository without issues has none, and no problem", () => {
  const { out } = scenario({ answers: [["gh issue list", { code: 1, stderr: "the 'o/app' repository has disabled issues" }]] });
  assert.deepEqual([out.issues, out.problems], [{ open: 0, closed: [] }, []]);
});

test("without git a session's repository is its folder's name", () => {
  const { out } = scenario({ missing: ["git"] });
  assert.deepEqual([texts(out), out.problems.map((p) => p.tool)], [["typed in s2"], ["git"]]);
});

test("a Claude folder of the settings that is not there is named", () => {
  const accounts = [{ id: "away", name: "Away", provider: "claude", configDir: "/no/such/folder" }];
  const { out } = scenario({ files: { "herdr/backlog/agent-settings.json": JSON.stringify({ accounts }) } });
  assert.deepEqual([texts(out), out.problems.map((p) => p.tool)], [["typed in s1", "typed in s2"], ["Claude folder"]]);
});

test("a transcript that cannot be read is named, and the others stand", () => {
  // A folder named like a transcript: opening it works or fails by platform, reading it fails on all.
  const { out, stderr } = scenario({ files: { ".claude/projects/clone/bad.jsonl/x": "", ".claude/projects/gone/s2/subagents/bad.jsonl/x": "" } });
  assert.ok(out, stderr);
  assert.deepEqual([texts(out), out.problems.map((p) => p.tool)], [["typed in s1", "typed in s2"], ["transcript"]]);
});

test("the recorded errors are read for JSdotNet/herdr-ide alone", () => {
  const files = { "herdr/herdr-ide/errors/index.json": JSON.stringify({ version: 1, errors: { aa: { component: "c", message: "m", count: 4, firstSeen: daysAgo(2), lastSeen: daysAgo(1) } } }) };
  const kinds = (args) => scenario({ files, args }).out.candidates.filter((c) => c.kind === "error").map((c) => c.key);
  assert.deepEqual(kinds(["look", "JSdotNet/herdr-ide"]), ["error:aa"]);
  assert.deepEqual(kinds(["look", "o/app"]), []);
});

test("a fix-prone tool pane waits on the counts, and a request takes its place, for JSdotNet/herdr-ide alone", () => {
  const folder = "plugins/herdr-ide/mods/backlog-delivery";
  const prs = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, title: n < 4 ? "fix: it" : "feat: it", url: `p${n}`, labels: [], mergedAt: daysAgo(n), changedFiles: 1, files: [{ path: n < 4 ? `${folder}/a.js` : "b.js" }] }));
  const day = (n) => [`herdr/herdr-ide/usage/${daysAgo(n).slice(0, 10)}.json`, JSON.stringify({ version: 1, toolTabs: { delivery: 2 } })];
  const round = (repository, files = {}) => {
    const { out, stderr, wrote } = scenario({ args: ["look", repository], files, answers: [["gh pr list", ok(prs)]] });
    assert.ok(out, stderr);
    assert.deepEqual(wrote, []);
    return out;
  };
  const kinds = (out) => out.candidates.filter((c) => ["folder", "insight"].includes(c.kind)).map((c) => c.key);
  const blind = round("JSdotNet/herdr-ide");
  const on = (out) => out.candidates.find((c) => c.kind === "insight").evidence.switch.on;
  assert.deepEqual([on(blind), on(round("JSdotNet/herdr-ide", COUNTING))], [false, true]);
  assert.deepEqual([kinds(blind), blind.waiting], [["insight:tool-panes"], [`folder:${folder}`]]);
  const week = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(day));
  const sees = round("JSdotNet/herdr-ide", { ...week, "herdr/backlog/scout/JSdotNet__herdr-ide.json": memory(held(1, "insight:tool-panes")) });
  assert.deepEqual([kinds(sees), sees.waiting, sees.answered], [[`folder:${folder}`], [], [1]]);
  assert.deepEqual(sees.candidates.find((c) => c.kind === "folder").use, { days: 7, opened: { plan: 0, delivery: 14 } });
  assert.deepEqual(kinds(round("o/app")), [`folder:${folder}`]);
});

const usageDays = (from, to) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`herdr/herdr-ide/usage/${daysAgo(from + i).slice(0, 10)}.json`, '{"version":1,"toolTabs":{"plan":1}}']));
const COUNTING = { "herdr/herdr-ide/usage-counting.json": '{"mode":"on"}' };

test("quiet counts lead to the suggestion to stop only while the switch is on, and an answer changes the state", () => {
  const still = [["gh issue list", ok([])], ["gh pr list", ok([])], ["gh run list", ok([])]];
  const same = { ".claude/projects/clone/s1.jsonl": "", ".claude/projects/gone/s2.jsonl": "", ".claude/projects/gone/s2/subagents/agent-a.jsonl": "", "work/projects/gone/s3.jsonl": "" };
  const round = (files) => scenario({ args: ["look", "JSdotNet/herdr-ide"], answers: still, files: { ...same, ...files } }).out;
  const [off, on, answered, quiet, unread] = [{}, COUNTING, { ...COUNTING, ...usageDays(1, 7) }, { ...COUNTING, ...usageDays(1, 35) }, usageDays(1, 35)].map(round);
  assert.deepEqual([off, on, answered, quiet, unread].map((out) => out.candidates.map((c) => c.key)), [[], [], [], ["data:tool-panes"], []]);
  assert.equal(new Set([off, on, answered, quiet].map((out) => out.state)).size, 4);
  assert.equal(round(COUNTING).state, on.state);
});

test("the state changes with a repository's data, its question and a refusal", () => {
  const still = [["gh issue list", ok([])], ["gh pr list", ok([])], ["gh run list", ok([])]];
  const same = { ".claude/projects/clone/s1.jsonl": "", ".claude/projects/gone/s2.jsonl": "", ".claude/projects/gone/s2/subagents/agent-a.jsonl": "", "work/projects/gone/s3.jsonl": "" };
  const round = (sources, days = 0) => scenario({
    cwd: "clones/renamed", answers: still, files: { ...same, "clones/renamed/.devbook/scout.json": JSON.stringify({ version: 1, sources }) }, dated: { "clones/renamed/u.json": ['{"a":1}', days] },
  }).out.state;
  const source = (file, question = "?") => ({ id: "a", file, question });
  const states = [round([]), round([source("u.json")]), round([source("u.json")], 3), round([source("u.json", "Which?")]), round([source("C:/x.json")])];
  assert.equal(new Set(states).size, 5);
  assert.equal(round([source("u.json")]), states[1]);
});

test("a list of repositories that cannot be read is named, and the rest is still read", () => {
  const { out, stderr } = scenario({ files: { "herdr/backlog/repositories.json/x": "" } });
  assert.ok(out, stderr);
  assert.deepEqual([out.repositoryData, out.issues.open, out.problems.map((p) => p.tool)], [null, 1, ["Repositories list"]]);
});

test("the files a repository names are read from its clone, and nothing it names is run", () => {
  const sources = [{ id: "exports", file: "logs/usage.jsonl", question: "Which formats?", command: "calc" }, { id: "out", file: "../../secret.json", question: "?" }];
  const files = {
    "clones/renamed/.devbook/scout.json": JSON.stringify({ version: 1, sources, command: "calc" }),
    "clones/renamed/logs/usage.jsonl": '{"format":"pdf"}\n{"format":"pdf"}', "secret.json": "{}",
  };
  const { out, stderr, ran: lines, wrote } = scenario({ files, cwd: "clones/renamed" });
  assert.ok(out, stderr);
  assert.deepEqual(out.repositoryData.map((s) => [s.id, s.fields]), [["exports", [{ field: "format", distinct: 1, values: [{ value: "pdf", count: 2 }] }]]]);
  assert.deepEqual(out.problems.map((p) => p.tool), [".devbook/scout.json"]);
  assert.match(out.problems[0].problem, /"out".*leaves the clone/);
  assert.deepEqual([lines.filter((line) => !READS.some((read) => read.test(line))), wrote], [[], []]);
  assert.equal(scenario().out.repositoryData, null);
  assert.deepEqual(scenario({ cwd: "clones/renamed" }).out.repositoryData, []);
});

test("the state is the same for two rounds, and the scout's own session does not change it", () => {
  const issue = { number: 7, title: "It breaks", url: "u7", labels: [], updatedAt: "2026-12-01T00:00:00Z" };
  const at = "2026-12-02T00:00:00Z";
  const fixed = [
    ["gh issue list --repo o/app --state open", ok([issue])], ["gh issue list", ok([])], ["gh pr list", ok([])], ["gh run list", ok([])],
  ];
  const own = (text) => ({ ".claude/projects/clone/own.jsonl": jsonl("/worktrees/claude/app/gone", failing("own", text)) });
  const still = Object.fromEntries([".claude/projects/clone/s1.jsonl", ".claude/projects/gone/s2.jsonl", ".claude/projects/gone/s2/subagents/agent-a.jsonl", "work/projects/gone/s3.jsonl"]
    .map((file) => [file, jsonl("/worktrees/claude/app/gone", [said("typed", { timestamp: at })])]));
  const state = (more, answers = fixed) => scenario({ answers, files: { ...still, ...more } }).out.state;
  const first = state(own("one"));
  assert.equal(state(own("two")), first);
  assert.equal(state({ ...own("one"), [MEMORY]: memory(held(1, "issue:7")) }), first);
  assert.notEqual(state({ ...own("one"), [MEMORY]: "{ not json" }), first);
  assert.notEqual(state(own("one"), [[fixed[0][0], ok([{ ...issue, updatedAt: at }])], ...fixed]), first);
});

test("while Stop all is on the script runs nothing and says only that", () => {
  const { out, ran: lines } = scenario({ files: { "herdr/backlog/quotas.json": JSON.stringify({ version: 1, stopAll: true }) } });
  assert.deepEqual([out, lines], [{ stopAll: true }, []]);
});

test("without a name the repository is the folder's origin; no origin or another command is refused", () => {
  assert.equal(scenario({ args: ["look"], answers: [["git -C", ok("https://github.com/o/app.git")]] }).out.repository, "o/app");
  assert.match(scenario({ args: ["look"] }).stderr, /^No repository given/);
  for (const args of [[], ["o/app"], ["look", "nonsense"], ["look", "o/app", "more"]]) {
    const { code, stderr } = scenario({ args });
    assert.equal(code, 1);
    assert.match(stderr, /^(Usage: scout\.mjs look|"nonsense" is no owner\/name)/);
  }
});
