// The plan file the session host writes (skills/session-host/assets/plan-file.mjs), read back by the
// reader the Plan tab and Projects share.
//   node --test plugins/herdr-ide/tests/plan-file-writer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { planFrom, planFilePath as readerPath } from "../mods/backlog-delivery/plan-file.js";
import { planFileOf, planFilePath, planSlug, writeAtomically, writePlanFile } from "../skills/session-host/assets/plan-file.mjs";

const now = () => new Date("2026-12-22T09:00:00.123Z");
const PLAN = {
  title: "My plan", tag: "+my-plan",
  steps: [
    { number: 1, id: "first", title: "Write it", type: "prompt", after: [], status: "done", blocked: false },
    { number: 2, id: "second", title: "2 - Read it", type: "prompt", after: ["first"], status: "In progress", blocked: true, repo: "o/n", effort: 3 },
    { number: 3, id: "third", title: "Try it", type: "task", after: "second", status: "draft", blocked: false },
  ],
};
const folder = (t) => {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), "plan-writer-"));
  t.after(() => fs.rmSync(made, { recursive: true, force: true }));
  return made;
};

test("the plan as it is handed over becomes version 1 of the plan file, naming its source", () => {
  assert.deepEqual(planFileOf(PLAN, { now }), {
    version: 1, source: "devbook-plan", tag: "my-plan", title: "My plan", writtenAt: "2026-12-22T09:00:00Z",
    entries: [
      { id: "first", title: "1 - Write it", type: "prompt", status: "done", effort: null, after: [], repo: null },
      { id: "second", title: "2 - Read it", type: "prompt", status: "in-progress", effort: 3, after: ["first"], repo: "o/n" },
      { id: "third", title: "3 - Try it", type: "task", status: "draft", effort: null, after: ["second"], repo: null },
    ],
  });
});

test("the reader takes what the writer wrote, from the same place", (t) => {
  const appHome = folder(t);
  const wrote = writePlanFile(PLAN, { appHome, fs, now });
  assert.equal(wrote.path, readerPath(appHome, "+my-plan"));
  const read = planFrom(fs.readFileSync(wrote.path, "utf8"));
  assert.deepEqual([read.state, read.source, read.title], ["read", "devbook-plan", "My plan"]);
  assert.deepEqual(read.entries, planFileOf(PLAN, { now }).entries);
});

test("a plan that cannot be drawn is refused by name", () => {
  const step = PLAN.steps[0];
  for (const [plan, says] of [
    [{ ...PLAN, tag: "" }, /no plan tag/], [{ ...PLAN, tag: "../x" }, /no plan tag/], [{ tag: "x" }, /no list of steps/],
    [{ ...PLAN, steps: [{ ...step, id: "" }] }, /Step 1 has no id/], [{ ...PLAN, steps: [step, { ...step, id: "FIRST" }] }, /Two steps/],
    [{ ...PLAN, steps: [{ ...step, status: "blocked" }] }, /"first" has the status "blocked"/], [null, /no plan tag/],
  ]) assert.throws(() => planFileOf(plan), says);
});

test("a tag names its file in lower case, and never one outside the plans folder", () => {
  assert.equal(planFilePath("C:\\Users\\you\\herdr-app\\", "+My-Plan"), "C:/Users/you/herdr-app/backlog/plans/my-plan.json");
  for (const tag of [null, "", "+", "a/b", "a\\b", "..", "C:x"]) assert.equal(planSlug(tag), null, String(tag));
});

test("a refused rename is tried again, and a failure leaves the old file and no other", (t) => {
  const file = path.join(folder(t), "plans", "x.json");
  let refusals = 2;
  const refuse = (code) => { throw Object.assign(new Error("refused"), { code }); };
  writeAtomically(file, "one", { fs: { ...fs, renameSync: (a, b) => (refusals-- > 0 ? refuse("EPERM") : fs.renameSync(a, b)) }, gapMs: 1 });
  assert.equal(fs.readFileSync(file, "utf8"), "one");
  assert.throws(() => writeAtomically(file, "two", { fs: { ...fs, renameSync: () => refuse("EXDEV") } }), /refused/);
  assert.equal(fs.readFileSync(file, "utf8"), "one");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["x.json"]);
});
