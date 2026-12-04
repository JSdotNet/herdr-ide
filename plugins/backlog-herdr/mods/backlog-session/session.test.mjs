// node --test session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contextPercent, emptyFacts, entryView, fold, foldText, followedAddress, folderName, labelledSession, taskLook, windowFor, worktreeText,
} from "./session.js";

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

test("context use is the last main-thread reply's request plus its reply, or what a compaction kept", () => {
  const f = emptyFacts();
  fold(f, { type: "assistant", message: { model: "claude-opus-5-5", usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 99_000, output_tokens: 998 }, content: [] } });
  assert.deepEqual(f.context, { tokens: 101_000, model: "claude-opus-5-5" });
  fold(f, { type: "assistant", isSidechain: true, message: { usage: { input_tokens: 5 }, content: [] } });
  assert.equal(f.context.tokens, 101_000);
  fold(f, { type: "assistant", message: { model: "<synthetic>", content: [] } });
  assert.equal(f.context.tokens, 101_000);
  fold(f, { type: "system", compactMetadata: { postTokens: 30_000 } });
  assert.deepEqual(f.context, { tokens: 30_000, model: "claude-opus-5-5" });
});

test("the context window is 200k unless the model says [1m] or the session is already past it", () => {
  assert.equal(windowFor("claude-opus-5-5", 120_000), 200_000);
  assert.equal(windowFor("claude-opus-5-5[1m]", 10), 1_000_000);
  assert.equal(windowFor("claude-opus-5-5", 250_000), 1_000_000);
  assert.equal(windowFor("claude-opus-5-5", 120_000, 500_000), 500_000);
  assert.equal(contextPercent({ tokens: 124_000, model: "x" }), 62);
  assert.equal(contextPercent(null), null);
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

test("the entry reads its type off the metadata line and its status in words", () => {
  const item = { id: "e", title: "15 - Build the session sidebar mod", status: "in_progress", markdown: "# 15 - Build\n`prompt` `*medium` `!in-progress`\n\nBody" };
  assert.deepEqual(entryView(item), { id: "e", title: "15 - Build the session sidebar mod", type: "prompt", status: "In progress" });
  assert.equal(entryView({ id: "x", title: " ", status: "done", markdown: "# t" }).type, null);
  assert.equal(entryView(null), null);
});

test("small helpers: task looks, labelled session, followed terminal, folder names", () => {
  assert.deepEqual(["completed", "in_progress", "pending"].map(taskLook), ["done", "now", "todo"]);
  assert.equal(labelledSession({ labels: { "claude.session": "146AE0AA-4bf0-4665-8660-8e857a27527e" } }), "146ae0aa-4bf0-4665-8660-8e857a27527e");
  assert.equal(labelledSession({ labels: { "claude.session": "nope" } }), null);
  assert.equal(followedAddress({ terminal: "t2" }, "t1", new Set(["t1", "t2"])), "t2");
  assert.equal(followedAddress({ terminal: "gone" }, "t1", new Set(["t1"])), "t1");
  assert.equal(followedAddress(null, null, new Set()), null);
  assert.equal(folderName("D:\\worktrees\\claude\\Backlog"), "D--worktrees-claude-Backlog");
  assert.equal(worktreeText("D:\\short"), "D:\\short");
  assert.equal(worktreeText("D:\\worktrees\\claude\\Backlog\\dreamy-elion-a105bb", 20).length, 20);
});
