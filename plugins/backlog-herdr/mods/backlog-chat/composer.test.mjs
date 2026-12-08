// node --test plugins/backlog-herdr/mods/backlog-chat/composer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { slashAt, sameSlash, parseSkillListing, matchSlash, plusMenu, pluginRows, pluginSkills, insertAt, fileRef } from "./composer.js";

const names = (rows) => rows.map(([name]) => name);

test("a / at the start of the box is a slash word", () => {
  assert.deepEqual(slashAt("/cle", 4), { text: "/cle", start: 0, end: 4, q: "cle" });
});

test("a / after whitespace is a slash word, the whole word around the caret", () => {
  assert.deepEqual(slashAt("fix it\n/comp act", 10), { text: "fix it\n/comp act", start: 7, end: 12, q: "comp" });
  assert.deepEqual(slashAt("a /", 3), { text: "a /", start: 2, end: 3, q: "" });
});

test("a / in the middle of a word is not a slash word", () => {
  assert.equal(slashAt("path/to", 7), null);
  assert.equal(slashAt("no slash", 5), null);
});

test("a namespaced name stays one slash word", () => {
  assert.equal(slashAt("/backlog-tools:catch", 20).q, "backlog-tools:catch");
});

test("the same slash word is the same start and query", () => {
  const a = slashAt("/cl", 3);
  assert.equal(sameSlash(a, slashAt("/cl", 3)), true);
  assert.equal(sameSlash(a, slashAt("/cle", 4)), false);
  assert.equal(sameSlash(a, null), false);
  assert.equal(sameSlash(null, null), false);
});

test("the skill listing keeps entries without a description, names verbatim", () => {
  const listing = [
    "The following skills are available:",
    "",
    "- backlog-tools:catch-up: Bring a long-running session's work level",
    "- architecture:c4-code",
    "- anthropic-skills:docx\r",
    "- c4-code",
    "- dataviz: Use this skill: charts",
    "not a skill",
  ].join("\n");
  const skills = parseSkillListing(listing);
  assert.deepEqual([...skills], [
    ["backlog-tools:catch-up", "Bring a long-running session's work level"],
    ["architecture:c4-code", ""],
    ["anthropic-skills:docx", ""],
    ["c4-code", ""],
    ["dataviz", "Use this skill: charts"],
  ]);
});

test("an empty or missing listing learns nothing", () => {
  assert.equal(parseSkillListing(undefined).size, 0);
  assert.equal(parseSkillListing("").size, 0);
});

test("the part after the colon finds a plugin skill first", () => {
  const entries = [["clear", ""], ["compact", ""], ["backlog-tools:catch-up", "x"], ["catch-up-later", ""]];
  assert.equal(names(matchSlash("catch-up", entries))[0], "backlog-tools:catch-up");
});

test("an exact bare name and an exact part after the colon tie, in source order", () => {
  const entries = [["catch-up", "bare"], ["backlog-tools:catch-up", "plugin"]];
  assert.deepEqual(names(matchSlash("catch-up", entries)), ["catch-up", "backlog-tools:catch-up"]);
});

test("ranking is exact, starts with, part after the colon starts with, then contains", () => {
  const entries = [
    ["x-review", "contains"],
    ["devbook:review-pr", "after colon"],
    ["review-all", "prefix"],
    ["review", "exact"],
  ];
  assert.deepEqual(names(matchSlash("review", entries)), ["review", "review-all", "devbook:review-pr", "x-review"]);
});

test("matching is case-insensitive", () => {
  assert.deepEqual(names(matchSlash("CLE", [["clear", ""], ["Clean", ""]])), ["clear", "Clean"]);
});

test("the first source of a name wins", () => {
  assert.deepEqual(matchSlash("cl", [["clear", "command"], ["clear", "skill"]]), [["clear", "command"]]);
});

test("there is no cap: every match is listed", () => {
  const entries = Array.from({ length: 12 }, (_, i) => [`backlog-tools:skill-${i}`, ""]);
  assert.equal(matchSlash("backlog", entries).length, 12);
});

test("an empty query lists every entry in source order", () => {
  assert.deepEqual(names(matchSlash("", [["b", ""], ["a", ""], ["b", "again"]])), ["b", "a"]);
});

test("entries may be any iterable of pairs, a Map included", () => {
  assert.deepEqual(names(matchSlash("c", new Map([["clear", ""], ["copy", ""]]))), ["clear", "copy"]);
});

const plugins = [
  { name: "backlog-tools", skills: [{ name: "catch-up", description: "Catch up" }, { name: "close-merged", description: "" }] },
  { name: "architecture", skills: [{ name: "architecture:c4-code", description: "C4" }] },
];

test("the + menu has its four items, all enabled on this machine", () => {
  const items = plusMenu({ container: false, plugins });
  assert.deepEqual(items.map((i) => i.id), ["files", "folder", "slash", "plugins"]);
  assert.deepEqual(items.map((i) => i.label), ["Add files or photos", "Add folder", "Slash commands", "Plugins"]);
  assert.ok(items.every((i) => i.enabled && i.why === ""));
});

test("a container session disables files and folder and says why", () => {
  const items = Object.fromEntries(plusMenu({ container: true, plugins }).map((i) => [i.id, i]));
  for (const id of ["files", "folder"]) {
    assert.equal(items[id].enabled, false);
    assert.match(items[id].why, /container/);
  }
  assert.equal(items.slash.enabled, true);
  assert.equal(items.plugins.enabled, true);
});

test("with no plugins found, Plugins is disabled and says why", () => {
  const item = plusMenu({ container: false, plugins: [] }).find((i) => i.id === "plugins");
  assert.equal(item.enabled, false);
  assert.match(item.why, /plugin/i);
  assert.equal(plusMenu({}).find((i) => i.id === "plugins").enabled, false);
});

test("the plugin rows name each plugin with its skill count, by name", () => {
  assert.deepEqual(pluginRows(plugins), [
    { name: "architecture", label: "architecture · 1 skill", count: 1 },
    { name: "backlog-tools", label: "backlog-tools · 2 skills", count: 2 },
  ]);
});

test("the drill-in lists a plugin's skills under a back row, each filling /plugin:skill", () => {
  const drill = pluginSkills(plugins, "backlog-tools");
  assert.equal(drill.title, "backlog-tools · 2 skills");
  assert.equal(drill.back, "Plugins");
  assert.deepEqual(drill.skills, [
    { name: "backlog-tools:catch-up", description: "Catch up", fill: "/backlog-tools:catch-up " },
    { name: "backlog-tools:close-merged", description: "", fill: "/backlog-tools:close-merged " },
  ]);
});

test("a skill name already namespaced is not prefixed twice", () => {
  assert.equal(pluginSkills(plugins, "architecture").skills[0].fill, "/architecture:c4-code ");
});

test("an unknown plugin has no drill-in", () => {
  assert.equal(pluginSkills(plugins, "nope"), null);
});

test("an insert into an empty box needs no space", () => {
  assert.deepEqual(insertAt("", 0, "/"), { text: "/", caret: 1 });
});

test("an insert after a word gets a space before it", () => {
  assert.deepEqual(insertAt("look at", 7, "@C:/a.png"), { text: "look at @C:/a.png", caret: 17 });
});

test("an insert after whitespace gets no extra space", () => {
  assert.deepEqual(insertAt("look ", 5, "/"), { text: "look /", caret: 6 });
});

test("an insert before a word is kept apart from it, the caret right after the insert", () => {
  assert.deepEqual(insertAt("fix now", 4, "/"), { text: "fix / now", caret: 5 });
  assert.deepEqual(insertAt("now", 0, "/"), { text: "/ now", caret: 1 });
  // So the menu sees an empty slash word there.
  assert.equal(slashAt("/ now", 1).q, "");
});

test("a caret out of range is clamped", () => {
  assert.deepEqual(insertAt("ab", 99, "@x"), { text: "ab @x", caret: 5 });
  assert.deepEqual(insertAt("ab", -3, "@x"), { text: "@x ab", caret: 2 });
});

test("a file reference uses forward slashes", () => {
  assert.equal(fileRef("C:/a/b.png"), "@C:/a/b.png");
  assert.equal(fileRef("C:\\a\\b.png"), "@C:/a/b.png");
});

test("a file reference with whitespace is quoted", () => {
  assert.equal(fileRef("C:\\My Files\\x.png"), '@"C:/My Files/x.png"');
});
