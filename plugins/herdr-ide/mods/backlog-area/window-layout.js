// The window's layout as every backlog-area copy changes it: collapse, full screen, and the person's
// layout settings with what the sources hide (./layout-settings.js, ./source-choices.js).

import { mkdir } from "fs/promises";
import { appHome, checking, exec, focused, layout, panes, readTextFile, run, shared, setShared, writeTextFile } from "herdr";
import { questionsOffCommands } from "./buttons.js";
import { applyTo, effectiveSettings, find, layoutCommands, settingsFrom, settingsPath, settingsText, shownAfterFull } from "./layout-settings.js";
import { SourceChoices } from "./source-choices.js";
import { sourcesPath } from "./sources-settings.js";
import { backlogSetUp } from "./backlog-set-up.js";
import { unexpectedOf } from "./unexpected.js";

const unexpected = unexpectedOf("backlog-area", { appHome, checking, exec, readTextFile });

const AREAS = ["sidebar", "session", "tools", "queue"];
// The area shown full screen: { area, shown: [ids hidden on the way in], zoomed: pane | null }.
export const FULL = "backlog.full";

export const rail = (area) => `${area}-rail`;
export const tree = () => layout();
const exists = (id) => find(tree(), id) !== null;
export const hidden = (id) => find(tree(), id)?.hidden === true;
export const runCommand = (c) => { if (c) run(c.command, c.args); };

export function collapse(area) {
  if (!hidden(area)) run("layout.toggle", { id: area });
  if (hidden(rail(area))) run("layout.toggle", { id: rail(area) });
}

export function expand(area) {
  if (shared(FULL)) leaveFull();
  if (hidden(area)) run("layout.toggle", { id: area });
  if (!hidden(rail(area))) run("layout.toggle", { id: rail(area) });
}

function enterFull(area) {
  const shown = AREAS.filter((a) => a !== area)
    .flatMap((a) => [a, rail(a)])
    .filter((id) => exists(id) && !hidden(id));
  for (const id of shown) run("layout.hide", { id });
  // A fixed-width area (the Menu) would keep its px with the rest of the row empty: it takes a
  // weight while full screen and its px back on the way out.
  const px = find(tree(), area)?.size?.px ?? null;
  if (px !== null) run("layout.resize", { id: area, weight: 1 });
  let zoomed = null;
  if (area === "session") {
    const f = focused();
    const mine = panes().filter((p) => p.tab === f?.tab);
    const pane = mine.find((p) => p.pane === f?.pane);
    if (pane && mine.length > 1 && !pane.zoomed) {
      run("pane.zoom", { pane: pane.pane });
      zoomed = pane.pane;
    }
  }
  setShared(FULL, { area, shown, zoomed, px });
}

// Answers the ids it showed again.
function leaveFull() {
  const full = shared(FULL);
  if (!full) return [];
  const shown = shownAfterFull(full.shown, tree(), effective);
  if (full.px !== null && full.px !== undefined) run("layout.resize", { id: full.area, px: full.px });
  for (const id of shown) run("layout.show", { id });
  if (full.zoomed && panes().find((p) => p.pane === full.zoomed)?.zoomed) run("pane.zoom", { pane: full.zoomed });
  setShared(FULL, null);
  return shown;
}

// What an area strip's full screen button does: out of full screen when this area has it, else
// into it, out of another's first.
export function toggleFull(area) {
  if (shared(FULL)?.area === area) leaveFull();
  else {
    leaveFull();
    enterFull(area);
  }
}

// The person's layout settings, as stored (`text`, the snapshot a write must still match) and read.
export async function loadLayoutSettings() {
  const text = await readTextFile(settingsPath(appHome())).catch(() => null);
  return { text, settings: settingsFrom(text) };
}

// Keeps the settings, unless the file changed since `text` was read (rejects then).
export async function saveLayoutSettings(text, settings) {
  const next = settingsText(settings);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(settingsPath(appHome()), next, text);
  return next;
}

// The window's sources, which every copy of this mod shares, the dialog included.
let windowSources = null;
export const sources = () => (windowSources ??= new SourceChoices({
  read: () => readTextFile(sourcesPath(appHome())),
  write: async (text, previous) => {
    await mkdir(`${appHome()}/backlog`, { recursive: true });
    await writeTextFile(sourcesPath(appHome()), text, previous);
  },
  backlogSetUp,
  share: setShared,
  apply: async () => applyLayout((await loadLayoutSettings()).settings),
  failed: unexpected,
}));

// The layout settings last applied, the sources counted in (./layout-settings.js effectiveSettings).
let effective = null;

// While the sources were never read, a start leaves the layout as herdr restored it, so no part a source
// hides comes up; the read that succeeds applies it.
// `tree` is herdr's layout() unless a toggle passes the one leaving full screen leaves.
export function applyLayout(settings, changed = null, tree = layout()) {
  const { all } = sources();
  if (all === null && changed === null) return;
  effective = effectiveSettings(settings, all);
  const commands = layoutCommands(settings, tree, { changed, sources: all, full: Boolean(shared(FULL)) });
  for (const c of [...commands, ...questionsOffCommands(tree, sources().on("questions"))]) runCommand(c);
}

// Leaves full screen and answers the layout as it is once out of it: the areas full screen hid are
// shown again whether or not layout() reflects those commands yet.
export function outOfFull() {
  const shown = leaveFull().map((id) => ({ command: "layout.show", args: { id } }));
  return shown.length > 0 ? applyTo(layout(), shown) : layout();
}
