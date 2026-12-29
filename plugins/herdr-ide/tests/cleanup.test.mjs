// The project manager's clean-up: cleanup.mjs against temporary git repositories, with git itself and
// stand-ins for hc, gh, docker and herdr-app.
//   node --test plugins/herdr-ide/tests/cleanup.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { agentEnded, finishedPullRequest, ignoredFolders, isIn, labelsOf, samePlace, startedFrom, worktreesOf } from "../skills/project-manager/assets/cleanup-rules.mjs";

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "project-manager", "assets");
const OLD = Date.now() - 60 * 60_000;

// Every program cleanup.mjs starts is logged. git runs; the others answer from the scenario: a list of
// [pattern, answer, times], the first whose pattern matches the line and that was not used `times` yet.
// An answer with `kill` ends that process, one with `write` writes that file first.
const STAND_INS = `
import child from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const { answers, missing, log } = JSON.parse(fs.readFileSync(process.env.STAND_INS, "utf8"));
const real = child.execFile;
child.execFile = (command, args, options, done) => {
  const line = [command, ...args].join(" ");
  fs.appendFileSync(log, line + "\\n");
  if (missing.includes(command)) return void setImmediate(done, Object.assign(new Error("ENOENT"), { code: "ENOENT" }), "", "");
  if (command === "git") return real(command, args, options, done);
  const given = answers.find(([pattern, , times]) => new RegExp(pattern).test(line) && times !== 0);
  if (given?.[2]) given[2] -= 1;
  const a = given?.[1] ?? { code: 1, stderr: "no answer for " + line };
  if (a.kill) process.kill(a.kill);
  if (a.write) fs.writeFileSync(a.write.file, a.write.text);
  setImmediate(done, a.code ? Object.assign(new Error("exit"), { code: a.code }) : null, a.stdout ?? "", a.stderr ?? "");
};
for (const name of ["exec", "spawn", "fork", "execSync", "execFileSync", "spawnSync"]) child[name] = (c) => { throw new Error(name + " " + c); };
syncBuiltinESMExports();
`;

// The only commands cleanup.mjs may run.
const MAY_RUN = [
  /^hc ls --all --json$/, /^hc get [\w/]+ --json$/,
  /^git -C \S+ (rev-parse (--path-format=absolute --git-common-dir|--show-toplevel|HEAD)|remote get-url origin|worktree list --porcelain|branch --show-current|merge-base --is-ancestor \w+ \w+)$/,
  /^git -C \S+ for-each-ref --count=1 --contains \w+ --format=%\(refname\) refs\/remotes\/origin$/,
  /^git --no-optional-locks -C \S+ status --porcelain --untracked-files=all --ignore-submodules=none$/,
  /^git --no-optional-locks -C \S+ status --porcelain --ignored -z$/,
  /^git -C \S+ worktree remove \S+$/,
  /^gh pr list --repo o\/app --head \S+ --state all --limit 100 --json [\w,]+$/,
  /^docker (ps -a --no-trunc|volume ls|network ls --no-trunc) --filter label=backlog\.worktree --format /,
  /^docker (stop|rm -v|volume rm|network rm)( [\w-]+)+$/,
  /^herdr-app (ls|do (tab\.close|terminal\.kill) \{.*\})$/,
];
const CHANGES = /^git .* worktree remove |^docker (stop|rm|volume rm|network rm) |^herdr-app do /;

const ok = (value = "") => ({ code: 0, stdout: typeof value === "string" ? value : JSON.stringify(value) });
const git = (folder, ...args) => {
  const r = spawnSync("git", ["-C", folder, "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const commit = (folder, file, text) => {
  fs.writeFileSync(path.join(folder, file), text);
  git(folder, "add", ".");
  git(folder, "commit", "-qm", file);
  return git(folder, "rev-parse", "HEAD");
};

// A clone of o/app with the worktree `wt` on the pushed branch `work`, whose session t1 has ended and
// whose pull request is merged. A test changes the fields; `round` runs cleanup.mjs.
function repository(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "cleanup-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const at = (name) => path.join(root, name).replace(/\\/g, "/");
  const bare = at("bare.git"), clone = at("clone"), wt = at("wt"), home = at("home");
  fs.mkdirSync(clone);
  fs.mkdirSync(`${home}/herdr/backlog`, { recursive: true });
  git(root, "init", "-q", "--bare", bare);
  git(clone, "init", "-q", "-b", "main");
  commit(clone, ".gitignore", "node_modules\nnested\n");
  // Its origin reads as GitHub's, and pushes to the bare repository beside it.
  git(clone, "remote", "add", "origin", "https://github.com/o/app.git");
  git(clone, "remote", "set-url", "--push", "origin", bare);
  git(clone, "push", "-q", "origin", "main");
  git(clone, "worktree", "add", "-q", wt, "-b", "work");
  const head = commit(wt, "work.txt", "work");
  git(wt, "push", "-q", "origin", "work");

  const s = {
    root, clone, wt, home, head, missing: [], answers: [], files: {}, tabs: ok(),
    prs: { work: [{ number: 7, state: "MERGED", headRefOid: head, isCrossRepository: false }] },
    terminals: [{ address: "t1", cwd: wt, labels: { where: "s / Fix login", "claude.session": "s-1", "herdr.tab": "tab1" } }],
  };
  s.round = () => {
    const terminals = s.terminals.map((x) => ({ state: "live", created_ms: OLD, status_ms: OLD, status: { state: "done" }, foreground: { name: "pwsh.exe", cwd: x.cwd }, parent: null, ...x }));
    const answers = [
      ...s.answers,
      ["^hc ls ", ok({ terminals: terminals.map(({ address, cwd, state }) => ({ address, cwd, state })) })],
      ...terminals.map((x) => [`^hc get ${x.address} `, ok(x)]),
      ...Object.entries(s.prs).map(([branch, list]) => [`^gh pr list .*--head ${branch} `, ok(list)]),
      ["^gh pr list ", ok([])],
      ["^docker ", ok()], ["^herdr-app ls$", s.tabs], ["^herdr-app do ", ok()],
    ];
    for (const [file, value] of Object.entries(s.files)) {
      fs.mkdirSync(path.dirname(`${home}/${file}`), { recursive: true });
      fs.writeFileSync(`${home}/${file}`, typeof value === "string" ? value : JSON.stringify(value));
    }
    const log = at("log");
    fs.writeFileSync(log, "");
    fs.writeFileSync(at("scenario.json"), JSON.stringify({ answers, missing: s.missing, log }));
    fs.writeFileSync(at("stand-ins.mjs"), STAND_INS);
    const { CLAUDE_CONFIG_DIR, ...base } = process.env;
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(at("stand-ins.mjs")).href, path.join(ASSETS, "cleanup.mjs"), "o/app"], {
      cwd: root, encoding: "utf8", env: { ...base, HOME: home, USERPROFILE: home, HERDR_APP_HOME: `${home}/herdr`, HC_TERMINAL_ID: "t99", STAND_INS: at("scenario.json") },
    });
    const ran = fs.readFileSync(log, "utf8").split("\n").filter(Boolean);
    assert.deepEqual(ran.filter((line) => !MAY_RUN.some((rule) => rule.test(line))), []);
    assert.deepEqual(ran.filter((line) => /--force|(^| )-f( |$)|prune/.test(line)), []);
    return { code: r.status, stderr: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null, ran, changed: ran.filter((line) => CHANGES.test(line)) };
  };
  return s;
}

const SETTINGS = "herdr/backlog/project-managers.json";
const STOP = "herdr/backlog/quotas.json";
const settings = (chosen) => ({ version: 1, repositories: { "o/app": chosen } });

// The worktree stays, and is named with why.
function assertKept(s, why, { changed = [] } = {}) {
  const r = s.round();
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual([r.out.removed, r.changed], [[], changed]);
  assert.equal(r.out.skipped.length, 1);
  assert.deepEqual([r.out.skipped[0].worktree, r.out.skipped[0].tab], [s.wt, "Fix login"]);
  assert.match(r.out.skipped[0].why, why);
  assert.ok(fs.existsSync(`${s.wt}/work.txt`));
}
// Nothing goes, and there is nothing to say.
function assertPassedOver(s) {
  const r = s.round();
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual([r.out.removed, r.out.skipped, r.changed], [[], [], []]);
  assert.ok(fs.existsSync(`${s.wt}/work.txt`));
}

// --- what goes -----------------------------------------------------------------------------------

test("a finished session's Docker resources, worktree and tab go, in that order; clone and branch stay", (t) => {
  const s = repository(t);
  s.answers = [
    ["^docker ps", ok(`c1\t${s.wt}\nc2\t${s.clone}\nc3\t${s.wt}-2\n`)],
    ["^docker volume ls", ok(`v1\t${process.platform === "win32" ? s.wt.replace(/\//g, "\\") : s.wt}\n`)],
    ["^docker network ls", ok(`n1\t${s.wt}\nn2\t/elsewhere\n`)],
  ];
  const { out, stderr, changed } = s.round();
  assert.ok(out, stderr);
  assert.deepEqual(out.removed, [{ worktree: s.wt, tab: "Fix login", branch: "work", pullRequest: 7, state: "merged", containers: 1, volumes: 1, networks: 1, left: [] }]);
  assert.deepEqual(changed, [
    "docker stop c1", "docker rm -v c1", "docker volume rm v1", "docker network rm n1",
    `git -C ${s.clone} worktree remove ${s.wt}`, 'herdr-app do tab.close {"id":"tab1","confirmed":true}',
  ]);
  assert.equal(fs.existsSync(s.wt), false);
  assert.ok(fs.existsSync(`${s.clone}/.gitignore`));
  assert.equal(git(s.clone, "rev-parse", "work"), s.head);
  const next = s.round();
  assert.deepEqual([next.out.removed, next.out.skipped, next.changed], [[], [], []], "a next round finds nothing");
});

test("a closed pull request finishes a session too, and a machine without Docker has nothing to remove there", (t) => {
  const s = repository(t);
  s.prs.work[0].state = "CLOSED";
  s.missing = ["docker"];
  assert.deepEqual(s.round().out.removed.map((r) => [r.state, r.containers]), [["closed", 0]]);
});

test("a folder that the tab's own shell holds goes once the tab is closed", async (t) => {
  const s = repository(t);
  const shell = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { cwd: s.wt });
  t.after(() => shell.kill());
  await new Promise((resolve) => shell.once("spawn", resolve));
  s.answers = [["^herdr-app do tab.close", { code: 0, kill: shell.pid }]];
  const { out, stderr } = s.round();
  assert.ok(out, stderr);
  assert.deepEqual(out.removed.map((r) => r.left), [[]]);
  assert.equal(fs.existsSync(s.wt), false);
});

test("only the session's own terminal is ended when others share its tab", (t) => {
  const s = repository(t);
  s.terminals.push({ address: "t2", cwd: s.root, labels: { "herdr.tab": "tab1" } });
  assert.equal(s.round().changed.at(-1), 'herdr-app do terminal.kill {"terminal":"t1"}');
});

test("commits of the base branch, merged in after the pull request, are pushed work", (t) => {
  const s = repository(t);
  git(s.clone, "merge", "-q", "work");
  commit(s.clone, "later.txt", "later");
  git(s.clone, "push", "-q", "origin", "main");
  git(s.wt, "merge", "-q", "--ff-only", "main");
  assert.equal(s.round().out.removed.length, 1);
});

test("a container started with --rm is gone after its stop, and is not removed twice", (t) => {
  const s = repository(t);
  s.answers = [["^docker ps", ok(`c1\t${s.wt}\n`), 1]];
  assert.deepEqual(s.round().changed.filter((line) => line.startsWith("docker")), ["docker stop c1"]);
});

test("a label that names the worktree by a link is its own", (t) => {
  const s = repository(t);
  fs.symlinkSync(s.wt, `${s.root}/link`, "junction");
  s.answers = [["^docker network ls", ok(`n1\t${s.root}/link\n`)]];
  assert.equal(s.round().out.removed[0].networks, 1);
});

test("a terminal on another machine shares a tab, and may be started by a session", (t) => {
  const s = repository(t);
  s.terminals.push({ address: "vps/t3", cwd: s.wt, parent: "t1", labels: { where: "s / Remote", "herdr.tab": "tab1" } });
  assertKept(s, /terminal it started still runs: Remote/);
  s.terminals[1].parent = null;
  assert.equal(s.round().changed.at(-1), 'herdr-app do terminal.kill {"terminal":"t1"}');
});

// --- what stays, and is named --------------------------------------------------------------------

test("uncommitted work stays: an untracked, a staged and a changed file", (t) => {
  const s = repository(t);
  fs.writeFileSync(`${s.wt}/new.txt`, "new");
  // A person who hides untracked files must not lose them.
  git(s.clone, "config", "status.showUntrackedFiles", "no");
  assertKept(s, /uncommitted work/);
  git(s.wt, "add", "new.txt");
  assertKept(s, /uncommitted work/);
  git(s.wt, "rm", "-q", "--cached", "new.txt");
  fs.rmSync(`${s.wt}/new.txt`);
  fs.appendFileSync(`${s.wt}/work.txt`, "more");
  assertKept(s, /uncommitted work/);
});

test("a commit that was never pushed stays", (t) => {
  const s = repository(t);
  commit(s.wt, "more.txt", "more");
  assertKept(s, /unpushed commits/);
});

test("nothing goes when the pull request's state cannot be read", (t) => {
  const s = repository(t);
  for (const answer of [{ code: 1, stderr: "HTTP 502" }, { code: 4, stderr: "gh auth login" }, ok("no JSON")]) {
    s.answers = [["^gh pr list", answer]];
    assertKept(s, /pull request could not be read/);
  }
  s.missing = ["gh"];
  assertKept(s, /pull request could not be read/);
});

test("a worktree another terminal works in stays, and one whose session started a terminal that runs", (t) => {
  const s = repository(t);
  s.terminals[1] = { address: "t2", cwd: s.root, foreground: { name: "node.exe", cwd: `${s.wt}/` }, labels: { where: "s / Server" } };
  assertKept(s, /Another terminal works in it: Server \(t2\)/);
  s.terminals[1] = { address: "t2", cwd: s.root, parent: "t1", labels: { where: "s / Helper" } };
  assertKept(s, /terminal it started still runs: Helper \(t2\)/);
});

test("a Claude that runs in a folder of the worktree keeps it", (t) => {
  const s = repository(t);
  fs.mkdirSync(`${s.wt}/node_modules`);
  s.files = { ".claude/sessions/1.json": { sessionId: "other", cwd: `${s.wt}/node_modules`, pid: process.pid } };
  assertKept(s, /A Claude still runs in it/);
});

test("a locked worktree stays, and one with another worktree in it", (t) => {
  const s = repository(t);
  git(s.clone, "worktree", "lock", s.wt);
  assertKept(s, /locked/);
  git(s.clone, "worktree", "unlock", s.wt);
  git(s.clone, "worktree", "add", "-q", `${s.wt}/nested`, "-b", "nested");
  fs.writeFileSync(`${s.wt}/nested/unsaved.txt`, "x");
  assertKept(s, /Another worktree lies in it/);
});

test("an ignored folder with a repository of its own keeps the worktree, another does not", (t) => {
  const s = repository(t);
  fs.mkdirSync(`${s.wt}/node_modules/deep/own`, { recursive: true });
  git(`${s.wt}/node_modules/deep/own`, "init", "-q");
  assertKept(s, /ignored folder holds a repository of its own: node_modules/);
  fs.rmSync(`${s.wt}/node_modules/deep/own/.git`, { recursive: true, force: true });
  fs.writeFileSync(`${s.wt}/node_modules/deep/x.js`, "x");
  assert.equal(s.round().out.removed.length, 1);
});

test("on Windows a shell below the worktree's own folder keeps it, since git would stop halfway", { skip: process.platform !== "win32" && "only Windows holds a folder a shell stands in" }, (t) => {
  const s = repository(t);
  fs.mkdirSync(`${s.wt}/node_modules`);
  s.terminals[0].foreground = { name: "pwsh.exe", cwd: `${s.wt}/node_modules` };
  assertKept(s, /stands in a folder below/);
});

test("a session resumed, or Stop all switched on, while Docker stops its containers keeps the worktree", (t) => {
  for (const [file, value, why] of [
    [".claude/sessions/1.json", (s) => ({ sessionId: "s-1", cwd: s.wt, pid: process.pid }), /works again/],
    [STOP, () => ({ version: 1, stopAll: true }), /Stop all came on/],
  ]) {
    const s = repository(t);
    fs.mkdirSync(path.dirname(`${s.home}/${file}`), { recursive: true });
    s.answers = [["^docker ps", ok(`c1\t${s.wt}\n`), 1], ["^docker stop", { code: 0, write: { file: `${s.home}/${file}`, text: JSON.stringify(value(s)) } }]];
    assertKept(s, why, { changed: ["docker stop c1"] });
  }
});

test("with Docker's engine down, or a Docker step that fails, the worktree stays", (t) => {
  const s = repository(t);
  s.answers = [["^docker ps", { code: 1, stderr: "Cannot connect to the Docker daemon" }]];
  assertKept(s, /Docker resources could not be read: Cannot connect/);
  s.answers = [["^docker volume ls", ok(`v1\t${s.wt}\n`)], ["^docker volume rm", { code: 1, stderr: "volume is in use" }]];
  assertKept(s, /docker volume rm failed: volume is in use/, { changed: ["docker volume rm v1"] });
});

test("with herdr's window closed nothing goes, since the tab could not follow", (t) => {
  const s = repository(t);
  s.tabs = { code: 1, stderr: "herdr-app: no Herdr window" };
  assertKept(s, /tab cannot be closed now: herdr-app: no Herdr window/);
});

test("what did not close after the worktree went is told", (t) => {
  const s = repository(t);
  s.answers = [["^herdr-app do", { code: 1, stderr: "no such tab" }]];
  assert.deepEqual(s.round().out.removed[0].left, ["Its tab did not close: no such tab"]);
});

// --- what is not finished, or not its own --------------------------------------------------------

test("a session whose pull request is open, missing or a fork's is passed over", (t) => {
  const s = repository(t);
  const [done] = s.prs.work;
  for (const prs of [[], [{ ...done, state: "OPEN" }], [done, { ...done, number: 8, state: "OPEN" }], [{ ...done, isCrossRepository: true }]]) {
    s.prs.work = prs;
    assertPassedOver(s);
  }
});

test("a session whose agent has not ended is passed over", (t) => {
  const s = repository(t);
  const [ended] = s.terminals;
  for (const over of [{ status: { state: "working" } }, { status: { state: "blocked" } }, { foreground: { name: "claude.exe" } }, { status_ms: Date.now() }]) {
    s.terminals = [{ ...ended, ...over }];
    assertPassedOver(s);
  }
  s.terminals = [ended];
  // A Claude that runs, by the file it keeps, whatever hc says.
  s.files = { ".claude/sessions/1.json": { sessionId: "other", cwd: s.wt, pid: process.pid } };
  assertPassedOver(s);
});

test("a session that works again before its turn comes is passed over", (t) => {
  const s = repository(t);
  const file = `${s.home}/.claude/sessions/1.json`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  s.answers = [["^gh pr list", { ...ok(s.prs.work), write: { file, text: JSON.stringify({ sessionId: "s-1", cwd: s.wt, pid: process.pid }) } }]];
  assertPassedOver(s);
});

test("a long-running agent, a review session, a plain shell and its own tab are no finished session", (t) => {
  const s = repository(t);
  const [ended] = s.terminals;
  for (const over of [{ labels: { ...ended.labels, "backlog.agent": "x" } }, { labels: { ...ended.labels, "backlog.review": "o/app#7" } }, { labels: {}, status: null }, { address: "t99" }]) {
    s.terminals = [{ ...ended, ...over }];
    assertPassedOver(s);
  }
});

test("the clone itself is never touched, and neither is another repository", (t) => {
  const s = repository(t);
  s.prs.main = s.prs.work;
  s.terminals[0].cwd = s.clone;
  assertPassedOver(s);
  s.terminals[0].cwd = s.wt;
  git(s.clone, "remote", "set-url", "origin", "https://github.com/o/other.git");
  assertPassedOver(s);
  // A folder's name alone does not make it this repository's.
  git(s.clone, "remote", "remove", "origin");
  assertPassedOver(s);
});

// --- when nothing may go -------------------------------------------------------------------------

test("Stop all, and Clean up off, run nothing", (t) => {
  const s = repository(t);
  s.files = { [STOP]: { version: 1, stopAll: true } };
  const stopped = s.round();
  assert.deepEqual([stopped.out, stopped.ran], [{ stopAll: true }, []]);
  s.files = { [STOP]: { version: 1, stopAll: false }, [SETTINGS]: settings({ cleanup: "off" }) };
  const off = s.round();
  assert.deepEqual([off.out.cleanup, off.ran], ["off", []]);
});

test("Stop all that is switched on during a round stops it before the next worktree", (t) => {
  const s = repository(t);
  s.terminals.push({ address: "t2", cwd: s.root });
  s.answers = [["^hc get t2 ", { ...ok({ address: "t2", state: "live", cwd: s.root }), write: { file: `${s.home}/${STOP}`, text: JSON.stringify({ version: 1, stopAll: true }) } }]];
  const { out, changed } = s.round();
  assert.deepEqual([out.stopAll, out.removed, changed], [true, [], []]);
});

test("a file of limits that cannot be read may hold Stop all, so nothing goes", (t) => {
  const s = repository(t);
  for (const text of ["{ not json", { version: 1, stopAll: "yes" }]) {
    s.files = { [STOP]: text };
    const { code, stderr, ran } = s.round();
    assert.deepEqual([code, ran], [1, []]);
    assert.match(stderr, /^Stop all could not be read/);
  }
});

test("settings that cannot be read may hold Clean up off, so nothing goes", (t) => {
  const s = repository(t);
  for (const text of ["{ not json", settings({ cleanup: "never" })]) {
    s.files = { [SETTINGS]: text };
    const { out, ran } = s.round();
    assert.deepEqual([out.cleanup, ran, out.problems.length], ["off", [], 1]);
  }
});

test("when a terminal cannot be read nothing goes, and the script says why", (t) => {
  const s = repository(t);
  s.terminals.push({ address: "t2", cwd: s.root });
  s.answers = [["^hc get t2 ", { code: 1, stderr: "timed out" }]];
  const { code, stderr, changed } = s.round();
  assert.deepEqual([code, changed], [1, []]);
  assert.match(stderr, /^hc get t2 failed.*timed out/);
});

// --- the rules -----------------------------------------------------------------------------------

test("an agent has ended when its terminal has, or when only its shell is left", () => {
  const now = Date.now();
  const terminal = (over) => ({ state: "live", cwd: "/w", created_ms: OLD, status_ms: OLD, status: { state: "idle" }, foreground: { name: "bash" }, labels: { "claude.session": "s" }, ...over });
  assert.equal(agentEnded(terminal(), [], now), true);
  assert.equal(agentEnded(terminal({ status: null, foreground: { name: "C:\\x\\PWSH.EXE" } }), [], now), true);
  assert.equal(agentEnded({ state: "finished" }, [], now), true);
  for (const over of [{ foreground: null }, { foreground: { name: "node" } }, { status: { state: "error" } }, { created_ms: now }]) assert.equal(agentEnded(terminal(over), [], now), false);
  for (const claude of [{ sessionId: "s", cwd: "/x" }, { sessionId: "o", cwd: "/w/" }]) assert.equal(agentEnded(terminal(), [claude], now), false);
});

test("places compare by their slashes, and without their case only on Windows", () => {
  assert.ok(samePlace("D:\\w\\App\\", "d:/w/app"));
  assert.ok(!samePlace("/w/App", "/w/app") && !samePlace("", "") && !samePlace(null, undefined));
  assert.ok(isIn("/w/a", "/w/a/b") && isIn("/w/a", "/w/a") && !isIn("/w/a", "/w/ab") && !isIn("", "/w"));
});

test("the newest pull request counts, and only once all are merged or closed", () => {
  const pr = (number, state, isCrossRepository = false) => ({ number, state, isCrossRepository });
  assert.equal(finishedPullRequest([pr(1, "MERGED"), pr(3, "CLOSED"), pr(9, "OPEN", true)]).number, 3);
  assert.equal(finishedPullRequest([pr(1, "MERGED"), pr(2, "SOMETHING")]), null);
});

test("worktrees, labels, ignored folders and started terminals are read from what git, Docker and hc answer", () => {
  assert.deepEqual(worktreesOf("worktree /c\nHEAD 1\n\nworktree /c d\nlocked why\n"), [{ folder: "/c", locked: false }, { folder: "/c d", locked: true }]);
  assert.deepEqual(labelsOf("a\tD:\\w\r\nc\t\n\n"), [{ id: "a", label: "D:\\w" }]);
  assert.deepEqual(ignoredFolders("?? new/\0!! node_modules/\0!! .env\0!! a b/\0"), ["node_modules", "a b"]);
  const live = (address, parent) => ({ address, parent, state: "live" });
  assert.deepEqual(startedFrom(["a"], [live("c", "b"), live("b", "a"), live("d", "x"), live("a", null)]).map((t) => t.address), ["c", "b"]);
});
