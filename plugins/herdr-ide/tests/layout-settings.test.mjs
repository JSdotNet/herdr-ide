// The Backlog layout settings (mods/backlog-area/layout-settings.js) against the real layout.
//   node --test plugins/herdr-ide/tests/layout-settings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PARTS,
  SETTINGS_FILE,
  applyTo,
  canTurnOff,
  effectiveSettings,
  hiddenBySource,
  isOn,
  layoutCommands,
  settingsFrom,
  settingsPath,
  settingsText,
  withPart,
} from "../mods/backlog-area/layout-settings.js";
import { AGENT_SETTINGS_COMMAND, SETTINGS_TAB, SETTINGS_TABS, SOURCES_COMMAND, settingsTabFrom } from "../mods/backlog-area/buttons.js";
import { sourcesFrom } from "../mods/backlog-area/sources-settings.js";
import { AGENTS } from "../mods/backlog-agents/agents.js";
import { MENU_MODES, MENU_STACK } from "../mods/backlog-area/menu-modes.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const AREA = path.join(ROOT, "mods", "backlog-area");
const LAYOUT = JSON.parse(fs.readFileSync(path.join(ROOT, "layouts", "backlog.json"), "utf8"));
const fresh = () => structuredClone(LAYOUT);

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

const off = (...ids) => ids.reduce((s, id) => withPart(s, id, false), settingsFrom(null));
const cmd = (command, args) => ({ command, args });

// --- 1. A pure module whose parts are the layout's -----------------------------------------------

test("the module imports nothing from herdr, gpui or Node", () => {
  const text = fs.readFileSync(path.join(AREA, "layout-settings.js"), "utf8");
  assert.doesNotMatch(text, /\bfrom\s+["'](herdr|gpui[^"']*|node:[^"']*|fs(\/promises)?|path)["']/);
  assert.doesNotMatch(text, /\bimport\s*\(/, "no dynamic import either");
  assert.doesNotMatch(text, /\brequire\s*\(/);
});

test("every part, rail and stack names a node of layouts/backlog.json, and the session is never a part", () => {
  assert.ok(PARTS.length > 0);
  assert.ok(Object.isFrozen(PARTS));
  const ids = PARTS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  assert.ok(!ids.includes("session"), "the session is always on");
  for (const part of PARTS) {
    assert.ok(find(LAYOUT, part.id), `${part.id} is in the layout`);
    assert.equal(typeof part.label, "string");
    assert.equal(typeof part.group, "string");
    if (part.rail) assert.ok(find(LAYOUT, part.rail), `${part.rail} is in the layout`);
    if (part.stack) {
      const stack = find(LAYOUT, part.stack);
      assert.equal(stack?.type, "stack", `${part.stack} is a stack`);
      assert.ok(stack.children.some((c) => c.id === part.id), `${part.id} is a child of ${part.stack}`);
    }
    if (part.parent) {
      assert.ok(ids.includes(part.parent), `${part.id}'s parent ${part.parent} is a part`);
      assert.ok(find(find(LAYOUT, part.parent), part.id), `${part.id} sits inside ${part.parent}`);
    }
  }
  for (const id of ["topbar", "sidebar", "backlog-shaping", "backlog-agents", "backlog-projects", "tools", "changes", "devbook", "artifacts", "plan", "delivery", "evidence", "factory", "queue"]) {
    assert.ok(ids.includes(id), `${id} is listed`);
  }
});

test("the menu's bell mode is no switch of its own: it goes with the Menu", () => {
  assert.equal(PARTS.some((p) => p.id === "backlog-notifications"), false);
  assert.ok(find(LAYOUT, "backlog-notifications"), "the mode is in the layout");
});

test("the Menu's parts are Work's lists; the switcher, its stack and the modes are no parts", () => {
  const menu = PARTS.filter((p) => p.parent === "sidebar").map((p) => p.id);
  assert.deepEqual(menu, ["backlog-shaping", "backlog-agents", "backlog-projects"]);
  for (const id of menu) assert.ok(find(find(LAYOUT, "menu-work"), id), `${id} sits in Work`);
  for (const id of [MENU_STACK, ...MENU_MODES.map((m) => m.child)]) {
    assert.equal(PARTS.some((p) => p.id === id || p.stack === id), false, `${id} has no switch`);
  }
});

test("Layout settings leave the menu's mode alone, in either mode", () => {
  for (const active of MENU_MODES.map((m) => m.child)) {
    const tree = fresh();
    find(tree, MENU_STACK).active = active;
    const all = [settingsFrom(null), off("backlog-shaping", "backlog-agents"), off("sidebar")];
    for (const s of all) {
      for (const c of layoutCommands(s, tree)) {
        assert.notEqual(c.args.stack, MENU_STACK, "no select on the menu stack");
        assert.ok(![MENU_STACK, ...MENU_MODES.map((m) => m.child)].includes(c.args.id), `${c.command} ${c.args.id}`);
      }
    }
    assert.equal(find(applyTo(tree, layoutCommands(off("sidebar"), tree)), MENU_STACK).active, active);
  }
  assert.equal(canTurnOff(off("backlog-shaping", "backlog-agents"), "backlog-projects"), false, "the last Work list stays");
});

test("the Top bar's switch says that it carries the notifications", () => {
  const topbar = PARTS.find((p) => p.id === "topbar");
  assert.equal(topbar.note, "Turning the Top bar off also stops notifications, the menu's needs-you badges and the Reviews poll.");
  assert.deepEqual(PARTS.filter((p) => p.note).map((p) => p.id), ["topbar"]);
});

test("the settings live under the app home's backlog folder", () => {
  assert.equal(SETTINGS_FILE, "backlog/layout-settings.json");
  assert.equal(settingsPath("C:\\Users\\me\\.config\\herdr-app\\"), "C:/Users/me/.config/herdr-app/backlog/layout-settings.json");
  assert.equal(settingsPath("/home/me/.config/herdr-app"), "/home/me/.config/herdr-app/backlog/layout-settings.json");
});

// --- 2. Reading the file --------------------------------------------------------------------------

test("a missing, malformed or partial file reads as everything on", () => {
  for (const given of [null, undefined, "", "{not json", "[]", "42", {}, { parts: null }, { parts: [] }]) {
    const s = settingsFrom(given);
    for (const part of PARTS) assert.equal(isOn(s, part.id), true, `${JSON.stringify(given)}: ${part.id} on`);
  }
  const partial = settingsFrom(JSON.stringify({ parts: { queue: false, bogus: false, tools: "no", topbar: true } }));
  assert.equal(isOn(partial, "queue"), false);
  assert.equal(isOn(partial, "tools"), true, "a non-boolean value reads as on");
  assert.equal(isOn(partial, "topbar"), true);
  assert.equal(isOn(partial, "sidebar"), true, "a missing part reads as on");
  assert.ok(!("bogus" in partial.parts), "an unknown key is dropped");
});

test("a file from when Activity was a part reads cleanly, its old part dropped", () => {
  assert.ok(!PARTS.some((p) => p.id === "session-sidebar"), "Activity is no part");
  const stored = { parts: { topbar: true, sidebar: true, "session-sidebar": false, tools: true, queue: false } };
  const s = settingsFrom(JSON.stringify(stored));
  assert.ok(!("session-sidebar" in s.parts), "the retired key is dropped");
  assert.equal(isOn(s, "queue"), false, "the rest still reads");
  assert.doesNotMatch(settingsText(s), /session-sidebar/, "the next write leaves it out");
  assert.deepEqual(layoutCommands(s, fresh()), [cmd("layout.hide", { id: "queue" })], "no command for the retired column");
});

test("the settings round-trip through settingsText", () => {
  for (const s of [settingsFrom(null), off("queue", "topbar"), off("changes", "devbook", "backlog-agents")]) {
    const text = settingsText(s);
    assert.ok(text.endsWith("\n"));
    assert.deepEqual(settingsFrom(text), s);
    assert.equal(settingsText(settingsFrom(text)), text, "the text is stable");
  }
});

test("a file turning off every tab of a group reads with the first back on", () => {
  const s = settingsFrom({ parts: { changes: false, devbook: false, artifacts: false, plan: false, delivery: false, evidence: false, factory: false } });
  assert.equal(isOn(s, "changes"), true);
  assert.equal(isOn(s, "devbook"), false);
});

// --- 3. The layout commands -----------------------------------------------------------------------

test("all on against the shipped layout changes nothing", () => {
  assert.deepEqual(layoutCommands(settingsFrom(null), fresh()), []);
});

test("a part that is off is hidden, and its rail with it", () => {
  // Queue as shipped: shown, rail hidden.
  assert.deepEqual(layoutCommands(off("queue"), fresh()), [cmd("layout.hide", { id: "queue" })]);
  // Queue collapsed: hidden, rail shown.
  const collapsed = fresh();
  find(collapsed, "queue").hidden = true;
  find(collapsed, "queue-rail").hidden = false;
  assert.deepEqual(layoutCommands(off("queue"), collapsed), [cmd("layout.hide", { id: "queue-rail" })]);
  assert.deepEqual(layoutCommands(off("topbar"), fresh()), [cmd("layout.hide", { id: "topbar" })]);
});

test("on start a collapsed area that is on stays collapsed", () => {
  const collapsed = fresh();
  find(collapsed, "queue").hidden = true;
  find(collapsed, "queue-rail").hidden = false;
  assert.deepEqual(layoutCommands(settingsFrom(null), collapsed), []);
});

test("turning a part back on shows it and leaves its rail hidden", () => {
  const tree = applyTo(fresh(), layoutCommands(off("queue"), fresh()));
  assert.equal(find(tree, "queue").hidden, true);
  const on = settingsFrom(null);
  assert.deepEqual(layoutCommands(on, tree, { changed: "queue" }), [cmd("layout.show", { id: "queue" })]);
  // From collapsed: shown, and the rail it collapsed to hidden.
  const collapsed = fresh();
  find(collapsed, "queue").hidden = true;
  find(collapsed, "queue-rail").hidden = false;
  assert.deepEqual(layoutCommands(on, collapsed, { changed: "queue" }), [
    cmd("layout.show", { id: "queue" }),
    cmd("layout.hide", { id: "queue-rail" }),
  ]);
});

test("a toggle touches only the part it changed", () => {
  const s = off("queue", "topbar");
  assert.deepEqual(layoutCommands(s, fresh(), { changed: "topbar" }), [cmd("layout.hide", { id: "topbar" })]);
});

test("a second run against the resulting tree returns no commands", () => {
  const cases = [
    [off("queue", "topbar", "sidebar"), null],
    [off("changes", "backlog-agents", "queue"), null],
    [off("tools", "changes"), null],
    [settingsFrom(null), "queue"],
    [off("changes"), "changes"],
  ];
  for (const [s, changed] of cases) {
    let tree = fresh();
    if (changed === "queue") {
      find(tree, "queue").hidden = true;
      find(tree, "queue-rail").hidden = false;
    }
    const first = layoutCommands(s, tree, { changed });
    assert.ok(first.length > 0, "the first run does something");
    tree = applyTo(tree, first);
    assert.deepEqual(layoutCommands(s, tree, { changed }), [], `idempotent for ${JSON.stringify(s)} / ${changed}`);
    assert.deepEqual(layoutCommands(s, tree), [], "and a start after it");
  }
});

test("a child keeps its own setting while its column is off", () => {
  const s = off("backlog-agents", "sidebar");
  const tree = applyTo(fresh(), layoutCommands(s, fresh()));
  assert.equal(find(tree, "sidebar").hidden, true);
  assert.equal(find(tree, "backlog-agents").hidden, true);
  const back = withPart(s, "sidebar", true);
  const shown = applyTo(tree, layoutCommands(back, tree, { changed: "sidebar" }));
  assert.notEqual(find(shown, "sidebar").hidden, true);
  assert.equal(find(shown, "backlog-agents").hidden, true, "Agents stays off");
});

test("applyTo leaves the tree it is given unchanged", () => {
  const tree = fresh();
  applyTo(tree, [cmd("layout.hide", { id: "queue" })]);
  assert.deepEqual(tree, LAYOUT);
});

// --- 4. The tool tabs and the guards --------------------------------------------------------------

test("hiding the active tool tab selects the first shown tab", () => {
  assert.equal(find(LAYOUT, "tool-tabs").active, "changes");
  assert.deepEqual(layoutCommands(off("changes"), fresh(), { changed: "changes" }), [
    cmd("layout.hide", { id: "changes" }),
    cmd("layout.select", { stack: "tool-tabs", child: "devbook" }),
  ]);
  assert.deepEqual(layoutCommands(off("changes", "devbook"), fresh()), [
    cmd("layout.hide", { id: "changes" }),
    cmd("layout.hide", { id: "devbook" }),
    cmd("layout.select", { stack: "tool-tabs", child: "artifacts" }),
  ]);
  // Hiding a tab that is not active selects nothing.
  assert.deepEqual(layoutCommands(off("delivery"), fresh()), [cmd("layout.hide", { id: "delivery" })]);
  assert.deepEqual(layoutCommands(off("evidence"), fresh()), [cmd("layout.hide", { id: "evidence" })]);
});

test("the last shown tool tab and the last Work list cannot be turned off", () => {
  const tabs = off("changes", "devbook", "artifacts", "plan", "delivery", "factory");
  assert.equal(canTurnOff(tabs, "evidence"), false);
  assert.throws(() => withPart(tabs, "evidence", false), /last/);
  assert.equal(canTurnOff(off("changes", "devbook", "artifacts", "plan", "factory"), "evidence"), true, "Delivery is still on");
  assert.equal(canTurnOff(tabs, "tools"), true, "the column itself may go");
  const menu = off("backlog-shaping", "backlog-agents");
  assert.equal(canTurnOff(menu, "backlog-projects"), false);
  assert.throws(() => withPart(menu, "backlog-projects", false), /Projects is the last Work list shown; turn Menu off instead\./);
  assert.equal(canTurnOff(menu, "sidebar"), true);
  assert.equal(canTurnOff(settingsFrom(null), "changes"), true);
  // Turning one back on lifts the guard.
  assert.equal(canTurnOff(withPart(tabs, "changes", true), "evidence"), true);
});

test("an unknown part or the session cannot be changed", () => {
  assert.equal(canTurnOff(settingsFrom(null), "session"), false);
  assert.throws(() => withPart(settingsFrom(null), "session", false));
  assert.throws(() => withPart(settingsFrom(null), "nope", true));
});

test("withPart leaves the settings it is given unchanged", () => {
  const s = settingsFrom(null);
  withPart(s, "queue", false);
  assert.equal(isOn(s, "queue"), true);
});

// --- 4b. The parts a source hides ------------------------------------------------------------------

const sourcesWith = (kind, value) => sourcesFrom({ [kind]: value }, true);

test("each kind off hides its parts alone, and on again brings back what the person had", () => {
  const expected = { questions: [], entries: [], queue: ["queue"], sessions: [] };
  const person = off("topbar", "changes");
  for (const [kind, parts] of Object.entries(expected)) {
    const sources = sourcesWith(kind, "off");
    assert.deepEqual(PARTS.filter((p) => hiddenBySource(sources, p.id)).map((p) => p.id), parts, kind);
    const hidden = effectiveSettings(person, sources);
    assert.deepEqual(PARTS.filter((p) => !isOn(hidden, p.id)).map((p) => p.id), ["topbar", "changes", ...parts], kind);
    const before = applyTo(fresh(), layoutCommands(person, fresh()));
    const without = applyTo(before, layoutCommands(person, before, { sources }));
    for (const id of parts) assert.equal(find(without, id).hidden, true);
    const back = applyTo(without, layoutCommands(person, without, { sources: sourcesWith(kind, "backlog") }));
    assert.deepEqual(back, before, `${kind} on again`);
  }
  assert.deepEqual(person, off("topbar", "changes"), "the person's settings are untouched");
  assert.deepEqual(effectiveSettings(person, null), person, "nothing is hidden before the sources are read");
});

test("a source off hides a collapsed Queue's rail too, and a second run does nothing", () => {
  const collapsed = fresh();
  find(collapsed, "queue").hidden = true;
  find(collapsed, "queue-rail").hidden = false;
  const sources = sourcesWith("queue", "off");
  const commands = layoutCommands(settingsFrom(null), collapsed, { sources });
  assert.deepEqual(commands, [cmd("layout.hide", { id: "queue-rail" })]);
  assert.deepEqual(layoutCommands(settingsFrom(null), applyTo(collapsed, commands), { sources }), []);
});

test("a source on again leaves a part the person turned off, and a collapsed one, as they are", () => {
  const sources = sourcesWith("queue", "backlog");
  const gone = applyTo(fresh(), layoutCommands(off("queue"), fresh()));
  assert.deepEqual(layoutCommands(off("queue"), gone, { sources }), []);
  const collapsed = fresh();
  find(collapsed, "queue").hidden = true;
  find(collapsed, "queue-rail").hidden = false;
  assert.deepEqual(layoutCommands(settingsFrom(null), collapsed, { sources }), []);
});

test("a source changed under full screen shows nothing until full screen is left", () => {
  const full = applyTo(fresh(), [cmd("layout.hide", { id: "queue" }), cmd("layout.hide", { id: "sidebar" })]);
  assert.deepEqual(layoutCommands(settingsFrom(null), full, { sources: sourcesWith("queue", "backlog"), full: true }), []);
});

test("sources leave a last tool tab on, and a group left with nothing shows its first", () => {
  const last = off("changes", "devbook", "artifacts", "plan", "delivery", "evidence");
  for (const kind of ["questions", "entries", "queue", "sessions"]) {
    assert.equal(isOn(effectiveSettings(last, sourcesWith(kind, "off")), "factory"), true, kind);
  }
  const none = { parts: Object.fromEntries(PARTS.map((p) => [p.id, p.stack !== "tool-tabs"])) };
  const shown = effectiveSettings(none, sourcesWith("queue", "off"));
  assert.equal(isOn(shown, "changes"), true);
  assert.equal(isOn(shown, "devbook"), false);
});

// --- 5. The dialog's entry points -----------------------------------------------------------------

test("backlog-area opens as a dialog from the palette", () => {
  const mod = JSON.parse(fs.readFileSync(path.join(AREA, "mod.json"), "utf8"));
  assert.equal(mod.place, "none");
  assert.equal(mod.overlay?.kind, "dialog");
  assert.ok(mod.overlay.width > 0 && mod.overlay.height > 0);
  const entry = (mod.palette ?? []).find((e) => e.title === "Backlog layout settings");
  assert.ok(entry, "the palette entry exists");
  assert.equal(entry.command, "mod.open");
  assert.deepEqual(entry.args, { name: "backlog-area" });
});

test("the Menu footer opens the dialog beside Settings", () => {
  const main = fs.readFileSync(path.join(AREA, "main.js"), "utf8");
  assert.match(main, /id\("layout-settings"\)/);
  assert.match(main, /run\("mod\.open",\s*\{\s*name:\s*"backlog-area"\s*\}\)/);
  assert.match(main, /run\("app\.settings"\)/, "Settings still opens herdr's settings");
  assert.ok(fs.existsSync(path.join(AREA, "layout.svg")));
});

// --- 6. One Backlog settings dialog: Layout, Agents, Repositories, Sources, Mods ----------------------------------------

test("the dialog opens on the tab asked for just before, else Layout", () => {
  const now = 1_000_000;
  assert.deepEqual([...SETTINGS_TABS], ["layout", "agents", "repositories", "sources", "mods"]);
  assert.equal(settingsTabFrom(undefined, now), "layout");
  assert.equal(settingsTabFrom({ tab: "agents", at: now - 500 }, now), "agents");
  assert.equal(settingsTabFrom({ tab: "agents", at: now - 60_000 }, now), "layout", "a stale ask is ignored");
  assert.equal(settingsTabFrom({ tab: "elsewhere", at: now }, now), "layout");
  assert.equal(settingsTabFrom({ tab: null, at: 0 }, now), "layout", "the cleared ask");
});

test("the palette's Backlog agents settings and the Agents gear open the dialog's Agents tab", () => {
  const area = JSON.parse(fs.readFileSync(path.join(AREA, "mod.json"), "utf8"));
  const entry = (area.palette ?? []).find((e) => e.title === "Backlog agents settings");
  assert.ok(entry, "backlog-area offers the entry");
  assert.equal(entry.command, `backlog-area.${AGENT_SETTINGS_COMMAND}`);
  const main = fs.readFileSync(path.join(AREA, "main.js"), "utf8");
  assert.match(main, /command === AGENT_SETTINGS_COMMAND\) openSettings\("agents"\)/);

  const agentsDir = path.join(ROOT, "mods", "backlog-agents");
  const agents = JSON.parse(fs.readFileSync(path.join(agentsDir, "mod.json"), "utf8"));
  assert.equal(agents.overlay, undefined, "backlog-agents opens no dialog of its own");
  assert.ok(!(agents.palette ?? []).some((e) => e.title === "Backlog agents settings"), "one palette entry, not two");
  const agentsMain = fs.readFileSync(path.join(agentsDir, "main.js"), "utf8");
  assert.ok(agentsMain.includes(`const SETTINGS_TAB = "${SETTINGS_TAB}"`), "the gear writes the key the dialog reads");
  assert.match(agentsMain, /setShared\(SETTINGS_TAB, \{ tab: "agents"[^}]*\}\);\s*run\("mod\.open", \{ name: "backlog-area" \}\)/);
});

test("the palette's Backlog sources opens the dialog's Sources tab", () => {
  const area = JSON.parse(fs.readFileSync(path.join(AREA, "mod.json"), "utf8"));
  assert.equal(area.palette.find((e) => e.title === "Backlog sources")?.command, `backlog-area.${SOURCES_COMMAND}`);
  const main = fs.readFileSync(path.join(AREA, "main.js"), "utf8");
  assert.match(main, /command === SOURCES_COMMAND\) openSettings\(SOURCES_TAB\)/);
});

test("the Layout tab draws a part a source hides off, with no click", () => {
  const main = fs.readFileSync(path.join(AREA, "main.js"), "utf8");
  const drawn = main.slice(main.indexOf("if (hiddenBySource(all, part.id))"), main.indexOf("const locked = on"));
  assert.match(drawn, /"Off in Sources"/);
  assert.match(drawn, /switchView\(t, false\)/);
  assert.doesNotMatch(drawn, /on_click/);
});

test("the Agents tab lists backlog-agents' agents, by key, title and the plugin each requires", () => {
  const main = fs.readFileSync(path.join(AREA, "main.js"), "utf8");
  const listed = [...main.slice(main.indexOf("AGENT_FOLDERS = Object.freeze(")).matchAll(/\{ key: "([^"]+)", title: "([^"]+)"(?:, requires: "([^"]+)")? \}/g)]
    .slice(0, AGENTS.length).map(([, key, title, requires]) => ({ key, title, requires: requires ?? null }));
  assert.deepEqual(listed, AGENTS.map(({ key, title, requires }) => ({ key, title, requires: requires ?? null })));
});

test("the Agents tab draws an agent that requires a plugin only while some Claude folder has it installed", () => {
  const main = fs.readFileSync(path.join(AREA, "main.js"), "utf8");
  assert.equal((main.match(/shownAgents\(AGENT_FOLDERS, this\.agentSettings\.installed\)/g) ?? []).length, 3, "folders, accounts, models");
  assert.doesNotMatch(main, /AGENT_FOLDERS\.(map|flatMap)\(/);
  assert.match(main, /installedAnywhere\(AGENT_FOLDERS, claudeFolders\(settings, home\(\)\)/);
});
