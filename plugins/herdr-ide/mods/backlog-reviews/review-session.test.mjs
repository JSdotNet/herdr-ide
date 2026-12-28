// A pull request's review session: the cards' state rules, the label that keeps it out of Shaping,
// Agents and Projects, the start, and the clean-up once the pull request is merged or closed.
//   node --test plugins/herdr-ide/mods/backlog-reviews/review-session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  HELD_LABEL, LOOKING, NO_CLONE_CARD, NO_POLICY_CARD, OLD_LAUNCHER, READING_SESSION, REVIEW_LABEL, REVIEW_OPTION, STARTING, WAITING, WITHHELD_TOOLS,
  accountOf, cardsOf, openedTab, cleanupCandidates, deliveryOf, isReviewTerminal, keyParts, launcherHolds, recordOf, sessionKey, sessionLabels, sessionTabName,
  sessionTerminal, sessionsToEnd, skillMessage, skillState, startArguments, startRefusal, startedTerminal, undoStart,
} from "./review-session.js";
import {
  CLEANUP_LOG_LINES, PLUGIN_ID, REVIEW_REFS, blocksOnFailure, cleanup, cleanupLog, installedPolicy, installedSkills, mergedRecord, readDoc, reviewFolder, statusConfigDir, storedKeys,
} from "./review-session.mjs";
import { AGENTS, terminalOf } from "../backlog-agents/agents.js";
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
  for (const [clone, why] of [[null, NO_CLONE_CARD], [undefined, LOOKING]]) {
    const [walk] = cardsOf({ clone });
    assert.equal(walk.disabled, why);
    assert.deepEqual(walk.actions, []);
  }
  assert.match(NO_CLONE_CARD, /cloned? this repository first/i);
  assert.match(NO_CLONE_CARD, /Backlog settings, Repositories/);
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
  assert.equal(args.task, "/herdr-ide:pr-walkthrough https://github.com/acme/webshop/pull/412");
  assert.deepEqual(args.argv.slice(6), ["C:/h/bin/start-claude.ps1", "--session-id", ID, "--backlog-review", "--permission-mode", "auto", "--disallowedTools", "Edit,NotebookEdit,mcp__*"]);
});

test("a start and a resume are both marked for the review hook and lose Edit, NotebookEdit and every MCP tool", () => {
  for (const resume of [false, true]) {
    const { argv } = startArguments({ clone: "D:/c", launcher: "l.ps1", transcriptId: ID, resume, profileArgs: ["--permission-mode", "acceptEdits", "--settings", "s.json"] });
    assert.ok(argv.includes(REVIEW_OPTION), `resume ${resume}`);
    assert.equal(REVIEW_OPTION, "--backlog-review");
    assert.deepEqual(argv.slice(-2), ["--disallowedTools", WITHHELD_TOOLS], `resume ${resume}`);
    assert.deepEqual(argv.slice(7, 9), [resume ? "--resume" : "--session-id", ID]);
  }
  // Write stays, for the skills' scratch file: the hook holds it to the temp folder.
  assert.equal(WITHHELD_TOOLS, "Edit,NotebookEdit,mcp__*");
});

// The hooks.json this plugin ships, and one whose review handler lets a call through when it fails.
const OWN_HOOKS = fs.readFileSync(path.join(HERE, "..", "..", "hooks", "hooks.json"), "utf8");
const UNBLOCKING_HOOKS = OWN_HOOKS.replace(', "onFailure": "block"', "");

// An installed plugin's folder: `policy` puts hooks/review-policy.mjs there, `hooks` is the text of
// its hooks/hooks.json, null for none.
function install(folder, { policy = true, hooks = OWN_HOOKS } = {}) {
  fs.mkdirSync(path.join(folder, "hooks"), { recursive: true });
  if (policy) fs.writeFileSync(path.join(folder, "hooks", "review-policy.mjs"), "");
  if (hooks !== null) fs.writeFileSync(path.join(folder, "hooks", "hooks.json"), hooks);
  return folder;
}
const onDisk = { exists: async (f) => fs.existsSync(f), read: async (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } } };

test("an installed plugin without the review hook starts no session, and the card says why", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const installed = (...roots) => JSON.stringify({ version: 2, plugins: { "herdr-ide@jsdotnet-herdr": roots.map((installPath) => ({ installPath })), "other@x": [{ installPath: "/nowhere" }] } });
    const older = install(path.join(root, "0.51.0"), { policy: false });
    const newer = install(path.join(root, "0.52.0"));
    assert.equal(await installedPolicy(installed(newer), onDisk), true);
    assert.equal(await installedPolicy(installed(older), onDisk), false);
    assert.equal(await installedPolicy(installed(newer, older), onDisk), false, "any install without it: which one Claude loads is not known here");
    assert.equal(await installedPolicy(installed(), onDisk), false, "not installed");
    assert.equal(await installedPolicy("not json", onDisk), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  const [walk, review] = cardsOf({ clone: "D:/c", skills: ["pr-review"], policy: false });
  assert.equal(walk.disabled, NO_POLICY_CARD);
  assert.deepEqual([walk.actions, review.actions], [[], []]);
  for (const reason of [/not installed/, /no review hook/, /when its hook fails/, /read-only/]) assert.match(NO_POLICY_CARD, reason);
  assert.ok(NO_POLICY_CARD.includes(PLUGIN_ID), "the card names the id to install under");
  assert.equal(startRefusal({ policy: false, launcherText: "# accepts: --backlog-review\n" }), NO_POLICY_CARD, "Ask starts no session either");
  assert.equal(startRefusal({ policy: true, launcherText: "# accepts: --backlog-review\n" }), null);
});

// An installed_plugins.json with herdr-ide under each marketplace id given: { id: [install folder] }.
const installedUnder = (ids) => JSON.stringify({ version: 2, plugins: Object.fromEntries(Object.entries(ids).map(([id, roots]) => [id, roots.map((installPath) => ({ installPath }))])) });

test("only the plugin installed under the id the launcher enables holds a session: another marketplace's neither counts nor vetoes", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const hooked = install(path.join(root, "hooked"));
    const bare = install(path.join(root, "bare"), { policy: false });
    assert.equal(await installedPolicy(installedUnder({ "herdr-ide@other": [hooked] }), onDisk), false, "the launcher does not enable that one");
    assert.equal(await installedPolicy(installedUnder({ "herdr-ide@jsdotnet-herdr-fork": [hooked] }), onDisk), false, "an id that only starts like it");
    assert.equal(await installedPolicy(installedUnder({ "herdr-ide@jsdotnet-backlog": [hooked] }), onDisk), false, "the id it had in Backlog's marketplace, which the launcher turns off");
    assert.equal(await installedPolicy(installedUnder({ [PLUGIN_ID]: [hooked], "herdr-ide@other": [bare] }), onDisk), true, "another id's install without the hook is no veto");
    assert.equal(await installedPolicy(installedUnder({ [PLUGIN_ID]: [bare], "herdr-ide@other": [hooked] }), onDisk), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("an installed plugin whose review hook lets a call through when it fails starts no session", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    assert.notEqual(UNBLOCKING_HOOKS, OWN_HOOKS);
    const current = install(path.join(root, "current"));
    const stale = install(path.join(root, "stale"), { hooks: UNBLOCKING_HOOKS });
    const policyOf = (...roots) => installedPolicy(installedUnder({ [PLUGIN_ID]: roots }), onDisk);
    assert.equal(await policyOf(current), true);
    assert.equal(await policyOf(stale), false, "the hook file is there, its handler does not block on a failure");
    assert.equal(await policyOf(install(path.join(root, "none"), { hooks: null })), false, "no hooks.json to read");
    assert.equal(await policyOf(install(path.join(root, "broken"), { hooks: "{ half" })), false, "a hooks.json that is not JSON");
    assert.equal(await policyOf(current, stale), false, "any install that does not block: which one Claude loads is not known here");
    assert.equal(await installedPolicy(installedUnder({ [PLUGIN_ID]: [current] }), { exists: onDisk.exists }), false, "nothing to read hooks.json with");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a hooks.json holds a session only when every handler that runs review-policy.mjs before a tool blocks on failure", () => {
  const hooksJson = (...handlers) => JSON.stringify({ hooks: { PreToolUse: [{ matcher: ".*", hooks: handlers }] } });
  const review = (more = {}) => ({ type: "command", command: "node \"${CLAUDE_PLUGIN_ROOT}/hooks/review-policy.mjs\"", timeout: 5, ...more });
  const other = { type: "command", command: "node \"${CLAUDE_PLUGIN_ROOT}/hooks/pr-policy.mjs\"", timeout: 5 };
  for (const [what, text, expected] of [
    ["blocks", hooksJson(review({ onFailure: "block" })), true],
    ["beside a handler of another hook that does not", hooksJson(other, review({ onFailure: "block" })), true],
    ["no onFailure", hooksJson(review()), false],
    ["continue", hooksJson(review({ onFailure: "continue" })), false],
    ["a second review handler that does not block", hooksJson(review({ onFailure: "block" }), review()), false],
    ["async, where the field has no effect", hooksJson(review({ onFailure: "block", async: true })), false],
    ["no review handler", hooksJson(other), false],
    ["the handler on another event", JSON.stringify({ hooks: { PostToolUse: [{ matcher: ".*", hooks: [review({ onFailure: "block" })] }] } }), false],
    ["not JSON", "{ half", false],
    ["no text", null, false],
    ["no hooks", "{}", false],
  ]) assert.equal(blocksOnFailure(text), expected, what);
});

test("the hooks.json this plugin ships passes the check the Reviews mod puts on an installed one", () => {
  assert.equal(blocksOnFailure(OWN_HOOKS), true);
});

test("the plugin id the Reviews mod counts is the one the launcher enables for every herdr start", () => {
  assert.equal(PLUGIN_ID, "herdr-ide@jsdotnet-herdr");
  const launcher = fs.readFileSync(path.join(HERE, "..", "..", "scripts", "start-claude.ps1"), "utf8");
  const hostPlugins = /^\$hostPlugins = \[ordered\]@\{(.*)\}\s*$/m.exec(launcher)?.[1] ?? "";
  assert.ok(hostPlugins.split(";").some((entry) => entry.trim() === `'${PLUGIN_ID}' = $true`), `$hostPlugins enables ${PLUGIN_ID}: ${hostPlugins}`);
});

test("the policy and the skills are read for the account the next delivery runs under", () => {
  const home = "C:/Users/me";
  for (const [what, record, given, expected] of [
    ["a recorded conversation runs under its recorded account", { transcriptId: ID, configDir: "D:/accounts/home" }, "D:/accounts/work", "D:/accounts/home"],
    ["recorded under Default", { transcriptId: ID, configDir: null }, "D:/accounts/work", "C:/Users/me/.claude"],
    ["no conversation yet: the repository's account", { configDir: "D:/accounts/home" }, "D:\\accounts\\work\\", "D:/accounts/work"],
    ["no record at all", null, "D:/accounts/work", "D:/accounts/work"],
    ["no record and no account given: Default", null, undefined, "C:/Users/me/.claude"],
    ["a conversation id that is none", { transcriptId: "nope", configDir: "D:/accounts/home" }, null, "C:/Users/me/.claude"],
  ]) assert.equal(statusConfigDir(record, given, home), expected, what);
});

test("an installed launcher that does not take --backlog-review starts no session, and the card says why", () => {
  assert.equal(launcherHolds(fs.readFileSync(path.join(HERE, "..", "..", "scripts", "start-claude.ps1"), "utf8")), true);
  const older = "<#\n  # accepts: --backlog-unattended\n  # accepts: --backlog-worktree\n#>\n";
  assert.equal(launcherHolds(older), false);
  assert.equal(launcherHolds(null), false);
  assert.equal(startRefusal({ policy: true, launcherText: older }), OLD_LAUNCHER);
  assert.equal(startRefusal({ policy: true, launcherText: null }), OLD_LAUNCHER, "no launcher to read");
  assert.match(OLD_LAUNCHER, /--backlog-review/);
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
  assert.equal(args.task, "/herdr-ide:pr-review https://github.com/acme/webshop/pull/412");
  assert.throws(() => startArguments({ clone: "", launcher: "l", transcriptId: ID }), /Clone this repository/);
  assert.throws(() => startArguments({ clone: "D:/c", launcher: null, transcriptId: ID }), /launcher/);
  assert.throws(() => startArguments({ clone: "D:/c", launcher: "l", transcriptId: ID, profileArgs: ["--permission-mode", "bypassPermissions"] }), /bypassPermissions/);
});

const held = { [REVIEW_LABEL]: KEY, [HELD_LABEL]: "1", "herdr.tab": "tab-1" };

test("the second skill goes to the live session; with its terminal gone the conversation is resumed", () => {
  assert.deepEqual(deliveryOf({ record: sent(), terminal: { state: "live", address: "t1", labels: held } }), { how: "send", address: "t1" });
  assert.deepEqual(deliveryOf({ record: sent(), terminal: null }), { how: "resume", transcriptId: ID });
  assert.deepEqual(deliveryOf({ record: null, terminal: null }), { how: "start" });
});

test("a terminal herdr restored on the recorded conversation without its labels is adopted, not resumed twice", () => {
  const restored = { address: "t9", state: "live", argv: ["pwsh", "-File", "l.ps1", "--resume", ID, REVIEW_OPTION] };
  assert.deepEqual(deliveryOf({ record: sent(), terminal: null, terminals: [restored] }), { how: "adopt", address: "t9", transcriptId: ID });
});

test("a live session not labelled as held is never sent to: it is stopped and its conversation resumed, marked", () => {
  const unheld = { state: "live", address: "t1", labels: { [REVIEW_LABEL]: KEY, "claude.session": ID, "herdr.tab": "tab-1" } };
  assert.deepEqual(deliveryOf({ record: sent(), terminal: unheld }),
    { how: "restart", address: "t1", stop: { command: "tab.close", args: { id: "tab-1" } }, transcriptId: ID });
  const noTab = { state: "live", address: "t2", labels: { [REVIEW_LABEL]: KEY, [HELD_LABEL]: "0" } };
  assert.deepEqual(deliveryOf({ record: sent(), terminal: noTab }),
    { how: "restart", address: "t2", stop: { command: "terminal.kill", args: { terminal: "t2" } }, transcriptId: ID });
  assert.equal(deliveryOf({ record: null, terminal: noTab }).transcriptId, null, "no conversation recorded: a new one starts");
  // One herdr restored, started before the launcher marked a review session.
  const restored = { address: "t9", state: "live", argv: ["pwsh", "-File", "l.ps1", "--resume", ID], labels: { "herdr.tab": "tab-9" } };
  assert.deepEqual(deliveryOf({ record: sent(), terminal: null, terminals: [restored] }),
    { how: "restart", address: "t9", stop: { command: "tab.close", args: { id: "tab-9" } }, transcriptId: ID });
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
  assert.deepEqual(sessionLabels(KEY, ID), [`backlog.review=${KEY}`, `claude.session=${ID}`, "backlog.review.held=1"]);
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
  // Agents lists a terminal by its backlog.agent label alone, which a review session never carries.
  for (const agent of AGENTS) assert.equal(terminalOf(agent.key, [reviewTerminal, ownSession]), null, agent.key);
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

test("a closed pull request whose clone is not known keeps its stored folder until its refs are removed", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const appHome = path.join(root, "app").replace(/\\/g, "/");
    const clone = path.join(root, "clone");
    fs.mkdirSync(clone);
    git(clone, "init", "-q");
    git(clone, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x");
    for (const ref of REVIEW_REFS(9)) git(clone, "update-ref", ref, "HEAD");
    const folder = reviewFolder(appHome, "acme/webshop", 9);
    fs.mkdirSync(folder, { recursive: true });
    const deps = {
      list: listDirs, git: runGit, remove: async (f) => fs.rmSync(f, { recursive: true, force: true }),
      runGh: async () => ({ ok: true, stdout: JSON.stringify({ state: "MERGED" }) }),
    };
    const unknown = await cleanup({ appHome, open: [], read: ["acme/webshop"] }, deps);
    assert.deepEqual(unknown.closed, []);
    assert.deepEqual(unknown.kept, ["acme/webshop#9"]);
    assert.equal(unknown.errors.length, 1);
    assert.match(unknown.errors[0], /acme\/webshop#9.*clone/);
    assert.equal(fs.existsSync(folder), true, "the stored folder stays");
    assert.equal(git(clone, "for-each-ref", "--format=%(refname)", "refs/backlog").split("\n").filter(Boolean).length, 2, "and so do its refs");

    const known = await cleanup({ appHome, open: [], read: ["acme/webshop"], clones: { "acme/webshop": clone } }, deps);
    assert.deepEqual(known, { v: 1, closed: ["acme/webshop#9"], kept: [], errors: [] });
    assert.equal(fs.existsSync(folder), false);
    assert.equal(git(clone, "for-each-ref", "--format=%(refname)", "refs/backlog"), "");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a ref git could not remove keeps the stored folder too", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const appHome = root.replace(/\\/g, "/");
    fs.mkdirSync(reviewFolder(appHome, "acme/webshop", 9), { recursive: true });
    const out = await cleanup({ appHome, open: [], read: ["acme/webshop"], clones: { "acme/webshop": "D:/gone" } }, {
      list: listDirs, remove: async () => assert.fail("nothing is removed"),
      runGh: async () => ({ ok: true, stdout: JSON.stringify({ state: "CLOSED" }) }),
      git: async () => ({ code: 128, stdout: "", stderr: "fatal: cannot change to 'D:/gone': No such file or directory" }),
    });
    assert.deepEqual(out.closed, []);
    assert.deepEqual(out.kept, ["acme/webshop#9"]);
    assert.match(out.errors[0], /cannot change to/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the clean-up's errors are logged, each with its time, the log kept to its newest lines", () => {
  const at = Date.parse("2026-12-18T09:00:00Z");
  assert.equal(cleanupLog("", ["a failed", "b failed"], at), "2026-12-18T09:00:00.000Z a failed\n2026-12-18T09:00:00.000Z b failed\n");
  assert.equal(cleanupLog("old line\n", ["two\nlines"], at), "old line\n2026-12-18T09:00:00.000Z two lines\n");
  assert.equal(cleanupLog("old line\n", [], at), null, "nothing to log: the file is left alone");
  const long = Array.from({ length: CLEANUP_LOG_LINES + 5 }, (_v, i) => `line ${i}`).join("\n");
  const kept = cleanupLog(`${long}\n`, ["newest"], at).trimEnd().split("\n");
  assert.equal(kept.length, CLEANUP_LOG_LINES);
  assert.match(kept.at(-1), /newest$/);
});

test("a clean-up error a pull request's last logged line already says is not logged again", () => {
  const at = Date.parse("2026-12-18T09:00:00Z");
  const noClone = "acme/webshop#9 is merged, but no clone folder is known for acme/webshop: its review refs and stored folder are kept.";
  const once = cleanupLog("", [noClone], at);
  assert.equal(cleanupLog(once, [noClone], at + 60_000), null, "the same line a minute later");
  const other = "acme/webshop#10 is closed, but no clone folder is known for acme/webshop: its review refs and stored folder are kept.";
  const two = cleanupLog(once, [noClone, other], at + 60_000);
  assert.equal(two, `${once}2026-12-18T09:01:00.000Z ${other}\n`, "another pull request's line is added");
  assert.equal(cleanupLog(two, [noClone, other], at + 120_000), null, "each compared with its own last line");
  const changed = "git update-ref -d refs/backlog/reviews/9 failed in D:/c for acme/webshop#9: locked";
  const three = cleanupLog(two, [changed], at + 120_000);
  assert.match(three, /locked\n$/);
  assert.match(cleanupLog(three, [noClone], at + 180_000), /stored folder are kept\.\n$/, "said again once something else was said of it since");
  assert.equal(cleanupLog("2026-12-18T09:00:00.000Z gh failed\n", ["gh failed"], at + 60_000), null, "a line that names no pull request, by its text");
});

// ---- the script

test("the installed plugin's skills come from installed_plugins.json", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    for (const s of ["pr-walkthrough", "pr-review", "empty"]) fs.mkdirSync(path.join(root, "skills", s), { recursive: true });
    fs.writeFileSync(path.join(root, "skills", "pr-walkthrough", "SKILL.md"), "x");
    fs.writeFileSync(path.join(root, "skills", "pr-review", "SKILL.md"), "x");
    const text = JSON.stringify({ version: 2, plugins: { "herdr-ide@jsdotnet-herdr": [{ installPath: root }], "other@x": [{ installPath: "/nowhere" }] } });
    const exists = async (f) => fs.existsSync(f);
    assert.deepEqual(await installedSkills(text, { list: listDirs, exists }), ["pr-review", "pr-walkthrough"]);
    assert.deepEqual(await installedSkills(installedUnder({ "herdr-ide@other": [root] }), { list: listDirs, exists }), [], "the install the policy does not count shows no card either");
    assert.deepEqual(await installedSkills("not json", { list: listDirs, exists }), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("status answers the policy of the recorded account for a recorded conversation, of the account given before one", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-session-"));
  try {
    const appHome = path.join(root, "app").replace(/\\/g, "/");
    const script = path.join(HERE, "review-session.mjs");
    const node = (...args) => JSON.parse(execFileSync(process.execPath, [script, ...args, "--app-home", appHome], { encoding: "utf8" }));
    const plugin = install(path.join(root, "plugin"));
    fs.mkdirSync(path.join(plugin, "skills", "pr-review"), { recursive: true });
    fs.writeFileSync(path.join(plugin, "skills", "pr-review", "SKILL.md"), "x");
    const without = path.join(root, "account-a");
    const holding = path.join(root, "account-b");
    fs.mkdirSync(path.join(without, "plugins"), { recursive: true });
    fs.mkdirSync(path.join(holding, "plugins"), { recursive: true });
    fs.writeFileSync(path.join(holding, "plugins", "installed_plugins.json"), installedUnder({ [PLUGIN_ID]: [plugin] }));
    const status = (number, configDir) => node("status", "--repository", "acme/webshop", "--number", String(number), "--config-dir", configDir);
    const record = (number, set) => node("record", "--repository", "acme/webshop", "--number", String(number), "--set", JSON.stringify(set));

    record(412, { transcriptId: ID, configDir: without });
    const resumed = status(412, holding);
    assert.equal(resumed.policy, false, "the conversation resumes under the account without the plugin");
    assert.deepEqual(resumed.skills, []);

    record(413, { configDir: without });
    const fresh = status(413, holding);
    assert.equal(fresh.policy, true, "no conversation recorded: the start runs under the account given");
    assert.deepEqual(fresh.skills, ["pr-review"]);

    record(414, { transcriptId: ID, configDir: holding });
    assert.equal(status(414, without).policy, true, "and the other way round");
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
    // Recorded too: without it a recorded conversation is read under the person's own ~/.claude.
    const noClaude = path.join(root, "no-claude");
    node("record", ...pr, "--set", JSON.stringify({ transcriptId: ID, configDir: noClaude, sent: { walk: 5 } }));
    const folder = reviewFolder(appHome, "Acme/Webshop", 412);
    fs.writeFileSync(`${folder}/review.json`, JSON.stringify({ head: "abc", remarks: [] }));
    const status = node("status", ...pr, "--config-dir", noClaude);
    assert.deepEqual(status.record.sent, { walk: 5, review: null });
    assert.deepEqual(status.outputs, { walk: false, review: true });
    assert.equal(status.outputsAt.walk, null);
    assert.ok(Number.isFinite(status.outputsAt.review));
    assert.equal(status.walkthrough, null);
    fs.writeFileSync(`${folder}/walkthrough.json`, "\uFEFF" + JSON.stringify({ head: "abc", gist: "G", steps: [] }));
    const walked = node("status", ...pr, "--config-dir", noClaude);
    assert.deepEqual(walked.walkthrough, { doc: { head: "abc", gist: "G", steps: [] } });
    assert.ok(Number.isFinite(walked.outputsAt.walk));
    fs.writeFileSync(`${folder}/walkthrough.json`, "{ half");
    assert.match(node("status", ...pr, "--config-dir", noClaude).walkthrough.error, /^walkthrough\.json is not JSON/);
    fs.writeFileSync(`${folder}/walkthrough.json`, "");
    const empty = node("status", ...pr, "--config-dir", noClaude);
    assert.equal(empty.outputs.walk, true, "an empty walkthrough.json is an output that cannot be read, not no output");
    assert.ok(Number.isFinite(empty.outputsAt.walk));
    assert.match(empty.walkthrough.error, /^walkthrough\.json is not JSON/);
    assert.equal(cardsOf({ skills: [], clone: "D:/c", record: empty.record, outputs: empty.outputs, outputsAt: empty.outputsAt })[0].state, "done", "so its card is not Not started");
    fs.rmSync(`${folder}/walkthrough.json`);
    assert.deepEqual(status.skills, []);
    assert.equal(status.policy, false, "no installed plugin: no review hook");
    fs.rmSync(`${folder}/review.json`);
    node("forget", ...pr);
    assert.equal(fs.existsSync(folder), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
