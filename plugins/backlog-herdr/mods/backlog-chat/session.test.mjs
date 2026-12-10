// node --test plugins/backlog-herdr/mods/backlog-chat/session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { followed, titleParts, stateWord, subtitle, sessionTitle, questionsFor, bellSaysNone, pickBlocker, NO_CLAUDE } from "./session.js";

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
