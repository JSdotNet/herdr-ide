// The orchestrator's rules over Backlog's limits (skills/orchestrator/assets/orchestrator-logic.mjs,
// local ADR 0080 §1, §3–§6), each driven against backlog-tools' fake session host and a stand-in
// for the Backlog tools the Manager grant calls.
//   node --test plugins/backlog-herdr/tests/orchestrator-limits.test.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { memoryRecords } from "../skills/orchestrator/assets/herdr-host.mjs";
import {
    aboutOf,
    cleanUpEnded,
    cleanupLine,
    dispatchedSessions,
    dispatchWithinLimits,
    endedByRepository,
    fixerHoldOf,
    holdOf,
    limitsFrom,
    mayDeliver,
    memoryInbox,
    routeInbox,
    routeQuestion,
    startFixerWithinLimits,
    tickReport,
    withStartAccount,
} from "../skills/orchestrator/assets/orchestrator-logic.mjs";
import { fakeSessionHost } from "../../backlog-tools/resources/dispatch/assets/fake-session-host.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "orchestrator", "SKILL.md"), "utf8");

const ENTRY = "11111111-1111-1111-1111-111111111111";
const OTHER_ENTRY = "22222222-2222-2222-2222-222222222222";

// A check-in answer as LoopTools' check_in writes it, with Backlog's limits.
function checkIn({ killSwitch = false, reached = false, paused = [], atCap = [], dailyTokens = 1_000_000, spent = 250_000, itemCap = 300_000 } = {}) {
    return {
        command: killSwitch ? "stop" : null,
        capacity: { hasRoom: true, heldBy: [], workingSessions: 1 },
        limits: {
            killSwitch,
            killSwitchSetAt: killSwitch ? "2026-12-04T08:00:00Z" : null,
            budget: { day: "2026-12-04", dailyTokens, spentTodayTokens: reached ? dailyTokens : spent, leftTodayTokens: reached ? 0 : dailyTokens - spent, reached, itemCapTokens: itemCap },
            pausedRepositories: paused.map((repository) => ({ repository, failuresInRow: 3, since: "2026-12-04T07:00:00Z" })),
            entriesAtCap: atCap,
        },
    };
}

const request = (id, { repository = "JSdotNet/Backlog", entryId = ENTRY, kind = "entry" } = {}) => ({
    id,
    kind,
    entryId,
    repository,
    cloneFolder: `D:/Repos/${repository.split("/")[1]}`,
    state: "requested",
    brief: `/backlog-tools:run-plan-item entry \`${entryId}\``,
});

// The Manager's Backlog tools, as far as a dispatch reaches them: every claim succeeds and every
// start is marked, unless the app itself refuses.
function fakeBacklog() {
    const calls = [];
    return {
        calls,
        async call(tool, args) {
            calls.push({ tool, args });
            if (tool === "claim_session_request") return { claimed: true, refusal: null };
            if (tool === "mark_session_request") return { marked: true };
            return {};
        },
    };
}

const claims = (backlog) => backlog.calls.filter((c) => c.tool === "claim_session_request");

// ── The limits hold starts ─────────────────────────────────────────────────────────────────

test("the kill switch holds every request: nothing is claimed and nothing starts", async () => {
    const host = fakeSessionHost();
    const backlog = fakeBacklog();
    const limits = limitsFrom({ checkIn: checkIn({ killSwitch: true }) });
    const outcome = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits });
    assert.equal(outcome.outcome, "held");
    assert.equal(outcome.hold, "kill-switch");
    assert.equal(outcome.all, true, "the kill switch holds the rest of the queue too");
    assert.equal(claims(backlog).length, 0);
    assert.equal(host.calls.filter((c) => c.operation === "start").length, 0);
});

test("the kill switch read from list_session_requests holds as well as the check-in's", () => {
    const limits = limitsFrom({ checkIn: checkIn(), listed: { killSwitch: true, pausedRepositories: [] } });
    assert.equal(holdOf(request("r1"), limits)?.hold, "kill-switch");
});

test("a spent daily budget holds every request and the rest of the queue", async () => {
    const host = fakeSessionHost();
    const backlog = fakeBacklog();
    const limits = limitsFrom({ checkIn: checkIn({ reached: true }) });
    const outcome = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits });
    assert.equal(outcome.hold, "budget");
    assert.equal(outcome.all, true);
    assert.match(outcome.reason, /1,000,000 tokens of 1,000,000 tokens/);
    assert.equal(host.calls.filter((c) => c.operation === "start").length, 0);
});

test("an entry past its cap is held alone; another entry of the same repository starts", async () => {
    const host = fakeSessionHost();
    const backlog = fakeBacklog();
    const limits = limitsFrom({ checkIn: checkIn({ atCap: [ENTRY] }) });
    const capped = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits });
    const other = await dispatchWithinLimits(request("r2", { entryId: OTHER_ENTRY }), { backlog, host, dispatcher: "d", title: "t", limits });
    assert.equal(capped.hold, "cap");
    assert.equal(capped.all, false, "a cap holds that request alone");
    assert.equal(other.outcome, "started");
    assert.deepEqual(claims(backlog).map((c) => c.args.id), ["r2"]);
});

test("a plan request is never held by an entry's cap", () => {
    const limits = limitsFrom({ checkIn: checkIn({ atCap: [ENTRY] }) });
    assert.equal(holdOf(request("r1", { kind: "plan" }), limits), null);
});

test("a paused repository's requests are held; another repository's start", async () => {
    const host = fakeSessionHost();
    const backlog = fakeBacklog();
    const limits = limitsFrom({ checkIn: checkIn({ paused: ["JSdotNet/Backlog"] }) });
    const paused = await dispatchWithinLimits(request("r1", { repository: "jsdotnet/backlog" }), { backlog, host, dispatcher: "d", title: "t", limits });
    const other = await dispatchWithinLimits(request("r2", { repository: "JSdotNet/Other" }), { backlog, host, dispatcher: "d", title: "t", limits });
    assert.equal(paused.hold, "paused", "repositories compare without regard to case");
    assert.equal(paused.all, false);
    assert.match(paused.reason, /paused after 3 failed sessions in a row; only the person resumes it/);
    assert.equal(other.outcome, "started");
});

test("the holds come in the app's order: kill switch, paused, budget, cap", () => {
    const all = limitsFrom({ checkIn: checkIn({ killSwitch: true, reached: true, paused: ["JSdotNet/Backlog"], atCap: [ENTRY] }) });
    assert.equal(holdOf(request("r"), all).hold, "kill-switch");
    assert.equal(holdOf(request("r"), { ...all, killSwitch: false }).hold, "paused");
    assert.equal(holdOf(request("r"), { ...all, killSwitch: false, paused: [] }).hold, "budget");
    assert.equal(holdOf(request("r"), { ...all, killSwitch: false, paused: [], budget: { ...all.budget, reached: false } }).hold, "cap");
});

test("with no limits read, nothing is held", async () => {
    const host = fakeSessionHost();
    const outcome = await dispatchWithinLimits(request("r1"), { backlog: fakeBacklog(), host, dispatcher: "d", title: "t", limits: limitsFrom({}) });
    assert.equal(outcome.outcome, "started");
});

test("a fixer is held by the kill switch, the budget and its repository's pause, never by a cap", async () => {
    const host = fakeSessionHost();
    const fixer = { repository: "JSdotNet/Backlog", number: 42, brief: "fix it", title: "Fix #42" };
    for (const [limits, hold] of [
        [limitsFrom({ checkIn: checkIn({ killSwitch: true }) }), "kill-switch"],
        [limitsFrom({ checkIn: checkIn({ reached: true }) }), "budget"],
        [limitsFrom({ checkIn: checkIn({ paused: ["JSdotNet/Backlog"] }) }), "paused"],
    ]) {
        const outcome = await startFixerWithinLimits(fixer, { host, folder: "D:/Repos/Backlog", limits });
        assert.equal(outcome.outcome, "held");
        assert.equal(outcome.hold, hold);
    }
    assert.equal(fixerHoldOf("JSdotNet/Backlog", limitsFrom({ checkIn: checkIn({ atCap: [ENTRY] }) })), null);
    assert.equal(host.calls.filter((c) => c.operation === "start").length, 0);
    const started = await startFixerWithinLimits(fixer, { host, folder: "D:/Repos/Backlog", limits: limitsFrom({ checkIn: checkIn() }) });
    assert.equal(started.outcome, "started");
});

test("the kill switch stops deliveries", () => {
    assert.equal(mayDeliver(limitsFrom({ checkIn: checkIn({ killSwitch: true }) })), false);
    assert.equal(mayDeliver(limitsFrom({ checkIn: checkIn() })), true);
    assert.equal(mayDeliver(null), true);
});

// ── A failed session is recorded against its repository ────────────────────────────────────

test("a dispatched session is reported against its request and recorded with its repository", async () => {
    const host = fakeSessionHost();
    const backlog = fakeBacklog();
    const records = memoryRecords();
    const record = (transcriptId, r) => records.put({ transcriptId, requestId: r.id, repository: r.repository });
    const outcome = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits: limitsFrom({ checkIn: checkIn() }), record });
    assert.equal(outcome.outcome, "started");
    const mark = backlog.calls.find((c) => c.tool === "mark_session_request");
    assert.deepEqual(mark.args, { id: "r1", outcome: "started", sessionId: outcome.sessionId, dispatcher: "d" }, "Backlog's failure count reads the session a request reports");
    assert.deepEqual(records.all(), [{ transcriptId: outcome.sessionId, requestId: "r1", repository: "JSdotNet/Backlog" }]);
});

test("a held request records nothing", async () => {
    const records = memoryRecords();
    await dispatchWithinLimits(request("r1"), {
        backlog: fakeBacklog(),
        host: fakeSessionHost(),
        dispatcher: "d",
        title: "t",
        limits: limitsFrom({ checkIn: checkIn({ killSwitch: true }) }),
        record: (transcriptId, r) => records.put({ transcriptId, requestId: r.id, repository: r.repository }),
    });
    assert.deepEqual(records.all(), []);
});

test("the sessions it dispatched read as running, then ended once the host has them gone; three ended in a row are named per repository", async () => {
    const host = fakeSessionHost();
    const backlog = fakeBacklog();
    const records = memoryRecords();
    const record = (transcriptId, r) => records.put({ transcriptId, requestId: r.id, repository: r.repository, startedAt: records.all().length });
    const limits = limitsFrom({ checkIn: checkIn() });
    const started = [];
    for (const id of ["r1", "r2", "r3"]) started.push(await dispatchWithinLimits(request(id), { backlog, host, dispatcher: "d", title: id, limits, record }));
    await dispatchWithinLimits(request("o1", { repository: "JSdotNet/Other" }), { backlog, host, dispatcher: "d", title: "o1", limits, record });
    assert.deepEqual((await dispatchedSessions({ host, records })).map((s) => s.state), ["running", "running", "running", "running"]);
    for (const s of started) host.gone(s.sessionId);
    const sessions = await dispatchedSessions({ host, records });
    assert.deepEqual(
        endedByRepository(sessions).map(({ repository, endedInRow, running }) => ({ repository, endedInRow, running })),
        [
            { repository: "JSdotNet/Other", endedInRow: 0, running: 1 },
            { repository: "JSdotNet/Backlog", endedInRow: 3, running: 0 },
        ],
    );
});

test("a session still running ends the row of ended ones behind it", () => {
    const at = (startedAt, state) => ({ transcriptId: `s${startedAt}`, requestId: `r${startedAt}`, repository: "JSdotNet/Backlog", state, startedAt });
    const [row] = endedByRepository([at(1, "ended"), at(2, "ended"), at(3, "running"), at(4, "ended")]);
    assert.equal(row.endedInRow, 1, "only the ones after the newest running session count");
});

test("a fixer, which no request covers, is left out of the dispatched sessions", async () => {
    const host = fakeSessionHost({ sessions: [{ id: "fix-1", name: "Fix #42", state: "working" }] });
    const records = memoryRecords([{ transcriptId: "fix-1", requestId: null, title: "Fix #42" }]);
    assert.deepEqual(await dispatchedSessions({ host, records }), []);
});

// ── A question a project manager passes up is routed ───────────────────────────────────────

test("a question's subject is what it names, else what its words cross", () => {
    assert.equal(aboutOf({ about: "budget", question: "anything" }), "budget");
    assert.equal(aboutOf({ question: "Can this repository be resumed after the failures?" }), "paused");
    assert.equal(aboutOf({ question: "This entry hit its per-item cap; retry?" }), "cap");
    assert.equal(aboutOf({ question: "How many tokens are left today?" }), "budget");
    assert.equal(aboutOf({ question: "Is there capacity to start another session?" }), "capacity");
    assert.equal(aboutOf({ question: "Which colour should the button be?" }), null);
});

test("a budget question is answered from Backlog's figures to the project manager", () => {
    const left = routeQuestion({ id: "q1", repository: "JSdotNet/Backlog", about: "budget", question: "Budget?" }, { limits: limitsFrom({ checkIn: checkIn() }) });
    assert.deepEqual(left, { to: "project-manager", about: "budget", answer: "Today's budget has 750,000 tokens left of 1,000,000 tokens." });
    const spent = routeQuestion({ id: "q1", repository: "JSdotNet/Backlog", about: "budget", question: "Budget?" }, { limits: limitsFrom({ checkIn: checkIn({ reached: true }) }) });
    assert.equal(spent.to, "project-manager");
    assert.match(spent.answer, /nothing starts until tomorrow \(UTC\)/);
});

test("a paused repository and an entry past its cap go to the person: what to do is theirs", () => {
    const limits = limitsFrom({ checkIn: checkIn({ paused: ["JSdotNet/Backlog"], atCap: [ENTRY] }) });
    const paused = routeQuestion({ id: "q", repository: "JSdotNet/Backlog", question: "Can we resume?" }, { limits });
    const capped = routeQuestion({ id: "q", repository: "JSdotNet/Other", entryId: ENTRY, about: "cap", question: "Go on?" }, { limits });
    assert.equal(paused.to, "person");
    assert.match(paused.reason, /only the person resumes it/);
    assert.equal(capped.to, "person");
    assert.match(capped.reason, /per-item cap of 300,000 tokens/);
    const notPaused = routeQuestion({ id: "q", repository: "JSdotNet/Other", question: "Are we paused?" }, { limits });
    assert.deepEqual(notPaused, { to: "project-manager", about: "paused", answer: "JSdotNet/Other is not paused: its requests start as room allows." });
});

test("a capacity question is answered from the check-in's capacity", () => {
    const route = routeQuestion({ id: "q", repository: "r", about: "capacity", question: "Room?" }, { limits: limitsFrom({ checkIn: checkIn() }), capacity: { hasRoom: false, heldBy: ["cpu"] } });
    assert.equal(route.to, "project-manager");
    assert.match(route.answer, /cpu holds new sessions/);
});

test("anything Backlog's limits do not settle, and the kill switch itself, go to the person", () => {
    const limits = limitsFrom({ checkIn: checkIn() });
    assert.equal(routeQuestion({ id: "q", repository: "r", question: "Should I use Postgres?" }, { limits }).to, "person");
    assert.equal(routeQuestion({ id: "q", repository: "r", about: "kill-switch", question: "Clear it?" }, { limits }).to, "person");
});

test("the inbox is routed in place, once, and not at all while the kill switch is on", () => {
    const inbox = memoryInbox([
        { id: "q1", repository: "JSdotNet/Backlog", about: "budget", question: "Budget?" },
        { id: "q2", repository: "JSdotNet/Backlog", question: "Which colour?" },
    ]);
    const stopped = routeInbox({ inbox, limits: limitsFrom({ checkIn: checkIn({ killSwitch: true }) }) });
    assert.deepEqual(stopped, { stopped: true, routed: [] });
    assert.ok(inbox.all().every((q) => !q.routed));
    const first = routeInbox({ inbox, limits: limitsFrom({ checkIn: checkIn() }), now: () => "2026-12-04T09:00:00Z" });
    assert.deepEqual(first.routed, [
        { id: "q1", repository: "JSdotNet/Backlog", to: "project-manager", about: "budget" },
        { id: "q2", repository: "JSdotNet/Backlog", to: "person", about: null },
    ]);
    assert.equal(inbox.all()[0].routed.routedAt, "2026-12-04T09:00:00Z");
    assert.deepEqual(routeInbox({ inbox, limits: limitsFrom({ checkIn: checkIn() }) }).routed, [], "a routed question is not routed again");
});

test("routing never sends to a session: the project manager steers its own", async () => {
    const host = fakeSessionHost({ sessions: [{ id: "s1", name: "x", state: "waiting" }] });
    routeInbox({ inbox: memoryInbox([{ id: "q1", repository: "r", sessionId: "s1", about: "budget", question: "?" }]), limits: limitsFrom({ checkIn: checkIn() }) });
    assert.deepEqual(host.calls, []);
});

// ── One short report per tick ──────────────────────────────────────────────────────────────

test("the tick report says the limits and what each step did, in a few lines", () => {
    const report = tickReport({
        at: "09:00 UTC",
        limits: limitsFrom({ checkIn: checkIn({ paused: ["JSdotNet/Other"] }) }),
        dispatched: [
            { id: "r1", outcome: "started" },
            { id: "r2", outcome: "held", hold: "cap" },
        ],
        delivered: [{ id: "d1", outcome: "delivered" }],
        mended: [{ outcome: "started" }],
        routed: [{ to: "project-manager" }, { to: "person" }],
        sessions: [{ repository: "JSdotNet/Other", state: "ended", startedAt: 1 }],
    });
    assert.equal(
        report,
        [
            "Orchestrator 09:00 UTC — budget 250,000 tokens of 1,000,000 tokens; paused: JSdotNet/Other",
            "Queue: started 1; held 1 (cap)",
            "Answers: delivered 1, released 0",
            "Fixers: started 1",
            "Questions: 1 answered from Backlog's limits, 1 to the person",
            "Ended: JSdotNet/Other 1",
        ].join("\n"),
    );
});

test("a started session's account and why it was chosen show in the dispatch answer and the tick report", () => {
    const records = memoryRecords([{ transcriptId: "s1", account: "Work", accountReason: "repository JSdotNet/Backlog" }]);
    assert.deepEqual(withStartAccount({ id: "r1", outcome: "started", sessionId: "s1" }, records), { id: "r1", outcome: "started", sessionId: "s1", account: "Work", accountReason: "repository JSdotNet/Backlog" });
    assert.deepEqual(withStartAccount({ id: "r2", outcome: "held" }, records), { id: "r2", outcome: "held" });
    const report = tickReport({
        limits: limitsFrom({ checkIn: checkIn() }),
        dispatched: [
            { id: "r1", outcome: "started", account: "Work", accountReason: "repository JSdotNet/Backlog" },
            { id: "r3", outcome: "started", account: "Work", accountReason: "repository JSdotNet/Backlog" },
        ],
        mended: [{ outcome: "started", account: "Default", accountReason: "no account set" }],
    });
    assert.match(report, /\nAccounts: Work 2 \(repository JSdotNet\/Backlog\), Default 1 \(no account set\)$/);
});

test("a quiet tick reports one line, and the kill switch says so", () => {
    assert.equal(tickReport({ limits: limitsFrom({ checkIn: checkIn() }) }).split("\n").length, 1);
    assert.match(tickReport({ limits: limitsFrom({ checkIn: checkIn({ killSwitch: true }) }) }), /KILL SWITCH ON/);
});

test("SKILL.md runs each rule: the limits file, route, report, and the kill switch's stop", () => {
    for (const phrase of ["--limits", "herdr-call.mjs route", "herdr-call.mjs report", "orchestrator-inbox", "kill switch", "budget", "cap", "paused"]) {
        assert.ok(SKILL.includes(phrase), `SKILL.md never names ${phrase}`);
    }
});

// ── Clean up after merged or closed work ───────────────────────────────────────────────────

// Four sessions started here, as the record holds them: one merged and ended, one closed and ended
// with uncommitted changes, one merged but still running, one ended with its pull request open.
async function cleanupScene() {
    const host = fakeSessionHost();
    const ids = [];
    for (const title of ["merged", "closed", "running", "open"]) ids.push(await host.sessionId(await host.start({ cwd: "D:/Repos/Backlog", brief: "b", title })));
    const records = memoryRecords(ids.map((id, i) => ({ transcriptId: id, requestId: `r${i}`, title: ["merged", "closed", "running", "open"][i], cwd: "D:/Repos/Backlog", folder: `D:/worktrees/herdr/Backlog/w-${i}`, repository: "JSdotNet/Backlog" })));
    host.gone(ids[0]);
    host.gone(ids[1]);
    host.gone(ids[3]);
    host.dirty.add(ids[1]);
    const states = { 0: "MERGED", 1: "CLOSED", 2: "MERGED", 3: "OPEN" };
    const asked = [];
    const pullRequestOf = async (record) => {
        asked.push(record.title);
        const i = ids.indexOf(record.transcriptId);
        return { number: 100 + i, state: states[i] };
    };
    return { host, ids, records, pullRequestOf, asked };
}

test("Clean up takes each session whose tab ended and whose pull request merged or closed, and no other", async () => {
    const { host, ids, records, pullRequestOf, asked } = await cleanupScene();
    const { stopped, outcomes } = await cleanUpEnded({ host, records, pullRequestOf });
    assert.equal(stopped, false);
    assert.deepEqual(asked, ["merged", "closed", "open"], "a running session's pull request is not even looked up");
    assert.deepEqual(outcomes.map((o) => [o.title, o.pr.state, o.outcome, o.reason ?? null]), [
        ["merged", "MERGED", "cleaned", null],
        ["closed", "CLOSED", "skipped", "uncommitted changes"],
    ]);
    assert.deepEqual(host.calls.filter((c) => c.operation === "cleanUp").map((c) => c.args.id), [ids[0], ids[1]]);
});

test("a session already cleaned up, or with no pull request, is passed over in silence", async () => {
    const { host, records, pullRequestOf, ids } = await cleanupScene();
    records.put({ transcriptId: ids[0], cleanedAt: 1 });
    const none = async (record) => (record.transcriptId === ids[1] ? null : pullRequestOf(record));
    const { outcomes } = await cleanUpEnded({ host, records, pullRequestOf: none });
    assert.deepEqual(outcomes, []);
});

test("the kill switch holds Clean up, and a host without it cleans nothing", async () => {
    const { host, records, pullRequestOf } = await cleanupScene();
    assert.deepEqual(await cleanUpEnded({ host, records, pullRequestOf, limits: limitsFrom({ checkIn: checkIn({ killSwitch: true }) }) }), { stopped: true, outcomes: [] });
    assert.ok(!host.calls.some((c) => c.operation === "cleanUp"));
    const { cleanUp, ...withoutCleanUp } = host;
    void cleanUp;
    assert.deepEqual(await cleanUpEnded({ host: withoutCleanUp, records, pullRequestOf }), { stopped: false, outcomes: [] });
});

test("a pull request lookup that fails is said for that session, and the rest go on", async () => {
    const { host, records, ids, pullRequestOf } = await cleanupScene();
    const flaky = async (record) => {
        if (record.transcriptId === ids[0]) throw new Error("gh pr list: HTTP 502");
        return pullRequestOf(record);
    };
    const { outcomes } = await cleanUpEnded({ host, records, pullRequestOf: flaky });
    assert.deepEqual(outcomes.map((o) => [o.title, o.outcome]), [["merged", "error"], ["closed", "skipped"]]);
});

test("the tick report says what was cleaned up and names each worktree skipped and why", () => {
    const cleaned = [
        { outcome: "cleaned", folder: "D:/worktrees/herdr/Backlog/a-1", removed: { projects: 1, containers: 3, volumes: 2, networks: 1, worktree: true, tab: true } },
        { outcome: "skipped", folder: "D:/worktrees/herdr/Backlog/b-2", reason: "uncommitted changes" },
    ];
    assert.equal(cleanupLine(cleaned), "Clean up: removed 1 (1 compose projects, 3 containers, 2 volumes, 1 networks); skipped 1: b-2 (uncommitted changes)");
    assert.equal(cleanupLine([]), null);
    const report = tickReport({ limits: limitsFrom({ checkIn: checkIn() }), cleaned });
    assert.match(report, /\nClean up: removed 1 .*skipped 1: b-2 \(uncommitted changes\)$/);
    assert.doesNotMatch(tickReport({ limits: limitsFrom({ checkIn: checkIn() }) }), /Clean up/);
});
