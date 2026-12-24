#!/usr/bin/env node
// One delivery.sequencer@1 operation, relayed to Backlog for the sequencer skill:
//
//   node sequencer-call.mjs <operation> [@<arguments file>]
//
// herdr has no request/response transport into a session, so the provider is Backlog itself
// (local ADR 0094 §16 and §17): the operation goes as an MCP tools/call of the same name and arguments
// to the app's loopback listener, under its "Backlog delivery" grant (mcpServer.grants.delivery,
// which holds factory:sequence), and Backlog's answer is printed verbatim. A new run starts there
// only while the repository's project manager is checked in; an operation on a run Backlog
// already holds is relayed whatever the heartbeat (local ADR 0094 §28).
//
// Prints { "unavailable": true, "reason" } and exits 0 when get_configuration or start_run finds
// no project manager checked in, there is no grant, or Backlog does not answer or refuses the
// grant: the flow-runner then walks .devbook/factory.json with its local sequencer. A refusal the
// tool itself returns is printed on stderr with exit 1: it is the tool's error, never
// unavailable. Writes nothing.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

import { authorization, readEndpoint } from "../../../hooks/backlog-grant.mjs";
import { repositoryOfOrigin } from "../../execute-plan/assets/agent-settings.mjs";
import { managersFolder, readHeartbeats } from "../../execute-plan/assets/manager-heartbeats.mjs";
import { managerOf } from "../../execute-plan/assets/plan-children.mjs";
import { parseRpc } from "../../project-manager/assets/pm-grant.mjs";

export const OPERATIONS = ["get_configuration", "start_run", "next_step", "complete_step", "wait_gate", "decide_gate"];

// The operations that begin a run; the rest carry the runId of one Backlog already holds.
export const STARTING_OPERATIONS = ["get_configuration", "start_run"];

// Backlog's wait_gate long-polls up to 50 seconds; every other operation answers at once.
export const timeoutOf = (operation) => (operation === "wait_gate" ? 90_000 : 30_000);

const unavailable = (reason) => ({ code: 0, stdout: JSON.stringify({ unavailable: true, reason }) });

// The tool's answer as Backlog wrote it — { stdout } — its refusal — { error } — or, for a body
// that is no JSON-RPC answer at all (not Backlog on that port), { unavailable } with why.
export function answerOf(body) {
    let message;
    try {
        message = parseRpc(body);
    } catch {
        message = null;
    }
    if (!message || (!message.error && !message.result)) return { unavailable: "The listener answered something that is not a JSON-RPC answer." };
    if (message.error) return { error: message.error.message ?? JSON.stringify(message.error) };
    const result = message.result;
    const text = (result.content || []).find((part) => part?.type === "text")?.text;
    if (result.isError) return { error: text || "The tool reported an error." };
    if (text) return { stdout: text };
    if (result.structuredContent && typeof result.structuredContent === "object") return { stdout: JSON.stringify(result.structuredContent) };
    return { error: "The tool answered nothing." };
}

const originOf = (cwd) => {
    const answer = spawnSync("git", ["-C", cwd, "remote", "get-url", "origin"], { encoding: "utf8", windowsHide: true });
    return answer.status === 0 ? repositoryOfOrigin(answer.stdout) : null;
};

// { code, stdout } or { code, stderr }: what the CLI prints and how it exits.
export async function relay(operation, args, { env = process.env, cwd = process.cwd(), heartbeats = readHeartbeats(managersFolder()), now = Date.now() } = {}) {
    if (!OPERATIONS.includes(operation)) return { code: 2, stderr: `usage: sequencer-call.mjs ${OPERATIONS.join("|")} [@<arguments file>]` };
    const repository = typeof args.repository === "string" && args.repository ? args.repository : originOf(cwd);
    if (!repository) return unavailable("No repository: pass repository as owner/name, or run in a checkout with an origin.");
    const sent = operation === "get_configuration" ? { ...args, repository } : args;

    const manager = STARTING_OPERATIONS.includes(operation) ? managerOf(heartbeats, repository, now) : { checkedIn: true };
    if (!manager.checkedIn) {
        return unavailable(`No project manager checked in for ${repository}${manager.at ? ` since ${manager.at}` : ""}: start /loop /backlog-herdr:project-manager in herdr.`);
    }
    const target = await readEndpoint("delivery", "/mcp", env);
    // No escape-hatch token: without the delivery grant there is no provider.
    const { header, error } = await authorization({ ...target, token: null }, "Backlog delivery", { env });
    if (!header) return unavailable(error);

    let response;
    let body;
    try {
        response = await fetch(target.url, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: header },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: operation, arguments: sent } }),
            signal: AbortSignal.timeout(timeoutOf(operation)),
        });
        body = await response.text();
    } catch (failure) {
        return unavailable(`Backlog did not answer at ${target.url}: ${failure?.message ?? failure}`);
    }
    if (response.status === 401 || response.status === 403) return unavailable(`Backlog refused the Backlog delivery grant (${response.status}): it is revoked or lacks factory:sequence.`);
    if (response.status < 200 || response.status >= 300) return unavailable(`Backlog answered ${response.status} at ${target.url}.`);
    const answer = answerOf(body);
    if ("unavailable" in answer) return unavailable(`${answer.unavailable} (${target.url})`);
    return "error" in answer ? { code: 1, stderr: `${operation}: ${answer.error}` } : { code: 0, stdout: answer.stdout };
}

function argumentsOf(value) {
    if (value === undefined) return {};
    const text = String(value).startsWith("@") ? fs.readFileSync(String(value).slice(1), "utf8") : String(value);
    const parsed = JSON.parse(text.replace(/^﻿/, ""));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The arguments must be one JSON object.");
    return parsed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [operation, file] = process.argv.slice(2);
    let outcome;
    try {
        outcome = await relay(operation, argumentsOf(file));
    } catch (failure) {
        outcome = { code: 2, stderr: failure?.message ?? String(failure) };
    }
    if (outcome.stdout !== undefined) process.stdout.write(`${outcome.stdout}\n`);
    if (outcome.stderr) process.stderr.write(`${outcome.stderr}\n`);
    process.exitCode = outcome.code;
}
