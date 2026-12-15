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
    deliveryTarget,
    herdrBrief,
    herdrHost,
    launchArgv,
    launcherMarks,
    memoryRecords,
    requestOf,
    samePath,
    shellOnly,
    sendOutcome,
    stateOf,
    tabNewArguments,
    terminalsOf,
    worktreePlace,
} from "../skills/orchestrator/assets/herdr-host.mjs";
import { OPERATIONS } from "../skills/orchestrator/assets/session-host-port.mjs";
import { fixBrief } from "../../backlog-tools/resources/dispatch/assets/mend-logic.mjs";
import { fakeSessionHost } from "../../backlog-tools/resources/dispatch/assets/fake-session-host.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const recorded = (name) => fs.readFileSync(path.join(HERE, "fixtures", name), "utf8");
const SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "orchestrator", "SKILL.md"), "utf8");
const LAUNCHER = "C:/Users/you/.config/herdr-app/bin/start-claude.ps1";

// git, herdr-app and hc as this machine answered them: `hc ls` starts from the recorded output, and
// a tab.new adds the terminal herdr would, in the folder it was given, before Claude reports.
function herdr({ clock = { now: 1_000_000 }, sendAnswer = { status: 0, stdout: "{\"sent\":true}", stderr: "" }, tabFails = false } = {}) {
    const calls = [];
    const terminals = terminalsOf(recorded("hc-ls-recorded.json"));
    let next = 20;
    const run = async (command, args) => {
        calls.push([command, ...args]);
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
    assert.deepEqual(calls[3].slice(0, 3), ["herdr-app", "do", "tab.new"]);
    assert.deepEqual(JSON.parse(calls[3][3]), tabNewArguments({ title: "6 - Put", folder, launcher: LAUNCHER, transcriptId, brief: request.brief }));
    assert.deepEqual(calls.find((c) => c[1] === "label"), ["hc", "label", "t20", `claude.session=${transcriptId}`, "backlog.request=r1"]);
    assert.deepEqual(records.all(), [{ transcriptId, requestId: "r1", title: "6 - Put", cwd: "D:/Repos/Backlog", folder, branch: "herdr/6-put-00000001", terminal: "t20", startedAt: 1_000_000 }]);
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
    assert.deepEqual(calls.slice(4).map((c) => c.slice(3, 5)), [["worktree", "remove"], ["branch", "-D"]]);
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
