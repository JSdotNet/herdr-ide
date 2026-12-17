// node --test plugins/backlog-herdr/mods/backlog-chat/filter.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS, GROUP_DEFAULTS, AGENT_TOOLS, groupOf, lookGroups, lookReset, collapseRuns, runKey, forgetRuns, seekRows, runSummary,
  chipTip, groupsChanged, CHIP, chipsWidth, chipsFit, chipsRoom, HEADER, BUTTON, TERMINAL, buttonWidth, headerReserved,
  SUBTITLE_MIN, SUBTITLE_GAP } from "./filter.js";

const tool = (name, more = {}) => ({ kind: "tool", name, input: {}, ...more });
const keyOf = ([, id]) => `run:t1:${id}`;
const entries = (...items) => items.map((item, i) => [item, i]);

test("the groups are listed in the header chips' order with their short labels", () => {
  assert.deepEqual(GROUPS.map((g) => g.id), ["failed", "changes", "agents", "commands", "mcp", "reading", "other"]);
  assert.deepEqual(GROUPS.map((g) => g.label), ["Failed", "Changes", "Agents", "Commands", "MCP", "Reading", "Other"]);
});

test("failed calls, changes and sub-agents show by default; the rest collapse", () => {
  assert.deepEqual(GROUP_DEFAULTS,
    { failed: "show", changes: "show", agents: "show", commands: "collapse", mcp: "collapse", reading: "collapse", other: "collapse" });
});

test("your messages, Claude's, notes and a question are messages, never a tool group", () => {
  for (const kind of ["user", "claude", "note"]) assert.equal(groupOf({ kind, text: "x" }), "message");
  assert.equal(groupOf(tool("AskUserQuestion")), "message");
  assert.equal(groupOf(tool("AskUserQuestion", { error: true })), "message");
});

test("a call whose result is an error is failed, whatever its name", () => {
  for (const name of ["Bash", "Edit", "Agent", "Read", "mcp__backlog__list_entries", "Skill"]) {
    assert.equal(groupOf(tool(name, { error: true })), "failed", name);
  }
  assert.equal(groupOf(tool("Bash", { error: false })), "commands");
});

test("each tool name falls in its group", () => {
  const cases = {
    changes: ["Edit", "Write", "MultiEdit", "NotebookEdit"],
    agents: ["Agent", "Task"],
    commands: ["Bash", "PowerShell", "BashOutput", "KillShell"],
    mcp: ["mcp__backlog__list_entries", "mcp__plugin_delivery-surface-backlog_delivery-surface-backlog__update_stage"],
    reading: ["Read", "Grep", "Glob", "WebFetch", "WebSearch", "LSP", "NotebookRead", "ListMcpResourcesTool", "ReadMcpResourceTool"],
    other: ["Skill", "ToolSearch", "Monitor", "ScheduleWakeup", "TaskStop", "TodoWrite", "TaskCreate", "TaskUpdate",
      "TaskList", "TaskGet", "TaskOutput", "SomethingNew"],
  };
  for (const [group, names] of Object.entries(cases)) {
    for (const name of names) assert.equal(groupOf(tool(name)), group, name);
  }
});

test("the sub-agent tools are one definition the chat imports", () => {
  assert.deepEqual([...AGENT_TOOLS], ["Agent", "Task"]);
});

test("no stored look gives the defaults", () => {
  assert.deepEqual(lookGroups(undefined), GROUP_DEFAULTS);
  assert.deepEqual(lookGroups(null), GROUP_DEFAULTS);
  assert.deepEqual(lookGroups({ size: 13 }), GROUP_DEFAULTS);
});

test("a stored group choice wins; a missing or invalid one takes its default", () => {
  assert.deepEqual(lookGroups({ groups: { commands: "show", reading: "hide", failed: 3 } }),
    { ...GROUP_DEFAULTS, commands: "show" });
  assert.deepEqual(lookGroups({ groups: "collapse" }), GROUP_DEFAULTS);
});

test("an old look that hid the tool calls collapses every group", () => {
  assert.deepEqual(lookGroups({ tools: "hide" }),
    { failed: "collapse", changes: "collapse", agents: "collapse", commands: "collapse", mcp: "collapse", reading: "collapse", other: "collapse" });
});

test("an old look that showed the tool calls takes the new defaults", () => {
  assert.deepEqual(lookGroups({ tools: "show" }), GROUP_DEFAULTS);
});

test("stored groups win over the old tools setting", () => {
  assert.deepEqual(lookGroups({ tools: "hide", groups: { commands: "show" } }), { ...GROUP_DEFAULTS, commands: "show" });
});

test("the result is a fresh object, so changing it leaves the defaults alone", () => {
  const groups = lookGroups(null);
  groups.failed = "collapse";
  assert.equal(GROUP_DEFAULTS.failed, "show");
});

test("consecutive collapsed calls become one run, ended by a shown row", () => {
  const list = entries({ kind: "claude", text: "hi" }, tool("Read"), tool("Bash"), tool("Grep"), tool("Edit"), tool("Read"));
  const out = collapseRuns(list, GROUP_DEFAULTS, new Set(), keyOf);
  assert.equal(out.length, 4);
  assert.equal(out[0], list[0]);
  assert.deepEqual(out[1], { run: list.slice(1, 4), key: "run:t1:1", open: false });
  assert.equal(out[2], list[4]);
  assert.deepEqual(out[3], { run: [list[5]], key: "run:t1:5", open: false });
});

test("a message, a failed call or a shown group each end a stretch", () => {
  const list = entries(tool("Read"), { kind: "claude", text: "x" }, tool("Read"), tool("Bash", { error: true }),
    tool("Read"), tool("Agent"), tool("Read"), tool("AskUserQuestion"), tool("Read"));
  const out = collapseRuns(list, GROUP_DEFAULTS, new Set(), keyOf);
  assert.deepEqual(out.map((x) => (x.run ? `run:${x.run.map(([, id]) => id).join(",")}` : x[1])),
    ["run:0", 1, "run:2", 3, "run:4", 5, "run:6", 7, "run:8"]);
});

test("a group set to show is not collapsed", () => {
  const list = entries(tool("Bash"), tool("Read"), tool("Bash"));
  const out = collapseRuns(list, { ...GROUP_DEFAULTS, commands: "show" }, new Set(), keyOf);
  assert.deepEqual(out.map((x) => (x.run ? "run" : x[1])), [0, "run", 2]);
});

test("a one-item stretch is still a run", () => {
  const out = collapseRuns(entries(tool("Read")), GROUP_DEFAULTS, new Set(), keyOf);
  assert.deepEqual(out, [{ run: [[tool("Read"), 0]], key: "run:t1:0", open: false }]);
});

test("an open run is its row followed by its entries", () => {
  const list = entries(tool("Read"), tool("Bash"), { kind: "claude", text: "x" });
  const out = collapseRuns(list, GROUP_DEFAULTS, new Set(["run:t1:0"]), keyOf);
  assert.deepEqual(out, [{ run: list.slice(0, 2), key: "run:t1:0", open: true }, list[0], list[1], list[2]]);
});

test("a run is open when any of its entries was opened", () => {
  const list = entries(tool("Read"), tool("Bash"), tool("Grep"));
  const out = collapseRuns(list, GROUP_DEFAULTS, new Set(["run:t1:1"]), keyOf);
  assert.deepEqual(out[0], { run: list, key: "run:t1:0", open: true });
  assert.equal(out.length, 4);
});

test("an open run whose first call fails stays open from its next call", () => {
  // Opened while all three were pending: the chat adds every entry's key.
  const opened = new Set(["run:t1:0", "run:t1:1", "run:t1:2"]);
  const list = entries(tool("Read", { error: true }), tool("Bash"), tool("Grep"));
  const out = collapseRuns(list, GROUP_DEFAULTS, opened, keyOf);
  assert.equal(out[0], list[0]);
  assert.deepEqual(out[1], { run: list.slice(1), key: "run:t1:1", open: true });
  assert.deepEqual(out.slice(2), list.slice(1));
});

test("an open run split by a failed call keeps both halves open", () => {
  const opened = new Set(["run:t1:0", "run:t1:1", "run:t1:2"]);
  const list = entries(tool("Read"), tool("Bash", { error: true }), tool("Grep"));
  const out = collapseRuns(list, GROUP_DEFAULTS, opened, keyOf);
  assert.deepEqual(out.map((x) => (x.run ? `${x.key}:${x.open}` : x[1])), ["run:t1:0:true", 0, 1, "run:t1:2:true", 2]);
});

test("a run's key stays the same as it grows at its tail", () => {
  const list = entries({ kind: "claude", text: "x" }, tool("Read"), tool("Bash"));
  const before = collapseRuns(list, GROUP_DEFAULTS, new Set(), keyOf);
  const after = collapseRuns([...list, [tool("Grep"), 3]], GROUP_DEFAULTS, new Set(), keyOf);
  assert.equal(before[1].key, after[1].key);
  assert.equal(after[1].run.length, 3);
});

test("a row that is not an entry, such as a turn's fold, passes through and ends a stretch", () => {
  const fold = { work: [], key: "t1:0", open: false };
  const list = [[tool("Read"), 0], fold, [tool("Read"), 2]];
  const out = collapseRuns(list, GROUP_DEFAULTS, new Set(), keyOf);
  assert.deepEqual(out.map((x) => (x.run ? "run" : x === fold ? "fold" : x[1])), ["run", "fold", "run"]);
});

test("with every group shown nothing changes", () => {
  const all = Object.fromEntries(GROUPS.map((g) => [g.id, "show"]));
  const list = entries(tool("Read"), tool("Bash"), tool("mcp__x__y"));
  assert.deepEqual(collapseRuns(list, all, new Set(), keyOf), list);
});

test("collapsing leaves the list it was given unchanged", () => {
  const list = entries(tool("Read"), tool("Bash"));
  const copy = [...list];
  collapseRuns(list, GROUP_DEFAULTS, new Set(), keyOf);
  assert.deepEqual(list, copy);
});

test("a run's summary counts its steps, then each group in the chips' order", () => {
  const run = entries(tool("Read"), tool("Bash"), tool("Grep"), tool("Bash"), tool("Read"), tool("Bash"), tool("Glob"));
  assert.equal(runSummary(run), "7 steps · 3 commands · 4 reading");
});

test("the summary's words are singular for one", () => {
  assert.equal(runSummary(entries(tool("Bash"))), "1 step · 1 command");
  assert.equal(runSummary(entries(tool("mcp__a__b"))), "1 step · 1 call");
  assert.equal(runSummary(entries(tool("mcp__a__b"), tool("mcp__a__c"))), "2 steps · 2 calls");
  assert.equal(runSummary(entries(tool("Read"))), "1 step · 1 reading");
  assert.equal(runSummary(entries(tool("Edit"))), "1 step · 1 change");
  assert.equal(runSummary(entries(tool("Agent"))), "1 step · 1 agent");
  assert.equal(runSummary(entries(tool("Skill"), tool("Monitor"))), "2 steps · 2 other");
  assert.equal(runSummary(entries(tool("Bash", { error: true }))), "1 step · 1 failed");
});

test("the summary follows the chips' order whatever order the calls came in", () => {
  const run = entries(tool("Skill"), tool("Read"), tool("mcp__a__b"), tool("Bash"), tool("Agent"), tool("Edit"), tool("Bash", { error: true }));
  assert.equal(runSummary(run), "7 steps · 1 failed · 1 change · 1 agent · 1 command · 1 call · 1 reading · 1 other");
});

test("a run is keyed by its first call's id, not its row's index", () => {
  const list = [[tool("Read", { id: "toolu_a" }), 4], [tool("Bash", { id: "toolu_b" }), 5]];
  const out = collapseRuns(list, GROUP_DEFAULTS, new Set(), (e) => runKey("t1", e));
  assert.equal(out[0].key, "run:t1:toolu_a");
  // A row with no call id (none today) falls back to its row id.
  assert.equal(runKey("t1", [{ kind: "tool", name: "Read" }, 7]), "run:t1:7");
});

test("after a /clear the rows at the same indexes are other calls, and their runs stay folded", () => {
  const keyOf = (e) => runKey("t1", e);
  const before = [[tool("Read", { id: "toolu_a" }), 0], [tool("Bash", { id: "toolu_b" }), 1]];
  const opened = new Set(before.map(keyOf));
  const after = [[tool("Read", { id: "toolu_x" }), 0], [tool("Grep", { id: "toolu_y" }), 1]];
  assert.equal(collapseRuns(after, GROUP_DEFAULTS, opened, keyOf)[0].open, false);
});

test("a run keyed by call ids is open while any of its calls was opened, as it grows or a call fails", () => {
  const keyOf = (e) => runKey("t1", e);
  const list = [[tool("Read", { id: "toolu_a" }), 0], [tool("Bash", { id: "toolu_b" }), 1]];
  const opened = new Set(list.map(keyOf));
  const grown = [...list, [tool("Grep", { id: "toolu_c" }), 2]];
  assert.deepEqual(collapseRuns(grown, GROUP_DEFAULTS, opened, keyOf)[0], { run: grown, key: "run:t1:toolu_a", open: true });
  const failed = [[tool("Read", { id: "toolu_a", error: true }), 0], ...grown.slice(1)];
  assert.deepEqual(collapseRuns(failed, GROUP_DEFAULTS, opened, keyOf)[1], { run: grown.slice(1), key: "run:t1:toolu_b", open: true });
});

test("forgetting an agent's runs drops its keys and keeps every other agent's", () => {
  const opened = new Set(["run:t1:toolu_a", "run:t1:toolu_b", "run:t12:toolu_c", "run:t2:toolu_d"]);
  forgetRuns(opened, "t1");
  assert.deepEqual([...opened], ["run:t12:toolu_c", "run:t2:toolu_d"]);
});

test("the settings Reset keeps the filter's groups and drops every other choice", () => {
  assert.deepEqual(lookReset({ size: 18, font: "mono", groups: { commands: "show" } }), { groups: { ...GROUP_DEFAULTS, commands: "show" } });
  assert.deepEqual(lookReset({ size: 18, tools: "hide" }), { groups: lookGroups({ tools: "hide" }) });
  assert.deepEqual(lookReset(null), { groups: GROUP_DEFAULTS });
});

// The chat's rows as render builds them: the last turn's work folded into runs, an earlier turn
// one fold until opened (then its work in runs too).
const chat = (earlier, last) => {
  const unfolded = new Set();
  const runsOpen = new Set();
  const keyOf = (e) => runKey("t1", e);
  const runs = (entries) => collapseRuns(entries, GROUP_DEFAULTS, runsOpen, keyOf);
  const build = () => [
    { work: earlier, key: "turn", open: unfolded.has("turn") }, ...(unfolded.has("turn") ? runs(earlier) : []),
    ...runs(last),
  ];
  const opens = [];
  const open = (fold) => {
    opens.push(fold.work ? "turn" : fold.key);
    if (fold.work) unfolded.add(fold.key);
    else for (const e of fold.run) runsOpen.add(keyOf(e));
  };
  return { build, open, opens };
};
const earlier = [[tool("Read", { id: "r1" }), 1], [tool("Edit", { id: "e1" }), 2], [tool("Grep", { id: "g1" }), 3]];
const last = [[{ kind: "user", text: "go" }, 4], [tool("Bash", { id: "b1" }), 5], [tool("Bash", { id: "b2" }), 6]];

test("seeking a row in a folded run opens that run", () => {
  const c = chat(earlier, last);
  const rows = seekRows(c.build, 6, c.open);
  assert.deepEqual(c.opens, ["run:t1:b1"]);
  assert.ok(rows.some((x) => Array.isArray(x) && x[1] === 6));
});

test("seeking a row in a run of a folded turn opens the turn, then the run", () => {
  const c = chat(earlier, last);
  const rows = seekRows(c.build, 3, c.open);
  assert.deepEqual(c.opens, ["turn", "run:t1:g1"]);
  assert.ok(rows.some((x) => Array.isArray(x) && x[1] === 3));
});

test("seeking a row the turn shows once open opens the turn only", () => {
  const c = chat(earlier, last);
  seekRows(c.build, 2, c.open);
  assert.deepEqual(c.opens, ["turn"]);
});

test("seeking a row already shown, or one not there, opens nothing", () => {
  const c = chat(earlier, last);
  assert.deepEqual(seekRows(c.build, 4, c.open), c.build());
  seekRows(c.build, 99, c.open);
  assert.deepEqual(c.opens, []);
});

// The header chips: one per group, lit for Show, dim for Collapse.
test("a chip's tooltip names its group, its tools and its state, and what a click does", () => {
  assert.equal(chipTip("commands", "collapse"), "Commands: Bash, PowerShell, BashOutput, KillShell — collapsed; click to show");
  assert.equal(chipTip("changes", "show"), "Changes: Edit, Write, MultiEdit, NotebookEdit — shown; click to collapse");
  assert.equal(chipTip("agents", "show"), "Agents: Agent, Task — shown; click to collapse");
  assert.match(chipTip("reading", "collapse"), /^Reading: Read, Grep, Glob, WebFetch, WebSearch, .* — collapsed; click to show$/);
  assert.match(chipTip("failed", "show"), /^Failed: any call whose result is an error — shown; click to collapse$/);
  assert.match(chipTip("mcp", "collapse"), /^MCP: .*mcp__.* — collapsed; click to show$/);
  assert.match(chipTip("other", "collapse"), /^Other: .*Skill.* — collapsed; click to show$/);
});

test("every group's tooltip lists the tools it holds", () => {
  for (const name of ["Edit", "Bash", "Read", "Grep", "Agent"]) {
    const group = groupOf(tool(name));
    assert.ok(chipTip(group, "show").includes(name), `${group} names ${name}`);
  }
});

test("the groups differ from the defaults once any one of them does", () => {
  assert.equal(groupsChanged({ ...GROUP_DEFAULTS }), false);
  assert.equal(groupsChanged(lookGroups(null)), false);
  assert.equal(groupsChanged({ ...GROUP_DEFAULTS, reading: "show" }), true);
  assert.equal(groupsChanged({ ...GROUP_DEFAULTS, failed: "collapse" }), true);
  assert.equal(groupsChanged(lookGroups({ tools: "hide" })), true);
});

test("the chips' row is as wide as its labels and the Reset, so it never moves when Reset shows", () => {
  const w = chipsWidth();
  // Seven chips and the Reset: each its label's characters plus padding and border, with a gap between.
  const labels = [...GROUPS.map((g) => g.label), "Reset"];
  const chars = labels.join("").length;
  assert.equal(w, chars * CHIP.char * CHIP.text + labels.length * 2 * (CHIP.padX + CHIP.border) + (labels.length - 1) * CHIP.gap);
  assert.ok(w > 300 && w < 520, `chips row ${w} px`);
  assert.ok(chipsWidth({ char: 7 }) > w);
});

test("a button is as wide as its label and its padding", () => {
  assert.equal(buttonWidth("Terminal"), 8 * CHIP.char * BUTTON.text + 2 * BUTTON.padX);
  assert.equal(buttonWidth(""), 2 * BUTTON.padX);
});

test("the header's other parts are measured from the header's own measures, the Terminal button only when it shows", () => {
  const icon = HEADER.icon + 2 * HEADER.iconPad;
  // Padding both sides, the state dot and its gap, then a gap and each icon (search, ⚙).
  const base = 2 * HEADER.padX + HEADER.dot + HEADER.gap + HEADER.icons * (HEADER.gap + icon);
  assert.equal(headerReserved(), base);
  assert.equal(headerReserved({ terminal: null }), base);
  assert.equal(headerReserved({ terminal: TERMINAL }), base + HEADER.gap + buttonWidth(TERMINAL));
  // Today's header: 12 px padding, an 8 px dot, 8 px gaps and two 14 px icons padded 4 px = 100 px.
  assert.equal(base, 100);
});

test("the chips sit on the subtitle line while the pane leaves the subtitle its room, else on their own line", () => {
  const stacked = headerReserved();
  const beside = headerReserved({ terminal: TERMINAL });
  // The person's ~720 px stacked pane: on the subtitle line; beside a Terminal button it needs more.
  assert.equal(chipsFit(720, stacked), true);
  assert.equal(chipsFit(720, beside), false);
  // Narrower than chips, the reserved parts and the subtitle's minimum: their own line.
  assert.equal(chipsFit(480, stacked), false);
  // The edge: exactly the room needed fits; a pixel less does not.
  for (const reserved of [stacked, beside]) {
    const need = reserved + chipsWidth() + SUBTITLE_GAP + SUBTITLE_MIN;
    assert.equal(chipsFit(need, reserved), true);
    assert.equal(chipsFit(need - 1, reserved), false);
  }
  // About 695 px stacked, about 781 px with the Terminal button.
  assert.ok(Math.abs(stacked + chipsWidth() + SUBTITLE_GAP + SUBTITLE_MIN - 695.2) < 0.01);
  assert.ok(Math.abs(beside + chipsWidth() + SUBTITLE_GAP + SUBTITLE_MIN - 780.8) < 0.01);
  // Not measured yet: the subtitle line.
  assert.equal(chipsFit(undefined, stacked), true);
});

test("on the subtitle line the chips keep their room, so a fork note gives way instead of moving them", () => {
  // chipsFit takes no note: a note that comes and goes never moves the chips between lines.
  assert.equal(chipsFit.length, 2);
  // The title column keeps the chips and their gap; the subtitle and then the note give way.
  assert.equal(chipsRoom(), chipsWidth() + SUBTITLE_GAP);
  // Wherever the chips fit inline, the title column can hold them with the subtitle's minimum to spare
  // (the most a note takes there), at the edge exactly.
  for (const reserved of [headerReserved(), headerReserved({ terminal: TERMINAL })]) {
    for (const width of [300, 600, 695.2, 700, 781, 1200]) {
      if (!chipsFit(width, reserved)) continue;
      assert.ok(width - reserved - chipsRoom() >= SUBTITLE_MIN, `${width} px`);
    }
  }
});
