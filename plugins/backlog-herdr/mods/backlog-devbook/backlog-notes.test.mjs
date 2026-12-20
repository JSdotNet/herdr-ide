// node --test backlog-notes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DevbookNotes } from "./backlog-notes.js";

// A Backlog client that answers from `answers` (name → answer, or a function of the args) and
// records each call; `down` makes every call fail as an unreachable app does.
function fakeClient({ answers = {}, down = false, setUp = true } = {}) {
  const calls = [];
  let forgotten = 0;
  return {
    calls,
    forgotten: () => forgotten,
    async call(name, args) {
      calls.push([name, args]);
      if (down) throw new Error("ECONNREFUSED");
      const a = answers[name];
      return typeof a === "function" ? a(args) : a;
    },
    forget: () => { forgotten++; },
    locate: async () => {
      if (!setUp) throw new Error("No Herdr mods grant");
      return [{ folder: "x" }];
    },
  };
}
const never = () => new Promise(() => {});

test("only notes go to Backlog: counts, a chapter's notes, a post", async () => {
  const client = fakeClient({ answers: { devbook_list_chapters: { contexts: [] }, devbook_list_notes: { notes: [{ id: "n" }] }, devbook_post_note: { id: "n2" } } });
  const notes = new DevbookNotes(client, never);
  assert.deepEqual(await notes.counts("o/r"), { contexts: [] });
  assert.deepEqual(await notes.on("o/r", "p.md"), [{ id: "n" }]);
  assert.deepEqual(await notes.post({ repository: "o/r", address: "p.md#a", body: "b", sessionId: null }), { id: "n2" });
  assert.deepEqual(client.calls.map(([n]) => n), ["devbook_list_chapters", "devbook_list_notes", "devbook_post_note"]);
  assert.deepEqual(client.calls[2][1], { repository: "o/r", address: "p.md#a", body: "b", kind: "comment" });
});

test("the chapters a session's notes are still open on", async () => {
  const client = fakeClient({ answers: { devbook_list_notes: ({ address }) => ({ notes: address === "a.md" ? [{ id: "1", status: "open" }, { id: "x", status: "open" }] : [{ id: "2", status: "resolved" }] }) } });
  const open = await new DevbookNotes(client, never).openOf("o/r", [{ id: "1", address: "a.md#s" }, { id: "2", address: "b.md" }, { id: null, address: "c.md" }]);
  assert.deepEqual(open, ["a.md"]);
  assert.deepEqual(await new DevbookNotes(fakeClient(), never).openOf("o/r", []), []);
});

test("a failed call says so and looks the app up afresh next time", async () => {
  const client = fakeClient({ down: true });
  await assert.rejects(new DevbookNotes(client, never).counts("o/r"), /ECONNREFUSED/);
  assert.equal(client.forgotten(), 1);
});

test("a read that hangs fails after its time; a post is never cut off", async () => {
  const client = { call: () => never(), forget() {}, locate: async () => [] };
  const notes = new DevbookNotes(client, async () => {});
  await assert.rejects(notes.counts("o/r"), /did not answer/);
  let settled = false;
  notes.post({ repository: "o/r", address: "a.md", body: "b" }).then(() => { settled = true; }, () => { settled = true; });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(settled, false);
});

test("the app is set up when its settings carry the mods' grant, running or not", async () => {
  assert.equal(await new DevbookNotes(fakeClient(), never).appSetUp(), true);
  assert.equal(await new DevbookNotes(fakeClient({ setUp: false }), never).appSetUp(), false);
});

test("timedBy cuts a read off on the clock it is given, over the same client", async () => {
  const client = { call: () => new Promise(() => {}), forget: () => {}, locate: async () => [{}] };
  const notes = new DevbookNotes(client, () => new Promise(() => {})).timedBy(() => Promise.resolve());
  await assert.rejects(notes.counts("o/r"));
  assert.equal(await notes.appSetUp(), true);
});
