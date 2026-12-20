// node --test session-facts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { SessionFacts } from "./session-facts.js";

const A = "c0096ccf-0bb5-4388-8421-c71df51daaff";
const B = "82902eb3-3736-45f3-a13e-7c5e827f91ac";
const line = (o) => `${JSON.stringify(o)}\n`;
const linked = (id) => line({ type: "assistant", message: { content: [{ type: "tool_use", id: `l-${id}`, name: "mcp__backlog__link_session", input: { id } }] } });
const read = (id, status, refs) => line({ type: "assistant", message: { content: [{ type: "tool_use", id: `r-${id}`, name: "read_item", input: { id } }] } })
  + line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: `r-${id}`, content: JSON.stringify({ id, title: id.slice(0, 4), status, devbookReferences: refs }) }] } });

// Transcripts held as text by file; a terminal's session is its `claude.session` label.
function fakeIo(files, clock) {
  return {
    sessionIdOf: async (t) => t.labels?.["claude.session"] ?? null,
    transcriptOf: async (id) => (id in files ? id : null),
    transcriptAfter: async (file, pos, max) => {
      const text = files[file];
      if (text.length < pos) return { text: null, end: 0, more: false };
      const end = Math.min(text.length, pos + max);
      return { text: text.slice(pos, end), end, more: end < text.length };
    },
    now: () => clock.now,
  };
}
const terminal = (address, session) => ({ address, labels: session ? { "claude.session": session } : {} });

test("the open sessions' entries: each once, a finished one left out", async () => {
  const clock = { now: 1_000 };
  const files = { s1: linked(A) + read(A, "in_progress", [".devbook/a.md"]), s2: linked(A), s3: linked(B) + read(B, "done", []) };
  const sessions = new SessionFacts(fakeIo(files, clock));
  for (const [address, id] of [["t1", "s1"], ["t2", "s2"], ["t3", "s3"], ["t4", null]]) await sessions.read(terminal(address, id), "D:/r");
  assert.deepEqual(sessions.entries(["t1", "t2", "t3", "t4"]), [{ id: A, title: "c009", status: "in_progress", devbookReferences: [".devbook/a.md"] }]);
  assert.deepEqual(sessions.entries(["t2"]), [{ id: A, title: null, status: null, devbookReferences: [] }]);
});

test("a transcript is read a new part at a time, and again once due", async () => {
  const clock = { now: 1_000 };
  const files = { s1: linked(A) };
  const sessions = new SessionFacts(fakeIo(files, clock));
  const t = terminal("t1", "s1");
  assert.equal((await sessions.read(t, "D:/r")).facts.entryId, A);
  assert.equal(sessions.due("t1", 60_000), false);
  files.s1 += read(A, "done", []);
  clock.now += 60_001;
  assert.equal(sessions.due("t1", 60_000), true);
  await sessions.read(t, "D:/r");
  assert.deepEqual(sessions.entries(["t1"]), []);
  // Another conversation in the same terminal starts afresh.
  files.s2 = linked(B);
  await sessions.read(terminal("t1", "s2"), "D:/r");
  assert.equal(sessions.entries(["t1"])[0].id, B);
  sessions.keep(new Set());
  assert.equal(sessions.due("t1", 60_000), true);
});

test("two sessions on one entry: closed once either saw it closed, whichever was read first", async () => {
  const clock = { now: 1_000 };
  const files = { s1: linked(A) + read(A, "in_progress", [".devbook/a.md"]), s2: linked(A) + read(A, "done", []) };
  const sessions = new SessionFacts(fakeIo(files, clock));
  await sessions.read(terminal("t1", "s1"), "D:/r");
  await sessions.read(terminal("t2", "s2"), "D:/r");
  assert.deepEqual(sessions.entries(["t1", "t2"]), []);
  assert.deepEqual(sessions.entries(["t2", "t1"]), []);
});

test("a long part is folded a slice at a time, the turn ended between slices", async () => {
  const clock = { now: 1_000 };
  const filler = line({ type: "assistant", message: { content: "x".repeat(100_000) } }).repeat(6);
  const files = { s1: linked(A) + filler + read(A, "in_progress", [".devbook/a.md"]) };
  const sessions = new SessionFacts(fakeIo(files, clock));
  let pauses = 0;
  await sessions.read(terminal("t1", "s1"), "D:/r", async () => { pauses++; });
  assert.ok(pauses >= 2);
  assert.deepEqual(sessions.entries(["t1"])[0].devbookReferences, [".devbook/a.md"]);
});
