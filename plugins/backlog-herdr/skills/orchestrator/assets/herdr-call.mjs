#!/usr/bin/env node
// The orchestrator's steps over herdr, one command each, so the brief and the answer travel from
// Backlog to herdr without passing through a model turn:
//
//   node herdr-call.mjs release                       give back what a restart left claimed
//   node herdr-call.mjs deliver                       deliver every pending answer (ADR 0041)
//   node herdr-call.mjs count                         {"working","fixers"} among the sessions started here
//   node herdr-call.mjs dispatch <id> <title|@file>   claim, start and report one request (ADR 0038)
//   node herdr-call.mjs mend <clone folder> [max]     start a fixer per red bot pull request (ADR 0038 §6)
//   node herdr-call.mjs list | state <id>             the port's List and Read state, to look
//
// Backlog is reached through manager-call.mjs under the Manager grant; herdr through `git`,
// `herdr-app do` and `hc`; the decisions are dispatcher-logic.mjs' and herdr-host.mjs'. Each
// command prints JSON and exits 0, or prints why on stderr and exits 1.
//
// The record of what this orchestrator started — request, transcript id, worktree, terminal — is
// kept in ~/.config/herdr-app/backlog/orchestrator-sessions.json; the terminal also carries it as
// the labels claude.session and backlog.request, so it survives the file.

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { countSessions, deliverAnswers, dispatchRequest, mendBackground, releaseHeld } from "./dispatcher-logic.mjs";
import { deliveryTarget, herdrHost } from "./herdr-host.mjs";
import { dispatcherName } from "./wait-logic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = path.join(os.homedir(), ".config", "herdr-app");
const RECORD = path.join(CONFIG, "backlog", "orchestrator-sessions.json");
const LAUNCHER = path.join(CONFIG, "bin", "start-claude.ps1").replace(/\\/g, "/");
const ROOT = process.env.BACKLOG_HERDR_WORKTREES ?? "D:/worktrees/herdr";

const run = (command, args) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    if (answer.error) return { status: 127, stdout: "", stderr: answer.error.message };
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

const backlog = {
    async call(tool, args) {
        const answer = run(process.execPath, [path.join(HERE, "manager-call.mjs"), tool, JSON.stringify(args ?? {})]);
        if (answer.status !== 0) throw new Error(`${tool}: ${answer.stderr.trim() || `exit ${answer.status}`}`);
        return JSON.parse(answer.stdout);
    },
};

const records = fileRecords(RECORD);
const host = herdrHost({ run, records, newId: randomUUID, launcher: LAUNCHER, root: ROOT, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
const dispatcher = dispatcherName(os.hostname());
// The sessions this orchestrator counts against its limit: the ones it started.
const own = (row) => row.requestId !== null || records.all().some((r) => r.transcriptId === row.id);

async function main([command, ...rest]) {
    switch (command) {
        case "release":
            return { released: await releaseHeld({ backlog, dispatcher }) };
        case "deliver": {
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
            const given = words.join(" ");
            const title = given.startsWith("@") ? fs.readFileSync(given.slice(1), "utf8").trim() : given;
            const listed = await backlog.call("list_session_requests", { state: "requested" });
            if (listed?.paused) return { id, outcome: "paused" };
            const request = (listed?.requests ?? []).find((r) => r.id === id);
            if (!request) return { id, outcome: "gone" };
            return dispatchRequest(request, { backlog, host, dispatcher, title: title ?? "" });
        }
        case "mend": {
            const [folder, max = "2"] = rest;
            const sessions = path.join(os.tmpdir(), `herdr-orchestrator-sessions-${process.pid}.json`);
            fs.writeFileSync(sessions, JSON.stringify(await host.list()));
            const red = run(process.execPath, [path.join(HERE, "red-bot-prs.mjs"), folder, "--sessions", sessions]);
            fs.rmSync(sessions, { force: true });
            if (red.status !== 0) throw new Error(red.stderr.trim() || `red-bot-prs exited ${red.status}`);
            const outcomes = [];
            let started = 0;
            for (const line of red.stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))) {
                if (!line.brief || started >= Number(max)) {
                    outcomes.push({ repository: line.repository, number: line.number, outcome: line.skip ?? "held" });
                    continue;
                }
                try {
                    const handle = await host.start({ cwd: folder, brief: line.brief, title: line.title, background: mendBackground(line.repository, line.number) });
                    started += 1;
                    outcomes.push({ repository: line.repository, number: line.number, outcome: "started", sessionId: await host.sessionId(handle) });
                } catch (failure) {
                    outcomes.push({ repository: line.repository, number: line.number, outcome: "error", reason: failure?.message ?? String(failure) });
                }
            }
            return { outcomes };
        }
        case "list":
            return host.list();
        case "state":
            return { id: rest[0], state: await host.state(rest[0]) };
        default:
            throw new Error("usage: herdr-call.mjs release | deliver | count | dispatch <request id> <title>|@<file> | mend <clone folder> [max] | list | state <id>");
    }
}

main(process.argv.slice(2)).then(
    (result) => console.log(JSON.stringify(result)),
    (failure) => {
        console.error(failure?.message ?? String(failure));
        process.exit(1);
    },
);
