#!/usr/bin/env node
// The project manager's steps, one command each (local ADR 0080 §2–§3). It queues nothing:
//
//   node pm-call.mjs tick <owner/name> --session <id> [--every <min>]   check in, then what this tick acts on
//   node pm-call.mjs watch <owner/name> @runs.json [--stall <min>]      its stuck sessions and blocked runs
//   node pm-call.mjs steer <owner/name> <session id> @file              send a steer to its terminal (hc send)
//   node pm-call.mjs followed <owner/name> <run id> @file               record a blocked run's follow-up
//   node pm-call.mjs close <owner/name>                                 move entries whose pull request merged to Done
//   node pm-call.mjs answer <owner/name> <question id> @file            answer through Backlog's answer flow
//   node pm-call.mjs up <owner/name> <question id>                      pass a question up: the orchestrator's inbox
//   node pm-call.mjs settle <owner/name> <question id>                  remove an inbox file once acted on
//   node pm-call.mjs person <owner/name> <question id>                  leave a question to the person
//   node pm-call.mjs digest <owner/name> [--since <iso>]                the digest's lines
//
// Backlog is reached under the repository's own project manager grant (pm-grant.mjs), which
// reaches its repository alone and holds no start_session; herdr through `hc`, GitHub through
// `gh`, read only. A question passed up is one JSON file in
// ~/.config/herdr-app/backlog/orchestrator-inbox/, in the shape orchestrator-logic.mjs routes and
// answers in place; `tick` reads the answered ones back. The decisions are pm-logic.mjs'. Each
// command prints JSON and exits 0, or prints why on stderr and exits 1.
//
// Per repository, ~/.config/herdr-app/backlog/project-manager/ keeps what it routed, steered and
// followed up (<owner__name>.json), so nothing is weighed or sent twice, its heartbeat
// (checked-in/<owner__name>.json, which the orchestrator's liveness reads) and its digest
// (digest/<owner__name>.jsonl): every answer and steer with the line that settled it. Nothing here
// writes into a repository.
//
// BACKLOG_HERDR_PM_CALL, a script run as `node <script> <tool> <arguments as JSON>` that prints
// the result, stands in for the grant in tests.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { sendOutcome } from "../../orchestrator/assets/herdr-host.mjs";
import { callAsProjectManager } from "./pm-grant.mjs";
import {
    blockedOf,
    checkInOf,
    closableEntries,
    closingPullRequests,
    digestLineOf,
    mergedSinceOf,
    passUpOf,
    returnedOf,
    routeAll,
    sessionOf,
    STALL_MINUTES,
    steerRefusal,
    stuckOf,
    watchListOf,
} from "./pm-logic.mjs";

const CONFIG = path.join(os.homedir(), ".config", "herdr-app", "backlog");
const STATE_DIR = path.join(CONFIG, "project-manager");
const INBOX = path.join(CONFIG, "orchestrator-inbox");
const CHECKED_IN = path.join(STATE_DIR, "checked-in");
const DIGEST = path.join(STATE_DIR, "digest");
// What the orchestrator started, fixers included: the sessions list_sessions may not place in the clone.
const ORCHESTRATED = path.join(CONFIG, "orchestrator-sessions.json");

const run = (command, args) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    if (answer.error) return { status: 127, stdout: "", stderr: answer.error.message };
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
    return { passed: {}, steered: {}, followed: {}, watch: [], ...held };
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

function record(line) {
    const entry = digestLineOf(line);
    fs.mkdirSync(DIGEST, { recursive: true });
    fs.appendFileSync(path.join(DIGEST, `${fileName(entry.repository)}.jsonl`), `${JSON.stringify(entry)}\n`);
    return entry;
}

// This project manager's heartbeat, one file per repository: the orchestrator flags a long-idle
// session only for a repository whose project manager has not ticked lately (local ADR 0080 §1).
function heartbeat(repository) {
    fs.mkdirSync(CHECKED_IN, { recursive: true });
    fs.writeFileSync(path.join(CHECKED_IN, `${fileName(repository)}.json`), JSON.stringify({ repository, at: new Date().toISOString() }));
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

const readFileArg = (spec) => JSON.parse(String(spec ?? "").startsWith("@") ? fs.readFileSync(spec.slice(1), "utf8") : String(spec ?? "{}"));

async function tick(repository, rest) {
    const sessionId = optionOf(rest, "session", process.env.CLAUDE_CODE_SESSION_ID ?? null);
    if (!sessionId) throw new Error("tick needs --session <this session's id> for its check-in.");
    const every = Number(optionOf(rest, "every", "30"));
    // A check-in that fails holds nothing back: the tick carries on and says so (standing-session.md).
    let checkIn;
    try {
        checkIn = checkInOf(await call(repository, "check_in", { kind: "project-manager", sessionId, state: "working", heartbeatMinutes: every, repository }), repository);
    } catch (failure) {
        checkIn = { command: null, stop: false, pause: false, repositoryPaused: false, failed: failure?.message ?? String(failure) };
    }
    if (checkIn.stop) return { repository, checkIn };
    // A paused tick still beats, so the orchestrator does not take its sessions for unwatched.
    heartbeat(repository);
    if (checkIn.pause) return { repository, checkIn };

    const listed = (await call(repository, "list_sessions", { repository }))?.sessions ?? [];
    const watch = watchListOf({ sessions: listed, records: orchestrated(repository) });
    const state = readState(repository);
    state.watch = watch;
    writeState(repository, state);

    // Questions are routed for every session in the clone; only `watch`, the ones it was started for, is steered.
    const sessions = new Set(watch.map((s) => s.id));
    for (const s of listed) sessions.add(String(s.id));
    const hints = new Map(watch.map((s) => [s.id, { plan: s.plan, title: s.entryTitle }]));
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
        watch: watch.map(({ id, title, worktree, state: s, lastActivityAt, fixer, plan, entryTitle }) => ({ id, title, worktree, state: s, lastActivityAt, fixer, plan, entryTitle })),
    };
}

// The stuck sessions and the blocked runs, from the runs the model read for the last tick's watch list.
function watch(repository, rest) {
    const runsBySession = readFileArg(rest[0]);
    const stall = Number(optionOf(rest, "stall", String(STALL_MINUTES)));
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
function steer(repository, sessionId, spec) {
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
    const line = record({ kind: "steer", repository, subject: sessionId, text: String(text).trim(), settledBy });
    return { session: sessionId, sent: true, why: stuck.why, digest: line };
}

// A blocked run followed up: the person was notified with a proposal; recorded so it is not again.
function followed(repository, runId, spec) {
    const { text = "", settledBy = "" } = spec ? readFileArg(spec) : {};
    const state = readState(repository);
    state.followed[runId] = { at: new Date().toISOString() };
    writeState(repository, state);
    return { run: runId, followed: true, digest: record({ kind: "follow-up", repository, subject: runId, text, settledBy }) };
}

// close-merged for its own repository: each entry whose pull request merged into the default
// branch or a plan/ branch moves to Done; a refused move or an ambiguous pull request is reported.
async function close(repository) {
    const entries = closableEntries((await call(repository, "list_entries", { repository }))?.entries ?? []);
    if (entries.length === 0) return { repository, moved: [], refused: [], needsPerson: [] };
    const gh = (args) => {
        const answer = run("gh", args);
        if (answer.status !== 0) throw new Error((answer.stderr || `gh ${args[0]} failed`).trim());
        return JSON.parse(answer.stdout);
    };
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
            record({ kind: "close", repository, subject: entry.id, text: `Done: #${pr.number} merged into ${pr.baseRefName}.` });
        } else {
            refused.push({ entry: entry.id, pr: pr.number, status: answer?.status ?? null, refusal: answer?.refusal ?? null, nextStatuses: answer?.nextStatuses ?? [] });
        }
    }
    return { repository, defaultBranch, moved, refused, needsPerson };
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
    record({ kind: "pass-up", repository, subject: questionId, text: passed.question, settledBy: passed.about ? `crosses projects: ${passed.about}` : "crosses projects" });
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

function digest(repository, rest) {
    const file = path.join(DIGEST, `${fileName(repository)}.jsonl`);
    if (!fs.existsSync(file)) return { repository, lines: [] };
    const since = Date.parse(optionOf(rest, "since", "") ?? "");
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    return { repository, lines: Number.isFinite(since) ? lines.filter((l) => Date.parse(l.at) >= since) : lines };
}

async function main([command, repository, ...rest]) {
    if (!command || !repository || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
        throw new Error("Usage: node pm-call.mjs <tick|watch|steer|followed|close|answer|up|settle|person|digest> <owner/name> [...]");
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
        case "answer": {
            const parsed = readFileArg(rest[1]);
            // Checked before the call, so an answer never leaves without its line in the digest.
            const line = digestLineOf({ kind: "answer", repository, subject: rest[0], text: parsed.text ?? (parsed.choiceIds ?? []).join(", "), settledBy: parsed.settledBy });
            const answered = await call(repository, "answer_question", { notificationId: rest[0], choiceIds: parsed.choiceIds ?? undefined, text: parsed.text ?? undefined, note: parsed.note ?? undefined });
            recordPassed(repository, rest[0], "answered");
            record(line);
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
