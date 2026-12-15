// node --test artifacts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  absolute, emptyFacts, hasContent, fold, foldText, followedAddress, folderName, kindOf, labelledSession, listed, markOf, previewOf, utf8Base64,
} from "./artifacts.js";

const use = (id, name, input) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
const result = (id, text, toolUseResult = null, isError = false) => ({
  type: "user", toolUseResult, message: { content: [{ type: "tool_result", tool_use_id: id, content: text, is_error: isError }] },
});
const b64 = (text) => Buffer.from(text, "utf8").toString("base64");
const DOCS = "mcp__1a59c906-04da-521d-bda7-7f71b9f9e01c";
const DOCS_TYPE = "https://claude.ai/artifact/Rp9naXUCj2xozpUkyQy19W";

test("a page published from a local HTML file: its url, title and file, as Claude Code records them", () => {
  const f = emptyFacts();
  const file = "C:\\Users\\me\\scratchpad\\repo-compare.html";
  fold(f, use("a", "Artifact", { file_path: file, icon: "chart" }));
  fold(f, result("a", `Published ${file} at https://claude.ai/artifact/5WBHhwCTkcuLngiqZxVnrt (Version 1)`,
    { url: "https://claude.ai/artifact/5WBHhwCTkcuLngiqZxVnrt", path: file, title: "Backlog vs Fincent" }));
  assert.deepEqual(f.artifacts.map(({ url, title, kind, file: at }) => ({ url, title, kind, file: at })), [
    { url: "https://claude.ai/artifact/5WBHhwCTkcuLngiqZxVnrt", title: "Backlog vs Fincent", kind: "Artifact", file },
  ]);
  assert.equal(previewOf(f.artifacts[0]), "still");
  assert.equal(markOf(f.artifacts[0]), "WEB");
});

test("a republish keeps one row and moves it first; its url is read from the text when no result object came", () => {
  const f = emptyFacts();
  fold(f, use("a", "Artifact", { file_path: "/s/a.html" }));
  fold(f, result("a", "Published /s/a.html at https://claude.ai/code/artifact/61e61c28-33d6-4a7c-ad10-dfc3d7524838", { url: "https://claude.ai/code/artifact/61e61c28-33d6-4a7c-ad10-dfc3d7524838", title: "A" }));
  fold(f, use("b", "Artifact", { file_path: "/s/b.html" }));
  fold(f, result("b", "Published /s/b.html at https://claude.ai/artifact/Bbbb"));
  fold(f, use("c", "Artifact", { file_path: "/s/a.html" }));
  fold(f, result("c", "Published /s/a.html at https://claude.ai/code/artifact/61e61c28-33d6-4a7c-ad10-dfc3d7524838 (Version 2)"));
  assert.deepEqual(listed(f).map((a) => a.title), ["A", "https://claude.ai/artifact/Bbbb"]);
  assert.equal(f.artifacts.length, 2);
});

test("reads, quickstarts, asset uploads and failed publishes list nothing", () => {
  const f = emptyFacts();
  fold(f, use("r", "Artifact", { action: "read", url: "https://claude.ai/artifact/Read1" }));
  fold(f, result("r", "[Artifact …]", { read: { url: "https://claude.ai/artifact/Read1", title: "Other" } }));
  fold(f, use("u", "Artifact", { url: "https://claude.ai/artifact/X", file_path: "/s/hero.png", asset: true }));
  fold(f, result("u", "uploaded", { url: "https://claude.ai/artifact/X" }));
  fold(f, use("e", "Artifact", { file_path: "/s/x.html" }));
  fold(f, result("e", "refused https://claude.ai/artifact/Nope", null, true));
  assert.deepEqual(f.artifacts, []);
});

test("an artifact created from a type is named by the type the quickstart matched, and has no still", () => {
  const f = emptyFacts();
  fold(f, use("q", "Artifact", { action: "quickstart", intent: "design" }));
  fold(f, result("q", "Quickstart", { quickstart: { match: { title: "Design", type_url: "https://claude.ai/artifact/QKN21svewxgyPb6SYRqWnd" } } }));
  fold(f, use("p", "Artifact", { action: "publish", type_url: "https://claude.ai/artifact/QKN21svewxgyPb6SYRqWnd", title: "Layout and mods" }));
  fold(f, result("p", "Created a new Artifact at https://claude.ai/artifact/YJCV7ak6vRQTEampbicN7E", {
    created_from_type: true, url: "https://claude.ai/artifact/YJCV7ak6vRQTEampbicN7E", title: "Layout and mods", type: { url: "https://claude.ai/artifact/QKN21svewxgyPb6SYRqWnd" },
  }));
  // Filling it later publishes a data file, which is no page.
  fold(f, use("d", "Artifact", { url: "https://claude.ai/artifact/YJCV7ak6vRQTEampbicN7E", file_path: "/s/project/Main.dc.html" }));
  fold(f, result("d", "Published at https://claude.ai/artifact/YJCV7ak6vRQTEampbicN7E", { url: "https://claude.ai/artifact/YJCV7ak6vRQTEampbicN7E" }));
  assert.equal(f.artifacts.length, 1);
  assert.equal(f.artifacts[0].kind, "Claude Design");
  assert.equal(f.artifacts[0].file, null);
  assert.equal(markOf(f.artifacts[0]), "DS");
  assert.equal(previewOf(f.artifacts[0]), "link");
});

test("a Claude Doc: created from the Docs type, named by its frame, then its Markdown export shown", () => {
  const f = emptyFacts();
  fold(f, use("q", "Artifact", { action: "quickstart", intent: "document" }));
  fold(f, result("q", "Quickstart", { quickstart: { match: { title: "Docs", type_url: DOCS_TYPE } } }));
  fold(f, use("p", "Artifact", { action: "publish", type_url: DOCS_TYPE, title: "Backlog management bots" }));
  fold(f, result("p", "Created", { created_from_type: true, url: "https://claude.ai/artifact/KNeogKUcrDj6teQfqazuQ9", title: "Backlog management bots", type: { url: DOCS_TYPE } }));
  assert.equal(previewOf(f.artifacts[0]), "doc");
  const frame = { verdict: "allow", frame: { slug: "94ca69bf", url: "https://claude.ai/artifact/KNeogKUcrDj6teQfqazuQ9" } };
  fold(f, use("c", `${DOCS}__create`, { object: "utterance", container: { kind: "project", id: "94ca69bf" } }));
  fold(f, result("c", `${JSON.stringify(frame)}\nReply posted in the thread.`, [{ type: "text", text: `${JSON.stringify(frame)}\nReply posted in the thread.` }]));
  const exported = { verdict: "allow", rev: 37, data: { name: "Backlog management bots.md", format: "markdown", bytes_b64: b64("# Backlog management bots\n\nBuild the bots — in two steps.") } };
  fold(f, use("x", `${DOCS}__export`, { container: { kind: "project", id: "94ca69bf" }, file: "60c888bb", format: "markdown" }));
  fold(f, result("x", JSON.stringify(exported), [{ type: "text", text: JSON.stringify(exported) }]));
  assert.equal(f.artifacts.length, 1);
  const doc = f.artifacts[0];
  assert.equal(doc.kind, "Claude Doc");
  assert.equal(doc.markdown, "# Backlog management bots\n\nBuild the bots — in two steps.");
  assert.equal(previewOf(doc), "markdown");
  assert.equal(markOf(doc), "DOC");
});

test("an export before any frame goes to the session's one unclaimed doc; a docx export is not Markdown", () => {
  const f = emptyFacts();
  fold(f, use("q", "Artifact", { action: "quickstart" }));
  fold(f, result("q", "", { quickstart: { match: { title: "Docs", type_url: DOCS_TYPE } } }));
  fold(f, use("p", "Artifact", { type_url: DOCS_TYPE, title: "Plan" }));
  fold(f, result("p", "", { url: "https://claude.ai/artifact/Doc1", title: "Plan", type: { url: DOCS_TYPE } }));
  const docx = { data: { format: "docx", bytes_b64: b64("PK") } };
  fold(f, use("w", `${DOCS}__export`, { container: { kind: "project", id: "c1" }, format: "docx" }));
  fold(f, result("w", JSON.stringify(docx)));
  assert.equal(f.artifacts[0].markdown, null);
  const md = { data: { format: "markdown", bytes_b64: b64("# Plan") } };
  fold(f, use("x", `${DOCS}__export`, { container: { kind: "project", id: "c1" }, format: "markdown" }));
  fold(f, result("x", JSON.stringify(md)));
  assert.equal(f.artifacts[0].markdown, "# Plan");
  assert.equal(f.artifacts[0].doc, "c1");
});

test("a doc the connector created on its own is a Claude Doc titled as created", () => {
  const f = emptyFacts();
  const answer = { frame: { slug: "d2", url: "https://claude.ai/artifact/Doc2" } };
  fold(f, use("b", `${DOCS}__batch`, { container: { kind: "project", create: { title: "Release notes" } }, batch: [] }));
  fold(f, result("b", JSON.stringify(answer)));
  assert.deepEqual(f.artifacts.map(({ title, kind, doc }) => ({ title, kind, doc })), [{ title: "Release notes", kind: "Claude Doc", doc: "d2" }]);
});

test("a sub-agent's publishes are its own; a chunk folds whole lines and skips broken ones", () => {
  const f = emptyFacts();
  const side = { ...use("s", "Artifact", { file_path: "/s/x.html" }), isSidechain: true };
  const text = [JSON.stringify(side), "not json", JSON.stringify(use("a", "Artifact", { file_path: "/s/a.html" })),
    JSON.stringify(result("a", "Published at https://claude.ai/artifact/A1", { url: "https://claude.ai/artifact/A1", title: "A" }))].join("\n");
  foldText(f, text);
  assert.deepEqual(f.artifacts.map((a) => a.title), ["A"]);
});

test("the type is found by the result's link though the input used the code/artifact form, and from an `other` quickstart's list", () => {
  const f = emptyFacts();
  fold(f, use("q", "Artifact", { action: "quickstart", intent: "other" }));
  fold(f, result("q", "", { quickstart: { intent: "other", types: [
    { title: "Data", type_url: "https://claude.ai/artifact/GZLZthZ2sQjn7T16skfdeF" },
    { title: "Docs", type_url: DOCS_TYPE },
  ] } }));
  fold(f, use("p", "Artifact", { type_url: "https://claude.ai/code/artifact/bcd2878f-0000-0000-0000-000000000000", title: "Notes" }));
  fold(f, result("p", "", { url: "https://claude.ai/artifact/N1", title: "Notes", type: { url: DOCS_TYPE } }));
  fold(f, use("d", "Artifact", { type_url: "https://claude.ai/code/artifact/GZLZthZ2sQjn7T16skfdeF", title: "KPIs" }));
  fold(f, result("d", "Created at https://claude.ai/artifact/K1"));
  assert.deepEqual(f.artifacts.map((a) => [a.title, a.kind]), [["Notes", "Claude Doc"], ["KPIs", "Data"]]);
  assert.equal(previewOf(f.artifacts[0]), "doc");
});

test("a relative file_path is read against the session's folder", () => {
  const f = emptyFacts();
  fold(f, { type: "user", cwd: "D:\\repo", message: { content: "start" } });
  fold(f, use("a", "Artifact", { file_path: "out/page.html" }));
  fold(f, result("a", "Published at https://claude.ai/artifact/R1"));
  assert.equal(f.artifacts[0].file, "D:\\repo/out/page.html");
  assert.equal(absolute("C:\\x\\a.html", "D:\\repo"), "C:\\x\\a.html");
  assert.equal(absolute("/tmp/a.html", "/home"), "/tmp/a.html");
});

test("a reply on a doc made elsewhere lists nothing; it names the frame for a later publish", () => {
  const f = emptyFacts();
  const frame = { frame: { slug: "x9", url: "https://claude.ai/artifact/Elsewhere" } };
  fold(f, use("c", `${DOCS}__create`, { object: "utterance", container: { kind: "project", id: "x9" } }));
  fold(f, result("c", JSON.stringify(frame)));
  assert.deepEqual(f.artifacts, []);
});

test("kinds and marks", () => {
  assert.equal(kindOf("Docs"), "Claude Doc");
  assert.equal(kindOf("Design"), "Claude Design");
  assert.equal(kindOf("Slides"), "Claude Slides");
  assert.equal(kindOf("Dashboard"), "Dashboard");
  assert.equal(kindOf(null), "Artifact");
  assert.equal(markOf({ title: "Agent factory import plan", kind: "Artifact" }), "AF");
  assert.equal(markOf({ title: "x", kind: "Claude Slides" }), "SL");
});

test("base64 decodes UTF-8 and refuses what is not base64", () => {
  assert.equal(utf8Base64(b64("é — ✓")), "é — ✓");
  assert.equal(utf8Base64("not base64!"), null);
});

test("the followed terminal, its labelled session and its projects folder", () => {
  const live = new Set(["t1", "t2"]);
  assert.equal(followedAddress({ terminal: "t2" }, "t1", live), "t2");
  assert.equal(followedAddress({ terminal: "gone" }, "t1", live), "t1");
  assert.equal(followedAddress(null, null, live), null);
  assert.equal(labelledSession({ labels: { "claude.session": "B3512967-75B5-44DE-8AA6-31D79B413DD3" } }), "b3512967-75b5-44de-8aa6-31d79b413dd3");
  assert.equal(labelledSession({ labels: { "claude.session": "nope" } }), null);
  assert.equal(folderName("D:\\worktrees\\claude\\Backlog"), "D--worktrees-claude-Backlog");
});

test("Artifacts follows nothing for a Notifications question with no live terminal", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7", evidence: [] };
  assert.equal(followedAddress(unlinked, "t9", new Set(["t9"])), null);
});

test("Artifacts still follows focus for any other pick without a terminal", () => {
  assert.equal(followedAddress({ terminal: null, from: "agents" }, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress(null, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress({ terminal: "t1", from: "notifications", question: "q7" }, "t9", new Set(["t1", "t9"])), "t1", "a linked question follows its terminal");
});

test("Artifacts has content once the transcript lists an artifact", () => {
  const f = emptyFacts();
  assert.equal(hasContent(f), false);
  fold(f, use("a", "Artifact", { file_path: "/s/a.html" }));
  fold(f, result("a", "Published /s/a.html at https://claude.ai/artifact/Aaaa"));
  assert.equal(hasContent(f), true);
  assert.equal(hasContent(null), null, "unknown before the transcript is read");
});
