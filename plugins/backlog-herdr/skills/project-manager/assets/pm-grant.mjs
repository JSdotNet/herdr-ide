// One Backlog MCP tool call under a repository's own project manager grant (local ADR 0094 §16,
// ADR 0093 §10). The app makes one grant per registered repository, bound to it, and records its
// id in settings.json under mcpServer.grants.projectManagers["owner/name"]. A token of it reaches
// the read tools, list_needs_you, list_sessions, answer_question, decide_gate, transition and its
// own check_in, each for that repository alone, and never start_session (McpProjectManagerAccess
// in the app). The token is asked for through the app's headers helper, as every grant's is
// (../../../hooks/backlog-grant.mjs); nothing here keeps it past the call.

import { readFile } from "node:fs/promises";

import { authorization, DEFAULT_PORT, settingsPath } from "../../../hooks/backlog-grant.mjs";
import { projectManagerGrantOf } from "./pm-logic.mjs";

const CALL_TIMEOUT_MS = 30_000;

// The JSON-RPC response, whether the server answered plain JSON or server-sent events. Also read
// by the sequencer skill's sequencer-call.mjs, which relays an answer under the delivery grant.
export function parseRpc(body) {
    const trimmed = String(body ?? "").trim();
    if (trimmed.startsWith("{")) return JSON.parse(trimmed);
    let found = null;
    for (const line of trimmed.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const message = JSON.parse(line.slice(5).trim());
        if (message && (message.result || message.error)) found = message;
    }
    return found;
}

// What a tools/call answered: { result } for the tool's payload, else { refused } with the reason.
export function outcomeOf(status, body, repository) {
    if (status === 401 || status === 403) {
        return { refused: `Backlog refused the project manager grant of ${repository} (${status}): it is revoked or still pending.` };
    }
    if (status < 200 || status >= 300) return { refused: `Backlog answered ${status}.` };
    let message;
    try {
        message = parseRpc(body);
    } catch {
        return { refused: "Backlog answered something that is not JSON-RPC." };
    }
    if (message?.error) return { refused: message.error.message ?? JSON.stringify(message.error) };
    const result = message?.result;
    if (!result) return { refused: "Backlog answered no result." };
    const text = (result.content || []).find((part) => part?.type === "text")?.text;
    if (result.isError) return { refused: text || "The tool reported an error." };
    if (result.structuredContent && typeof result.structuredContent === "object") return { result: result.structuredContent };
    try {
        return { result: text ? JSON.parse(text) : null };
    } catch {
        return { result: text };
    }
}

// The endpoint and the grant for a repository: { url, grant } — grant null when the app records none.
export function endpointOf(env, settingsText, repository) {
    let mcp = {};
    try {
        mcp = JSON.parse(String(settingsText ?? ""))?.mcpServer || {};
    } catch {
        // A half-written settings.json reads as none.
    }
    const port = Number(env.BACKLOG_MCP_PORT) || Number(mcp.port) || DEFAULT_PORT;
    return { url: `http://127.0.0.1:${port}/mcp`, grant: projectManagerGrantOf(settingsText, repository) };
}

// Calls `tool` with `args` as the project manager of `repository`: its result, or a thrown reason.
export async function callAsProjectManager(repository, tool, args = {}, env = process.env) {
    let text = null;
    try {
        text = await readFile(settingsPath(env), "utf8");
    } catch {
        // No settings yet: the app has never started on this machine.
    }
    const target = endpointOf(env, text, repository);
    if (!target.grant) {
        throw new Error(`No project manager grant for ${repository}: start a Backlog app that makes one, with ${repository} registered, so it records it in ${settingsPath(env)}.`);
    }
    const { header, error } = await authorization({ grant: target.grant, token: null }, `project manager (${repository})`, { env });
    if (!header) throw new Error(error);
    let response;
    try {
        response = await fetch(target.url, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: header },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
            signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
        });
    } catch (failure) {
        throw new Error(`Backlog did not answer at ${target.url}: ${failure?.message ?? failure}`);
    }
    const outcome = outcomeOf(response.status, await response.text(), repository);
    if ("refused" in outcome) throw new Error(`${tool}: ${outcome.refused}`);
    return outcome.result;
}
