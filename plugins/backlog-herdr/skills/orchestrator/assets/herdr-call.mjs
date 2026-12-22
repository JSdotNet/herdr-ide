#!/usr/bin/env node
// The orchestrator's steps over herdr, one command each, so the brief and the answer travel from
// Backlog to herdr without passing through a model turn:
//
//   node herdr-call.mjs release                       give back what a restart left claimed
//   node herdr-call.mjs deliver                       deliver every pending answer (ADR 0094 §9)
//   node herdr-call.mjs count                         {"working","fixers","plans","children"} started here
//   node herdr-call.mjs room                          the room left under --sessions, from count and the check-in
//   node herdr-call.mjs red <clone folder> [max]      read its default branch; red → its fixer first (ADR 0094 §15)
//   node herdr-call.mjs dispatch <id> <title|@file>   claim, start and report one request (ADR 0094 §1)
//   node herdr-call.mjs resume [max]                  resume the sessions whose usage limit reset (ADR 0094 §15)
//   node herdr-call.mjs mend <clone folder> [max]     start a fixer per red bot pull request, then an update
//                                                     fixer per pull request a merge left behind (ADR 0094 §6)
//   node herdr-call.mjs idle [minutes]                the sessions idle that long where no project manager runs,
//                                                     each with its notification's title (`notifyTitle`)
//   node herdr-call.mjs flagged <transcript id>       record that session's idle notification as sent
//   node herdr-call.mjs route                         answer the questions project managers passed up
//   node herdr-call.mjs sessions                      the requests' sessions started here, running or ended
//   node herdr-call.mjs report                        the tick's short report, from what the commands did
//   node herdr-call.mjs list | state <id>             the port's List and Read state, to look
//
// `--limits <file>` before the command gives it the check-in answer (or its `limits`) as JSON: the
// day's budget, the entries at their cap, the paused repositories and the kill switch (local ADR
// 0094 §18). deliver, dispatch, mend, route and report read it, and each reads the kill switch and the
// paused repositories again from list_session_requests. Without it, only those two hold.
// `--plans <n>` before the command is the plans limit dispatch holds a plan request at (2).
// `--sessions <n>` before the command is the sessions limit (10): dispatch, red, resume and mend
// start nothing beyond the room left under it (orchestrator-logic.mjs' roomLeft), a given [max]
// only lowering it — working sessions, fixers and a plan's working children all count.
// The herdr IDE's quotas, <herdr app home>/backlog/quotas.json, are read at every step beside them
// (local ADR 0094 §18, §20): its Stop all holds as the kill switch does, its budget and cap beside
// Backlog's, and its `sessions` and `plans` lower the two above. `--entry-spent <n>|none` before
// dispatch is the entry's spend its stricter cap is held on, after dispatch answered needs-spend.
// The default branches `red` read are kept in orchestrator-red.json, so every later start of a
// repository whose branch is red is held until a read finds it green.
//
// Backlog is reached through manager-call.mjs under the Manager grant; herdr through `git`,
// `herdr-app do` and `hc`; the decisions are dispatcher-logic.mjs', orchestrator-logic.mjs' and
// herdr-host.mjs'. Each command prints JSON and exits 0, or prints why on stderr and exits 1.
//
// The record of what this orchestrator started — request, repository, transcript id, worktree,
// terminal — is kept in ~/.config/herdr-app/backlog/orchestrator-sessions.json; the terminal also
// carries it as the labels claude.session and backlog.request, so it survives the file. Beside it,
// orchestrator-inbox/ holds one <id>.json per question a project manager passed up, answered in
// place, and orchestrator-tick.jsonl what this tick's commands answered, until `report` reads it.
// agent-settings.json under herdr's app home is the person's: a start reads its entry-session profile
// and the account the clone's repository runs under; dispatch and mend answer that account and why.
// mend takes the pull requests a merge left behind in the merge order the repository's project
// manager last reported, read from Backlog's digest (list_digest), where its pm-call.mjs records
// each verdict with the merge order then.

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { appHomeFrom, launchFrom, repositoryOfOrigin } from "./agent-settings.mjs";
import { countSessions, deliverAnswers, releaseHeld } from "./dispatcher-logic.mjs";
import { deliveryTarget, herdrHost, launcherMarks, launcherTakesWorktree, runningRowOf, terminalsOf } from "./herdr-host.mjs";
import {
    backlogHoldOf,
    BEHIND_FIELDS,
    branchFixerFor,
    DEFAULTS,
    dispatchedSessions,
    dispatchWithinLimits,
    holdOf,
    idleOf,
    limitsFrom,
    managersCheckedIn,
    mayDeliver,
    planLoad,
    quotaOf,
    quotasPath,
    readQuotas,
    recordWatchedPullRequests,
    redBranchOf,
    reportedMergeOrder,
    RESUME_MESSAGE,
    resumeDecision,
    mendMax,
    roomLeft,
    routeInbox,
    startBranchFixer,
    startFixerWithinLimits,
    startsThisTick,
    startUpdater,
    tickReport,
    updatersFor,
    updatersWorking,
    usageLimitOf,
    withBehindBy,
    withStartAccount,
} from "./orchestrator-logic.mjs";
import { dispatcherName } from "./wait-logic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = path.join(os.homedir(), ".config", "herdr-app");
const RECORD = path.join(CONFIG, "backlog", "orchestrator-sessions.json");
const INBOX = path.join(CONFIG, "backlog", "orchestrator-inbox");
const TICK = path.join(CONFIG, "backlog", "orchestrator-tick.jsonl");
const RED = path.join(CONFIG, "backlog", "orchestrator-red.json");
// The herdr IDE's quotas, under herdr's app home as herdr resolves it, read afresh at every step.
const QUOTAS = quotasPath(appHomeFrom(process.env, os.homedir()));
const quotasNow = () => readQuotas(() => fs.readFileSync(QUOTAS, "utf8"));
// Each project manager's last tick, one <owner__name>.json each, written by its pm-call.mjs.
const MANAGERS = path.join(CONFIG, "backlog", "project-manager", "checked-in");
// How far back the merge order a project manager last reported is read from Backlog's digest.
const MERGE_ORDER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
// A red reading older than this is not trusted to hold starts: mend may have been turned off.
const RED_FRESH_MS = 2 * 60 * 60 * 1000;
// Sessions started longer ago than this are no longer read for a usage limit.
const RESUME_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const TAIL_BYTES = 64 * 1024;
const LAUNCHER = path.join(CONFIG, "bin", "start-claude.ps1").replace(/\\/g, "/");
const ROOT = process.env.BACKLOG_HERDR_WORKTREES ?? "D:/worktrees/herdr";

const run = (command, args) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    // 127 only for a program that is not there; a timeout or any other spawn failure is 124, so
    // no step reads a program that hangs as no program at all.
    if (answer.error) return { status: answer.error.code === "ENOENT" ? 127 : 124, stdout: "", stderr: answer.error.message };
    return { status: answer.status ?? 1, stdout: answer.stdout ?? "", stderr: answer.stderr ?? "" };
};

function fileRecords(file) {
    const read = () => {
        // No file yet is no record; a file that does not parse stops the step rather than be overwritten.
        if (!fs.existsSync(file)) return [];
        return JSON.parse(fs.readFileSync(file, "utf8"));
    };
    return {
        all: () => read(),
        put(record) {
            const held = read();
            const at = held.findIndex((r) => r.transcriptId === record.transcriptId);
            if (at >= 0) held[at] = { ...held[at], ...record };
            else held.push(record);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, JSON.stringify(held, null, 2));
        },
    };
}

// One file per passed-up question, <id>.json; a file that does not parse is left for the person.
function fileInbox(folder) {
    const file = (id) => path.join(folder, `${String(id).replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
    return {
        all() {
            if (!fs.existsSync(folder)) return [];
            const held = [];
            for (const name of fs.readdirSync(folder).filter((n) => n.endsWith(".json"))) {
                try {
                    held.push(JSON.parse(fs.readFileSync(path.join(folder, name), "utf8")));
                } catch {
                    // Not a question this orchestrator can read: left where it is.
                }
            }
            return held;
        },
        put(question) {
            fs.mkdirSync(folder, { recursive: true });
            fs.writeFileSync(file(question.id), JSON.stringify(question, null, 2));
        },
    };
}

// What this tick's commands answered, one JSON line each, until `report` takes them.
const tickLog = {
    add(command, result) {
        fs.mkdirSync(path.dirname(TICK), { recursive: true });
        fs.appendFileSync(TICK, `${JSON.stringify({ command, result })}\n`);
    },
    peek() {
        if (!fs.existsSync(TICK)) return [];
        return fs.readFileSync(TICK, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    },
    take() {
        if (!fs.existsSync(TICK)) return [];
        const lines = fs.readFileSync(TICK, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
        fs.rmSync(TICK, { force: true });
        return lines;
    },
};

const backlog = {
    async call(tool, args) {
        const answer = run(process.execPath, [path.join(HERE, "manager-call.mjs"), tool, JSON.stringify(args ?? {})]);
        if (answer.status !== 0) throw new Error(`${tool}: ${answer.stderr.trim() || `exit ${answer.status}`}`);
        return JSON.parse(answer.stdout);
    },
};

// The repository a clone is, from its origin: the one whose account its sessions run under.
const repositoryOf = (cwd) => {
    const origin = run("git", ["-C", cwd, "remote", "get-url", "origin"]);
    return origin.status === 0 ? repositoryOfOrigin(origin.stdout) : null;
};

// The entry-session profile the person set in herdr's Backlog agents settings and the account the
// clone's repository runs under, read at a start only (agent-settings.mjs' launchFrom); a
// plugin-cache file it cannot write is said on stderr.
const launch = ({ cwd } = {}) => launchFrom("entries", { env: process.env, homeDir: os.homedir(), fs, warn: (m) => console.error(m), repository: cwd ? repositoryOf(cwd) : null });

const records = fileRecords(RECORD);
// Whether the installed launcher takes --backlog-unattended: an older copy, until the mods update
// replaces it, is passed none.
// Whether it takes --backlog-worktree likewise: only then does a start hand the session
// BACKLOG_WORKTREE, the path its Docker resources are labelled with.
const launcherText = (() => {
    try {
        return fs.readFileSync(LAUNCHER, "utf8");
    } catch {
        return "";
    }
})();
const marks = launcherMarks(launcherText);
const labelWorktree = launcherTakesWorktree(launcherText);
const host = herdrHost({ run, records, newId: randomUUID, launcher: LAUNCHER, root: ROOT, launch, marks, labelWorktree, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
const dispatcher = dispatcherName(os.hostname());
// The sessions this orchestrator counts against its limit: the ones it started.
const own = (row) => row.requestId !== null || records.all().some((r) => r.transcriptId === row.id);
// A dispatched session, recorded against its request, that request's repository and its kind.
const record = (transcriptId, request) => records.put({ transcriptId, requestId: request.id, repository: request.repository, kind: request.kind ?? null });

// herdr's terminals, live and finished.
const terminals = () => {
    const answer = run("hc", ["ls", "--json", "--all"]);
    if (answer.status !== 0) throw new Error(`hc ls failed: ${(answer.stderr || answer.stdout).trim()}`);
    return terminalsOf(answer.stdout);
};

// The red default branches last read, by repository; only fresh ones.
function readRed() {
    if (!fs.existsSync(RED)) return [];
    const held = JSON.parse(fs.readFileSync(RED, "utf8"));
    return Object.values(held ?? {}).filter((r) => Date.now() - Date.parse(r.readAt ?? "") <= RED_FRESH_MS);
}

function writeRed(reading) {
    const held = fs.existsSync(RED) ? JSON.parse(fs.readFileSync(RED, "utf8")) : {};
    held[String(reading.repository).toLowerCase()] = { ...reading, readAt: new Date().toISOString() };
    fs.mkdirSync(path.dirname(RED), { recursive: true });
    fs.writeFileSync(RED, JSON.stringify(held, null, 2));
}

const gh = (folder, args) => {
    const answer = spawnSync("gh", args, { cwd: folder, encoding: "utf8", windowsHide: true, timeout: 120_000 });
    if (answer.status !== 0) throw new Error((answer.stderr || answer.error?.message || `gh ${args[0]} failed`).trim());
    return JSON.parse(answer.stdout);
};

// A recorded session's transcript: <config dir>/projects/<folder as Claude names it>/<id>.jsonl,
// else the first projects folder holding <id>.jsonl. Null when none is found.
function transcriptOf(r) {
    const projects = path.join(r.configDir ?? path.join(os.homedir(), ".claude"), "projects");
    const name = `${r.transcriptId}.jsonl`;
    const guess = r.folder ? path.join(projects, String(path.resolve(r.folder)).replace(/[^A-Za-z0-9]/g, "-"), name) : null;
    if (guess && fs.existsSync(guess)) return guess;
    if (!fs.existsSync(projects)) return null;
    for (const dir of fs.readdirSync(projects)) {
        const file = path.join(projects, dir, name);
        if (fs.existsSync(file)) return file;
    }
    return null;
}

// The last lines of a transcript, oldest first; the first, likely cut, is dropped.
function tailOf(file) {
    const size = fs.statSync(file).size;
    const start = Math.max(0, size - TAIL_BYTES);
    const handle = fs.openSync(file, "r");
    try {
        const buffer = Buffer.alloc(size - start);
        fs.readSync(handle, buffer, 0, buffer.length, start);
        const lines = buffer.toString("utf8").split(/\r?\n/).filter(Boolean);
        return start > 0 ? lines.slice(1) : lines;
    } finally {
        fs.closeSync(handle);
    }
}

// The project managers' heartbeats: { repository, at } each.
function heartbeats() {
    if (!fs.existsSync(MANAGERS)) return [];
    const beats = [];
    for (const name of fs.readdirSync(MANAGERS).filter((n) => n.endsWith(".json"))) {
        try {
            beats.push(JSON.parse(fs.readFileSync(path.join(MANAGERS, name), "utf8")));
        } catch {
            // Half written: the next tick writes it whole.
        }
    }
    return beats;
}

// The merge order <repository>'s project manager last reported: the one its newest verdict of the
// last week carried in Backlog's digest (list_digest), or null when it reported none.
async function mergeOrderOf(repository) {
    try {
        const since = new Date(Date.now() - MERGE_ORDER_WINDOW_MS).toISOString();
        const read = await backlog.call("list_digest", { repository, kind: "verdict", since });
        return reportedMergeOrder({ repository, order: read?.mergeOrder ?? null }, repository);
    } catch {
        // No digest to read: oldest first.
        return null;
    }
}

// The branches the working sessions the port lists have checked out — this orchestrator's, by their
// worktree, and the person's own Claude terminals, by their folder: a pull request on one of them is
// watched, that session keeps it level.
async function workingBranches(listed) {
    const branches = new Set();
    let rows = [];
    try {
        rows = terminals();
    } catch {
        // No terminal list: the person's own sessions are not read this time.
    }
    for (const row of listed.filter((r) => !r.archived)) {
        const record = records.all().find((r) => r.transcriptId === row.id);
        const folder = record?.folder ?? rows.find((t) => t.address === row.id)?.cwd;
        if (!folder) continue;
        let state = null;
        try {
            state = await host.state(row.id);
        } catch {
            continue;
        }
        if (state !== "working") continue;
        const current = run("git", ["-C", folder, "branch", "--show-current"]);
        if (current.status === 0 && current.stdout.trim()) branches.add(current.stdout.trim());
    }
    return branches;
}

// Records, against each session this orchestrator started in `folder`'s repository and still in its
// tab, the open pull request whose branch its worktree has checked out, working or parked
// (orchestrator-logic.mjs): the mend below reads it as watched until the session's tab ends.
async function watchPullRequests(folder) {
    const repository = gh(folder, ["repo", "view", "--json", "nameWithOwner"]).nameWithOwner;
    const pullRequests = gh(folder, ["pr", "list", "--state", "open", "--limit", "100", "--json", "number,isCrossRepository,headRefName"]);
    const branchOf = (worktree) => {
        const current = run("git", ["-C", worktree, "branch", "--show-current"]);
        return current.status === 0 && current.stdout.trim() ? current.stdout.trim() : null;
    };
    return recordWatchedPullRequests({ repository, pullRequests, host, records, branchOf });
}

// The sessions counted against `sessions`: the working ones started here, the working fixers —
// update fixers among them — and the plans' working children.
async function counts() {
    const counted = await countSessions({ host, own });
    const updaters = await updatersWorking(host);
    return { working: Math.max(0, counted.working - updaters), fixers: counted.fixers + updaters, ...planLoad({ records, rows: terminals() }) };
}

// The room left now under `sessions` (roomLeft), with what it was worked out from.
async function roomNow(given, sessions) {
    const counted = await counts();
    const startsSince = startsThisTick(tickLog.peek());
    return { ...counted, startsSince, room: roomLeft({ sessions, capacity: given?.capacity ?? null, ...counted, startsSince }) };
}

// A step's [max]: the room left, a given max only lowering it.
async function maxOf(given, sessions, max) {
    const { room } = await roomNow(given, sessions);
    return max === undefined ? room : Math.min(room, Number(max));
}

// The arguments with `--limits <file>`, `--plans <n>` and `--sessions <n>` taken out, what that
// file holds (or null), the plans limit and the sessions limit.
function optionsOf(argv) {
    let args = [...argv];
    let given = null;
    let plans = DEFAULTS.plans;
    const at = args.indexOf("--limits");
    if (at >= 0) {
        const file = String(args[at + 1] ?? "").replace(/^@/, "");
        given = file ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
        args = [...args.slice(0, at), ...args.slice(at + 2)];
    }
    const whole = (name) => {
        const p = args.indexOf(name);
        if (p < 0) return null;
        const n = Number(args[p + 1]);
        if (!Number.isInteger(n) || n < 0) throw new Error(`${name} takes a whole number, 0 or more.`);
        args = [...args.slice(0, p), ...args.slice(p + 2)];
        return n;
    };
    plans = whole("--plans") ?? plans;
    const sessions = whole("--sessions") ?? DEFAULTS.sessions;
    // The entry's spend in tokens, or "none" when it could not be read: then the IDE's cap holds nothing.
    let entrySpent = undefined;
    const spent = args.indexOf("--entry-spent");
    if (spent >= 0) {
        const value = String(args[spent + 1] ?? "");
        if (value !== "none" && !/^\d+$/.test(value)) throw new Error("--entry-spent takes a whole number of tokens, or none.");
        entrySpent = value === "none" ? "none" : Number(value);
        args = [...args.slice(0, spent), ...args.slice(spent + 2)];
    }
    return { args, given, plans, sessions, entrySpent };
}

// The limits now: the check-in's, with the kill switch and the pauses list_session_requests
// answers, the red default branches last read, and the herdr IDE's quotas as the file stands.
async function currentLimits(given, listed = null) {
    const fresh = listed ?? (await backlog.call("list_session_requests", { state: "requested" }));
    return limitsFrom({ checkIn: given, listed: fresh, red: readRed(), quotas: quotasNow() });
}

async function main(argv) {
    const { args, given, plans: plansGiven, sessions: sessionsGiven, entrySpent } = optionsOf(argv);
    const [command, ...rest] = args;
    // The stricter of each argument and the IDE's quota of its name (local ADR 0094 §18).
    const ide = { ide: quotasNow() };
    const plans = quotaOf(ide, "plans", plansGiven);
    const sessions = quotaOf(ide, "sessions", sessionsGiven);
    const result = await step(command, rest, given, plans.limit, sessions.limit, { plansBy: plans.by, sessionsBy: sessions.by, entrySpent });
    if (["deliver", "dispatch", "mend", "route", "sessions", "red", "resume", "idle"].includes(command)) tickLog.add(command, result);
    return result;
}

async function step(command, rest, given, plans = DEFAULTS.plans, sessions = DEFAULTS.sessions, { plansBy, sessionsBy, entrySpent } = {}) {
    switch (command) {
        case "release":
            return { released: await releaseHeld({ backlog, dispatcher }) };
        case "deliver": {
            if (!mayDeliver(await currentLimits(given))) return { stopped: true, outcomes: [] };
            const pending = (await backlog.call("list_deliveries", { state: "pending" }))?.deliveries ?? [];
            const labelled = new Map();
            for (const id of new Set(pending.map((d) => d.desktopSessionId).filter(Boolean))) {
                const found = run("hc", ["ls", "--json", "--label", `claude.session=${id}`]);
                let address = null;
                try {
                    address = found.status === 0 ? JSON.parse(found.stdout)?.terminals?.find((t) => t.state === "live")?.address : null;
                } catch {
                    // Not herdr's answer: that delivery has no labelled terminal.
                }
                if (address) labelled.set(id, address);
            }
            const outcomes = await deliverAnswers({ backlog, host, dispatcher, target: (d) => deliveryTarget(d, { records, labelled }) });
            // A delivery names no repository: the session it went to does, in this orchestrator's records.
            const repositoryOf = (id) => {
                const delivery = pending.find((d) => d.id === id);
                const session = delivery?.desktopSessionId ?? delivery?.sessionId ?? null;
                return records.all().find((r) => r.transcriptId === session)?.repository ?? null;
            };
            return { outcomes: outcomes.map((o) => ({ ...o, repository: repositoryOf(o.id) })) };
        }
        case "count":
            // A plan's children are no request started here, yet they count toward `sessions`.
            // An update fixer is no request either: it counts among the fixers, as a red pull request's does.
            return counts();
        case "room":
            return { ...(await roomNow(given, sessions)), sessions, sessionsBy };
        case "red": {
            const [folder, maxGiven] = rest;
            const repo = gh(folder, ["repo", "view", "--json", "nameWithOwner,defaultBranchRef"]);
            const repository = repo.nameWithOwner;
            const branch = repo.defaultBranchRef?.name ?? "main";
            const head = gh(folder, ["api", `repos/${repository}/commits/${branch}`, "--jq", "{sha: .sha}"]).sha;
            const runs = gh(folder, ["api", `repos/${repository}/commits/${head}/check-runs?per_page=100`, "--jq", "[.check_runs[] | {status, conclusion}]"]);
            const statuses = gh(folder, ["api", `repos/${repository}/commits/${head}/status`, "--jq", "[.statuses[] | {state}]"]);
            const reading = redBranchOf({ repository, branch, head, checks: [...runs, ...statuses] });
            writeRed(reading);
            if (!reading.red) return { ...reading, outcome: "green" };
            const fixer = branchFixerFor(reading, await host.list());
            if (fixer.skip) return { ...reading, outcome: fixer.skip };
            if ((await maxOf(given, sessions, maxGiven)) < 1) return { ...reading, outcome: "no-room" };
            const started = withStartAccount(await startBranchFixer(fixer, { host, folder, limits: await currentLimits(given) }), records);
            if (started.sessionId) records.put({ transcriptId: started.sessionId, repository, kind: "fixer" });
            return { ...reading, ...started };
        }
        case "dispatch": {
            // The title as given, or read from a file when given as @<file>: an apostrophe survives no shell quoting.
            const [id, ...words] = rest;
            // `titleArg`, never `given`: that name is the --limits check-in currentLimits reads below.
            const titleArg = words.join(" ");
            const title = titleArg.startsWith("@") ? fs.readFileSync(titleArg.slice(1), "utf8").trim() : titleArg;
            const listed = await backlog.call("list_session_requests", { state: "requested" });
            if (listed?.paused) return { id, outcome: "paused" };
            const request = (listed?.requests ?? []).find((r) => r.id === id);
            if (!request) return { id, outcome: "gone" };
            const limits = await currentLimits(given, listed);
            // A request Backlog holds answers its hold; any other starts only into the room left.
            if (!holdOf(request, limits) && (await roomNow(given, sessions)).room < 1) return { id, outcome: "no-room" };
            const running = request.kind === "plan" ? planLoad({ records, rows: terminals() }).plans : 0;
            return withStartAccount(await dispatchWithinLimits(request, { backlog, host, dispatcher, title: title ?? "", limits, plans: { plans, running, by: plansBy }, record, entrySpent }), records);
        }
        case "resume": {
            const max = await maxOf(given, sessions, rest[0]);
            const rows = terminals();
            const limits = await currentLimits(given);
            const now = Date.now();
            const outcomes = [];
            let resumed = 0;
            for (const r of records.all().filter((x) => x.folder && now - (x.startedAt ?? 0) <= RESUME_WINDOW_MS)) {
                const file = transcriptOf(r);
                const limit = file ? usageLimitOf(tailOf(file)) : null;
                if (!limit) {
                    if (r.usageLimit) records.put({ transcriptId: r.transcriptId, usageLimit: null });
                    continue;
                }
                const row = runningRowOf(r, rows, now);
                const decision = resumeDecision({ record: r, limit, row, now });
                if (decision.action === "done") continue;
                const base = { transcriptId: r.transcriptId, title: r.title ?? null, repository: r.repository ?? null };
                records.put({ transcriptId: r.transcriptId, usageLimit: { at: limit.at, resetsAt: limit.resetsAt } });
                if (decision.action === "wait") {
                    outcomes.push({ ...base, outcome: "wait", resetsAt: new Date(decision.resetsAt).toISOString() });
                    continue;
                }
                const held = backlogHoldOf(r.repository, limits);
                if (held) {
                    outcomes.push({ ...base, outcome: "held", ...held });
                    continue;
                }
                if (resumed >= Number(max)) {
                    outcomes.push({ ...base, outcome: "no-room" });
                    continue;
                }
                try {
                    if (decision.action === "send") {
                        const sent = await host.deliver(r.transcriptId, RESUME_MESSAGE);
                        if (sent?.delivered !== true) throw new Error(sent?.reason ?? "hc send refused it");
                    } else {
                        await host.relaunch(r.transcriptId);
                    }
                    records.put({ transcriptId: r.transcriptId, usageLimit: null, resumedFrom: limit.at });
                    resumed += 1;
                    outcomes.push({ ...base, outcome: decision.action === "send" ? "sent" : "relaunched" });
                } catch (failure) {
                    outcomes.push({ ...base, outcome: "error", reason: failure?.message ?? String(failure) });
                }
            }
            return { outcomes };
        }
        case "idle": {
            const [minutes = String(DEFAULTS.idleMinutes)] = rest;
            const rows = terminals();
            const now = Date.now();
            const managers = managersCheckedIn(heartbeats(), now);
            const idle = [];
            for (const r of records.all()) {
                const row = r.terminal ? rows.find((t) => t.address === r.terminal) : null;
                const file = row ? transcriptOf(r) : null;
                const lastActivity = file ? fs.statSync(file).mtimeMs : null;
                const flagged = idleOf({ record: r, row, lastActivity, now, managers, idleMinutes: Number(minutes) });
                if (flagged) idle.push(flagged);
            }
            return { idle };
        }
        case "flagged": {
            // Recorded only once the idle notification was sent, so a refused one is sent again.
            const [transcriptId] = rest;
            if (!transcriptId) throw new Error("usage: herdr-call.mjs flagged <transcript id>");
            const record = records.all().find((r) => r.transcriptId === transcriptId);
            if (!record) throw new Error(`no session ${transcriptId} in the orchestrator's records`);
            const idleFlaggedAt = Date.now();
            records.put({ transcriptId, idleFlaggedAt });
            return { transcriptId, idleFlaggedAt: new Date(idleFlaggedAt).toISOString() };
        }
        case "mend": {
            const [folder, maxGiven] = rest;
            // Two fixers a tick at most, within the room left; a given max only lowers that.
            const max = mendMax((await roomNow(given, sessions)).room, maxGiven);
            // First each session this orchestrator started learns the pull request its worktree has
            // checked out, working or parked, so the mend below reads it as watched until its tab ends.
            // A read that fails is said once; the mend still runs.
            let watchFailure = null;
            try {
                await watchPullRequests(folder);
            } catch (failure) {
                watchFailure = { folder, outcome: "error", reason: `recording watched pull requests: ${failure?.message ?? String(failure)}` };
            }
            const sessions = path.join(os.tmpdir(), `herdr-orchestrator-sessions-${process.pid}.json`);
            fs.writeFileSync(sessions, JSON.stringify(await host.list()));
            const red = run(process.execPath, [path.join(HERE, "red-bot-prs.mjs"), folder, "--sessions", sessions]);
            fs.rmSync(sessions, { force: true });
            if (red.status !== 0) throw new Error(red.stderr.trim() || `red-bot-prs exited ${red.status}`);
            const limits = await currentLimits(given);
            const outcomes = watchFailure ? [watchFailure] : [];
            let started = 0;
            for (const line of red.stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))) {
                if (!line.brief || started >= Number(max)) {
                    outcomes.push({ repository: line.repository, number: line.number, outcome: line.skip ?? "held" });
                    continue;
                }
                try {
                    const outcome = withStartAccount(await startFixerWithinLimits(line, { host, folder, limits }), records);
                    if (outcome.outcome === "started") {
                        started += 1;
                        records.put({ transcriptId: outcome.sessionId, repository: line.repository, kind: "fixer" });
                    }
                    outcomes.push(outcome);
                } catch (failure) {
                    outcomes.push({ repository: line.repository, number: line.number, outcome: "error", reason: failure?.message ?? String(failure) });
                }
            }
            // Then the pull requests a merge into the default branch left behind, in the project
            // manager's merge order, with the room the red ones left.
            // A read that fails is said once; the red pull requests' outcomes above still report.
            let updaters = [];
            try {
                const repo = gh(folder, ["repo", "view", "--json", "nameWithOwner,defaultBranchRef"]);
                const branch = repo.defaultBranchRef?.name ?? "main";
                const baseHead = gh(folder, ["api", `repos/${repo.nameWithOwner}/commits/${branch}`, "--jq", "{sha: .sha}"]).sha;
                // Behind by the REST compare of the default branch's head and each head (ADR 0094 §6).
                const open = await withBehindBy(gh(folder, ["pr", "list", "--state", "open", "--base", branch, "--limit", "100", "--json", BEHIND_FIELDS]), branch, (pr) =>
                    gh(folder, ["api", `repos/${repo.nameWithOwner}/compare/${baseHead}...${pr.headRefOid}`, "--jq", ".behind_by"]),
                );
                const listed = await host.list();
                updaters = updatersFor({ repository: repo.nameWithOwner, branch, baseHead, pullRequests: open, sessions: listed, records: records.all(), watched: await workingBranches(listed), order: await mergeOrderOf(repo.nameWithOwner) });
            } catch (failure) {
                outcomes.push({ folder, update: true, outcome: "error", reason: failure?.message ?? String(failure) });
            }
            for (const fixer of updaters) {
                if (fixer.skip || started >= Number(max)) {
                    outcomes.push({ repository: fixer.repository, number: fixer.number, update: true, outcome: fixer.skip ?? "no-room" });
                    continue;
                }
                try {
                    const outcome = withStartAccount(await startUpdater(fixer, { host, folder, limits }), records);
                    if (outcome.outcome === "started") {
                        started += 1;
                        records.put({ transcriptId: outcome.sessionId, repository: fixer.repository, kind: "fixer", pullRequest: fixer.number, baseHead: fixer.baseHead });
                    }
                    outcomes.push(outcome);
                } catch (failure) {
                    outcomes.push({ repository: fixer.repository, number: fixer.number, update: true, outcome: "error", reason: failure?.message ?? String(failure) });
                }
            }
            return { outcomes };
        }
        case "route":
            return routeInbox({ inbox: fileInbox(INBOX), limits: await currentLimits(given), capacity: given?.capacity ?? null });
        case "sessions":
            return { sessions: await dispatchedSessions({ host, records }) };
        case "report": {
            const done = tickLog.take();
            const of = (name) => done.filter((d) => d.command === name).map((d) => d.result);
            const report = tickReport({
                at: `${new Date().toISOString().slice(11, 16)} UTC`,
                limits: await currentLimits(given),
                dispatched: of("dispatch"),
                delivered: of("deliver").flatMap((r) => r.outcomes ?? []),
                mended: of("mend").flatMap((r) => r.outcomes ?? []),
                routed: of("route").flatMap((r) => r.routed ?? []),
                sessions: of("sessions").at(-1)?.sessions ?? (await dispatchedSessions({ host, records })),
                red: of("red"),
                resumed: of("resume").flatMap((r) => r.outcomes ?? []),
                idle: of("idle").at(-1)?.idle ?? [],
            });
            return { report };
        }
        case "list":
            return host.list();
        case "state":
            return { id: rest[0], state: await host.state(rest[0]) };
        default:
            throw new Error("usage: herdr-call.mjs [--limits <file>] [--plans <n>] [--sessions <n>] [--entry-spent <n>|none] release | deliver | count | room | red <clone folder> [max] | dispatch <request id> <title>|@<file> | resume [max] | mend <clone folder> [max] | idle [minutes] | flagged <transcript id> | route | sessions | report | list | state <id>");
    }
}

main(process.argv.slice(2)).then(
    (result) => console.log(JSON.stringify(result)),
    (failure) => {
        console.error(failure?.message ?? String(failure));
        process.exit(1);
    },
);
