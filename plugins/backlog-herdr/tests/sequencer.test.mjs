// The sequencer skill's relay (skills/sequencer/assets/sequencer-call.mjs), driven against a
// stand-in for Backlog's loopback MCP listener, its settings.json and its headers helper.
//   node --test plugins/backlog-herdr/tests/sequencer.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { answerOf, OPERATIONS, relay, timeoutOf } from "../skills/sequencer/assets/sequencer-call.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, "..", "skills", "sequencer", "assets", "sequencer-call.mjs");
const SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "sequencer", "SKILL.md"), "utf8");
const REPO = "acme/widgets";
const NOW = Date.parse("2026-12-16T12:00:00Z");
const fresh = [{ repository: REPO, at: new Date(NOW - 5 * 60_000).toISOString() }];

// Two answers delivery 1.46.0's walk vector walks/walk-default-feature.json expects, as Backlog
// would send them: the relay must hand each on byte for byte.
const WALK = [
    { step: "update-base", phase: "phase-update-base", budgetLeft: null, fields: {} },
    { step: "implement", phase: "phase-implement", budgetLeft: null, fields: {}, skipped: [{ step: "plan", when: { kinds: ["create"] } }] },
];

// A Backlog stand-in: settings.json and a headers helper under a temporary LOCALAPPDATA, and a
// listener that records each JSON-RPC request and answers what `reply` says.
async function backlog(reply = () => ({ status: 200, body: rpc({ ok: true }) }), { grant = "g-delivery", helper = true } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "seq-"));
    const requests = [];
    const server = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
            const message = JSON.parse(body);
            requests.push({ authorization: req.headers.authorization, message });
            const { status, body: out, type = "application/json", drop = false } = reply(message);
            res.writeHead(status, { "content-type": type });
            if (drop) {
                res.write("event: message\n");
                res.socket.destroy();
                return;
            }
            res.end(out);
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const app = path.join(root, "Backlog");
    fs.mkdirSync(path.join(app, "hooks"), { recursive: true });
    fs.writeFileSync(path.join(app, "settings.json"), JSON.stringify({ mcpServer: { port, grants: grant ? { delivery: grant } : {} } }));
    if (helper) fs.writeFileSync(path.join(app, "hooks", "backlog-mcp-headers.mjs"), `console.log(JSON.stringify({ Authorization: "Bearer t-" + process.argv[3] }));`);
    const env = { ...process.env, LOCALAPPDATA: root, XDG_DATA_HOME: root, BACKLOG_MCP_PORT: "", BACKLOG_MCP_TOKEN: "" };
    const stop = () => new Promise((resolve) => server.close(resolve));
    const close = async () => {
        if (server.listening) await stop();
        fs.rmSync(root, { recursive: true, force: true });
    };
    return { root, env, port, requests, stop, close };
}

const text = (value) => JSON.stringify(value);
function rpc(value, { isError = false, raw } = {}) {
    return text({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: raw ?? text(value) }], structuredContent: value, isError } });
}

test("the skill is model-invocable and lists every operation", () => {
    assert.doesNotMatch(SKILL, /disable-model-invocation:\s*true/);
    for (const operation of OPERATIONS) assert.match(SKILL, new RegExp(operation));
    const body = SKILL.split(/^---$/m).slice(2).join("---").trim().split(/\r?\n/);
    assert.ok(body.length <= 40, `SKILL.md body is ${body.length} lines`);
});

test("wait_gate gets a long timeout, every other operation a short one", () => {
    assert.ok(timeoutOf("wait_gate") > 50_000);
    for (const operation of OPERATIONS.filter((o) => o !== "wait_gate")) assert.ok(timeoutOf(operation) < timeoutOf("wait_gate"));
});

const stale = [
    [],
    [{ repository: REPO, at: new Date(NOW - 41 * 60_000).toISOString() }],
    // A five-minute pace is stale after fifteen minutes.
    [{ repository: REPO, at: new Date(NOW - 16 * 60_000).toISOString(), heartbeatMinutes: 5 }],
    [{ repository: "other/repo", at: new Date(NOW).toISOString() }],
];

test("no heartbeat, or one older than its declared pace (30 when it names none) plus 10 minutes, makes get_configuration and start_run unavailable without calling Backlog", async () => {
    const b = await backlog();
    try {
        for (const heartbeats of stale) {
            for (const [operation, args] of [["get_configuration", { repository: REPO, commit: "abc123" }], ["start_run", { repository: REPO, flow: "flow-code" }]]) {
                const out = await relay(operation, args, { env: b.env, heartbeats, now: NOW });
                assert.equal(out.code, 0);
                const answer = JSON.parse(out.stdout);
                assert.equal(answer.unavailable, true);
                assert.match(answer.reason, /project manager/);
            }
        }
        assert.equal(b.requests.length, 0);
    } finally {
        await b.close();
    }
});

test("an operation on a run Backlog already holds is relayed whatever the heartbeat", async () => {
    const b = await backlog(() => ({ status: 200, body: rpc({ ok: true }) }));
    try {
        const calls = [
            ["next_step", { runId: "r1", repository: REPO }],
            ["complete_step", { runId: "r1", step: "review", outcome: "clean", repository: REPO }],
            ["wait_gate", { runId: "r1", gate: "personal-validation", repository: REPO }],
            ["decide_gate", { runId: "r1", gate: "personal-validation", decision: "approve", repository: REPO }],
        ];
        for (const heartbeats of stale) {
            for (const [operation, args] of calls) {
                const out = await relay(operation, args, { env: b.env, heartbeats, now: NOW });
                assert.equal(out.code, 0);
                assert.equal(out.stdout, text({ ok: true }));
            }
        }
        assert.deepEqual(
            b.requests.map((request) => request.message.params.name),
            stale.flatMap(() => calls.map(([operation]) => operation)),
        );
    } finally {
        await b.close();
    }
});

test("an operation on a run is still unavailable when Backlog does not answer, heartbeat or not", async () => {
    const b = await backlog();
    await b.stop();
    try {
        const out = await relay("wait_gate", { runId: "r1", gate: "personal-validation", repository: REPO }, { env: b.env, heartbeats: [], now: NOW });
        assert.equal(out.code, 0);
        assert.equal(JSON.parse(out.stdout).unavailable, true);
        assert.match(JSON.parse(out.stdout).reason, /did not answer/);
    } finally {
        await b.close();
    }
});

test("no grant recorded is unavailable, even with the BACKLOG_MCP_TOKEN escape hatch set", async () => {
    const b = await backlog(undefined, { grant: null });
    try {
        const out = await relay("next_step", { runId: "r1", repository: REPO }, { env: { ...b.env, BACKLOG_MCP_TOKEN: "dev" }, heartbeats: fresh, now: NOW });
        assert.equal(b.requests.length, 0);
        assert.equal(out.code, 0);
        assert.match(JSON.parse(out.stdout).reason, /No Backlog delivery grant/);
    } finally {
        await b.close();
    }
});

test("Backlog not listening is unavailable", async () => {
    const b = await backlog();
    await b.stop();
    try {
        const out = await relay("next_step", { runId: "r1", repository: REPO }, { env: b.env, heartbeats: fresh, now: NOW });
        assert.equal(out.code, 0);
        assert.match(JSON.parse(out.stdout).reason, /did not answer/);
    } finally {
        await b.close();
    }
});

test("an answer dropped after its headers, or a listener that is not JSON-RPC, is unavailable", async () => {
    for (const reply of [() => ({ status: 200, type: "text/event-stream", drop: true }), () => ({ status: 200, type: "text/html", body: "<html>hello</html>" })]) {
        const b = await backlog(reply);
        try {
            const out = await relay("wait_gate", { runId: "r1", gate: "personal-validation", repository: REPO }, { env: b.env, heartbeats: fresh, now: NOW });
            assert.equal(out.code, 0);
            assert.equal(JSON.parse(out.stdout).unavailable, true);
        } finally {
            await b.close();
        }
    }
});

test("a refused grant, 401 or 403, is unavailable", async () => {
    for (const status of [401, 403]) {
        const b = await backlog(() => ({ status, body: "" }));
        try {
            const out = await relay("next_step", { runId: "r1", repository: REPO }, { env: b.env, heartbeats: fresh, now: NOW });
            assert.equal(out.code, 0);
            assert.deepEqual(Object.keys(JSON.parse(out.stdout)), ["unavailable", "reason"]);
            assert.match(JSON.parse(out.stdout).reason, new RegExp(String(status)));
        } finally {
            await b.close();
        }
    }
});

test("the operation goes as tools/call with its name and arguments unchanged, under the delivery grant", async () => {
    const args = { runId: "r1", step: "review", outcome: "blockers", output: "slice 1 · 2 blockers", repository: REPO };
    const b = await backlog(() => ({ status: 200, body: rpc({ step: "implement" }) }));
    try {
        const out = await relay("complete_step", args, { env: b.env, heartbeats: fresh, now: NOW });
        assert.equal(out.code, 0);
        assert.equal(out.stdout, text({ step: "implement" }));
        assert.equal(b.requests.length, 1);
        assert.equal(b.requests[0].authorization, "Bearer t-g-delivery");
        assert.equal(b.requests[0].message.method, "tools/call");
        assert.deepEqual(b.requests[0].message.params, { name: "complete_step", arguments: args });
    } finally {
        await b.close();
    }
});

test("an answer sent as server-sent events is relayed the same", async () => {
    const answer = { decision: "approve", note: null, choice: null, followUpEntryId: null, by: "person" };
    const b = await backlog(() => ({ status: 200, type: "text/event-stream", body: `event: message\ndata: ${rpc(answer)}\n\n` }));
    try {
        const out = await relay("wait_gate", { runId: "r1", gate: "personal-validation", repository: REPO }, { env: b.env, heartbeats: fresh, now: NOW });
        assert.equal(out.code, 0);
        assert.equal(out.stdout, text(answer));
    } finally {
        await b.close();
    }
});

test("a tool refusal is passed through as the tool's error, never unavailable", async () => {
    const replies = [
        () => ({ status: 200, body: rpc(null, { isError: true, raw: "sequencer.unknown_run: no run r9" }) }),
        () => ({ status: 200, body: text({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "sequencer.outcome_not_in_set: shipped" } }) }),
    ];
    for (const reply of replies) {
        const b = await backlog(reply);
        try {
            const out = await relay("complete_step", { runId: "r9", repository: REPO }, { env: b.env, heartbeats: fresh, now: NOW });
            assert.equal(out.code, 1);
            assert.equal(out.stdout, undefined);
            assert.match(out.stderr, /^complete_step: sequencer\./);
        } finally {
            await b.close();
        }
    }
});

test("an empty tool answer is a refusal, never an empty answer", () => {
    assert.deepEqual(answerOf(text({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "" }] } })), { error: "The tool answered nothing." });
});

test("the repository comes from the checkout's origin when the arguments name none", async () => {
    const checkout = fs.mkdtempSync(path.join(os.tmpdir(), "seq-repo-"));
    spawnSync("git", ["init", "-q", checkout]);
    spawnSync("git", ["-C", checkout, "remote", "add", "origin", `https://github.com/${REPO}.git`]);
    const b = await backlog(() => ({ status: 200, body: rpc({ none: true }) }));
    try {
        const out = await relay("get_configuration", { commit: "abc123" }, { env: b.env, cwd: checkout, heartbeats: fresh, now: NOW });
        assert.equal(out.stdout, text({ none: true }));
        assert.deepEqual(b.requests[0].message.params.arguments, { commit: "abc123", repository: REPO });
    } finally {
        await b.close();
        fs.rmSync(checkout, { recursive: true, force: true });
    }
});

test("the answers a walk vector expects reach the runner byte for byte", async () => {
    for (const expected of WALK) {
        const raw = text(expected);
        const b = await backlog(() => ({ status: 200, body: rpc(expected, { raw }) }));
        try {
            const out = await relay("next_step", { runId: "r1", repository: REPO }, { env: b.env, heartbeats: fresh, now: NOW });
            assert.equal(out.stdout, raw);
        } finally {
            await b.close();
        }
    }
});

test("the command line prints the answer and exits as the relay says", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "seq-home-"));
    const file = path.join(home, "args.json");
    fs.writeFileSync(file, text({ flow: "flow-code", repository: REPO }));
    const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home, BACKLOG_MCP_PORT: "", BACKLOG_MCP_TOKEN: "" };
    try {
        const ok = spawnSync(process.execPath, [SCRIPT, "start_run", `@${file}`], { env, encoding: "utf8" });
        assert.equal(ok.status, 0);
        assert.equal(JSON.parse(ok.stdout).unavailable, true);
        const bad = spawnSync(process.execPath, [SCRIPT, "advance", `@${file}`], { env, encoding: "utf8" });
        assert.equal(bad.status, 2);
        assert.match(bad.stderr, /usage/);
    } finally {
        fs.rmSync(home, { recursive: true, force: true });
    }
});
