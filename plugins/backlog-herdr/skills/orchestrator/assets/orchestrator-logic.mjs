// What the orchestrator adds to the dispatcher (local ADR 0080 §1, §3–§6): it starts nothing
// Backlog's limits hold, records each session it dispatched against its request's repository,
// routes the questions a project manager passes up, and reports each tick in a few lines.
//
// Herdr's own, beside the shared dispatcher-logic.mjs it builds on: Claude Desktop's
// dispatch-sessions runs the shared steps alone, and the app refuses it a held claim anyway. Kept
// free of Node imports, like the shared logic, so the tests drive it against fake-session-host.mjs.
//
// Backlog answers the limits in two places, both read here: the `check_in` answer's `limits`
// (the kill switch, the day's budget, the paused repositories and the entries among the waiting
// requests whose cap is spent) and `list_session_requests` (the kill switch and the paused
// repositories, read again at every step). The app holds a claim on the same rules; checking
// first means a held request is never claimed, and a fixer, which no claim covers, never starts.

import { dispatchRequest, mendBackground } from "./dispatcher-logic.mjs";
import { canCleanUp, sessionHost } from "./session-host-port.mjs";

// The holds, in the order the app's AgentLimitsReading.HoldOf checks them.
export const HOLDS = Object.freeze(["kill-switch", "paused", "budget", "cap"]);

const sameRepository = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase() && String(a ?? "").trim() !== "";

// The limits as one shape, from the check-in answer's `limits` and a list_session_requests
// answer, either of which may be missing. The kill switch is on when either says so; a paused
// repository from either holds. Null when neither carried anything: nothing is held.
export function limitsFrom({ checkIn = null, listed = null } = {}) {
    const fromCheckIn = checkIn?.limits ?? (checkIn && "killSwitch" in checkIn ? checkIn : null);
    if (!fromCheckIn && !listed) return null;
    const paused = [];
    for (const pause of [...(fromCheckIn?.pausedRepositories ?? []), ...(listed?.pausedRepositories ?? [])]) {
        if (!paused.some((p) => sameRepository(p.repository, pause.repository))) paused.push({ repository: pause.repository, failuresInRow: pause.failuresInRow ?? null, since: pause.since ?? null });
    }
    const budget = fromCheckIn?.budget ?? null;
    return {
        killSwitch: fromCheckIn?.killSwitch === true || listed?.killSwitch === true,
        budget: budget ? { day: budget.day ?? null, dailyTokens: budget.dailyTokens ?? null, spentTodayTokens: budget.spentTodayTokens ?? null, leftTodayTokens: budget.leftTodayTokens ?? null, reached: budget.reached === true, itemCapTokens: budget.itemCapTokens ?? null } : null,
        paused,
        entriesAtCap: [...(fromCheckIn?.entriesAtCap ?? [])].map(String),
    };
}

// The pause on `repository`, or null.
export function pauseOf(limits, repository) {
    return limits?.paused?.find((p) => sameRepository(p.repository, repository)) ?? null;
}

const tokens = (n) => (Number.isFinite(n) ? `${Math.round(n).toLocaleString("en-US")} tokens` : "unknown tokens");

// The sentence each hold is reported with: Backlog's figures, never the orchestrator's opinion.
function holdLine(hold, limits, repository) {
    switch (hold) {
        case "kill-switch":
            return "The kill switch is on: nothing starts, is delivered or is routed until the person clears it.";
        case "paused": {
            const pause = pauseOf(limits, repository);
            return `${pause?.repository ?? repository} is paused after ${pause?.failuresInRow ?? 3} failed sessions in a row; only the person resumes it.`;
        }
        case "budget":
            return `Today's token budget is spent (${tokens(limits?.budget?.spentTodayTokens)} of ${tokens(limits?.budget?.dailyTokens)}): nothing starts until tomorrow (UTC) or until the person raises it.`;
        case "cap":
            return `This entry's sessions spent its per-item cap of ${tokens(limits?.budget?.itemCapTokens)}: what to do next is the person's call.`;
        default:
            return hold;
    }
}

// Why the orchestrator may not start `request` now, or null: the kill switch, its repository
// paused, the day's budget spent, or — an entry request — its entry's cap spent. The first that
// holds, as { hold, reason }.
export function holdOf(request, limits) {
    if (!limits) return null;
    if (limits.killSwitch) return { hold: "kill-switch", reason: holdLine("kill-switch", limits) };
    if (pauseOf(limits, request?.repository)) return { hold: "paused", reason: holdLine("paused", limits, request.repository) };
    if (limits.budget?.reached) return { hold: "budget", reason: holdLine("budget", limits) };
    if (request?.kind !== "plan" && request?.entryId && limits.entriesAtCap.includes(String(request.entryId))) {
        return { hold: "cap", reason: holdLine("cap", limits) };
    }
    return null;
}

// Why no fixer may start for a pull request of `repository`: the kill switch, the repository
// paused, or the day's budget spent. A fixer has no entry, so no cap holds it.
export function fixerHoldOf(repository, limits) {
    const held = holdOf({ repository, kind: "fixer", entryId: null }, limits);
    return held?.hold === "cap" ? null : held;
}

// A hold that stops the whole queue, not one request: the kill switch or the day's budget.
export const holdsAll = (held) => held?.hold === "kill-switch" || held?.hold === "budget";

// One request through the limits, then dispatchRequest: a held request is never claimed and
// answers { id, outcome: "held", hold, reason, all }, `all` true when the hold stops the rest of
// the queue too (the kill switch, the day's budget) and false when it holds this request alone (a
// paused repository, a capped entry), so the next is looked at. A dispatched one is recorded
// against its request and repository (`record(sessionId, request)`): Backlog's count of failed
// sessions in a row (ADR 0080 §5) reads the session a request reports, and this orchestrator's
// own record names the repository for its report.
export async function dispatchWithinLimits(request, { backlog, host, dispatcher, title, limits, record = () => {} }) {
    const held = holdOf(request, limits);
    if (held) return { id: request.id, outcome: "held", repository: request.repository ?? null, ...held, all: holdsAll(held) };
    const outcome = await dispatchRequest(request, { backlog, host, dispatcher, title });
    if (outcome.sessionId) await record(outcome.sessionId, request);
    return { ...outcome, repository: request.repository };
}

// One fixer start under the limits: { outcome: "held", ... } when they hold it, else the start.
export async function startFixerWithinLimits(fixer, { host, folder, limits }) {
    sessionHost(host);
    const held = fixerHoldOf(fixer.repository, limits);
    if (held) return { repository: fixer.repository, number: fixer.number, outcome: "held", ...held };
    const handle = await host.start({ cwd: folder, brief: fixer.brief, title: fixer.title, background: mendBackground(fixer.repository, fixer.number) });
    return { repository: fixer.repository, number: fixer.number, outcome: "started", sessionId: await host.sessionId(handle) };
}

// A start's answer with the account its session runs under and why (herdr-host.mjs records both at
// the start); any other answer as it is.
export function withStartAccount(outcome, records) {
    const record = outcome?.sessionId ? records.all().find((r) => r.transcriptId === outcome.sessionId) : null;
    return record?.account ? { ...outcome, account: record.account, accountReason: record.accountReason ?? null } : outcome;
}

// The sessions this orchestrator dispatched, as its record holds them, read against the host:
// `running` while their tab is open, `ended` once it is gone, finished, or back to a bare shell.
// Backlog decides whether an ended one failed (its run blocked or never finished) and pauses the
// repository at three in a row; this reading is what the tick report says per repository. A
// record without a repository — a fixer, or one started before records carried it — is left out.
export async function dispatchedSessions({ host, records }) {
    sessionHost(host);
    const listed = await host.list();
    const sessions = [];
    for (const record of records.all().filter((r) => r.requestId && r.repository)) {
        const row = listed.find((s) => s.id === record.transcriptId);
        sessions.push({ transcriptId: record.transcriptId, requestId: record.requestId, repository: record.repository, state: !row || row.archived ? "ended" : "running", startedAt: record.startedAt ?? null });
    }
    return sessions;
}

// Per repository, the sessions this orchestrator dispatched that ended since the last one still
// running or the start of its record, newest first: what the report names beside Backlog's pause.
export function endedByRepository(sessions) {
    const byRepository = new Map();
    for (const s of [...sessions].sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))) {
        const key = s.repository.trim().toLowerCase();
        if (!byRepository.has(key)) byRepository.set(key, { repository: s.repository.trim(), endedInRow: 0, running: 0, counting: true });
        const row = byRepository.get(key);
        if (s.state === "running") {
            row.running += 1;
            row.counting = false;
        } else if (row.counting) row.endedInRow += 1;
    }
    return [...byRepository.values()].map(({ counting, ...row }) => row);
}

// ── Clean up (ADR 0080 §1) ──────────────────────────────────────────────────────────────────
//
// After merged or closed work, the orchestrator removes what each session it started left behind:
// its worktree, its tab, and the Docker containers, volumes and networks — a devcontainer and an
// Aspire --isolated run's included — labelled with that worktree. A session qualifies once its
// tab ended (the host lists it archived) and its pull request merged or closed; the host's
// cleanUp then skips a worktree with uncommitted changes, which the report names. The kill switch
// holds it like every other step.

export const FINISHED_PR_STATES = Object.freeze(["MERGED", "CLOSED"]);

// Cleans up every session in `records` this orchestrator started — a request's or a fixer's — that
// is not yet cleaned, whose tab ended and whose pull request `pullRequestOf(record)` answers
// { number, state } MERGED or CLOSED. One outcome per session it acted on or skipped for a reason
// the person should hear: { transcriptId, title, folder, pr, outcome, reason?, removed? }. A
// session still running, or whose pull request is open or not found, is passed over in silence.
export async function cleanUpEnded({ host, records, limits = null, pullRequestOf }) {
    sessionHost(host);
    if (limits?.killSwitch) return { stopped: true, outcomes: [] };
    if (!canCleanUp(host)) return { stopped: false, outcomes: [] };
    const listed = await host.list();
    const outcomes = [];
    for (const record of records.all().filter((r) => r.folder && !r.cleanedAt)) {
        const row = listed.find((s) => s.id === record.transcriptId);
        if (row && !row.archived) continue;
        let pr = null;
        try {
            pr = await pullRequestOf(record);
        } catch (failure) {
            outcomes.push({ transcriptId: record.transcriptId, title: record.title ?? "", folder: record.folder, pr: null, outcome: "error", reason: failure?.message ?? String(failure) });
            continue;
        }
        if (!pr || !FINISHED_PR_STATES.includes(String(pr.state ?? "").toUpperCase())) continue;
        let answer;
        try {
            answer = await host.cleanUp(record.transcriptId);
        } catch (failure) {
            answer = { outcome: "error", reason: failure?.message ?? String(failure) };
        }
        outcomes.push({ transcriptId: record.transcriptId, title: record.title ?? "", folder: record.folder, pr: { number: pr.number ?? null, state: String(pr.state).toUpperCase() }, ...answer });
    }
    return { stopped: false, outcomes };
}

// The tick report's clean-up line, or null when nothing was cleaned or skipped: how many were
// cleaned up and what they freed, and each worktree left behind and why — uncommitted changes
// above all, which only the person resolves.
export function cleanupLine(outcomes) {
    const all = outcomes ?? [];
    if (!all.length) return null;
    const cleaned = all.filter((o) => o.outcome === "cleaned");
    const sum = (key) => cleaned.reduce((n, o) => n + (o.removed?.[key] ?? 0), 0);
    const parts = [`removed ${cleaned.length}`];
    const freed = [["projects", "compose projects"], ["containers", "containers"], ["volumes", "volumes"], ["networks", "networks"]].filter(([key]) => sum(key) > 0).map(([key, word]) => `${sum(key)} ${word}`);
    if (freed.length) parts[0] += ` (${freed.join(", ")})`;
    const left = all.filter((o) => o.outcome !== "cleaned");
    if (left.length) parts.push(`skipped ${left.length}: ${left.map((o) => `${folderOf(o.folder)} (${o.reason ?? o.outcome})`).join(", ")}`);
    return `Clean up: ${parts.join("; ")}`;
}

const folderOf = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() || String(folder ?? "");

// ── Routing (ADR 0080 §1, §3) ───────────────────────────────────────────────────────────────
//
// A project manager passes up a question that crosses projects by writing one JSON file to the
// orchestrator's inbox: { id, repository, question, about?, entryId?, sessionId?, passedAt }.
// `about` names what it crosses — kill-switch, budget, cap, paused or capacity — else the
// question's words decide. The orchestrator answers it in place with `routed`:
//   { to: "project-manager", answer, about, routedAt }  Backlog's figures settle it: the
//                                                       project manager answers its session
//   { to: "person", reason, about, routedAt }           anything else, and every call that is the
//                                                       person's: the project manager passes it to
//                                                       the person as a notification
// The answer is always Backlog's own figure or sentence, never the orchestrator's making (ADR 0038
// §1, ADR 0041 §3), and it reaches no session directly: the project manager steers its sessions.

export const ABOUTS = Object.freeze(["kill-switch", "budget", "cap", "paused", "capacity"]);

const WORDS = [
    ["kill-switch", /\bkill[- ]?switch\b|\bstop(ped)? all agents\b/i],
    ["paused", /\bpaus(e|ed|ing)\b|\bresum(e|ed|ing)\b|\bfailed sessions\b/i],
    ["cap", /\b(per[- ]item|item'?s?|entry'?s?) cap\b|\bcap\b/i],
    ["budget", /\bbudget\b|\btokens?\b|\bspen[dt]\b/i],
    ["capacity", /\bcapacity\b|\bsessions? at once\b|\bcpu\b|\bmemory\b|\broom\b|\bhow many sessions\b/i],
];

// What a question crosses: its `about` when it names one, else the first the words match, else null.
export function aboutOf(question) {
    const named = String(question?.about ?? "").trim().toLowerCase();
    if (ABOUTS.includes(named)) return named;
    const text = String(question?.question ?? "");
    return WORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

// Where one passed-up question goes, and with what. `limits` is limitsFrom's; `capacity` the
// check-in answer's `capacity` (or null). A question about a limit Backlog does not read, or a
// call that is the person's — resuming a repository, an entry past its cap, the kill switch —
// goes to the person, carrying Backlog's figure as the reason.
export function routeQuestion(question, { limits = null, capacity = null } = {}) {
    const about = aboutOf(question);
    const toPerson = (reason) => ({ to: "person", about, reason });
    const toManager = (answer) => ({ to: "project-manager", about, answer });
    switch (about) {
        case "kill-switch":
            return toPerson(limits?.killSwitch ? holdLine("kill-switch", limits) : "Only the person sets or clears the kill switch.");
        case "paused":
            return pauseOf(limits, question.repository)
                ? toPerson(holdLine("paused", limits, question.repository))
                : limits
                  ? toManager(`${question.repository} is not paused: its requests start as room allows.`)
                  : toPerson("Backlog's limits could not be read.");
        case "budget":
            if (!limits?.budget) return toPerson("Backlog reads no daily budget to answer from.");
            if (limits.budget.reached) return toManager(holdLine("budget", limits));
            return toManager(
                Number.isFinite(limits.budget.leftTodayTokens)
                    ? `Today's budget has ${tokens(limits.budget.leftTodayTokens)} left of ${tokens(limits.budget.dailyTokens)}.`
                    : "No daily budget is set: the budget holds nothing today.",
            );
        case "cap":
            if (question.entryId && limits?.entriesAtCap?.includes(String(question.entryId))) return toPerson(holdLine("cap", limits));
            if (!limits?.budget?.itemCapTokens && limits?.budget) return toManager("No per-item cap is set: the cap holds no entry.");
            return toPerson("Backlog answers an entry's cap only for the entries waiting in the queue.");
        case "capacity":
            if (!capacity) return toPerson("Backlog measured no capacity on the last check-in.");
            return toManager(
                capacity.hasRoom === false
                    ? `No room: ${(capacity.heldBy ?? ["capacity"]).join(", ")} holds new sessions; queued requests start once it clears.`
                    : `Room for more: ${capacity.workingSessions ?? "some"} sessions working; queued requests start in order.`,
            );
        default:
            return toPerson("It crosses no limit Backlog holds: it is the person's to answer.");
    }
}

// Routes every unrouted question in `inbox` — { all(), put(question) } — while the kill switch is
// off; with it on, nothing is routed (ADR 0080 §6). Answers one { id, repository, to, about } per
// question routed.
export function routeInbox({ inbox, limits, capacity, now = () => new Date().toISOString() }) {
    if (limits?.killSwitch) return { stopped: true, routed: [] };
    const routed = [];
    for (const question of inbox.all().filter((q) => q?.id && !q.routed)) {
        const route = routeQuestion(question, { limits, capacity });
        inbox.put({ ...question, routed: { ...route, routedAt: now() } });
        routed.push({ id: question.id, repository: question.repository ?? null, to: route.to, about: route.about });
    }
    return { stopped: false, routed };
}

// An inbox held in memory, for tests; herdr-call.mjs keeps one file per question.
export function memoryInbox(initial = []) {
    const held = initial.map((q) => ({ ...q }));
    return {
        all: () => held.map((q) => ({ ...q })),
        put(question) {
            const at = held.findIndex((q) => q.id === question.id);
            if (at >= 0) held[at] = { ...question };
            else held.push({ ...question });
        },
    };
}

// The kill switch stops deliveries too (ADR 0080 §6): the delivery step runs only without it.
export const mayDeliver = (limits) => !limits?.killSwitch;

// ── Report (ADR 0080 §1) ────────────────────────────────────────────────────────────────────

const count = (list, outcome) => (list ?? []).filter((o) => o.outcome === outcome).length;

// One tick's short report, posted as the last message of the turn in the orchestrator's own tab:
// a line on the limits, then one line per step that did something. `tick` holds what the turn's
// commands answered: dispatch outcomes, deliver outcomes, mend outcomes, routed questions, the
// clean-up outcomes, the dispatched sessions' reading, and the queue's hold when one stopped it.
export function tickReport({ at = null, limits = null, dispatched = [], delivered = [], mended = [], routed = [], sessions = [], cleaned = [], queueHeld = null } = {}) {
    const lines = [];
    const budget = limits?.budget;
    const budgetPart = budget?.dailyTokens
        ? `budget ${tokens(budget.spentTodayTokens ?? 0)} of ${tokens(budget.dailyTokens)}${budget.reached ? " (spent)" : ""}`
        : "no daily budget";
    const pausedPart = limits?.paused?.length ? `paused: ${limits.paused.map((p) => p.repository).join(", ")}` : "no repository paused";
    lines.push(`Orchestrator${at ? ` ${at}` : ""} — ${limits?.killSwitch ? "KILL SWITCH ON, nothing started" : `${budgetPart}; ${pausedPart}`}`);
    const started = count(dispatched, "started");
    const held = (dispatched ?? []).filter((o) => o.outcome === "held");
    if (started || held.length || queueHeld) {
        const parts = [`started ${started}`];
        if (held.length) parts.push(`held ${held.length} (${[...new Set(held.map((h) => h.hold))].join(", ")})`);
        if (queueHeld) parts.push(`queue held by ${[].concat(queueHeld).join(", ")}`);
        const other = (dispatched ?? []).filter((o) => !["started", "held"].includes(o.outcome));
        if (other.length) parts.push(other.map((o) => `${o.outcome} ${o.id}`).join(", "));
        lines.push(`Queue: ${parts.join("; ")}`);
    }
    if ((delivered ?? []).length) lines.push(`Answers: delivered ${count(delivered, "delivered")}, released ${count(delivered, "released")}`);
    const fixers = count(mended, "started");
    const fixersHeld = count(mended, "held");
    if (fixers || fixersHeld) lines.push(`Fixers: started ${fixers}${fixersHeld ? `, held ${fixersHeld}` : ""}`);
    if ((routed ?? []).length) {
        const toPerson = routed.filter((r) => r.to === "person").length;
        lines.push(`Questions: ${routed.length - toPerson} answered from Backlog's limits, ${toPerson} to the person`);
    }
    const cleanup = cleanupLine(cleaned);
    if (cleanup) lines.push(cleanup);
    const ended = endedByRepository(sessions).filter((r) => r.endedInRow > 0);
    if (ended.length) lines.push(`Ended: ${ended.map((r) => `${r.repository} ${r.endedInRow}`).join(", ")}`);
    // Each account the started sessions run under, with why it was chosen and how many.
    const accounts = new Map();
    for (const o of [...(dispatched ?? []), ...(mended ?? [])].filter((o) => o.outcome === "started" && o.account)) {
        const key = `${o.account} (${o.accountReason ?? "no reason recorded"})`;
        accounts.set(key, { account: o.account, why: o.accountReason ?? "no reason recorded", n: (accounts.get(key)?.n ?? 0) + 1 });
    }
    if (accounts.size) lines.push(`Accounts: ${[...accounts.values()].map((a) => `${a.account} ${a.n} (${a.why})`).join(", ")}`);
    return lines.join("\n");
}
