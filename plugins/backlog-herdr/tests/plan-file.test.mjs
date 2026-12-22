// The plan file of local ADR 0094 §29 (skills/execute-plan/assets/plan-file.mjs) and its writer
// (write-plan-file.mjs), against get_plan_items' answer shape (WorkPayloads.cs, EntryPayload).
//   node --test plugins/backlog-herdr/tests/plan-file.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { planFileOf, planFilePath, planSlug, statusOf } from "../skills/execute-plan/assets/plan-file.mjs";
import { parseArguments, writeAtomically, writePlanFile } from "../skills/execute-plan/assets/write-plan-file.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WRITER = path.join(HERE, "..", "skills", "execute-plan", "assets", "write-plan-file.mjs");
const SKILL = fs.readFileSync(path.join(HERE, "..", "skills", "execute-plan", "SKILL.md"), "utf8");
const NOW = () => new Date("2026-12-22T09:00:00.123Z");

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const C = "33333333-3333-3333-3333-333333333333";

// get_plan_items as the server serialises it: camelCase, wire tokens for type and status, and no
// `plan` entry — Import makes that one a roadmap item, so the title comes as --title.
const ANSWER = {
  planId: "+herdr-sources",
  count: 3,
  entries: [
    { id: A, title: "Write the plan file", type: "prompt", status: "in_progress", effort: 3, repositories: ["JSdotNet/Backlog"], dependsOn: [], planItemId: "write" },
    { id: B, title: "Read the plan file", type: "prompt", status: "ready", effort: 5, repositories: ["JSdotNet/Backlog", "JSdotNet/Other"], dependsOn: ["write", "real-outside"], planItemId: "read" },
    { id: C, title: "Sign off", type: "task", status: "done", effort: 1, repositories: [], dependsOn: [B, "READ"], planItemId: "sign-off" },
  ],
};

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "plan-file-"));

test("maps get_plan_items to version 1 of the plan file", () => {
  assert.deepEqual(planFileOf(ANSWER, { title: "The herdr IDE reads its own sources", now: NOW }), {
    version: 1,
    source: "backlog",
    tag: "herdr-sources",
    title: "The herdr IDE reads its own sources",
    writtenAt: "2026-12-22T09:00:00Z",
    entries: [
      { id: A, title: "Write the plan file", type: "prompt", status: "in-progress", effort: 3, after: [], repo: "JSdotNet/Backlog" },
      { id: B, title: "Read the plan file", type: "prompt", status: "ready", effort: 5, after: [A, "real-outside"], repo: "JSdotNet/Backlog" },
      { id: C, title: "Sign off", type: "task", status: "done", effort: 1, after: [B], repo: null },
    ],
  });
});

test("without a title, the tag names the plan", () => {
  assert.equal(planFileOf(ANSWER, { now: NOW }).title, "herdr-sources");
});

test("a run from a plan file: its plan entry titles it, after and repo as it writes them, statuses as read_item answers", () => {
  const plan = planFileOf(
    {
      planId: "+herdr-sources",
      entries: [
        { id: "plan", title: "The herdr IDE reads its own sources", type: "plan" },
        { id: "write", title: "Write", type: "prompt", status: "In progress", effort: "3", after: [], repo: "JSdotNet/Backlog" },
        { id: "read", title: "Read", type: "prompt", status: null, after: "write", repo: "JSdotNet/Backlog" },
      ],
    },
    { now: NOW },
  );
  assert.equal(plan.title, "The herdr IDE reads its own sources");
  assert.deepEqual(plan.entries.map((e) => [e.status, e.effort, e.after]), [["in-progress", 3, []], ["unknown", null, ["write"]]]);
});

test("the tag and title can be given; a bad tag is refused", () => {
  assert.deepEqual(
    [planFileOf({ entries: [] }, { tag: "+x", title: "X", source: "github", now: NOW })].map((p) => [p.tag, p.title, p.source]),
    [["x", "X", "github"]],
  );
  for (const tag of [null, "", "+", "../x", "a/b", "a\\b", ".."]) assert.throws(() => planFileOf({ planId: tag, entries: [] }), /plan tag/);
  assert.equal(planSlug(" +tag "), "tag");
  assert.equal(statusOf("IN_PROGRESS"), "in-progress");
});

test("the file lives at <herdr app home>/backlog/plans/<tag>.json", () => {
  assert.equal(planFilePath("C:\\Users\\you\\.config\\herdr-app\\", "+herdr-sources"), "C:/Users/you/.config/herdr-app/backlog/plans/herdr-sources.json");
});

test("writes the whole file and replaces an earlier one", () => {
  const home = temp();
  const first = writePlanFile(ANSWER, { appHome: home, now: NOW });
  assert.deepEqual(first, { path: planFilePath(home, "herdr-sources"), tag: "herdr-sources", entries: 3 });
  writePlanFile({ ...ANSWER, entries: ANSWER.entries.slice(0, 1) }, { appHome: home, now: NOW });
  const written = JSON.parse(fs.readFileSync(first.path, "utf8"));
  assert.equal(written.entries.length, 1);
  assert.deepEqual(fs.readdirSync(path.dirname(first.path)), ["herdr-sources.json"]);
});

test("a refused rename is retried, and a failure leaves no temp file", () => {
  const dir = temp();
  const file = path.join(dir, "plans", "x.json");
  let refusals = 2;
  const flaky = { ...fs, renameSync: (from, to) => (refusals-- > 0 ? (() => { throw Object.assign(new Error("busy"), { code: "EPERM" }); })() : fs.renameSync(from, to)) };
  writeAtomically(file, "one", { fsApi: flaky, gapMs: 1 });
  assert.equal(fs.readFileSync(file, "utf8"), "one");

  const broken = { ...fs, renameSync: () => { throw Object.assign(new Error("no"), { code: "EXDEV" }); } };
  assert.throws(() => writeAtomically(file, "two", { fsApi: broken }), /no/);
  assert.equal(fs.readFileSync(file, "utf8"), "one");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["x.json"]);
});

test("arguments", () => {
  assert.deepEqual(parseArguments(["@a.json", "--tag", "+t"]), { input: "@a.json", options: { tag: "+t" } });
  assert.deepEqual(parseArguments(["-"]), { input: "-", options: {} });
  assert.throws(() => parseArguments(["a.json"]), /@<file>/);
  assert.throws(() => parseArguments(["-", "--title"]), /needs a value/);
});

test("the script writes under $HERDR_APP_HOME and prints where", () => {
  const home = temp();
  const answer = path.join(home, "answer.json");
  fs.writeFileSync(answer, JSON.stringify(ANSWER));
  const run = spawnSync(process.execPath, [WRITER, `@${answer}`, "--title", "Sources"], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const printed = JSON.parse(run.stdout);
  assert.equal(printed.entries, 3);
  assert.deepEqual(
    [JSON.parse(fs.readFileSync(printed.path, "utf8"))].map((p) => [p.tag, p.title]),
    [["herdr-sources", "Sources"]],
  );

  const refused = spawnSync(process.execPath, [WRITER, "-"], { input: '{"entries":[]}', env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /plan tag/);
});

test("SKILL.md writes the file, titled, at each plan read", () => {
  assert.match(SKILL, /write-plan-file\.mjs @<that file> --title <title>/);
  assert.match(SKILL, /\(`get_plan_items`, then `write-plan-file\.mjs` as in \*\*Inputs\*\*\)/);
});
