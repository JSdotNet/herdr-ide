// What counts as an opened tool pane, and what is kept of it (./usage-counting.js).
//   node --test plugins/herdr-ide/mods/backlog-area/usage-counting.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { OPEN_MS, OpenedTabs, UsageCounting, countingText, dayOf, expired, isCounting, withOpened } from "./usage-counting.js";

// show() looks once a second for `seconds` and answers the tabs that counted.
function watch(rule = new OpenedTabs()) {
  let at = 0;
  return {
    rule,
    wait: (ms) => { at += ms; },
    show: (tab, seconds = OPEN_MS / 1_000 + 1, { shown = true, active = true } = {}) => {
      const counted = [];
      for (let i = 0; i < seconds; i += 1) {
        const hit = rule.look({ tab, shown, active }, at);
        if (hit) counted.push(hit);
        at += 1_000;
      }
      return counted;
    },
  };
}

test("a tab counts once it was shown for five seconds, and not before", () => {
  const w = watch();
  assert.deepEqual(w.show("changes", 5), [], "looks at 0 to 4 seconds");
  assert.deepEqual(w.show("changes", 1), ["changes"], "the look at 5 seconds");
  assert.deepEqual(w.show("changes", 60), []);
});

test("a tab passed on the way to another does not count", () => {
  const w = watch();
  assert.deepEqual([w.show("changes", 3), w.show("devbook")], [[], ["devbook"]]);
});

test("a tab counts again only after another tab was shown", () => {
  const w = watch();
  w.show("changes");
  w.show("changes", 3, { shown: false });
  assert.deepEqual(w.show("changes"), [], "the panes closed and opened again");
  w.show("changes", 3, { active: false });
  assert.deepEqual(w.show("changes"), [], "another app in front meanwhile");
  w.show("devbook", 10, { shown: false });
  assert.deepEqual(w.show("changes"), [], "another tab selected, but never shown");
  w.show("devbook", 1);
  assert.deepEqual(w.show("changes"), ["changes"]);
});

test("nothing counts with the tool panes closed or another app in front, and the five seconds start over after", () => {
  for (const away of [{ shown: false }, { active: false }]) {
    const w = watch();
    assert.deepEqual(w.show("changes", 60, away), []);
    w.show("changes", 3);
    w.show("changes", 1, away);
    assert.deepEqual(w.show("changes", 5), []);
    assert.deepEqual(w.show("changes", 1), ["changes"]);
  }
});

test("time nobody looked does not count as shown", () => {
  const w = watch();
  w.show("changes", 2);
  w.wait(3_600_000);
  assert.deepEqual(w.show("changes", 5), []);
  assert.deepEqual(w.show("changes", 1), ["changes"]);
});

test("a tab the header selected does not count, until the person comes back to it", () => {
  const w = watch();
  w.show("changes");
  w.rule.headerSelected("plan");
  assert.deepEqual(w.show("plan", 60), []);
  assert.deepEqual(w.show("changes"), ["changes"], "another tab was shown");
  assert.deepEqual(w.show("plan"), ["plan"]);
});

test("a tab the header selected while herdr was not in front does not count later either", () => {
  const w = watch();
  w.show("changes");
  w.rule.headerSelected("plan");
  w.show("plan", 5, { active: false });
  assert.deepEqual(w.show("plan", 60), []);
});

test("a tab warmed between two looks changes nothing, and still counts when the person opens it", () => {
  const w = watch();
  w.show("changes", 3);
  w.rule.headerSelected("plan");
  assert.deepEqual(w.show("changes", 3), ["changes"], "its five seconds ran on");
  w.rule.headerSelected("devbook");
  assert.deepEqual(w.show("changes", 10), [], "and it is not counted again");
  assert.deepEqual(w.show("plan"), ["plan"]);
});

test("only the mode on turns counting on", () => {
  assert.equal(isCounting(countingText(true)), true);
  for (const text of [null, "", countingText(false), "on", '"on"', "true", "{", "null", "[]", '{"mode":true}', '{"mode":"ON"}', '{"on":true}']) {
    assert.equal(isCounting(text), false, String(text));
  }
  assert.deepEqual([countingText(true), countingText(false)].map((t) => JSON.parse(t)), [{ mode: "on" }, { mode: "off" }]);
});

test("a day's file holds a version and a number per tab, and nothing else", () => {
  let text = null;
  for (const tab of ["changes", "devbook", "changes"]) text = withOpened(text, tab);
  assert.deepEqual(JSON.parse(text), { version: 1, toolTabs: { changes: 2, devbook: 1 } });
  assert.deepEqual(JSON.parse(withOpened('{"version":1,"by":"me","toolTabs":{"plan":"x","devbook":-1,"changes":3}}', "plan")), { version: 1, toolTabs: { changes: 3, plan: 1 } });
  for (const broken of ["{", "null", "7", '{"toolTabs":null}']) assert.deepEqual(JSON.parse(withOpened(broken, "plan")), { version: 1, toolTabs: { plan: 1 } }, broken);
  assert.equal(withOpened('{"version":2,"tabs":[]}', "plan"), null, "a newer version's file stays as it is");
});

test("a day file goes once it is more than 90 days old, and no other file does", () => {
  const at = Date.parse("2026-12-29T00:30:00Z");
  assert.equal(dayOf(at), "2026-12-29");
  assert.deepEqual(expired(["2026-12-29.json", "2026-09-30.json", "2026-09-29.json", "2025-01-01.json", "2025-01-01.json.bak", "notes.json"], at), ["2026-09-29.json", "2025-01-01.json"]);
});

// A counter over files in memory; open(tab) shows a tab until it would count.
function counter(files = {}, over = {}) {
  let at = Date.parse("2026-12-29T12:00:00Z");
  const failures = [];
  const usage = new UsageCounting({
    appHome: () => "C:/herdr", now: () => at,
    read: async (path) => files[path] ?? null,
    write: async (path, text, previous) => {
      if ((files[path] ?? null) !== previous) throw new Error("the file changed");
      files[path] = text;
    },
    list: async (folder) => Object.keys(files).filter((f) => f.startsWith(`${folder}/`)).map((f) => f.slice(folder.length + 1)),
    remove: async (path) => { delete files[path]; },
    failed: (operation, e) => failures.push([operation, e.message]),
    ...over,
  });
  const open = async (tab) => {
    for (let i = 0; i < 6; i += 1) {
      await usage.look({ tab, shown: true, active: true });
      at += 1_000;
    }
  };
  return { files, failures, usage, open, nextDay: () => { at += 86_400_000; } };
}
const SWITCH = "C:/herdr/herdr-ide/usage-counting.json";
const day = (date) => `C:/herdr/herdr-ide/usage/${date}.json`;

test("nothing is written while the switch is off, which it is without a file", async () => {
  for (const files of [{}, { [SWITCH]: countingText(false) }, { [SWITCH]: "on" }]) {
    const c = counter({ ...files });
    await c.open("changes");
    assert.deepEqual(c.files, files);
  }
});

test("switched on, each opening adds one to its day, and old days go", async () => {
  const c = counter({ [day("2026-09-29")]: "{}", [day("2026-09-30")]: "{}" });
  await c.usage.turn(true);
  assert.equal(await c.usage.on(), true);
  for (const tab of ["changes", "plan", "changes"]) await c.open(tab);
  assert.deepEqual(JSON.parse(c.files[day("2026-12-29")]), { version: 1, toolTabs: { changes: 2, plan: 1 } });
  assert.deepEqual([day("2026-09-29") in c.files, day("2026-09-30") in c.files], [false, true]);
  c.nextDay();
  await c.open("plan");
  assert.deepEqual(JSON.parse(c.files[day("2026-12-30")]), { version: 1, toolTabs: { plan: 1 } });
});

test("switched off again, counting stops and the files stay, the old ones too", async () => {
  const c = counter();
  await c.usage.turn(true);
  await c.open("changes");
  await c.usage.turn(false);
  c.files[day("2020-01-01")] = "{}";
  const kept = { ...c.files };
  await c.open("plan");
  assert.deepEqual(c.files, kept);
});

test("a tab opened before the switch went on does not count", async () => {
  const c = counter();
  await c.open("changes");
  await c.usage.turn(true);
  await c.open("changes");
  assert.equal(day("2026-12-29") in c.files, false);
});

test("a count that fails is lost without an error, and the next one is kept", async () => {
  let broken = true;
  const c = counter({ [SWITCH]: countingText(true) });
  const { write } = c.usage;
  c.usage.write = async (...args) => { if (broken) throw new Error("disk full"); return write(...args); };
  await c.open("changes");
  assert.deepEqual(c.failures, [["count tool pane", "disk full"]]);
  broken = false;
  await c.open("plan");
  assert.deepEqual(JSON.parse(c.files[day("2026-12-29")]).toolTabs, { plan: 1 });
});
