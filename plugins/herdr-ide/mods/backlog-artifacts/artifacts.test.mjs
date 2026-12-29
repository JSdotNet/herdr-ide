// node --test artifacts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NO_ARTIFACTS, absolute, emptyFacts, entryDue, hasContent, fold, foldText, followedAddress, folderName, groupedView, isManager, kindOf, labelledSession, listed,
  markOf, planTagOf, previewOf, sessionKind, subagentTranscripts, subagentsFolder, transcriptSet, utf8Base64,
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

const PLAN = "a15c6d46-00f9-4f54-96d3-2c6c80941107";
const CHILD = "b3512967-75b5-44de-8aa6-31d79b413dd3";
const publish = (f, id, url, title) => {
  fold(f, use(id, "Artifact", { file_path: `/s/${id}.html` }));
  fold(f, result(id, `Published at ${url}`, { url, title }));
};

test("a plan, a project manager, a scout and a task session are told apart", () => {
  const desktop = { address: "t22", argv: ["pwsh", "-Command", "& 'start-claude.ps1' '/backlog-desktop:execute-plan +orchestrator-pm-roles branch'"] };
  assert.equal(planTagOf(desktop), "+orchestrator-pm-roles");
  assert.equal(planTagOf({ address: "t3" }, "+agent-factory:execute-plan"), "+agent-factory");
  assert.equal(sessionKind(desktop, null, [desktop]), "plan");
  const manager = { address: "t20", labels: { "backlog.agent": "project-manager" } };
  assert.equal(isManager(manager), true);
  assert.equal(sessionKind(manager, null, [manager]), "manager");
  assert.equal(sessionKind({ address: "t21", labels: { "backlog.agent": "scout" } }, null, []), "scout");
  assert.match(NO_ARTIFACTS.manager, /^A project manager publishes no artifact itself/);
  assert.match(NO_ARTIFACTS.scout, /^A scout publishes no artifact itself/);
  // A herdr plan is known by its child sessions even before its tab is titled.
  const parent = { address: "t5" };
  const child = { address: "t6", parent: "t5", state: "live", labels: { "backlog.entry": "e1" } };
  assert.equal(sessionKind(parent, null, [parent, child]), "plan");
  // A plan whose entries all finished stays a plan, its groups kept.
  assert.equal(sessionKind(parent, null, [parent, { ...child, state: "exited" }]), "plan");
  // A task with a dev server it started under `hc run --bg` stays a task.
  const task = { address: "t8" };
  const server = { address: "t9", parent: "t8", state: "live", cwd: "D:/w/task" };
  assert.equal(sessionKind(task, "Fix the band", [task, server]), "task");
  assert.deepEqual(transcriptSet({ terminal: task, kind: "plan", sessionId: PLAN, terminals: [task, server] }).map((s) => s.key), ["own"]);
  assert.equal(sessionKind(child, "Fix the band", [parent, child]), "task");
  assert.equal(sessionKind({ address: "t7" }, "Fix the band", [parent, child]), "task");
});

test("a desktop plan's entry transcripts are its sub-agents, beside each a .meta.json", () => {
  const plan = `C:/Users/me/.claude/projects/D--w-plan/${PLAN}.jsonl`;
  assert.equal(subagentsFolder(plan), `C:/Users/me/.claude/projects/D--w-plan/${PLAN}/subagents`);
  assert.equal(subagentsFolder(null), null);
  const dir = subagentsFolder(plan);
  assert.deepEqual(subagentTranscripts(dir, ["agent-a1.meta.json", "agent-a1.jsonl", "model-calls", "agent-b2.jsonl", "notes.txt"]), [
    { id: "a1", file: `${dir}/agent-a1.jsonl`, meta: `${dir}/agent-a1.meta.json` },
    { id: "b2", file: `${dir}/agent-b2.jsonl`, meta: `${dir}/agent-b2.meta.json` },
  ]);
});

test("the transcript set: a task session's own alone; a plan's own first, then each entry's", () => {
  const plan = { address: "t22", cwd: "D:/w/plan" };
  assert.deepEqual(transcriptSet({ terminal: plan, kind: "task", sessionId: PLAN }), [
    { key: "own", label: null, own: true, sessionId: PLAN, sidechain: false },
  ]);
  const subagents = [
    { id: "b2", file: "/s/agent-b2.jsonl", meta: { worktreePath: "D:/w/b2", description: "10 - Write the README", finished: false } },
    { id: "a1", file: "/s/agent-a1.jsonl", meta: { worktreePath: "D:/w/a1", description: "2 - Amend the records", finished: true } },
    { id: "c3", file: "/s/agent-c3.jsonl", meta: { worktreePath: "D:/w/c3" } },
    // Not entries: no meta, no worktree (an Explore agent), a reviewer an entry spawned.
    { id: "d4", file: "/s/agent-d4.jsonl", meta: null },
    { id: "e5", file: "/s/agent-e5.jsonl", meta: { description: "Explore the mods" } },
    { id: "f6", file: "/s/agent-f6.jsonl", meta: { worktreePath: "D:/w/f6", description: "Review slice", parentAgentId: "a1", spawnDepth: 2 } },
    { id: "g7", file: "/s/agent-g7.jsonl", meta: { worktreePath: "D:/w/g7", description: "Nested", spawnDepth: 2 } },
  ];
  const child = { address: "t30", parent: "t22", state: "live", cwd: "D:/w/e1", created_ms: 2, title: "Entry one", labels: { "claude.session": CHILD.toUpperCase(), "backlog.entry": "e1" } };
  const older = { address: "t31", parent: "t22", state: "live", cwd: "D:/w/e2", created_ms: 1, labels: { "backlog.entry": "e2" } };
  const stranger = { address: "t40", parent: "t9", labels: { "claude.session": CHILD, "backlog.entry": "e9" } };
  const server = { address: "t41", parent: "t22", state: "live", cwd: "D:/w/plan" };
  const done = { address: "t32", parent: "t22", state: "exited", cwd: "D:/w/e3", created_ms: 3, labels: { "backlog.entry": "e3" } };
  const set = transcriptSet({ terminal: plan, kind: "plan", sessionId: PLAN, subagents, terminals: [plan, child, older, stranger, server, done] });
  assert.deepEqual(set.map((s) => [s.key, s.label]), [
    ["own", "Plan"], ["agent-a1", "2 - Amend the records"], ["agent-b2", "10 - Write the README"], ["agent-c3", "Entry c3"],
    ["terminal-t31", "e2"], ["terminal-t30", "Entry one"], ["terminal-t32", "e3"],
  ]);
  assert.deepEqual(set[1], { key: "agent-a1", label: "2 - Amend the records", own: false, file: "/s/agent-a1.jsonl", sidechain: true, finished: true });
  assert.deepEqual(set[5], { key: "terminal-t30", label: "Entry one", own: false, address: "t30", sessionId: CHILD, cwd: "D:/w/e1", sidechain: false, finished: false });
  assert.equal(set[4].sessionId, null);
  // A child that is no longer live is finished: its transcript is not read again once read to its end.
  assert.equal(set[6].finished, true);
});

test("a sub-agent transcript, every line a sidechain, is folded only by facts made for one", () => {
  const url = "https://claude.ai/artifact/Side";
  const lines = [use("a", "Artifact", { file_path: "/s/a.html" }), result("a", `Published at ${url}`, { url, title: "Side" })]
    .map((l) => JSON.stringify({ ...l, isSidechain: true })).join("\n");
  assert.deepEqual(foldText(emptyFacts(), lines).artifacts, []);
  assert.deepEqual(foldText(emptyFacts({ sidechain: true }), lines).artifacts.map((a) => a.title), ["Side"]);
});

test("the grouped view: the plan first, each entry after, empty groups left out, a url listed once", () => {
  const own = emptyFacts(), first = emptyFacts({ sidechain: true }), quiet = emptyFacts({ sidechain: true }), second = emptyFacts();
  publish(own, "p", "https://claude.ai/artifact/Plan", "Plan view");
  publish(first, "a", "https://claude.ai/artifact/A", "A");
  publish(first, "b", "https://claude.ai/artifact/B", "B");
  publish(second, "c", "https://claude.ai/artifact/Plan", "Plan view again");
  publish(second, "d", "https://claude.ai/artifact/D", "D");
  const sources = [
    { key: "own", label: "Plan", own: true }, { key: "agent-a", label: "1 - First" }, { key: "agent-q", label: "2 - Quiet" }, { key: "terminal-t3", label: "3 - Second" },
  ];
  const facts = { own, "agent-a": first, "agent-q": quiet, "terminal-t3": second };
  const groups = groupedView(sources, (key) => facts[key]);
  assert.deepEqual(groups.map((g) => [g.label, g.artifacts.map((a) => a.title)]), [
    ["Plan", ["Plan view"]], ["1 - First", ["B", "A"]], ["3 - Second", ["D"]],
  ]);
  assert.deepEqual(groups.flatMap((g) => g.artifacts.map((a) => a.uid)), ["1", "agent-a-2", "agent-a-1", "terminal-t3-2"]);
  // A task session's one group keeps the list and ids it always had.
  const task = groupedView([{ key: "own", label: null, own: true }], () => own);
  assert.deepEqual(task, [{ key: "own", label: null, own: true, artifacts: listed(own).map((a) => ({ ...a, uid: String(a.at) })) }]);
  assert.deepEqual(groupedView(sources, () => undefined), []);
});

test("an entry's transcript is read while it may grow: a finished sub-agent's not again once read to its end", () => {
  assert.equal(entryDue({ pos: 0 }, 1_000, 5_000), true);
  assert.equal(entryDue({ pos: 10, readAt: 0 }, 1_000, 5_000), false);
  assert.equal(entryDue({ pos: 10, readAt: 0 }, 6_000, 5_000), true);
  assert.equal(entryDue({ pos: 10, size: 10, readAt: 0, finished: true }, 60_000, 5_000), false);
  assert.equal(entryDue({ pos: 4, size: 10, readAt: 0, finished: true }, 1_000, 5_000), true);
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

// A `publish_files` answer as Claude Code records it: the JSON on one line, then prose for the model.
const CONNECTOR = "mcp__claude-artifacts__";
const published = (id, url, title) => {
  const content = [
    { type: "text", text: JSON.stringify({ read: "owner", slug: "f55c0dc6-efff-4989-8eb3-a91548ce8444", title, url, version: "1798061565-2d72" }) },
    { type: "text", text: "When you tell the user, say you created or updated the artifact." },
  ];
  return result(id, content, content);
};

test("a page published with publish_files: its url and title from the answer, its index.html for the still", () => {
  const f = emptyFacts();
  const url = "https://claude.ai/artifact/XJHdfZD5vp2cEYVkkp9qy5";
  const path = "C:\\Users\\me\\scratchpad\\plan.html";
  fold(f, use("a", `${CONNECTOR}publish_files`, { title: "Plan", files: [{ as: "site.css", path: "C:\\s\\site.css" }, { as: "index.html", path }] }));
  fold(f, published("a", url, "Move plan"));
  const [page] = f.artifacts;
  assert.deepEqual([page.url, page.title, page.kind, page.file], [url, "Move plan", "Artifact", path]);
  assert.equal(previewOf(page), "still");

  fold(f, use("b", `${CONNECTOR}publish_files`, { slug: "f55c", files: [{ as: "site.css", path: "C:\\s\\site.css" }] }));
  fold(f, published("b", url, "Move plan, revised"));
  assert.equal(f.artifacts.length, 1);
  assert.deepEqual([f.artifacts[0].title, f.artifacts[0].file], ["Move plan, revised", path]);
});

test("an edit on the server leaves the local file behind, so the page has no still", () => {
  const f = emptyFacts();
  const url = "https://claude.ai/artifact/Page1";
  fold(f, use("a", `${CONNECTOR}publish_files`, { files: [{ as: "index.html", path: "/s/a.html" }] }));
  fold(f, published("a", url, "A"));
  fold(f, use("b", `${CONNECTOR}edit_version`, { edits: [] }));
  fold(f, published("b", url, "A"));
  assert.equal(f.artifacts.length, 1);
  assert.equal(previewOf(f.artifacts[0]), "link");
});

test("publish_version and create_from_type list their page; the connector's reads and a failed publish do not", () => {
  const f = emptyFacts();
  const calls = [["publish_version", "V"], ["create_from_type", "T"], ["get_artifact", "G"], ["read_file", "R"]];
  for (const [tool, name] of calls) {
    fold(f, use(tool, CONNECTOR + tool, {}));
    fold(f, published(tool, `https://claude.ai/artifact/${name}`, name));
  }
  fold(f, use("x", `${CONNECTOR}publish_files`, { files: [] }));
  fold(f, result("x", "conflict", null, true));
  assert.deepEqual(f.artifacts.map((a) => a.title), ["V", "T"]);
});
