// The orchestrator's rules over Backlog's limits (skills/orchestrator/assets/orchestrator-logic.mjs,
// local ADR 0094 §15, §17 and §20), each driven against backlog-tools' fake session host and a stand-in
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
    backlogHoldOf,
    behindPullRequests,
    withBehindBy,
    branchFixerFor,
    budgetForecast,
    DEFAULTS,
    dispatchedSessions,
    dispatchWithinLimits,
    endedByRepository,
    fixerHoldOf,
    holdOf,
    holdsAll,
    ideCapNeedsSpend,
    idleOf,
    idleTitle,
    inMergeOrder,
    isUpdater,
    limitsFrom,
    managersCheckedIn,
    NOTIFICATION_TITLE_MAX,
    mayDeliver,
    memoryInbox,
    mendMax,
    planHoldOf,
    planLoad,
    quotaOf,
    quotasOf,
    quotasPath,
    readQuotas,
    recordWatchedPullRequests,
    redBranchOf,
    reportedMergeOrder,
    resetOf,
    RESUME_MESSAGE,
    resumeDecision,
    roomLeft,
    routeInbox,
    routeQuestion,
    startBranchFixer,
    startFixerWithinLimits,
    startsThisTick,
    startUpdater,
    stoppedBy,
    tickReport,
    updatersFor,
    updatersWorking,
    usageLimitOf,
    withStartAccount,
} from "../skills/orchestrator/assets/orchestrator-logic.mjs";
import { fakeSessionHost } from "../../backlog-tools/resources/dispatch/assets/fake-session-host.mjs";
import { skipReason } from "../skills/orchestrator/assets/mend-logic.mjs";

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
    assert.deepEqual(left, { to: "project-manager", about: "budget", answer: "Today's budget has 750,000 tokens left of Backlog's 1,000,000 tokens." });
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

test("the tick report names how many starts, holds, answers and questions each repository had", () => {
    const report = tickReport({
        limits: limitsFrom({ checkIn: checkIn() }),
        dispatched: [
            { id: "r1", outcome: "started", repository: "JSdotNet/Backlog" },
            { id: "r2", outcome: "started", repository: "JSdotNet/Backlog" },
            { id: "r3", outcome: "started", repository: "JSdotNet/Other" },
            { id: "r4", outcome: "held", hold: "cap", repository: "JSdotNet/Other" },
        ],
        delivered: [{ id: "d1", outcome: "delivered", repository: "JSdotNet/Backlog" }, { id: "d2", outcome: "released", repository: null }],
        routed: [{ to: "person", repository: "JSdotNet/Other" }],
    });
    assert.match(report, /\nQueue: started 3 \(JSdotNet\/Backlog 2, JSdotNet\/Other 1\); held 1 \(cap; JSdotNet\/Other 1\)\n/);
    assert.match(report, /\nAnswers: delivered 1, released 1 \(JSdotNet\/Backlog 1\)\n/);
    assert.match(report, /\nQuestions: 0 answered from Backlog's limits, 1 to the person \(JSdotNet\/Other 1\)$/);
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

// ── The orchestrator releases nothing (ADR 0094 §15 and §16) ─────────────────────────────────────

test("the orchestrator has no Clean up: no cleanup command, no clean-up line in its report", () => {
    const call = fs.readFileSync(path.join(HERE, "..", "skills", "orchestrator", "assets", "herdr-call.mjs"), "utf8");
    assert.doesNotMatch(call, /case "cleanup"|cleanUpEnded|herdr-call\.mjs cleanup/);
    assert.doesNotMatch(tickReport({ limits: limitsFrom({ checkIn: checkIn() }), cleaned: [{ outcome: "cleaned", folder: "D:/w/a" }] }), /Clean up/);
});

// ── Plans, and a plan's children counted toward sessions (ADR 0094 §18) ─────────────────────

test("the defaults are ten sessions, two plans and thirty idle minutes", () => {
    assert.deepEqual({ ...DEFAULTS }, { sessions: 10, plans: 2, idleMinutes: 30 });
});

test("a plan request waits while the plans limit is reached; an entry request still starts", async () => {
    const plan = request("p1", { kind: "plan", entryId: null });
    assert.equal(planHoldOf(plan, { plans: 2, running: 1 }), null);
    assert.equal(planHoldOf(plan, { plans: 2, running: 2 }).hold, "plans");
    assert.equal(planHoldOf(request("r1"), { plans: 0, running: 5 }), null);

    const backlog = fakeBacklog();
    const host = fakeSessionHost();
    const held = await dispatchWithinLimits(plan, { backlog, host, dispatcher: "d", title: "+plan", limits: null, plans: { plans: 2, running: 2 } });
    assert.equal(held.outcome, "held");
    assert.equal(held.hold, "plans");
    assert.equal(held.all, false);
    assert.equal(claims(backlog).length, 0);
    const started = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "x", limits: null, plans: { plans: 2, running: 2 } });
    assert.equal(started.outcome, "started");
});

test("planLoad counts the plan sessions still running and their working children, never another tab's", () => {
    const records = memoryRecords([
        { transcriptId: "p1", kind: "plan", terminal: "t1", startedAt: 0 },
        { transcriptId: "p2", kind: "plan", terminal: "t2", startedAt: 0 },
        { transcriptId: "e1", kind: "entry", terminal: "t3", startedAt: 0 },
    ]);
    const rows = [
        { address: "t1", state: "live", agent: "claude-code", status: "working" },
        { address: "t2", state: "finished", agent: "claude-code" },
        { address: "t3", state: "live", agent: "claude-code", status: "working" },
        { address: "c1", parent: "t1", state: "live", agent: "claude-code", status: "working" },
        { address: "c2", parent: "t1", state: "live", agent: "claude-code", status: "idle" },
        { address: "c3", parent: "t1", state: "finished", agent: "claude-code" },
        { address: "c4", parent: "t2", state: "live", agent: "claude-code", status: "working" },
        { address: "c5", parent: "t3", state: "live", agent: "claude-code", status: "working" },
    ];
    assert.deepEqual(planLoad({ records, rows, now: 1 }), { plans: 1, children: 1 });
});

test("planLoad counts a resumed plan's working children, those started under a terminal it left too", () => {
    const rows = [
        { address: "t1", state: "live", agent: "pwsh.exe", cwd: "D:\\w\\plan" },
        { address: "t5", state: "live", agent: "pwsh.exe", cwd: "D:\\w\\plan" },
        { address: "t9", state: "live", agent: "claude-code", status: "working", cwd: "D:\\w\\plan" },
        { address: "c1", parent: "t1", state: "live", agent: "claude-code", status: "working" },
        { address: "c5", parent: "t5", state: "live", agent: "claude-code", status: "working" },
        { address: "c9", parent: "t9", state: "live", agent: "claude-code", status: "working" },
        { address: "c8", parent: "t8", state: "live", agent: "claude-code", status: "working" },
    ];
    const plan = { transcriptId: "p1", kind: "plan", folder: "D:/w/plan", previousTerminal: "t5", formerTerminals: ["t1", "t5"], startedAt: 0 };
    assert.deepEqual(planLoad({ records: memoryRecords([{ ...plan, terminal: "t9" }]), rows, now: 1 }), { plans: 1, children: 3 });
    assert.deepEqual(planLoad({ records: memoryRecords([{ ...plan, terminal: null }]), rows, now: 1 }), { plans: 1, children: 3 }, "resumed this tick, its new terminal not recorded yet");
    const beside = [{ address: "t30", state: "live", agent: "pwsh.exe", cwd: "D:\\w\\plan" }, ...rows];
    assert.deepEqual(planLoad({ records: memoryRecords([{ ...plan, terminal: null }]), rows: beside, now: 200_000 }), { plans: 1, children: 3 }, "nor recordable, a shell of the person's beside it");
});

// ── The room left is code, not prose (ADR 0094 §18) ─────────────────────────────────────────

test("mend starts at most two fixers a tick by default, within the room left; a given max only lowers that", () => {
    assert.equal(mendMax(10), 2, "the default is two, not the whole room");
    assert.equal(mendMax(1), 1, "never past the room left");
    assert.equal(mendMax(0), 0);
    assert.equal(mendMax(10, "1"), 1, "a given max lowers it");
    assert.equal(mendMax(10, "5"), 2, "a given max never raises it");
    assert.equal(mendMax(1, "5"), 1);
    const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "orchestrator", "assets", "herdr-call.mjs"), "utf8");
    const mend = source.slice(source.indexOf('case "mend":'), source.indexOf('case "route":'));
    assert.match(mend, /mendMax\(/, "the mend's max is mendMax's");
});

test("roomLeft subtracts a plan's working children from sessions, down to zero and never below", () => {
    assert.equal(roomLeft({ sessions: 10, working: 3, fixers: 1, children: 0 }), 6, "no children: sessions less working and fixers");
    assert.equal(roomLeft({ sessions: 10, working: 3, fixers: 1, children: 4 }), 2, "children count toward sessions");
    assert.equal(roomLeft({ sessions: 10, working: 3, fixers: 1, children: 6 }), 0, "children fill the room down to zero");
    assert.equal(roomLeft({ sessions: 10, working: 3, fixers: 1, children: 9 }), 0, "never below zero");
    assert.equal(roomLeft({ working: 0 }), DEFAULTS.sessions, "sessions defaults to the orchestrator's");
});

test("roomLeft takes the check-in's working sessions and the starts since it, and holds on hasRoom: false", () => {
    const capacity = { hasRoom: true, workingSessions: 4 };
    assert.equal(roomLeft({ sessions: 10, capacity, working: 99, fixers: 1, children: 2, startsSince: 1 }), 2, "the app's figure, not the host's, plus this tick's starts");
    assert.equal(roomLeft({ sessions: 10, capacity: { hasRoom: false, workingSessions: 0 }, children: 0 }), 0);
    assert.equal(roomLeft({ sessions: 10, capacity: { hasRoom: true }, working: 5, children: 1 }), 4, "no workingSessions: the host's count");
});

test("startsThisTick counts the dispatches and resumes the tick log holds, never a fixer", () => {
    const log = [
        { command: "dispatch", result: { id: "a", outcome: "started" } },
        { command: "dispatch", result: { id: "b", outcome: "held" } },
        { command: "dispatch", result: { id: "c", outcome: "unreported" } },
        { command: "resume", result: { outcomes: [{ outcome: "relaunched" }, { outcome: "wait" }, { outcome: "sent" }] } },
        { command: "mend", result: { outcomes: [{ outcome: "started" }] } },
        { command: "red", result: { outcome: "started" } },
    ];
    assert.equal(startsThisTick(log), 4);
    assert.equal(startsThisTick([]), 0);
});

test("SKILL.md takes the room left from herdr-call.mjs, never works it out", () => {
    assert.ok(SKILL.includes("herdr-call.mjs --sessions <sessions> room"), "SKILL.md never names the room command");
    assert.ok(!/\*\*Room left\*\*: `sessions` minus/.test(SKILL), "SKILL.md still works the room out in prose");
    for (const step of ["red <folder>", "resume", "mend <folder>"]) assert.ok(!SKILL.includes(`${step} <room left>`), `SKILL.md still passes ${step} a room it worked out`);
});

// ── A red default branch comes first (ADR 0094 §15) ──────────────────────────────────────────

test("a default branch is red when a check settled red and none still runs", () => {
    const failed = { status: "completed", conclusion: "failure" };
    const passed = { status: "completed", conclusion: "success" };
    assert.equal(redBranchOf({ repository: "o/r", branch: "main", head: "abcdef123", checks: [passed, failed] }).red, true);
    assert.equal(redBranchOf({ repository: "o/r", branch: "main", head: "abcdef123", checks: [failed, { status: "in_progress", conclusion: null }] }).red, false);
    assert.equal(redBranchOf({ repository: "o/r", branch: "main", head: "abcdef123", checks: [passed, { state: "success" }] }).red, false);
    assert.equal(redBranchOf({ repository: "o/r", branch: "main", head: "abcdef123", checks: [{ state: "failure" }] }).red, true);
    assert.equal(redBranchOf({ repository: "o/r", branch: "main", head: "abcdef123", checks: [] }).head, "abcdef1");
});

test("a red default branch holds every new start of its repository, fixers included; other repositories start", () => {
    const limits = limitsFrom({ checkIn: checkIn(), red: [{ repository: "JSdotNet/Backlog", branch: "main", head: "abc1234", red: true }, { repository: "JSdotNet/Green", red: false }] });
    assert.equal(holdOf(request("r1"), limits).hold, "red-branch");
    assert.equal(holdOf(request("r2", { kind: "plan", entryId: null }), limits).hold, "red-branch");
    assert.equal(fixerHoldOf("JSdotNet/Backlog", limits).hold, "red-branch");
    assert.equal(holdOf(request("r3", { repository: "JSdotNet/Green" }), limits), null);
    // Backlog's own holds still come first, and never hold the branch's own fixer for its redness.
    assert.equal(backlogHoldOf("JSdotNet/Backlog", limits), null);
    assert.equal(holdOf(request("r1"), limitsFrom({ checkIn: checkIn({ reached: true }), red: [{ repository: "JSdotNet/Backlog", red: true }] })).hold, "budget");
});

test("a red branch without checks-in still holds: the red reading alone makes limits", () => {
    const limits = limitsFrom({ red: [{ repository: "o/r", branch: "main", red: true }] });
    assert.equal(holdOf(request("r1", { repository: "o/r" }), limits).hold, "red-branch");
});

test("the red branch's fixer starts on a fixed brief, once a commit, and gives up after two", async () => {
    const red = redBranchOf({ repository: "o/r", branch: "main", head: "abcdef123", checks: [{ status: "completed", conclusion: "failure" }] });
    const fixer = branchFixerFor(red, []);
    assert.equal(fixer.title, "CI fix o/r@main abcdef1");
    assert.match(fixer.brief, /^The default branch main of o\/r fails its checks at commit abcdef1\./);
    assert.doesNotMatch(fixer.brief, /undefined/);
    assert.equal(branchFixerFor(red, [{ id: "s", name: fixer.title, archived: false }]).skip, "fixing");
    assert.equal(branchFixerFor(red, [{ id: "s", name: fixer.title, archived: true }, { id: "t", name: fixer.title, archived: true }]).skip, "gave-up");
    assert.equal(branchFixerFor({ ...red, red: false }, []), null);

    const host = fakeSessionHost();
    const started = await startBranchFixer(fixer, { host, folder: "D:/Repos/r", limits: limitsFrom({ checkIn: checkIn(), red: [red] }) });
    assert.equal(started.outcome, "started");
    const held = await startBranchFixer(fixer, { host: fakeSessionHost(), folder: "D:/Repos/r", limits: limitsFrom({ checkIn: checkIn({ killSwitch: true }) }) });
    assert.equal(held.outcome, "held");
    assert.equal(held.hold, "kill-switch");
});

// ── Pull requests a merge left behind (ADR 0094 §6) ────────────────────────────────────────

const open = (number, { base = "main", state = "BEHIND", mergeable = "MERGEABLE", fork = false, createdAt = `2026-12-${String(number).padStart(2, "0")}T00:00:00Z`, branch = `b${number}` } = {}) => ({
    number,
    isCrossRepository: fork,
    baseRefName: base,
    headRefName: branch,
    headRefOid: `head${number}abcdef`,
    mergeStateStatus: state,
    mergeable,
    createdAt,
});

test("a pull request a merge left behind is one on the default branch, the repository's own, behind it or in conflict", () => {
    const prs = [
        open(1),
        open(2, { state: "DIRTY", mergeable: "CONFLICTING" }),
        open(3, { state: "CLEAN" }),
        open(4, { fork: true }),
        open(5, { base: "plan/x" }),
        open(6, { state: "UNKNOWN", mergeable: "UNKNOWN" }),
        open(7, { state: "BLOCKED", mergeable: "CONFLICTING" }),
    ];
    assert.deepEqual(behindPullRequests(prs, "main").map((p) => [p.number, p.why]), [[1, "behind"], [2, "conflicting"], [7, "conflicting"]]);
    assert.equal(behindPullRequests(prs, "main")[0].head, "head1ab");
});

test("they are taken in the project manager's last merge order, the rest oldest first", () => {
    const prs = [open(9, { createdAt: "2026-12-01T00:00:00Z" }), open(3, { createdAt: "2026-12-05T00:00:00Z" }), open(5, { createdAt: "2026-12-03T00:00:00Z" }), open(7, { createdAt: "2026-12-02T00:00:00Z" })];
    assert.deepEqual(inMergeOrder(prs, null).map((p) => p.number), [9, 7, 5, 3], "none reported: oldest first");
    assert.deepEqual(inMergeOrder(prs, [5, 3]).map((p) => p.number), [5, 3, 9, 7], "reported first, the rest oldest first");
    assert.deepEqual(inMergeOrder(prs, [42, 3]).map((p) => p.number), [3, 9, 7, 5], "a number no longer open changes nothing");
    assert.deepEqual(inMergeOrder([{ number: 8 }, open(6, { createdAt: "2026-12-01T00:00:00Z" }), { number: 2 }], null).map((p) => p.number), [6, 2, 8], "no creation time: last, by number");
    assert.deepEqual(reportedMergeOrder({ repository: "O/R", at: "x", order: [5, 3] }, "o/r"), [5, 3]);
    assert.equal(reportedMergeOrder({ repository: "o/other", order: [5] }, "o/r"), null, "another repository's order is none");
    assert.equal(reportedMergeOrder({ repository: "o/r", order: [] }, "o/r"), null);
    assert.equal(reportedMergeOrder(null, "o/r"), null);
    assert.equal(reportedMergeOrder({ repository: "o/r", order: null }, "o/r"), null, "a digest with no verdict is none");
});

test("the mend reads the last merge order from Backlog's digest, never a file the project manager kept", () => {
    const call = fs.readFileSync(path.join(HERE, "..", "skills", "orchestrator", "assets", "herdr-call.mjs"), "utf8");
    assert.match(call, /backlog\.call\("list_digest", \{ repository, kind: "verdict", since \}\)/);
    assert.doesNotMatch(call, /merge-order/);
});

test("each one behind gets an update fixer on a fixed brief that runs update-pr-branch; watched, fixing and gave-up get none", () => {
    const prs = [open(1, { branch: "mine" }), open(2), open(3), open(4), open(5)];
    const sessions = [
        { id: "a", name: "Update o/r#3", archived: false },
        { id: "b", name: "Session on four", prNumber: 4, archived: false },
    ];
    const records = [
        { transcriptId: "x", repository: "o/r", kind: "fixer", pullRequest: 5, baseHead: "base123" },
        { transcriptId: "y", repository: "o/r", kind: "fixer", pullRequest: 5, baseHead: "base123" },
        { transcriptId: "z", repository: "o/r", kind: "fixer", pullRequest: 2, baseHead: "older00" },
    ];
    const fixers = updatersFor({ repository: "o/r", branch: "main", baseHead: "base1234567", pullRequests: prs, sessions, records, watched: new Set(["mine"]), order: null });
    assert.deepEqual(fixers.map((f) => [f.number, f.skip ?? "start"]), [[1, "watched"], [2, "start"], [3, "fixing"], [4, "watched"], [5, "gave-up"]]);
    const two = fixers[1];
    assert.equal(two.title, "Update o/r#2");
    assert.equal(two.baseHead, "base123");
    assert.ok(isUpdater(two.title));
    assert.ok(!isUpdater("Update the devbook"), "an entry titled Update is no fixer");
    assert.match(two.brief, /^Pull request o\/r#2 fell behind its base branch/);
    assert.match(two.brief, /delivery:update-pr-branch/);
    assert.match(two.brief, /stop at Personal Validation for the person/);
    assert.match(two.brief, /never merge/);
    assert.doesNotMatch(two.brief, /b2|undefined/, "the branch name never reaches the brief");
    const ciFixing = updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(6)], sessions: [{ id: "c", name: "CI fix o/r#6", archived: false }] });
    assert.equal(ciFixing[0].skip, "fixing", "a red pull request's fixer still open holds it: one session pushes to a branch at a time");
    assert.match(two.brief, /never check that branch out here/);
    const later = updatersFor({ repository: "o/r", branch: "main", baseHead: "newhead", pullRequests: [open(5)], sessions: [], records });
    assert.equal(later[0].skip, undefined, "a later merge gives it fixers again");
});

test("a session watches a behind pull request only in its own repository; a row that names none still holds it", () => {
    const skip = (repository) => updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: [{ id: "p", name: "4 - Some entry", prNumber: 2, archived: false, repository }] })[0].skip;
    assert.equal(skip("other/repo"), undefined, "other/repo#2 never holds o/r#2");
    assert.equal(skip("O/R"), "watched");
    assert.equal(skip(null), "watched");
});

test("a session parked at Personal Validation watches the pull request recorded against it, until its tab ends", () => {
    const parked = [{ id: "p", name: "4 - Some entry", prNumber: 2, archived: false }];
    assert.equal(updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: parked })[0].skip, "watched");
    const ended = [{ id: "p", name: "4 - Some entry", prNumber: 2, archived: true }];
    assert.equal(updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: ended })[0].skip, undefined, "its tab ended: the pull request may get a fixer");
    const updater = [{ id: "u", name: "Update o/r#2", prNumber: 2, archived: false }];
    assert.equal(updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: updater })[0].skip, "fixing", "an update fixer recording its pull request reads as fixing");
});

test("the mend records against each session it started, working or parked, the open pull request its worktree has checked out", async () => {
    const host = fakeSessionHost({ sessions: [
        { id: "a", name: "4 - Parked", state: "idle" },
        { id: "b", name: "5 - Switched", state: "working" },
        { id: "c", name: "6 - Ended", archived: true },
        { id: "d", name: "7 - Fork branch" },
        { id: "e", name: "8 - Other repository" },
        { id: "f", name: "The person's own" },
        { id: "g", name: "Update o/r#2" },
        { id: "h", name: "9 - Same as before" },
    ] });
    const records = memoryRecords([
        { transcriptId: "a", repository: "o/r", folder: "w/a" },
        { transcriptId: "b", repository: "o/r", folder: "w/b", watchedPullRequest: 3 },
        { transcriptId: "c", repository: "o/r", folder: "w/c" },
        { transcriptId: "d", repository: "o/r", folder: "w/d" },
        { transcriptId: "e", repository: "o/other", folder: "w/e" },
        { transcriptId: "g", repository: "o/r", folder: "w/g", kind: "fixer", pullRequest: 2 },
        { transcriptId: "h", repository: "o/r", folder: "w/h", watchedPullRequest: 7 },
    ]);
    const branches = { "w/a": "herdr/4", "w/b": "herdr/5-new", "w/c": "herdr/6", "w/d": "herdr/7", "w/e": "herdr/8", "w/g": "herdr/2", "w/h": "herdr/9" };
    const read = [];
    const branchOf = async (folder) => {
        read.push(folder);
        return branches[folder] ?? null;
    };
    const pullRequests = [
        { number: 2, isCrossRepository: false, headRefName: "herdr/4" },
        { number: 4, isCrossRepository: false, headRefName: "herdr/5-new" },
        { number: 5, isCrossRepository: false, headRefName: "herdr/6" },
        { number: 6, isCrossRepository: true, headRefName: "herdr/7" },
        { number: 8, isCrossRepository: false, headRefName: "herdr/8" },
        { number: 7, isCrossRepository: false, headRefName: "herdr/9" },
    ];
    const put = await recordWatchedPullRequests({ repository: "O/R", pullRequests, host, records, branchOf });
    assert.deepEqual(put, [{ transcriptId: "a", watchedPullRequest: 2 }, { transcriptId: "b", watchedPullRequest: 4 }], "a parked session is recorded, and one that switched to another open pull request is recorded again");
    assert.deepEqual(read, ["w/a", "w/b", "w/d", "w/h"], "another repository's session, an ended one and a fixer have no branch read");
    assert.equal(records.all().find((r) => r.transcriptId === "g").watchedPullRequest, undefined, "a fixer keeps its own pull request");
    const none = await recordWatchedPullRequests({ repository: "o/r", pullRequests: [], host, records, branchOf });
    assert.deepEqual(none, []);
    assert.equal(records.all().find((r) => r.transcriptId === "b").watchedPullRequest, 4, "on a branch with no open pull request, a session keeps what it watched");
});

test("the mend records the watched pull requests before it reads the sessions, and says a failed read as an error outcome", () => {
    const source = fs.readFileSync(path.join(HERE, "..", "skills", "orchestrator", "assets", "herdr-call.mjs"), "utf8");
    const mend = source.slice(source.indexOf('case "mend":'));
    assert.ok(mend.indexOf("watchPullRequests(folder)") >= 0 && mend.indexOf("watchPullRequests(folder)") < mend.indexOf("host.list()"), "the record comes before the mend lists the sessions");
    assert.match(mend, /watchFailure = \{ folder, outcome: "error", reason:/);
    assert.match(mend, /const outcomes = watchFailure \? \[watchFailure\] : \[\]/);
});

test("a bound session with two archived CI fixes is watched, and an open update fixer beside a bound session is fixing", () => {
    const watchedRows = [
        { id: "s", name: "4 - Some entry", prNumber: 2, archived: false },
        { id: "x", name: "CI fix o/r#2", archived: true },
        { id: "y", name: "CI fix o/r#2", archived: true },
    ];
    assert.equal(skipReason("o/r", 2, watchedRows), "watched");
    assert.equal(updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: watchedRows })[0].skip, "watched");
    const fixingRows = [{ id: "u", name: "Update o/r#2", archived: false }, { id: "s", name: "4 - Some entry", prNumber: 2, archived: false }];
    assert.equal(skipReason("o/r", 2, fixingRows), "fixing");
    assert.equal(updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: fixingRows })[0].skip, "fixing");
});

test("an update fixer is held by the fixers' limits, a red default branch included, and counts among the fixers", async () => {
    const [fixer] = updatersFor({ repository: "o/r", branch: "main", baseHead: "h", pullRequests: [open(2)], sessions: [] });
    const host = fakeSessionHost({ sessions: [{ id: "w", name: "4 - Some entry", state: "working" }] });
    const started = await startUpdater(fixer, { host, folder: "D:/Repos/r", limits: limitsFrom({ checkIn: checkIn() }) });
    assert.deepEqual([started.outcome, started.update, started.number], ["started", true, 2]);
    assert.equal(host.calls.find((c) => c.operation === "start").args.title, "Update o/r#2");
    assert.equal(await updatersWorking(host), 1, "the working update fixer counts; the entry session does not");
    for (const limits of [checkIn({ killSwitch: true }), checkIn({ reached: true }), checkIn({ paused: ["o/r"] })]) {
        const held = await startUpdater(fixer, { host: fakeSessionHost(), folder: "D:/Repos/r", limits: limitsFrom({ checkIn: limits }) });
        assert.equal(held.outcome, "held");
    }
    const red = redBranchOf({ repository: "o/r", branch: "main", head: "abc", checks: [{ status: "completed", conclusion: "failure" }] });
    const redHeld = await startUpdater(fixer, { host: fakeSessionHost(), folder: "D:/Repos/r", limits: limitsFrom({ checkIn: checkIn(), red: [red] }) });
    assert.equal(redHeld.hold, "red-branch");
});

test("the tick report says the update fixers apart from the red pull requests' fixers", () => {
    const report = tickReport({ mended: [{ outcome: "started" }, { outcome: "started", update: true }, { outcome: "no-room", update: true }, { outcome: "held", update: true }] });
    assert.match(report, /Fixers: started 1/);
    assert.match(report, /Behind after a merge: update fixers started 1, held 1, no room 1/);
});

test("SKILL.md runs the update fixers in mend: update-pr-branch, the merge order, counted as fixers", () => {
    for (const phrase of ["delivery:update-pr-branch", "Update <owner/name>#<number>", "merge order", "oldest first", "`fixers`", "to the person"]) {
        assert.ok(SKILL.includes(phrase), `SKILL.md never names ${phrase}`);
    }
});

// ── A session stopped on a usage limit resumes (ADR 0094 §15) ───────────────────────────────

const AT = Date.parse("2026-12-15T10:00:00Z");
const said = (text, { error = true, at = AT } = {}) => JSON.stringify({ type: "assistant", timestamp: new Date(at).toISOString(), isApiErrorMessage: error, message: { role: "assistant", content: [{ type: "text", text }] } });
const user = (at = AT) => JSON.stringify({ type: "user", timestamp: new Date(at).toISOString(), message: { role: "user", content: "go on" } });

test("a transcript ending on the usage-limit error is a stop; anything after it, or a plain answer, is not", () => {
    const limit = usageLimitOf([user(AT - 1000), said("Claude AI usage limit reached|1765810800"), JSON.stringify({ type: "system", subtype: "x" })]);
    assert.equal(limit.at, AT);
    assert.equal(limit.resetsAt, 1765810800 * 1000);
    assert.equal(usageLimitOf([said("Claude AI usage limit reached|1765810800"), user(AT + 1000)]), null);
    assert.equal(usageLimitOf([said("The usage limit reached a new high.", { error: false })]), null);
    assert.equal(usageLimitOf([said("API Error: 500 Internal Server Error")]), null);
    assert.ok(usageLimitOf([said("You've hit your limit · resets 3pm (UTC)")]));
    assert.equal(usageLimitOf(["not json", ""]), null);
});

test("the reset is read from the message: unix time, an hour in a named zone, a date, else five hours on", () => {
    assert.equal(resetOf("Claude AI usage limit reached|1765810800", AT), 1765810800000);
    assert.equal(resetOf("You've hit your limit · resets 3pm (UTC)", AT), Date.parse("2026-12-15T15:00:00Z"));
    assert.equal(resetOf("5-hour limit reached ∙ resets 9:30am (UTC)", AT), Date.parse("2026-12-16T09:30:00Z"));
    assert.equal(resetOf("You've hit your limit · resets 3pm (Europe/Amsterdam)", AT), Date.parse("2026-12-15T14:00:00Z"));
    assert.equal(resetOf("Weekly limit reached ∙ resets Dec 18, 2pm (UTC)", AT), Date.parse("2026-12-18T14:00:00Z"));
    assert.equal(resetOf("Claude usage limit reached.", AT), AT + 5 * 60 * 60 * 1000);
});

test("a stopped session waits for its reset, then is sent the fixed message while Claude runs, else relaunched", () => {
    const limit = { at: AT, resetsAt: AT + 60_000 };
    const record = { transcriptId: "s1", terminal: "t1", startedAt: 0 };
    const live = { address: "t1", state: "live", agent: "claude-code", status: "idle" };
    assert.equal(resumeDecision({ record, limit: null, row: live, now: AT }), null);
    assert.deepEqual(resumeDecision({ record, limit, row: live, now: AT }), { action: "wait", resetsAt: AT + 60_000 });
    assert.deepEqual(resumeDecision({ record, limit, row: live, now: AT + 60_000 }), { action: "send" });
    assert.deepEqual(resumeDecision({ record, limit, row: { ...live, state: "finished" }, now: AT + 60_000 }), { action: "relaunch" });
    assert.deepEqual(resumeDecision({ record, limit, row: null, now: AT + 60_000 }), { action: "relaunch" });
    assert.deepEqual(resumeDecision({ record: { ...record, resumedFrom: AT }, limit, row: null, now: AT + 60_000 }), { action: "done" });
    assert.doesNotMatch(RESUME_MESSAGE, /\$\{/);
});

test("a session stopped on a usage limit is no failed session: it neither counts as ended nor resets the count", async () => {
    const records = memoryRecords([
        { transcriptId: "a", requestId: "r1", repository: "o/r", startedAt: 1 },
        { transcriptId: "b", requestId: "r2", repository: "o/r", startedAt: 2, usageLimit: { at: 1, resetsAt: 2 } },
    ]);
    const sessions = await dispatchedSessions({ host: fakeSessionHost(), records });
    assert.equal(sessions.find((s) => s.transcriptId === "b").state, "limited");
    assert.deepEqual(endedByRepository(sessions), [{ repository: "o/r", endedInRow: 1, running: 0 }]);
});

test("a resume is held by Backlog's kill switch, budget and pause, like any start", () => {
    assert.equal(backlogHoldOf("o/r", limitsFrom({ checkIn: checkIn({ killSwitch: true }) })).hold, "kill-switch");
    assert.equal(backlogHoldOf("o/r", limitsFrom({ checkIn: checkIn({ reached: true }) })).hold, "budget");
    assert.equal(backlogHoldOf("o/r", limitsFrom({ checkIn: checkIn({ paused: ["o/r"] }) })).hold, "paused");
    assert.equal(backlogHoldOf("o/r", limitsFrom({ checkIn: checkIn({ atCap: [ENTRY] }) })), null);
});

// ── Liveness (ADR 0094 §15) ──────────────────────────────────────────────────────────────────

test("a project manager counts as checked in for forty minutes after its last tick when its heartbeat names no pace", () => {
    const now = AT;
    const fresh = managersCheckedIn([{ repository: "JSdotNet/Backlog", at: new Date(now - 39 * 60_000).toISOString() }, { repository: "o/old", at: new Date(now - 41 * 60_000).toISOString() }, { repository: "o/bad", at: "x" }], now);
    assert.deepEqual([...fresh], ["jsdotnet/backlog"]);
});

test("a project manager counts as checked in for the pace its heartbeat declares plus ten minutes", () => {
    const now = AT;
    const beat = (repository, minutesAgo, heartbeatMinutes) => ({ repository, at: new Date(now - minutesAgo * 60_000).toISOString(), heartbeatMinutes });
    const fresh = managersCheckedIn(
        [
            // A two-hour pace: still checked in 125 minutes on, not 131.
            beat("o/slow", 125, 120),
            beat("o/slower", 131, 120),
            // A one-minute pace: stale after eleven minutes.
            beat("o/fast", 10, 1),
            beat("o/faster", 12, 1),
            // The longest pace Backlog takes, one day.
            beat("o/daily", 1440 + 9, 1440),
            // A pace out of range or not a whole number reads as the default 30.
            beat("o/huge", 41, 5000),
            beat("o/half", 41, 1.5),
            beat("o/zero", 39, 0),
        ],
        now,
    );
    assert.deepEqual([...fresh].sort(), ["o/daily", "o/fast", "o/slow", "o/zero"]);
});

test("the idle notification title always fits Backlog's title limit and keeps the repository prefix", () => {
    assert.equal(NOTIFICATION_TITLE_MAX, 80);
    assert.equal(idleTitle({ repository: "o/r", title: "6 - Put", idleMinutes: 31 }), "o/r · 6 - Put · Idle 31 min");
    const long = idleTitle({ repository: "JSdotNet/Backlog", title: "x".repeat(200), idleMinutes: 1234 });
    assert.equal(long.length, 80);
    assert.ok(long.startsWith("JSdotNet/Backlog · xxx"));
    assert.ok(long.endsWith("x… · Idle 1234 min"));
    // A title that exactly fits is kept whole.
    const room = 80 - "JSdotNet/Backlog · ".length - " · Idle 31 min".length;
    assert.equal(idleTitle({ repository: "JSdotNet/Backlog", title: "y".repeat(room), idleMinutes: 31 }).length, 80);
    assert.ok(!idleTitle({ repository: "JSdotNet/Backlog", title: "y".repeat(room), idleMinutes: 31 }).includes("…"));
    // A surrogate pair at the cut is never split.
    const emoji = idleTitle({ repository: "JSdotNet/Backlog", title: "a".repeat(room - 2) + "\u{1F600}" + "bbb", idleMinutes: 31 });
    assert.ok(emoji.length <= 80);
    assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emoji));
    // No room for the session title: it is left out, the repository kept.
    const owner = "o".repeat(39);
    const name = "n".repeat(36);
    assert.equal(idleTitle({ repository: `${owner}/${name}`, title: "Fix it", idleMinutes: 31 }), `${owner}/${name} · Idle 31 min`.slice(0, 80));
    assert.ok(idleTitle({ repository: `${owner}/${"n".repeat(100)}`, title: "Fix it", idleMinutes: 31 }).length <= 80);
    // No title or repository.
    assert.equal(idleTitle({ repository: null, title: null, idleMinutes: 5 }), "Idle 5 min");
    assert.equal(idleTitle({ repository: "  ", title: "Fix", idleMinutes: 5 }), "Fix · Idle 5 min");
});

test("a session quiet for thirty minutes is flagged once a spell where no project manager runs, never one waiting or limited", () => {
    const record = { transcriptId: "s1", title: "6 - Put", repository: "o/r", terminal: "t1", startedAt: 0 };
    const row = { address: "t1", state: "live", agent: "claude-code", status: "working" };
    const quiet = AT - 31 * 60_000;
    const flagged = idleOf({ record, row, lastActivity: quiet, now: AT });
    assert.deepEqual(flagged, { transcriptId: "s1", title: "6 - Put", repository: "o/r", fixer: false, idleMinutes: 31, notify: true, notifyTitle: "o/r · 6 - Put · Idle 31 min" });
    assert.equal(idleOf({ record, row, lastActivity: AT - 29 * 60_000, now: AT }), null);
    assert.equal(idleOf({ record, row, lastActivity: quiet, now: AT, managers: new Set(["o/r"]) }), null);
    assert.equal(idleOf({ record, row: { ...row, status: "blocked" }, lastActivity: quiet, now: AT }), null);
    assert.equal(idleOf({ record: { ...record, usageLimit: { at: 1, resetsAt: 2 } }, row, lastActivity: quiet, now: AT }), null);
    assert.equal(idleOf({ record, row: { ...row, state: "finished" }, lastActivity: quiet, now: AT }), null);
    // Until a sent notification is recorded, every tick notifies again: a refused one retries.
    assert.equal(idleOf({ record, row, lastActivity: quiet, now: AT + 30 * 60_000 }).notify, true);
    // Flagged already this spell: still reported, not notified again; active since, a new spell is.
    assert.equal(idleOf({ record: { ...record, idleFlaggedAt: quiet + 1 }, row, lastActivity: quiet, now: AT }).notify, false);
    assert.equal(idleOf({ record: { ...record, idleFlaggedAt: quiet - 1 }, row, lastActivity: quiet, now: AT }).notify, true);
});

// ── Budget forecast (ADR 0094 §15) ───────────────────────────────────────────────────────────

test("the budget forecast says when today's pace reaches the budget, or how much of it the day spends", () => {
    const budget = (spent) => ({ day: "2026-12-15", dailyTokens: 1_000_000, spentTodayTokens: spent, reached: false });
    // 600,000 in ten hours: 60,000 an hour, the remaining 400,000 in under seven hours.
    assert.deepEqual(budgetForecast(budget(600_000), AT), { reachAt: "2026-12-15T16:40:00.000Z", line: "at today's pace the budget runs out around 16:40 UTC" });
    assert.deepEqual(budgetForecast(budget(100_000), AT), { reachAt: null, line: "at today's pace about 24% of it is spent by midnight UTC" });
    assert.equal(budgetForecast(budget(0), AT), null);
    assert.equal(budgetForecast({ ...budget(1_000_000), reached: true }, AT), null);
    assert.equal(budgetForecast({ ...budget(5), day: "2026-12-14" }, AT), null);
    assert.equal(budgetForecast(budget(5), Date.parse("2026-12-15T00:05:00Z")), null);
});

test("the tick report carries the forecast, the red branches, the resumes and the idle sessions", () => {
    const limits = limitsFrom({ checkIn: { limits: { killSwitch: false, budget: { day: "2026-12-15", dailyTokens: 1_000_000, spentTodayTokens: 600_000, leftTodayTokens: 400_000, reached: false } } } });
    const report = tickReport({
        at: "10:00 UTC",
        now: AT,
        limits,
        red: [{ repository: "o/r", branch: "main", red: true, outcome: "started" }, { repository: "o/g", red: false, outcome: "green" }],
        dispatched: [{ id: "p1", outcome: "held", hold: "plans" }],
        resumed: [{ outcome: "relaunched" }, { outcome: "wait", resetsAt: "2026-12-15T15:00:00.000Z" }],
        idle: [{ transcriptId: "s1", title: "6 - Put", idleMinutes: 31 }],
    });
    assert.equal(
        report,
        [
            "Orchestrator 10:00 UTC — budget 600,000 tokens of 1,000,000 tokens, at today's pace the budget runs out around 16:40 UTC; no repository paused",
            "Red default branch: o/r@main (fixer started); their other starts held",
            "Queue: started 0; held 1 (plans)",
            "Usage limit: resumed 1, 1 waiting (first reset 15:00 UTC)",
            "Idle, no project manager: 6 - Put 31 min",
        ].join("\n"),
    );
});

test("SKILL.md runs the new steps: plans, red branch first, resume, liveness and the forecast", () => {
    for (const phrase of ["plans=2", "sessions=10", "herdr-call.mjs red", "herdr-call.mjs resume", "herdr-call.mjs idle", "start-claude.ps1", "notify", "children", "--plans"]) {
        assert.ok(SKILL.includes(phrase), `SKILL.md never names ${phrase}`);
    }
});

// A start whose merge base could not be named says so, so the person learns why its gates come to them.
test("a start's answer says when its branch got no merge base, and only then", () => {
    const records = memoryRecords([
        { transcriptId: "s1", mergeBaseUnset: "git config gh-merge-base failed: locked" },
        { transcriptId: "s2", account: "Work", accountReason: "repository o/r" },
    ]);
    assert.deepEqual(withStartAccount({ id: "r1", outcome: "started", sessionId: "s1" }, records), { id: "r1", outcome: "started", sessionId: "s1", mergeBaseUnset: "git config gh-merge-base failed: locked" });
    assert.deepEqual(withStartAccount({ id: "r2", outcome: "started", sessionId: "s2" }, records), { id: "r2", outcome: "started", sessionId: "s2", account: "Work", accountReason: "repository o/r" });
});

// GitHub reads BEHIND only where branch protection requires up-to-date branches; the compare of the
// default branch's head and the pull request's head says it everywhere (local ADR 0094 §6).
test("a pull request is behind when the compare of the default branch's head and its head is behind, whatever its merge state says", async () => {
    const prs = [
        open(1, { state: "BLOCKED" }),
        open(2, { state: "CLEAN" }),
        open(3, { state: "BLOCKED", mergeable: "CONFLICTING" }),
        open(4, { state: "BLOCKED", fork: true }),
        open(5, { state: "BLOCKED", base: "plan/x" }),
        open(6, { state: "BLOCKED" }),
        open(7, { state: "BEHIND" }),
    ];
    const behindBy = { head1abcdef: 92, head2abcdef: 0 };
    const asked = [];
    const compared = await withBehindBy(prs, "main", async (pr) => {
        asked.push(pr.number);
        if (pr.number === 6) throw new Error("gh api: 502");
        return behindBy[pr.headRefOid];
    });
    assert.deepEqual(asked, [1, 2, 6], "only an own, open pull request on the default branch that is neither conflicting nor already read behind is compared");
    assert.deepEqual(behindPullRequests(compared, "main").map((p) => [p.number, p.why]), [[1, "behind"], [3, "conflicting"], [7, "behind"]]);
    // A compare that failed, or answered no number, reads as not behind this tick; the next mend reads it again.
    assert.equal(compared.find((p) => p.number === 6).behindBy, null);
    assert.deepEqual((await withBehindBy([open(8, { state: "BLOCKED" })], "main", async () => null)).map((p) => p.behindBy), [null]);
    // The fixers' rules are unchanged: one behind by the compare gets a fixer, two at this head at most.
    const records = [1, 2].map((n) => ({ transcriptId: `f${n}`, repository: "o/r", kind: "fixer", pullRequest: 1, baseHead: "base123" }));
    const fixers = updatersFor({ repository: "o/r", branch: "main", baseHead: "base1234567", pullRequests: compared, sessions: [] });
    assert.deepEqual(fixers.map((f) => [f.number, f.why, f.skip ?? "start"]), [[1, "behind", "start"], [3, "conflicting", "start"], [7, "behind", "start"]]);
    assert.equal(updatersFor({ repository: "o/r", branch: "main", baseHead: "base1234567", pullRequests: compared, sessions: [], records })[0].skip, "gave-up");
});

// ── The herdr IDE's quotas (local ADR 0094 §18, §20) ─────────────────────────────────────────

const quotas = (fields = {}) => quotasOf(JSON.stringify({ version: 1, ...fields }));

test("no quotas file limits nothing more than Backlog does", async () => {
    assert.equal(quotasOf(null), null);
    assert.equal(readQuotas(() => { throw Object.assign(new Error("gone"), { code: "ENOENT" }); }), null);
    const limits = limitsFrom({ checkIn: checkIn(), quotas: null });
    assert.equal(limits.ide, null);
    assert.equal(holdOf(request("r1"), limits), null);
    assert.equal(limitsFrom({ quotas: null }), null);
    assert.deepEqual(quotaOf(limits, "sessions", 10), { limit: 10, by: "the orchestrator's" });
    assert.equal(ideCapNeedsSpend(request("r1"), limits), false);
    assert.doesNotMatch(tickReport({ limits }), /IDE/);
});

test("an unreadable quotas file — no JSON, no object, an unknown version, no read — is read as absent and said each tick", () => {
    for (const [text, why] of [["{ not json", /does not parse/], ["[1]", /holds no object/], [JSON.stringify({ version: 2, stopAll: true, sessions: 1 }), /version is 2, not 1/], [JSON.stringify({ stopAll: true }), /version is null, not 1/]]) {
        const read = quotasOf(text);
        assert.equal(read.read, false);
        assert.match(read.problems.join(), why);
        assert.equal(read.stopAll, false);
        assert.equal(read.sessions, null);
        const limits = limitsFrom({ checkIn: checkIn(), quotas: read });
        assert.equal(holdOf(request("r1"), limits), null, `${text} holds nothing`);
        assert.match(tickReport({ limits }), /IDE quotas\.json unreadable, so only Backlog's limits hold: .*/);
    }
    const locked = readQuotas(() => { throw Object.assign(new Error("EACCES: denied"), { code: "EACCES" }); });
    assert.equal(locked.read, false);
    assert.match(locked.problems[0], /cannot be read \(EACCES: denied\)/);
});

test("a partial quotas file limits by the fields it sets alone; a field of the wrong type is read as absent and said", () => {
    const read = quotas({ sessions: 3, dailyTokens: "lots", plans: -1, stopAll: "yes", itemCapTokens: null });
    assert.equal(read.read, true);
    assert.equal(read.sessions, 3);
    assert.equal(read.dailyTokens, null);
    assert.equal(read.plans, null);
    assert.equal(read.stopAll, false);
    assert.equal(read.itemCapTokens, null);
    assert.equal(read.problems.length, 3);
    const limits = limitsFrom({ checkIn: checkIn(), quotas: read });
    assert.equal(holdOf(request("r1"), limits), null);
    assert.deepEqual(quotaOf(limits, "sessions", 10), { limit: 3, by: "the herdr IDE's" });
    assert.deepEqual(quotaOf(limits, "plans", 2), { limit: 2, by: "the orchestrator's" });
    assert.match(tickReport({ limits }), /IDE quotas\.json read in part: dailyTokens is "lots"/);
});

test("the IDE's Stop all holds every start, delivery and routing as the kill switch does, even with nothing read from Backlog", async () => {
    for (const limits of [limitsFrom({ checkIn: checkIn(), quotas: quotas({ stopAll: true }) }), limitsFrom({ quotas: quotas({ stopAll: true }) })]) {
        const host = fakeSessionHost();
        const backlog = fakeBacklog();
        const outcome = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits });
        assert.equal(outcome.hold, "stop-all");
        assert.equal(outcome.all, true);
        assert.match(outcome.reason, /^The herdr IDE's Stop all is on/);
        assert.equal(claims(backlog).length, 0);
        assert.equal(stoppedBy(limits), "stop-all");
        assert.equal(mayDeliver(limits), false);
        assert.equal(routeInbox({ inbox: memoryInbox([{ id: "q", repository: "r", question: "Budget?" }]), limits }).stopped, true);
        assert.equal(fixerHoldOf("JSdotNet/Backlog", limits)?.hold, "stop-all");
        assert.equal(backlogHoldOf("JSdotNet/Backlog", limits)?.hold, "stop-all", "a resume and a red branch's fixer wait too");
        assert.match(tickReport({ limits }), /IDE STOP ALL ON, nothing started/);
    }
    const both = limitsFrom({ checkIn: checkIn({ killSwitch: true }), quotas: quotas({ stopAll: true }) });
    assert.equal(holdOf(request("r1"), both).hold, "kill-switch", "Backlog's kill switch is named first");
    assert.match(holdOf(request("r1"), both).reason, /^Backlog's kill switch is on/);
    assert.equal(holdOf(request("r1"), limitsFrom({ checkIn: checkIn(), quotas: quotas({ stopAll: false }) })), null);
});

test("a stricter IDE budget holds every start against Backlog's count of today's spend, and says so", () => {
    const limits = limitsFrom({ checkIn: checkIn({ dailyTokens: 1_000_000, spent: 250_000 }), quotas: quotas({ dailyTokens: 200_000 }) });
    const held = holdOf(request("r1"), limits);
    assert.equal(held.hold, "ide-budget");
    assert.match(held.reason, /^The herdr IDE's daily token budget is spent \(250,000 tokens of 200,000 tokens, by Backlog's count of the spend, which the IDE's own meter may show otherwise\)/);
    assert.equal(holdsAll(held), true);
    assert.equal(backlogHoldOf("JSdotNet/Backlog", limits)?.hold, "ide-budget");
    assert.equal(fixerHoldOf("JSdotNet/Backlog", limits)?.hold, "ide-budget");
    assert.match(tickReport({ limits }), /IDE budget 250,000 tokens of 200,000 tokens by Backlog's count \(spent\)/);
    const question = routeQuestion({ id: "q", repository: "r", about: "budget", question: "Budget?" }, { limits });
    assert.match(question.answer, /herdr IDE's daily token budget is spent/);
    const tighter = limitsFrom({ checkIn: checkIn({ dailyTokens: 1_000_000, spent: 250_000 }), quotas: quotas({ dailyTokens: 400_000, itemCapTokens: 50_000 }) });
    assert.equal(routeQuestion({ id: "q", repository: "r", about: "budget", question: "Budget?" }, { limits: tighter }).answer, "Today's budget has 150,000 tokens left of the herdr IDE's 400,000 tokens, by Backlog's count.");
    const cap = routeQuestion({ id: "q", repository: "r", entryId: OTHER_ENTRY, about: "cap", question: "Cap?" }, { limits: tighter });
    assert.equal(cap.to, "person");
    assert.match(cap.reason, /herdr IDE's per-item cap of 50,000 tokens/);
});

test("a looser IDE budget holds nothing Backlog's does not; Backlog's spent budget is named as Backlog's", () => {
    const looser = limitsFrom({ checkIn: checkIn({ dailyTokens: 1_000_000, spent: 250_000 }), quotas: quotas({ dailyTokens: 5_000_000 }) });
    assert.equal(holdOf(request("r1"), looser), null);
    const backlogs = limitsFrom({ checkIn: checkIn({ reached: true }), quotas: quotas({ dailyTokens: 5_000_000 }) });
    assert.equal(holdOf(request("r1"), backlogs).hold, "budget");
    assert.match(holdOf(request("r1"), backlogs).reason, /^Backlog's daily token budget is spent/);
});

test("with Backlog's spend unknown the IDE budget holds nothing; a budget answer with no spend is none spent", () => {
    const unknown = limitsFrom({ listed: { killSwitch: false, pausedRepositories: [] }, quotas: quotas({ dailyTokens: 0 }) });
    assert.equal(unknown.ide.spentTodayTokens, null);
    assert.equal(holdOf(request("r1"), unknown), null);
    const none = checkIn();
    none.limits.budget.spentTodayTokens = null;
    const zero = limitsFrom({ checkIn: none, quotas: quotas({ dailyTokens: 100 }) });
    assert.equal(zero.ide.spentTodayTokens, 0);
    assert.equal(holdOf(request("r1"), zero), null);
});

test("a stricter IDE cap asks for the entry's spend, then holds that entry alone on Backlog's count", async () => {
    const limits = limitsFrom({ checkIn: checkIn({ itemCap: 300_000 }), quotas: quotas({ itemCapTokens: 100_000 }) });
    assert.equal(ideCapNeedsSpend(request("r1"), limits), true);
    assert.equal(ideCapNeedsSpend(request("p1", { kind: "plan", entryId: null }), limits), false, "a plan has no entry cap");
    const backlog = fakeBacklog();
    const host = fakeSessionHost();
    const asked = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits });
    assert.deepEqual(asked, { id: "r1", outcome: "needs-spend", entryId: ENTRY, repository: "JSdotNet/Backlog" });
    const held = await dispatchWithinLimits(request("r1"), { backlog, host, dispatcher: "d", title: "t", limits, entrySpent: 150_000 });
    assert.equal(held.hold, "ide-cap");
    assert.equal(held.all, false, "another entry may still start");
    assert.match(held.reason, /herdr IDE's per-item cap of 100,000 tokens \(150,000 tokens, by Backlog's count/);
    assert.equal(claims(backlog).length, 0);
    assert.equal(fixerHoldOf("JSdotNet/Backlog", limits), null, "no cap holds a fixer");
    const under = await dispatchWithinLimits(request("r2"), { backlog, host, dispatcher: "d", title: "t", limits, entrySpent: 50_000 });
    assert.equal(under.outcome, "started");
    assert.doesNotMatch(tickReport({ limits, dispatched: [asked, under] }), /needs-spend/);
    const unknown = await dispatchWithinLimits(request("r3"), { backlog, host, dispatcher: "d", title: "t", limits, entrySpent: "none" });
    assert.equal(unknown.outcome, "started", "an unreadable spend holds nothing more than Backlog does");
});

test("a looser IDE cap asks for nothing: Backlog's own cap and its entriesAtCap hold, named as Backlog's", async () => {
    const limits = limitsFrom({ checkIn: checkIn({ itemCap: 300_000, atCap: [ENTRY] }), quotas: quotas({ itemCapTokens: 900_000 }) });
    assert.equal(ideCapNeedsSpend(request("r1"), limits), false);
    const held = holdOf(request("r1"), limits);
    assert.equal(held.hold, "cap");
    assert.match(held.reason, /Backlog's per-item cap of 300,000 tokens/);
    const other = await dispatchWithinLimits(request("r2", { entryId: OTHER_ENTRY }), { backlog: fakeBacklog(), host: fakeSessionHost(), dispatcher: "d", title: "t", limits });
    assert.equal(other.outcome, "started");
});

test("the IDE's sessions and plans lower the orchestrator's arguments only when stricter, and the plan hold names whose", () => {
    const stricter = limitsFrom({ checkIn: checkIn(), quotas: quotas({ sessions: 4, plans: 1 }) });
    assert.deepEqual(quotaOf(stricter, "sessions", 10), { limit: 4, by: "the herdr IDE's" });
    const plans = quotaOf(stricter, "plans", 2);
    assert.deepEqual(plans, { limit: 1, by: "the herdr IDE's" });
    const held = planHoldOf(request("p1", { kind: "plan" }), { plans: plans.limit, running: 1, by: plans.by });
    assert.match(held.reason, /1 plan sessions run, the herdr IDE's plans limit of 1/);
    const looser = limitsFrom({ checkIn: checkIn(), quotas: quotas({ sessions: 40, plans: 9 }) });
    assert.deepEqual(quotaOf(looser, "sessions", 10), { limit: 10, by: "the orchestrator's" });
    assert.deepEqual(quotaOf(looser, "plans", 2), { limit: 2, by: "the orchestrator's" });
    assert.match(planHoldOf(request("p1", { kind: "plan" }), { plans: 2, running: 2 }).reason, /the orchestrator's plans limit of 2/);
});

test("the quotas file is read under herdr's app home", () => {
    assert.equal(quotasPath("C:/Users/p/.config/herdr-app"), "C:/Users/p/.config/herdr-app/backlog/quotas.json");
    assert.equal(quotasPath("C:/Users/p/.config/herdr-app/"), "C:/Users/p/.config/herdr-app/backlog/quotas.json");
});
