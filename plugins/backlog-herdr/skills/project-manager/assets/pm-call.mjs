#!/usr/bin/env node
// The project manager's steps, one command each (local ADR 0080 §2–§3):
//
//   node pm-call.mjs tick <owner/name>                        what this tick acts on, as JSON
//   node pm-call.mjs queue <owner/name> <entry id>            queue a session request (start_session)
//   node pm-call.mjs answer <owner/name> <question id> @file  answer through Backlog's answer flow
//   node pm-call.mjs up <owner/name> <question id>            pass a question up: the orchestrator's inbox
//   node pm-call.mjs settle <owner/name> <question id>        remove an inbox file once acted on
//   node pm-call.mjs person <owner/name> <question id>        leave a question to the person
//
// Backlog is reached through the orchestrator's manager-call.mjs under the app's Manager grant,
// which admits list_needs_you, list_sessions, answer_question (a session's own question only) and
// start_session for this (McpManagerAccess in the app). A question passed up is one JSON file in
// ~/.config/herdr-app/backlog/orchestrator-inbox/, in the shape orchestrator-logic.mjs routes and
// answers in place; `tick` reads the answered ones back. The decisions are pm-logic.mjs'. Each command prints JSON and exits 0, or
// prints why on stderr and exits 1.
//
// What it routed on is kept per repository in ~/.config/herdr-app/backlog/project-manager/, so a
// question passed on is not weighed again next tick. Nothing here writes into a repository.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { holdsOf, nextReady, passUpOf, returnedOf, routeAll, sessionOf } from "./pm-logic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANAGER_CALL = path.join(HERE, "..", "..", "orchestrator", "assets", "manager-call.mjs");
const STATE_DIR = path.join(os.homedir(), ".config", "herdr-app", "backlog", "project-manager");
const INBOX = path.join(os.homedir(), ".config", "herdr-app", "backlog", "orchestrator-inbox");
const CHECKED_IN = path.join(STATE_DIR, "checked-in");
// Dependencies outside the repository's own list are read one by one, at most this many a tick.
const MAX_READS = 20;

const run = (command, args) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    if (answer.error) return { status: 127, stdout: "", stderr: answer.error.message };
    return { status: answer.status ?? 1, stdout: answer.stdout ?? "", stderr: answer.stderr ?? "" };
};

// One tool call under the Manager grant: its result, or a thrown reason.
function call(tool, args = {}) {
    const answer = run(process.execPath, [MANAGER_CALL, tool, JSON.stringify(args)]);
    if (answer.status !== 0) throw new Error(answer.stderr.trim() || `${tool} failed (${answer.status}).`);
    return JSON.parse(answer.stdout);
}

function tryCall(tool, args) {
    try {
        return call(tool, args);
    } catch {
        return null;
    }
}

const stateFile = (repository) => path.join(STATE_DIR, `${String(repository).replace(/[^\w.-]+/g, "__")}.json`);

function readPassed(repository) {
    const file = stateFile(repository);
    if (!fs.existsSync(file)) return new Map();
    const held = JSON.parse(fs.readFileSync(file, "utf8"));
    return new Map(Object.entries(held?.passed ?? {}).map(([id, v]) => [id, v.to]));
}

function recordPassed(repository, questionId, to, why = null) {
    const file = stateFile(repository);
    const held = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { passed: {} };
    held.passed ??= {};
    held.passed[questionId] = { to, why, at: new Date().toISOString() };
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(held, null, 2));
}

// This project manager's heartbeat, one file per repository: the orchestrator flags a long-idle
// session only for a repository whose project manager has not ticked lately (local ADR 0080 §1).
function heartbeat(repository) {
    fs.mkdirSync(CHECKED_IN, { recursive: true });
    fs.writeFileSync(path.join(CHECKED_IN, `${String(repository).replace(/[^\w.-]+/g, "__")}.json`), JSON.stringify({ repository, at: new Date().toISOString() }));
}

function tick(repository) {
    heartbeat(repository);
    const requestsAnswer = call("list_session_requests", {});
    const holds = holdsOf(requestsAnswer, repository);
    if (holds.stop) return { repository, holds };

    const requests = requestsAnswer.requests ?? [];
    const entries = call("list_entries", { repository }).entries ?? [];

    // A dependency outside the repository's list: read it, so a landed one counts.
    const listed = new Set(entries.map((e) => String(e.id)));
    const known = new Map();
    const outside = [...new Set(entries.flatMap((e) => e.dependsOn ?? []).map(String))].filter((d) => !listed.has(d)).slice(0, MAX_READS);
    for (const id of outside) {
        const item = tryCall("read_item", { id });
        if (item) known.set(id, { status: item.status });
    }
    const next = holds.queue ? nextReady({ entries, repository, requests, known }) : { entry: null, held: [] };

    // This repository's sessions: those Backlog places in its clone, and those its requests started.
    const mine = requests.filter((r) => String(r.repository).toLowerCase() === repository.toLowerCase());
    const sessions = new Set(mine.map((r) => r.sessionId).filter(Boolean));
    for (const s of tryCall("list_sessions", { repository })?.sessions ?? []) sessions.add(s.id);
    const entryOfSession = new Map(mine.filter((r) => r.sessionId).map((r) => [r.sessionId, r.entryId ?? r.planTag]));
    const repositories = [
        ...requests.map((r) => r.repository),
        ...(requestsAnswer.pausedRepositories ?? []).map((p) => p.repository),
        ...entries.flatMap((e) => e.repositories ?? []),
    ];

    const questions = routeAll(call("list_needs_you", {}).questions ?? [], { repository, sessions, passed: readPassed(repository), repositories })
        .filter((r) => !r.already)
        .map((r) => ({
            id: r.question.id,
            title: r.question.title,
            summary: r.question.summary,
            answer: r.question.answer ?? null,
            route: r.route,
            why: r.why ?? null,
            session: r.session,
            entry: entryOfSession.get(r.session) ?? null,
        }));

    return {
        repository,
        holds,
        next: next.entry ? { id: next.entry.id, title: next.entry.title, plan: next.entry.planId ?? null } : null,
        held: next.held,
        questions,
        // What the orchestrator answered of the questions passed up: act on each, then settle it.
        returned: returnedOf(readInbox(), repository),
    };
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
function up(repository, questionId) {
    const question = (call("list_needs_you", {}).questions ?? []).find((q) => String(q.id) === String(questionId));
    if (!question) throw new Error(`No open question ${questionId}.`);
    const sessionId = sessionOf(question);
    const request = sessionId ? (call("list_session_requests", {}).requests ?? []).find((r) => r.sessionId === sessionId) : null;
    const passed = passUpOf({ question, repository, entryId: request?.entryId ?? null, sessionId });
    fs.mkdirSync(INBOX, { recursive: true });
    fs.writeFileSync(inboxFile(passed.id), JSON.stringify(passed, null, 2));
    recordPassed(repository, questionId, "orchestrator", passed.about ?? null);
    return { questionId, to: "orchestrator", file: inboxFile(passed.id), about: passed.about ?? null };
}

// The orchestrator's routing acted on: its file is removed, so the inbox holds what is still open.
function settle(questionId) {
    const file = inboxFile(questionId);
    const existed = fs.existsSync(file);
    if (existed) fs.rmSync(file);
    return { questionId, settled: existed };
}

function readArgs(spec) {
    const text = String(spec ?? "").startsWith("@") ? fs.readFileSync(spec.slice(1), "utf8") : String(spec ?? "{}");
    const parsed = JSON.parse(text);
    return { choiceIds: parsed.choiceIds ?? undefined, text: parsed.text ?? undefined, note: parsed.note ?? undefined };
}

function main([command, repository, ...rest]) {
    if (!command || !repository || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
        throw new Error("Usage: node pm-call.mjs <tick|queue|answer|up|settle|person> <owner/name> [...]");
    }
    switch (command) {
        case "tick":
            return tick(repository);
        case "queue":
            return call("start_session", { id: rest[0], repository });
        case "answer": {
            const answered = call("answer_question", { notificationId: rest[0], ...readArgs(rest[1]) });
            recordPassed(repository, rest[0], "answered");
            return answered;
        }
        case "up":
            return up(repository, rest[0]);
        case "settle":
            return settle(rest[0]);
        case "person":
            recordPassed(repository, rest[0], "person");
            return { questionId: rest[0], to: "person" };
        default:
            throw new Error(`Unknown command ${command}.`);
    }
}

try {
    process.stdout.write(`${JSON.stringify(main(process.argv.slice(2)))}\n`);
    process.exit(0);
} catch (failure) {
    process.stderr.write(`${failure?.message ?? failure}\n`);
    process.exit(1);
}
