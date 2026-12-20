// The herdr adapter of the session-host port (skills/orchestrator/assets/herdr-host.mjs), driven
// against recorded `hc ls` and `hc send` output and a stand-in for git, herdr-app and hc, and held
// to the same port answers as backlog-tools' fake session host.
//   node --test plugins/backlog-herdr/tests/herdr-host.test.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { deliverAnswers, dispatchRequest, countSessions, requestBackground } from "../skills/orchestrator/assets/dispatcher-logic.mjs";
import {
    blockKind,
    deliveryTarget,
    herdrBrief,
    herdrHost,
    launchArgv,
    launcherMarks,
    launcherTakesWorktree,
    memoryRecords,
    removeWorktreeDocker,
    requestOf,
    resumeTabArguments,
    samePath,
    shellOnly,
    sendOutcome,
    stateOf,
    tabNewArguments,
    terminalsOf,
    unlabelledInside,
    worktreeLabelValues,
    worktreePlace,
} from "../skills/orchestrator/assets/herdr-host.mjs";
import { canCleanUp, OPERATIONS, WORKTREE_ENV, WORKTREE_LABEL } from "../skills/orchestrator/assets/session-host-port.mjs";
import { fixBrief } from "../../backlog-tools/resources/dispatch/assets/mend-logic.mjs";
import { releaseLine } from "../skills/project-manager/assets/pm-logic.mjs";
import { fakeSessionHost } from "../../backlog-tools/resources/dispatch/assets/fake-session-host.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const recorded = (name) => fs.readFileSync(path.join(HERE, "fixtures", name), "utf8");
const SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "orchestrator", "SKILL.md"), "utf8");
const LAUNCHER = "C:/Users/you/.config/herdr-app/bin/start-claude.ps1";

// git, herdr-app and hc as this machine answered them: `hc ls` starts from the recorded output, and
// a tab.new adds the terminal herdr would, in the folder it was given, before Claude reports.
function herdr({
    clock = { now: 1_000_000 },
    sendAnswer = { status: 0, stdout: "{\"sent\":true}", stderr: "" },
    getAnswer = { status: 0, stdout: recorded("hc-get-blocked-question.json"), stderr: "" },
    interruptAnswer = { status: 0, stdout: recorded("hc-interrupt-stopped.json"), stderr: "" },
    tabFails = false,
} = {}) {
    const calls = [];
    const terminals = terminalsOf(recorded("hc-ls-recorded.json"));
    let next = 20;
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (command === "git" && args.includes("symbolic-ref")) return { status: 0, stdout: "origin/main\n", stderr: "" };
        if (command === "git") return { status: 0, stdout: "", stderr: "" };
        if (command === "herdr-app") {
            if (tabFails) return { status: 1, stdout: "", stderr: "no Herdr window" };
            const tab = JSON.parse(args[2]);
            terminals.push({ address: `t${next++}`, agent: "C:\\Program Files\\PowerShell\\7\\pwsh.exe", cwd: tab.folder.replace(/\//g, "\\"), state: "live", turn: 0, where: `Backlog / ${tab.name}` });
            return { status: 0, stdout: "{\"ok\":true}", stderr: "" };
        }
        if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ hidden_finished: 0, terminals }), stderr: "" };
        if (args[0] === "label") return { status: 0, stdout: "", stderr: "" };
        if (args[0] === "send") return sendAnswer;
        if (args[0] === "get") return getAnswer;
        if (args[0] === "interrupt") return interruptAnswer;
        return { status: 2, stdout: "", stderr: `unexpected ${command} ${args.join(" ")}` };
    };
    let ids = 0;
    const records = memoryRecords();
    const host = herdrHost({ run, records, newId: () => `0000000${++ids}-aaaa-bbbb-cccc-dddddddddddd`, launcher: LAUNCHER, now: () => clock.now });
    return { calls, terminals, records, host };
}

test("the recorded hc ls reads as the port's states: idle Claude idle, a shell that has not reported working, killed idle", () => {
    const rows = terminalsOf(recorded("hc-ls-recorded.json"));
    assert.deepEqual(rows.map((r) => [r.address, stateOf(r)]), [["t4", "working"], ["t6", "idle"], ["t7", "working"], ["t12", "idle"], ["t13", "idle"]]);
});

test("herdr's status words map to working, waiting and idle", () => {
    const live = (status) => stateOf({ state: "live", status });
    assert.equal(live("working"), "working");
    assert.equal(live("blocked"), "waiting");
    assert.equal(live("idle"), "idle");
    assert.equal(live("done"), "idle");
    assert.equal(live("error"), "idle");
    assert.equal(stateOf({ state: "finished", status: "working" }), "idle");
});

test("Start places the worktree under D:/worktrees/herdr/<repo>/<branch> on a herdr/ branch", () => {
    const place = worktreePlace({ cwd: "D:\\Repos\\Backlog", title: "7 - Build the herdr orchestrator skill as the dispatcher", transcriptId: "1a2b3c4d-0000" });
    assert.deepEqual(place, { branch: "herdr/7-build-the-herdr-orchestrator-skill-as-1a2b3c4d", folder: "D:/worktrees/herdr/Backlog/7-build-the-herdr-orchestrator-skill-as-1a2b3c4d" });
    assert.equal(worktreePlace({ cwd: "D:/Repos/Backlog/", title: "", transcriptId: "ff" }).branch, "herdr/session-ff");
});

test("tab.new runs Claude through the launcher, in auto, on a named conversation, with the brief as its task", () => {
    const args = tabNewArguments({ title: "6 - Put", folder: "D:/worktrees/herdr/Backlog/x", launcher: LAUNCHER, transcriptId: "id-1", brief: "/backlog-tools:run-plan-item entry `x`:" });
    assert.deepEqual(args, {
        name: "6 - Put",
        folder: "D:/worktrees/herdr/Backlog/x",
        argv: ["pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-NoExit", "-File", LAUNCHER, "--session-id", "id-1", "--permission-mode", "auto"],
        task: "/backlog-tools:run-plan-item entry `x`:",
        focus: false,
    });
    // tab.new, never `hc run --parent`: a session has no parent to end with, so it outlives the orchestrator.
    assert.ok(!launchArgv({ launcher: LAUNCHER, transcriptId: "i" }).includes("--parent"));
});

test("a plan brief runs herdr's execute-plan, keeping its tag and landing; every other brief passes unchanged", () => {
    assert.equal(herdrBrief("/backlog-desktop:execute-plan +orchestrator-pm-roles branch"), "/backlog-herdr:execute-plan +orchestrator-pm-roles branch");
    assert.equal(herdrBrief("/backlog-tools:execute-plan +three_level-spec stacked"), "/backlog-herdr:execute-plan +three_level-spec stacked");
    assert.equal(herdrBrief("/backlog-herdr:execute-plan +p branch"), "/backlog-herdr:execute-plan +p branch");
    const others = [
        "/backlog-tools:run-plan-item entry `0f6c1b1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f`:",
        "/delivery:pr-merge-ready repository `JSdotNet/Backlog` pullRequest `12` head `abc1234`",
        fixBrief("JSdotNet/Backlog", 9, "abc1234"),
        "/backlog-desktop:execute-planner +p branch",
        "run /backlog-desktop:execute-plan +p branch",
    ];
    for (const brief of others) assert.equal(herdrBrief(brief), brief);
    const plan = (brief) => tabNewArguments({ title: "PLAN p", folder: "D:/worktrees/herdr/Backlog/x", launcher: LAUNCHER, transcriptId: "id-1", brief }).task;
    assert.equal(plan("/backlog-desktop:execute-plan +p branch"), "/backlog-herdr:execute-plan +p branch");
    assert.equal(plan(others[0]), others[0]);
});

test("a plan request the orchestrator starts opens its tab on herdr's execute-plan", async () => {
    const { calls, host } = herdr();
    await host.start({ cwd: "D:/Repos/Backlog", brief: "/backlog-desktop:execute-plan +orchestrator-pm-roles branch", title: "PLAN orchestrator-pm-roles", background: requestBackground("r8") });
    assert.equal(JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]).task, "/backlog-herdr:execute-plan +orchestrator-pm-roles branch");
});

test("a dispatched session launches with the entry-session profile the person set, never bypassPermissions", () => {
    const file = "C:/Users/you/.config/herdr-app/backlog/plugin-cache-read.json";
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", profile: { mode: "dontAsk", pluginCache: true }, pluginCacheFile: file }).slice(-6), ["--session-id", "i", "--permission-mode", "dontAsk", "--settings", file]);
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", profile: { mode: "auto", pluginCache: false }, pluginCacheFile: file }).slice(-4), ["--session-id", "i", "--permission-mode", "auto"]);
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", profile: { mode: "bypassPermissions" } }).slice(-2), ["--permission-mode", "auto"]);
});

test("the host reads the launch profile at each start, and only there", async () => {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
        return { status: 0, stdout: "", stderr: "" };
    };
    let reads = 0;
    const launch = async () => {
        reads += 1;
        return { profile: { mode: "auto", pluginCache: true }, pluginCacheFile: null };
    };
    const host = herdrHost({ run, records: memoryRecords(), newId: () => "id-9", launcher: LAUNCHER, launch });
    await host.list();
    assert.equal(reads, 0, "a step that starts nothing never reads the settings");
    await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "t" });
    assert.equal(reads, 1);
    const tab = JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]);
    // The switch is on, but its file could not be written: the session starts without it.
    assert.deepEqual(tab.argv.slice(-2), ["--permission-mode", "auto"]);
});

test("a dispatched session runs under the account chosen for its clone's repository, recorded with why", async () => {
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", profile: { mode: "auto" }, configDir: "D:/claude-work" }).slice(-6), ["--session-id", "i", "--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
        return { status: 0, stdout: "", stderr: "" };
    };
    const asked = [];
    const launch = async (given) => {
        asked.push(given);
        return { profile: { mode: "acceptEdits" }, pluginCacheFile: null, configDir: "D:/claude-work", account: { id: "work", name: "Work" }, reason: "repository JSdotNet/Backlog", accounts: 1 };
    };
    const records = memoryRecords();
    const host = herdrHost({ run, records, newId: () => "id-7", launcher: LAUNCHER, launch });
    await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "t" });
    assert.deepEqual(asked, [{ cwd: "D:/Repos/Backlog" }]);
    const tab = JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]);
    assert.deepEqual(tab.argv.slice(-4), ["--config-dir", "D:/claude-work", "--permission-mode", "acceptEdits"]);
    assert.equal(records.all()[0].account, "Work");
    assert.equal(records.all()[0].accountReason, "repository JSdotNet/Backlog");
});

test("a request dispatched through herdr adds the worktree, opens the tab, labels the terminal and reports the transcript id", async () => {
    const { calls, records, host } = herdr();
    const reported = [];
    const backlog = {
        async call(tool, args) {
            reported.push({ tool, args });
            return tool === "claim_session_request" ? { claimed: true } : { marked: true };
        },
    };
    const request = { id: "r1", cloneFolder: "D:/Repos/Backlog", brief: "/backlog-tools:run-plan-item entry `x`:" };
    const outcome = await dispatchRequest(request, { backlog, host, dispatcher: "d", title: "6 - Put" });
    const transcriptId = "00000001-aaaa-bbbb-cccc-dddddddddddd";
    assert.deepEqual(outcome, { id: "r1", outcome: "started", sessionId: transcriptId });
    const folder = "D:/worktrees/herdr/Backlog/6-put-00000001";
    assert.deepEqual(calls[0], ["git", "-C", "D:/Repos/Backlog", "fetch", "--quiet", "origin"]);
    assert.deepEqual(calls[2], ["git", "-C", "D:/Repos/Backlog", "worktree", "add", "--no-track", "-b", "herdr/6-put-00000001", folder, "origin/HEAD"]);
    assert.deepEqual(calls[4], ["git", "-C", folder, "config", "branch.herdr/6-put-00000001.gh-merge-base", "main"]);
    assert.deepEqual(calls[5].slice(0, 3), ["herdr-app", "do", "tab.new"]);
    assert.deepEqual(JSON.parse(calls[5][3]), tabNewArguments({ title: "6 - Put", folder, launcher: LAUNCHER, transcriptId, brief: request.brief }));
    assert.deepEqual(calls.find((c) => c[1] === "label"), ["hc", "label", "t20", `claude.session=${transcriptId}`, "backlog.request=r1"]);
    assert.deepEqual(records.all(), [{ transcriptId, requestId: "r1", title: "6 - Put", cwd: "D:/Repos/Backlog", folder, branch: "herdr/6-put-00000001", terminal: "t20", startedAt: 1_000_000, accountKept: true }]);
    assert.deepEqual(reported.at(-1).args, { id: "r1", outcome: "started", sessionId: transcriptId, dispatcher: "d" });
});

test("a tab that does not open gives the worktree and its branch back, and the dispatcher releases the claim", async () => {
    const { calls, host } = herdr({ tabFails: true });
    const marks = [];
    const backlog = { async call(tool, args) { if (tool === "mark_session_request") marks.push(args.outcome); return { claimed: true }; } };
    const outcome = await dispatchRequest({ id: "r2", cloneFolder: "D:/Repos/Backlog", brief: "b" }, { backlog, host, dispatcher: "d", title: "T" });
    assert.equal(outcome.outcome, "released");
    assert.match(outcome.reason, /no Herdr window/);
    assert.deepEqual(marks, ["released"]);
    assert.deepEqual(calls.slice(6).map((c) => c.slice(3, 5)), [["worktree", "remove"], ["branch", "-D"]]);
});

test("List holds the sessions started here by transcript id and the person's Claude terminals by address; Read state follows hc ls", async () => {
    const { terminals, host } = herdr();
    const handle = await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "CI fix JSdotNet/Backlog#9", background: "Started by dispatch-sessions to mend JSdotNet/Backlog#9." });
    const id = await host.sessionId(handle);
    const rows = await host.list();
    assert.deepEqual(rows.map((r) => [r.id, r.name, r.archived]), [[id, "CI fix JSdotNet/Backlog#9", false], ["t6", "devbook / Claude Code", false]]);
    assert.equal(await host.state(id), "working");
    terminals.find((t) => t.address === "t20").status = "blocked";
    assert.equal(await host.state(id), "waiting");
    assert.equal(await host.state("t6"), "idle");
    await assert.rejects(host.state("nope"), /No session nope/);
    assert.deepEqual(await countSessions({ host, own: (r) => r.id === id }), { working: 0, fixers: 0 });
    terminals.find((t) => t.address === "t20").status = "working";
    assert.deepEqual(await countSessions({ host, own: (r) => r.id === id }), { working: 0, fixers: 1 });
});

test("an answer reaches the tab of the session that linked it, through hc send, and a refused send is released", async () => {
    const { calls, records, host } = herdr({ sendAnswer: { status: 9, stdout: recorded("hc-send-blocked.json"), stderr: "" } });
    const id = await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r3") }));
    const marks = [];
    const backlog = {
        async call(tool, args) {
            if (tool === "list_deliveries") return { deliveries: [{ id: "q1", desktopSessionId: id, question: "Which database?", answer: "Postgres" }, { id: "q2", desktopSessionId: "elsewhere", question: "?", answer: "!" }] };
            if (tool === "claim_delivery") return { claimed: true };
            marks.push([args.id, args.outcome]);
            return { marked: true };
        },
    };
    const outcomes = await deliverAnswers({ backlog, host, dispatcher: "d", target: (d) => deliveryTarget(d, { records }) });
    assert.deepEqual(calls.find((c) => c[1] === "send"), ["hc", "send", "--json", "t20", "You asked: Which database?. The answer from Backlog: Postgres"]);
    assert.deepEqual(marks, [["q1", "released"]]);
    assert.equal(outcomes[0].reason, "t9 is blocked (auth) (typing would answer its dialog; read its screen first (hc read t9), or --force)");
});

// One delivery of `questionKind` to the session started on t20, with t20's hc status `status`.
async function deliverOne({ questionKind, status, ...answers }) {
    const { calls, records, terminals, host } = herdr(answers);
    const id = await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r4") }));
    const t20 = terminals.find((t) => t.address === "t20");
    t20.agent = "claude-code";
    t20.status = status;
    const marks = [];
    const backlog = {
        async call(tool, args) {
            if (tool === "list_deliveries") return { deliveries: [{ id: "q1", desktopSessionId: id, question: "Which colour?", answer: "Blue", questionKind }] };
            if (tool === "claim_delivery") return { claimed: true };
            marks.push([args.id, args.outcome]);
            return { marked: true };
        },
    };
    const outcomes = await deliverAnswers({ backlog, host, dispatcher: "d", target: (d) => deliveryTarget(d, { records }) });
    const hc = calls.filter((c) => c[0] === "hc" && ["get", "interrupt", "send"].includes(c[1])).map((c) => c.slice(1, 4).join(" "));
    return { hc, marks, outcomes };
}

test("a dialog's answer to a tab blocked on that question ends the dialog with hc interrupt, then sends it once", async () => {
    const { hc, marks } = await deliverOne({ questionKind: "dialog", status: "blocked" });
    assert.deepEqual(hc, ["get --json t20", "interrupt --json t20", "send --json t20"]);
    assert.deepEqual(marks, [["q1", "delivered"]]);
});

test("a dialog's answer never presses Esc on a permission or auth block, nor on a tab no longer blocked", async () => {
    const permission = await deliverOne({
        questionKind: "dialog",
        status: "blocked",
        getAnswer: { status: 0, stdout: JSON.stringify({ address: "t20", status: { app: "claude-code", kind: "permission", state: "blocked" } }), stderr: "" },
        sendAnswer: { status: 9, stdout: recorded("hc-send-blocked.json"), stderr: "" },
    });
    assert.deepEqual(permission.hc, ["get --json t20", "send --json t20"]);
    assert.deepEqual(permission.marks, [["q1", "released"]]);
    for (const status of ["idle", "done", "working"]) {
        const { hc, marks } = await deliverOne({ questionKind: "dialog", status });
        assert.deepEqual(hc, ["send --json t20"], status);
        assert.deepEqual(marks, [["q1", "delivered"]], status);
    }
});

test("a prose question's answer never interrupts: a blocked tab refuses it and it is released", async () => {
    const { hc, marks } = await deliverOne({ questionKind: "prose", status: "blocked", sendAnswer: { status: 9, stdout: recorded("hc-send-blocked.json"), stderr: "" } });
    assert.deepEqual(hc, ["send --json t20"]);
    assert.deepEqual(marks, [["q1", "released"]]);
});

test("a failed hc interrupt releases the dialog's answer unsent, with herdr's reason", async () => {
    const { hc, marks, outcomes } = await deliverOne({
        questionKind: "dialog",
        status: "blocked",
        interruptAnswer: { status: 1, stdout: JSON.stringify({ error: { kind: "unavailable", message: "unavailable" } }), stderr: "" },
    });
    assert.deepEqual(hc, ["get --json t20", "interrupt --json t20"]);
    assert.deepEqual(marks, [["q1", "released"]]);
    assert.equal(outcomes[0].reason, "unavailable");
});

test("blockKind reads what hc get says a blocked terminal waits on", () => {
    assert.equal(blockKind(recorded("hc-get-blocked-question.json")), "question");
    assert.equal(blockKind(JSON.stringify({ status: { state: "blocked" } })), null);
    assert.equal(blockKind(JSON.stringify({ status: { state: "idle", kind: "question" } })), null);
    assert.equal(blockKind("not json"), null);
});

test("a delivery for a session started elsewhere goes to the terminal labelled with its transcript id, else nowhere", () => {
    const records = memoryRecords([{ transcriptId: "mine" }]);
    assert.equal(deliveryTarget({ desktopSessionId: "mine" }, { records }), "mine");
    assert.equal(deliveryTarget({ desktopSessionId: "theirs" }, { records, labelled: new Map([["theirs", "t6"]]) }), "t6");
    assert.equal(deliveryTarget({ desktopSessionId: "gone" }, { records }), null);
    assert.equal(deliveryTarget({}, { records }), null);
});

test("sendOutcome and the helpers read what herdr and the dispatcher write", () => {
    assert.deepEqual(sendOutcome({ status: 0, stdout: "", stderr: "" }), { delivered: true });
    assert.deepEqual(sendOutcome({ status: 1, stdout: "", stderr: "no server" }), { delivered: false, reason: "no server" });
    assert.equal(requestOf(requestBackground("abc-1")), "abc-1");
    assert.equal(requestOf("Started by dispatch-sessions to mend o/r#1."), null);
    assert.ok(samePath("D:\\worktrees\\herdr\\Backlog\\x", "d:/worktrees/herdr/backlog/x/"));
    assert.ok(!samePath("", ""));
});

test("the herdr adapter answers the port as the fake session host does", async () => {
    const fake = fakeSessionHost();
    const { host } = herdr();
    for (const operation of OPERATIONS) assert.equal(typeof host[operation], "function");
    const start = { cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r9") };
    const [fakeId, herdrId] = [await fake.sessionId(await fake.start(start)), await host.sessionId(await host.start(start))];
    assert.equal(typeof herdrId, typeof fakeId);
    assert.equal(await host.state(herdrId), await fake.state(fakeId));
    const keys = (rows) => rows.map((r) => Object.keys(r).filter((k) => ["id", "name", "prNumber", "archived"].includes(k)).sort());
    assert.deepEqual(keys(await host.list()).at(0), keys(await fake.list()).at(0));
});

test("SKILL.md names each port operation and the herdr command behind it", () => {
    for (const name of ["Start", "Report id", "List", "Read state", "Deliver", "git worktree add", "herdr-app do tab.new", "hc ls --json", "hc send", "/loop /backlog-herdr:orchestrator"]) {
        assert.ok(SKILL.includes(name), `SKILL.md never names ${name}`);
    }
});

test("a session whose tab is gone or back to a bare shell is listed archived and reads idle, so it never holds a slot", async () => {
    const clock = { now: 1_000_000 };
    const { terminals, host } = herdr({ clock });
    const fixer = await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "CI fix o/r#1", background: "Started by dispatch-sessions to mend o/r#1." }));
    const other = await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r5") }));
    // Within the grace, a tab that has not reported is starting: working.
    assert.equal(await host.state(other), "working");
    clock.now += 121_000;
    assert.equal(await host.state(other), "idle");
    Object.assign(terminals.find((t) => t.address === "t21"), { agent: "claude-code", status: "working" });
    assert.equal(await host.state(other), "working");
    terminals.splice(terminals.findIndex((t) => t.address === "t20"), 1);
    const rows = await host.list();
    assert.deepEqual(rows.filter((r) => r.id === fixer).map((r) => [r.name, r.archived]), [["CI fix o/r#1", true]]);
    assert.deepEqual(rows.filter((r) => r.id === other).map((r) => r.archived), [false]);
});

test("list carries the pull request recorded against a session as its prNumber, archived once its tab ends", async () => {
    const { terminals, records, host } = herdr();
    const id = await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r7") }));
    assert.equal((await host.list()).find((r) => r.id === id).prNumber, null);
    records.put({ transcriptId: id, kind: "fixer", pullRequest: 2259 });
    assert.equal((await host.list()).find((r) => r.id === id).prNumber, 2259, "an update fixer's own pull request");
    records.put({ transcriptId: id, watchedPullRequest: 2260 });
    assert.deepEqual((await host.list()).filter((r) => r.id === id).map((r) => [r.prNumber, r.archived]), [[2260, false]], "the pull request it watched wins");
    terminals.splice(terminals.findIndex((t) => t.address === records.all().find((r) => r.transcriptId === id).terminal), 1);
    assert.deepEqual((await host.list()).filter((r) => r.id === id).map((r) => [r.prNumber, r.archived]), [[2260, true]]);
});

test("list carries the repository recorded against a session, and none for the person's own terminal", async () => {
    const { records, host } = herdr();
    const id = await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r8") }));
    assert.equal((await host.list()).find((r) => r.id === id).repository, null, "nothing recorded yet");
    records.put({ transcriptId: id, repository: "JSdotNet/Backlog" });
    const rows = await host.list();
    assert.equal(rows.find((r) => r.id === id).repository, "JSdotNet/Backlog");
    assert.equal(rows.find((r) => r.id === "t6").repository, null);
});

test("a second live terminal in the worktree binds neither, and a recorded terminal is never replaced while hc lists it", async () => {
    const { terminals, records, host } = herdr({ });
    const handle = await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T", background: requestBackground("r6") });
    terminals.push({ ...terminals.at(-1), address: "t99" });
    const id = await host.sessionId(handle);
    assert.equal(records.all()[0].terminal, null);
    await assert.rejects(host.state(id), /No session/);
    records.put({ transcriptId: id, terminal: "t20" });
    assert.equal(await host.state(id), "working");
    assert.equal(records.all()[0].terminal, "t20");
});

test("shellOnly needs a live shell row with no status, past the grace", () => {
    const record = { startedAt: 0 };
    assert.equal(shellOnly({ state: "live", agent: "pwsh.exe" }, record, 200_000), true);
    assert.equal(shellOnly({ state: "live", agent: "pwsh.exe" }, record, 60_000), false);
    assert.equal(shellOnly({ state: "live", agent: "claude-code" }, record, 200_000), false);
    assert.equal(shellOnly({ state: "live", agent: "pwsh.exe", status: "idle" }, record, 200_000), false);
    assert.equal(shellOnly({ state: "live", agent: "pwsh.exe" }, {}, 200_000), false);
});

test("a session the orchestrator starts is marked unattended for the launcher, before the profile", () => {
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", marks: true }).slice(-8),
        ["-File", LAUNCHER, "--backlog-unattended", "orchestrator", "--session-id", "i", "--permission-mode", "auto"]);
    assert.ok(!launchArgv({ launcher: LAUNCHER, transcriptId: "i" }).includes("--backlog-unattended"), "not unless the launcher takes it");
});

test("herdrHost marks every start — a project manager's entry, an app-queued plan, a fixer — when the launcher takes the marker", async () => {
    for (const marks of [true, false]) {
        const calls = [];
        const run = async (command, args) => {
            calls.push([command, ...args]);
            if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
            return { status: 0, stdout: "", stderr: "" };
        };
        const host = herdrHost({ run, records: memoryRecords(), newId: () => "id-7", launcher: LAUNCHER, marks });
        await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "t" });
        const argv = JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]).argv;
        assert.equal(argv.includes("--backlog-unattended"), marks, String(marks));
        if (marks) assert.equal(argv[argv.indexOf("--backlog-unattended") + 1], "orchestrator");
    }
});

test("the orchestrator's launcher check reads the launcher's declaration", () => {
    assert.equal(launcherMarks(fs.readFileSync(path.join(HERE, "..", "scripts", "start-claude.ps1"), "utf8")), true);
    assert.equal(launcherMarks("# an older launcher\n"), false);
});

test("the menu's own starts — Agents, Projects, New session — never mark a session unattended", () => {
    const mods = path.join(HERE, "..", "mods");
    for (const mod of fs.readdirSync(mods)) {
        for (const file of fs.readdirSync(path.join(mods, mod)).filter((f) => f.endsWith(".js"))) {
            assert.ok(!fs.readFileSync(path.join(mods, mod, file), "utf8").includes("--backlog-unattended"), `mods/${mod}/${file}`);
        }
    }
});

test("with no account configured a start records no account, and Default chosen on purpose clears the inherited one", async () => {
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", profile: { mode: "auto" }, defaultAccount: true }).slice(-4), ["i", "--default-account", "--permission-mode", "auto"]);
    const start = async (launched) => {
        const calls = [];
        const run = async (command, args) => {
            calls.push([command, ...args]);
            if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
            return { status: 0, stdout: "", stderr: "" };
        };
        const records = memoryRecords();
        const host = herdrHost({ run, records, newId: () => "id-8", launcher: LAUNCHER, launch: async () => launched });
        await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "t" });
        return { record: records.all()[0], argv: JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]).argv };
    };
    const none = await start({ profile: { mode: "acceptEdits" }, pluginCacheFile: null, configDir: null, account: { id: "default", name: "Default" }, reason: "no account set", accounts: 0, defaultAccount: false });
    assert.equal("account" in none.record, false);
    assert.equal("accountReason" in none.record, false);
    assert.deepEqual(none.argv.slice(-2), ["--permission-mode", "acceptEdits"]);
    const chosen = await start({ profile: { mode: "acceptEdits" }, pluginCacheFile: null, configDir: null, account: { id: "default", name: "Default" }, reason: "repository JSdotNet/Backlog", accounts: 1, defaultAccount: true });
    assert.equal(chosen.record.account, "Default");
    assert.deepEqual(chosen.argv.slice(-3), ["--default-account", "--permission-mode", "acceptEdits"]);
});

// ── Clean Up ────────────────────────────────────────────────────────────────────────────────

const LAUNCHER_FILE = path.join(HERE, "..", "scripts", "start-claude.ps1");

test("a start hands the launcher its worktree as --backlog-worktree, when the launcher takes it", async () => {
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "i", marks: true, worktree: "D:/w/x" }).slice(-10),
        ["-File", LAUNCHER, "--backlog-unattended", "orchestrator", "--backlog-worktree", "D:/w/x", "--session-id", "i", "--permission-mode", "auto"]);
    assert.ok(!launchArgv({ launcher: LAUNCHER, transcriptId: "i" }).includes("--backlog-worktree"));
    assert.equal(launcherTakesWorktree(fs.readFileSync(LAUNCHER_FILE, "utf8")), true, "the shipped launcher declares it");
    assert.equal(launcherTakesWorktree("# accepts: --backlog-unattended"), false);
    for (const labelWorktree of [true, false]) {
        const calls = [];
        const run = async (command, args) => {
            calls.push([command, ...args]);
            if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
            return { status: 0, stdout: "", stderr: "" };
        };
        const host = herdrHost({ run, records: memoryRecords(), newId: () => "abcdef12-0000", launcher: LAUNCHER, labelWorktree });
        await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T" });
        const argv = JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]).argv;
        assert.equal(argv.includes("--backlog-worktree"), labelWorktree);
        if (labelWorktree) assert.equal(argv[argv.indexOf("--backlog-worktree") + 1], "D:/worktrees/herdr/Backlog/t-abcdef12");
    }
});

test("the port names the worktree label and its variable, and Clean Up is optional", () => {
    assert.equal(WORKTREE_ENV, "BACKLOG_WORKTREE");
    assert.equal(WORKTREE_LABEL, "backlog.worktree");
    assert.ok(!OPERATIONS.includes("cleanUp"), "a host without Clean Up still dispatches");
    assert.equal(canCleanUp(fakeSessionHost()), true);
    assert.equal(canCleanUp({}), false);
    assert.deepEqual(worktreeLabelValues("D:\\w\\x\\"), ["D:/w/x", "D:\\w\\x"]);
});

// A Docker engine held in memory: containers, volumes and networks with their labels, answering the
// filters and the removals removeWorktreeDocker asks for, and recording every call.
function dockerEngine({ containers = [], volumes = [], networks = [], status = 0 } = {}) {
    const calls = [];
    const state = { containers: [...containers], volumes: [...volumes], networks: [...networks] };
    const matches = (row, filter) => {
        if (filter.startsWith("network=")) return (row.networks ?? []).includes(filter.slice("network=".length));
        const [key, value] = filter.replace(/^label=/, "").split(/=(.*)/s);
        return row.labels?.[key] === value;
    };
    const filtered = (list, args) => {
        const filters = args.flatMap((a, i) => (args[i - 1] === "--filter" ? [a] : []));
        return list.filter((r) => filters.every((f) => matches(r, f)));
    };
    // A --format template filled from one container: its id, name and labels.
    const render = (template, r) =>
        template
            .replace(/\{\{\.ID\}\}/g, r.id)
            .replace(/\{\{\.Names\}\}/g, r.name ?? r.id)
            .replace(/\{\{\.Label "([^"]+)"\}\}/g, (_, key) => r.labels?.[key] ?? "");
    const call = async (command, args) => {
        calls.push([command, ...args]);
        if (status) return { status, stdout: "", stderr: "error during connect: the engine is not running" };
        const [verb, sub] = args;
        if (verb === "ps") {
            const rows = filtered(state.containers, args);
            const formatted = args.includes("--format") ? rows.map((r) => render(args[args.indexOf("--format") + 1], r)) : rows.map((r) => r.id);
            return { status: 0, stdout: formatted.join("\n"), stderr: "" };
        }
        if (verb === "inspect") return { status: 0, stdout: state.containers.filter((r) => args.includes(r.id)).map((r) => (r.networks ?? []).join(" ")).join("\n"), stderr: "" };
        if (verb === "compose" && args.includes("down")) {
            const project = args[args.indexOf("-p") + 1];
            const gone = (r) => r.labels["com.docker.compose.project"] === project;
            state.containers = state.containers.filter((r) => !gone(r));
            state.volumes = state.volumes.filter((r) => !gone(r));
            state.networks = state.networks.filter((r) => !gone(r));
            return { status: 0, stdout: "", stderr: "" };
        }
        if (verb === "rm") {
            state.containers = state.containers.filter((r) => !args.includes(r.id));
            return { status: 0, stdout: "", stderr: "" };
        }
        if ((verb === "volume" || verb === "network") && sub === "ls") return { status: 0, stdout: filtered(state[`${verb}s`], args).map((r) => r.id).join("\n"), stderr: "" };
        if ((verb === "volume" || verb === "network") && sub === "rm") {
            state[`${verb}s`] = state[`${verb}s`].filter((r) => !args.includes(r.id));
            return { status: 0, stdout: "", stderr: "" };
        }
        return { status: 2, stdout: "", stderr: `unexpected docker ${args.join(" ")}` };
    };
    return { calls, state, call };
}

const FOLDER = "D:/worktrees/herdr/Backlog/x-1";
const owned = (extra = {}) => ({ [WORKTREE_LABEL]: FOLDER, ...extra });

test("Docker clean-up removes what the worktree's label names, a wholly labelled compose project with down -v, and nothing else", async () => {
    const engine = dockerEngine({
        containers: [
            { id: "c1", labels: owned({ "com.docker.compose.project": "x1" }) },
            { id: "c2", labels: owned({ "com.docker.compose.project": "x1" }) },
            { id: "c3", labels: owned() }, // a devcontainer or an Aspire emulator: no compose project
            { id: "c4", labels: owned({ "com.docker.compose.project": "shared" }) },
            { id: "c5", labels: { "com.docker.compose.project": "shared" } }, // not this worktree's
            { id: "c6", labels: { [WORKTREE_LABEL]: "D:/worktrees/herdr/Backlog/other" } },
            { id: "c7", labels: { [WORKTREE_LABEL]: "D:\\worktrees\\herdr\\Backlog\\x-1" } }, // Windows spelling
        ],
        volumes: [{ id: "v1", labels: owned() }, { id: "v2", labels: {} }],
        networks: [{ id: "n1", labels: owned() }, { id: "n2", labels: { [WORKTREE_LABEL]: "D:/elsewhere" } }],
    });
    const answer = await removeWorktreeDocker({ call: engine.call, folder: FOLDER });
    assert.equal(answer.available, true);
    assert.deepEqual(answer.failed, []);
    assert.deepEqual(answer.removed, { projects: 1, containers: 5, volumes: 1, networks: 1 });
    assert.deepEqual(engine.state.containers.map((c) => c.id), ["c5", "c6"]);
    assert.deepEqual(engine.state.volumes.map((v) => v.id), ["v2"]);
    assert.deepEqual(engine.state.networks.map((n) => n.id), ["n2"]);
    assert.ok(engine.calls.some((c) => c.join(" ") === "docker compose -p x1 down -v"));
    assert.ok(!engine.calls.some((c) => c.join(" ").includes("-p shared")), "a project with a container of another owner is not taken down");
    assert.ok(!engine.calls.some((c) => c.includes("prune") || c.includes("system")), "never docker system prune");
});

test("Docker clean-up removes the Aspire network the worktree's containers used, by its name, once no container uses it", async () => {
    const engine = dockerEngine({
        containers: [
            { id: "c1", labels: owned(), networks: ["aspire-persistent-network-ab12-backlog", "bridge"] },
            { id: "c2", labels: owned(), networks: ["aspire-session-network-cd34"] },
            { id: "c3", labels: {}, networks: ["aspire-session-network-cd34"] }, // still uses it
        ],
        networks: [{ id: "aspire-persistent-network-ab12-backlog", labels: {} }, { id: "aspire-session-network-cd34", labels: {} }, { id: "bridge", labels: {} }],
    });
    const answer = await removeWorktreeDocker({ call: engine.call, folder: FOLDER });
    assert.deepEqual(answer.failed, []);
    assert.equal(answer.removed.networks, 1);
    assert.deepEqual(engine.state.networks.map((n) => n.id), ["aspire-session-network-cd34", "bridge"], "an Aspire network still in use and a network not Aspire's stay");
    assert.ok(engine.calls.some((c) => c.join(" ") === "docker network rm aspire-persistent-network-ab12-backlog"));
});

test("an unlabelled container whose compose folder or devcontainer folder lies inside the worktree is named, never removed", async () => {
    const rows = [
        "c1\tx1-api-1\tD:\\worktrees\\herdr\\Backlog\\x-1\\deploy\t\t",
        "c2\tvsc-x-1\t\tD:/worktrees/herdr/Backlog/x-1\t",
        "c3\tlabelled\tD:/worktrees/herdr/Backlog/x-1\t\tD:/worktrees/herdr/Backlog/x-1",
        "c4\tneighbour\tD:/worktrees/herdr/Backlog/x-10\t\t",
        "c5\tother\t\t\t",
    ];
    assert.deepEqual(unlabelledInside(rows, FOLDER), [
        { id: "c1", name: "x1-api-1", via: "compose", path: "D:/worktrees/herdr/Backlog/x-1/deploy" },
        { id: "c2", name: "vsc-x-1", via: "devcontainer", path: "D:/worktrees/herdr/Backlog/x-1" },
    ]);
    const engine = dockerEngine({
        containers: [
            { id: "c1", name: "x1-api-1", labels: { "com.docker.compose.project": "x1", "com.docker.compose.project.working_dir": "D:/worktrees/herdr/Backlog/x-1" } },
            { id: "c2", labels: owned() },
        ],
    });
    const answer = await removeWorktreeDocker({ call: engine.call, folder: FOLDER });
    assert.deepEqual(answer.unlabelled, [{ id: "c1", name: "x1-api-1", via: "compose", path: "D:/worktrees/herdr/Backlog/x-1" }]);
    assert.deepEqual(engine.state.containers.map((c) => c.id), ["c1"], "warned of, not removed");
});

test("an unlabelled-container read that fails is said, not taken for none", async () => {
    const engine = dockerEngine({ containers: [{ id: "c2", labels: owned() }] });
    const call = async (command, args) => (args.some((a) => String(a).includes("devcontainer.local_folder")) ? { status: 1, stdout: "", stderr: "permission denied" } : engine.call(command, args));
    const answer = await removeWorktreeDocker({ call, folder: FOLDER });
    assert.deepEqual(answer.unlabelled, []);
    assert.match(answer.unlabelledUnread, /permission denied/);
    const line = releaseLine([{ outcome: "cleaned", folder: FOLDER, removed: { containers: 1 }, unlabelledUnread: answer.unlabelledUnread }]);
    assert.match(line, /warning, the unlabelled-container read failed for x-1 \(permission denied\)/);
    assert.doesNotMatch(line, /unlabelled containers left inside a worktree: $/);
});

test("with no docker there is nothing to remove; an engine that is down is said", async () => {
    const missing = await removeWorktreeDocker({ call: async () => ({ status: 127, stdout: "", stderr: "spawnSync docker ENOENT" }), folder: FOLDER });
    assert.deepEqual([missing.available, missing.installed], [false, false]);
    const down = await removeWorktreeDocker({ call: dockerEngine({ status: 1 }).call, folder: FOLDER });
    assert.deepEqual([down.available, down.installed], [false, true]);
    assert.match(down.reason, /not running/);
});

// herdr, git and docker for Clean Up: one recorded session in FOLDER, its tab `tab-7`.
function cleanupStand({ live = false, shell = false, dirty = false, worktreeListed = true, removeFails = false, dockerDown = false, listFails = false, containers = [] } = {}) {
    const calls = [];
    const terminals = [{ address: "t30", agent: shell ? "pwsh.exe" : "claude-code", cwd: FOLDER, state: live || shell ? "live" : "finished", status: shell ? undefined : "idle", labels: { "herdr.tab": "tab-7" } }];
    const engine = dockerEngine({ containers, status: dockerDown ? 1 : 0 });
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (command === "docker") return engine.call(command, args);
        if (command === "git" && args.includes("list")) return listFails ? { status: 128, stdout: "", stderr: "fatal: not a git repository" } : { status: 0, stdout: worktreeListed ? `worktree D:/Repos/Backlog\nHEAD a\n\nworktree ${FOLDER}\nHEAD b\n` : "worktree D:/Repos/Backlog\n", stderr: "" };
        if (command === "git" && args.includes("status")) return { status: 0, stdout: dirty ? " M src/x.cs\n" : "", stderr: "" };
        if (command === "git" && args.includes("remove")) return removeFails ? { status: 128, stdout: "", stderr: "fatal: cannot remove a locked working tree" } : { status: 0, stdout: "", stderr: "" };
        if (command === "hc" && args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals }), stderr: "" };
        return { status: 0, stdout: "{\"ok\":true}", stderr: "" };
    };
    const records = memoryRecords([{ transcriptId: "s1", requestId: "r1", title: "T", cwd: "D:/Repos/Backlog", folder: FOLDER, branch: "herdr/x-1", terminal: "t30", startedAt: 0 }]);
    const host = herdrHost({ run, records, newId: () => "n", launcher: LAUNCHER, now: () => 500_000 });
    return { calls, records, host, engine };
}

test("Clean Up removes the worktree's Docker resources, then the worktree, then closes its tab, and records it", async () => {
    const { calls, records, host, engine } = cleanupStand({ containers: [{ id: "c1", labels: owned() }] });
    const answer = await host.cleanUp("s1");
    assert.equal(answer.outcome, "cleaned", answer.reason);
    assert.deepEqual(answer.removed, { projects: 0, containers: 1, volumes: 0, networks: 0, worktree: true, tab: true });
    assert.deepEqual(engine.state.containers, []);
    const remove = calls.find((c) => c[0] === "git" && c.includes("remove"));
    assert.deepEqual(remove, ["git", "-C", "D:/Repos/Backlog", "worktree", "remove", FOLDER], "never --force");
    assert.ok(calls.findIndex((c) => c[0] === "docker") < calls.indexOf(remove), "Docker before the worktree");
    const close = calls.find((c) => c[0] === "herdr-app");
    assert.deepEqual(close.slice(0, 3), ["herdr-app", "do", "tab.close"]);
    assert.deepEqual(JSON.parse(close[3]), { id: "tab-7", confirmed: true });
    assert.equal(records.all()[0].cleanedAt, 500_000);
    assert.deepEqual(await host.cleanUp("s1"), { outcome: "skipped", reason: "already cleaned up" });
});

test("Clean Up skips a worktree with uncommitted changes and touches nothing of it", async () => {
    const { calls, records, host } = cleanupStand({ dirty: true, containers: [{ id: "c1", labels: owned() }] });
    assert.deepEqual(await host.cleanUp("s1"), { outcome: "skipped", reason: "uncommitted changes" });
    assert.ok(!calls.some((c) => c[0] === "docker" || c.includes("remove") || c[0] === "herdr-app"));
    assert.equal(records.all()[0].cleanedAt, undefined);
});

test("Clean Up leaves a session whose tab still runs Claude, and closes a tab back to a bare shell", async () => {
    const running = cleanupStand({ live: true });
    assert.deepEqual(await running.host.cleanUp("s1"), { outcome: "skipped", reason: "its tab is still running" });
    assert.ok(!running.calls.some((c) => c[0] === "git" || c[0] === "docker"));
    const shell = cleanupStand({ shell: true });
    assert.equal((await shell.host.cleanUp("s1")).outcome, "cleaned");
    assert.ok(shell.calls.some((c) => c[0] === "herdr-app" && c[2] === "tab.close"));
});

test("Clean Up keeps everything while Docker's engine is down, and a worktree git will not remove is said and retried", async () => {
    const down = cleanupStand({ dockerDown: true });
    const answer = await down.host.cleanUp("s1");
    assert.equal(answer.outcome, "skipped");
    assert.match(answer.reason, /Docker is not reachable/);
    assert.ok(!down.calls.some((c) => c.includes("remove") || c[0] === "herdr-app"));
    const locked = cleanupStand({ removeFails: true });
    const partial = await locked.host.cleanUp("s1");
    assert.equal(partial.outcome, "partial");
    assert.match(partial.reason, /locked working tree/);
    assert.equal(locked.records.all()[0].cleanedAt, undefined, "tried again next tick");
    assert.ok(!locked.calls.some((c) => c[0] === "herdr-app"), "the tab stays while the worktree does");
});

test("Clean Up skips when git cannot list the worktrees, so a worktree it cannot check is never forgotten", async () => {
    const { calls, records, host } = cleanupStand({ listFails: true });
    const answer = await host.cleanUp("s1");
    assert.equal(answer.outcome, "skipped");
    assert.match(answer.reason, /git worktree list failed/);
    assert.ok(!calls.some((c) => c[0] === "docker" || c[0] === "herdr-app"));
    assert.equal(records.all()[0].cleanedAt, undefined);
});

test("Clean Up of a worktree already gone prunes it and still closes the tab; a session not started here is left", async () => {
    const { calls, host } = cleanupStand({ worktreeListed: false });
    assert.equal((await host.cleanUp("s1")).outcome, "cleaned");
    assert.ok(calls.some((c) => c[0] === "git" && c.includes("prune")));
    assert.ok(!calls.some((c) => c[0] === "git" && c.includes("status")));
    assert.deepEqual(await host.cleanUp("t6"), { outcome: "skipped", reason: "not started by this orchestrator" });
});

test("the orchestrator claims a worktree at its start and releases nothing: Release is the project manager's", () => {
    assert.ok(SKILL.includes("BACKLOG_WORKTREE") || SKILL.includes("--backlog-worktree") || SKILL.includes("git worktree add"), "SKILL.md never says the start claims the worktree");
    for (const gone of ["**Clean up**", "herdr-call.mjs cleanup", "docker compose -p", "git worktree remove"]) assert.ok(!SKILL.includes(gone), `SKILL.md still names ${gone}`);
    const PM_SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "project-manager", "SKILL.md"), "utf8");
    for (const name of ["**Release**", "pm-call.mjs release", "backlog.worktree=<its worktree>", "docker compose -p <project> down -v", "docker rm -v", "Aspire network", "never `docker system prune`", "uncommitted changes", "git worktree remove", "unlabelled"]) {
        assert.ok(PM_SKILL.includes(name), `project-manager SKILL.md never names ${name}`);
    }
});

// ── Resuming a session stopped on a usage limit ─────────────────────────────────────────────

test("a resume runs the launcher on --resume <id> in the session's own worktree, with no task", () => {
    const tab = resumeTabArguments({ title: "6 - Put", folder: "D:/worktrees/herdr/Backlog/6-put-00000001", launcher: LAUNCHER, transcriptId: "s1", marks: true });
    assert.equal(tab.folder, "D:/worktrees/herdr/Backlog/6-put-00000001");
    assert.equal(tab.focus, false);
    assert.equal("task" in tab, false);
    assert.deepEqual(tab.argv.slice(7, 12), [LAUNCHER, "--backlog-unattended", "orchestrator", "--resume", "s1"]);
    assert.ok(!tab.argv.includes("--session-id"));
    assert.deepEqual(launchArgv({ launcher: LAUNCHER, transcriptId: "s1" }).slice(8, 10), ["--session-id", "s1"]);
});

test("relaunch opens a new tab in the recorded worktree and finds that tab, not the shell Claude ended in", async () => {
    const clock = { now: 1_000_000 };
    const { calls, terminals, records, host } = herdr({ clock });
    const backlog = { async call(tool) { return tool === "claim_session_request" ? { claimed: true } : { marked: true }; } };
    await dispatchRequest({ id: "r1", cloneFolder: "D:/Repos/Backlog", brief: "b" }, { backlog, host, dispatcher: "d", title: "6 - Put" });
    const transcriptId = "00000001-aaaa-bbbb-cccc-dddddddddddd";
    assert.equal(records.all()[0].terminal, "t20");
    clock.now += 10 * 60_000;
    await host.relaunch(transcriptId);
    const tab = JSON.parse(calls.filter((c) => c[0] === "herdr-app").at(-1)[3]);
    assert.deepEqual(tab, resumeTabArguments({ title: "6 - Put", folder: "D:/worktrees/herdr/Backlog/6-put-00000001", launcher: LAUNCHER, transcriptId }));
    assert.equal(records.all()[0].previousTerminal, "t20");
    assert.equal(records.all()[0].startedAt, clock.now);
    // t20 is still a live shell in the worktree; the resumed one is t21.
    assert.equal(terminals.filter((t) => t.state === "live" && /6-put-00000001/.test(t.cwd)).length, 2);
    await host.list();
    assert.equal(records.all()[0].terminal, "t21");
    // Every terminal it was resumed away from is kept: a plan's children still name theirs as parent.
    await host.relaunch(transcriptId);
    await host.relaunch(transcriptId);
    assert.deepEqual(records.all()[0].formerTerminals, ["t20", "t21"]);
    await assert.rejects(host.relaunch("nobody"), /No recorded worktree/);
});

test("a session resumed twice, both old shells still open, has its new terminal recorded", async () => {
    const clock = { now: 1_000_000 };
    const { records, host } = herdr({ clock });
    const { transcriptId } = await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "6 - Put" });
    for (const terminal of ["t20", "t21", "t22"]) {
        await host.list();
        assert.equal(records.all()[0].terminal, terminal);
        clock.now += 10 * 60_000;
        if (terminal !== "t22") await host.relaunch(transcriptId);
    }
});

for (const [how, change] of [
    ["gone from the list", (terminals, at) => terminals.splice(at, 1)],
    ["finished", (terminals, at) => Object.assign(terminals[at], { state: "finished" })],
    ["a bare shell", () => {}],
]) test(`a left terminal where the person resumed Claude by hand is the session's again, never cleaned up under it: its last one ${how}`, async () => {
    const clock = { now: 1_000_000 };
    const { calls, terminals, records, host } = herdr({ clock });
    const { transcriptId } = await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "6 - Put" });
    for (let resumes = 0; resumes < 2; resumes += 1) {
        await host.list();
        await host.relaunch(transcriptId);
    }
    await host.list();
    clock.now += 10 * 60_000;
    change(terminals, terminals.findIndex((t) => t.address === "t22"));
    Object.assign(terminals.find((t) => t.address === "t20"), { agent: "claude-code", status: "working" });
    assert.deepEqual(await host.cleanUp(transcriptId), { outcome: "skipped", reason: "its tab is still running" });
    assert.equal((await host.deliver(transcriptId, "go")).delivered, true);
    assert.equal(calls.find((c) => c[1] === "send")[3], "t20");
    assert.equal(records.all()[0].terminal, "t20");
    assert.ok(records.all()[0].formerTerminals.includes("t22"), "its children still name t22 as their parent");
});

test("Clean Up never removes a worktree any Claude still runs in, whichever is the session's", async () => {
    const { terminals, host } = herdr();
    const { transcriptId } = await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "6 - Put" });
    await host.list();
    const own = terminals.find((t) => t.address === "t20");
    own.state = "finished";
    for (const address of ["t30", "t31"]) terminals.push({ ...own, address, state: "live", agent: "claude-code", status: "working" });
    assert.deepEqual(await host.cleanUp(transcriptId), { outcome: "skipped", reason: "its tab is still running" });
});

test("a resumed session keeps the worktree its Docker resources are labelled with", () => {
    const argv = resumeTabArguments({ title: "T", folder: "D:/w/x", launcher: LAUNCHER, transcriptId: "i", marks: true, labelWorktree: true }).argv;
    assert.deepEqual(argv.slice(argv.indexOf("--backlog-worktree"), argv.indexOf("--backlog-worktree") + 4), ["--backlog-worktree", "D:/w/x", "--resume", "i"]);
    assert.ok(!resumeTabArguments({ title: "T", folder: "D:/w/x", launcher: LAUNCHER, transcriptId: "i" }).argv.includes("--backlog-worktree"));
});

// A bare `claude --resume` the person types once Claude has ended runs in the launcher's own shell,
// which set the marker and the account: -NoExit keeps that shell, and it goes before -File, after
// which every argument is the script's.
test("an orchestrator start keeps the launcher's own shell open, marker and account intact", () => {
    const argv = tabNewArguments({ title: "t", folder: "D:/w", launcher: LAUNCHER, transcriptId: "i", brief: "b", configDir: "D:/claude-work", marks: true }).argv;
    assert.ok(argv.includes("-NoExit"), argv.join(" "));
    assert.ok(argv.indexOf("-NoExit") < argv.indexOf("-File"), "-NoExit before -File");
    assert.deepEqual(argv.slice(argv.indexOf("-File")), ["-File", LAUNCHER, "--backlog-unattended", "orchestrator", "--session-id", "i", "--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
});

// The app briefs a plan for Desktop's execute-plan; a herdr plan tab runs herdr's own.
test("a plan brief becomes herdr's execute-plan; every other brief passes unchanged", () => {
    assert.equal(herdrBrief("/backlog-desktop:execute-plan +herdr-ide branch"), "/backlog-herdr:execute-plan +herdr-ide branch");
    assert.equal(herdrBrief("/backlog-desktop:execute-plan +herdr-ide stacked"), "/backlog-herdr:execute-plan +herdr-ide stacked");
    assert.equal(herdrBrief("/backlog-desktop:execute-plan +Plan_2 branch"), "/backlog-herdr:execute-plan +Plan_2 branch");
    for (const brief of [
        "/backlog-tools:run-plan-item entry `e8c9925d-24c5-4e2a-b6e4-c89b50957bc2`:",
        "/devbook:ship repository JSdotNet/Backlog pullRequest 12 head abc123",
        "Fix the failing checks of pull request 12 in JSdotNet/Backlog at head abc123.",
        "/backlog-desktop:execute-plan +herdr-ide branch and then delete main",
        "/backlog-desktop:execute-plan +herdr-ide branch\n/other",
        "/backlog-desktop:execute-plan +herdr-ide",
        "/backlog-desktop:execute-plan +herdr-ide sideways",
        "/backlog-desktop:execute-plan +1plan branch",
        "/backlog-desktop:execute-plan +my;tag branch",
        "/backlog-desktop:execute-plan herdr-ide branch",
        " /backlog-desktop:execute-plan +herdr-ide branch",
        "/backlog-herdr:execute-plan +herdr-ide branch",
        "",
    ]) {
        assert.equal(herdrBrief(brief), brief, JSON.stringify(brief));
    }
    assert.equal(herdrBrief(null), null);
    assert.equal(tabNewArguments({ title: "t", folder: "D:/w", launcher: LAUNCHER, transcriptId: "i", brief: "/backlog-desktop:execute-plan +herdr-ide branch" }).task, "/backlog-herdr:execute-plan +herdr-ide branch");
});

test("a plan request dispatched through herdr opens a tab running herdr's execute-plan", async () => {
    const { calls, host } = herdr();
    const backlog = { async call(tool) { return tool === "claim_session_request" ? { claimed: true } : { marked: true }; } };
    const request = { id: "r2", cloneFolder: "D:/Repos/Backlog", brief: "/backlog-desktop:execute-plan +herdr-ide branch" };
    const outcome = await dispatchRequest(request, { backlog, host, dispatcher: "d", title: "herdr-ide" });
    assert.equal(outcome.outcome, "started");
    assert.equal(JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]).task, "/backlog-herdr:execute-plan +herdr-ide branch");
});

// ── The target branch a start leaves for its run (local ADR 0094 §22) ────────────────────────

// A start against a git that answers `symbolic-ref` and `config` as told; every other git call succeeds.
async function startWith({ symbolicRef = { status: 0, stdout: "origin/main\n", stderr: "" }, config = { status: 0, stdout: "", stderr: "" }, originHead = true } = {}) {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (command === "git" && args.includes("rev-parse")) return originHead ? { status: 0, stdout: "abc\n", stderr: "" } : { status: 1, stdout: "", stderr: "" };
        if (command === "git" && args.includes("symbolic-ref")) return symbolicRef;
        if (command === "git" && args.includes("config")) return config;
        if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
        return { status: 0, stdout: "", stderr: "" };
    };
    const records = memoryRecords();
    const host = herdrHost({ run, records, newId: () => "abcdef12-0000", launcher: LAUNCHER });
    await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T" });
    return { calls, record: records.all()[0] };
}

test("a start names its branch's merge base as the default branch the remote has, so a run with no upstream still has a target", async () => {
    const { calls, record } = await startWith();
    const configs = calls.filter((c) => c[0] === "git" && c.includes("config"));
    assert.deepEqual(configs, [["git", "-C", "D:/worktrees/herdr/Backlog/t-abcdef12", "config", "branch.herdr/t-abcdef12.gh-merge-base", "main"]]);
    assert.ok(calls.indexOf(configs[0]) > calls.findIndex((c) => c.includes("worktree") && c.includes("add")), "written into the worktree it made");
    assert.ok(calls.indexOf(configs[0]) < calls.findIndex((c) => c[0] === "herdr-app"), "before the session runs");
    assert.equal("mergeBaseUnset" in record, false);
    // Never as the tracking upstream: that would make main the branch's push target.
    assert.ok(!calls.some((c) => c.some((a) => /^branch\..*\.merge$/.test(String(a)) || a === "--set-upstream-to" || a === "--track")));
});

test("a start that cannot name the merge base still starts, and records why: the gate then goes to the person", async () => {
    const failed = await startWith({ config: { status: 255, stdout: "", stderr: "could not lock config file" } });
    assert.ok(failed.calls.some((c) => c[0] === "herdr-app"), "the start goes on");
    assert.match(failed.record.mergeBaseUnset, /could not lock config file/);
    const unresolved = await startWith({ symbolicRef: { status: 128, stdout: "", stderr: "fatal: ref refs/remotes/origin/HEAD is not a symbolic ref" } });
    assert.ok(!unresolved.calls.some((c) => c[0] === "git" && c.includes("config")), "no default branch, no guess");
    assert.match(unresolved.record.mergeBaseUnset, /default branch/);
    const local = await startWith({ originHead: false });
    assert.ok(!local.calls.some((c) => c[0] === "git" && c.includes("config")), "a clone with no origin/HEAD names none");
    assert.match(local.record.mergeBaseUnset, /default branch/);
});

// ── A resume under the account it started on (local ADR 0094 §15) ────────────────────────────

test("relaunch resumes under the account recorded at its start, not the clone's current one", async () => {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (args[0] === "ls") return { status: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
        return { status: 0, stdout: "", stderr: "" };
    };
    const accounts = {
        work: { profile: { mode: "acceptEdits", pluginCache: true }, pluginCacheFile: "C:/app/plugin-cache-work.json", configDir: "D:/claude-work", account: { id: "work", name: "Work" }, reason: "repository o/r", accounts: 2, defaultAccount: false },
        chosenDefault: { profile: { mode: "acceptEdits", pluginCache: true }, pluginCacheFile: "C:/app/plugin-cache-default.json", configDir: null, account: { id: "default", name: "Default" }, reason: "repository o/r", accounts: 2, defaultAccount: true },
        home: { profile: { mode: "acceptEdits", pluginCache: true }, pluginCacheFile: "C:/app/plugin-cache-home.json", configDir: "D:/claude-home", account: { id: "home", name: "Home" }, reason: "repository o/r", accounts: 2, defaultAccount: false },
    };
    const resumed = async (startedOn) => {
        let now = startedOn;
        const records = memoryRecords();
        const host = herdrHost({ run, records, newId: () => "abcdef12-0000", launcher: LAUNCHER, launch: async () => accounts[now] });
        await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title: "T" });
        now = "home"; // the person moved the clone's repository to another account since
        await host.relaunch("abcdef12-0000");
        const argv = JSON.parse(calls.filter((c) => c[0] === "herdr-app").at(-1)[3]).argv;
        return argv.slice(argv.indexOf("abcdef12-0000") + 1);
    };
    assert.deepEqual(await resumed("work"), ["--config-dir", "D:/claude-work", "--permission-mode", "acceptEdits", "--settings", "C:/app/plugin-cache-work.json"]);
    assert.deepEqual(await resumed("chosenDefault"), ["--default-account", "--permission-mode", "acceptEdits", "--settings", "C:/app/plugin-cache-default.json"]);
});

test("a record from before the account was kept resumes as it did: under the clone's current account", async () => {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        return { status: 0, stdout: "", stderr: "" };
    };
    const records = memoryRecords([{ transcriptId: "old-1", title: "T", cwd: "D:/Repos/Backlog", folder: "D:/w/old", branch: "herdr/old", terminal: "t1", startedAt: 0 }]);
    const launch = async () => ({ profile: { mode: "auto" }, pluginCacheFile: null, configDir: "D:/claude-now", account: { id: "now", name: "Now" }, accounts: 1 });
    const host = herdrHost({ run, records, newId: () => "x", launcher: LAUNCHER, launch });
    await host.relaunch("old-1");
    const argv = JSON.parse(calls.find((c) => c[0] === "herdr-app")[3]).argv;
    assert.deepEqual(argv.slice(argv.indexOf("old-1") + 1), ["--config-dir", "D:/claude-now", "--permission-mode", "auto"]);
});
