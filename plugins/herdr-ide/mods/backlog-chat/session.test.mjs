// node --test plugins/herdr-ide/mods/backlog-chat/session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { backlogWith } from "../../tests/fixtures/backlog-machine.mjs";
import { followed, titleParts, stateWord, subtitle, sessionTitle, dispatched, repositoryFor, questionsFor, bellSaysNone, pickBlocker, pinnedPrompts, promptLine, SETTINGS, NO_CLAUDE, readQuestions, readSessions, unreadNote } from "./session.js";
import builtins from "./commands.js";

const agents = [{ address: "t1", tab: "a" }, { address: "t2", tab: "b" }];

test("no selection falls back to focus", () => {
  assert.equal(followed(null, "a", agents, {}), null);
});

test("a menu pick is followed, even before its tab is focused", () => {
  const follow = {};
  assert.equal(followed({ terminal: "t2", tab: "b", from: "agents" }, "a", agents, follow), "t2");
  assert.equal(followed({ terminal: "t2", tab: "b", from: "agents" }, "b", agents, follow), "t2");
});

test("moving focus to another tab after the pick lets focus lead again", () => {
  const follow = {};
  const sel = { terminal: "t2", tab: "b", from: "agents" };
  followed(sel, "a", agents, follow);
  assert.equal(followed(sel, "c", agents, follow), null);
  // Coming back to the tab the pick was made from does not bring the pick back.
  assert.equal(followed(sel, "a", agents, follow), null);
});

test("a new pick is followed again", () => {
  const follow = {};
  followed({ terminal: "t2", tab: "b" }, "a", agents, follow);
  followed({ terminal: "t2", tab: "b" }, "c", agents, follow);
  assert.equal(followed({ terminal: "t1", tab: "a" }, "c", agents, follow), "t1");
});

test("a pick whose terminal is gone is not followed", () => {
  assert.equal(followed({ terminal: "t9", tab: "z" }, "a", agents, {}), null);
});

test("the title's prefix is split off", () => {
  assert.deepEqual(titleParts("RESEARCH herdr as a Backlog IDE"), { prefix: "RESEARCH", rest: "herdr as a Backlog IDE" });
  assert.deepEqual(titleParts("+PLAN herdr-ide"), { prefix: "+PLAN", rest: "herdr-ide" });
  assert.deepEqual(titleParts("herdr-ide:14 - Extend the chat"), { prefix: null, rest: "herdr-ide:14 - Extend the chat" });
  assert.deepEqual(titleParts("A small fix"), { prefix: null, rest: "A small fix" });
});

test("a plan's bare +tag is a prefix with no rest", () => {
  // The orchestrator names a plan's tab with the plan's tag alone (dispatcher-logic.mjs titleOf).
  assert.deepEqual(titleParts("+devbook-folder-ownership"), { prefix: "+devbook-folder-ownership", rest: "" });
  assert.deepEqual(titleParts(" +herdr-ide2 "), { prefix: "+herdr-ide2", rest: "" });
  assert.deepEqual(titleParts("+herdr-ide Extend the chat"), { prefix: "+herdr-ide", rest: "Extend the chat" });
  assert.deepEqual(titleParts("+PLAN"), { prefix: "+PLAN", rest: "" });
  // A lone capitalised word with no plus stays the title, as before.
  assert.deepEqual(titleParts("RESEARCH"), { prefix: null, rest: "RESEARCH" });
  assert.deepEqual(titleParts("BL-12 Something"), { prefix: "BL-12", rest: "Something" });
  assert.deepEqual(titleParts("+"), { prefix: null, rest: "+" });
});

test("the state word", () => {
  assert.equal(stateWord("working", false), "working");
  assert.equal(stateWord("working", true), "needs you");
  assert.equal(stateWord("blocked", false), "needs you");
  assert.equal(stateWord(undefined, false), "starting");
  assert.equal(subtitle("Backlog", "idle", false), "Claude Code · Backlog · idle");
});

test("Backlog's title wins over herdr's", () => {
  const sessions = [{ id: "s1", title: "PLAN herdr-ide" }];
  assert.equal(sessionTitle(sessions, "s1", "claude"), "PLAN herdr-ide");
  assert.equal(sessionTitle(sessions, "s2", "claude"), "claude");
  assert.equal(sessionTitle([], null, ""), "Claude");
});

// A session the orchestrator or execute-plan started opens on the fixed run-plan-item brief, so
// Claude's own title reads "Backlog import plan entry"; the tab name the dispatcher gave is the
// entry's title (or the plan's `+tag`).
const listed = [{ id: "s1", title: "Backlog import plan entry", repository: "JSdotNet/backlog", resolvedRepository: "JSdotNet/Backlog" }];
const tabbed = { tab_name: "Fix the chat header", pane_name: "pane", title: "claude" };

test("an orchestrator-started session is titled by its tab name", () => {
  const terminal = { address: "t1", name: "term", labels: { "backlog.request": "r1", "claude.session": "s1" } };
  assert.equal(dispatched(terminal), true);
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: tabbed, terminal }), "Fix the chat header");
});

test("an execute-plan child is titled by its tab name", () => {
  const terminal = { address: "t1", name: "term", labels: { "backlog.entry": "e1" } };
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: tabbed, terminal }), "Fix the chat header");
});

test("a dispatched session's +tag keeps its prefix", () => {
  const terminal = { labels: { "backlog.request": "r1" } };
  const title = sessionTitle(listed, "s1", "claude", { agent: { tab_name: " +devbook-folder-ownership " }, terminal });
  assert.equal(title, "+devbook-folder-ownership");
  assert.deepEqual(titleParts(title), { prefix: "+devbook-folder-ownership", rest: "" });
});

test("a dispatched session with no tab name takes the terminal's name, then the pane's", () => {
  const terminal = { name: "Entry title", labels: { "backlog.entry": "e1" } };
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: { tab_name: "  " }, terminal }), "Entry title");
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: { pane_name: "Pane title" }, terminal: { labels: { "backlog.entry": "e1" } } }), "Pane title");
  // No name anywhere: today's rule.
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: {}, terminal: { labels: { "backlog.entry": "e1" } } }), "Backlog import plan entry");
});

test("an unlabelled terminal keeps Backlog's title", () => {
  const terminal = { name: "term", labels: { "claude.session": "s1" } };
  assert.equal(dispatched(terminal), false);
  assert.equal(dispatched(null), false);
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: tabbed, terminal }), "Backlog import plan entry");
  assert.equal(sessionTitle(listed, "s1", "claude", { agent: tabbed }), "Backlog import plan entry");
  assert.equal(sessionTitle(listed, "s9", "claude", { agent: tabbed, terminal }), "claude");
});

test("the subtitle names the session's repository, else the space", () => {
  assert.equal(repositoryFor(listed, "s1"), "JSdotNet/Backlog");
  assert.equal(repositoryFor([{ id: "s1", repository: "JSdotNet/backlog" }], "s1"), "JSdotNet/backlog");
  assert.equal(repositoryFor([{ id: "s1", title: "x" }], "s1"), null);
  assert.equal(repositoryFor(listed, "s9"), null);
  assert.equal(repositoryFor(listed, null), null);
  assert.equal(repositoryFor(undefined, "s1"), null);
  assert.equal(subtitle(repositoryFor(listed, "s1") ?? "devbook", "working", false), "Claude Code · JSdotNet/Backlog · working");
  assert.equal(subtitle(repositoryFor([], "s1") ?? "devbook", "idle", false), "Claude Code · devbook · idle");
});

test("only this session's questions, oldest first", () => {
  const q = (id, session, createdAt) => ({ id, createdAt, subject: session ? { context: "sessions", type: "session", id: session } : null });
  const list = [q("n2", "s1", "2026-12-04T02:00:00Z"), q("n1", "s1", "2026-12-04T01:00:00Z"), q("n3", "s2", "2026-12-04T00:00:00Z"), q("n4", null, "x")];
  assert.deepEqual(questionsFor(list, "s1").map((x) => x.id), ["n1", "n2"]);
  assert.deepEqual(questionsFor(list, null), []);
});

test("the bell's state says when there is nothing to ask Backlog for", () => {
  assert.equal(bellSaysNone(null, "s1"), null);
  assert.equal(bellSaysNone({ sessions: ["s1"], error: true }, "s1"), null);
  assert.equal(bellSaysNone({ sessions: ["s2"] }, "s1"), true);
  assert.equal(bellSaysNone({ sessions: ["s1"] }, "s1"), false);
});

// pickBlocker: why a model, effort or mode pick can't send its keys now, or null.
// Terminals t1m–t1s, 2026-12-09: Claude had exited under them (the shell lived on), herdr still
// said done, and "More models" typed /model into PowerShell.
test("no pick once a look found no Claude in the tab", () => {
  assert.equal(pickBlocker({ status: "done", located: false }), NO_CLAUDE);
  assert.equal(pickBlocker({ status: "working", located: false }), NO_CLAUDE);
});

test("no pick while the chat is still looking for the tab's Claude", () => {
  assert.equal(pickBlocker({ status: "done", located: null }), "Looking for Claude in this tab…");
});

test("a found Claude takes picks while it waits", () => {
  assert.equal(pickBlocker({ status: "done", located: true }), null);
  assert.equal(pickBlocker({ status: "idle", located: true }), null);
});

test("no pick while Claude works, is blocked, or a pick is under way", () => {
  assert.equal(pickBlocker({ status: "working", located: true }), "Can change once Claude stops");
  assert.equal(pickBlocker({ status: "blocked", located: true }), "Can change once Claude stops");
  assert.equal(pickBlocker({ status: "done", located: true, busy: true }), "Can change once Claude stops");
});

test("a box open in Claude's terminal blocks only the picks that ask, and is named first", () => {
  assert.equal(pickBlocker({ status: "done", located: true, box: true }), null);
  assert.equal(pickBlocker({ status: "done", located: true, box: true }, { needsPrompt: true }), "Close the box in Claude's terminal first");
  assert.equal(pickBlocker({ status: "done", located: true, box: true, busy: true }, { needsPrompt: true }), "Close the box in Claude's terminal first");
});

const said = (...texts) => texts.map((text) => ({ kind: "user", text }));
const pinned = (...texts) => {
  const { first, last } = pinnedPrompts(said(...texts));
  return [first?.text ?? null, last?.text ?? null];
};

test("the pinned prompts are the session's first and latest, the latest only when it is another", () => {
  assert.deepEqual(pinned(), [null, null]);
  assert.deepEqual(pinned("fix the sync"), ["fix the sync", null]);
  assert.deepEqual(pinned("fix the sync", "and the tests", "now push"), ["fix the sync", "now push"]);
  assert.deepEqual(pinned("continue", "continue"), ["continue", null]);
  const items = [{ kind: "note", text: "Conversation compacted" }, { kind: "claude", text: "hello" }, ...said("a"), { kind: "tool", name: "Bash" }];
  assert.equal(pinnedPrompts(items).first.text, "a");
});

test("settings commands, shell lines and bare images are not prompts, a skill is", () => {
  assert.deepEqual(pinned("/clear", "/model opus", "! git status", "🖼 image", "fix it", "/effort high", "/compact keep the plan"), ["fix it", null]);
  assert.deepEqual(pinned("/backlog-tools:catch-up", "/code-review high"), ["/backlog-tools:catch-up", "/code-review high"]);
  assert.deepEqual(pinned("/models are wrong in this file"), ["/models are wrong in this file", null]);
  assert.deepEqual(pinned("/clear"), [null, null]);
});

test("a message of attachments alone is not a prompt, one with words is", () => {
  assert.deepEqual(pinned("[Image: C:\\shots\\a.png]", "[Image #1]", "[Image: a[1].png]\n[File: b.pdf]"), [null, null]);
  assert.deepEqual(pinned("[Image #1] why is this red", "look\n[File: b.pdf]"), ["[Image #1] why is this red", "look\n[File: b.pdf]"]);
  assert.deepEqual(pinned("[Image: a.png] and this"), ["[Image: a.png] and this", null]);
  assert.deepEqual(pinned("[Image: a.png] why does it log rows[0]"), ["[Image: a.png] why does it log rows[0]", null]);
  assert.deepEqual(pinned("[Image #1] [Image #2]"), [null, null]);
});

test("every built-in command either gives Claude work or is a settings command", () => {
  const work = ["artifact-capabilities", "artifact-diagramming", "autofix-pr", "batch", "claude-api", "code-review", "dataviz", "debug", "deep-research",
    "design", "design-sync", "goal", "init", "loop", "plan", "plugin-authoring", "run", "run-skill-generator", "schedule", "security-review",
    "simplify", "slides", "subtask", "team-onboarding", "update-config", "verify", "workflow-authoring"];
  assert.deepEqual(builtins.map(([name]) => name).filter((name) => !SETTINGS.has(name)), work);
});

test("a prompt's line: on one line, a plan entry by its title", () => {
  const id = "c0096ccf-0bb5-4388-8421-c71df51daaff";
  assert.equal(promptLine("  fix\n\n the   sync "), "fix the sync");
  assert.equal(promptLine(`/backlog-tools:run-plan-item entry \`${id}\`:\n# 3 - Read chapters\n\nBacklog plan item \`x\``), "3 - Read chapters");
  assert.equal(promptLine(`You run one item.\n\nEntry:\n\n/backlog-tools:run-plan-item entry \`${id}\`:\n\n4 - Queue it\n\nbody`), "4 - Queue it");
  assert.equal(promptLine(`/backlog-tools:run-plan-item entry \`${id}\`:`), `/backlog-tools:run-plan-item entry \`${id}\`:`);
  assert.equal(promptLine("Backlog plan item `a` of plan `p`.\n\nTitle this session `p:2 - Add export` before you start."), "p:2 - Add export");
  assert.equal(promptLine("You run one step of the plan `p`: `5 - Add `the` bridge` (id `bridge`)\n\nMore."), "5 - Add `the` bridge");
  assert.equal(promptLine("x".repeat(5000)).length, 400);
});

test("sessions on names the header from Backlog; off asks nothing and leaves herdr's title and space", async () => {
  const header = (titles) => [sessionTitle(titles ?? [], "s1", "claude"), repositoryFor(titles ?? [], "s1") ?? "space"];
  const on = backlogWith([], { list_sessions: { sessions: listed } });
  assert.deepEqual(header(await readSessions(on.client)), ["Backlog import plan entry", "JSdotNet/Backlog"]);
  const off = backlogWith(["sessions"], { list_sessions: { sessions: listed } });
  const titles = await readSessions(off.client);
  assert.equal(titles, null);
  assert.deepEqual(header(titles), ["claude", "space"]);
  assert.deepEqual(off.sent, []);
});

test("questions on reads this session's questions; off asks nothing and gives no card", async () => {
  const mine = { id: "q1", createdAt: "2026-12-26T01:00:00Z", subject: { context: "sessions", type: "session", id: "s1" } };
  const answers = { list_needs_you: { questions: [mine, { ...mine, id: "q2", subject: null }] } };
  assert.deepEqual(await readQuestions(backlogWith([], answers).client, "s1"), [mine]);
  const off = backlogWith(["questions"], answers);
  assert.equal(await readQuestions(off.client, "s1"), null);
  assert.deepEqual(off.sent, []);
});

test("a read under way when its kind goes off is dropped", async () => {
  const b = backlogWith([], {
    list_sessions: () => { b.turn("sessions", "off"); return { sessions: listed }; },
    list_needs_you: () => { b.turn("questions", "off"); return { questions: [] }; },
  });
  assert.equal(await readSessions(b.client), null);
  assert.equal(await readQuestions(b.client, "s1"), null);
});

test("the chat says why Backlog's questions could not be read, and nothing while they can", () => {
  assert.equal(unreadNote("Backlog answered 503 to list_needs_you."), "Backlog's questions could not be read: Backlog answered 503 to list_needs_you.");
  assert.equal(unreadNote(null), null);
});
