#!/usr/bin/env node
// The orchestrator's steps over herdr, one command each, so the brief and the answer travel from
// Backlog to herdr without passing through a model turn:
//
//   node herdr-call.mjs release                       give back what a restart left claimed
//   node herdr-call.mjs deliver                       deliver every pending answer (ADR 0041)
//   node herdr-call.mjs count                         {"working","fixers"} among the sessions started here
//   node herdr-call.mjs dispatch <id> <title|@file>   claim, start and report one request (ADR 0038)
//   node herdr-call.mjs mend <clone folder> [max]     start a fixer per red bot pull request (ADR 0038 §6)
//   node herdr-call.mjs route                         answer the questions project managers passed up
//   node herdr-call.mjs cleanup                       remove what merged or closed sessions left behind
//   node herdr-call.mjs sessions                      the requests' sessions started here, running or ended
//   node herdr-call.mjs report                        the tick's short report, from what the commands did
//   node herdr-call.mjs list | state <id>             the port's List and Read state, to look
//
// `--limits <file>` before the command gives it the check-in answer (or its `limits`) as JSON: the
// day's budget, the entries at their cap, the paused repositories and the kill switch (local ADR
// 0080). deliver, dispatch, mend, route, cleanup and report read it, and each reads the kill switch and the
// paused repositories again from list_session_requests. Without it, only those two hold.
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

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { launchFrom, repositoryOfOrigin } from "./agent-settings.mjs";
import { countSessions, deliverAnswers, releaseHeld } from "./dispatcher-logic.mjs";
import { deliveryTarget, herdrHost, launcherMarks, launcherTakesWorktree } from "./herdr-host.mjs";
import { cleanUpEnded, dispatchedSessions, dispatchWithinLimits, limitsFrom, mayDeliver, routeInbox, startFixerWithinLimits, tickReport, withStartAccount } from "./orchestrator-logic.mjs";
import { dispatcherName } from "./wait-logic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = path.join(os.homedir(), ".config", "herdr-app");
const RECORD = path.join(CONFIG, "backlog", "orchestrator-sessions.json");
const INBOX = path.join(CONFIG, "backlog", "orchestrator-inbox");
const TICK = path.join(CONFIG, "backlog", "orchestrator-tick.jsonl");
const LAUNCHER = path.join(CONFIG, "bin", "start-claude.ps1").replace(/\\/g, "/");
const ROOT = process.env.BACKLOG_HERDR_WORKTREES ?? "D:/worktrees/herdr";

const run = (command, args) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    // 127 only for a program that is not there; a timeout or any other spawn failure is 124, so
    // Clean Up never reads a docker that hangs as no docker at all.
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
// A dispatched session, recorded against its request and that request's repository.
const record = (transcriptId, request) => records.put({ transcriptId, requestId: request.id, repository: request.repository });

// The pull request a recorded session opened: the newest on the branch its worktree has checked
// out — a session switches off its herdr/ branch to its own — else on the herdr/ branch it started
// on. { number, state } as gh answers it (OPEN, MERGED, CLOSED), or null when it opened none.
const pullRequestOf = (record) => {
    const repository = record.repository ?? repositoryOf(record.cwd);
    if (!repository) return null;
    const current = run("git", ["-C", record.folder, "branch", "--show-current"]);
    const branches = [...new Set([current.status === 0 ? current.stdout.trim() : "", record.branch ?? ""].filter(Boolean))];
    for (const branch of branches) {
        const found = run("gh", ["pr", "list", "-R", repository, "--head", branch, "--state", "all", "--limit", "1", "--json", "number,state"]);
        if (found.status !== 0) throw new Error(`gh pr list: ${found.stderr.trim() || `exit ${found.status}`}`);
        const pr = JSON.parse(found.stdout || "[]")[0];
        if (pr) return pr;
    }
    return null;
};

// The arguments with `--limits <file>` taken out, and what that file holds (or null).
function limitsArgument(args) {
    const at = args.indexOf("--limits");
    if (at < 0) return { args, given: null };
    const file = String(args[at + 1] ?? "").replace(/^@/, "");
    const given = file ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    return { args: [...args.slice(0, at), ...args.slice(at + 2)], given };
}

// Backlog's limits now: the check-in's, with the kill switch and the pauses list_session_requests answers.
async function currentLimits(given, listed = null) {
    const fresh = listed ?? (await backlog.call("list_session_requests", { state: "requested" }));
    return limitsFrom({ checkIn: given, listed: fresh });
}

async function main(argv) {
    const { args, given } = limitsArgument(argv);
    const [command, ...rest] = args;
    const result = await step(command, rest, given);
    if (["deliver", "dispatch", "mend", "route", "cleanup", "sessions"].includes(command)) tickLog.add(command, result);
    return result;
}

async function step(command, rest, given) {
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
            return { outcomes: await deliverAnswers({ backlog, host, dispatcher, target: (d) => deliveryTarget(d, { records, labelled }) }) };
        }
        case "count":
            return countSessions({ host, own });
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
            return withStartAccount(await dispatchWithinLimits(request, { backlog, host, dispatcher, title: title ?? "", limits, record }), records);
        }
        case "mend": {
            const [folder, max = "2"] = rest;
            const sessions = path.join(os.tmpdir(), `herdr-orchestrator-sessions-${process.pid}.json`);
            fs.writeFileSync(sessions, JSON.stringify(await host.list()));
            const red = run(process.execPath, [path.join(HERE, "red-bot-prs.mjs"), folder, "--sessions", sessions]);
            fs.rmSync(sessions, { force: true });
            if (red.status !== 0) throw new Error(red.stderr.trim() || `red-bot-prs exited ${red.status}`);
            const limits = await currentLimits(given);
            const outcomes = [];
            let started = 0;
            for (const line of red.stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))) {
                if (!line.brief || started >= Number(max)) {
                    outcomes.push({ repository: line.repository, number: line.number, outcome: line.skip ?? "held" });
                    continue;
                }
                try {
                    const outcome = withStartAccount(await startFixerWithinLimits(line, { host, folder, limits }), records);
                    if (outcome.outcome === "started") started += 1;
                    outcomes.push(outcome);
                } catch (failure) {
                    outcomes.push({ repository: line.repository, number: line.number, outcome: "error", reason: failure?.message ?? String(failure) });
                }
            }
            return { outcomes };
        }
        case "route":
            return routeInbox({ inbox: fileInbox(INBOX), limits: await currentLimits(given), capacity: given?.capacity ?? null });
        case "cleanup":
            return cleanUpEnded({ host, records, limits: await currentLimits(given), pullRequestOf });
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
                cleaned: of("cleanup").flatMap((r) => r.outcomes ?? []),
                sessions: of("sessions").at(-1)?.sessions ?? (await dispatchedSessions({ host, records })),
            });
            return { report };
        }
        case "list":
            return host.list();
        case "state":
            return { id: rest[0], state: await host.state(rest[0]) };
        default:
            throw new Error("usage: herdr-call.mjs [--limits <file>] release | deliver | count | dispatch <request id> <title>|@<file> | mend <clone folder> [max] | route | cleanup | sessions | report | list | state <id>");
    }
}

main(process.argv.slice(2)).then(
    (result) => console.log(JSON.stringify(result)),
    (failure) => {
        console.error(failure?.message ?? String(failure));
        process.exit(1);
    },
);
