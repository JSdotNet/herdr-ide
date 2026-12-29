// The bridge that answers devbook.session-host@1 for herdr (skills/session-host), against a stand-in
// for hc 0.1.23, git and herdr-app.
//   node --test plugins/herdr-ide/tests/session-host.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lastMessage, RENAME_TRIES, sessionHost, START_GRACE_MS, stateOf, stepOf, terminalName, worktreeOf } from "../skills/session-host/assets/host.mjs";

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "session-host");
const CALL = path.join(SKILL, "assets", "host-call.mjs");
const skill = fs.readFileSync(path.join(SKILL, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
const LAUNCHER = "C:/Users/you/.config/herdr-app/bin/start-claude.ps1";
const ACCEPTS = "  # accepts: --backlog-unattended\n  # accepts: --backlog-worktree\n";
const BRIEF = "You run one step of the plan `my-plan`: `2 - Read it` (id `read-it`)\n\nSay \"hi\" & stop.";
const NEW = "11111111-2222-3333-4444-555555555555";
const NOW = 1_000_000_000;
const ok = (stdout = "") => ({ status: 0, stdout: typeof stdout === "string" ? stdout : JSON.stringify(stdout), stderr: "" });
const no = (message, status = 1) => ({ status, stdout: "", stderr: message });
const SELF = { address: "t1", state: "live", labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } };

// `answer(command, args)` overrides a call; undefined leaves the usual answer.
function stand({ terminals = [], answer = () => undefined, ...options } = {}) {
  const calls = [];
  const held = [SELF, ...terminals];
  const run = async (command, args) => {
    calls.push([command, ...args]);
    const own = answer(command, args);
    if (own) return own;
    if (command === "git") return args.includes("--verify") ? no("") : ok(args.includes("list") ? "worktree D:/Repos/demo\nbranch refs/heads/main\n" : "");
    if (command === "herdr-app") return ok();
    if (args[0] === "get") {
      const found = held.find((t) => t.address === args[1]);
      return found ? ok(found) : no('{"error":{"kind":"not_found","message":"no terminal"}}', 3);
    }
    if (args[0] === "ls") {
      const [key, value] = (args[args.indexOf("--label") + 1] ?? "").split(/=(.*)/);
      return ok({ terminals: held.filter((t) => t.labels?.[key] === value).map(({ address, state }) => ({ address, state })) });
    }
    return ok(args[0] === "run" ? { address: "t9", state: "live" } : "");
  };
  const host = sessionHost({
    run, self: "t1", runId: "run-1", newId: () => NEW, newTab: () => "tb9", launcher: LAUNCHER, launcherText: ACCEPTS,
    launch: async () => ({ profile: { mode: "auto" } }), now: () => NOW, wait: async () => {}, ...options,
  });
  return { calls, host, ran: () => calls.find((c) => c[0] === "hc" && c[1] === "run"), git: (what) => calls.filter((c) => c[0] === "git" && c.includes(what)) };
}
const STEP = { cwd: "D:/Repos/demo", clone: "D:/Repos/demo", title: "2 - Read it", brief: BRIEF, branch: "my-plan/read-it", cutFrom: "origin/main" };
const FOLDER = "D:/worktrees/herdr/demo/my-plan-read-it";
const labelsIn = (args) => Object.fromEntries(args.flatMap((a, i) => (args[i - 1] === "--label" ? [a.split(/=(.*)/).slice(0, 2)] : [])));

test("start puts the session in a worktree on its new branch, as a child of this terminal", async () => {
  const s = stand();
  assert.deepEqual(await s.host.start(STEP), { id: NEW, folder: FOLDER, tabNamed: true });
  assert.deepEqual(s.git("add")[0].slice(3), ["worktree", "add", "--no-track", "-b", "my-plan/read-it", FOLDER, "origin/main"]);
  assert.deepEqual(s.git("config")[0].slice(3), ["config", "branch.my-plan/read-it.gh-merge-base", "main"]);
  const ran = s.ran();
  assert.equal(ran[ran.indexOf("--cwd") + 1], FOLDER);
  for (const flag of ["--no-parent", "--outlive-parent", "--no-notify"]) assert.ok(!ran.includes(flag), flag);
  assert.deepEqual(labelsIn(ran), { "herdr.space": "sp1", "herdr.tab": "tb9", "claude.session": NEW, "plan.title": "2 - Read it", "plan.session": "run-1", "backlog.entry": "read-it" });
});

test("the brief reaches the session unchanged, as the last argument of a marked launch", async () => {
  const s = stand();
  await s.host.start(STEP);
  const ran = s.ran();
  assert.equal(ran.at(-1), BRIEF);
  assert.deepEqual(ran.slice(ran.indexOf("-File")), ["-File", LAUNCHER, "--backlog-unattended", "plan", "--backlog-worktree", FOLDER, "--session-id", NEW, "--permission-mode", "auto", BRIEF]);
});

test("a launcher that does not take the markers is given none", async () => {
  const s = stand({ launcherText: "an older one" });
  await s.host.start(STEP);
  assert.ok(!s.ran().some((a) => a.startsWith("--backlog-")));
});

test("a branch that exists is checked out, and one that has a worktree keeps it", async () => {
  const known = stand({ answer: (c, a) => (a.includes("--verify") ? ok("abc") : undefined) });
  await known.host.start(STEP);
  assert.deepEqual(known.git("add")[0].slice(3), ["worktree", "add", FOLDER, "my-plan/read-it"]);
  const held = stand({ answer: (c, a) => (a.includes("list") ? ok("worktree D:\\w\\old\nbranch refs/heads/my-plan/read-it\n") : undefined) });
  assert.equal((await held.host.start(STEP)).folder, "D:/w/old");
  assert.equal(held.git("add").length, 0);
});

test("a branch checked out in the caller's own folder is no worktree for a session", async () => {
  const s = stand({ answer: (c, a) => (a.includes("list") ? ok("worktree D:/repos/demo\nbranch refs/heads/my-plan/read-it\n") : undefined) });
  await assert.rejects(s.host.start(STEP), /checked out in D:\/repos\/demo/);
  assert.equal(s.ran(), undefined);
});

test("without a branch the session gets a detached worktree, and its brief still says which step it runs", async () => {
  const s = stand();
  const { folder } = await s.host.start({ ...STEP, branch: null, cutFrom: null });
  assert.equal(folder, "D:/worktrees/herdr/demo/2-read-it-11111111");
  assert.deepEqual(s.git("add")[0].slice(3), ["worktree", "add", "--detach", folder]);
  assert.equal(labelsIn(s.ran())["backlog.entry"], "read-it");
});

test("a failed start says why and takes back the worktree and the branch it made", async () => {
  const s = stand({ answer: (c, a) => (a[0] === "run" ? no('{"error":{"message":"no core","hint":"start it"}}') : undefined) });
  await assert.rejects(s.host.start(STEP), /hc run failed: no core: start it/);
  assert.deepEqual(s.git("remove")[0].slice(3), ["worktree", "remove", "--force", FOLDER]);
  assert.deepEqual(s.git("-D")[0].slice(3), ["branch", "-D", "my-plan/read-it"]);
});

test("a failed start leaves a worktree and a branch it did not make", async () => {
  const s = stand({ answer: (c, a) => (a[0] === "run" ? no("x") : a.includes("list") ? ok("worktree D:/w/old\nbranch refs/heads/my-plan/read-it\n") : undefined) });
  await assert.rejects(s.host.start(STEP), /hc run failed/);
  assert.equal(s.git("remove").length + s.git("-D").length, 0);
});

test("a start that ran out of time but did start counts, and its worktree stays when nobody can tell", async () => {
  const late = (c, a) => (a[0] === "run" ? no("hc did not end within 120 seconds.", 127) : undefined);
  const started = stand({ answer: late, terminals: [{ address: "t9", state: "live", labels: { "claude.session": NEW } }] });
  assert.equal((await started.host.start(STEP)).id, NEW);
  const blind = stand({ answer: (c, a) => late(c, a) ?? (a[0] === "ls" ? no("no answer") : undefined) });
  await assert.rejects(blind.host.start(STEP), /did not end within/);
  assert.equal(blind.git("remove").length, 0);
});

test("a tab herdr-app does not know yet is named on a later try, and any other refusal is not tried again", async () => {
  let tries = 0;
  const slow = stand({ answer: (c) => (c === "herdr-app" ? (++tries < 3 ? no("no tab tb9") : ok()) : undefined) });
  assert.equal((await slow.host.start(STEP)).tabNamed, true);
  for (const [message, count] of [["no tab tb9", RENAME_TRIES], ["no window", 1]]) {
    const s = stand({ answer: (c) => (c === "herdr-app" ? no(message) : undefined) });
    assert.equal((await s.host.start(STEP)).tabNamed, false);
    assert.equal(s.calls.filter((c) => c[0] === "herdr-app").length, count, message);
  }
});

test("list gives every session of this run with its title, worktree and state, and no other's", async () => {
  const child = (address, id, more = {}) => ({ address, state: "live", cwd: `D:\\w\\${id}`, turn: 1, status: { state: "done" }, labels: { "plan.session": "run-1", "claude.session": id, "plan.title": `T ${id}` }, ...more });
  const s = stand({ terminals: [
    child("t2", "a"), child("t3", "b", { status: { state: "blocked", msg: "Allow this?" } }),
    child("t4", "a", { state: "finished", exit_code: 1 }),
    { address: "t5", state: "live", labels: { "plan.session": "run-2", "claude.session": "c" } },
  ] });
  assert.deepEqual(await s.host.list(), [
    { id: "a", title: "T a", worktree: "D:/w/a", state: "ended" },
    { id: "b", title: "T b", worktree: "D:/w/b", state: "waiting-on-person", waitsOn: "Allow this?" },
  ]);
});

test("a session that cannot be read fails the list, and one that is gone leaves it", async () => {
  const terminals = [{ address: "t2", state: "live", labels: { "plan.session": "run-1", "claude.session": "a" } }];
  const get = (answer) => stand({ terminals, answer: (c, a) => (a[0] === "get" && a[1] === "t2" ? answer : undefined) });
  await assert.rejects(get(no("hc did not end within 120 seconds.", 127)).host.list(), /hc get t2 failed/);
  assert.deepEqual(await get(no('{"error":{"kind":"not_found","message":"no terminal"}}', 3)).host.list(), []);
});

test("every state of a herdr terminal is one of the contract's", () => {
  const live = (state, more = {}) => ({ state: "live", turn: 1, created_ms: 0, status: state && { state }, ...more });
  const old = START_GRACE_MS + 1;
  for (const [terminal, now, state] of [
    [live("working"), old, "working"], [live("blocked"), old, "waiting-on-person"], [live("error"), old, "failed"],
    [live("done"), old, "ended"], [live("idle"), old, "ended"],
    [live(null, { turn: 0 }), 10, "working"], [live("idle", { turn: 0 }), 10, "working"], [live(null, { turn: 0 }), old, "failed"], [live("idle", { turn: 0 }), old, "ended"],
    [{ state: "finished", exit_code: 0 }, old, "ended"], [{ state: "finished", exit_code: null, reason: "killed" }, old, "ended"],
    [{ state: "finished", exit_code: 2 }, old, "failed"],
  ]) assert.equal(stateOf(terminal, now).state, state, JSON.stringify(terminal));
  assert.match(stateOf({ state: "finished", exit_code: 2 }).error, /exit code 2/);
});

test("read gives the last message whole, and never a sub-agent's", async () => {
  const says = (id, content, more = {}) => JSON.stringify({ type: "assistant", ...more, message: { id, content } });
  const text = (t) => [{ type: "text", text: t }];
  const transcript = [
    says("m1", text("first")), says("m2", text("done 1\nmore")), says("m2", text("and the rest")), says("m2", [{ type: "tool_use" }]),
    says("m3", text("a sub-agent"), { isSidechain: true }), '{"type":"assistant","mess',
  ].join("\n");
  assert.equal(lastMessage(transcript), "done 1\nmore\n\nand the rest");
  const terminals = [{ address: "t2", state: "live", labels: { "claude.session": "a" } }];
  assert.deepEqual(await stand({ terminals, transcriptOf: async () => transcript }).host.read({ id: "a" }), { text: "done 1\nmore\n\nand the rest", from: "transcript" });
  const screen = stand({ terminals, answer: (c, a) => (a[0] === "read" ? ok("on screen\n\n") : undefined) });
  assert.deepEqual(await screen.host.read({ id: "a" }), { text: "on screen", from: "screen" });
  await assert.rejects(screen.host.read({ id: "gone" }), /no session gone/);
});

test("message types into the session and never forces a question's answer", async () => {
  const terminals = [{ address: "t2", state: "live", labels: { "claude.session": "a" } }, { address: "t3", state: "finished", labels: { "claude.session": "b" } }];
  const s = stand({ terminals });
  assert.deepEqual(await s.host.message({ id: "a", text: "go on" }), { delivered: true });
  assert.deepEqual(s.calls.at(-1), ["hc", "send", "t2", "go on", "--json"]);
  await assert.rejects(s.host.message({ id: "b", text: "x" }), /takes no message/);
  const blocked = stand({ terminals, answer: (c, a) => (a[0] === "send" ? no('{"error":{"message":"t2 is blocked"}}', 9) : undefined) });
  await assert.rejects(blocked.host.message({ id: "a", text: "x" }), /t2 is blocked/);
});

test("title names this session's own tab, and is declined without one", async () => {
  const s = stand();
  assert.deepEqual(await s.host.title({ title: "+my-plan:execute-plan" }), { titled: true });
  assert.deepEqual(s.calls.at(-1), ["herdr-app", "do", "tab.rename", '{"id":"tb1","name":"+my-plan:execute-plan"}']);
  assert.equal((await stand({ self: "t2", terminals: [{ address: "t2", state: "live", labels: {} }] }).host.title({ title: "x" })).titled, false);
});

test("start-elsewhere uses the folder as it is, for a session this run does not follow", async () => {
  const s = stand();
  const prompt = "/devbook-plan:execute-plan +my-plan";
  assert.equal((await s.host.startElsewhere({ folder: "D:\\Repos\\other", title: "Other", brief: prompt })).id, NEW);
  const ran = s.ran();
  assert.ok(ran.includes("--no-parent"));
  assert.equal(ran[ran.indexOf("--cwd") + 1], "D:/Repos/other");
  assert.ok(!("plan.session" in labelsIn(ran)) && !ran.includes("--backlog-worktree"));
  assert.equal(ran.at(-1), prompt);
  assert.equal(s.calls.filter((c) => c[0] === "git").length, 0);
  await assert.rejects(s.host.startElsewhere({ folder: "other", title: "x", brief: "x" }), /absolute path/);
  await assert.rejects(stand({ isFolder: () => false }).host.startElsewhere({ folder: "D:/gone", title: "x", brief: "x" }), /no folder/);
});

test("running says why herdr is no host here", async () => {
  assert.deepEqual(await stand().host.running(), { running: true });
  assert.match((await stand({ self: null }).host.running()).why, /not in a herdr terminal/);
  assert.match((await stand({ answer: () => no("no core") }).host.running()).why, /no core/);
});

test("small parts: a step's id, a terminal's name, a branch's worktree", () => {
  assert.deepEqual(stepOf({ brief: BRIEF }), { id: "read-it", title: "2 - Read it" });
  assert.deepEqual(stepOf({ brief: "You run one step of the plan `p`: `3 - Rename `foo`` (id `r`)" }), { id: "r", title: "3 - Rename `foo`" });
  assert.deepEqual(stepOf({ brief: "x", branch: "p/a" }), { id: "a", title: null });
  assert.equal(stepOf({ brief: "x", branch: "main" }), null);
  const name = terminalName("9 - Add execute-plan for herdr with sub-sessions", NEW);
  assert.ok(name.length <= 32 && /^[a-z0-9-]+$/.test(name), name);
  assert.equal(terminalName("", NEW), "session-11111111");
  assert.equal(worktreeOf("worktree D:/a\nbranch refs/heads/x\n", "y"), null);
});

const call = (args, env = {}) => {
  const { HC_TERMINAL_ID: _, ...rest } = process.env;
  const ran = spawnSync(process.execPath, [CALL, ...args], { encoding: "utf8", env: { ...rest, ...env }, timeout: 30_000 });
  return { status: ran.status, answer: JSON.parse(ran.stdout) };
};

test("outside a herdr terminal the script says that herdr is not running, and starts nothing", () => {
  const asked = call(["running"]);
  assert.deepEqual([asked.status, asked.answer.running], [0, false]);
  const start = call(["start", "t", "b"]);
  assert.deepEqual([start.status, start.answer.refused], [1, "failed"]);
});

test("publish writes the plan under herdr's app home, and refuses what is no plan", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "session-host-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const plan = path.join(home, "plan.json");
  fs.writeFileSync(plan, JSON.stringify({ title: "P", tag: "+p", steps: [{ number: 1, id: "a", title: "A", status: "ready" }] }));
  const wrote = call(["publish", `@${plan}`], { HERDR_APP_HOME: home });
  assert.equal(wrote.status, 0);
  assert.equal(JSON.parse(fs.readFileSync(wrote.answer.path, "utf8")).entries[0].title, "1 - A");
  assert.match(call(["publish", "{"], { HERDR_APP_HOME: home }).answer.error, /no JSON/);
});

test("the skill is found by the contract's name and answers every operation of it", () => {
  assert.match(/^description: (.*)$/m.exec(skill)[1], /devbook\.session-host@1/);
  assert.doesNotMatch(skill, /disable-model-invocation: true/, "a caller finds it in the live skill list");
  for (const operation of ["start", "list", "read", "message", "wait", "title", "start-elsewhere", "publish"]) assert.match(skill, new RegExp(`^\\| \`${operation}\` \\|`, "m"), operation);
});

test("nothing in the skill needs Backlog's app, server or plugins", () => {
  for (const file of ["host.mjs", "host-call.mjs", "plan-file.mjs"]) {
    const imports = [...fs.readFileSync(path.join(SKILL, "assets", file), "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(imports.filter((name) => !/^node:|^\.\/[\w-]+\.mjs$/.test(name)).filter((name) => name !== "path"), [], file);
  }
  assert.doesNotMatch(skill, /Backlog/);
});
