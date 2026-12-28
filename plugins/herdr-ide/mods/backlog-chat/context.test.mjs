// node --test context.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  contextBreakdown, contextPercent, emptyContext, foldContext, folderSettings, formatShare, formatTokens, isRequestLine, resolveWindow, sharedFill, windowLabel,
} from "./context.js";

// A trimmed, synthetic terminal transcript: the attachments, two main-thread request shapes, a
// sub-agent's request in between, and two replies.
const FIXTURE = readFileSync(new URL("../../tests/fixtures/session-context.jsonl", import.meta.url), "utf8");
const foldText = (facts, text) => text.split("\n").filter(Boolean).reduce((f, line) => foldContext(f, JSON.parse(line)), facts);

test("context use is the last main-thread reply's request without its output, or what a compaction kept", () => {
  const f = emptyContext();
  foldContext(f, { type: "assistant", message: { model: "claude-opus-5-5", usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 99_000, output_tokens: 998 }, content: [] } });
  assert.deepEqual(f.context, { tokens: 100_002, model: "claude-opus-5-5" });
  foldContext(f, { type: "assistant", isSidechain: true, message: { usage: { input_tokens: 5 }, content: [] } });
  assert.equal(f.context.tokens, 100_002);
  foldContext(f, { type: "assistant", message: { model: "<synthetic>", content: [] } });
  assert.equal(f.context.tokens, 100_002);
  foldContext(f, { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 368_260, postTokens: 30_000 } });
  assert.deepEqual(f.context, { tokens: 30_000, model: "claude-opus-5-5" });
  assert.deepEqual(f.compactions, [{ trigger: "auto", pre: 368_260, post: 30_000, model: "claude-opus-5-5" }]);
  assert.equal(contextPercent({ tokens: 108_000 }, 400_000), 27);
  assert.equal(contextPercent(null, 400_000), null);
});

test("the terminal transcript's main thread gives the shape, the listings, the deferred tools and the first request", () => {
  const f = foldText(emptyContext(), FIXTURE);
  assert.equal(f.context.tokens, 106_001);
  assert.equal(f.firstRequestTokens, 20_003);
  assert.equal(f.model, "claude-opus-5-5");
  assert.equal(f.shape.systemChars, "SYSTEM-TEXT-MARKER You are a test.".length + "Be brief.".length);
  assert.deepEqual(f.shape.tools.system.names, ["Read"]);
  assert.deepEqual(f.shape.tools.mcp.names, ["mcp__docs__read", "mcp__docs__write", "mcp__docs__search"], "the latest main-thread shape, not the sub-agent's");
  assert.deepEqual(f.memory.map((m) => [m.path, m.type]), [["D:\\w\\demo\\CLAUDE.md", "Project"], ["C:\\Users\\you\\.claude\\projects\\demo\\memory\\MEMORY.md", "AutoMem"]]);
  assert.equal(f.memory[1].chars, "- a remembered fact".length);
  assert.deepEqual([f.skills.count, f.skills.names], [2, ["alpha", "beta"]]);
  assert.deepEqual([...f.mcpInstructions.keys()], ["docs"], "tracker was removed");
  assert.deepEqual([...f.agents.keys()], ["reviewer", "planner"], "Explore is built in");
  assert.deepEqual([...f.deferred].sort(), ["CronCreate", "mcp__docs__fetch", "mcp__docs__search"]);
});

test("the folded facts keep sizes and names, never the text they were counted from", () => {
  const f = foldText(emptyContext(), FIXTURE);
  const kept = JSON.stringify(f, (_k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));
  assert.ok(!kept.includes("SYSTEM-TEXT-MARKER"), "no system prompt text");
  assert.ok(!kept.includes("MEMORY-TEXT-MARKER"), "no memory file text");
  assert.ok(!kept.includes("Reads a file."), "no tool schema");
});

test("a sub-agent's request never feeds the context: its shape is not the one shown", () => {
  const f = foldText(emptyContext(), FIXTURE.split("\n").slice(0, 13).join("\n"));
  assert.equal(f.shape.tools.system.count + f.shape.tools.mcp.count, 3);
  assert.equal(f.context.tokens, 20_003);
});

test("a later initial listing replaces the skills and agents; a delta adds to them", () => {
  const f = emptyContext();
  foldContext(f, { type: "attachment", attachment: { type: "skill_listing", content: "- a\n- b", skillCount: 2, isInitial: true, names: ["a", "b"] } });
  foldContext(f, { type: "attachment", attachment: { type: "skill_listing", content: "- c", skillCount: 1, isInitial: false, names: ["c"] } });
  assert.deepEqual([f.skills.count, f.skills.names, f.skills.chars], [3, ["a", "b", "c"], 10]);
  foldContext(f, { type: "attachment", attachment: { type: "skill_listing", content: "- a", skillCount: 1, isInitial: true, names: ["a"] } });
  assert.deepEqual([f.skills.count, f.skills.chars], [1, 3]);
  foldContext(f, { type: "attachment", attachment: { type: "agent_listing_delta", addedTypes: ["x", "y"], addedLines: ["- x: one", "- y: two"], builtInTypes: [], isInitial: true } });
  foldContext(f, { type: "attachment", attachment: { type: "agent_listing_delta", addedTypes: [], addedLines: [], builtInTypes: [], removedTypes: ["x"] } });
  assert.deepEqual([...f.agents], [["y", 8]]);
});

const SONNET_45 = "claude-sonnet-4-5";
test("the window: the layout's override, then settings, then a compaction, then auto", () => {
  const w = (args) => { const r = resolveWindow(args); return [r.window, r.modelWindow, r.source]; };
  assert.deepEqual(w({ model: "claude-opus-5-5" }), [400_000, 1_000_000, "auto"], "a native 1M model auto-compacts at 400K");
  assert.deepEqual(w({ model: "claude-fable" }), [400_000, 1_000_000, "auto"]);
  assert.deepEqual(w({ model: "claude-opus-4-7" }), [400_000, 1_000_000, "auto"]);
  assert.deepEqual(w({ model: "claude-haiku-4-5-20251001" }), [200_000, 200_000, "auto"]);
  assert.deepEqual(w({ model: `${SONNET_45}[1m]` }), [400_000, 1_000_000, "auto"]);
  assert.deepEqual(w({ model: SONNET_45 }), [200_000, 200_000, "auto"]);
  assert.deepEqual(w({ model: "claude-opus-5-5", settings: [{ modelSettings: { "claude-opus-5-5": { autoCompactWindow: 1_000_000 } } }] }), [1_000_000, 1_000_000, "settings"]);
  assert.deepEqual(w({ model: "claude-opus-5-5", settings: [{}, { autoCompactWindow: 200_000 }] }), [200_000, 1_000_000, "settings"]);
  assert.deepEqual(w({ model: "claude-opus-5-5", settings: [{ autoCompactWindow: 600_000 }, { modelSettings: { "claude-opus-5-5": { autoCompactWindow: 1_000_000 } } }] }), [1_000_000, 1_000_000, "settings"], "a model's own setting wins");
  assert.deepEqual(w({ model: "claude-opus-5-5", settings: [{ env: { CLAUDE_CODE_DISABLE_1M_CONTEXT: "1" } }] }), [200_000, 200_000, "settings"]);
  assert.deepEqual(w({ model: "claude-opus-5-5", settings: [{ autoCompactWindow: 1_000_000, env: { CLAUDE_CODE_DISABLE_1M_CONTEXT: "true" } }] }), [200_000, 200_000, "settings"], "capped at the model window");
  assert.deepEqual(w({ model: "claude-opus-5-5", compactions: [{ trigger: "auto", pre: 368_260, post: 28_000 }] }), [400_000, 1_000_000, "compaction"]);
  assert.deepEqual(w({ model: "claude-opus-5-5", compactions: [{ trigger: "auto", pre: 969_958, post: 30_000 }] }), [1_000_000, 1_000_000, "compaction"]);
  assert.deepEqual(w({ model: "claude-opus-5-5", compactions: [{ trigger: "auto", pre: 247_989, post: 31_253 }] }), [400_000, 1_000_000, "compaction"], "a compaction well past 200K ran on a larger window");
  assert.deepEqual(w({ model: "claude-opus-5-5", compactions: [{ trigger: "manual", pre: 90_000, post: 9_000 }] }), [400_000, 1_000_000, "auto"], "a manual compaction says nothing");
  assert.deepEqual(w({ model: "claude-opus-5-5", tokens: 450_000 }), [1_000_000, 1_000_000, "auto"], "a context past the window means a raised one");
  assert.deepEqual(w({ model: "claude-opus-5-5", configured: 500_000, settings: [{ autoCompactWindow: 200_000 }], compactions: [{ trigger: "auto", pre: 969_958 }] }), [500_000, 1_000_000, "layout"]);
});

test("a compaction counts only under the model it was made with; one with no recorded model is capped at the model window", () => {
  const w = (args) => { const r = resolveWindow(args); return [r.window, r.modelWindow, r.source]; };
  const big = [{ trigger: "auto", pre: 969_958, post: 30_000, model: "claude-opus-5-5" }];
  assert.deepEqual(w({ model: "claude-haiku-4-5", compactions: big }), [200_000, 200_000, "auto"], "another model's compaction says nothing");
  assert.deepEqual(w({ model: "claude-opus-5-5", compactions: big }), [1_000_000, 1_000_000, "compaction"]);
  assert.deepEqual(w({ model: "claude-haiku-4-5", compactions: [{ trigger: "auto", pre: 368_000, post: 30_000 }] }), [200_000, 200_000, "compaction"], "an unrecorded model's compaction stays capped");
  assert.deepEqual(w({ model: "claude-sonnet-4-5", compactions: [{ trigger: "auto", pre: 967_000, post: 30_000, model: "claude-sonnet-4-5" }] }), [1_000_000, 1_000_000, "compaction"],
    "the same model compacting near 1M ran on a 1M window, whatever its id says");
  const f = emptyContext();
  foldContext(f, { type: "attachment", attachment: { type: "model", identity: { modelId: "claude-opus-5-5" } } });
  foldContext(f, { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 368_000, postTokens: 28_000 } });
  assert.equal(f.compactions[0].model, "claude-opus-5-5");
});

test("only the layout or a settings file makes the window Set; a compaction or auto reads Auto", () => {
  assert.deepEqual(["layout", "settings", "compaction", "auto"].map(windowLabel), ["Set", "Set", "Auto", "Auto"]);
});

test("old date-suffixed ids with the family last are not 1M models", () => {
  for (const id of ["claude-3-5-haiku-20241022", "claude-3-7-sonnet-20250219", "claude-3-opus-20240229"]) {
    assert.deepEqual([resolveWindow({ model: id }).window, resolveWindow({ model: id }).modelWindow], [200_000, 200_000], id);
  }
  assert.equal(resolveWindow({ model: "claude-sonnet-4-20250514" }).modelWindow, 200_000);
  assert.equal(resolveWindow({ model: "claude-opus-4-7-20260101" }).modelWindow, 1_000_000);
});

test("a repeated skill listing does not count a skill twice", () => {
  const f = emptyContext();
  foldContext(f, { type: "attachment", attachment: { type: "skill_listing", content: "- a\n- b", skillCount: 2, isInitial: true, names: ["a", "b"] } });
  foldContext(f, { type: "attachment", attachment: { type: "skill_listing", content: "- b", skillCount: 1, isInitial: false, names: ["b"] } });
  assert.deepEqual([f.skills.count, f.skills.names], [2, ["a", "b"]]);
});

test("the skill count is capped with the names it keeps", () => {
  const f = emptyContext();
  const names = Array.from({ length: 1_200 }, (_, i) => `s${i}`);
  foldContext(f, { type: "attachment", attachment: { type: "skill_listing", content: "x", skillCount: 1_200, isInitial: true, names } });
  assert.deepEqual([f.skills.count, f.skills.names.length], [1_000, 1_000]);
});

test("a request shape still in use is kept while newer shapes come and go", () => {
  const f = emptyContext();
  const shape = (hash, tools) => ({ type: "api-request-shape", shapeHash: hash, shape: { system: [], tools: tools.map((name) => ({ name })) } });
  const request = (hash) => ({ type: "api-request", querySource: "repl_main_thread", shapeHash: hash });
  foldContext(f, shape("main", ["Read", "Edit"]));
  for (let i = 0; i < 6; i++) {
    foldContext(f, shape(`other-${i}`, ["Read"]));
    foldContext(f, request("main"));
  }
  foldContext(f, request("other-5"));
  foldContext(f, request("main"));
  assert.equal(f.shape.tools.system.count, 2);
});

test("formats tokens and shares as Claude Desktop does", () => {
  assert.deepEqual([106_800, 400_000, 33_120, 1_000_000, 850, 0].map(formatTokens), ["106.8K", "400K", "33.1K", "1M", "850", "0"]);
  assert.deepEqual([8.27, 0.04, 65].map(formatShare), ["8.3%", "0%", "65%"]);
});

// Characters per token: system prompt 3.2, system tools 2.6, MCP tools 2.9, memory 2.55, skills 3,
// MCP instructions 3.1, custom agents 3 — so each category below is 1,000 tokens.
const sized = (over = {}) => ({
  ...emptyContext(),
  context: { tokens: 10_000, model: "claude-opus-5-5" },
  firstRequestTokens: 20_000,
  shape: { systemChars: 3_200, tools: { system: { count: 4, chars: 2_600, names: ["Read"] }, mcp: { count: 2, chars: 2_900, names: ["mcp__a__x", "mcp__a__y"] } } },
  memory: [{ path: "CLAUDE.md", type: "Project", chars: 2_550 }],
  skills: { count: 3, chars: 3_000, names: ["a", "b", "c"] },
  mcpInstructions: new Map([["a", 3_100]]),
  agents: new Map([["reviewer", 1_000], ["planner", 2_000]]),
  deferred: new Set(["CronCreate", "mcp__a__z", "mcp__b__z"]),
  ...over,
});
const WINDOW = { window: 400_000, modelWindow: 1_000_000, source: "auto" };

test("the breakdown sizes each category from its characters, Messages the rest, then the buffer and free space", () => {
  const b = contextBreakdown(sized(), WINDOW);
  assert.deepEqual(b.rows.map((r) => [r.key, r.tokens, r.estimated, r.count ?? null]), [
    ["systemTools", 1_000, true, 4], ["mcpTools", 1_000, true, 2], ["messages", 3_000, false, null], ["memory", 1_000, true, 1],
    ["systemPrompt", 1_000, true, null], ["skills", 1_000, true, 3], ["mcpInstructions", 1_000, true, null], ["agents", 1_000, true, 2],
  ]);
  assert.equal(b.rows[0].share, 0.25);
  assert.deepEqual(b.rows.find((r) => r.key === "agents").items, ["reviewer", "planner"]);
  assert.deepEqual(b.rows.find((r) => r.key === "memory").items, ["CLAUDE.md"]);
  assert.deepEqual(b.reserve.map((r) => [r.key, r.tokens, r.estimated]), [["buffer", 33_000, true], ["free", 357_000, false]]);
  assert.deepEqual([b.used, b.window, b.percent], [10_000, 400_000, 3]);
  assert.deepEqual(b.deferred, { mcp: 2, system: 1 });
});

test("the estimates are scaled down to the first request's measured total, and all rows sum to the used total", () => {
  const b = contextBreakdown(sized({ firstRequestTokens: 3_500 }), WINDOW);
  const fixed = b.rows.filter((r) => r.key !== "messages").reduce((n, r) => n + r.tokens, 0);
  assert.equal(fixed, 3_500);
  assert.equal(b.rows.reduce((n, r) => n + r.tokens, 0), 10_000);
  const tight = contextBreakdown(sized({ firstRequestTokens: null, context: { tokens: 5_000 } }), WINDOW);
  assert.equal(tight.rows.find((r) => r.key === "messages").tokens, 0, "Messages floors at 0");
  assert.equal(tight.rows.reduce((n, r) => n + r.tokens, 0), 5_000);
});

test("a missing line drops its row; with no request shape the breakdown is the total alone", () => {
  const bare = contextBreakdown(sized({ memory: [], skills: null, mcpInstructions: new Map(), agents: new Map() }), WINDOW);
  assert.deepEqual(bare.rows.map((r) => r.key), ["systemTools", "mcpTools", "messages", "systemPrompt"]);
  const none = contextBreakdown(sized({ shape: null }), WINDOW);
  assert.deepEqual([none.rows, none.reserve, none.used, none.percent], [[], [], 10_000, 3]);
  assert.equal(contextBreakdown(emptyContext(), WINDOW).used, null);
});

test("only the main thread's request lines are read outside the conversation", () => {
  assert.equal(isRequestLine('{"type":"api-request","querySource":"sdk"}'), true);
  assert.equal(isRequestLine('{"type":"api-request-shape","shapeHash":"s1"}'), true);
  assert.equal(isRequestLine('{"type":"api-request-blob","x":1}'), false);
  assert.equal(isRequestLine('{"parentUuid":"a","type":"attachment"}'), false);
});

test("the shared fill counts the reply too, keeps the other agents and drops those that are gone", () => {
  const f = emptyContext();
  const was = { a: { tokens: 1, model: "m" }, gone: { tokens: 2, model: "m" } };
  assert.deepEqual(sharedFill(was, new Set(["a", "b"]), "b", f), { a: { tokens: 1, model: "m" } }, "nothing measured yet");
  foldContext(f, { type: "assistant", message: { model: "claude-opus-5-5", usage: { input_tokens: 100, output_tokens: 20 } } });
  assert.deepEqual(sharedFill(was, new Set(["a", "b"]), "b", f), { a: { tokens: 1, model: "m" }, b: { tokens: 120, model: "claude-opus-5-5" } });
  foldContext(f, { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 100, postTokens: 30 } });
  assert.equal(sharedFill(null, new Set(["b"]), "b", f).b.tokens, 30, "a compaction dropped the reply");
});

test("a folder's local settings come before its shared ones; a missing or broken file is left out", async () => {
  const files = { "D:/w/.claude/settings.local.json": '{"autoCompactWindow":200000}', "D:/w/.claude/settings.json": '{"autoCompactWindow":600000}' };
  const read = async (file) => files[file] ?? null;
  assert.deepEqual((await folderSettings(read, "D:/w")).map((s) => s.autoCompactWindow), [200_000, 600_000]);
  files["D:/w/.claude/settings.local.json"] = "{ broken";
  assert.deepEqual((await folderSettings(read, "D:/w")).map((s) => s.autoCompactWindow), [600_000]);
  assert.deepEqual(await folderSettings(read, "D:/none"), []);
  assert.deepEqual(await folderSettings(read, null), []);
});
