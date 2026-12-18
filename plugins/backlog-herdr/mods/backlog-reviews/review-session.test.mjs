// A pull request's review session: the cards' state rules, the label that keeps it out of Shaping,
// Agents and Projects, the start, and the clean-up once the pull request is merged or closed.
//   node --test plugins/backlog-herdr/mods/backlog-reviews/review-session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  LOOKING, NO_BACKLOG_CARD, NO_CLONE_CARD, READING_SESSION, REVIEW_LABEL, STARTING, WAITING, WITHHELD_TOOLS,
  accountOf, cardsOf, openedTab, cleanupCandidates, deliveryOf, isReviewTerminal, keyParts, recordOf, sessionKey, sessionLabels, sessionTabName,
  sessionTerminal, sessionsToEnd, skillMessage, skillState, startArguments, startedTerminal, undoStart,
} from "./review-session.js";
import { REVIEW_REFS, cleanup, installedSkills, mergedRecord, readDoc, reviewFolder, storedKeys } from "./review-session.mjs";
import { elsewhere } from "../backlog-shaping/shaping.js";
import { groupsOf, isSession } from "../backlog-projects/projects.js";
import { backToReview } from "../backlog-area/scope.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const KEY = "acme/webshop#412";
const sent = (walk = 1_000, review = null, stopped = {}) => ({ transcriptId: ID, sent: { walk, review }, stopped });
const live = (status = "working") => ({ live: true, status });

// ---- state rules

test("a skill never sent is not started", () => {
  assert.deepEqual(skillState("walk", { record: null }), { state: "not-started", waiting: false });
});

test("a skill sent to a live session runs; blocked or listed by Backlog, it waits on the person", () => {
  assert.deepEqual(skillState("walk", { record: sent(), session: live() }), { state: "running", waiting: false });
  assert.deepEqual(skillState("walk", { record: sent(), session: live("blocked") }), { state: "running", waiting: true });
  assert.deepEqual(skillState("walk", { record: sent(), session: live("idle"), waiting: true }), { state: "running", waiting: true });
});

test("a skill whose output is stored is done, whatever the session does", () => {
  assert.equal(skillState("walk", { record: sent(), outputs: { walk: true }, session: live() }).state, "done");
  assert.equal(skillState("review", { record: null, outputs: { review: true } }).state, "done");
});

test("sent again after its output was stored, a skill runs until the new output is saved", () => {
  const again = { record: sent(5_000), outputs: { walk: true }, outputsAt: { walk: 2_000 }, session: live() };
  assert.equal(skillState("walk", again).state, "running");
  assert.equal(skillState("walk", { ...again, outputsAt: { walk: 6_000 } }).state, "done");
  assert.equal(skillState("walk", { ...again, session: null }).state, "done", "its session gone");
  assert.equal(skillState("walk", { ...again, record: sent(5_000, null, { walk: 5_500 }) }).state, "done", "stopped");
  assert.equal(skillState("walk", { ...again, outputsAt: {} }).state, "done", "no time known: done, as before");
});

test("stopped after it was sent, or its session gone, a skill is not started again", () => {
  assert.equal(skillState("walk", { record: sent(1_000, null, { walk: 2_000 }), session: live() }).state, "not-started");
  assert.equal(skillState("walk", { record: sent(), session: null }).state, "not-started");
  // Sent again after a stop: running.
  assert.equal(skillState("walk", { record: sent(3_000, null, { walk: 2_000 }), session: live() }).state, "running");
});

test("a stored record is read safely", () => {
  assert.deepEqual(recordOf({ transcriptId: "nope", sent: { walk: "x" } }), { transcriptId: null, configDir: null, sent: { walk: null, review: null }, stopped: { walk: null, review: null } });
  assert.deepEqual(mergedRecord(sent(1_000), { sent: { review: 5 }, stopped: { walk: 4 } }).sent, { walk: 1_000, review: 5 });
});

// ---- the cards

test("the Review card shows only when the installed plugin has the pr-review skill", () => {
  assert.deepEqual(cardsOf({ clone: "D:/c", skills: ["pr-walkthrough"] }).map((c) => c.id), ["walk"]);
  assert.deepEqual(cardsOf({ clone: "D:/c", skills: ["pr-walkthrough", "pr-review"] }).map((c) => c.id), ["walk", "review"]);
});

test("not started, a card offers its skill, the Walkthrough first", () => {
  const [walk, review] = cardsOf({ clone: "D:/c", skills: ["pr-review"] });
  assert.deepEqual(walk.actions, [{ id: "start", label: "Walk me through it", primary: true }]);
  assert.deepEqual(review.actions, [{ id: "start", label: "Review it", primary: false }]);
  assert.equal(walk.state, "not-started");
});

test("without a clone the cards are off and say why", () => {
  for (const [clone, why] of [[null, NO_CLONE_CARD], [false, NO_BACKLOG_CARD], [undefined, LOOKING]]) {
    const [walk] = cardsOf({ clone });
    assert.equal(walk.disabled, why);
    assert.deepEqual(walk.actions, []);
  }
  assert.match(NO_CLONE_CARD, /cloned? this repository first/i);
});

test("running, a card offers Show progress and Stop, and the other skill waits", () => {
  const [walk, review] = cardsOf({ clone: "D:/c", skills: ["pr-review"], record: sent(), session: live() });
  assert.deepEqual(walk.actions.map((a) => a.label), ["Show progress", "Stop"]);
  assert.equal(walk.state, "running");
  assert.match(review.disabled, /walkthrough to finish/);
});

test("waiting on the person, the card says so", () => {
  const [walk] = cardsOf({ clone: "D:/c", record: sent(), session: live("blocked") });
  assert.equal(walk.text, WAITING);
  assert.equal(walk.waiting, true);
});

test("done, a card opens its session; a start under way says so; a failure is the card's own", () => {
  const [walk, review] = cardsOf({ clone: "D:/c", skills: ["pr-review"], record: sent(), outputs: { walk: true }, session: live("idle") });
  assert.deepEqual(walk.actions, [{ id: "show", label: "Open", primary: false }]);
  assert.deepEqual(review.actions.map((a) => a.id), ["start"]);
  assert.equal(cardsOf({ clone: "D:/c", busy: "walk" })[0].text, STARTING);
  assert.equal(cardsOf({ clone: "D:/c", error: { id: "walk", text: "Claude did not start" } })[0].error, "Claude did not start");
});

test("done with its session gone, a card offers nothing to open; its record unread, no card starts", () => {
  assert.deepEqual(cardsOf({ clone: "D:/c", record: sent(), outputs: { walk: true } })[0].actions, []);
  const [walk] = cardsOf({ clone: "D:/c", ready: false });
  assert.equal(walk.disabled, READING_SESSION);
  assert.deepEqual(walk.actions, []);
});

// ---- the start

test("a start runs the launcher in the clone, in the background, read-only, its first message the skill and the URL", () => {
  const args = startArguments({ clone: "D:\\src\\webshop\\", launcher: "C:/h/bin/start-claude.ps1", transcriptId: ID, profileArgs: ["--permission-mode", "auto"], message: skillMessage("walk", "acme/webshop", 412), name: sessionTabName("webshop", "acme/webshop", 412) });
  assert.equal(args.folder, "D:/src/webshop");
  assert.equal(args.focus, false);
  assert.equal(args.name, "Review webshop #412");
  assert.equal(args.task, "/backlog-herdr:pr-walkthrough https://github.com/acme/webshop/pull/412");
  assert.deepEqual(args.argv.slice(6), ["C:/h/bin/start-claude.ps1", "--session-id", ID, "--permission-mode", "auto", "--disallowedTools", WITHHELD_TOOLS]);
  // Nothing changes a file in place; Write stays for the walkthrough's scratch file.
  assert.equal(WITHHELD_TOOLS, "Edit,NotebookEdit");
});

test("a resume runs under the account recorded at the start, a start under the repository's", () => {
  const launch = { configDir: "D:/accounts/work", defaultAccount: false, accounts: 1 };
  assert.deepEqual(accountOf({ transcriptId: ID, configDir: "D:/accounts/home" }, launch, true), { configDir: "D:/accounts/home", defaultAccount: false });
  assert.deepEqual(accountOf({ transcriptId: ID, configDir: null }, launch, true), { configDir: null, defaultAccount: true });
  assert.deepEqual(accountOf({ transcriptId: ID, configDir: null }, { accounts: 0 }, true), { configDir: null, defaultAccount: false });
  assert.deepEqual(accountOf(null, launch, false), { configDir: "D:/accounts/work", defaultAccount: false });
});

test("a start's tab is the new one named as asked, so a start whose terminal never showed is closed too", () => {
  const tabs = [{ id: "a", name: "Review webshop #412" }, { id: "b", name: "Review webshop #412" }, { id: "c", name: "other" }];
  assert.equal(openedTab(tabs, ["a"], "Review webshop #412"), "b");
  assert.equal(openedTab(tabs, ["a", "b"], "Review webshop #412"), null);
});

test("a resume names the recorded conversation; no clone, no launcher or bypassPermissions start nothing", () => {
  const args = startArguments({ clone: "D:/c", launcher: "l.ps1", transcriptId: ID, resume: true, message: skillMessage("review", "acme/webshop", 412) });
  assert.deepEqual(args.argv.slice(7, 9), ["--resume", ID]);
  assert.equal(args.task, "/backlog-herdr:pr-review https://github.com/acme/webshop/pull/412");
  assert.throws(() => startArguments({ clone: "", launcher: "l", transcriptId: ID }), /Clone this repository/);
  assert.throws(() => startArguments({ clone: "D:/c", launcher: null, transcriptId: ID }), /launcher/);
  assert.throws(() => startArguments({ clone: "D:/c", launcher: "l", transcriptId: ID, profileArgs: ["--permission-mode", "bypassPermissions"] }), /bypassPermissions/);
});

test("the second skill goes to the live session; with its terminal gone the conversation is resumed", () => {
  assert.deepEqual(deliveryOf({ record: sent(), terminal: { state: "live", address: "t1" } }), { how: "send", address: "t1" });
  assert.deepEqual(deliveryOf({ record: sent(), terminal: null }), { how: "resume", transcriptId: ID });
  assert.deepEqual(deliveryOf({ record: null, terminal: null }), { how: "start" });
});

test("a terminal herdr restored on the recorded conversation without its labels is adopted, not resumed twice", () => {
  const restored = { address: "t9", state: "live", argv: ["pwsh", "-File", "l.ps1", "--resume", ID] };
  assert.deepEqual(deliveryOf({ record: sent(), terminal: null, terminals: [restored] }), { how: "adopt", address: "t9", transcriptId: ID });
});

test("a start finds its terminal by the conversation its argv names", () => {
  const terminals = [
    { address: "a", state: "live", argv: ["pwsh", "-File", "l.ps1", "--session-id", "other"] },
    { address: "b", state: "live", argv: ["pwsh -File l.ps1 --resume", ID] },
    { address: "c", state: "live", argv: ["pwsh", "--session-id", ID], labels: { [REVIEW_LABEL]: KEY } },
  ];
  assert.equal(startedTerminal(terminals, ID)?.address, "b");
});

test("a failed start closes its tab and drops a record it made, never one that was there", () => {
  assert.deepEqual(undoStart({ terminal: { address: "t" }, tab: "tab-1", created: true }), { steps: [{ command: "tab.close", args: { id: "tab-1" } }], forget: true });
  assert.deepEqual(undoStart({ terminal: { address: "t" }, created: false }), { steps: [{ command: "terminal.kill", args: { terminal: "t" } }], forget: false });
  assert.deepEqual(undoStart({}), { steps: [], forget: false });
});

// ---- the label and the filter

test("the terminal is labelled with the pull request and its conversation, and found by it", () => {
  assert.deepEqual(sessionLabels(KEY, ID), [`backlog.review=${KEY}`, `claude.session=${ID}`]);
  assert.equal(sessionKey("acme/webshop", 412), KEY);
  assert.deepEqual(keyParts(KEY), { repository: "acme/webshop", number: 412 });
  assert.equal(sessionKey("acme", 412), null);
  const terminals = [{ address: "old", state: "finished", labels: { [REVIEW_LABEL]: KEY } }, { address: "t", state: "live", labels: { [REVIEW_LABEL]: "Acme/Webshop#412" } }];
  assert.equal(sessionTerminal(terminals, KEY)?.address, "t");
});

const reviewTerminal = { address: "r", state: "live", status: "working", cwd: "D:/src/webshop", labels: { [REVIEW_LABEL]: KEY, "claude.session": ID, "herdr.tab": "tab-r" } };
const ownSession = { address: "s", state: "live", status: "idle", cwd: "D:/src/webshop", labels: { "claude.session": "1f8fad5b-d9cb-469f-a165-70867728950e" } };

test("Shaping, Agents and Projects leave review sessions out", () => {
  assert.equal(isReviewTerminal(reviewTerminal), true);
  assert.equal(isReviewTerminal(ownSession), false);
  assert.equal(elsewhere(reviewTerminal), true);
  assert.equal(elsewhere(ownSession), false);
  assert.equal(isSession(reviewTerminal, new Set(["r"])), false);
  assert.equal(isSession(ownSession), true);
  const rows = groupsOf([reviewTerminal, ownSession], { reporting: new Set(["r", "s"]), repoOf: () => "webshop" }).flatMap((g) => g.rows.map((r) => r.address));
  assert.deepEqual(rows, ["s"]);
});

test("the Session header offers the way back to the page Show progress came from", () => {
  const review = { repository: "acme/webshop", alias: "webshop", number: 412 };
  const selected = { terminal: "r", from: "review", review: KEY };
  assert.equal(backToReview("chat", selected, review), "webshop #412");
  assert.equal(backToReview("review", selected, review), null);
  assert.equal(backToReview("chat", { ...selected, terminal: null }, review), null);
  assert.equal(backToReview("chat", { ...selected, from: "projects" }, review), null);
  assert.equal(backToReview("chat", selected, { ...review, number: 7 }), null);
});

// ---- the clean-up

test("only stored pull requests a successful read no longer lists are asked about", () => {
  const doc = { projects: [
    { repository: "acme/webshop", error: null, rows: [{ number: 412 }] },
    { repository: "acme/api", error: "GitHub could not be read", rows: [] },
  ] };
  assert.deepEqual(cleanupCandidates(["acme/webshop#412", "acme/webshop#9", "acme/api#3", "other/repo#1"], doc), ["acme/webshop#9"]);
  assert.deepEqual(readDoc(["acme/webshop#412"], ["acme/webshop"]), { projects: [{ repository: "acme/webshop", error: null, rows: [{ number: 412 }] }] });
});

test("a closed pull request's idle session ends; a working one is left for a later pass", () => {
  const idle = { ...reviewTerminal, address: "i", status: "idle", labels: { ...reviewTerminal.labels, "herdr.tab": "tab-i" } };
  const busy = { ...reviewTerminal, labels: { [REVIEW_LABEL]: KEY } };
  assert.deepEqual(sessionsToEnd([idle], [{ address: "i", status: "idle" }], [KEY]), [{ command: "tab.close", args: { id: "tab-i" } }]);
  assert.deepEqual(sessionsToEnd([busy], [{ address: "r", status: "working" }], [KEY]), []);
  assert.deepEqual(sessionsToEnd([{ ...busy, status: null }], [], [KEY]), [{ command: "terminal.kill", args: { terminal: "r" } }]);
  assert.deepEqual(sessionsToEnd([idle], [], ["acme/webshop#1"]), []);
});

const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();
const runGit = (clone, args) => {
  try { return Promise.resolve({ code: 0, stdout: git(clone, ...args), stderr: "" }); } catch (e) { return Promise.resolve({ code: 1, stdout: "", stderr: String(e.stderr ?? e.message) }); }
};
const listDirs = async (folder) => fs.readdirSync(folder, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

test("merged or closed, a pull request's refs and stored folder go; an open one stays", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const appHome = path.join(root, "app").replace(/\\/g, "/");
    const clone = path.join(root, "clone");
    fs.mkdirSync(clone);
    git(clone, "init", "-q");
    git(clone, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x");
    for (const n of [9, 10, 11]) for (const ref of REVIEW_REFS(n)) git(clone, "update-ref", ref, "HEAD");
    for (const n of [9, 10, 11, 412]) {
      fs.mkdirSync(reviewFolder(appHome, "acme/webshop", n), { recursive: true });
      fs.writeFileSync(`${reviewFolder(appHome, "acme/webshop", n)}/session.json`, "{}");
    }
    assert.deepEqual((await storedKeys(appHome, listDirs)).sort(), ["acme/webshop#10", "acme/webshop#11", "acme/webshop#412", "acme/webshop#9"]);
    const states = { 9: "MERGED", 10: "CLOSED", 11: "OPEN" };
    const asked = [];
    const out = await cleanup({ appHome, open: ["acme/webshop#412"], read: ["acme/webshop"], clones: { "Acme/Webshop": clone } }, {
      list: listDirs,
      runGh: async (repository, args) => { asked.push(args[2]); return { ok: true, stdout: JSON.stringify({ state: states[args[2]] }) }; },
      git: runGit,
      remove: async (folder) => fs.rmSync(folder, { recursive: true, force: true }),
    });
    assert.deepEqual(asked.sort(), ["10", "11", "9"]);
    assert.deepEqual(out.closed.sort(), ["acme/webshop#10", "acme/webshop#9"]);
    assert.deepEqual(out.kept, ["acme/webshop#11"]);
    assert.deepEqual(out.errors, []);
    const refs = git(clone, "for-each-ref", "--format=%(refname)", "refs/backlog").split("\n").filter(Boolean).sort();
    assert.deepEqual(refs, ["refs/backlog/review-bases/11", "refs/backlog/reviews/11"]);
    assert.equal(fs.existsSync(reviewFolder(appHome, "acme/webshop", 9)), false);
    assert.equal(fs.existsSync(reviewFolder(appHome, "acme/webshop", 11)), true);
    assert.equal(fs.existsSync(reviewFolder(appHome, "acme/webshop", 412)), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("GitHub not answering keeps the stored review and says why", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const appHome = root.replace(/\\/g, "/");
    fs.mkdirSync(reviewFolder(appHome, "acme/webshop", 9), { recursive: true });
    const out = await cleanup({ appHome, open: [], read: ["acme/webshop"] }, {
      list: listDirs, git: runGit, remove: async () => assert.fail("nothing is removed"),
      runGh: async () => ({ ok: false, error: "gh pr view failed for acme/webshop" }),
    });
    assert.deepEqual(out, { v: 1, closed: [], kept: ["acme/webshop#9"], errors: ["gh pr view failed for acme/webshop"] });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---- the script

test("the installed plugin's skills come from installed_plugins.json", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    for (const s of ["pr-walkthrough", "pr-review", "empty"]) fs.mkdirSync(path.join(root, "skills", s), { recursive: true });
    fs.writeFileSync(path.join(root, "skills", "pr-walkthrough", "SKILL.md"), "x");
    fs.writeFileSync(path.join(root, "skills", "pr-review", "SKILL.md"), "x");
    const text = JSON.stringify({ version: 2, plugins: { "backlog-herdr@jsdotnet-backlog": [{ installPath: root }], "other@x": [{ installPath: "/nowhere" }] } });
    const exists = async (f) => fs.existsSync(f);
    assert.deepEqual(await installedSkills(text, { list: listDirs, exists }), ["pr-review", "pr-walkthrough"]);
    assert.deepEqual(await installedSkills("not json", { list: listDirs, exists }), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("record, status and forget keep and drop the session's record beside the walkthrough", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const appHome = root.replace(/\\/g, "/");
    const script = path.join(HERE, "review-session.mjs");
    const node = (...args) => JSON.parse(execFileSync(process.execPath, [script, ...args, "--app-home", appHome], { encoding: "utf8" }));
    const pr = ["--repository", "Acme/Webshop", "--number", "412"];
    node("record", ...pr, "--set", JSON.stringify({ transcriptId: ID, sent: { walk: 5 } }));
    const folder = reviewFolder(appHome, "Acme/Webshop", 412);
    fs.writeFileSync(`${folder}/review.json`, JSON.stringify({ head: "abc", remarks: [] }));
    const status = node("status", ...pr, "--config-dir", path.join(root, "no-claude"));
    assert.deepEqual(status.record.sent, { walk: 5, review: null });
    assert.deepEqual(status.outputs, { walk: false, review: true });
    assert.equal(status.outputsAt.walk, null);
    assert.ok(Number.isFinite(status.outputsAt.review));
    assert.equal(status.walkthrough, null);
    fs.writeFileSync(`${folder}/walkthrough.json`, "\uFEFF" + JSON.stringify({ head: "abc", gist: "G", steps: [] }));
    const walked = node("status", ...pr, "--config-dir", path.join(root, "no-claude"));
    assert.deepEqual(walked.walkthrough, { doc: { head: "abc", gist: "G", steps: [] } });
    assert.ok(Number.isFinite(walked.outputsAt.walk));
    fs.writeFileSync(`${folder}/walkthrough.json`, "{ half");
    assert.match(node("status", ...pr, "--config-dir", path.join(root, "no-claude")).walkthrough.error, /^walkthrough\.json is not JSON/);
    fs.rmSync(`${folder}/walkthrough.json`);
    assert.deepEqual(status.skills, []);
    fs.rmSync(`${folder}/review.json`);
    node("forget", ...pr);
    assert.equal(fs.existsSync(folder), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
