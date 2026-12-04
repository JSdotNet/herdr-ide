#!/usr/bin/env node
// The project manager's steps, one command each (local ADR 0079 §2–§3):
//
//   node pm-call.mjs tick <owner/name>                        what this tick acts on, as JSON
//   node pm-call.mjs queue <owner/name> <entry id>            queue a session request (start_session)
//   node pm-call.mjs answer <owner/name> <question id> @file  answer through Backlog's answer flow
//   node pm-call.mjs up <owner/name> <question id> <why…>     pass a question up to the orchestrator's tab
//   node pm-call.mjs person <owner/name> <question id>        leave a question to the person
//
// Backlog is reached through the orchestrator's manager-call.mjs under the Manager grant, which
// admits list_needs_you, answer_question and start_session for this (McpManagerAccess in the app);
// herdr through `hc`. The decisions are pm-logic.mjs'. Each command prints JSON and exits 0, or
// prints why on stderr and exits 1.
//
// What it routed on is kept per repository in ~/.config/herdr-app/backlog/project-manager/, so a
// question passed on is not weighed again next tick. Nothing here writes into a repository.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { handUpLine, holdsOf, nextReady, routeAll } from "./pm-logic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANAGER_CALL = path.join(HERE, "..", "..", "orchestrator", "assets", "manager-call.mjs");
const STATE_DIR = path.join(os.homedir(), ".config", "herdr-app", "backlog", "project-manager");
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

function tick(repository) {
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
    };
}

// The orchestrator's live terminal: the one the Agents mod labels backlog.agent=orchestrator.
function orchestratorTerminal() {
    const answer = run("hc", ["ls", "--json", "--all"]);
    if (answer.status !== 0) throw new Error(`hc ls failed: ${answer.stderr.trim()}`);
    const terminals = JSON.parse(answer.stdout)?.terminals ?? [];
    return terminals.find((t) => t?.state === "live" && t?.labels?.["backlog.agent"] === "orchestrator") ?? null;
}

function up(repository, questionId, why) {
    const terminal = orchestratorTerminal();
    if (!terminal) {
        // No orchestrator runs: the question stays on the person's bell, where it already is.
        recordPassed(repository, questionId, "person", "no orchestrator running");
        return { questionId, to: "person", why: "no orchestrator running" };
    }
    const sent = run("hc", ["send", "--json", terminal.address, handUpLine({ repository, questionId, why })]);
    if (sent.status !== 0) throw new Error(`hc send to the orchestrator failed: ${sent.stderr.trim() || sent.stdout.trim()}`);
    recordPassed(repository, questionId, "orchestrator", why);
    return { questionId, to: "orchestrator", terminal: terminal.address };
}

function readArgs(spec) {
    const text = String(spec ?? "").startsWith("@") ? fs.readFileSync(spec.slice(1), "utf8") : String(spec ?? "{}");
    const parsed = JSON.parse(text);
    return { choiceIds: parsed.choiceIds ?? undefined, text: parsed.text ?? undefined, note: parsed.note ?? undefined };
}

function main([command, repository, ...rest]) {
    if (!command || !repository || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
        throw new Error("Usage: node pm-call.mjs <tick|queue|answer|up|person> <owner/name> [...]");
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
            return up(repository, rest[0], rest.slice(1).join(" "));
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
