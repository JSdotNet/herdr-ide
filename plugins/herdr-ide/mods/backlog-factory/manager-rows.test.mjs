// The Project manager section's logic.   node --test plugins/herdr-ide/mods/backlog-factory/manager-rows.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { BIND_FIRST, boxRows, changedAt, choiceRows, isOverridden, isRead, tickPath, valueOf, withChange } from "./manager-rows.js";
import { managersFrom, withSetting } from "./manager-settings.js";

const REPO = "JSdotNet/herdr-ide";
const NONE = managersFrom(null);
const HANDED = withSetting(NONE, REPO, "validation", "manager");
const BOUND = { source: "file", sequencer: "herdr-ide", personOnly: false };
const validation = (managers, read) => choiceRows(managers, REPO, read)[0];
const labels = (row) => row.options.map(([, label]) => label);

test("the choices are the page's rows, each on its default while nothing is chosen", () => {
  const rows = choiceRows(NONE, REPO, BOUND);
  assert.deepEqual(rows.map((r) => r.label), ["Personal Validation", "Answer questions", "Nudge stuck sessions", "Clean up after a merge"]);
  assert.deepEqual(labels(rows[0]), ["Default (you)", "You", "Project manager"]);
  assert.equal(rows[0].text, "Covers every session of this project. An approved pull request may then merge.");
  assert.equal(rows[3].text, "Removes a finished session's worktree, tab and containers.", "herdr's own project manager moves no entry");
  for (const row of rows.slice(1)) assert.deepEqual(labels(row), ["Default (on)", "Off", "On"]);
  for (const row of rows) assert.deepEqual([row.value, row.off, row.reason], [null, [], null], row.label);
});

test("a choice shows as chosen, whatever the repository's case", () => {
  const managers = withSetting(HANDED, "jsdotnet/HERDR-IDE", "nudge", "off");
  assert.deepEqual(choiceRows(managers, REPO, BOUND).map((r) => r.value), ["manager", null, "off", null]);
});

test("without the factory file or the binding nobody can be picked, and the row names what is missing", () => {
  const cases = [
    [{ source: "built-in", sequencer: "herdr-ide" }, /^The clone's HEAD has no \.devbook\/factory\.json\.$/],
    [{ source: "file", sequencer: "none" }, /^The clone's HEAD has no delivery\.sequencer binding in \.devbook\/config\.json\.$/],
    [{ source: "built-in", sequencer: "none" }, /no \.devbook\/factory\.json and no delivery\.sequencer binding/],
    [{ source: "file", sequencer: "unreadable" }, /config\.json is not JSON/],
    [{ source: "unreadable", sequencer: null }, /could not be read/],
    [{ source: "file", sequencer: "other" }, /^Bind this repository/],
  ];
  for (const [read, reason] of cases) {
    const row = validation(HANDED, read);
    assert.deepEqual(row.off, [null, "person", "manager"], JSON.stringify(read));
    assert.match(row.reason, reason);
    assert.equal(isOverridden(HANDED, REPO, read), false);
    assert.deepEqual(choiceRows(HANDED, REPO, read)[1].off, [], "the other rows stay");
  }
});

test("with Backlog as the sequencer the person can take the gate, and the project manager cannot be picked", () => {
  const read = { ...BOUND, sequencer: "backlog" };
  const row = validation(NONE, read);
  assert.deepEqual(labels(row), ["Default (Backlog's rules)", "You", "Project manager"]);
  assert.deepEqual([row.off, row.reason], [["manager"], BIND_FIRST]);
  assert.equal(BIND_FIRST, "Bind this repository to herdr-ide:sequencer first");
  assert.equal(isOverridden(HANDED, REPO, read), false);
});

test("a ceiling of manual leaves Personal Validation to the person", () => {
  const read = { ...BOUND, personOnly: true };
  assert.deepEqual(validation(HANDED, read).off, ["manager"]);
  assert.match(validation(HANDED, read).reason, /autonomy\.ceiling is manual/);
  assert.equal(isOverridden(HANDED, REPO, read), false);
});

test("the override is on only while the person handed the gate over", () => {
  assert.equal(isOverridden(HANDED, REPO, BOUND), true);
  assert.equal(isOverridden(NONE, REPO, BOUND), false);
  assert.equal(isOverridden(HANDED, "JSdotNet/other", BOUND), false);
  assert.equal(isOverridden(withSetting(HANDED, REPO, "validation", "person"), REPO, BOUND), false);
});

test("an unreadable settings file disables every choice", () => {
  for (const row of choiceRows(managersFrom("{"), REPO, BOUND)) assert.deepEqual(row.off, row.options.map(([value]) => value), row.label);
});

test("the boxes show what was chosen, and read back as the same setting", () => {
  assert.deepEqual(boxRows(NONE, REPO).map((r) => [r.label, r.placeholder, r.value]),
    [["Pace", "30", ""], ["Stuck after", "30", ""], ["Extra protected paths", "None", ""], ["Judge model", "Its own model", ""]]);
  const chosen = { paceMinutes: 15, stuckMinutes: 45, protectedPaths: ["a/**", "b.md"], judgeModel: "opus" };
  const managers = Object.entries(chosen).reduce((m, [field, value]) => withSetting(m, REPO, field, value), NONE);
  assert.deepEqual(boxRows(managers, REPO).map((r) => r.value), ["15", "45", "a/**, b.md", "opus"]);
  for (const { field, value } of boxRows(managers, REPO)) assert.deepEqual(valueOf(field, value), chosen[field]);
});

test("an empty box is the default, and text that is no number is refused with its reason", () => {
  for (const field of ["paceMinutes", "stuckMinutes", "protectedPaths", "judgeModel"]) assert.equal(valueOf(field, "  "), null);
  assert.deepEqual(valueOf("protectedPaths", " a , ,b,"), ["a", "b"]);
  assert.deepEqual(valueOf("protectedPaths", ","), []);
  for (const bad of ["soon", "1.5", "-3", "0"]) assert.throws(() => withSetting(NONE, REPO, "paceMinutes", valueOf("paceMinutes", bad)), /Pace is a whole number/);
});

test("a change is noted per repository and forgotten alone", () => {
  const kept = withChange(withChange(undefined, REPO, "2026-12-29T10:00:00.000Z"), "a/b", "2026-12-29T11:00:00.000Z");
  assert.equal(changedAt(kept, "jsdotnet/herdr-ide"), "2026-12-29T10:00:00.000Z");
  assert.deepEqual(withChange(kept, "A/B", null), { "jsdotnet/herdr-ide": "2026-12-29T10:00:00.000Z" });
  assert.equal(changedAt(undefined, REPO), null);
});

test("a change is read once a round is later than it, across offsets", () => {
  const changed = "2026-12-29T10:00:00.000Z";
  const at = (time) => isRead(changed, JSON.stringify({ at: time }));
  assert.equal(at("2026-12-29T10:00:01Z"), true);
  assert.equal(at("2026-12-29T11:00:01+01:00"), true);
  assert.equal(at("2026-12-29T10:30:00+01:00"), false, "09:30 in UTC");
  assert.equal(at(changed), false);
  for (const tick of [null, "", "{", "null", "{}", '{"at":"later"}']) assert.equal(isRead(changed, tick), false, String(tick));
  assert.equal(tickPath("C:\\home\\", REPO), "C:/home/backlog/project-manager/ticks/JSdotNet__herdr-ide.json");
});
