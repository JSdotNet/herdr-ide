// The questions the scout cannot always answer: which candidates wait, the request that takes their
// place, how it closes, and when it suggests to stop collecting data.
//   node --test plugins/herdr-ide/tests/scout-insight.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { withOpened } from "../mods/backlog-area/usage-counting.js";
import { ANSWER_DAYS, QUESTIONS, TOOL_PANES, countedFrom, insightState, questionsFor, stateKey, withInsight } from "../skills/scout/assets/decide.mjs";
import { answer, close, requestNow, returns, save, unanswered } from "../skills/scout/assets/memory.mjs";
import { briefText } from "../skills/scout/assets/shape.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(ROOT, "skills", "scout", "assets", "scout.mjs");
const NOW = Date.UTC(2026, 11, 29, 12);
const ago = (days, now = NOW) => new Date(now - days * 86_400_000).toISOString();
const PANES = questionsFor("JSdotNet/herdr-ide");
const [PANE] = PANES;
const folder = (name, over = {}) => ({ key: `folder:${name}`, kind: "folder", subject: name, occurrences: 4, latest: ago(1), evidence: {}, ...over });
const DELIVERY = folder("plugins/herdr-ide/mods/backlog-delivery");
const SRC = folder("src");
// Counts of `days` days, the newest today.
const counts = (days, { on = true, tab = "plan", from = 0 } = {}) => countedFrom(
  Array.from({ length: days }, (_, i) => ({ day: ago(i + from).slice(0, 10), text: withOpened(null, tab) })), { from: ago(90).slice(0, 10), on },
);
const judge = (candidates, counted, suggestions = [], more = {}) => withInsight(candidates, { questions: PANES, counted: { "tool-panes": counted }, suggestions, now: NOW, ...more });
const stored = (key, over = {}) => ({ n: 1, key, title: "t", evidence: "e", occurrences: 1, latest: ago(1), status: "open", at: ago(1), made: ago(1), ...over });
const keys = (list) => list.map((c) => c.key);

// --- the list ------------------------------------------------------------------------------------

test("the panes are the layout's own, each under the mod that fills it", () => {
  const find = (node, id) => (node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean));
  const layouts = fs.readdirSync(path.join(ROOT, "layouts")).map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, "layouts", f), "utf8"))).map((l) => find(l, "tool-tabs")).filter(Boolean);
  assert.ok(layouts.length > 0);
  for (const { children } of layouts) {
    const mods = {};
    for (const tab of children) (mods[tab.content.mod] ??= []).push(tab.id);
    assert.deepEqual(mods, TOOL_PANES);
  }
});

test("each question names its source, what it decides, and a switch or a feature", () => {
  for (const q of QUESTIONS) {
    for (const text of [q.id, q.question, q.decides, q.decision, q.source.leastData, q.source.neverRecorded]) assert.ok(text);
    assert.equal(Boolean(q.source.switch) !== Boolean(q.feature), true);
  }
  assert.equal(PANE.id, "tool-panes");
  assert.deepEqual(questionsFor("o/app"), []);
});

// --- waiting -------------------------------------------------------------------------------------

test("a candidate about a tool pane's mod waits until 7 days hold counts; every other goes on", () => {
  assert.equal(ANSWER_DAYS, 7);
  const deeper = folder("plugins/herdr-ide/mods/backlog-changes/lib");
  const others = [SRC, folder("plugins/herdr-ide/mods"), folder("plugins/herdr-ide/mods/backlog-queue"), folder("plugins/herdr-ide/mods/backlog-changes-more"), { ...SRC, key: "tool:Bash", kind: "tool" }];
  for (const counted of [null, counts(0, { on: false }), counts(6)]) {
    const out = judge([DELIVERY, deeper, ...others], counted);
    assert.deepEqual(keys(out.candidates), keys(others));
    assert.deepEqual(out.waiting, [DELIVERY.key, deeper.key]);
    assert.deepEqual(keys(out.requests), ["insight:tool-panes"]);
  }
  const out = judge([DELIVERY, ...others], counts(7));
  assert.deepEqual([keys(out.candidates), out.waiting, out.requests], [keys([DELIVERY, ...others]), [], []]);
  assert.deepEqual(out.candidates[0].use, { days: 7, opened: { plan: 7, delivery: 0 } });
  assert.equal(out.candidates[1].use, undefined);
});

test("without a candidate that waits there is no request, and another repository has no question", () => {
  assert.deepEqual(judge([SRC], null).requests, []);
  const out = withInsight([DELIVERY], { questions: questionsFor("o/app"), counted: {}, suggestions: [], now: NOW });
  assert.deepEqual([keys(out.candidates), out.waiting, out.requests], [[DELIVERY.key], [], []]);
});

test("only days that hold a count, of the last 90 and of a version it knows, are counted", () => {
  const files = [
    ...[1, 2].map((d) => ({ day: ago(d).slice(0, 10), text: withOpened(null, "changes") })), { day: ago(3).slice(0, 10), text: "{" }, { day: ago(4).slice(0, 10), text: null },
    { day: ago(5).slice(0, 10), text: '{"version":2,"toolTabs":{"changes":9}}' }, { day: ago(6).slice(0, 10), text: '{"version":1,"toolTabs":{"changes":0,"plan":"3"}}' },
    { day: ago(200).slice(0, 10), text: withOpened(null, "changes") },
  ];
  const { days, first, last, opened } = countedFrom(files, { from: ago(90).slice(0, 10), on: true });
  assert.deepEqual([days, first, last, opened.changes, opened.factory], [2, ago(2).slice(0, 10), ago(1).slice(0, 10), 2, 0]);
});

// --- the request ---------------------------------------------------------------------------------

test("a request names the question, the decision, the least data and what is never recorded", () => {
  const [{ kind, subject, occurrences, latest, evidence }] = judge([DELIVERY], null).requests;
  assert.deepEqual([kind, subject, occurrences, latest], ["insight", PANE.question, 1, DELIVERY.latest]);
  assert.deepEqual([evidence.question, evidence.decision, evidence.leastData, evidence.neverRecorded, evidence.waiting], [PANE.question, PANE.decision, PANE.source.leastData, PANE.source.neverRecorded, [DELIVERY.key]]);
});

test("where a switch collects the data the request names it and proposes no feature", () => {
  const off = judge([DELIVERY], counts(3, { on: false })).requests[0].evidence;
  assert.match(off.switch.name, /Count opened tool panes/);
  assert.deepEqual([off.switch.on, off.days, off.needed, "feature" in off], [false, 3, 7, false]);
  assert.equal(judge([DELIVERY], counts(3)).requests[0].evidence.switch.on, true);
  // The label the person looks for.
  assert.match(fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "sources-tab.js"), "utf8"), /"Count opened tool panes"/);
});

const NOTHING_COLLECTS = { ...PANE, id: "searches", decides: "tool", tabsOf: () => [], source: { leastData: "a count", neverRecorded: "text" }, feature: "Count searches per day" };

test("where nothing collects the data the request proposes the smallest feature", () => {
  const { requests } = withInsight([{ ...SRC, key: "tool:Bash" }], { questions: [NOTHING_COLLECTS], counted: {}, suggestions: [], now: NOW });
  assert.deepEqual([requests[0].evidence.feature, "switch" in requests[0].evidence], ["Count searches per day", false]);
});

const REQUEST = { key: "insight:tool-panes", title: PANE.question, evidence: "1 suggestion waits", occurrences: 1, latest: ago(1) };

test("one request is open at a time, and one being shaped is still open", () => {
  for (const status of ["open", "shaping"]) {
    const other = stored("insight:searches", { status });
    assert.deepEqual(judge([DELIVERY], null, [other]).requests, []);
    assert.throws(() => save([other], [REQUEST], ago(0)), /Request 1 for insight is still open/);
  }
  for (const status of ["later", "dropped", "answered"]) {
    const other = stored("insight:searches", { status });
    assert.equal(judge([DELIVERY], null, [other]).requests.length, 1);
    assert.equal(save([other], [REQUEST], ago(0)).saved[0].result, "new");
  }
});

test("a round makes one request, the first question's that was not put off or dropped", () => {
  const { requests } = withInsight([DELIVERY, { ...SRC, key: "tool:Bash" }], { questions: [PANE, NOTHING_COLLECTS], counted: {}, suggestions: [], now: NOW });
  assert.deepEqual(keys(requests), ["insight:tool-panes", "insight:searches"]);
  assert.deepEqual(keys(requestNow(requests, [])), ["insight:tool-panes"]);
  assert.deepEqual(keys(requestNow(requests, [stored("insight:tool-panes", { status: "dropped" })])), ["insight:searches"]);
});

test("a request has a number and takes the answers of a suggestion", () => {
  const { suggestions, saved } = save([stored("folder:src")], [REQUEST], ago(0));
  assert.deepEqual([saved[0].n, saved[0].result], [2, "new"]);
  const again = (status) => unanswered(judge([DELIVERY], null, suggestions).requests, answer(suggestions, 2, status, "", ago(0)));
  assert.deepEqual([again("dropped"), again("later")], [[], []]);
  const newer = judge([{ ...DELIVERY, latest: ago(-1) }], null).requests;
  assert.equal(unanswered(newer, answer(suggestions, 2, "later", "", ago(0))).length, 1);
  assert.throws(() => save([], [{ ...REQUEST, key: "insight:else" }], ago(0)), /no question/);
});

test("the brief of a request holds its four parts, and proposes no feature beside a switch", () => {
  const brief = briefText("JSdotNet/herdr-ide", stored("insight:tool-panes"), ago(0));
  for (const part of [PANE.question, PANE.decision, PANE.source.leastData, PANE.source.neverRecorded, PANE.source.switch, "Propose no feature"]) assert.ok(brief.includes(part), part);
  assert.doesNotMatch(brief, /The cause|still happens/);
  assert.doesNotMatch(briefText("o/app", stored("folder:src"), ago(0)), /cannot answer/);
});

// --- once the data is there ----------------------------------------------------------------------

test("once the data is there the request is answered and the candidate that waited is back", () => {
  for (const status of ["open", "later", "shaping"]) {
    const held = [stored("insight:tool-panes", { status, n: 3, session: "s" })];
    const out = judge([DELIVERY], counts(7), held);
    assert.deepEqual([out.answered, keys(out.candidates), out.waiting], [[3], [DELIVERY.key], []]);
    const { suggestions, closed } = close(held, PANES, ago(0));
    assert.deepEqual([closed, suggestions[0].status, suggestions[0].session], [[3], "answered", "s"]);
    assert.deepEqual(judge([DELIVERY], counts(7), suggestions).answered, []);
  }
  const dropped = [stored("insight:tool-panes", { status: "dropped" })];
  assert.deepEqual([judge([DELIVERY], counts(7), dropped).answered, close(dropped, PANES, ago(0)).suggestions], [[], dropped]);
  assert.deepEqual(judge([DELIVERY], counts(6), [stored("insight:tool-panes")]).answered, []);
});

test("an answered request comes back under its number when the data is gone", () => {
  const held = [stored("insight:tool-panes", { status: "answered" })];
  assert.equal(returns(held[0], REQUEST), true);
  assert.equal(unanswered(judge([DELIVERY], counts(0), held).requests, held).length, 1);
  assert.deepEqual(save(held, [REQUEST], ago(0)).saved.map((s) => [s.n, s.result, s.returned.from]), [[1, "returned", "answered"]]);
});

// --- data that supports nothing ------------------------------------------------------------------

const stops = (counted, suggestions = [], candidates = []) => judge(candidates, counted, suggestions).stops;

test("30 days of data without a suggestion lead to one suggestion to stop collecting it", () => {
  assert.deepEqual(stops(counts(29)), []);
  const [stop] = stops(counts(31));
  assert.deepEqual([stop.key, stop.kind, stop.evidence.days, stop.evidence.switch], ["data:tool-panes", "data", 31, PANE.source.switch]);
  assert.deepEqual(stops(counts(31, { on: false })), []);
  assert.deepEqual(stops(counts(31), [], [DELIVERY]), []);
  assert.deepEqual(stops(counts(6, { from: 40 })), []);
});

test("a suggestion the data decided starts the 30 days again, whatever was answered to it later", () => {
  assert.deepEqual(stops(counts(60), [stored(DELIVERY.key, { made: ago(20) })]), []);
  assert.equal(stops(counts(60), [stored(DELIVERY.key, { made: ago(31), at: ago(2) })]).length, 1);
  assert.equal(stops(counts(60), [stored("folder:src")]).length, 1);
  const { suggestions } = save([], [{ ...REQUEST, key: DELIVERY.key }], ago(9));
  assert.equal(answer(suggestions, 1, "dropped", "", ago(2))[0].made, ago(9));
});

test("the suggestion to stop is made once: later for 30 days, drop for good", () => {
  const { key, occurrences, latest } = stops(counts(60, { from: 31 }))[0];
  const at = (status, days) => [stored(key, { status, occurrences, latest, at: ago(days) })];
  const back = (held) => unanswered(stops(counts(60), held), held).length;
  assert.deepEqual([back(at("open", 40)), back(at("later", 29)), back(at("later", 31)), back(at("dropped", 80))], [0, 0, 1, 0]);
});

test("the state changes when an answer or a switch does, and not with the counts", () => {
  const none = { issues: [], pullRequests: [], runs: [], lastFailure: "", prompts: [], errors: null };
  const state = (counted) => stateKey({ ...none, insight: insightState({ questions: PANES, counted: { "tool-panes": counted }, suggestions: [], now: NOW }) });
  const all = [counts(0, { on: false }), counts(0), counts(7), counts(31)].map(state);
  assert.equal(new Set(all).size, 4);
  const put = (days) => insightState({ questions: PANES, counted: { "tool-panes": counts(60) }, suggestions: [stored("data:tool-panes", { status: "later", at: ago(days) })], now: NOW });
  assert.deepEqual(put(1), put(29));
  assert.notDeepEqual(put(29), put(31));
  assert.equal(state(counts(6)), state(counts(1)));
  assert.equal(state(counts(8)), state(counts(9, { tab: "changes" })));
});

// --- through the script --------------------------------------------------------------------------

test("close looks at the counts itself, and closes nothing before they are there", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "scout-insight-"));
  try {
    const put = (file, value) => {
      fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
      fs.writeFileSync(path.join(home, file), typeof value === "string" ? value : JSON.stringify(value));
    };
    const memory = "backlog/scout/JSdotNet__herdr-ide.json";
    put(memory, { version: 1, repository: "JSdotNet/herdr-ide", suggestions: [stored("insight:tool-panes", { n: 5 })] });
    const run = (...args) => {
      const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env: { ...process.env, HERDR_APP_HOME: home } });
      return r.status === 0 ? JSON.parse(r.stdout) : r.stderr;
    };
    const day = (n) => put(`herdr-ide/usage/${ago(n, Date.now()).slice(0, 10)}.json`, withOpened(null, "changes"));
    for (let n = 1; n <= 6; n++) day(n);
    const before = fs.readFileSync(path.join(home, memory), "utf8");
    assert.deepEqual(run("close", "JSdotNet/herdr-ide").closed, []);
    assert.equal(fs.readFileSync(path.join(home, memory), "utf8"), before);
    day(7);
    assert.deepEqual(run("close", "JSdotNet/herdr-ide").closed, [5]);
    assert.equal(run("list", "JSdotNet/herdr-ide").suggestions[0].status, "answered");
    assert.deepEqual(run("close", "JSdotNet/herdr-ide").closed, []);
    assert.deepEqual(run("close", "o/app").closed, []);
    assert.match(run("close", "JSdotNet/herdr-ide", "5"), /^Usage/);
    assert.match(run("close", "nonsense"), /no owner\/name/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the skill asks for no feature beside a switch, and closes what was answered", () => {
  const insight = /## Insight\n([\s\S]*?)\n## /.exec(fs.readFileSync(path.join(ROOT, "skills", "scout", "SKILL.md"), "utf8").replaceAll("\r\n", "\n"))[1];
  for (const words of [/Never recorded:/, /propose no feature/, /Reply: shape 5/, /Run `close <owner\/name>`/]) assert.match(insight, words);
});
