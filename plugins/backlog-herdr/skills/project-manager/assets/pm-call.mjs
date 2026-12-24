#!/usr/bin/env node
// The project manager's steps, one command each (local ADR 0094 §16 and §17). It queues nothing:
//
//   node pm-call.mjs tick <owner/name> --session <id> [--every <min>]   check in, then what this tick acts on
//   node pm-call.mjs watch <owner/name> @runs.json [--stall <min>]      its stuck sessions and blocked runs
//   node pm-call.mjs steer <owner/name> <session id> @file              send a steer to its terminal (hc send)
//   node pm-call.mjs followed <owner/name> <run id> @file               record a blocked run's follow-up
//   node pm-call.mjs close <owner/name>                                 move entries whose pull request merged to Done
//   node pm-call.mjs release <owner/name> --session <id>                release what its finished sessions used
//   node pm-call.mjs prs <owner/name>                                   its open pull requests with a new head, and the merge order
//   node pm-call.mjs verdict <owner/name> <number> @file                record one verdict for a pull request's head commit
//   node pm-call.mjs noted <owner/name> <number>                        record its verdict note against the entry (comment)
//   node pm-call.mjs gates <owner/name>                                 the gates Backlog holds for it, each routed
//   node pm-call.mjs facts <owner/name> <run id> @file [--gate-provider <p>] [--gate-model <m>]
//                                                                       a held gate's scripted checks, for its judge
//   node pm-call.mjs decide <owner/name> <run id> [@judge] [--gate-provider <p>] [--gate-model <m>]
//                                                                       approve the gate, or pass it to the person
//   node pm-call.mjs answer <owner/name> <question id> @file            answer through Backlog's answer flow
//   node pm-call.mjs up <owner/name> <question id>                      pass a question up: the orchestrator's inbox
//   node pm-call.mjs settle <owner/name> <question id>                  remove an inbox file once acted on
//   node pm-call.mjs person <owner/name> <question id>                  leave a question to the person
//   node pm-call.mjs digest <owner/name> [--since <iso>]                the digest's lines, today's by default
//   node pm-call.mjs call <owner/name> <tool> [@args]                    one read, or notify, under its grant
//
// Backlog is reached under the repository's own project manager grant (pm-grant.mjs), which
// reaches its repository alone and holds no start_session; herdr through `hc`, GitHub through
// `gh`, read only. A question passed up is one JSON file in
// ~/.config/herdr-app/backlog/orchestrator-inbox/, in the shape orchestrator-logic.mjs routes and
// answers in place; `tick` reads the answered ones back. The decisions are pm-logic.mjs'. Each
// command prints JSON and exits 0, or prints why on stderr and exits 1.
//
// Every call to Backlog is under that grant; nothing here reaches the person's own backlog server.
// The digest is the app's (record_digest, list_digest), the one the project manager's loop card
// shows: the app records each answer, with its settledBy line, and each gate approved from the call
// itself, and this records each steer, verdict — with its pull request, head commit and the merge
// order then, which the orchestrator's mend reads back (local ADR 0094 §6) — gate passed to the
// person and follow-up. Per repository, ~/.config/herdr-app/backlog/project-manager/<owner__name>.json
// keeps what it routed, steered and followed up, so nothing is weighed or sent twice, the limits its
// last check-in read, and the sessions it released (`released`, by transcript id); beside it, its
// heartbeat (checked-in/<owner__name>.json, which the orchestrator's liveness reads). It reads the
// orchestrator's orchestrator-sessions.json to find its repository's sessions and never writes it.
// Release (local ADR 0094 §16 item 9) runs herdr-host.mjs' cleanUp — `git worktree remove`,
// `docker` and `herdr-app do tab.close` — on its own repository's finished sessions, execute-plan's
// children in plan-children.json included, which it reads and never writes; beyond that,
// nothing here writes into a repository, and nothing here writes to GitHub: `gh` is only read.
//
// BACKLOG_HERDR_PM_CALL, a script run as `node <script> <tool> <arguments as JSON>` that prints
// the result, stands in for the grant in tests; BACKLOG_HERDR_PM_GH, BACKLOG_HERDR_PM_GIT,
// BACKLOG_HERDR_PM_HC, BACKLOG_HERDR_PM_DOCKER and BACKLOG_HERDR_PM_HERDR_APP, scripts run as
// `node <script> <arguments…>`, for `gh`, `git`, `hc`, `docker` and `herdr-app`.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { appHomeFrom, claudeFolders, repositoryOfOrigin, settingsFrom, settingsPath } from "../../execute-plan/assets/agent-settings.mjs";
import { labelsOf } from "../../execute-plan/assets/plan-children.mjs";
import { herdrHost, planParentsOf, sendOutcome } from "../../orchestrator/assets/herdr-host.mjs";
import { limitsFrom, quotasPath, readQuotas, stoppedBy } from "../../orchestrator/assets/orchestrator-logic.mjs";
import { callAsProjectManager } from "./pm-grant.mjs";
import {
    CLOSABLE_STATUSES,
    blockedOf,
    checkInOf,
    closableEntries,
    closingPullRequests,
    answerArgsOf,
    digestLineOf,
    approvedByManager,
    decideGateArgsOf,
    filesOf,
    gateChecksOf,
    gateJudgeOf,
    gateDecisionOf,
    gateRouteOf,
    MAX_HEARTBEAT_MINUTES,
    mergeOrderOf,
    minutesOf,
    overlapOf,
    readinessOf,
    reviewTargetsOf,
    verdictNoteOf,
    verdictRefusal,
    mergedSinceOf,
    passUpOf,
    planChildRecordsOf,
    pullRequestOfRecord,
    releaseEnded,
    releaseLine,
    returnedOf,
    routeAll,
    sessionOf,
    STALL_MINUTES,
    steerRefusal,
    stuckOf,
    watchListOf,
    worktreeGone,
} from "./pm-logic.mjs";

const CONFIG = path.join(os.homedir(), ".config", "herdr-app", "backlog");
const STATE_DIR = path.join(CONFIG, "project-manager");
const INBOX = path.join(CONFIG, "orchestrator-inbox");
const CHECKED_IN = path.join(STATE_DIR, "checked-in");
// What the orchestrator started, fixers included: the sessions list_sessions may not place in the clone.
const ORCHESTRATED = path.join(CONFIG, "orchestrator-sessions.json");
// What execute-plan started: its children, kept by children-call.mjs; read only, for Release.
const PLAN_CHILDREN = path.join(CONFIG, "plan-children.json");
// The herdr IDE's quotas (local ADR 0094 §18, §20), under herdr's app home, read afresh at each use.
const QUOTAS = quotasPath(appHomeFrom(process.env, os.homedir()));
const quotasNow = () => readQuotas(() => fs.readFileSync(QUOTAS, "utf8"));

// `gh`, `git`, `hc`, `docker` and `herdr-app` may be stood in for by a script (tests).
const STAND_IN = { gh: "BACKLOG_HERDR_PM_GH", git: "BACKLOG_HERDR_PM_GIT", hc: "BACKLOG_HERDR_PM_HC", docker: "BACKLOG_HERDR_PM_DOCKER", "herdr-app": "BACKLOG_HERDR_PM_HERDR_APP" };

const run = (command, args) => {
    const fake = STAND_IN[command] ? process.env[STAND_IN[command]] : null;
    if (fake) [command, args] = [process.execPath, [fake, ...args]];
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    // 127 only for a program that is not there; a timeout or any other spawn failure is 124, so
    // Release never reads a docker that hangs as no docker at all.
    if (answer.error) return { status: answer.error.code === "ENOENT" ? 127 : 124, stdout: "", stderr: answer.error.message };
    return { status: answer.status ?? 1, stdout: answer.stdout ?? "", stderr: answer.stderr ?? "" };
};

// One tool call under the project manager grant: its result, or a thrown reason.
async function call(repository, tool, args = {}) {
    const fake = process.env.BACKLOG_HERDR_PM_CALL;
    if (!fake) return callAsProjectManager(repository, tool, args);
    const answer = run(process.execPath, [fake, tool, JSON.stringify(args)]);
    if (answer.status !== 0) throw new Error(answer.stderr.trim() || `${tool} failed (${answer.status}).`);
    return JSON.parse(answer.stdout);
}

const fileName = (repository) => String(repository).replace(/[^\w.-]+/g, "__");
const stateFile = (repository) => path.join(STATE_DIR, `${fileName(repository)}.json`);

function readState(repository) {
    const file = stateFile(repository);
    const held = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    return { passed: {}, steered: {}, followed: {}, watch: [], reviewed: {}, verdicts: {}, notes: {}, prs: [], held: [], facts: {}, gates: {}, limits: null, ...held };
}

function writeState(repository, state) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(stateFile(repository), JSON.stringify(state, null, 2));
}

function recordPassed(repository, questionId, to, why = null) {
    const state = readState(repository);
    state.passed[questionId] = { to, why, at: new Date().toISOString() };
    writeState(repository, state);
}

const passedOf = (state) => new Map(Object.entries(state.passed ?? {}).map(([id, v]) => [id, v.to]));

// One step of the tick in the app's digest, under its grant: the line as recorded.
async function record(line) {
    return call(line.repository, "record_digest", digestLineOf(line));
}

// The same, for a step already taken that cannot be taken back: a digest that cannot be written
// is said, never thrown, so the step is not taken twice.
async function recordAfter(line) {
    try {
        return { digest: await record(line), digestError: null };
    } catch (failure) {
        return { digest: null, digestError: failure?.message ?? String(failure) };
    }
}

// This project manager's heartbeat, one file per repository, with the pace it checked in with:
// the orchestrator flags a long-idle session only for a repository whose project manager has not
// ticked within that pace and its grace (local ADR 0094 §15).
function heartbeat(repository, heartbeatMinutes) {
    fs.mkdirSync(CHECKED_IN, { recursive: true });
    fs.writeFileSync(path.join(CHECKED_IN, `${fileName(repository)}.json`), JSON.stringify({ repository, at: new Date().toISOString(), heartbeatMinutes }));
}

// The orchestrator's records for this repository, each with its transcript's last write.
function orchestrated(repository) {
    if (!fs.existsSync(ORCHESTRATED)) return [];
    let records;
    try {
        records = JSON.parse(fs.readFileSync(ORCHESTRATED, "utf8"));
    } catch {
        return [];
    }
    return (Array.isArray(records) ? records : [])
        .filter((r) => r?.transcriptId && String(r.repository ?? "").toLowerCase() === repository.toLowerCase())
        .map((r) => ({ ...r, lastActivityAt: transcriptWrite(r) }));
}

// The orchestrator's records of this repository's sessions and execute-plan's of its children
// (plan-children.json), read only: herdr-host.mjs' cleanUp runs over them, and each write it makes —
// the terminal it found, the session released — goes to this project manager's own state
// (`released`, `terminals`), never to either file.
// A terminal it found is kept with when it was found, and stands for the record's only while the
// orchestrator records none, it is not the one the session was resumed away from
// (`previousTerminal`), and it was found after the session last started (`startedAt`). A record
// resumed — `previousTerminal` written — whose new terminal the orchestrator has not recorded yet
// is live: it is left out, so nothing of it is released.
function keptTerminal(record, kept) {
    const found = typeof kept === "string" ? { address: kept, at: null } : kept;
    if (!found?.address || found.address === record.previousTerminal) return null;
    if (Number.isFinite(record.startedAt) && !(Number.isFinite(found.at) && found.at >= record.startedAt)) return null;
    return found.address;
}

function releaseRecords(repository) {
    const mine = (file) => {
        if (!fs.existsSync(file)) return [];
        const held = JSON.parse(fs.readFileSync(file, "utf8"));
        return (Array.isArray(held) ? held : []).filter((r) => r?.transcriptId && String(r.repository ?? "").toLowerCase() === repository.toLowerCase());
    };
    // execute-plan's store is newer than this Release: one that cannot be read is said on stderr and
    // its children wait, while the orchestrator's sessions are still released.
    const children = () => {
        try {
            return mine(PLAN_CHILDREN);
        } catch (failure) {
            console.error(`Plan children are not released this time: ${PLAN_CHILDREN}: ${failure?.message ?? String(failure)}`);
            return [];
        }
    };
    const recorded = () => [...mine(ORCHESTRATED), ...children()];
    return {
        all() {
            const { released = {}, terminals = {} } = readState(repository);
            return recorded()
                .map((r) => ({ ...r, terminal: r.terminal ?? keptTerminal(r, terminals[r.transcriptId]) ?? null }))
                .filter((r) => r.terminal || !("previousTerminal" in r))
                .map((r) => ({ ...r, ...(released[r.transcriptId]?.cleanedAt ? { cleanedAt: released[r.transcriptId].cleanedAt } : {}) }));
        },
        put({ transcriptId, terminal, cleanedAt }) {
            const state = readState(repository);
            if (terminal) state.terminals = { ...(state.terminals ?? {}), [transcriptId]: { address: terminal, at: Date.now() } };
            if (cleanedAt) state.released = { ...(state.released ?? {}), [transcriptId]: { cleanedAt, at: new Date().toISOString() } };
            writeState(repository, state);
        },
        // A terminal kept for a record the orchestrator has since given its own is dropped.
        prune() {
            const state = readState(repository);
            const own = new Set(recorded().filter((r) => r.terminal).map((r) => r.transcriptId));
            const kept = Object.entries(state.terminals ?? {}).filter(([id]) => !own.has(id));
            if (kept.length === Object.keys(state.terminals ?? {}).length) return;
            state.terminals = Object.fromEntries(kept);
            writeState(repository, state);
        },
    };
}

// Release (local ADR 0094 §16 item 9): each of its repository's sessions whose pull request merged or
// closed and whose tab ended, through herdr-host.mjs' cleanUp. The limits are read now, by a check-in
// under its grant — never the last tick's — and nothing is released while the kill switch or the
// herdr IDE's Stop all is on or when they cannot be read.
async function release(repository, rest = []) {
    const sessionId = optionOf(rest, "session", process.env.CLAUDE_CODE_SESSION_ID ?? null);
    const held = (why) => ({ repository, stopped: false, held: why, outcomes: [], line: null });
    if (!sessionId) return held("the limits cannot be read: release needs --session <this session's id> to check in");
    let limits;
    try {
        limits = limitsFrom({ checkIn: await call(repository, "check_in", { kind: "project-manager", sessionId, state: "working", repository }), quotas: quotasNow() });
    } catch (failure) {
        return held(`the limits cannot be read: ${failure?.message ?? String(failure)}`);
    }
    if (!limits) return held("the limits cannot be read: the check-in answered none");
    const records = releaseRecords(repository);
    records.prune();
    const host = herdrHost({ run, records, newId: () => { throw new Error("Release starts no session."); }, launcher: "" });
    const answer = await releaseEnded({ host, records, repository, limits, pullRequestOf: (record) => pullRequestOfRecord(record, { run, repositoryOf: () => repository }) });
    return { repository, ...answer, line: releaseLine(answer.outcomes) };
}

// The herdr children of its recorded plan sessions whose worktree is in this repository, each with
// its transcript's last write: `hc ls --all` for the rows whose parent is a plan's terminal, one it was
// resumed away from included (planParentsOf), `hc get` for each child's labels, its worktree's origin
// for its repository. herdr not answering adds none.
function planChildren(repository, records) {
    if (!records.some((r) => r.kind === "plan")) return [];
    const listed = run("hc", ["ls", "--json", "--all"]);
    let rows;
    try {
        rows = listed.status === 0 ? JSON.parse(listed.stdout)?.terminals : null;
    } catch {
        rows = null;
    }
    if (!Array.isArray(rows)) return [];
    const parents = planParentsOf(records, rows);
    const children = rows.filter((row) => row?.address && parents.has(String(row.parent)));
    const labels = {};
    const repositories = {};
    for (const child of children) {
        const got = run("hc", ["get", child.address, "--json"]);
        try {
            labels[child.address] = got.status === 0 ? labelsOf(got.stdout) : {};
        } catch {
            labels[child.address] = {};
        }
        if (child.cwd && !(child.cwd in repositories)) {
            const origin = run("git", ["-C", child.cwd, "remote", "get-url", "origin"]);
            repositories[child.cwd] = origin.status === 0 ? repositoryOfOrigin(origin.stdout) : null;
        }
    }
    // A child runs under the account its clone chose: its transcript is looked for under the plan's
    // account first, then ~/.claude and every account the person configured (agent-settings.json).
    const folders = accountFolders();
    return planChildRecordsOf({ records, rows: children, labels, repositories, repository }).map((r) => ({
        ...r,
        lastActivityAt: [r.configDir, ...folders].filter(Boolean).reduce((found, configDir) => found ?? transcriptWrite({ ...r, configDir }), null),
    }));
}

// ~/.claude and each account folder herdr's agent settings name.
function accountFolders() {
    let text = null;
    try {
        text = fs.readFileSync(settingsPath(path.join(os.homedir(), ".config", "herdr-app")), "utf8");
    } catch {
        text = null;
    }
    return claudeFolders(settingsFrom(text, { home: os.homedir() }), os.homedir());
}

// A recorded session's transcript's last write: <config dir>/projects/<folder as Claude names it>/<id>.jsonl,
// else the first projects folder holding <id>.jsonl, as the orchestrator's transcriptOf finds it.
function transcriptWrite(r) {
    const projects = path.join(r.configDir ?? path.join(os.homedir(), ".claude"), "projects");
    const name = `${r.transcriptId}.jsonl`;
    const guess = r.folder ? path.join(projects, String(path.resolve(r.folder)).replace(/[^A-Za-z0-9]/g, "-"), name) : null;
    let file = guess && fs.existsSync(guess) ? guess : null;
    if (!file && fs.existsSync(projects)) {
        file = fs.readdirSync(projects).map((dir) => path.join(projects, dir, name)).find((f) => fs.existsSync(f)) ?? null;
    }
    return file ? new Date(fs.statSync(file).mtimeMs).toISOString() : null;
}

// The repositories this machine's agents work in, from the orchestrator's records and the project
// managers' heartbeats: a question naming another of them crosses projects.
function knownRepositories(repository) {
    const known = new Set([repository]);
    try {
        for (const r of fs.existsSync(ORCHESTRATED) ? JSON.parse(fs.readFileSync(ORCHESTRATED, "utf8")) : []) if (r?.repository) known.add(String(r.repository));
    } catch {
        // An unreadable record names none.
    }
    if (fs.existsSync(CHECKED_IN)) {
        for (const name of fs.readdirSync(CHECKED_IN).filter((n) => n.endsWith(".json"))) {
            try {
                const beat = JSON.parse(fs.readFileSync(path.join(CHECKED_IN, name), "utf8"));
                if (beat?.repository) known.add(String(beat.repository));
            } catch {
                // Half written: the next tick writes it whole.
            }
        }
    }
    return [...known];
}

const optionOf = (rest, name, fallback = null) => {
    const at = rest.indexOf(`--${name}`);
    return at >= 0 && rest[at + 1] !== undefined ? rest[at + 1] : fallback;
};

// A minutes option, refused before any call when it is not whole minutes (pm-logic minutesOf). Given
// with no value, or followed straight by another option, it reads as "" and is refused too.
const minutesOptionOf = (rest, name, fallback, max) => {
    const at = rest.indexOf(`--${name}`);
    const value = at < 0 ? undefined : rest[at + 1] === undefined || String(rest[at + 1]).startsWith("--") ? "" : rest[at + 1];
    return minutesOf(value, { option: name, fallback, max });
};

const readFileArg = (spec) => JSON.parse(String(spec ?? "").startsWith("@") ? fs.readFileSync(spec.slice(1), "utf8") : String(spec ?? "{}"));

async function tick(repository, rest) {
    const sessionId = optionOf(rest, "session", process.env.CLAUDE_CODE_SESSION_ID ?? null);
    if (!sessionId) throw new Error("tick needs --session <this session's id> for its check-in.");
    const every = minutesOptionOf(rest, "every", 30, MAX_HEARTBEAT_MINUTES);
    // A check-in that fails holds nothing back: the tick carries on and says so (standing-session.md).
    let checkIn;
    let limits = null;
    const quotas = quotasNow();
    try {
        const answer = await call(repository, "check_in", { kind: "project-manager", sessionId, state: "working", heartbeatMinutes: every, repository });
        checkIn = checkInOf(answer, repository);
        limits = limitsFrom({ checkIn: answer, quotas });
    } catch (failure) {
        checkIn = { command: null, stop: false, pause: false, repositoryPaused: false, failed: failure?.message ?? String(failure) };
        limits = limitsFrom({ quotas });
    }
    // The herdr IDE's Stop all ends the tick and the loop as the kill switch does (local ADR 0094 §20).
    if (stoppedBy(limits) === "stop-all") checkIn = { ...checkIn, stop: true, pause: false, stopAll: true };
    // Said each tick until the file reads again (local ADR 0094 §18).
    if (quotas?.problems?.length) checkIn = { ...checkIn, quotas: { read: quotas.read, problems: quotas.problems } };
    // The budget and caps a gate is judged against (ADR 0094 §17 and §18); unread, no gate is approved.
    const kept = readState(repository);
    kept.limits = limits;
    writeState(repository, kept);
    if (checkIn.stop) return { repository, checkIn };
    // A paused tick still beats, so the orchestrator does not take its sessions for unwatched.
    heartbeat(repository, every);
    if (checkIn.pause) return { repository, checkIn };

    const listed = (await call(repository, "list_sessions", { repository }))?.sessions ?? [];
    const records = orchestrated(repository);
    const own = watchListOf({ sessions: listed, records: [...records, ...planChildren(repository, records)] });
    // Nothing runs in a worktree that is gone, and Backlog can no longer place it: it is not watched.
    const watch = own.filter((s) => !worktreeGone(s.worktree, fs.existsSync));
    const state = readState(repository);
    state.watch = watch;
    writeState(repository, state);

    // Questions are routed for every session in the clone and every plan child, a gone worktree's included; only `watch` is steered.
    const sessions = new Set(own.map((s) => s.id));
    for (const s of listed) sessions.add(String(s.id));
    const hints = new Map(own.map((s) => [s.id, { plan: s.plan, title: s.entryTitle }]));
    const questions = routeAll((await call(repository, "list_needs_you", { repository }))?.questions ?? [], {
        repository,
        sessions,
        passed: passedOf(state),
        repositories: knownRepositories(repository),
    })
        .filter((r) => !r.already)
        .map((r) => ({
            id: r.question.id,
            title: r.question.title,
            summary: r.question.summary,
            answer: r.question.answer ?? null,
            route: r.route,
            why: r.why ?? null,
            session: r.session,
            entry: hints.get(r.session) ?? null,
        }));

    return {
        repository,
        checkIn,
        questions,
        // What the orchestrator answered of the questions passed up: act on each, then settle it.
        returned: returnedOf(readInbox(), repository),
        // The sessions to read runs for (list_runs on each worktree), then hand to `watch`.
        // A plan's child carries `parent`, its plan session, and `entryId`, the entry its label names.
        watch: watch.map(({ id, title, worktree, state: s, lastActivityAt, fixer, parent, entryId, plan, entryTitle }) => ({ id, title, worktree, state: s, lastActivityAt, fixer, parent, entryId, plan, entryTitle })),
    };
}

// The stuck sessions and the blocked runs, from the runs the model read for the last tick's watch list.
function watch(repository, rest) {
    const stall = minutesOptionOf(rest, "stall", STALL_MINUTES);
    const runsBySession = readFileArg(rest[0]);
    const state = readState(repository);
    const now = Date.now();
    const stuck = state.watch
        .map((session) => stuckOf({ session, runs: runsBySession[session.id] ?? [], now, stallMinutes: stall, steered: state.steered[session.id] ?? null }))
        .filter(Boolean);
    const blocked = blockedOf({ watched: state.watch, runsBySession, followed: new Set(Object.keys(state.followed)) });
    state.stuck = Object.fromEntries(stuck.map((s) => [s.session, s]));
    writeState(repository, state);
    return { repository, stallMinutes: stall, stuck, blocked };
}

// One steer to one of its own stuck sessions: `hc send` to the live terminal labelled
// claude.session=<id>, never --force, so a person's unfinished draft and a blocked program hold it.
async function steer(repository, sessionId, spec) {
    const { text, settledBy } = readFileArg(spec);
    const state = readState(repository);
    const stuck = state.stuck?.[sessionId];
    if (!state.watch.some((s) => s.id === sessionId)) throw new Error(`Session ${sessionId} is not one of ${repository}'s: steer only its own.`);
    if (!stuck) throw new Error(`Session ${sessionId} is not stuck in the last watch: steer only a stuck session.`);
    if (stuck.steer === false) throw new Error(`Session ${sessionId} was steered for this stuck spell already.`);
    const refused = steerRefusal(text);
    if (refused) throw new Error(`Not sent: ${refused}.`);
    if (!String(settledBy ?? "").trim()) throw new Error('A steer records the line that settled it: give "settledBy".');
    const found = run("hc", ["ls", "--json", "--label", `claude.session=${sessionId}`]);
    let address = null;
    try {
        address = found.status === 0 ? JSON.parse(found.stdout)?.terminals?.find((t) => t.state === "live")?.address : null;
    } catch {
        // Not herdr's answer: no labelled terminal.
    }
    if (!address) throw new Error(`No live herdr terminal is labelled claude.session=${sessionId}.`);
    const sent = sendOutcome(run("hc", ["send", "--json", address, String(text).trim()]));
    if (!sent.delivered) return { session: sessionId, sent: false, reason: sent.reason };
    state.steered[sessionId] = { why: stuck.why, stage: stuck.stage ?? null, passes: stuck.passes ?? null, at: new Date().toISOString() };
    writeState(repository, state);
    // Sent: it is not sent again for this stuck spell, whether or not the digest takes its line.
    const recorded = await recordAfter({ kind: "steer", repository, subject: sessionId, text: String(text).trim(), settledBy });
    return { session: sessionId, sent: true, why: stuck.why, ...recorded };
}

// A blocked run followed up: the person was notified with a proposal; recorded in the digest first,
// so a follow-up the digest refused is followed up again rather than lost.
async function followed(repository, runId, spec) {
    const { text = "", settledBy = "" } = spec ? readFileArg(spec) : {};
    const digest = await record({ kind: "follow-up", repository, subject: runId, text, settledBy });
    const state = readState(repository);
    state.followed[runId] = { at: new Date().toISOString() };
    writeState(repository, state);
    return { run: runId, followed: true, digest };
}

// close-merged for its own repository: each entry whose pull request merged into the default
// branch or a plan/ branch moves to Done; a refused move or an ambiguous pull request is reported.
async function close(repository) {
    const entries = closableEntries((await call(repository, "list_entries", { repository, status: CLOSABLE_STATUSES }))?.entries ?? []);
    if (entries.length === 0) return { repository, moved: [], refused: [], needsPerson: [] };
    const defaultBranch = gh(["repo", "view", repository, "--json", "defaultBranchRef"])?.defaultBranchRef?.name ?? "main";
    const prs = closingPullRequests(
        gh(["pr", "list", "-R", repository, "--state", "merged", "--search", `merged:>=${mergedSinceOf(entries)}`, "--limit", "500", "--json", "number,title,baseRefName,url"]),
        defaultBranch,
    );
    const open = new Map(entries.map((e) => [String(e.id), e]));
    const moved = [];
    const refused = [];
    const needsPerson = [];
    for (const pr of prs) {
        let item;
        try {
            item = await call(repository, "find_item", { externalId: String(pr.number), repoId: repository });
        } catch (failure) {
            const why = failure?.message ?? String(failure);
            if (/more than one|ambiguous|matches \d/i.test(why)) needsPerson.push({ pr: pr.number, why });
            continue;
        }
        const entry = open.get(String(item?.id ?? item?.entry?.id ?? ""));
        if (!entry) continue;
        let answer;
        try {
            answer = await call(repository, "transition", { id: entry.id, status: "done" });
        } catch (failure) {
            refused.push({ entry: entry.id, pr: pr.number, status: null, refusal: failure?.message ?? String(failure), nextStatuses: [] });
            continue;
        }
        const status = String(answer?.status ?? "").replace(/-/g, "_").toLowerCase();
        if (status === "done") {
            moved.push({ entry: entry.id, title: entry.title ?? null, pr: pr.number, base: pr.baseRefName });
            open.delete(String(entry.id));
        } else {
            refused.push({ entry: entry.id, pr: pr.number, status: answer?.status ?? null, refusal: answer?.refusal ?? null, nextStatuses: answer?.nextStatuses ?? [] });
        }
    }
    return { repository, defaultBranch, moved, refused, needsPerson };
}

const gh = (args) => {
    const answer = run("gh", args);
    if (answer.status !== 0) throw new Error((answer.stderr || `gh ${args[0]} failed`).trim());
    return JSON.parse(answer.stdout);
};

const PR_FIELDS = "number,title,url,headRefOid,headRefName,baseRefName,isDraft,mergeStateStatus,mergeable,statusCheckRollup,files,author";

// The open review threads of each open pull request, by number, or null when GitHub did not
// answer: then a `ready` verdict cannot rule an open thread out, and the model says so.
function openThreadsOf(repository) {
    const [owner, name] = repository.split("/");
    const query = "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){pullRequests(states:OPEN,first:100){nodes{number reviewThreads(first:100){nodes{isResolved}}}}}}";
    try {
        const answer = gh(["api", "graphql", "-f", `query=${query}`, "-F", `owner=${owner}`, "-F", `name=${name}`]);
        return new Map((answer?.data?.repository?.pullRequests?.nodes ?? []).map((n) => [n.number, (n.reviewThreads?.nodes ?? []).filter((t) => t && !t.isResolved).length]));
    } catch {
        return null;
    }
}

const orderRows = (kept) => kept.map((p) => ({ number: p.number, headRefName: p.headRefName, baseRefName: p.baseRefName, files: p.files.map((f) => ({ path: f })) }));

// Review, read only (ADR 0094 §16.7): its open pull requests whose head commit has no verdict yet,
// each with its readiness, the others it overlaps and its entry, and the order to merge them in.
async function prs(repository) {
    const open = gh(["pr", "list", "-R", repository, "--state", "open", "--limit", "100", "--json", PR_FIELDS]);
    const threads = openThreadsOf(repository);
    const overlaps = overlapOf(open);
    const state = readState(repository);
    const kept = new Map(state.prs.map((p) => [p.number, p]));
    state.prs = open.map((p) => ({
        number: p.number,
        head: String(p.headRefOid ?? ""),
        headRefName: p.headRefName ?? null,
        baseRefName: p.baseRefName ?? null,
        files: filesOf(p),
        readiness: readinessOf(p, threads?.get(p.number) ?? 0),
        threadsRead: Boolean(threads),
        entry: kept.get(p.number)?.entry ?? null,
    }));
    // A pull request no longer open, or with a new head, keeps no verdict in the order; one no
    // longer open keeps no record at all.
    const heads = new Map(state.prs.map((p) => [String(p.number), p.head]));
    for (const key of Object.keys(state.verdicts)) if (state.reviewed[key] !== heads.get(key)) delete state.verdicts[key];
    for (const key of Object.keys(state.reviewed)) if (!heads.has(key)) delete state.reviewed[key];

    const targets = [];
    for (const p of reviewTargetsOf(open, state.reviewed)) {
        let entry = null;
        try {
            const item = await call(repository, "find_item", { externalId: String(p.number), repoId: repository });
            const found = item?.entry ?? item;
            if (found?.id) entry = { id: String(found.id), title: found.title ?? null };
        } catch {
            // No entry links it — a bot's or a person's own pull request: reviewed all the same.
        }
        const kept = state.prs.find((k) => k.number === p.number);
        kept.entry = entry;
        targets.push({
            number: p.number,
            title: p.title ?? null,
            url: p.url ?? null,
            head: kept.head,
            base: kept.baseRefName,
            author: p.author?.login ?? null,
            readiness: kept.readiness,
            threadsRead: kept.threadsRead,
            overlap: overlaps[String(p.number)] ?? [],
            entry,
        });
    }
    writeState(repository, state);
    // Verdict notes not yet recorded against their entry: record each, then `noted`.
    const unposted = Object.entries(state.notes).map(([number, n]) => ({ number: Number(number), ...n }));
    return { repository, targets, unposted, order: mergeOrderOf(orderRows(state.prs), state.verdicts) };
}

// One verdict for one pull request's head commit, at most one per head, recorded in the app's
// digest with the merge order it leaves — the order the orchestrator's mend reads back — before it
// counts as given: a verdict the digest refused is given again. Its note is recorded against the
// entry with `noted`; nothing goes to GitHub.
async function verdict(repository, number, spec) {
    const given = readFileArg(spec);
    const state = readState(repository);
    const pr = state.prs.find((p) => String(p.number) === String(number));
    if (!pr) throw new Error(`#${number} is not one of ${repository}'s open pull requests in the last prs.`);
    if (state.reviewed[String(number)] === pr.head) throw new Error(`#${number} at ${pr.head.slice(0, 7)} has its verdict already: one per head commit.`);
    const refused = verdictRefusal(given, pr.readiness, pr.threadsRead);
    if (refused) throw new Error(`Not recorded: ${refused}.`);
    const note = verdictNoteOf({ number: pr.number, head: pr.head, verdict: given.verdict, reasons: given.reasons });
    const order = mergeOrderOf(orderRows(state.prs), { ...state.verdicts, [String(number)]: given.verdict });
    const digest = await record({
        kind: "verdict",
        repository,
        subject: `#${pr.number}@${pr.head.slice(0, 7)}`,
        text: note,
        settledBy: given.settledBy ?? "",
        pullRequest: pr.number,
        head: pr.head,
        mergeOrder: order.map((o) => o.number),
    });
    state.reviewed[String(number)] = pr.head;
    state.verdicts[String(number)] = given.verdict;
    // Held until `noted`: a note whose comment failed comes back in the next `prs`. Only the entry
    // find_item named for this repository's pull request is ever written to.
    if (pr.entry) state.notes[String(number)] = { head: pr.head, note, entry: pr.entry };
    writeState(repository, state);
    return { number: pr.number, head: pr.head, verdict: given.verdict, note, entry: pr.entry, digest, order };
}

// A verdict note recorded against its entry, under its grant (comment, which reaches an entry of
// its repository alone): no longer handed back as unposted. One with no note held records nothing.
async function noted(repository, number) {
    const held = readState(repository).notes[String(number)];
    if (!held) return { number: Number(number), noted: false };
    await call(repository, "comment", { id: String(held.entry.id), text: held.note });
    const state = readState(repository);
    delete state.notes[String(number)];
    writeState(repository, state);
    return { number: Number(number), noted: true, entry: held.entry };
}

const gateKey = (gate) => `${gate.runId}:${gate.gate}`;

// The gates Backlog holds for it this tick (list_held_gates), less the ones already decided or
// passed on, each routed: `person` when it carries no queue approval — a fixer's gate is never
// judged — else `judge`.
async function gates(repository) {
    const held = (await call(repository, "list_held_gates", { repository }))?.gates ?? [];
    const state = readState(repository);
    const open = held.filter((g) => g?.runId && g.gate && !state.gates[gateKey(g)]);
    state.held = open;
    // Facts outlive no tick: a gate held again is checked again.
    const live = new Set(open.map(gateKey));
    for (const key of Object.keys(state.facts)) if (!live.has(key)) delete state.facts[key];
    writeState(repository, state);
    return { repository, gates: open.map((g) => ({ ...g, ...gateRouteOf(g) })) };
}

// The paths a worktree's branch changes against the branch its run targets (`base`, e.g.
// origin/plan/x; origin/HEAD, the default branch, when none is named), committed, pushed or not;
// null when unread.
function changedFiles(worktree, base) {
    const git = (args) => run("git", ["-C", worktree, ...args]);
    // --no-renames lists a moved file's old name too: a decision record moved onto a spec path still counts.
    const diff = git(["diff", "--name-only", "--no-renames", `${base}...HEAD`]);
    const status = git(["status", "--porcelain"]);
    if (diff.status !== 0 || status.status !== 0) return null;
    const files = new Set(diff.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
    for (const line of status.stdout.split(/\r?\n/)) {
        for (const file of line.slice(3).split(" -> ").map((f) => f.trim())) if (file) files.add(file);
    }
    return [...files];
}

// A held gate's scripted checks (gateChecksOf): its files, its pull request's checks or else the
// run's stages, and the check-in's budget and caps. The judge gets these and decides the rest.
// gh lists at most 100 files of a pull request: a list that long may be cut short, so it reads as unread.
const GH_FILES_CAP = 100;

// The head a gate's facts were read at: the pull request's, else the worktree's HEAD; null unread.
function headAt(repository, worktree) {
    if (!worktree) return { pr: null, head: null, branch: null };
    const branch = run("git", ["-C", worktree, "branch", "--show-current"]);
    const name = branch.status === 0 ? branch.stdout.trim() : "";
    let pr = null;
    if (name) {
        try {
            pr = gh(["pr", "list", "-R", repository, "--head", name, "--state", "open", "--json", "number,url,headRefOid,statusCheckRollup,files"])[0] ?? null;
        } catch {
            pr = null;
        }
    }
    const local = run("git", ["-C", worktree, "rev-parse", "HEAD"]);
    return { pr, head: pr?.headRefOid ?? (local.status === 0 ? local.stdout.trim() : null), branch: name || null };
}

// The gate judge's provider and model from --gate-provider and --gate-model (the skill's
// gateProvider and gateModel), or null when neither is given: then facts' own, else this session's.
const judgeOnOf = (rest) => {
    const provider = optionOf(rest, "gate-provider");
    const model = optionOf(rest, "gate-model");
    return provider === null && model === null ? null : gateJudgeOf({ provider, model });
};

function facts(repository, runId, spec, rest = []) {
    const { worktree = null, flow = null, stages = null, protectedPaths = [], base = null, itemSpentTokens = null } = spec ? readFileArg(spec) : {};
    const state = readState(repository);
    const gate = state.held.find((g) => String(g.runId) === String(runId));
    if (!gate) throw new Error(`Run ${runId} stands at no gate held for ${repository} in the last gates.`);
    const { pr, head } = headAt(repository, worktree);
    let files = null;
    if (worktree) {
        const listed = pr ? filesOf(pr) : null;
        files = listed && listed.length < GH_FILES_CAP ? listed : changedFiles(worktree, base || "origin/HEAD");
    }
    const failures = gateChecksOf({ files, protectedPaths, flow, pr, stages, limits: state.limits, entryId: gate.entryId, itemSpentTokens });
    if (!head) failures.push("its head commit could not be read, so the checks cannot be tied to what is approved");
    const judgeOn = judgeOnOf(rest) ?? gateJudgeOf();
    state.facts[gateKey(gate)] = { failures, pr: pr?.number ?? null, head, worktree, judgeOn };
    writeState(repository, state);
    return {
        runId: gate.runId,
        gate: gate.gate,
        kind: gate.kind ?? null,
        entryId: gate.entryId ?? null,
        approval: gate.approval ?? null,
        pr: pr ? { number: pr.number, url: pr.url ?? null, head: pr.headRefOid ?? null } : null,
        files,
        failures,
        // Every scripted check passed and the person queued it: judge it in a fresh context.
        // Otherwise `decide` with no judge passes it to the person now.
        judge: failures.length === 0 && Boolean(gate.approval),
        brief: path.join(import.meta.dirname, "gate-judge.md"),
        // What the judge runs on: null is this session's provider or model.
        gateProvider: judgeOn.provider,
        gateModel: judgeOn.model,
    };
}

// The gate decided: decide_gate approves it — the app records that in its digest, delegated under
// the person's queue approval — only when gateDecisionOf allows; otherwise it is the person's, with
// every reason, recorded here. It never revises or declines a gate.
async function decide(repository, runId, spec, rest = []) {
    const reported = spec ? readFileArg(spec) : null;
    const state = readState(repository);
    const gate = state.held.find((g) => String(g.runId) === String(runId));
    if (!gate) throw new Error(`Run ${runId} stands at no gate held for ${repository} in the last gates.`);
    const key = gateKey(gate);
    if (state.gates[key]) throw new Error(`The gate ${gate.gate} of run ${runId} was decided already.`);
    const checked = state.facts[key];
    if (gate.approval && reported && !checked) throw new Error(`Run facts for run ${runId} first: a gate is never approved unchecked.`);
    // What judged it: this call's settings, else facts', else this session's as the judge reported it.
    const judgeOn = judgeOnOf(rest) ?? checked?.judgeOn ?? gateJudgeOf();
    const judge = reported ? { ...reported, provider: judgeOn.provider ?? reported.provider ?? null, model: judgeOn.model ?? reported.model ?? null } : null;
    let outcome = gateDecisionOf({ gate, failures: checked?.failures ?? [], judge });
    // The change moved since its checks were read: they no longer speak for it.
    if (outcome.decision === "approve" && headAt(repository, checked.worktree).head !== checked.head) {
        outcome = { decision: "person", reasons: ["its head commit moved since its checks were read"] };
    }
    if (outcome.decision === "approve") {
        try {
            const answered = await call(repository, "decide_gate", decideGateArgsOf({ gate, note: outcome.note, judgeOn, judge }));
            if (approvedByManager(answered)) {
                state.gates[key] = { decision: "approve", at: new Date().toISOString() };
                writeState(repository, state);
                return { runId: gate.runId, gate: gate.gate, decision: "approve", answered };
            }
            // decide_gate answers a gate already decided with that earlier answer: not this one's.
            state.gates[key] = { decision: "elsewhere", answered, at: new Date().toISOString() };
            writeState(repository, state);
            return { runId: gate.runId, gate: gate.gate, decision: "elsewhere", answered };
        } catch (failure) {
            // The checks are still running, or no pull request is open yet: nothing is decided, and
            // the next tick tries again while Backlog still holds the gate for this project manager.
            if (/sequencer\.checks_pending/.test(failure?.message ?? "")) {
                return { runId: gate.runId, gate: gate.gate, decision: "pending", reasons: [failure.message] };
            }
            // Backlog refused it — not queued work, say: the person's after all.
            outcome = { decision: "person", reasons: [`Backlog refused the approval: ${failure?.message ?? failure}`] };
        }
    }
    state.gates[key] = { decision: "person", reasons: outcome.reasons, at: new Date().toISOString() };
    writeState(repository, state);
    // The gate is the person's whatever the digest says: a line it refused is reported, never retried.
    const recorded = await recordAfter({ kind: "gate-to-person", repository, subject: key, text: outcome.reasons.join("; "), settledBy: judge?.settledBy ?? "" });
    return { runId: gate.runId, gate: gate.gate, decision: "person", reasons: outcome.reasons, ...recorded };
}

// The orchestrator's inbox, as herdr-call.mjs' fileInbox names it: one <id>.json per question.
const inboxFile = (id) => path.join(INBOX, `${String(id).replace(/[^A-Za-z0-9_-]/g, "_")}.json`);

function readInbox() {
    if (!fs.existsSync(INBOX)) return [];
    const held = [];
    for (const name of fs.readdirSync(INBOX).filter((n) => n.endsWith(".json"))) {
        try {
            held.push(JSON.parse(fs.readFileSync(path.join(INBOX, name), "utf8")));
        } catch {
            // Not a file this project manager can read: the orchestrator leaves it for the person.
        }
    }
    return held;
}

// Pass one question up: write it into the orchestrator's inbox, which its next tick routes.
async function up(repository, questionId) {
    const question = ((await call(repository, "list_needs_you", { repository }))?.questions ?? []).find((q) => String(q.id) === String(questionId));
    if (!question) throw new Error(`No open question ${questionId}.`);
    const sessionId = sessionOf(question);
    const passed = passUpOf({ question, repository, sessionId });
    fs.mkdirSync(INBOX, { recursive: true });
    fs.writeFileSync(inboxFile(passed.id), JSON.stringify(passed, null, 2));
    recordPassed(repository, questionId, "orchestrator", passed.about ?? null);
    return { questionId, to: "orchestrator", file: inboxFile(passed.id), about: passed.about ?? null };
}

// The orchestrator's routing acted on: its file is removed, so the inbox holds what is still open.
function settle(repository, questionId) {
    const file = inboxFile(questionId);
    if (!fs.existsSync(file)) return { questionId, settled: false };
    let held = null;
    try {
        held = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        // Not a file this project manager wrote: left for the person.
    }
    if (String(held?.repository ?? "").toLowerCase() !== repository.toLowerCase()) throw new Error(`Question ${questionId} in the inbox is not ${repository}'s.`);
    fs.rmSync(file);
    return { questionId, settled: true };
}

// The app's digest of its repository, read under its grant: today's, in the person's local time,
// or from --since on.
async function digest(repository, rest) {
    const since = optionOf(rest, "since", null);
    const answer = await call(repository, "list_digest", since ? { repository, since } : { repository });
    return { repository, from: answer?.from ?? null, lines: answer?.entries ?? [], mergeOrder: answer?.mergeOrder ?? null };
}

// The reads and the notification its tick makes beside the commands above, each under its grant,
// which holds every one to its own repository. Nothing here starts, stops or edits.
const CALLABLE = new Set([
    "read_item", "find_item", "get_plan_items", "list_entries", "list_goals",
    "devbook_list_chapters", "devbook_read_chapter", "list_runs", "get_run", "notify",
]);

async function passThrough(repository, tool, spec) {
    if (!CALLABLE.has(tool)) throw new Error(`call reaches ${[...CALLABLE].join(", ")}; '${tool}' is a command of its own or not the project manager's.`);
    return call(repository, tool, spec ? readFileArg(spec) : {});
}

const GATE_OPTIONS = new Set(["--gate-provider", "--gate-model"]);

async function main([command, repository, ...rest]) {
    if (!command || !repository || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
        throw new Error("Usage: node pm-call.mjs <tick|watch|steer|followed|close|release|prs|verdict|noted|gates|facts|decide|answer|up|settle|person|digest|call> <owner/name> [...]");
    }
    switch (command) {
        case "tick":
            return tick(repository, rest);
        case "watch":
            return watch(repository, rest);
        case "steer":
            return steer(repository, rest[0], rest[1]);
        case "followed":
            return followed(repository, rest[0], rest[1]);
        case "close":
            return close(repository);
        case "release":
            return release(repository, rest);
        case "prs":
            return prs(repository);
        case "verdict":
            return verdict(repository, rest[0], rest[1]);
        case "noted":
            return noted(repository, rest[0]);
        case "gates":
            return gates(repository);
        case "facts":
        case "decide": {
            // The judge file, when given, comes before the --gate-provider and --gate-model options;
            // any other option is refused, so a misspelt one never passes for this session's judge.
            const spec = rest[1] && !String(rest[1]).startsWith("--") ? rest[1] : null;
            const unknown = rest.slice(1).filter((a, i, all) => String(a).startsWith("--") && !GATE_OPTIONS.has(a) && !GATE_OPTIONS.has(all[i - 1]));
            if (unknown.length) throw new Error(`${command} takes --gate-provider and --gate-model; not ${unknown.join(", ")}.`);
            return (command === "facts" ? facts : decide)(repository, rest[0], spec, rest.slice(1));
        }
        case "answer": {
            // Its settling line is checked before the call and travels with it: the app records the
            // answer, with that line, in its digest from the call itself.
            let answered;
            try {
                answered = await call(repository, "answer_question", answerArgsOf(rest[0], readFileArg(rest[1])));
            } catch (failure) {
                // Its one-tick hold ended (local ADR 0094 §17): the question is the person's now, and
                // the digest says it was passed on.
                if (!/relay\.hold_ended/.test(failure?.message ?? "")) throw failure;
                recordPassed(repository, rest[0], "person", "its hold ended");
                const recorded = await recordAfter({ kind: "gate-to-person", repository, subject: rest[0], text: "Question passed to the person: its hold ended." });
                return { questionId: rest[0], to: "person", why: "its hold ended", ...recorded };
            }
            recordPassed(repository, rest[0], "answered");
            return answered;
        }
        case "up":
            return up(repository, rest[0]);
        case "settle":
            return settle(repository, rest[0]);
        case "person":
            recordPassed(repository, rest[0], "person");
            return { questionId: rest[0], to: "person" };
        case "digest":
            return digest(repository, rest);
        case "call":
            return passThrough(repository, rest[0], rest[1]);
        default:
            throw new Error(`Unknown command ${command}.`);
    }
}

main(process.argv.slice(2))
    .then((result) => {
        process.stdout.write(`${JSON.stringify(result)}\n`);
        process.exit(0);
    })
    .catch((failure) => {
        process.stderr.write(`${failure?.message ?? failure}\n`);
        process.exit(1);
    });
