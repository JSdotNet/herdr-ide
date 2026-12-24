// herdr's execute-plan child start (skills/execute-plan/assets/plan-children.mjs), driven against a
// stand-in for git and hc that answers the way hc 0.1.23 did in docs/rehearsal.md.
//   node --test plugins/backlog-herdr/tests/plan-children.test.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
    childName,
    entryOfFolder,
    labelsOf,
    launcherMarks,
    managerOf,
    MANAGER_FRESH_MINUTES,
    planChildren,
    RENAME_GAP_MS,
    RENAME_TIMEOUT_MS,
    RENAME_TRIES,
    runArguments,
    tabNameOf,
    worktreeFolder,
    worktreeOf,
} from "../skills/execute-plan/assets/plan-children.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "execute-plan", "SKILL.md"), "utf8");
const LAUNCHER = "C:/Users/you/.config/herdr-app/bin/start-claude.ps1";
const ENTRY = "e8c9925d-24c5-4e2a-b6e4-c89b50957bc2";
const OTHER = "22f9a850-3281-481f-83cf-c1d310b2dd6e";
const BRANCH = `herdr-ide/${ENTRY}`;
const PLAN_LABELS = { "herdr.seen": "0", "herdr.space": "sp3e96e46b807be42202003e9b3a33b320", "herdr.tab": "tb8957d3fd85063f3d6b57b57326668e1a", where: "Backlog / plan" };

function stand({ porcelain = "worktree D:/Repos/Backlog\nHEAD abc\nbranch refs/heads/main\n", get = { labels: PLAN_LABELS }, runFails = false, config = { status: 0, stdout: "", stderr: "" }, options = {} } = {}) {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (command === "git") {
            if (args.includes("list")) return { status: 0, stdout: porcelain, stderr: "" };
            if (args.includes("config")) return config;
            return { status: 0, stdout: "", stderr: "" };
        }
        if (command === "herdr-app") return { status: 0, stdout: "", stderr: "" };
        if (args[0] === "get" && args[1] === "t21") return { status: 0, stdout: JSON.stringify({ address: "t21", labels: { "backlog.entry": OTHER, where: "x" } }), stderr: "" };
        if (args[0] === "get" && args[1] !== "t14") return { status: 0, stdout: JSON.stringify({ address: args[1], labels: {} }), stderr: "" };
        if (args[0] === "get") return get ? { status: 0, stdout: JSON.stringify({ address: "t14", ...get }), stderr: "" } : { status: 4, stdout: "", stderr: "no such terminal" };
        if (args[0] === "run") return runFails ? { status: 2, stdout: "", stderr: "no core" } : { status: 0, stdout: "{\"address\":\"t21\",\"state\":\"live\"}", stderr: "" };
        if (args[0] === "ls")
            return {
                status: 0,
                stdout: JSON.stringify({ terminals: [
                    { address: "t21", agent: "claude-code", cwd: `D:\\worktrees\\herdr\\Backlog\\herdr-ide-${ENTRY}`, state: "live", status: "done", turn: 2, parent: "t14" },
                    { address: "t22", agent: "pwsh.exe", cwd: `D:\\worktrees\\herdr\\Backlog\\herdr-ide-${ENTRY}`, state: "finished", turn: 0, parent: "t14" },
                    { address: "t23", agent: "pwsh.exe", cwd: "D:\\somewhere", state: "finished", turn: 0, parent: "t14" },
                    { address: "t9", agent: "claude-code", cwd: "D:\\Repos\\Backlog", state: "live", status: "working", turn: 4 },
                ] }),
                stderr: "",
            };
        return { status: 2, stdout: "", stderr: `unexpected ${command} ${args.join(" ")}` };
    };
    const plan = planChildren({ run, newId: () => "11111111-2222-3333-4444-555555555555", newTab: () => "tbnew", launcher: LAUNCHER, self: "t14", ...options });
    return { calls, plan };
}

const start = (plan, extra = {}) => plan.start({ cwd: "D:/Repos/Backlog", repo: "Backlog", entryId: ENTRY, title: "9 - Add execute-plan for herdr", branch: BRANCH, cutFrom: "origin/plan/herdr-ide", brief: "You run one entry…", ...extra });

test("a child's name is the title's slug and the entry's first eight characters, within hc's 32", () => {
    const name = childName("9 - Add execute-plan for herdr with sub-sessions", ENTRY);
    assert.equal(name, "9-add-execute-plan-for-e8c9925d");
    assert.ok(name.length <= 32 && /^[a-z0-9_.-]+$/.test(name));
    assert.equal(childName("", ENTRY), "entry-e8c9925d");
});

test("an entry's worktree is one folder per branch under the herdr root", () => {
    assert.equal(worktreeFolder({ repo: "Backlog", branch: BRANCH }), `D:/worktrees/herdr/Backlog/herdr-ide-${ENTRY}`);
    assert.equal(entryOfFolder(`D:\\worktrees\\herdr\\Backlog\\herdr-ide-${ENTRY}`), ENTRY);
    assert.equal(entryOfFolder("D:/elsewhere"), null);
});

test("the worktree already on a branch is found in git's porcelain list", () => {
    const porcelain = `worktree D:/Repos/Backlog\nbranch refs/heads/main\n\nworktree D:\\worktrees\\x\nbranch refs/heads/${BRANCH}\n`;
    assert.equal(worktreeOf(porcelain, BRANCH), "D:/worktrees/x");
    assert.equal(worktreeOf(porcelain, "other"), null);
});

test("hc get's labels are read as an object", () => {
    assert.deepEqual(labelsOf(JSON.stringify({ labels: PLAN_LABELS })), PLAN_LABELS);
    assert.deepEqual(labelsOf("{}"), {});
});

test("a child is started in the background from this tab, never outliving it, through the launcher", () => {
    const args = runArguments({ name: "n", folder: "D:/w", space: "sp1", tab: "tb2", entryId: ENTRY, transcriptId: "id-1", launcher: LAUNCHER, brief: "brief" });
    assert.deepEqual(args.slice(0, 4), ["run", "--bg", "--json", "--keep"]);
    assert.ok(!args.includes("--outlive-parent") && !args.includes("--no-notify") && !args.includes("--no-parent") && !args.includes("--parent"));
    assert.ok(args.includes("herdr.space=sp1") && args.includes("herdr.tab=tb2"));
    assert.ok(args.includes(`backlog.entry=${ENTRY}`) && args.includes("claude.session=id-1"));
    assert.deepEqual(args.slice(-7), ["-File", LAUNCHER, "--session-id", "id-1", "--permission-mode", "auto", "brief"]);
});

test("a child launches with the entry-session profile the person set, the brief still last", () => {
    const file = "C:/Users/you/.config/herdr-app/backlog/plugin-cache-read.json";
    const args = runArguments({ name: "n", folder: "D:/w", space: null, tab: "tb2", entryId: ENTRY, transcriptId: "id-1", launcher: LAUNCHER, brief: "brief", profile: { mode: "dontAsk", pluginCache: true }, pluginCacheFile: file });
    assert.deepEqual(args.slice(-7), ["--session-id", "id-1", "--permission-mode", "dontAsk", "--settings", file, "brief"]);
    const bypass = runArguments({ name: "n", folder: "D:/w", space: null, tab: "tb2", entryId: ENTRY, transcriptId: "id-1", launcher: LAUNCHER, brief: "brief", profile: { mode: "bypassPermissions" } });
    assert.deepEqual(bypass.slice(-3), ["--permission-mode", "auto", "brief"]);
});

test("planChildren starts each child with the profile it was given", async () => {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (args[0] === "worktree" || args[2] === "worktree") return { status: 0, stdout: "", stderr: "" };
        return { status: 0, stdout: "{}", stderr: "" };
    };
    const launch = async () => ({ profile: { mode: "auto", pluginCache: false }, pluginCacheFile: null });
    const plan = planChildren({ run, newId: () => "id-2", newTab: () => "tbx", launcher: LAUNCHER, self: "t1", launch });
    await plan.start({ cwd: "D:/Repos/Backlog", repo: "Backlog", entryId: ENTRY, title: "t", branch: BRANCH, cutFrom: "origin/main", brief: "brief" });
    const ran = calls.find((c) => c[1] === "run");
    assert.deepEqual(ran.slice(-3), ["--permission-mode", "auto", "brief"]);
});

test("a child runs under the account chosen for the plan's clone, its --config-dir before the mode, and says which", async () => {
    const calls = [];
    const run = async (command, args) => {
        calls.push([command, ...args]);
        if (args[0] === "worktree" || args[2] === "worktree") return { status: 0, stdout: "", stderr: "" };
        return { status: 0, stdout: "{}", stderr: "" };
    };
    const asked = [];
    const launch = async (given) => {
        asked.push(given);
        return { profile: { mode: "auto" }, pluginCacheFile: null, configDir: "D:/claude-work", account: { id: "work", name: "Work" }, reason: "plan session's account", accounts: 1 };
    };
    const plan = planChildren({ run, newId: () => "id-3", newTab: () => "tbx", launcher: LAUNCHER, self: "t1", launch });
    const started = await plan.start({ cwd: "D:/Repos/Backlog", repo: "Backlog", entryId: ENTRY, title: "t", branch: BRANCH, cutFrom: "origin/main", brief: "brief" });
    assert.deepEqual(asked, [{ cwd: "D:/Repos/Backlog" }]);
    const ran = calls.find((c) => c[1] === "run");
    assert.deepEqual(ran.slice(-7), ["--session-id", "id-3", "--config-dir", "D:/claude-work", "--permission-mode", "auto", "brief"]);
    assert.equal(started.account, "Work");
    assert.equal(started.accountReason, "plan session's account");
});

test("start cuts a new worktree, copies the plan's space and gives the child a tab of its own", async () => {
    const { calls, plan } = stand();
    const started = await start(plan);
    const folder = `D:/worktrees/herdr/Backlog/herdr-ide-${ENTRY}`;
    assert.deepEqual(calls.find((c) => c.includes("add")), ["git", "-C", "D:/Repos/Backlog", "worktree", "add", "--no-track", "-b", BRANCH, folder, "origin/plan/herdr-ide"]);
    const ran = calls.find((c) => c[1] === "run");
    assert.ok(ran.includes(`herdr.space=${PLAN_LABELS["herdr.space"]}`) && ran.includes("herdr.tab=tbnew"));
    assert.ok(!ran.includes(`herdr.tab=${PLAN_LABELS["herdr.tab"]}`), "a child is never put in the plan's own tab");
    assert.equal(ran[ran.indexOf("--cwd") + 1], folder);
    assert.deepEqual(started, { entryId: ENTRY, terminal: "t21", name: "9-add-execute-plan-for-e8c9925d", transcriptId: "11111111-2222-3333-4444-555555555555", folder, branch: BRANCH, tab: true, tabNamed: true });
});

test("start names the child's tab by the entry's title, so the sidebar shows the plan's numbering", async () => {
    const { calls, plan } = stand();
    await start(plan);
    const renamed = calls.find((c) => c[0] === "herdr-app");
    assert.deepEqual(renamed.slice(0, 3), ["herdr-app", "do", "tab.rename"]);
    assert.deepEqual(JSON.parse(renamed[3]), { id: "tbnew", name: "9 - Add execute-plan for herdr" });
    assert.ok(calls.indexOf(renamed) > calls.findIndex((c) => c[1] === "run"), "renamed once hc run has made the tab");
});

test("a tab name is the title cut to 60 characters; no title, no rename", () => {
    assert.equal(tabNameOf(`12 - ${"x".repeat(80)}`).length, 60);
    assert.equal(tabNameOf("  3 - Write the rule \n"), "3 - Write the rule");
    assert.equal(tabNameOf(""), null);
});

// A stand-in whose herdr-app answers each rename in turn from `answers`, recording the waits.
function renaming(answers) {
    const calls = [];
    const waits = [];
    const options = [];
    const run = async (command, args, opts) => {
        calls.push([command, ...args]);
        if (command === "herdr-app") {
            options.push(opts);
            return answers.shift() ?? { status: 1, stdout: "{\"error\":\"no tab \\\"tbnew\\\"\"}", stderr: "" };
        }
        if (args[0] === "get") return { status: 0, stdout: JSON.stringify({ labels: PLAN_LABELS }), stderr: "" };
        return { status: 0, stdout: args[0] === "run" ? "{\"address\":\"t21\"}" : "", stderr: "" };
    };
    const plan = planChildren({ run, newId: () => "id-5", newTab: () => "tbnew", launcher: LAUNCHER, self: "t14", wait: async (ms) => { waits.push(ms); } });
    return { calls, waits, options, plan };
}

const NO_TAB = { status: 1, stdout: "{\"error\":\"no tab \\\"tbnew\\\"\"}", stderr: "" };

test("a rename herdr-app refuses for a tab it has not seen yet is tried again, briefly, each try bounded", async () => {
    const { calls, waits, options, plan } = renaming([NO_TAB, NO_TAB, { status: 0, stdout: "{\"ok\":true}", stderr: "" }]);
    const started = await start(plan);
    assert.equal(started.tabNamed, true);
    assert.equal(calls.filter((c) => c[0] === "herdr-app").length, 3);
    assert.deepEqual(waits, [RENAME_GAP_MS, RENAME_GAP_MS]);
    assert.ok(options.every((o) => o?.timeout === RENAME_TIMEOUT_MS));
});

test("a failed rename leaves the child started, its tab on herdr's number", async () => {
    const { calls, plan } = renaming([]);
    const started = await start(plan);
    assert.equal(started.terminal, "t21");
    assert.equal(started.tabNamed, false);
    assert.equal(calls.filter((c) => c[0] === "herdr-app").length, RENAME_TRIES, "gives up after its tries");
    const other = renaming([{ status: 127, stdout: "", stderr: "spawnSync herdr-app ETIMEDOUT" }]);
    assert.equal((await start(other.plan)).tabNamed, false);
    assert.equal(other.calls.filter((c) => c[0] === "herdr-app").length, 1, "only a tab not seen yet is tried again");
});

test("a child outside a herdr space gets no tab, so nothing is renamed", async () => {
    const { calls, plan } = stand({ get: { labels: {} } });
    const started = await start(plan);
    assert.equal(calls.some((c) => c[0] === "herdr-app"), false);
    assert.equal(started.tab, false);
});

test("start reuses the worktree already on the branch and adds none", async () => {
    const { calls, plan } = stand({ porcelain: `worktree D:/worktrees/herdr/Backlog/old\nbranch refs/heads/${BRANCH}\n` });
    const started = await start(plan, { cutFrom: null });
    assert.equal(calls.some((c) => c.includes("add")), false);
    assert.equal(started.folder, "D:/worktrees/herdr/Backlog/old");
});

test("an existing branch with no worktree is checked out, not cut again", async () => {
    const { calls, plan } = stand();
    await start(plan, { cutFrom: null });
    assert.deepEqual(calls.find((c) => c.includes("add")), ["git", "-C", "D:/Repos/Backlog", "worktree", "add", `D:/worktrees/herdr/Backlog/herdr-ide-${ENTRY}`, BRANCH]);
});

test("outside a herdr tab the child starts without herdr labels, and says so", async () => {
    const { calls, plan } = stand({ get: null });
    const started = await start(plan);
    assert.equal(started.tab, false);
    assert.ok(!calls.find((c) => c[1] === "run").some((a) => String(a).startsWith("herdr.")));
});

test("a failed hc run takes back the worktree and branch it made", async () => {
    const { calls, plan } = stand({ runFails: true });
    await assert.rejects(start(plan), /hc run failed: no core/);
    assert.ok(calls.some((c) => c.includes("remove")));
    assert.ok(calls.some((c) => c.includes("-D") && c.includes(BRANCH)));
});

test("children lists only this terminal's children, by their backlog.entry label, else their worktree", async () => {
    const { calls, plan } = stand();
    const children = await plan.children();
    assert.deepEqual(calls.find((c) => c[1] === "ls"), ["hc", "ls", "--json", "--all"]);
    assert.deepEqual(children.map((c) => c.terminal), ["t21", "t22", "t23"]);
    assert.equal(children[0].entryId, OTHER, "the label wins over the folder");
    assert.equal(children[0].status, "done");
    assert.equal(children[1].entryId, ENTRY);
    assert.equal(children[2].entryId, null);
});

test("a resumed plan session lists the children it started under the terminals it left, never another plan's", async () => {
    const plan = { transcriptId: "p1", kind: "plan", folder: "D:/w/plan", terminal: "t30", previousTerminal: "t14", formerTerminals: ["t9", "t14"] };
    const other = { transcriptId: "p2", kind: "plan", folder: "D:/w/other", terminal: "t40" };
    const terminals = [
        { address: "t30", agent: "claude-code", cwd: "D:\\w\\plan", state: "live", status: "working" },
        { address: "t50", cwd: "D:\\a", state: "live", parent: "t9" },
        { address: "t51", cwd: "D:\\b", state: "finished", parent: "t14" },
        { address: "t52", cwd: "D:\\c", state: "live", parent: "t30" },
        { address: "t53", cwd: "D:\\d", state: "live", parent: "t40" },
    ];
    const run = async (command, args) => ({ status: 0, stdout: JSON.stringify(args[0] === "ls" ? { terminals } : { labels: {} }), stderr: "" });
    const of = async (self, records) => (await planChildren({ run, newId: () => "x", newTab: () => "t", launcher: LAUNCHER, self, records: () => records }).children()).map((c) => c.terminal);
    assert.deepEqual(await of("t30", [plan, other]), ["t50", "t51", "t52"]);
    const listed = await planChildren({ run, newId: () => "x", newTab: () => "t", launcher: LAUNCHER, self: "t30", records: () => [plan] }).children();
    assert.deepEqual(listed.map((c) => c.parent), ["t9", "t14", "t30"], "the terminal to wait on each one under");
    assert.deepEqual(await of("t30", [{ ...plan, terminal: null }, other]), ["t50", "t51", "t52"], "its new terminal not recorded yet");
    assert.deepEqual(await of("t30", []), ["t52"], "a plan session the person started has no record");
});

test("without HC_TERMINAL_ID there is no plan tab to start children from", () => {
    assert.throws(() => planChildren({ run: async () => ({}), newId: () => "x", newTab: () => "t", launcher: LAUNCHER, self: undefined }), /HC_TERMINAL_ID/);
});

test("the skill waits on hc, never polls, and never answers a child's dialog", () => {
    assert.match(SKILL, /hc wait --children any/);
    assert.match(SKILL, /hc read/);
    assert.match(SKILL, /hc send/);
    assert.match(SKILL, /never `--force`/);
    assert.doesNotMatch(SKILL, /--children-of/);
    assert.match(SKILL, /`<switch>` `git switch <entry-branch>`/);
    assert.match(SKILL, /^disable-model-invocation: true$/m);
});

test("the skill starts an entry only as a child, never in this session or as a sub-agent, and stops when none can start", () => {
    assert.match(SKILL, /an entry starts only through `children-call\.mjs start`/);
    assert.match(SKILL, /\*\*Fallback\*\*[^\n]*does not apply in herdr/);
    assert.match(SKILL, /run an entry in this session or as a sub-agent/);
    assert.match(SKILL, /A failed start blocks the entry with its error/);
    assert.match(SKILL, /no child can start[^\n]*stop the run and tell the person/);
});

const REAL_LAUNCHER = fs.readFileSync(path.join(HERE, "..", "..", "herdr-ide", "scripts", "start-claude.ps1"), "utf8");

test("a child of a plan is marked unattended for the launcher, before the profile and the brief", () => {
    const args = runArguments({ name: "n", folder: "D:/w", space: null, tab: "tb2", entryId: ENTRY, transcriptId: "id-1", launcher: LAUNCHER, brief: "brief", marks: true });
    assert.deepEqual(args.slice(-9), ["-File", LAUNCHER, "--backlog-unattended", "plan", "--session-id", "id-1", "--permission-mode", "auto", "brief"]);
});

test("planChildren marks each child only when the installed launcher takes the marker", async () => {
    for (const marks of [true, false]) {
        const calls = [];
        const run = async (command, args) => {
            calls.push([command, ...args]);
            return { status: 0, stdout: args[0] === "worktree" || args[2] === "worktree" ? "" : "{}", stderr: "" };
        };
        const plan = planChildren({ run, newId: () => "id-3", newTab: () => "tbx", launcher: LAUNCHER, self: "t1", marks });
        await plan.start({ cwd: "D:/Repos/Backlog", repo: "Backlog", entryId: ENTRY, title: "t", branch: BRANCH, cutFrom: "origin/main", brief: "brief" });
        const ran = calls.find((c) => c[1] === "run");
        assert.equal(ran.includes("--backlog-unattended"), marks, String(marks));
        if (marks) assert.equal(ran[ran.indexOf("--backlog-unattended") + 1], "plan");
    }
});

test("a launcher takes the marker when it declares it; an older one does not, and is passed none", () => {
    assert.equal(launcherMarks(REAL_LAUNCHER), true, "herdr-ide's scripts/start-claude.ps1");
    assert.equal(launcherMarks("<#\n  Starts Claude Code …\n#>\n$ErrorActionPreference = 'Stop'\n"), false);
    assert.equal(launcherMarks(null), false);
});

test("with no account configured a child's start says nothing of accounts; Default chosen on purpose clears the inherited one", async () => {
    const start = async (launched) => {
        const calls = [];
        const run = async (command, args) => {
            calls.push([command, ...args]);
            return { status: 0, stdout: "{}", stderr: "" };
        };
        const plan = planChildren({ run, newId: () => "id-4", newTab: () => "tbx", launcher: LAUNCHER, self: "t1", launch: async () => launched });
        const started = await plan.start({ cwd: "D:/Repos/Backlog", repo: "Backlog", entryId: ENTRY, title: "t", branch: BRANCH, cutFrom: "origin/main", brief: "brief" });
        return { started, ran: calls.find((c) => c[1] === "run") };
    };
    const none = await start({ profile: { mode: "auto" }, pluginCacheFile: null, configDir: null, account: { id: "default", name: "Default" }, reason: "no account set", accounts: 0, defaultAccount: false });
    assert.equal("account" in none.started, false);
    assert.deepEqual(none.ran.slice(-4), ["id-4", "--permission-mode", "auto", "brief"]);
    const chosen = await start({ profile: { mode: "auto" }, pluginCacheFile: null, configDir: null, account: { id: "default", name: "Default" }, reason: "entry sessions' account", accounts: 1, defaultAccount: true });
    assert.equal(chosen.started.account, "Default");
    assert.deepEqual(chosen.ran.slice(-5), ["id-4", "--default-account", "--permission-mode", "auto", "brief"]);
});

// Gates through the project manager (local ADR 0094 §17): checked in while its heartbeat is fresh.
const NOW = Date.parse("2026-12-15T12:00:00Z");
const minutesAgo = (m) => new Date(NOW - m * 60_000).toISOString();

test("a project manager is checked in while its last heartbeat for the repository is under 40 minutes old", () => {
    assert.equal(MANAGER_FRESH_MINUTES, 40);
    const beats = [
        { repository: "JSdotNet/Backlog", at: minutesAgo(90) },
        { repository: "jsdotnet/backlog", at: minutesAgo(12) },
        { repository: "JSdotNet/Other", at: minutesAgo(1) },
    ];
    assert.deepEqual(managerOf(beats, "JSdotNet/Backlog", NOW), { repository: "JSdotNet/Backlog", checkedIn: true, at: minutesAgo(12) });
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(40) }], "JSdotNet/Backlog", NOW).checkedIn, true);
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(41) }], "JSdotNet/Backlog", NOW).checkedIn, false);
});

test("a project manager on a slower or faster pace is checked in for that pace plus ten minutes", () => {
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(70), heartbeatMinutes: 60 }], "JSdotNet/Backlog", NOW).checkedIn, true);
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(71), heartbeatMinutes: 60 }], "JSdotNet/Backlog", NOW).checkedIn, false);
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(16), heartbeatMinutes: 5 }], "JSdotNet/Backlog", NOW).checkedIn, false);
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(1440), heartbeatMinutes: 1440 }], "JSdotNet/Backlog", NOW).checkedIn, true);
});

test("no heartbeat, another repository's, or an unreadable one leaves the entry to park as before", () => {
    assert.deepEqual(managerOf([], "JSdotNet/Backlog", NOW), { repository: "JSdotNet/Backlog", checkedIn: false, at: null });
    assert.equal(managerOf(null, "JSdotNet/Backlog", NOW).checkedIn, false);
    assert.equal(managerOf([{ repository: "JSdotNet/Other", at: minutesAgo(1) }], "JSdotNet/Backlog", NOW).checkedIn, false);
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: "not a date" }, {}], "JSdotNet/Backlog", NOW).checkedIn, false);
    assert.equal(managerOf([{ repository: "JSdotNet/Backlog", at: minutesAgo(1) }], "", NOW).checkedIn, false);
});

test("the skill reads the project manager at each dispatch and swaps the brief's gate step only when one is checked in", () => {
    assert.match(SKILL, /children-call\.mjs manager <its repository>/);
    assert.match(SKILL, /\*\*Gates with a project manager\*\* when `checkedIn` is true, as written otherwise/);
    const brief = fs.readFileSync(path.join(HERE, "..", "skills", "execute-plan", "assets", "item-brief.md"), "utf8");
    const [header, body] = brief.split(/^---$/m);
    assert.match(header, /\*\*Gates with a project manager\*\*/);
    assert.match(header, /call `wait_gate`/);
    assert.match(header, /never park/);
    assert.doesNotMatch(body, /wait_gate/, "the brief Claude Desktop sends keeps today's park-and-draft step");
    assert.match(body, /park with `approval: pending`/);
});

// A child runs under `hc run`, with no shell around it: its terminal ends with Claude, so herdr
// tells the plan session it exited. -NoExit would keep a shell there and swallow that note.
test("a child's launcher shell is not kept open, so its exit still reaches the plan session", () => {
    const args = runArguments({ name: "n", folder: "D:/w", space: null, tab: "tb2", entryId: ENTRY, transcriptId: "id-1", launcher: LAUNCHER, brief: "brief", marks: true });
    assert.ok(!args.some((a) => /^[-/]noe/i.test(a)), args.join(" "));
});

// ── The target branch a child's run reads (local ADR 0094 §22) ───────────────────────────────

test("a child cut from its plan or parent branch names that branch, without origin/, as its merge base", async () => {
    const folder = `D:/worktrees/herdr/Backlog/herdr-ide-${ENTRY}`;
    for (const [cutFrom, base] of [["origin/plan/herdr-ide", "plan/herdr-ide"], [`herdr-ide/${OTHER}`, `herdr-ide/${OTHER}`]]) {
        const { calls, plan } = stand();
        const started = await start(plan, { cutFrom });
        const configs = calls.filter((c) => c[0] === "git" && c.includes("config"));
        assert.deepEqual(configs, [["git", "-C", folder, "config", `branch.${BRANCH}.gh-merge-base`, base]]);
        assert.ok(calls.indexOf(configs[0]) < calls.findIndex((c) => c[1] === "run"), "before the child runs");
        assert.equal("mergeBaseUnset" in started, false);
    }
});

test("a child whose branch already exists keeps the merge base its first start named", async () => {
    for (const porcelain of [undefined, `worktree D:/worktrees/herdr/Backlog/old\nbranch refs/heads/${BRANCH}\n`]) {
        const { calls, plan } = stand(porcelain ? { porcelain } : {});
        await start(plan, { cutFrom: null });
        assert.ok(!calls.some((c) => c[0] === "git" && c.includes("config")));
    }
});

test("a child whose merge base cannot be written still starts, and says why", async () => {
    const { calls, plan } = stand({ config: { status: 255, stdout: "", stderr: "could not lock config file" } });
    const started = await start(plan);
    assert.ok(calls.some((c) => c[1] === "run"));
    assert.match(started.mergeBaseUnset, /could not lock config file/);
});

// ── A child the project manager can release (local ADR 0094 §16) ─────────────────────────────

test("a child is handed its worktree as --backlog-worktree when the launcher takes it, before its conversation", async () => {
    const folder = `D:/worktrees/herdr/Backlog/herdr-ide-${ENTRY}`;
    for (const labelWorktree of [true, false]) {
        const { calls, plan } = stand({ options: { labelWorktree, marks: true } });
        await start(plan);
        const ran = calls.find((c) => c[1] === "run");
        assert.equal(ran.includes("--backlog-worktree"), labelWorktree);
        if (labelWorktree) assert.deepEqual(ran.slice(ran.indexOf("-File") + 1, ran.indexOf("--session-id")), [LAUNCHER, "--backlog-unattended", "plan", "--backlog-worktree", folder]);
    }
});

test("each child started is recorded in the plan children's own store, with what its release needs", async () => {
    const kept = [];
    const childRecords = { put: (record) => kept.push(record) };
    const launch = async () => ({ profile: { mode: "auto" }, pluginCacheFile: null, configDir: "D:/claude-work", account: { id: "work", name: "Work" }, reason: "plan session's account", accounts: 1 });
    const { plan } = stand({ options: { childRecords, launch, now: () => 1_234 } });
    await start(plan, { repository: "JSdotNet/Backlog" });
    assert.deepEqual(kept, [{
        transcriptId: "11111111-2222-3333-4444-555555555555",
        kind: "plan-child",
        repository: "JSdotNet/Backlog",
        cwd: "D:/Repos/Backlog",
        folder: `D:/worktrees/herdr/Backlog/herdr-ide-${ENTRY}`,
        branch: BRANCH,
        title: "9 - Add execute-plan for herdr",
        entryId: ENTRY,
        terminal: "t21",
        parent: "t14",
        configDir: "D:/claude-work",
        startedAt: 1_234,
    }]);
    const failed = [];
    const { plan: failing } = stand({ runFails: true, options: { childRecords: { put: (r) => failed.push(r) } } });
    await assert.rejects(start(failing, { repository: "JSdotNet/Backlog" }));
    assert.deepEqual(failed, [], "a child that never ran is not recorded");
});

// The plan session may run in a worktree of its own, which its release removes; the child's record
// names the clone, so the child's Release still finds git there.
test("a child's record names the clone its worktree belongs to, not the plan session's worktree", async () => {
    const kept = [];
    const { calls, plan } = stand({ options: { childRecords: { put: (record) => kept.push(record) } } });
    await start(plan, { cwd: "D:/worktrees/herdr/Backlog/plan-herdr-ide-abcdef12", clone: "D:/Repos/Backlog", repository: "JSdotNet/Backlog" });
    assert.equal(kept[0].cwd, "D:/Repos/Backlog");
    assert.ok(calls.some((c) => c[0] === "git" && c[2] === "D:/worktrees/herdr/Backlog/plan-herdr-ide-abcdef12" && c.includes("add")), "git still runs where the plan session is");
    const { plan: bare } = stand({ options: { childRecords: { put: (record) => kept.push(record) } } });
    await start(bare);
    assert.equal(kept[1].cwd, "D:/Repos/Backlog", "no clone named: the checkout it ran in");
});
