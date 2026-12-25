// The time limit on a call to Backlog's listener, and that every mod's client is under it.
//   node --test plugins/herdr-ide/mods/backlog-queue/answer-in-time.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANSWER_MS, NoAnswer, inTime } from "./answer-in-time.js";
import { isBug } from "./unexpected.js";

const MODS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const never = new Promise(() => {});
const passed = () => Promise.resolve();

test("an answer within the limit is the call's answer", async () => {
  assert.equal(await inTime("list_needs_you", Promise.resolve("listed"), () => never), "listed");
});

test("a call that fails within the limit keeps its own error", async () => {
  await assert.rejects(inTime("list_needs_you", Promise.reject(new Error("refused")), () => never), /^Error: refused$/);
});

test("a listener that never answers ends the call after the limit", async () => {
  const slept = [];
  await assert.rejects(inTime("list_needs_you", never, (ms) => { slept.push(ms); return passed(); }), (e) => {
    assert.ok(e instanceof NoAnswer);
    assert.equal(e.message, "Backlog did not answer list_needs_you within 30 seconds.");
    return true;
  });
  assert.deepEqual(slept, [ANSWER_MS]);
});

test("a call that changes something says it may have arrived, a read does not", () => {
  for (const name of ["answer_question", "set_dispatch_paused", "resume_repository"]) assert.match(new NoAnswer(name, ANSWER_MS).message, /may have arrived/, name);
  for (const name of ["list_deliveries", "get_plan_items", "read_item"]) assert.doesNotMatch(new NoAnswer(name, ANSWER_MS).message, /may have arrived/, name);
});

test("a time-out is no bug of the mod, so it is not recorded", () => {
  const stack = "    at refresh (C:\\herdr-app\\mods\\backlog-queue\\main.js:100:7)\n";
  assert.equal(isBug(Object.assign(new TypeError("x"), { stack })), true);
  assert.equal(isBug(Object.assign(new NoAnswer("list_needs_you", ANSWER_MS), { stack })), false);
});

test("every mod that calls Backlog gives its client the view's sleep", () => {
  const made = fs.readdirSync(MODS)
    .map((mod) => [mod, path.join(MODS, mod, "main.js")])
    .filter(([, file]) => fs.existsSync(file))
    .flatMap(([mod, file]) => [...fs.readFileSync(file, "utf8").matchAll(/new BacklogClient\((.*)\);/g)].map((m) => [mod, m[1]]));
  assert.equal(made.length, 5);
  for (const [mod, args] of made) assert.ok(args.endsWith(", (ms) => cx.sleep(ms)"), `${mod}: ${args}`);
});
