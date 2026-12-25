// node --test session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contextBreakdown, contextPercent, emptyFacts, entryTime, fold, foldSubagentText, foldText, followedSessionAddress, followedSessionFrom, folderName, formatShare, formatTokens,
  branchPullRequest, changesFromShortstat, changesNothing, checksLook, checksOf, createPrState, createPrText, diffBase, formatCount, looseChanges, linesFromGrep, shownPullRequests, ghArguments, githubTarget, labelledSession, paneShows, planBaseFinder, prLook, readToEnd, unreadSession, prOpened, pullRequestFromGh, resolveWindow, sessionEntry, shouldAskGitHub, taskLook, windowLabel, worktreeText,
} from "./session.js";
import { readdirSync, readFileSync } from "node:fs";

// A trimmed, synthetic terminal transcript: the attachments, two main-thread request shapes, a
// sub-agent's request in between, and two replies.
const FIXTURE = readFileSync(new URL("../../tests/fixtures/session-context.jsonl", import.meta.url), "utf8");
// A trimmed sub-agent transcript (<session>/subagents/agent-*.jsonl) whose thread pushed the branch
// and opened the pull request, as the observed herdr session's did.
const SUBAGENT = readFileSync(new URL("../../tests/fixtures/session-subagent.jsonl", import.meta.url), "utf8");

// A synthetic session that was pasted an entry, read it and another one, moved it to In progress,
// and later failed to reach Backlog.
const ENTRY = readFileSync(new URL("../../tests/fixtures/session-entry.jsonl", import.meta.url), "utf8");
const OWN = "11111111-aaaa-4bbb-8ccc-000000000007";
const OTHER = "11111111-aaaa-4bbb-8ccc-000000000006";

const use = (id, name, input) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
const result = (id, text, toolUseResult = null, isError = false) => ({
  type: "user", toolUseResult, message: { content: [{ type: "tool_result", tool_use_id: id, content: text, is_error: isError }] },
});
const lines = (...ls) => ls.map((l) => JSON.stringify(l)).join("\n");

test("the Code tab's plan: a whole list, then advance, done and start move along it", () => {
  const f = emptyFacts();
  fold(f, use("a", "mcp__ccd_turn__update_plan", { items: [
    { content: "Read", status: "in_progress" }, { content: "Build", status: "pending" }, { content: "Ship", status: "pending" },
  ] }));
  assert.deepEqual(f.tasks.map((t) => t.status), ["in_progress", "pending", "pending"]);
  fold(f, use("b", "mcp__ccd_turn__update_plan", { advance: true }));
  assert.deepEqual(f.tasks.map((t) => t.status), ["completed", "in_progress", "pending"]);
  fold(f, use("c", "mcp__ccd_turn__update_plan", { done: [2], start: 3 }));
  assert.deepEqual(f.tasks.map((t) => t.status), ["completed", "completed", "in_progress"]);
  fold(f, use("d", "mcp__ccd_turn__wrap_up", { recap: "x" }));
  assert.deepEqual(f.tasks.map((t) => t.status), ["completed", "completed", "completed"]);
  assert.equal(f.tasks[1].label, "Build");
});

test("TodoWrite replaces the list; TaskCreate adds one by its result's id and TaskUpdate moves it", () => {
  const f = emptyFacts();
  fold(f, use("a", "TodoWrite", { todos: [{ content: "One", status: "completed" }, { content: "Two", status: "pending" }] }));
  assert.deepEqual(f.tasks.map((t) => t.label), ["One", "Two"]);
  foldText(f, lines(use("b", "TaskCreate", { subject: "Three" }), result("b", "Task #7 created", { task: { id: "7", subject: "Three" } })));
  assert.equal(f.tasks.at(-1).id, "7");
  fold(f, use("c", "TaskUpdate", { taskId: "7", status: "in_progress" }));
  assert.equal(f.tasks.at(-1).status, "in_progress");
  fold(f, use("d", "TaskUpdate", { taskId: "7", status: "deleted" }));
  assert.equal(f.tasks.length, 2);
});

test("context use is the last main-thread reply's request without its output, or what a compaction kept", () => {
  const f = emptyFacts();
  fold(f, { type: "assistant", message: { model: "claude-opus-5-5", usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 99_000, output_tokens: 998 }, content: [] } });
  assert.deepEqual(f.context, { tokens: 100_002, model: "claude-opus-5-5" });
  fold(f, { type: "assistant", isSidechain: true, message: { usage: { input_tokens: 5 }, content: [] } });
  assert.equal(f.context.tokens, 100_002);
  fold(f, { type: "assistant", message: { model: "<synthetic>", content: [] } });
  assert.equal(f.context.tokens, 100_002);
  fold(f, { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 368_260, postTokens: 30_000 } });
  assert.deepEqual(f.context, { tokens: 30_000, model: "claude-opus-5-5" });
  assert.deepEqual(f.compactions, [{ trigger: "auto", pre: 368_260, post: 30_000, model: "claude-opus-5-5" }]);
  assert.equal(contextPercent({ tokens: 108_000 }, 400_000), 27);
  assert.equal(contextPercent(null, 400_000), null);
});

test("the terminal transcript's main thread gives the shape, the listings, the deferred tools and the first request", () => {
  const f = foldText(emptyFacts(), FIXTURE);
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
  const f = foldText(emptyFacts(), FIXTURE);
  const kept = JSON.stringify(f, (_k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));
  assert.ok(!kept.includes("SYSTEM-TEXT-MARKER"), "no system prompt text");
  assert.ok(!kept.includes("MEMORY-TEXT-MARKER"), "no memory file text");
  assert.ok(!kept.includes("Reads a file."), "no tool schema");
});

test("a sub-agent's request never feeds the context: its shape is not the one shown", () => {
  const f = foldText(emptyFacts(), FIXTURE.split("\n").slice(0, 13).join("\n"));
  assert.equal(f.shape.tools.system.count + f.shape.tools.mcp.count, 3);
  assert.equal(f.context.tokens, 20_003);
});

test("a later initial listing replaces the skills and agents; a delta adds to them", () => {
  const f = emptyFacts();
  fold(f, { type: "attachment", attachment: { type: "skill_listing", content: "- a\n- b", skillCount: 2, isInitial: true, names: ["a", "b"] } });
  fold(f, { type: "attachment", attachment: { type: "skill_listing", content: "- c", skillCount: 1, isInitial: false, names: ["c"] } });
  assert.deepEqual([f.skills.count, f.skills.names, f.skills.chars], [3, ["a", "b", "c"], 10]);
  fold(f, { type: "attachment", attachment: { type: "skill_listing", content: "- a", skillCount: 1, isInitial: true, names: ["a"] } });
  assert.deepEqual([f.skills.count, f.skills.chars], [1, 3]);
  fold(f, { type: "attachment", attachment: { type: "agent_listing_delta", addedTypes: ["x", "y"], addedLines: ["- x: one", "- y: two"], builtInTypes: [], isInitial: true } });
  fold(f, { type: "attachment", attachment: { type: "agent_listing_delta", addedTypes: [], addedLines: [], builtInTypes: [], removedTypes: ["x"] } });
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
  const f = emptyFacts();
  fold(f, { type: "attachment", attachment: { type: "model", identity: { modelId: "claude-opus-5-5" } } });
  fold(f, { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 368_000, postTokens: 28_000 } });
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
  const f = emptyFacts();
  fold(f, { type: "attachment", attachment: { type: "skill_listing", content: "- a\n- b", skillCount: 2, isInitial: true, names: ["a", "b"] } });
  fold(f, { type: "attachment", attachment: { type: "skill_listing", content: "- b", skillCount: 1, isInitial: false, names: ["b"] } });
  assert.deepEqual([f.skills.count, f.skills.names], [2, ["a", "b"]]);
});

test("the skill count is capped with the names it keeps", () => {
  const f = emptyFacts();
  const names = Array.from({ length: 1_200 }, (_, i) => `s${i}`);
  fold(f, { type: "attachment", attachment: { type: "skill_listing", content: "x", skillCount: 1_200, isInitial: true, names } });
  assert.deepEqual([f.skills.count, f.skills.names.length], [1_000, 1_000]);
});

test("a request shape still in use is kept while newer shapes come and go", () => {
  const f = emptyFacts();
  const shape = (hash, tools) => ({ type: "api-request-shape", shapeHash: hash, shape: { system: [], tools: tools.map((name) => ({ name })) } });
  const request = (hash) => ({ type: "api-request", querySource: "repl_main_thread", shapeHash: hash });
  fold(f, shape("main", ["Read", "Edit"]));
  for (let i = 0; i < 6; i++) {
    fold(f, shape(`other-${i}`, ["Read"]));
    fold(f, request("main"));
  }
  fold(f, request("other-5"));
  fold(f, request("main"));
  assert.equal(f.shape.tools.system.count, 2);
});

test("formats tokens and shares as Claude Desktop does", () => {
  assert.deepEqual([106_800, 400_000, 33_120, 1_000_000, 850, 0].map(formatTokens), ["106.8K", "400K", "33.1K", "1M", "850", "0"]);
  assert.deepEqual([8.27, 0.04, 65].map(formatShare), ["8.3%", "0%", "65%"]);
});

// Characters per token: system prompt 3.2, system tools 2.6, MCP tools 2.9, memory 2.55, skills 3,
// MCP instructions 3.1, custom agents 3 — so each category below is 1,000 tokens.
const sized = (over = {}) => ({
  ...emptyFacts(),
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
  assert.equal(contextBreakdown(emptyFacts(), WINDOW).used, null);
});

test("a published artifact is listed once by its url, its newest title kept; reads and failures are not", () => {
  const f = emptyFacts();
  foldText(f, lines(
    use("a", "Artifact", { file_path: "C:/x/plan.html", title: "Plan" }),
    result("a", "Published C:/x/plan.html at https://claude.ai/artifact/AbC123 (Version 1)", { url: "https://claude.ai/artifact/AbC123", title: "The plan" }),
    use("b", "Artifact", { file_path: "C:/x/plan.html" }),
    result("b", "Published again", { url: "https://claude.ai/artifact/AbC123", title: "The plan, revised" }),
    use("c", "Artifact", { action: "read", url: "https://claude.ai/artifact/Zzz" }),
    result("c", "…", { read: { url: "https://claude.ai/artifact/Zzz" } }),
    use("d", "Artifact", { type_url: "https://claude.ai/artifact/Type", title: "Layout" }),
    result("d", "refused", null, true),
    use("e", "Artifact", { type_url: "https://claude.ai/artifact/Type", title: "Layout" }),
    result("e", "Created https://claude.ai/code/artifact/7f3a-11 from the Design type", null),
  ));
  assert.deepEqual(f.artifacts, [
    { url: "https://claude.ai/artifact/AbC123", title: "The plan, revised", kind: "Page" },
    { url: "https://claude.ai/code/artifact/7f3a-11", title: "Layout", kind: "Artifact" },
  ]);
});

test("the entry comes from the run-plan-item marker, and link_session overrides it", () => {
  const f = emptyFacts();
  fold(f, { type: "user", message: { content: "/backlog-tools:run-plan-item entry `146AE0AA-4bf0-4665-8660-8e857a27527e`:\n# 15 - x" } });
  assert.equal(f.entryId, "146ae0aa-4bf0-4665-8660-8e857a27527e");
  fold(f, use("a", "mcp__backlog__link_session", { id: "56c507a2-1800-4a55-80c8-1671f6bcaba0", repository: "o/r", sessionId: "s" }));
  assert.equal(f.entryId, "56c507a2-1800-4a55-80c8-1671f6bcaba0");
});

test("the pull request comes from link_change or the url gh pr create printed", () => {
  const f = emptyFacts();
  foldText(f, lines(use("a", "Bash", { command: "gh pr create --draft --base main --title x" }), result("a", "https://github.com/JSdotNet/Backlog/pull/2260\n")));
  assert.deepEqual(f.pullRequest, { repository: "JSdotNet/Backlog", number: 2260, url: "https://github.com/JSdotNet/Backlog/pull/2260" });
  foldText(f, lines(use("b", "Bash", { command: "gh pr view 12" }), result("b", "https://github.com/o/r/pull/12")));
  assert.equal(f.pullRequest.number, 2260);
  fold(f, use("c", "mcp__backlog__link_change", { id: "e", repository: "o/r", externalId: "33" }));
  assert.deepEqual(f.pullRequest, { repository: "o/r", number: 33, url: "https://github.com/o/r/pull/33" });
});

test("the working folder is the first a line named, the branch the last; a detached HEAD keeps the branch", () => {
  const f = foldText(emptyFacts(), lines({ type: "user", cwd: "D:\\w\\a", gitBranch: "herdr/a" }, { type: "user", cwd: "D:\\w\\a\\src", gitBranch: "HEAD" }, "not json"));
  assert.equal(f.cwd, "D:\\w\\a");
  assert.equal(f.branch, "herdr/a");
});

test("the entry is what the session last heard of it: read_item's title, type and link, a later move's status and time", () => {
  const all = ENTRY.split("\n");
  const read = sessionEntry(foldText(emptyFacts(), all.slice(0, 3).join("\n")));
  assert.deepEqual([read.status, read.asOf], ["Ready", entryTime("2026-12-19T09:00:06.000Z")]);
  const entry = sessionEntry(foldText(emptyFacts(), ENTRY));
  assert.deepEqual(entry, {
    id: OWN, title: "7 - Parse the dates", type: "prompt", status: "In progress", asOf: entryTime("2026-12-19T09:01:02.000Z"),
    pr: { repository: "you/demo", number: 41, url: "https://github.com/you/demo/pull/41" },
  }, "the failed read after it changes nothing");
});

test("a transcript read in parts gives the same entry as one read whole", () => {
  const f = emptyFacts();
  for (const line of ENTRY.split("\n")) foldText(f, line);
  assert.deepEqual(sessionEntry(f), sessionEntry(foldText(emptyFacts(), ENTRY)));
});

test("an entry only pasted shows its title and type, never the status it was copied with", () => {
  const entry = sessionEntry(foldText(emptyFacts(), ENTRY.split("\n")[0]));
  assert.deepEqual(entry, { id: OWN, title: "7 - Parse the dates", type: "prompt", status: null, asOf: null, pr: null });
  const paste = (text) => sessionEntry(fold(emptyFacts(), { type: "user", message: { content: text } }));
  assert.equal(paste(`entry \`${OWN}\`:\r\n4 - No heading mark\r\n\r\nText`).title, "4 - No heading mark");
  assert.equal(paste(`entry \`${OWN}\`:\n# Only a title</command-args>`).title, "Only a title");
  assert.equal(paste(`Look at entry \`${OWN}\` first.\n# Not its title`).title, "Entry 11111111");
});

test("an entry read before the session names it is known once it does; another session's entry is not shown", () => {
  const f = emptyFacts();
  const answer = (id, title) => JSON.stringify({ id, title, status: "ready", markdown: `# ${title}\n\`task\`` });
  foldText(f, lines(use("a", "mcp__backlog__read_item", { id: OTHER }), result("a", answer(OTHER, "6 - Another entry"))));
  assert.equal(sessionEntry(f), null);
  fold(f, use("b", "mcp__backlog__link_session", { id: OTHER.toUpperCase() }));
  assert.deepEqual([sessionEntry(f).title, sessionEntry(f).type], ["6 - Another entry", "task"]);
  assert.equal(sessionEntry(f).asOf, null, "a line without a time");
  fold(f, use("c", "mcp__backlog__link_session", { id: OWN }));
  assert.equal(sessionEntry(f).title, "Entry 11111111");
});

test("an answer that is not one entry says nothing; a title is one short line of text", () => {
  const f = fold(emptyFacts(), use("l", "mcp__backlog__link_session", { id: OWN }));
  const say = (text) => foldText(f, lines(use("x", "mcp__backlog__read_item", { id: OWN }), result("x", text)));
  for (const text of ["Error: result (3,307,413 characters) exceeds maximum allowed tokens.", "null", "[]", "{}", `{"id":"${OWN}","title":7,"status":{}}`, '{"id":"DEMO-7","title":"A ticket"}']) say(text);
  assert.deepEqual(sessionEntry(f), { id: OWN, title: "Entry 11111111", type: null, status: null, asOf: null, pr: null });
  say(JSON.stringify({ id: OWN, title: `One\n  two ${"x".repeat(1000)}`, status: "waiting", markdown: "# t" }));
  assert.ok(sessionEntry(f).title.startsWith("One two xxx"));
  assert.equal(sessionEntry(f).title.length, 300);
  assert.equal(sessionEntry(f).status, "waiting", "a status with no words of its own is shown as it is");
});

test("the terminal's backlog.entry label names the entry only when the transcript names none", () => {
  const terminal = (id) => ({ labels: { "backlog.entry": id } });
  assert.equal(sessionEntry(emptyFacts(), null), null);
  assert.equal(sessionEntry(emptyFacts(), { labels: {} }), null);
  assert.equal(sessionEntry(emptyFacts(), terminal(OWN)).title, "Entry 11111111");
  assert.equal(sessionEntry(emptyFacts(), terminal("parse-dates")).title, "Entry parse-dates");
  assert.equal(sessionEntry(foldText(emptyFacts(), ENTRY), terminal(OTHER)).id, OWN);
});

test("entries are kept without their text, the oldest dropped first, the session's own never", () => {
  const f = foldText(emptyFacts(), ENTRY);
  assert.ok(!JSON.stringify([...f.entries]).includes("BODY-TEXT-MARKER"));
  for (let i = 0; i < 80; i++) {
    const id = `33333333-aaaa-4bbb-8ccc-${String(i).padStart(12, "0")}`;
    foldText(f, lines(use("x", "mcp__backlog__transition", { id }), result("x", JSON.stringify({ id, status: "done" }))));
  }
  assert.equal(f.entries.size, 50);
  assert.equal(sessionEntry(f).title, "7 - Parse the dates");
});

test("the pull requests shown: the branch's when none names it, then the named, the last first, else the entry's", () => {
  const pr = (number, repository = "o/r") => ({ repository, number, url: `https://github.com/${repository}/pull/${number}` });
  const show = (more) => shownPullRequests({ named: [], askedOf: () => null, ...more });
  assert.deepEqual(show({}), []);
  assert.deepEqual(show({ named: [pr(1), pr(2)], branchPr: pr(3), entry: pr(4) }), [pr(3), pr(2), pr(1)]);
  assert.deepEqual(show({ named: [pr(1), pr(2)], branchPr: pr(1) }), [pr(2), pr(1)]);
  assert.deepEqual(show({ entry: pr(4) }), [pr(4)]);
  const said = { [pr(1).url]: { ...pr(1), title: "Here", state: "merged" } };
  assert.deepEqual(show({ named: [pr(1), pr(1, "o/other")], askedOf: (url) => said[url] }), [pr(1, "o/other"), said[pr(1).url]], "a number is not enough to be the same one");
});

test("a sub-agent's pull request read late keeps its place in time", () => {
  const create = (id, at, number) => [{ ...use(id, "Bash", { command: "gh pr create" }), timestamp: at }, { ...result(id, `https://github.com/o/r/pull/${number}`), timestamp: at }];
  const f = foldText(emptyFacts(), lines(...create("a", "2026-12-24T10:00:00Z", 32), ...create("b", "2026-12-24T12:00:00Z", 36)));
  foldSubagentText(f, lines(...create("c", "2026-12-24T11:00:00Z", 35)));
  assert.deepEqual(f.pullRequests.map((p) => p.number), [32, 35, 36]);
  assert.equal(f.pullRequest.number, 36);
  foldSubagentText(f, lines(...create("d", "2026-12-24T13:00:00Z", 40)));
  assert.equal(f.pullRequest.number, 40);
});

test("no file of the mod calls the Backlog app", () => {
  const here = new URL(".", import.meta.url);
  for (const file of readdirSync(here).filter((f) => /\.m?js$/.test(f) && !f.includes(".test."))) {
    const source = readFileSync(new URL(file, here), "utf8");
    assert.doesNotMatch(source, /\bfetch\(|127\.0\.0\.1|localhost|BacklogClient|["']\.\/backlog\.js/, file);
  }
});

test("an entry's time is its local day and minute", () => {
  assert.equal(entryTime(new Date(2026, 11, 5, 9, 4).toISOString()), "5 Dec 09:04");
  assert.equal(entryTime(null), null);
  assert.equal(entryTime("soon"), null);
});

test("small helpers: task looks, labelled session, folder names", () => {
  assert.deepEqual(["completed", "in_progress", "pending"].map(taskLook), ["done", "now", "todo"]);
  assert.equal(labelledSession({ labels: { "claude.session": "146AE0AA-4bf0-4665-8660-8e857a27527e" } }), "146ae0aa-4bf0-4665-8660-8e857a27527e");
  assert.equal(labelledSession({ labels: { "claude.session": "nope" } }), null);
  assert.equal(folderName("D:\\worktrees\\claude\\Backlog"), "D--worktrees-claude-Backlog");
  assert.equal(worktreeText("D:\\short"), "D:\\short");
  assert.equal(worktreeText("D:\\worktrees\\claude\\Backlog\\dreamy-elion-a105bb", 20).length, 20);
});

test("the pane follows the session the Session header names: the pick, until focus leaves its tab", () => {
  // Mirrors backlog-area's followedSessionName cases (tests/layout.test.mjs), as addresses.
  const list = [
    { address: "a", tab: "t1", tab_name: "Orchestrator" },
    { address: "b", tab: "t2", tab_name: "fix the header" },
  ];
  assert.equal(followedSessionAddress({ terminal: "a", tab: "t1" }, "b", list, "t2"), "b", "a new session's tab, focused");
  assert.equal(followedSessionAddress({ terminal: "a", tab: "t1" }, null, list, "t3"), null, "a focused tab with no agent yet");
  assert.equal(followedSessionAddress({ terminal: "a", tab: "t1" }, "a", list, "t1"), "a", "still on the pick's tab");
  assert.equal(followedSessionAddress({ terminal: "a" }, "b", list), "a", "no focused tab known: the pick holds");
  assert.equal(followedSessionAddress({ terminal: "a" }, "b", list, "t1"), "a", "the pick holds on its own tab");
  assert.equal(followedSessionAddress({ terminal: "gone" }, "b", list, "t1"), "b", "a gone pick: the focused agent");
  assert.equal(followedSessionAddress(null, null, list), null);
  assert.equal(followedSessionAddress(null, "b", null), "b", "no agent list");
  assert.equal(followedSessionAddress(undefined, undefined, undefined, undefined), null);
});

test("the pane reads the header's inputs alone: the focused pane's agent and tab, no other agent's focus flag", () => {
  const list = [
    { address: "a", tab: "t1", tab_name: "Orchestrator" },
    { address: "c", tab: "t9", tab_name: "elsewhere", focused: true },
  ];
  assert.equal(followedSessionFrom(null, { tab: "t3", agent: null }, list), null, "a focused tab with no agent: no session, as the header names the tab");
  assert.equal(followedSessionFrom(null, { tab: "t1", agent: "a" }, list), "a");
  assert.equal(followedSessionFrom({ terminal: "a" }, { tab: "t1", agent: null }, list), "a", "the pick on its own tab");
  assert.equal(followedSessionFrom({ terminal: "a" }, { tab: "t3", agent: null }, list), null, "focus left the pick's tab");
  assert.equal(followedSessionFrom({ terminal: "a" }, null, list), "a", "nothing focused known: the pick holds");
  assert.equal(followedSessionFrom(undefined, undefined, undefined), null);
});

test("after a switch the pane is empty until the new session's transcript is read, never the last session's", () => {
  const read = { address: "a", file: "a.jsonl", read: true, problem: null };
  assert.equal(paneShows(read, "a"), "session");
  assert.equal(paneShows(read, "b"), "empty", "the last session's facts are held, another is followed");
  assert.equal(paneShows({ ...read, problem: "gone" }, "b"), "empty", "nor the last session's problem");
  assert.equal(paneShows({ address: "b", file: null, read: false, problem: null }, "b"), "empty", "its transcript is not found yet");
  assert.equal(paneShows({ address: "b", file: "b.jsonl", read: false, problem: null }, "b"), "empty", "its transcript is half read");
  assert.equal(paneShows(null, "b"), "empty");
});

test("a long transcript is read to its end before anything is said of it, and left once another session is shown", async () => {
  const part = (cwd) => lines({ type: "user", cwd, message: { content: "Go." } });
  const parts = { 0: { text: part("D:/a"), end: 5, more: true }, 5: { text: part("D:/b"), end: 9, more: false }, 9: { text: "", end: 9, more: false } };
  const s = unreadSession("a");
  assert.equal(await readToEnd(s, async (pos) => parts[pos], () => true), true);
  assert.deepEqual([s.pos, s.facts.latestCwd], [9, "D:/b"]);
  assert.equal(await readToEnd(s, async (pos) => parts[pos], () => true), false, "nothing new");

  const left = unreadSession("a");
  assert.equal(await readToEnd(left, async (pos) => parts[pos], () => false), null);
  assert.deepEqual([left.pos, left.facts.latestCwd], [0, null]);
  await assert.rejects(readToEnd(unreadSession("a"), async () => null, () => true), /cannot be read/);
});

test("a transcript that shrank is read from its start, with the old facts dropped", async () => {
  const s = Object.assign(unreadSession("a"), { pos: 50, read: true });
  s.facts.latestCwd = "D:/old";
  await readToEnd(s, async (pos) => (pos ? { text: null, end: 0, more: false } : { text: "", end: 3, more: false }), () => true);
  assert.deepEqual([s.pos, s.read, s.facts.latestCwd], [3, false, null]);
});

test("the pane says why a session has no facts, and keeps the facts it has beside a later problem", () => {
  assert.equal(paneShows({ address: "a", file: null, read: false, problem: "No transcript yet" }, "a"), "problem");
  assert.equal(paneShows({ address: "a", file: "a.jsonl", read: false, problem: "cannot be read" }, "a"), "problem");
  assert.equal(paneShows({ address: "a", file: "a.jsonl", read: true, problem: "cannot be read" }, "a"), "session");
  assert.equal(paneShows(null, null), "none");
});

test("a pull request a sub-agent opened with gh pr create is found in its own transcript", () => {
  const f = foldSubagentText(emptyFacts(), SUBAGENT);
  assert.deepEqual(f.pullRequest, { repository: "JSdotNet/Backlog", number: 2411, url: "https://github.com/JSdotNet/Backlog/pull/2411" });
});

test("a sub-agent's lines count toward nothing else: not the context, the tasks, the folder or the entry", () => {
  const f = foldText(emptyFacts(), lines({ type: "user", cwd: "D:\\w\\demo", message: { content: "Build it." } }));
  foldSubagentText(f, SUBAGENT);
  foldSubagentText(f, lines(use("s1", "mcp__backlog__link_session", { id: "56c507a2-1800-4a55-80c8-1671f6bcaba0" })));
  assert.equal(f.context, null);
  assert.deepEqual(f.tasks, []);
  assert.equal(f.cwd, "D:\\w\\demo");
  assert.equal(f.entryId, null);
  assert.equal(f.contextRevision, 0);
});

test("a sub-agent's link_change names the pull request too", () => {
  const f = foldSubagentText(emptyFacts(), lines({ isSidechain: true, ...use("s", "mcp__backlog__link_change", { id: "e", repository: "o/r", externalId: "33" }) }));
  assert.deepEqual(f.pullRequest, { repository: "o/r", number: 33, url: "https://github.com/o/r/pull/33" });
});

test("a git push or gh pr create in either thread nudges the pane to ask GitHub; other commands do not", () => {
  const f = emptyFacts();
  foldText(f, lines(use("a", "Bash", { command: "git status" })));
  assert.equal(f.nudges, 0);
  foldText(f, lines(use("b", "PowerShell", { command: "git push origin HEAD" })));
  assert.equal(f.nudges, 1);
  foldSubagentText(f, SUBAGENT);
  assert.equal(f.nudges, 3, "the sub-agent's push and its gh pr create");
});

test("gh's answer, a list or one pull request, reads as the pull request and its state", () => {
  const listed = JSON.stringify([{ number: 2411, url: "https://github.com/JSdotNet/Backlog/pull/2411", title: "Parse\ndates", state: "OPEN", isDraft: true, baseRefName: "main" }]);
  assert.deepEqual(pullRequestFromGh(listed), { repository: "JSdotNet/Backlog", number: 2411, url: "https://github.com/JSdotNet/Backlog/pull/2411", title: "Parse dates", state: "open", draft: true, base: "main", head: null, headOid: null, additions: null, deletions: null, closedAt: null, checks: null, id: null, autoMerge: false, mergeState: null, conflicts: false });
  const viewed = JSON.stringify({ number: 7, url: "https://github.com/o/r/pull/7", state: "MERGED", isDraft: false, baseRefName: "plan/x", headRefName: "b", headRefOid: "c1", additions: 589, deletions: 52, closedAt: "2026-12-18T15:00:00Z", statusCheckRollup: [], id: "PR_7", autoMergeRequest: { mergeMethod: "MERGE" }, mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" });
  assert.deepEqual(pullRequestFromGh(viewed), { repository: "o/r", number: 7, url: "https://github.com/o/r/pull/7", title: null, state: "merged", draft: false, base: "plan/x", head: "b", headOid: "c1", additions: 589, deletions: 52, closedAt: "2026-12-18T15:00:00Z", checks: { total: 0, failing: 0, pending: 0 }, id: "PR_7", autoMerge: true, mergeState: "dirty", conflicts: true });
  for (const nothing of ["", "[]", "not json", "null", JSON.stringify([{ number: "x" }]), undefined]) assert.equal(pullRequestFromGh(nothing), null, String(nothing));
});

test("GitHub is asked about a pull request by its url, else about the branch", () => {
  assert.deepEqual(ghArguments({ url: "https://github.com/o/r/pull/12", branch: "b" }), ["pr", "view", "https://github.com/o/r/pull/12", "--json", "number,url,title,state,isDraft,baseRefName,headRefName,headRefOid,additions,deletions,closedAt,statusCheckRollup,id,autoMergeRequest,mergeable,mergeStateStatus"]);
  assert.deepEqual(ghArguments({ branch: "claude/demo" }),
    ["pr", "list", "--head", "claude/demo", "--state", "all", "--json", "number,url,title,state,isDraft,baseRefName,headRefName,headRefOid,additions,deletions,closedAt,statusCheckRollup,id,autoMergeRequest,mergeable,mergeStateStatus", "--limit", "1"]);
  assert.equal(ghArguments({ branch: null }), null);
});

test("GitHub is asked at most once a minute per checkout and branch, at once after a nudge, never without both", () => {
  const at = 1_000_000;
  assert.equal(shouldAskGitHub({ now: at, last: null, root: "D:/w", branch: "b" }), true, "never asked");
  assert.equal(shouldAskGitHub({ now: at + 59_999, last: at, root: "D:/w", branch: "b" }), false);
  assert.equal(shouldAskGitHub({ now: at + 60_000, last: at, root: "D:/w", branch: "b" }), true);
  assert.equal(shouldAskGitHub({ now: at + 1, last: at, root: "D:/w", branch: "b", nudged: true }), true);
  assert.equal(shouldAskGitHub({ now: at, last: null, root: null, branch: "b" }), false);
  assert.equal(shouldAskGitHub({ now: at, last: null, root: "D:/w", branch: null, nudged: true }), false);
});

test("the pull request's state reads Draft, Open, Merged or Closed; a state not known yet shows none", () => {
  assert.deepEqual(["open", "open", "merged", "closed"].map((state, i) => prLook({ state, draft: i === 0 })?.text), ["Draft", "Open", "Merged", "Closed"]);
  assert.deepEqual(new Set(["open", "merged", "closed"].map((state) => prLook({ state }).tone)).size, 3);
  assert.equal(prLook({ number: 1 }), null);
  assert.equal(prLook(null), null);
});

test("a pull request is newly opened only when it appears after the pane caught up with the session", () => {
  const [a, b] = [{ url: "a", state: "merged" }, { url: "b", state: "open" }];
  assert.equal(prOpened({ primed: true, before: [], after: [b] }), "b");
  assert.equal(prOpened({ primed: true, before: ["a"], after: [b, a] }), "b", "a second one is news too");
  assert.equal(prOpened({ primed: false, before: [], after: [b] }), null, "already there when the pane opened");
  assert.equal(prOpened({ primed: true, before: ["b"], after: [b] }), null);
  assert.equal(prOpened({ primed: true, before: [], after: [a] }), null, "merged long ago");
  assert.equal(prOpened({ primed: true, before: [], after: [b], linked: true }), null, "only the entry links it");
});

test("gh pr create's result names the pull request through its git operation even when the text does not", () => {
  const f = foldText(emptyFacts(), lines(use("a", "Bash", { command: "gh.exe pr create --fill" }),
    result("a", "Creating pull request…", { stdout: "", gitOperation: { pr: { number: 9, url: "https://github.com/o/r/pull/9", action: "created" } } })));
  assert.deepEqual(f.pullRequest, { repository: "o/r", number: 9, url: "https://github.com/o/r/pull/9" });
});

test("GitHub is asked in the checkout and on the branch the session works in now, not the pane's first ones", () => {
  const f = foldText(emptyFacts(), lines(
    { type: "user", cwd: "D:/w/x", gitBranch: "main" },
    { type: "user", cwd: "D:/w/x/.claude/worktrees/flow", gitBranch: "claude/flow" },
    { type: "assistant", isSidechain: true, cwd: "D:/elsewhere", gitBranch: "other" },
  ));
  const pane = { cwd: "D:/w/x", branch: "main" };
  assert.deepEqual(githubTarget(f, pane), { folder: "D:/w/x/.claude/worktrees/flow", branch: "claude/flow" });
  assert.deepEqual(githubTarget(emptyFacts(), pane), { folder: "D:/w/x", branch: "main" }, "nothing in the transcript yet: the pane's");
  assert.deepEqual(githubTarget(emptyFacts(), null), { folder: null, branch: null });
});

test("gh pr new, the alias, names the pull request as gh pr create does", () => {
  const f = foldText(emptyFacts(), lines(use("a", "Bash", { command: "gh pr new --fill" }), result("a", "https://github.com/o/r/pull/5\n")));
  assert.equal(f.pullRequest?.number, 5);
  assert.equal(f.nudges, 1);
});

test("the Changes section counts against the pull request's base, else origin's default branch", () => {
  assert.equal(diffBase({ base: "plan/x" }), "origin/plan/x");
  assert.equal(diffBase(null), "origin/HEAD");
  assert.equal(diffBase(null, "refs/remotes/origin/plan/x"), "refs/remotes/origin/plan/x", "a plan item before its pull request");
  assert.equal(diffBase({ base: "main" }, "refs/remotes/origin/plan/x"), "origin/main", "the pull request's own base wins");
  assert.equal(diffBase({ base: null }), "origin/HEAD");
});

test("git diff --shortstat reads as files, lines added and lines removed", () => {
  assert.deepEqual(changesFromShortstat(" 12 files changed, 589 insertions(+), 52 deletions(-)\n"), { files: 12, additions: 589, deletions: 52 });
  assert.deepEqual(changesFromShortstat(" 1 file changed, 1 insertion(+)"), { files: 1, additions: 1, deletions: 0 });
  assert.deepEqual(changesFromShortstat(" 2 files changed, 3 deletions(-)"), { files: 2, additions: 0, deletions: 3 });
  assert.deepEqual(changesFromShortstat(""), { files: 0, additions: 0, deletions: 0 });
  assert.equal(changesFromShortstat("fatal: bad revision"), null);
});

test("every pull request the session named is kept, the last named last, one named twice once", () => {
  const f = foldText(emptyFacts(), lines(
    use("a", "Bash", { command: "gh pr create" }), result("a", "https://github.com/o/r/pull/32"),
    use("b", "mcp__backlog__link_change", { repository: "o/r", externalId: "35" }),
    use("c", "mcp__backlog__link_change", { repository: "O/r", externalId: "32" }),
    use("d", "mcp__backlog__link_change", { repository: "o/r", externalId: "35" }),
  ));
  assert.deepEqual(f.pullRequests.map((p) => p.number), [32, 35]);
  assert.equal(f.pullRequest.number, 35);
});

test("work gets its own row unless the branch's own open pull request carries it", () => {
  const local = { files: 3, additions: 80, deletions: 25 };
  assert.deepEqual(looseChanges(local, null), local);
  assert.deepEqual(looseChanges(local, { state: "merged" }), local);
  assert.equal(looseChanges(local, { state: "open" }), null);
  assert.equal(looseChanges({ files: 0, additions: 0, deletions: 0 }, null), null);
  assert.equal(looseChanges(null, null), null);
});

test("the lines of files git does not track yet are summed off git grep's counts", () => {
  assert.equal(linesFromGrep("a b.md\0" + "12\nsrc/x:1.js\0" + "3\n"), 15);
  assert.equal(linesFromGrep(""), 0);
});

test("a check that ran again counts by its newest run; a status context by its state", () => {
  const run = (name, status, conclusion, startedAt) => ({ __typename: "CheckRun", workflowName: "CI", name, status, conclusion, startedAt });
  assert.deepEqual(checksOf([
    run("build", "COMPLETED", "SUCCESS", "2026-12-24T01:00:00Z"), run("build", "COMPLETED", "CANCELLED", "2026-12-24T00:00:00Z"),
    run("lint", "COMPLETED", "SKIPPED", "2026-12-24T00:00:00Z"), run("test", "IN_PROGRESS", "", "2026-12-24T00:00:00Z"),
    { __typename: "StatusContext", context: "deploy", state: "ERROR" },
  ]), { total: 4, failing: 1, pending: 1 });
});

test("the checks dot is red for a failure, amber while one runs, green when all passed, and only on an open pull request", () => {
  const look = (failing, pending, state = "open", total = 3) => checksLook({ state, checks: { total, failing, pending } });
  assert.deepEqual(look(1, 1), { tone: "errorText", text: "1 of 3 checks failed" });
  assert.deepEqual(look(0, 2), { tone: "blocked", text: "2 of 3 checks still running" });
  assert.deepEqual(look(0, 0), { tone: "successText", text: "All 3 checks passed" });
  assert.equal(look(0, 0, "merged"), null);
  assert.equal(look(0, 0, "open", 0), null);
  assert.equal(checksLook({ number: 1 }), null);
});

test("Create PR waits while it is sent and while the session is on it", () => {
  const asked = { at: 1_000 };
  assert.equal(createPrState(undefined, "idle", 0), "ready");
  assert.equal(createPrState({ at: null }, "idle", 0), "sending");
  assert.equal(createPrState(asked, "idle", 2_000), "asked", "the turn is not reported yet");
  assert.equal(createPrState(asked, "working", 900_000), "asked");
  assert.equal(createPrState(asked, "blocked", 900_000), "asked", "gh pr create waits for the person");
  assert.equal(createPrState(asked, "done", 900_000), "ready");
  assert.match(createPrText(true), /^Open a draft pull request/);
  assert.doesNotMatch(createPrText(), /draft|\n/);
});

test("line counts are grouped by thousands", () => {
  assert.deepEqual([0, 80, 496, 2535, 1234567].map(formatCount), ["0", "80", "496", "2,535", "1,234,567"]);
});

test("Activity follows nothing for a Notifications question with no live terminal", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7", evidence: [] };
  const list = [{ address: "t9", tab: "tab9" }];
  assert.equal(followedSessionAddress(unlinked, "t9", list, "tab9"), null);
  assert.equal(followedSessionFrom(unlinked, { tab: "tab9", agent: "t9" }, list), null, "as the pane reads it");
});

test("Activity still follows focus for any other pick without a terminal", () => {
  const list = [{ address: "t1", tab: "tab1" }, { address: "t9", tab: "tab9" }];
  assert.equal(followedSessionAddress({ terminal: null, from: "agents" }, "t9", list, "tab9"), "t9");
  assert.equal(followedSessionAddress(null, "t9", list, "tab9"), "t9");
  assert.equal(followedSessionFrom({ terminal: "t1", from: "notifications", question: "q7" }, { tab: "tab1", agent: null }, list), "t1", "a linked question follows its terminal");
});

test("a checkout's plan branch is looked for once in a while, and by the repository's own pattern", async () => {
  const asked = [];
  const exec = async (_program, args) => {
    asked.push(args[2]);
    if (args[2] === "for-each-ref") return { code: 0, stdout: args.includes("refs/remotes/origin/epic/*") ? "a refs/remotes/origin/epic/x\n" : "" };
    if (args[2] === "symbolic-ref") return { code: 0, stdout: "claude/item\n" };
    if (args[2] === "rev-list") return { code: 0, stdout: args.includes("refs/remotes/origin/epic/x") ? "1" : "3" };
    return { code: 0, stdout: "abc\n" };
  };
  const planBase = planBaseFinder(exec, async () => '{"integrationBranch":"epic/{slug}"}');
  assert.equal(await planBase("/repo"), "refs/remotes/origin/epic/x");
  const before = asked.length;
  assert.equal(await planBase("/repo"), "refs/remotes/origin/epic/x");
  assert.equal(asked.length, before);
});
