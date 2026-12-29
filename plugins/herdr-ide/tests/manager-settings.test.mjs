// The project manager's settings per repository (mods/backlog-factory/manager-settings.js).
//   node --test plugins/herdr-ide/tests/manager-settings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULTS, FIELDS, LABELS, MANAGERS_FILE, chosenOf, isTime, managersFrom, managersPath, managersText, readManagers, settingsOf, withSetting } from "../mods/backlog-factory/manager-settings.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "JSdotNet/herdr-ide";
const SINCE = "2026-12-29T10:00:00+01:00";
const NOW = new Date("2026-12-29T12:00:00Z");
const NOTHING = managersFrom(null);
const UNCHOSEN = { ...DEFAULTS, protectedPaths: [], validationSince: null, problems: [] };
const FULL = { validation: "manager", validationSince: SINCE, questions: "off", nudge: "off", cleanup: "off", paceMinutes: 15, stuckMinutes: 2000, protectedPaths: [".github/**", "*.lock"], judgeModel: "claude-opus-5-6" };

const fileOf = (repositories, version = 1) => JSON.stringify({ version, repositories });
const readOne = (entry) => managersFrom(fileOf({ [REPO]: entry }));
const stored = (managers) => JSON.parse(managersText(managers)).repositories;

test("the module imports nothing from herdr, gpui or Node", () => {
  const text = fs.readFileSync(path.join(ROOT, "mods", "backlog-factory", "manager-settings.js"), "utf8");
  assert.doesNotMatch(text, /\bimport\b/);
  assert.doesNotMatch(text, /\brequire\s*\(/);
});

test("the file sits in herdr's app home, under backlog/", () => {
  assert.equal(MANAGERS_FILE, "backlog/project-managers.json");
  assert.equal(managersPath("C:\\Users\\me\\.config\\herdr-app\\"), "C:/Users/me/.config/herdr-app/backlog/project-managers.json");
});

test("a missing file means nothing is chosen, and each setting has its default", () => {
  assert.deepEqual(NOTHING, { state: "missing", repositories: {}, problems: [], newer: false });
  assert.deepEqual(settingsOf(NOTHING, REPO), {
    validation: "person", validationSince: null, questions: "on", nudge: "on", cleanup: "on",
    paceMinutes: 30, stuckMinutes: 30, protectedPaths: [], judgeModel: null, problems: [],
  });
  assert.deepEqual(chosenOf(NOTHING, REPO), {});
  assert.deepEqual(settingsOf(managersFrom(fileOf({ "a/other": FULL })), REPO), UNCHOSEN);
  assert.deepEqual(settingsOf(readOne({ paceMinutes: null }), REPO), UNCHOSEN, "null is not a choice");
});

test("every setting reads whole and writes back the same", () => {
  const read = readOne(FULL);
  assert.equal(read.state, "ok");
  assert.deepEqual(read.problems, []);
  assert.deepEqual(settingsOf(read, REPO), { ...FULL, problems: [] });
  assert.deepEqual(JSON.parse(managersText(read)), { version: 1, repositories: { [REPO]: FULL } });
  assert.deepEqual(Object.keys(LABELS), [...FIELDS]);
});

test("a file with a byte order mark reads the same", () => {
  assert.equal(managersFrom(`\uFEFF${fileOf({ [REPO]: FULL })}`).state, "ok");
});

test("a repository matches whatever its case, and keeps the spelling it has", () => {
  const read = readOne({ paceMinutes: 5 });
  assert.equal(settingsOf(read, "jsdotnet/HERDR-IDE").paceMinutes, 5);
  assert.deepEqual(chosenOf(read, "jsdotnet/HERDR-IDE"), { paceMinutes: 5 });
  assert.deepEqual(stored(withSetting(read, "jsdotnet/HERDR-IDE", "nudge", "off")), { [REPO]: { paceMinutes: 5, nudge: "off" } });
});

test("only what the person chose is stored, a choice equal to the default included", () => {
  let m = withSetting(NOTHING, REPO, "questions", "on");
  assert.deepEqual(stored(m), { [REPO]: { questions: "on" } });
  m = withSetting(m, REPO, "validation", "person", NOW);
  assert.deepEqual(stored(m), { [REPO]: { questions: "on", validation: "person" } });
  assert.deepEqual(chosenOf(m, REPO), { validation: "person", questions: "on" });
});

test("clearing the last choice removes the repository and leaves the others", () => {
  let m = managersFrom(fileOf({ "a/other": { nudge: "off" }, [REPO]: { paceMinutes: 5, judgeModel: "opus" } }));
  m = withSetting(m, REPO, "paceMinutes", null);
  assert.deepEqual(stored(m)[REPO], { judgeModel: "opus" });
  assert.deepEqual(stored(withSetting(m, REPO, "judgeModel", null)), { "a/other": { nudge: "off" } });
  assert.deepEqual(stored(withSetting(m, REPO, "judgeModel", " ")), { "a/other": { nudge: "off" } });
  const paths = withSetting(NOTHING, REPO, "protectedPaths", ["a/**"]);
  assert.deepEqual(stored(withSetting(paths, REPO, "protectedPaths", [])), {});
  const manager = withSetting(NOTHING, REPO, "validation", "manager", NOW);
  assert.deepEqual(stored(withSetting(manager, REPO, "validation", null)), {}, "validationSince goes too");
  assert.deepEqual(stored(withSetting(NOTHING, REPO, "nudge", null)), {});
});

test("validationSince is set when the manager starts to validate and removed when it stops", () => {
  const m = withSetting(NOTHING, REPO, "validation", "manager", NOW);
  assert.deepEqual(stored(m)[REPO], { validation: "manager", validationSince: "2026-12-29T12:00:00.000Z" });
  assert.equal(settingsOf(m, REPO).validation, "manager");

  const later = new Date("2026-12-30T12:00:00Z");
  assert.equal(stored(withSetting(m, REPO, "validation", "manager", later))[REPO].validationSince, "2026-12-29T12:00:00.000Z", "still the manager: the time stays");
  assert.equal(stored(withSetting(m, REPO, "nudge", "off", later))[REPO].validationSince, "2026-12-29T12:00:00.000Z");

  const back = withSetting(m, REPO, "validation", "person", later);
  assert.deepEqual(stored(back)[REPO], { validation: "person" });
  assert.equal(stored(withSetting(back, REPO, "validation", "manager", later))[REPO].validationSince, "2026-12-30T12:00:00.000Z");
  assert.throws(() => withSetting(m, REPO, "validationSince", SINCE), /not a project manager setting/);
});

test("the manager without a valid validationSince counts as the person", () => {
  for (const since of [undefined, null, "", "yesterday", "2026-12-29", "2026-12-29T10:00:00", "2026-02-30T10:00:00Z", "2026-12-29T25:00:00Z", 1]) {
    const read = readOne({ validation: "manager", validationSince: since });
    const settings = settingsOf(read, REPO);
    assert.equal(settings.validation, "person", String(since));
    assert.equal(settings.validationSince, null);
    assert.equal(settings.questions, "on", "the other settings keep to what was chosen");
    assert.match(settings.problems.join(), /validationSince/);
    assert.deepEqual(read.problems, settings.problems);
    // Another choice does not make it valid; choosing the manager again does.
    assert.equal(settingsOf(withSetting(read, REPO, "nudge", "off", NOW), REPO).validation, "person");
    assert.equal(settingsOf(withSetting(read, REPO, "validation", "manager", NOW), REPO).validationSince, "2026-12-29T12:00:00.000Z");
  }
  assert.ok(isTime("2026-12-29T10:00Z") && isTime("2028-02-29T23:30:00-05:00"));
  assert.equal(settingsOf(readOne({ validation: "person", validationSince: SINCE }), REPO).validationSince, null);
});

const UNREADABLE = ["", "{", "[]", "3", "null", JSON.stringify({ repositories: {} }), fileOf({}, 0), fileOf({}, "1"), fileOf(undefined), fileOf([]), fileOf({ [REPO]: FULL }, 2)];

test("an unreadable file sends Personal Validation and every question to the person, and names the problem", () => {
  for (const text of UNREADABLE) {
    const read = managersFrom(text);
    assert.equal(read.state, "unreadable", text);
    assert.equal(read.problems.length, 1);
    assert.match(read.problems[0], /^project-managers\.json /);
    assert.deepEqual(settingsOf(read, REPO), { ...UNCHOSEN, validation: "person", questions: "off", problems: read.problems }, text);
  }
});

test("a higher version is a newer IDE's file", () => {
  const read = managersFrom(fileOf({ [REPO]: FULL }, 2));
  assert.equal(read.newer, true);
  assert.match(read.problems[0], /version 2, not 1/);
  assert.equal(managersFrom(fileOf({}, 0)).newer, false);
});

test("an unreadable file is never written over", () => {
  for (const text of UNREADABLE) {
    const read = managersFrom(text);
    assert.throws(() => managersText(read), /not written over/, text);
    assert.throws(() => withSetting(read, REPO, "nudge", "off"), /not written over/, text);
  }
});

test("a file that is there and cannot be read is unreadable, not missing", async () => {
  const appHome = "C:/herdr";
  const read = await readManagers({ appHome, read: async () => { throw new Error("EACCES"); } });
  assert.equal(read.state, "unreadable");
  assert.match(read.problems[0], /EACCES/);
  assert.equal(settingsOf(read, REPO).questions, "off");
  assert.throws(() => managersText(read), /not written over/);
  assert.equal((await readManagers({ appHome, read: async () => null })).state, "missing");
  const asked = [];
  assert.equal((await readManagers({ appHome, read: async (p) => (asked.push(p), fileOf({ [REPO]: FULL })) })).state, "ok");
  assert.deepEqual(asked, ["C:/herdr/backlog/project-managers.json"]);
});

const VALUES = {
  validation: { good: ["person", "manager"], bad: ["Manager", "nobody", "", true] },
  questions: { good: ["on", "off"], bad: ["yes", "", true, false] },
  nudge: { good: ["on", "off"], bad: ["yes", "", true, false] },
  cleanup: { good: ["on", "off"], bad: ["yes", "", true, false] },
  paceMinutes: { good: [1, 30, 1440], bad: [0, 1441, -1, 1.5, "30"] },
  stuckMinutes: { good: [1, 30, 100000], bad: [0, -1, 1.5, "30"] },
  protectedPaths: { good: [["a/**"], [".github/**", "*.lock"]], bad: ["a/**", [""], [" "], [1], {}] },
  judgeModel: { good: ["opus", "claude-opus-5-6", "opus[1m]"], bad: ["two words", "--model", 5, {}] },
};
assert.deepEqual(Object.keys(VALUES), [...FIELDS], "every setting has its values here");

for (const [field, { good, bad }] of Object.entries(VALUES)) {
  test(`${field}: each valid value is kept`, () => {
    for (const value of good) {
      const m = withSetting(NOTHING, REPO, field, value, NOW);
      assert.deepEqual(settingsOf(m, REPO)[field], value);
      assert.deepEqual(chosenOf(m, REPO), { [field]: value });
      assert.deepEqual(managersFrom(managersText(m)), m, "the text reads back the same");
    }
  });

  test(`${field}: a wrong value is refused, and one in the file leaves the gates to the person`, () => {
    for (const value of bad) {
      assert.throws(() => withSetting(NOTHING, REPO, field, value), new RegExp(`^Error: ${LABELS[field]} is `), JSON.stringify(value));
      const read = readOne({ ...FULL, questions: "on", [field]: value });
      const settings = settingsOf(read, REPO);
      assert.equal(read.state, "ok");
      assert.deepEqual([settings.validation, settings.validationSince, settings.questions], ["person", null, "off"], JSON.stringify(value));
      if (!["validation", "questions"].includes(field)) assert.deepEqual(settings[field], UNCHOSEN[field]);
      assert.match(settings.problems[0], new RegExp(`: ${field} is not `));
      assert.deepEqual(read.problems, settings.problems);
    }
  });
}

test("a fault in one repository leaves the others alone, and a write keeps it for the person to mend", () => {
  const read = managersFrom(fileOf({ [REPO]: { protectedPath: ["a/**"], paceMinutes: 0 }, "a/other": FULL }));
  assert.equal(settingsOf(read, "a/other").validation, "manager");
  assert.equal(settingsOf(read, REPO).questions, "off", "a misspelt setting is not passed over");
  assert.equal(settingsOf(read, REPO).problems.length, 2);
  assert.deepEqual(stored(withSetting(read, "a/other", "nudge", "on"))[REPO], { protectedPath: ["a/**"], paceMinutes: 0 });
  assert.deepEqual(stored(withSetting(read, REPO, "paceMinutes", 10))[REPO], { protectedPath: ["a/**"], paceMinutes: 10 });
});

test("a repository listed twice, or whose entry is no object, goes to the person and is not changed", () => {
  for (const repositories of [{ [REPO]: FULL, "jsdotnet/herdr-ide": {} }, { [REPO]: "manager" }]) {
    const read = managersFrom(fileOf(repositories));
    const settings = settingsOf(read, REPO);
    assert.deepEqual([settings.validation, settings.questions], ["person", "off"]);
    assert.equal(settings.problems.length, 1);
    assert.ok(read.problems.length >= 1);
    assert.throws(() => withSetting(read, REPO, "nudge", "off"), /first\./);
  }
});

test("a name that is no owner/name is named in the file and refused in a choice", () => {
  assert.match(managersFrom(fileOf({ "herdr-ide": {} })).problems[0], /"herdr-ide" is no owner\/name/);
  assert.throws(() => withSetting(NOTHING, "herdr-ide", "nudge", "off"), /no owner\/name/);
  assert.throws(() => withSetting(NOTHING, REPO, "autonomy", "off"), /not a project manager setting/);
});

test("a choice changes neither the settings it was given nor the defaults", () => {
  const read = readOne({ nudge: "off" });
  withSetting(read, REPO, "nudge", "on");
  assert.deepEqual(stored(read), { [REPO]: { nudge: "off" } });
  settingsOf(NOTHING, REPO).protectedPaths.push("a");
  assert.deepEqual(settingsOf(NOTHING, REPO).protectedPaths, []);
});
