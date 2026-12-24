// node --test findings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  EXCERPT_CAP, UNREAD, WHOLE_CAP, describe, excerptNote, excerptRange, excerptText, fileFacts, headline, isRedRun, mayHoldResult, ruleWords, sectionsOf, stateOf,
  unnamedNote,
} from "./findings.js";

const file = (path, size = 10, mtime = 0) => ({ path, size, mtime });
const trx = (rows, counters, outcome = "Failed") =>
  `\uFEFF<?xml version="1.0"?><TestRun id="a"><Results>${rows}</Results><ResultSummary outcome="${outcome}"><Counters ${counters} /></ResultSummary></TestRun>`;

test("a TRX file holds its counts and each failed test once, an Error or Timeout with its outcome", () => {
  const facts = fileFacts("tests/A.trx", trx(`
    <UnitTestResult testName="Ns.Fine" outcome="Passed" />
    <UnitTestResult outcome="Failed" testName="Ns.Rows(x: &quot;1&quot;)" />
    <UnitTestResult outcome="Failed" testName="Ns.Rows(x: &quot;1&quot;)" />
    <UnitTestResult testName="Ns.Crash &amp; burn" outcome="Error" />
    <UnitTestResult testName="Ns.Slow" outcome="Timeout" />`, 'total="4" passed="1" failed="1" error="1" timeout="1"'));
  assert.deepEqual(facts, { type: "tests", ok: false, total: 4, passed: 1, failed: 3, skipped: 0, names: ['Ns.Rows(x: "1")', "Ns.Crash & burn (Error)", "Ns.Slow (Timeout)"], more: 0 });
  assert.equal(fileFacts("a.trx", "<html/>").type, "unread");
});

test("failed names are capped and the rest counted", () => {
  const rows = Array.from({ length: 12 }, (_, i) => `<UnitTestResult testName="T${i}" outcome="Failed" />`).join("");
  const facts = fileFacts("a.trx", trx(rows, 'total="12" passed="0" failed="12"'));
  assert.equal(facts.names.length, 10);
  assert.equal(facts.more, 2);
});

test("a TRX run that failed as a whole is failed though no test did", () => {
  const facts = fileFacts("a.trx", trx("", 'total="3" passed="3" failed="0"'));
  assert.equal(facts.ok, false);
  assert.equal(describe("tests/Ns.UnitTests_net11.0_x64.trx", facts), "Ns.UnitTests: did not finish cleanly, 3 passed");
});

test("a TAP run holds its footer's counts and its failed tests; a TODO or SKIP is no failure", () => {
  const facts = fileFacts("run.tap", "TAP version 13\r\nok 1 - fine\r\nnot ok 2 - breaks\r\nnot ok 3 - later # TODO\r\nok 4 - off # SKIP\r\n1..4\r\n# tests 4\r\n# pass 1\r\n# fail 1\r\n# cancelled 0\r\n# skipped 1\r\n# todo 1\r\n");
  assert.deepEqual(facts, { type: "tests", ok: false, total: 4, passed: 1, failed: 1, skipped: 2, names: ["breaks"], more: 0 });
  const bare = fileFacts("run.tap", "1..2\nok 1 - a\nnot ok 2 - b\n");
  assert.deepEqual([bare.total, bare.passed, bare.failed], [2, 1, 1]);
});

test("a dotnet test log holds its last summary and the failed tests, not the assemblies", () => {
  const log = "failed Ns.A.One(x: 1) (10s 035ms)\n  boom\n  D:\\x\\A.dll (net11.0|x64) failed with 2 error(s) [+10/x2/?0] (16s 947ms)\nfailed (canceled) Ns.B.Two (3ms)\n\nTest run summary: Failed!\n  total: 12\n  failed: 2\n  succeeded: 9\n  skipped: 1\n  duration: 1s\n";
  assert.deepEqual(fileFacts("verify/test.log", log), { type: "tests", ok: false, total: 12, passed: 9, failed: 2, skipped: 1, names: ["Ns.A.One(x: 1)", "Ns.B.Two"], more: 0 });
  assert.equal(fileFacts("t.txt", "  total: 5\n  failed: 0\n  succeeded: 5\n  skipped: 0\nEXIT=2\n").ok, false, "a run that exits badly did not pass");
});

test("a file cut off before its result is unread and needs a look, never passed over", () => {
  const cut = ['<TestRun><Results><UnitTestResult testName="T" outcome="Failed"/>', ""];
  for (const text of cut) assert.equal(fileFacts("tests/a.trx", text).type, "unread");
  assert.equal(fileFacts("run.tap", "TAP version 13\n").type, "unread");
  for (const name of ["publish/abcdef1/manifest.json", "trace.json"]) assert.equal(fileFacts(name, '{"items":[').type, "unread", name);
  const facts = { "a/a.trx": fileFacts("a.trx", cut[0]), "a/b.trx": PASSED };
  assert.equal(headline(sectionsOf([file("a/a.trx"), file("a/b.trx")], (f) => facts[f.path]), false).text, "1 thing to check");
});

test("a TAP run killed before its plan is met did not pass", () => {
  assert.equal(fileFacts("r.tap", "ok 1 - a\n").ok, false);
  assert.equal(fileFacts("r.tap", "1..5\nok 1 - a\n").ok, false);
  assert.equal(fileFacts("r.tap", "1..1\nok 1 - a\n").ok, true);
  assert.equal(fileFacts("r.tap", "1..0 # skipped\n").ok, null);
});

test("one failure anywhere in a log counts, whatever follows it", () => {
  const run = (failed) => `  total: 5\n  failed: ${failed}\n  succeeded: ${5 - failed}\n  skipped: 0\n`;
  const two = fileFacts("t.log", run(1) + run(0));
  assert.deepEqual([two.ok, two.total, two.failed], [false, 10, 1]);
  assert.equal(fileFacts("t.log", `Test run summary: Failed!\n${run(0)}`).ok, false);
  assert.equal(fileFacts("t.log", `Test run summary: Passed!\n${run(0)}`).ok, true);
  assert.equal(fileFacts("t.log", "Test run summary: Zero tests ran\n").ok, false);
  assert.equal(fileFacts("b.log", "    1 Error(s)\n    0 Error(s)\n").ok, false);
  const broken = fileFacts("t.log", `a.cs(1,1): error CS1002: ; expected\nTest run summary: Passed!\n${run(0)}`);
  assert.deepEqual([broken.ok, broken.names], [false, ["a.cs(1,1): error CS1002: ; expected"]]);
  assert.equal(fileFacts("b.log", "x : error NU1101: no\nBuild succeeded.\n    0 Error(s)\n").ok, false);
  const vstest = fileFacts("t.log", "    0 Error(s)\nFailed!  - Failed:     1, Passed:     2, Skipped:     0, Total:     3, Duration: 1 s\n");
  assert.deepEqual([vstest.ok, vstest.total, vstest.failed], [false, 3, 1]);
});

test("a TRX preview says nothing failed only of a run that passed", () => {
  assert.equal(unnamedNote(PASSED), "Nothing in this file failed.");
  assert.match(unnamedNote({ ...PASSED, ok: false }), /failed without naming a test/);
  assert.match(unnamedNote({ ...PASSED, ok: null, total: 0 }), /No tests ran/);
  assert.match(unnamedNote(UNREAD), /could be read/);
});

test("a build log holds its errors, and a bare command its exit code", () => {
  assert.equal(fileFacts("b.log", "Build succeeded.\n    0 Warning(s)\n    0 Error(s)\nEXIT=0").ok, true);
  const bad = fileFacts("b.log", "x.cs(1,2): error CS0117: no\nx.cs(1,2): error CS0117: no\n");
  assert.deepEqual([bad.ok, bad.errors, bad.names.length], [false, 1, 1]);
  assert.deepEqual(fileFacts("restore.log", "Restored\nEXIT=1\n"), { type: "exit", ok: false, code: 1 });
  assert.equal(fileFacts("app.log", "hello"), null);
});

const row = (chapter, change, result, more = {}) => ({ chapter, change, result, proof: null, linked: ["unit"], flags: [], ...more });

test("a trace holds only the rules the change touched, the ones not shown to work first and why", () => {
  const facts = fileFacts("trace.json", JSON.stringify({
    base: { ref: "origin/main" }, depth: "skipped", rows: [
      row("a.md#one", null, "failed"), row("a.md#two", "text", "passed"), row("a.md#three", "test", null),
      row("a.md#four", "new", null, { linked: [] }), row("a.md#five", "new", "passed", { proof: "VACUOUS" }),
      row("a.md#six", "new", "passed", { flags: [{ flag: "stale run", severity: "error" }, { flag: "name drift", severity: "warning" }] }),
      row("a.md#seven", "new", "passed", { flags: [{ flag: "name drift", severity: "warning" }] }),
    ],
  }));
  assert.deepEqual([facts.ok, facts.changed, facts.open], [false, 6, 4]);
  assert.deepEqual(facts.rows.map((r) => r.why), ["its test was not run", "no test linked", "proof vacuous", "stale run", null, null]);
});

test("a trace compared with no base says nothing about the change, and never that it passed", () => {
  const facts = fileFacts("trace.json", JSON.stringify({ rows: [row("a.md#one", undefined, null)] }));
  assert.equal(facts.ok, null);
  assert.equal(stateOf("publish/abcdef1/trace.json", facts), "other");
});

test("a manifest fails on a failed claim or an unproven proof, not on a red run", () => {
  const manifest = (items) => fileFacts("manifest.json", JSON.stringify({ commit: "abc", items }));
  assert.equal(manifest([{ claim: "a", kind: "red-run", outcome: "failed" }, { claim: "b", kind: "test", outcome: "passed" }]).ok, true);
  assert.deepEqual(manifest([{ claim: "a", kind: "test", outcome: "failed" }]).names, ["a"]);
  assert.equal(manifest([{ claim: "a", kind: "proof", outcome: "failed", verdict: "MISWIRED" }]).ok, false);
  assert.equal(manifest([]).ok, null, "no claims is no pass");
});

test("a checks file holds what was not met; broken or other JSON holds no result", () => {
  assert.deepEqual(fileFacts("c.json", '{"failures":["spec x reads no result"]}'), { type: "checks", ok: false, failed: 1, names: ["spec x reads no result"], more: 0 });
  assert.deepEqual(fileFacts("c.json", '{"failures":[{"message":"no"},{"x":1}]}').names, ["no", '{"x":1}']);
  assert.equal(fileFacts("c.json", '{"failures":'), null);
  assert.equal(fileFacts("c.json", "null"), null);
  assert.equal(fileFacts("c.json", '{"rows":[]}'), null);
});

test("the reader runs on its own, and with the helper's other code fits Windows' command line", () => {
  const alone = new Function(`return (${fileFacts.toString()})`)();
  const text = trx('<UnitTestResult testName="T" outcome="Failed" />', 'total="1" passed="0" failed="1"');
  assert.deepEqual(alone("a.trx", text), fileFacts("a.trx", text));
  // Each quote and backslash may take a second character once quoted; 8,000 of paths ride along.
  const quoted = fileFacts.toString().replace(/["\\]/g, "xx").length;
  assert.ok(quoted + 8_000 + 6_000 < 32_767, `${quoted} characters`);
});

test("a red run is known by its folder or its name, whole words only", () => {
  for (const path of ["red/s1.trx", "publish/abcdef1/red/a.txt", "judge-proof/red-run.tap", "x/map-red.trx"]) assert.equal(isRedRun(path), true, path);
  for (const path of ["verify/red-banner.trx", "tests/Shared.trx", "verify/redesign.log", "verify/rendered.txt"]) assert.equal(isRedRun(path), false, path);
});

const FAILED = { type: "tests", ok: false, total: 110, passed: 96, failed: 14, skipped: 0, names: [], more: 0 };
const PASSED = { type: "tests", ok: true, total: 32424, passed: 32386, failed: 0, skipped: 38, names: [], more: 0 };

test("each file is described in plain words with its result", () => {
  assert.equal(describe("judge-proof/dotnet-test.txt", PASSED), "Test run: 32,386 passed, 38 skipped");
  assert.equal(describe("judge-proof/red-run.tap", FAILED), "Red test run: 14 of 110 failed");
  assert.equal(describe("tests/Backlog.Modules.Work.UnitTests_net11.0_x64.trx", PASSED), "Backlog.Modules.Work.UnitTests: 32,386 passed, 38 skipped");
  assert.equal(describe("tests/merged/merged-2037dfb0.trx", FAILED), "All tests together: 14 of 110 failed");
  assert.equal(describe("x/trace.json", { type: "trace", based: true, changed: 1, open: 1 }), "Changed rules: 1 of 1 not shown to work");
  assert.equal(describe("judge-proof/review.md", null), "Review notes");
  assert.equal(describe("verify/01.png", null), "Screenshot");
  assert.equal(describe("a.trx", UNREAD), "Result could not be read");
});

test("what needs a look comes first; a red run is apart from it; an earlier run and a published copy are archived", () => {
  const facts = {
    "judge-proof/red-run.tap": FAILED, "tests/A.trx": FAILED, "tests/B.trx": PASSED, "tests/C.trx": UNREAD,
    "publish/aaaaaaa/tests/Z.trx": FAILED, "publish/bbbbbbb/tests/A.trx": FAILED,
    "publish/bbbbbbb/trace.json": { type: "trace", ok: false },
  };
  const files = [
    file("publish/aaaaaaa/tests/Z.trx", 5, 1), file("publish/bbbbbbb/tests/A.trx", 7, 9), file("publish/bbbbbbb/trace.json", 6, 9),
    file("tests/C.trx", 3), file("tests/B.trx", 8), file("tests/A.trx", 7), file("judge-proof/red-run.tap"), file("judge-proof/review.md"), file("verify/1.png"),
  ];
  const sections = sectionsOf(files, (f) => facts[f.path] ?? null);
  assert.deepEqual(sections.map((s) => [s.key, s.files.map((f) => f.path)]), [
    ["check", ["tests/A.trx", "publish/bbbbbbb/trace.json", "tests/C.trx"]],
    ["look", ["verify/1.png"]],
    ["expected", ["judge-proof/red-run.tap"]],
    ["passed", ["tests/B.trx"]],
    ["other", ["judge-proof/review.md"]],
    ["archive", ["publish/bbbbbbb/tests/A.trx", "publish/aaaaaaa/tests/Z.trx"]],
  ]);
  assert.equal(sections.at(-1).folded, true);
  assert.equal(headline(sections, false).text, "3 things to check");
});

test("an evidence branch's one run is the latest run", () => {
  assert.deepEqual(sectionsOf([file("33b3a9780/tests/A.trx")], () => FAILED).map((s) => s.key), ["check"]);
});

test("a long section starts folded, but never the first", () => {
  const files = Array.from({ length: 7 }, (_, i) => file(`tests/${i}.trx`));
  assert.equal(sectionsOf(files, () => FAILED)[0].folded, false);
  assert.equal(sectionsOf(files, () => PASSED)[0].folded, false, "a clean run opens on what passed");
  assert.equal(sectionsOf([...files, file("verify/1.png")], () => PASSED)[1].folded, true);
});

test("the headline never says nothing failed while results are unread or there are none", () => {
  const passed = sectionsOf([file("tests/A.trx")], () => PASSED);
  assert.equal(headline(passed, true).text, "Reading the results…");
  assert.equal(headline(passed, false).text, "Nothing failed.");
  assert.deepEqual(headline(passed, false, true), { tone: "none", text: "Nothing failed in the files listed, but not all are." });
  assert.equal(headline(sectionsOf([file("a/1.png")], () => null), false, true).text, "No results in the files listed, but not all are. 1 picture to look at.");
  assert.equal(headline(sectionsOf([file("a/notes.md")], () => null), false).text, "No results to check, only files to read.");
  assert.equal(headline(sectionsOf([file("a/1.png")], () => null), false).text, "1 picture to look at.");
});

test("a large log shows its end and any other large text its beginning, and says how much", () => {
  assert.deepEqual(excerptRange("a.log", WHOLE_CAP), { start: 0, length: WHOLE_CAP, shown: "all" });
  assert.deepEqual(excerptRange("dotnet-test.txt", 867_992), { start: 867_992 - EXCERPT_CAP, length: EXCERPT_CAP, shown: "end" });
  assert.deepEqual(excerptRange("trace.md", 284_346), { start: 0, length: EXCERPT_CAP, shown: "start" });
  assert.equal(excerptNote("dotnet-test.txt", 867_992), "Showing the last 64 KB of 848 KB. Open shows all of it.");
  assert.equal(excerptNote("a.log", 100), null);
});

test("a part drops the line it was cut through, and terminal codes", () => {
  assert.equal(excerptText("alf\nwhole\nlast", "end"), "whole\nlast");
  assert.equal(excerptText("first\nhal", "start"), "first");
  assert.equal(excerptText("one line", "start"), "one line");
  assert.equal(excerptText("\x1b[31mred\x1b[0m \x1b]8;id=1;file:///x\x1b\\link\x1b]8;;\x1b\\", "all"), "red link");
});

test("a rule's address reads as words", () => {
  assert.equal(ruleWords(".devbook/domain/work/requirements.plan.md#requirement-a-head-shows-its-hours"), "A head shows its hours");
  assert.equal(ruleWords(""), "");
});

test("only a kind that can hold a result is read for one", () => {
  assert.equal(mayHoldResult("tests/A.trx"), true);
  assert.equal(mayHoldResult("verify/1.png"), false);
});

// main.js needs herdr, so the helper's source is taken from its text and run as herdr runs it.
test("the helper's operations answer from real files", async () => {
  const { execFileSync } = await import("node:child_process");
  const os = await import("node:os");
  const path = await import("node:path");
  const { listedName } = await import("./evidence.js");
  const main = fs.readFileSync(new URL("./main.js", import.meta.url), "utf8");
  const helper = new Function("fileFacts", "listedName", `${/const HELPER = \[[\s\S]*?\]\.join\(""\);/.exec(main)[0]} return HELPER;`)(fileFacts, listedName);
  assert.ok(helper.replace(/["\\]/g, "xx").length + 8_000 + 500 < 32_767, "the command line fits Windows");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "evidence-"));
  try {
    fs.writeFileSync(path.join(root, "a.log"), "one\ntwo\nEXIT=1\n");
    fs.writeFileSync(path.join(root, "n.log"), "nothing");
    const run = (...args) => JSON.parse(execFileSync(process.execPath, ["-e", helper, ...args.map(String)], { encoding: "utf8", cwd: root }));
    assert.deepEqual(run("facts", root, "a.log", "n.log", "gone.log"), [{ type: "exit", ok: false, code: 1 }, null, false]);
    fs.writeFileSync(path.join(root, "u.log"), Buffer.from("\uFEFFhi\r\nEXIT=3\r\n", "utf16le"));
    assert.equal(run("facts", root, "u.log")[0].code, 3, "a UTF-16 log");
    assert.equal(run("part", path.join(root, "u.log"), 0, 100), "hi\r\nEXIT=3\r\n");
    assert.equal(run("part", path.join(root, "u.log"), 3, 4), "hi", "a part starts on a whole character");
    fs.mkdirSync(path.join(root, "x/y"), { recursive: true });
    fs.writeFileSync(path.join(root, "x/y/z.log"), "deep");
    assert.equal(run("list", root, 100, 1).more, true, "a folder too deep to list is said");
    assert.equal(run("list", root, 100, 2).more, false);
    assert.equal(run("part", path.join(root, "a.log"), 4, 3), "two");
    const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root, stdio: "pipe" });
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "x");
    assert.deepEqual(run("factsblob", root, "HEAD", "a.log", "gone.log"), [{ type: "exit", ok: false, code: 1 }, false]);
    assert.equal(run("partblob", root, "HEAD:a.log", 4, 3), "two");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
