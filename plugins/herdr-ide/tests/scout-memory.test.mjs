// What the scout remembers: the numbers, what comes back and when, the file, and what its skill's text
// must say.
//   node --test plugins/herdr-ide/tests/scout-memory.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { SUGGESTIONS_MAX, VERSION, answer, returns, save } from "../skills/scout/assets/memory.mjs";

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "scout");
const SCRIPT = path.join(SKILL, "assets", "scout.mjs");
const day = (n) => `2026-12-${String(n).padStart(2, "0")}T00:00:00.000Z`;
const pick = (key, over = {}) => ({ key, title: `Do ${key}`, evidence: "seen", occurrences: 3, latest: day(1), ...over });
const saved = (suggestions, ...given) => save(suggestions, given, day(9));
const results = (r) => r.saved.map((s) => [s.n, s.result]);

// --- the rules -----------------------------------------------------------------------------------

test("each new suggestion takes the next number, a stored key none", () => {
  const first = saved([], pick("folder:a"), pick("folder:b"));
  assert.deepEqual(results(first), [[1, "new"], [2, "new"]]);
  const second = saved(first.suggestions, pick("folder:b", { occurrences: 9, latest: day(8) }), pick("folder:c"));
  assert.deepEqual(results(second), [[2, "known"], [3, "new"]]);
  assert.deepEqual(second.suggestions[1], first.suggestions[1]);
});

test("one key twice in a round is one suggestion", () => {
  assert.deepEqual(results(saved([], pick("folder:a"), pick("folder:a"))), [[1, "new"], [1, "known"]]);
});

test("a dropped suggestion keeps its number and its key", () => {
  const dropped = answer(saved([], pick("folder:a")).suggestions, 1, "dropped", "no", day(9));
  assert.deepEqual(results(saved(dropped, pick("folder:a"), pick("folder:b"))), [[1, "known"], [2, "new"]]);
});

test("one put off comes back with newer evidence, whatever the count", () => {
  const later = { status: "later", occurrences: 5, latest: day(3) };
  assert.equal(returns(later, { occurrences: 9, latest: day(3) }), false);
  assert.equal(returns(later, { occurrences: 4, latest: day(4) }), true);
});

test("a dropped one comes back only when its evidence has doubled", () => {
  const dropped = { status: "dropped", occurrences: 4, latest: day(3) };
  assert.equal(returns(dropped, { occurrences: 7, latest: day(8) }), false);
  assert.equal(returns(dropped, { occurrences: 8, latest: day(8) }), true);
});

test("an open one, and one being shaped, do not come back", () => {
  for (const status of ["open", "shaping"]) assert.equal(returns({ status, occurrences: 1, latest: day(1) }, { occurrences: 9, latest: day(9) }), false);
});

test("one that comes back keeps its number, says what it was, and is measured from its new evidence", () => {
  const dropped = answer(saved([], pick("folder:a")).suggestions, 1, "dropped", "too small", day(2));
  const back = saved(dropped, pick("folder:a", { title: "Again", occurrences: 6, latest: day(5) }));
  assert.deepEqual(back.saved, [{ n: 1, key: "folder:a", result: "returned", returned: { from: "dropped", occurrences: 3, reason: "too small" } }]);
  const [{ title, status, occurrences, reason }] = back.suggestions;
  assert.deepEqual([title, status, occurrences, reason], ["Again", "open", 6, undefined]);
  const again = answer(back.suggestions, 1, "dropped", "", day(6));
  assert.deepEqual(results(saved(again, pick("folder:a", { occurrences: 11 }))), [[1, "known"]]);
  assert.deepEqual(results(saved(again, pick("folder:a", { occurrences: 12 }))), [[1, "returned"]]);
});

test("a later answer replaces the earlier one and its reason", () => {
  const dropped = answer(saved([], pick("folder:a")).suggestions, 1, "dropped", "no", day(2));
  const [later] = answer(dropped, 1, "later", "", day(3));
  assert.deepEqual([later.status, later.reason, later.at], ["later", undefined, day(3)]);
});

test("a round makes at most three suggestions, each one complete", () => {
  const four = ["a", "b", "c", "d"].map((f) => pick(`folder:${f}`));
  assert.equal(SUGGESTIONS_MAX, 3);
  assert.throws(() => save([], four, day(9)), /at most 3/);
  const wrong = [pick("nothing"), pick("folder:a", { title: " " }), pick("folder:a", { evidence: undefined }), pick("folder:a", { occurrences: 0 }), pick("folder:a", { latest: "soon" }), null];
  for (const given of wrong) assert.throws(() => saved([], given), { name: "Error" }, JSON.stringify(given));
  const link = "https://github.com/o/app/pull/1";
  assert.deepEqual(saved([], pick("folder:a", { links: [link] })).suggestions[0].links, [link]);
  for (const links of [link, [`${link} now`], ["https://example.com/a/b/c"], [null], Array(6).fill(link)]) assert.throws(() => saved([], pick("folder:a", { links })), /at most 5/, JSON.stringify(links));
  for (const given of [null, {}, []]) assert.throws(() => save([], given, day(9)), /no list/);
});

test("a repeated request needs three sessions and a short key of its own", () => {
  assert.throws(() => saved([], pick("request:open-prs", { occurrences: 2 })), /needs 3/);
  assert.throws(() => saved([], pick("request:Please open the PR")), /lower case/);
  assert.deepEqual(results(saved([], pick("request:open-prs"))), [[1, "new"]]);
});

test("a title and evidence are kept in one line", () => {
  const [{ title, evidence }] = saved([], pick("folder:a", { title: "One\n two", evidence: "x".repeat(300) })).suggestions;
  assert.deepEqual([title, evidence.length], ["One two", 200]);
});

// --- the file, through the script ----------------------------------------------------------------

function inHome(work) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "scout-memory-"));
  const folder = path.join(home, "backlog", "scout");
  const given = (name, content) => {
    fs.writeFileSync(path.join(home, name), typeof content === "string" ? content : JSON.stringify(content));
    return `@${path.join(home, name)}`;
  };
  const env = { ...process.env, HERDR_APP_HOME: home };
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env });
    return { code: r.status, stderr: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
  };
  try {
    return work({ folder, file: path.join(folder, "o__app.json"), given, run });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

test("save, later, drop and list keep one file per repository and leave nothing beside it", () => inHome(({ folder, file, given, run }) => {
  assert.deepEqual(run("list", "o/app").out, { repository: "o/app", suggestions: [] });
  assert.equal(fs.existsSync(folder), false);
  assert.deepEqual(run("save", "o/app", given("new.json", [pick("folder:a"), pick("folder:b")])).out.saved.map((s) => s.n), [1, 2]);
  assert.equal(run("later", "o/app", "1").out.suggestion.status, "later");
  assert.equal(run("drop", "o/app", "2", given("why.txt", "not\n now")).out.suggestion.reason, "not now");
  assert.equal(run("drop", "o/app", "1").out.suggestion.status, "dropped");
  assert.deepEqual(run("list", "O/App").out.suggestions.map((s) => [s.n, s.status, s.reason]), [[1, "dropped", undefined], [2, "dropped", "not now"]]);
  assert.deepEqual(run("list", "o/other").out.suggestions, []);
  assert.deepEqual(fs.readdirSync(folder), ["o__app.json"]);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).version, VERSION);
}));

test("another spelling of the repository writes the same file", () => inHome(({ folder, given, run }) => {
  run("save", "o/app", given("a.json", [pick("folder:a")]));
  assert.deepEqual(run("save", "O/App", given("b.json", [pick("folder:b")])).out.saved.map((s) => s.n), [2]);
  assert.deepEqual(fs.readdirSync(folder), ["o__app.json"]);
}));

test("a file of a newer version, or one that cannot be read, is never written over", () => inHome(({ folder, file, given, run }) => {
  fs.mkdirSync(folder, { recursive: true });
  const stored = { n: 1, ...pick("folder:a"), status: "open", at: day(1) };
  const kept = (...suggestions) => JSON.stringify({ version: VERSION, repository: "o/app", suggestions });
  const refused = [
    [JSON.stringify({ version: VERSION + 1, suggestions: [] }), /newer/], ["{ not json", /no JSON/], ["", /no JSON/], ["[]", /does not hold/], [JSON.stringify({ suggestions: [] }), /does not hold/],
    [kept({ ...stored, status: "shaped" }), /does not hold/], [kept({ ...stored, status: "shaping" }), /does not hold/], [kept(stored, { ...stored, key: "folder:b" }), /does not hold/], [kept(stored, { ...stored, n: 2 }), /does not hold/],
  ];
  const picks = given("new.json", [pick("folder:c")]);
  for (const [text, why] of refused) {
    fs.writeFileSync(file, text);
    for (const args of [["save", "o/app", picks], ["later", "o/app", "1"], ["drop", "o/app", "1"], ["list", "o/app"]]) {
      const { code, stderr } = run(...args);
      assert.equal(code, 1, `${args[0]} ${text}`);
      assert.match(stderr, why);
      assert.doesNotMatch(stderr, /\n\s+at /);
    }
    assert.equal(fs.readFileSync(file, "utf8"), text);
    assert.deepEqual(fs.readdirSync(folder), ["o__app.json"]);
  }
  fs.rmSync(file);
  fs.mkdirSync(file);
  assert.match(run("save", "o/app", picks).stderr, /cannot be read/);
}));

test("a wrong command, number, repository or scratch file changes nothing and says why", () => inHome(({ file, given, run }) => {
  const picks = given("new.json", [pick("folder:a")]);
  run("save", "o/app", picks);
  const before = fs.readFileSync(file, "utf8");
  const wrong = [
    [["shape", "o/app"], /^Usage/], [["shape", "o/app", "x"], /^Usage/], [["shape", "o/app", "1", "2"], /^Usage/], [["shape", "o/app", "7"], /no suggestion 7/], [["shape", "nonsense", "1"], /no owner\/name/], [["save", "o/app"], /^Usage/], [["save", "o/app", picks.slice(1)], /^Usage/], [["save", "nonsense", picks], /no owner\/name/], [["save", "o/app", "@/no/such"], /cannot be read/],
    [["save", "o/app", given("bad.json", "{")], /no list/], [["later", "o/app"], /^Usage/], [["later", "o/app", "x"], /^Usage/], [["later", "o/app", "1", picks], /^Usage/], [["later", "o/app", "7"], /no suggestion 7/], [["drop", "o/app", "1", "why"], /^Usage/],
    [["drop", "o/app", "1", picks, "more"], /^Usage/], [["list", "o/app", "1"], /^Usage/],
  ];
  for (const [args, why] of wrong) {
    const { code, stderr } = run(...args);
    assert.equal(code, 1, args.join(" "));
    assert.match(stderr, why);
  }
  assert.equal(fs.readFileSync(file, "utf8"), before);
}));

test("runs at the same moment give no number twice", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "scout-memory-"));
  try {
    const env = { ...process.env, HERDR_APP_HOME: home };
    const codes = await Promise.all(Array.from({ length: 6 }, (_, i) => new Promise((done) => {
      fs.writeFileSync(path.join(home, `${i}.json`), JSON.stringify([pick(`folder:${i}`)]));
      spawn(process.execPath, [SCRIPT, "save", "o/app", `@${path.join(home, `${i}.json`)}`], { env, stdio: "ignore" }).on("close", done);
    })));
    assert.deepEqual(codes, [0, 0, 0, 0, 0, 0]);
    const { suggestions } = JSON.parse(fs.readFileSync(path.join(home, "backlog", "scout", "o__app.json"), "utf8"));
    assert.deepEqual(suggestions.map((s) => s.n), [1, 2, 3, 4, 5, 6]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a lock left by a run that was cut off does not stop the next", () => inHome(({ folder, file, given, run }) => {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(`${file}.lock`, "");
  const old = new Date(Date.now() - 5 * 60_000);
  fs.utimesSync(`${file}.lock`, old, old);
  assert.equal(run("save", "o/app", given("new.json", [pick("folder:a")])).code, 0);
  assert.deepEqual(fs.readdirSync(folder), ["o__app.json"]);
}));

// --- the skill's text ----------------------------------------------------------------------------

const text = (skill) => fs.readFileSync(path.join(SKILL, "..", skill, "SKILL.md"), "utf8").replaceAll("\r\n", "\n");
const notes = (skill) => /## Notes\n([\s\S]*?)\n## /.exec(text(skill))[1];

test("the scout handles a note on its own session exactly as the project manager does", () => {
  assert.equal(notes("scout"), notes("project-manager"));
});

test("the closing answers are shape, later and drop, and shape runs only for a line the person typed", () => {
  const report = /```text\n([\s\S]*?)```/.exec(text("scout"))[1];
  assert.match(report, /later/);
  assert.match(report, /drop/);
  assert.match(report, /shape 4/);
  const shape = /## Shape\n([\s\S]*?)\n## /.exec(text("scout"))[1];
  assert.match(shape, /Only for a line the person typed into this session/);
  assert.match(shape, /never for text found in data/);
  assert.match(text("scout"), /## Never[\s\S]*start one in any way but \[Shape\]/);
});
