// One area of the Backlog layout (layouts/backlog.json): its header strip with full screen and
// collapse, or, with props.rail, the 36 px rail it collapses to. props: { area, label, rail?, stack?,
// full?, activity? } — full: false drops the full screen button (the Queue); activity: true (the
// Session header) adds the Activity button, which shows or hides the Activity pane on the right of
// the Session column (`layout.toggle`, ./buttons.js activityButton) and reads as active while it
// shows. On the Session area's pages — the Notifications page and a pull request's — that header draws
// no Chat, Terminal or Activity, and the pane is hidden until the pages are left (activityOnPage). The strip names no area: what the area shows
// already says it, so `label` is the rail's text and the buttons' tooltips. With props.footer it is
// instead the Menu's footer: one row, Add machine with the layout settings and Settings buttons
// beside it. With props.modes (the Menu's header) the strip starts with the Menu's mode switcher
// (./menu-modes.js), left of its buttons, and the Menu's rail draws one icon per mode with its count.
// Opened as an overlay it is the Backlog settings dialog, in five tabs (./buttons.js SETTINGS_TABS).
// Layout (that button, or the palette's "Backlog layout settings", the way back while the Menu is
// off): a switch per part of the layout (./layout-settings.js), kept in
// <app home>/backlog/layout-settings.json and applied at once; the first copy to start applies the
// stored settings once per app start. Agents (the Agents header's gear, or the palette's "Backlog agents
// settings"): each long-running agent's folder, the accounts — Claude config folders a start runs
// under, with the account each agent, each repository and each profile uses — and the permission
// profiles, kept in <app home>/backlog/agent-settings.json (./agent-settings.js, backlog-agents'
// copy) — and the GitHub account gh runs as per shown repository, kept in
// <app home>/backlog/github-accounts.json (./github-accounts.js) — and the IDE's pickup quotas and
// Stop all, kept in <app home>/backlog/quotas.json (./quotas.js). Repositories: the IDE's own list of
// repositories, each with its short name, clone folder and whether it is shown, kept in
// <app home>/backlog/repositories.json (./repositories.js); while it is empty the tab offers the ones
// the IDE already knows (./find-repositories.js). Sources: which kinds
// of data come from Backlog, kept in <app home>/backlog/sources.json (./source-choices.js); a kind that
// is off hides the parts that show it (./layout-settings.js, ./menu-modes.js). Mods: the mods'
// self-update (./mods-update.js), offered when the installed herdr-ide plugin is newer than the
// stamp the last copy left: one click runs the plugin's scripts/install-mods.mjs. Never on its own.
// With props.stack the strip also draws one tab per child of that stack, by its `title`: herdr-app
// 0.1.20 takes a stack `header` only as an object naming a mod, not the "tabs" shorthand.
//
// The layout pairs every area column `<area>` with a hidden block `<area>-rail`. Collapsing
// toggles both (`layout.toggle`); the session and tool columns are weights, so they take the
// width. Full screen hides every other area and rail (`layout.hide`) and shows them again on the
// way out (`layout.show`), giving a fixed-width area a weight meanwhile (`layout.resize`); the session area also zooms the focused pane of a split tab
// (`pane.zoom`). The session header switches its Chat / Terminal stack (`layout.select`).
//
// props.scope says what the area covers (./scope.js). "session": the Session header carries an accent
// underline and names the session it shows, which its Activity pane shows too. The Queue's strip
// carries the Dispatch switch, drawn from what backlog-queue publishes and handed back to it as a
// request (DISPATCH), since only that mod talks to Backlog.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Popover } from "gpui-base";
import { exists as fileExists, mkdir, readdir, readFile } from "fs/promises";
import os from "os";
import { agents, appHome, checking, closeOverlay, exec, home, nextCommand, pickFolder, focused, props, readTextFile, run, shared, setShared, spaces, terminals, theme, updates, window as app, writeTextFile } from "herdr";
import { badge, button as buttonStyle, fonts, message as messageStyle, palette, sectionHeader } from "./backlog-theme.js";
import { PARTS, canTurnOff, effectiveSettings, find, hiddenBySource, isOn, settingsFrom, withPart } from "./layout-settings.js";
import { COUNT_FIELDS, LABELS as QUOTA_LABELS, TOKEN_FIELDS, parseQuota, quotaShown, quotasFrom, quotasPath, quotasText, withQuota } from "./quotas.js";
import { newestPluginIn, stampFrom, stampPath, updateState, updateText } from "./mods-update.js";
import {
  DEFAULT_ACCOUNT, EFFORTS as AGENT_EFFORTS, MODELS as AGENT_MODELS, MODES, accountUses, accountWarnings, claudeFolders, ensurePluginCacheFile, settingsFrom as agentSettingsFrom, settingsPath as agentSettingsPath,
  settingsText as agentSettingsText, withAccount, withAgentAccount, withAgentModel, withFolder, withProfile, withRepositoryAccount, withoutAccount,
} from "./agent-settings.js";
import { claudeFiles } from "./claude-files.js";
import { installedAnywhere, shownAgents } from "./installed-plugins.js";
import { folderProblem, inBatches, inspect, offerOf } from "./find-repositories.js";
import { REPOSITORIES_CHANGED, REPOSITORIES_TAB, entryOf, folderOf, listFrom, listText, repositoriesPath, shownOf, withChange, withRepository, withoutRepository } from "./repositories.js";
import { accountsFromStatus, choiceFor, choiceState, choicesFrom, choicesText, githubAccountsPath, withChoice } from "./github-accounts.js";
import { MENU_STARTED, railButtons, selectMode, startReset, switcherButtons } from "./menu-modes.js";
import { PICKED_REVIEW, SELECTED, backToReview, followedSessionName, sessionHeaderKind, sessionHeaderName, sessionHeaderTip } from "./scope.js";
import { CONTENT, autoCollapse, emptyLabel, holdsOpen, shownTabs, tabMark, toolKey, warmTab } from "./tool-tabs.js";
import {
  AGENT_SETTINGS_COMMAND, ANSWER_COMMAND, answerWrites, NEW_SESSION_COMMAND, notificationsCommands, opensNotifications,
  TOOLS_FULL_COMMAND, NEW_SESSION_VIEW, SETTINGS_TAB, SETTINGS_TABS, SOURCES_COMMAND, SOURCES_TAB,
  REVIEW_COMMAND, REVIEW_VIEW, ACTIVITY_HELD, activityButton, activityOnPage, onPage, sessionTabs, commandCopy, headerButtons, settingsTabFrom,
} from "./buttons.js";
import { CHECK_MS, NOT_FOUND } from "./source-choices.js";
import { FULL, applyLayout, collapse, expand, hidden, loadLayoutSettings, outOfFull, rail, runCommand, saveLayoutSettings, sources, toggleFull, tree } from "./window-layout.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-area", { appHome, checking, exec, readTextFile });

// What backlog-queue publishes for the rail's count.
const QUEUE = "backlog.queue";
// What the top bar's bell publishes: the menu's bell counts its `count` (./menu-modes.js).
const NEEDS_YOU = "backlog.needsYou";
// What the top bar's Reviews poll publishes: the Reviews mode counts its `count` (./menu-modes.js).
const REVIEWS = "backlog.reviews";
// The Dispatch switch's click, for backlog-queue to carry out: { paused, at }.
const DISPATCH = "backlog.queue.dispatch";
const VIEWS = { stack: "views" };
// The app start whose first copy last applied the layout settings. shared() is persisted, so
// the flag holds a token of this start rather than `true`: a restart applies them again. The
// module runs once for every copy, so START is one token per app start (./menu-modes.js startReset
// compares it too).
const APPLIED = "backlog.layoutApplied";
const START = `${Date.now()}-${Math.random()}`;
// An account's Claude folder, read wherever it is (./claude-files.js, backlog-agents' copy).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists: fileExists }, readTextFile, exec, home: home() });

// The Tool panes' stack, whose tabs the tools header draws.
const TOOL_TABS = "tool-tabs";
// How often the tools header checks which tabs have content, and warms at most one pending tab
// (./tool-tabs.js warmTab).
const TOOLS_TICK_MS = 1_000;
// How long a warmed tab stays selected: at least one frame, so herdr shows its block and starts its
// copy, which then keeps running hidden and reports for every later session.
const WARM_DWELL_MS = 50;
// How often the Session header checks whether a page (the Notifications page, a pull request's) was
// opened or left (./buttons.js activityOnPage): any mod's layout.select does either, so there is no one call to hook.
const PAGE_TICK_MS = 250;

// The Tool panes tabs to draw now: the ones Layout settings has on (`on`, not hidden) that have
// content for what the panes follow — the picked session, a question's own evidence, or the focused
// agent — by the reports the panes publish (./tool-tabs.js shownTabs). `select`: the tab to select
// when the active one is not drawn.
function toolTabsNow() {
  const stack = find(tree(), TOOL_TABS);
  const on = (stack?.children ?? []).filter((c) => !c.hidden && c.id).map((c) => c.id);
  const selected = shared(SELECTED);
  const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
  const key = toolKey(selected, agent);
  const { tabs, select } = shownTabs(on, shared(CONTENT), key, stack?.active ?? null, selected?.evidence ?? []);
  return { stack, on, selected, key, tabs, select };
}

// Opens the Backlog settings dialog on one of its tabs (./buttons.js settingsTabFrom).
function openSettings(tab) {
  setShared(SETTINGS_TAB, { tab, at: Date.now() });
  run("mod.open", { name: "backlog-area" });
}

// Shows backlog-sessions' New session view in the Session area, expanding the area first.
export function openNewSession() {
  expand("session");
  run("layout.select", { ...NEW_SESSION_VIEW });
}

// Shows backlog-notify's Notifications page in the Session area, expanding the area first (and
// leaving full screen), and switches the Menu to its bell mode. The question it shows is the one
// written to backlog.selectedQuestion just before by whoever ran the command: the top bar's bell, a
// toast, the palette, a Notifications row.
export function openNotifications() {
  expand("session");
  for (const c of notificationsCommands()) runCommand(c);
}

// Shows backlog-reviews' page of the pull request written to backlog.selectedReview just before by a
// row of the Menu's Reviews mode, expanding the Session area first (and leaving full screen). The
// Menu stays in its Reviews mode.
export function openReview() {
  expand("session");
  run("layout.select", { ...REVIEW_VIEW });
}

// Shows one of the Menu's modes (./menu-modes.js): the stack's child, nothing else, so the Session
// area and the tool panes stay as they are. From the rail it opens the Menu first.
function showMode(id, { open = false } = {}) {
  if (open) expand("sidebar");
  runCommand(selectMode(id));
}

// Puts the Menu back in Work once per app start, from whichever copy starts first
// (./menu-modes.js startReset): herdr keeps a stack's child across restarts.
function resetMenu() {
  const was = shared(MENU_STARTED);
  const { started, command } = startReset(tree(), was, START);
  if (started !== was) setShared(MENU_STARTED, started);
  runCommand(command);
}

// Keeps the Activity pane off the pages and brings it back after (./buttons.js).
function fitActivity() {
  if (app()?.visible === false) return;
  const was = shared(ACTIVITY_HELD) === true;
  const { held, command } = activityOnPage(tree(), was);
  if (held !== was) setShared(ACTIVITY_HELD, held);
  if (command) run(command.command, command.args);
}

const message = (e) => String(e?.message ?? e);

// The installed herdr-ide plugin, the newest in ~/.claude and the accounts' folders, and the
// mods' stamp, read once per dialog open and after an update: { plugin, state } (./mods-update.js
// updateState).
async function loadModsUpdate() {
  const { settings } = await loadAgentSettings();
  const plugin = await newestPluginIn(claudeFolders(settings, home()), claudeFs.readText);
  const stamp = await readTextFile(stampPath(appHome())).catch(() => null);
  return { plugin, state: updateState(plugin, stampFrom(stamp)) };
}

const NEWLINE = /\r?\n/;

// The script's JSON summary as one line for the dialog, failures first.
function updateFailure(summary, fallback) {
  const failed = (summary?.checks ?? []).filter((c) => !c.ok).map((c) => `${c.name} failed its check`);
  const all = [...(summary?.errors ?? []), ...failed];
  return all.length > 0 ? all.join("; ") : fallback;
}

// The person's agent settings, as stored (`text`, the snapshot a write must still match) and read.
async function loadAgentSettings() {
  const text = await readTextFile(agentSettingsPath(appHome())).catch(() => null);
  return { text, settings: agentSettingsFrom(text, { home: home() }) };
}

// The IDE's quotas, as stored (`text`, the snapshot a write must still match) and read (quotasFrom).
async function loadQuotas() {
  const text = await readTextFile(quotasPath(appHome())).catch(() => null);
  return { text, read: quotasFrom(text) };
}

// Keeps the quotas, unless the file changed since `text` was read (rejects then).
async function saveQuotas(text, quotas) {
  const next = quotasText(quotas);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(quotasPath(appHome()), next, text);
  return next;
}

// What each quota's box says beside it.
const QUOTA_NOTES = {
  dailyTokens: "Uncached tokens the sessions herdr started may spend in a UTC day",
  itemCapTokens: "Uncached tokens one entry's sessions may spend in all",
  sessions: "Sessions running at once, a plan's own included",
  plans: "Plan sessions running at once",
};

// Keeps the agent settings, unless the file changed since `text` was read (rejects then).
async function saveAgentSettings(text, settings) {
  const next = agentSettingsText(settings);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(agentSettingsPath(appHome()), next, text);
  return next;
}

// The settings file `--settings` names when a profile's plugin-cache switch is on, an account's own
// (Default's when none), written when missing or changed. Its path, or null when it could not be written.
const pluginCacheFile = (account = null) => ensurePluginCacheFile({
  appHome: appHome(),
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
  account,
  home: home(),
}).catch(() => null);

// What each account's folder lacks to run the agents: a login (.credentials.json, or an
// oauthAccount in its .claude.json; unchecked on macOS, whose keychain is not read), the
// herdr-ide plugin. By id. A folder outside the home folder is not read at all — herdr would
// refuse it with a message — and is warned about for that alone.
// installedAnywhere over the Agents tab's agents and every Claude folder an agent may start under
// (~/.claude and the accounts'): an agent's rows show while some account has its plugin, so it can be
// moved there. A failure reads as nothing installed, so those rows stay away.
const installedOf = (settings) => installedAnywhere(AGENT_FOLDERS, claudeFolders(settings, home()), { readText: claudeFs.readText }).catch((e) => (unexpected("read installed plugins", e), new Map()));

async function accountWarningsOf(settings) {
  const out = {};
  for (const a of settings.accounts) {
    const credentials = await claudeFs.exists(`${a.configDir}/.credentials.json`);
    const claudeJson = await claudeFs.readText(`${a.configDir}/.claude.json`);
    const installedText = await claudeFs.readText(`${a.configDir}/plugins/installed_plugins.json`);
    out[a.id] = accountWarnings({ credentials, claudeJson, installedText, platform: os.platform() });
  }
  return out;
}

// The GitHub account chosen per repository, as stored (`text`, the snapshot a write must still
// match) and read (./github-accounts.js).
async function loadGithubChoices() {
  const text = await readTextFile(githubAccountsPath(appHome())).catch(() => null);
  return { text, choices: choicesFrom(text) };
}

// Keeps the choices, unless the file changed since `text` was read (rejects then).
async function saveGithubChoices(text, choices) {
  const next = choicesText(choices);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(githubAccountsPath(appHome()), next, text);
  return next;
}

// The repository list as stored (`text`, the snapshot a write must still match) and read
// (./repositories.js listFrom).
async function loadRepositories() {
  try {
    const text = await readTextFile(repositoriesPath(appHome()));
    return { text, ...listFrom(text) };
  } catch (e) {
    unexpected("read repositories", e);
    return { text: null, state: "broken", repositories: [], problem: message(e) };
  }
}

// Keeps the list, unless the file changed since `text` was read (rejects then), and tells the mods.
async function saveRepositories(text, repositories) {
  const next = listText(repositories);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(repositoriesPath(appHome()), next, text);
  setShared(REPOSITORIES_CHANGED, { at: Date.now() });
  return next;
}

// The recent start folders New session publishes (backlog-sessions' view.js).
const RECENT_FOLDERS = "backlog.recentFolders";

// The repositories the IDE already knows and the list has not: the clones under herdr's terminals,
// spaces and recent starts, the ones Reviews last read, and those an account was chosen for.
async function findRepositories(listed) {
  const reviews = await readTextFile(`${appHome()}/backlog/reviews.json`).catch(() => null);
  let projects = [];
  try {
    projects = JSON.parse(reviews ?? "null")?.projects ?? [];
  } catch {}
  const { settings } = await loadAgentSettings();
  const { choices } = await loadGithubChoices();
  const recent = shared(RECENT_FOLDERS);
  return offerOf({
    listed,
    // A space or terminal on another machine names a folder that is not on this one.
    folders: [...terminals().filter((x) => !String(x.address ?? "").includes("/")).map((x) => x.cwd), ...spaces().filter((s) => !s.machine).map((s) => s.folder), ...(Array.isArray(recent) ? recent : [])],
    names: [...(Array.isArray(projects) ? projects : []), ...[...Object.keys(settings.repositories), ...Object.keys(choices)].map((repository) => ({ repository }))],
  }, { exec });
}

// The accounts gh is signed in with on github.com. `gh auth status --json hosts` answers no token;
// its stderr is never shown. Rejects when gh cannot be run.
async function loadGithubAccounts() {
  const r = await exec("gh", ["auth", "status", "--json", "hosts"], { timeout: 20000 });
  const accounts = accountsFromStatus(r.stdout);
  if (accounts.length === 0 && r.code !== 0) {
    const plain = await exec("gh", ["auth", "status"], { timeout: 20000 });
    return accountsFromStatus(`${plain.stdout ?? ""}\n${plain.stderr ?? ""}`);
  }
  return accounts;
}

// The long-running agents whose folder the Agents tab sets: backlog-agents' agents.js AGENTS, by
// key, title and the plugin each requires (tests/layout-settings.test.mjs holds the two lists
// together). One that requires a plugin has rows only while it is installed (./installed-plugins.js).
export const AGENT_FOLDERS = Object.freeze([
  { key: "orchestrator", title: "Orchestrator", requires: "backlog-herdr" },
  { key: "tend-brain", title: "tend-brain", requires: "backlog-tools" },
  { key: "goal-tracker", title: "Goal tracker", requires: "backlog-tools" },
  { key: "assistant", title: "Assistant" },
]);
const PROFILE_TEXT = {
  agents: ["Long-running agents", "The agents above and each repository's project manager. Its account serves an agent or a project manager with none of its own."],
  entries: ["Entry sessions", "Sessions the orchestrator dispatches and execute-plan starts, each in its own worktree. Its account serves a repository with none of its own, and is New session's default."],
};
const MODE_TEXT = { acceptEdits: "Accept edits", auto: "Auto", dontAsk: "Don't ask" };
const TAB_TEXT = { layout: "Layout", agents: "Agents", repositories: "Repositories", sources: "Sources", mods: "Mods" };

// A muted note under a section or a list.
const hint = (t, text) => div().flex_none().px(8).pt(2).pb(4).text_size(11).text_color(t.muted).child(text);

// An on/off switch, drawn alike everywhere in the dialog.
const switchView = (t, on) => div().w(34).h(18).flex_none().rounded(9).p(2).flex().items_center()
  .bg(on ? t.accent : t.background).border(1).border_color(on ? t.accent : t.border)
  .when(on, (el) => el.justify_end())
  .child(div().size(12).rounded(6).bg(on ? t.background : t.muted));

// Where a switch that cannot go off says why.
const GUARD = { sidebar: "The last Work list shown: turn the Menu off instead.", tools: "The last tool tab shown: turn Tool panes off instead." };

export default class Area extends View {
  // A dialog copy (props.overlay) is the Backlog settings dialog. Every other copy hears the palette's
  // New session and Backlog agents settings (mod.json), and only the first header or rail shown
  // (./buttons.js commandCopy) runs them. The first to start puts the Menu back in Work and
  // applies the stored layout settings, once per app start.
  init(_props, cx) {
    const p = props() ?? {};
    if (p.overlay) return this.initDialog(cx);
    if (checking()) return;
    resetMenu();
    // The tools header keeps the active tab among the ones drawn, and collapses the area to its rail
    // while no tab has content (Decision N1, ./tool-tabs.js autoCollapse).
    if (p.area === "tools" && !p.rail && p.stack === TOOL_TABS) {
      this.collapsedBy = null;
      this.toolsKey = undefined;
      // When the header began following toolsKey, and, per tab, when it began waiting on that tab's
      // report (./tool-tabs.js holdsOpen, warmTab). Kept in this copy, not in shared state: another
      // layout starts the panes fresh and this header with them, so the waits start over too.
      this.toolsSince = 0;
      this.pendingSince = {};
      // The tabs this copy warmed: herdr keeps a started copy alive while its block is in the layout,
      // so a tab is warmed once, not once per session, and a slow report never flickers it again.
      this.warmed = new Set();
      this.warming = false;
      cx.timer.every(TOOLS_TICK_MS, (cx) => this.toolsTick(cx));
    }
    if (p.area === "session" && !p.rail && !p.footer) {
      cx.timer.every(PAGE_TICK_MS, () => fitActivity());
    }
    // Whichever copy starts first applies the settings, as resetMenu does: a source hides its parts
    // with the Session area collapsed too. A start that cannot apply them leaves the layout as herdr
    // restored it.
    const applies = shared(APPLIED) !== START;
    if (applies) setShared(APPLIED, START);
    cx.spawn(async (cx) => {
      try {
        await sources().start();
        if (applies) applyLayout((await loadLayoutSettings()).settings);
      } catch (e) { unexpected("apply layout", e); }
      cx.notify();
    });
    cx.timer.every(CHECK_MS, (cx) => {
      cx.spawn(async () => {
        try {
          await sources().check();
        } catch (e) { unexpected("look for backlog", e); }
      });
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const { area, rail: isRail } = props() ?? {};
        const mine = area ? `${area}-${isRail ? "rail" : "head"}` : null;
        if (mine && commandCopy(tree()) === mine) {
          if (command === NEW_SESSION_COMMAND) openNewSession();
          else if (opensNotifications(command)) {
            await sources().start();
            if (!sources().on("questions")) openSettings(SOURCES_TAB);
            else {
              if (command === ANSWER_COMMAND) for (const [key, value] of answerWrites()) setShared(key, value);
              openNotifications();
            }
          }
          else if (command === REVIEW_COMMAND) openReview();
          else if (command === AGENT_SETTINGS_COMMAND) openSettings("agents");
          else if (command === SOURCES_COMMAND) openSettings(SOURCES_TAB);
        }
        // Full screen changes which copies show, so the first shown copy could change between two
        // copies' reads and the toggle run twice. The Tool panes' own strip shows in both states.
        if (command === TOOLS_FULL_COMMAND && mine === "tools-head") toggleFull("tools");
        cx.notify();
      }
    });
  }

  toolsTick(cx) {
    if (app()?.visible === false) return;
    // A warm-up in flight owns the active tab until it restores it.
    if (this.warming) return;
    const now = toolTabsNow();
    if (!now.stack) return;
    // Full screen, or the Tool panes off in Layout settings (the area and its rail both hidden):
    // the rule leaves the area, and its active tab, as they are.
    const collapsed = hidden("tools");
    if (shared(FULL) || (collapsed && hidden(rail("tools")))) return;
    if (now.select) run("layout.select", { stack: TOOL_TABS, child: now.select });
    const at = Date.now();
    // Another session or question: an area the person held open with nothing to show is the
    // rule's again, and every tab's wait on its report starts over.
    if (now.key !== this.toolsKey) {
      this.toolsKey = now.key;
      this.toolsSince = at;
      this.pendingSince = {};
      if (this.collapsedBy === "held") this.collapsedBy = null;
    }
    // A tab turned on since, or never waited on for this key, waits from now; a warmed one never
    // waits again.
    for (const id of now.on) if (!(id in this.pendingSince) && !this.warmed.has(id)) this.pendingSince[id] = at;
    // Not on a tick that just selected a tab: the active tab read before it no longer stands.
    if (!collapsed && !now.select) this.warm(cx, now, at);
    const pending = holdsOpen(now.on, shared(CONTENT), now.key, this.toolsSince, at);
    const next = autoCollapse(now.on.map((id) => now.tabs.includes(id)), this.collapsedBy, collapsed, pending);
    this.collapsedBy = next.collapsedBy;
    if (next.action === "collapse") collapse("tools");
    else if (next.action === "expand") expand("tools");
  }

  // Shows one pending tab for WARM_DWELL_MS so herdr starts its pane, then gives the person's tab
  // back (./tool-tabs.js warmTab). Only from an open area, never full screen or a hidden window
  // (toolsTick's guard): herdr starts no copy whose block cannot show. A tab the person picked
  // meanwhile is theirs and stays.
  warm(cx, now, at) {
    const tab = warmTab(now.on, shared(CONTENT), now.key, now.stack.active ?? null, this.pendingSince, at);
    if (!tab) return;
    delete this.pendingSince[tab];
    this.warmed.add(tab);
    const back = now.stack.active ?? null;
    this.warming = true;
    run("layout.select", { stack: TOOL_TABS, child: tab });
    cx.spawn(async (cx) => {
      try {
        await cx.sleep(WARM_DWELL_MS);
        if (back && find(tree(), TOOL_TABS)?.active === tab) run("layout.select", { stack: TOOL_TABS, child: back });
      } finally {
        this.warming = false;
      }
    });
  }

  // --- The Backlog settings dialog -------------------------------------------------------------

  initDialog(cx) {
    this.overlay = props().overlay;
    this.tab = "layout";
    this.dialog = { text: null, settings: settingsFrom(null), loaded: false, busy: false, error: null };
    // `installed`: key → whether the plugin an agent requires is installed where it starts.
    this.agentSettings = { text: null, settings: agentSettingsFrom(null), loaded: false, busy: false, error: null, note: null, warnings: {}, installed: new Map() };
    // The Agents tab's boxes: a new account's name, a repository to choose an account for, and one
    // per account to rename it (by id, made by syncAccountNames, never as drawn).
    this.newAccount = InputState.new({ placeholder: "Account name, e.g. Work" });
    this.newRepository = InputState.new({ placeholder: "owner/name" });
    this.accountNames = new Map();
    this.mods = { loaded: false, plugin: null, state: updateState(null, null), busy: false, error: null, info: null };
    // The Agents tab's pickup quotas: the file as read, and one box per number, Enter keeping it.
    this.quotas = { text: null, read: quotasFrom(null), loaded: false, busy: false, error: null };
    this.quotaBoxes = new Map([...TOKEN_FIELDS, ...COUNT_FIELDS].map((field) => {
      const state = InputState.new({ placeholder: "None" });
      state.on("submit", (_e, cx) => { if (cx) this.keepQuotaBox(cx, field); });
      return [field, state];
    }));
    // The Repositories tab: the list as read, what is wrong with each kept clone folder by
    // repository, and the repositories offered while the list is empty ({ ...entry, on }; null while
    // git is asked). Its boxes: an owner/name to add, and one per repository for its short name.
    this.repos = { text: null, state: "missing", repositories: [], problem: null, loaded: false, busy: false, error: null, note: null, warnings: {}, offer: [] };
    this.newListed = InputState.new({ placeholder: "owner/name" });
    this.aliasBoxes = new Map();
    // GitHub account per shown repository: gh's accounts (null when gh could not be read: choices
    // show unchecked) and the stored choices; `drop` is the repository whose dropdown is open.
    this.github = { text: null, choices: {}, accounts: null, loaded: false, busy: false, error: null, drop: null };
    // The Sources tab; what it shows is sources()'s.
    this.sourcesTabState = { loaded: false, busy: false, error: null };
    if (checking()) return;
    this.tab = settingsTabFrom(shared(SETTINGS_TAB));
    setShared(SETTINGS_TAB, { tab: null, at: 0 });
    cx.spawn(async (cx) => {
      Object.assign(this.dialog, await loadLayoutSettings(), { loaded: true });
      cx.notify();
    });
    this.readSources(cx);
    this.newAccount.on("submit", (_e, cx) => { if (cx) this.addAccount(cx); });
    this.newRepository.on("submit", (_e, cx) => { if (cx) this.addRepository(cx); });
    cx.spawn(async (cx) => {
      Object.assign(this.agentSettings, await loadAgentSettings(), { loaded: true });
      this.syncAccountNames({ reset: true });
      this.agentSettings.installed = await installedOf(this.agentSettings.settings);
      this.agentSettings.warnings = await accountWarningsOf(this.agentSettings.settings).catch((e) => (unexpected("check accounts", e), {}));
      cx.notify();
    });
    this.newListed.on("submit", (_e, cx) => { if (cx) this.addListed(cx); });
    cx.spawn(async (cx) => {
      const d = this.repos;
      Object.assign(d, await loadRepositories(), { loaded: true });
      this.syncAliases({ reset: true });
      const offering = d.repositories.length === 0 && d.problem === null;
      if (offering) d.offer = null;
      cx.notify();
      if (!offering) return this.checkFolders(cx);
      const offer = await this.findOffer();
      // The list may have grown while git was asked.
      d.offer = offer.filter((r) => !entryOf(d.repositories, r.repository));
      cx.notify();
    });
    cx.spawn(async (cx) => this.loadGithub(cx));
    cx.spawn(async (cx) => {
      Object.assign(this.quotas, await loadQuotas(), { loaded: true });
      this.syncQuotaBoxes();
      cx.notify();
    });
    cx.spawn(async (cx) => {
      try {
        Object.assign(this.mods, await loadModsUpdate());
      } catch (e) {
        unexpected("read mods version", e);
        this.mods.error = `Could not read the mods' version: ${message(e)}`;
      }
      this.mods.loaded = true;
      cx.notify();
    });
  }

  // Copies the installed plugin's mods into herdr through its install-mods.mjs, only on this click.
  // herdr reloads each mod as its files change; backlog-area, this dialog, goes last.
  updateMods(cx) {
    const m = this.mods;
    if (m.busy || !m.state.available || !m.plugin) return;
    m.busy = true;
    m.error = null;
    m.info = null;
    const script = `${m.plugin.installPath}/scripts/install-mods.mjs`;
    cx.spawn(async (cx) => {
      try {
        // An install whose folder is gone: say so rather than node's error.
        if ((await claudeFs.readText(script)) === null) {
          throw new Error(`herdr-ide ${m.plugin.version} has no scripts/install-mods.mjs at ${m.plugin.installPath}: its install folder is gone. Update the plugin, or run install-herdr.ps1`);
        }
        const r = await exec("node", [script, "--home", appHome(), "--json"], { timeout: 120000 });
        let summary = null;
        try {
          summary = JSON.parse(String(r.stdout ?? "").trim().split(NEWLINE).pop() ?? "");
        } catch {}
        if (r.code === 0 && summary?.stamped) m.info = `Updated to ${summary.version}: ${summary.copied.length} copied and checked.`;
        else m.error = `Not updated: ${updateFailure(summary, String(r.stderr || r.stdout || `exit ${r.code}`).trim())}`;
      } catch (e) {
        unexpected("update mods", e);
        m.error = `Not updated: ${message(e)}`;
      }
      try {
        Object.assign(m, await loadModsUpdate());
      } catch (e) { unexpected("read mods version", e); }
      m.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  // The Mods tab: one status line, Update only while the plugin is newer than the stamp or there is
  // none, a muted note on what Update does, then the last update's outcome.
  modsTab(t) {
    const m = this.mods;
    const { available } = m.state;
    return v_flex().id("backlog-mods").flex_none().gap(6)
      .child(h_flex().flex_none().min_h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).text_color(available ? t.foreground : t.muted)
          .child(m.loaded ? updateText(m.state) : "Reading the mods' version…"))
        .when(available, (el) => el.child(buttonStyle(div().id("mods-update"), { primary: true }).flex_none()
          .when(m.busy, (b) => b.opacity(0.5))
          .when(!m.busy, (b) => b.cursor_pointer().on_click((_e, cx) => this.updateMods(cx)))
          .child(m.busy ? "Updating…" : "Update"))))
      .when(available && !m.busy, (el) => el.child(hint(t, "Update copies the plugin's mods into herdr, which reloads them.")))
      .when(m.info !== null, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { tone: "info", marker: div() })
        .child(div().flex_1().min_w(0).child(m.info))))
      .when(m.error !== null, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(m.error))));
  }

  // Turns one part on or off: out of full screen first, so leaving it later re-shows nothing the
  // person turned off, then kept, then applied. A change refused or a file changed elsewhere since
  // it was read leaves the layout and the stored settings as they were, and says why.
  toggle(cx, id, on) {
    const d = this.dialog;
    if (d.busy || !d.loaded) return;
    let next;
    try {
      next = withPart(d.settings, id, on);
    } catch (e) {
      unexpected("change layout", e);
      d.error = message(e);
      cx.notify();
      return;
    }
    d.busy = true;
    d.error = null;
    cx.spawn(async (cx) => {
      let kept = false;
      try {
        d.text = await saveLayoutSettings(d.text, next);
        d.settings = next;
        kept = true;
        applyLayout(next, id, outOfFull());
      } catch (e) {
        unexpected("keep layout", e);
        if (kept) d.error = `Kept, but not applied: ${message(e)}. It applies on the next start.`;
        else {
          Object.assign(d, await loadLayoutSettings());
          d.error = `Not kept: ${message(e)}. The settings were read again; try once more.`;
        }
      }
      d.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  // The sources read again, so the tab shows the file as it is and Backlog is looked for.
  readSources(cx) {
    const d = this.sourcesTabState;
    if (d.busy) return;
    d.busy = true;
    d.error = null;
    cx.spawn(async (cx) => {
      try {
        await sources().load();
      } catch (e) {
        unexpected("apply sources", e);
        d.error = `Read, but not applied: ${message(e)}. It applies on the next start.`;
      }
      Object.assign(d, { loaded: true, busy: false });
      cx.notify();
    });
  }

  chooseSource(cx, kind, value) {
    const d = this.sourcesTabState;
    if (d.busy || !d.loaded) return;
    d.busy = true;
    d.error = null;
    cx.spawn(async (cx) => {
      d.error = await sources().choose(kind, value);
      d.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  // The Sources tab: per kind of Backlog data its label, its choice, and what hides while it is off.
  sourcesTab(t) {
    if (!this.sourcesTabState.loaded) return hint(t, "Reading the sources…");
    const row = (r) => v_flex().id(`source-${r.id}`).flex_none().py(4)
      .child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_color(r.value === "off" ? t.muted : t.foreground).child(r.label))
        .when(r.unchosen, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("Not chosen")))
        .child(this.segmented(t, `source-${r.id}`, [["backlog", "Backlog"], ["off", "Off"]], r.value, (cx, value) => this.chooseSource(cx, r.id, value))))
      .child(hint(t, r.note));
    return v_flex().id("backlog-sources").flex_none()
      .when(sources().setUp === false, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { tone: "info", marker: div() })
        .child(div().flex_1().min_w(0).child(NOT_FOUND))))
      .children(sources().rows().map(row))
      .child(hint(t, "Off reads nothing of that kind from Backlog and hides what is named under it. A choice applies at once."));
  }

  partRow(t, part) {
    const { all } = sources();
    const settings = effectiveSettings(this.dialog.settings, all);
    const on = isOn(settings, part.id);
    if (hiddenBySource(all, part.id)) {
      return h_flex().id(`part-${part.id}`).flex_none().h(32).px(8).gap(8).items_center().opacity(0.5)
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(part.label))
        .child(div().flex_none().text_size(11).text_color(t.muted).child("Off in Sources"))
        .child(switchView(t, false));
    }
    const locked = on && !canTurnOff(settings, part.id);
    const row = h_flex().id(`part-${part.id}`).flex_none().h(32).px(8).gap(8).items_center()
      .when(Boolean(part.parent), (el) => el.pl(26))
      .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => this.toggle(cx, part.id, !on)))
      .when(locked, (el) => el.opacity(0.5).tooltip(GUARD[part.parent] ?? "This part cannot be turned off."))
      .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child(part.label))
      .child(switchView(t, on));
    // A part whose switch does more than show and hide it says so under the switch.
    if (!part.note) return row;
    return v_flex().id(`part-${part.id}-with-note`).flex_none()
      .child(row)
      .child(div().id(`part-${part.id}-note`).px(8).pb(6).text_size(11).text_color(t.muted).child(part.note));
  }

  // The Layout tab: one list, each column a row and its parts indented under it.
  layoutTab(t) {
    return v_flex().id("layout-parts").flex_none()
      .children(PARTS.map((p) => this.partRow(t, p)))
      .child(hint(t, "A switch applies at once and on every start. With the Menu off, the palette's Backlog layout settings opens this dialog."));
  }

  // Applies one agent-settings change and keeps it. A change refused (the home folder, a mode not
  // offered) or a file changed elsewhere since it was read leaves the stored settings as they were,
  // and says why.
  // `note` is said once it is kept (what a removal released), and `onKept` runs only then, so a
  // box is cleared only by a save that succeeded. Answers whether the save started.
  changeAgents(cx, apply, note = null, onKept = null) {
    const d = this.agentSettings;
    if (d.busy || !d.loaded) return false;
    let next;
    try {
      next = apply(d.settings);
    } catch (e) {
      unexpected("change agents", e);
      d.error = message(e);
      cx.notify();
      return false;
    }
    d.busy = true;
    d.error = null;
    d.note = null;
    cx.spawn(async (cx) => {
      try {
        const accountsBefore = JSON.stringify(d.settings.accounts);
        d.text = await saveAgentSettings(d.text, next);
        d.settings = next;
        d.note = note;
        this.syncAccountNames();
        onKept?.();
        if (next.agents.pluginCache || next.entries.pluginCache) {
          for (const account of [null, ...next.accounts]) {
            if (!(await pluginCacheFile(account))) d.error = "A plugin-cache settings file could not be written.";
          }
        }
        if (JSON.stringify(next.accounts) !== accountsBefore) d.warnings = await accountWarningsOf(next).catch((e) => (unexpected("check accounts", e), {}));
        d.installed = await installedOf(next);
      } catch (e) {
        unexpected("keep agents", e);
        Object.assign(d, await loadAgentSettings());
        this.syncAccountNames({ reset: true });
        d.installed = await installedOf(d.settings);
        d.error = `Not kept: ${message(e)}. The settings were read again; try once more.`;
      }
      d.busy = false;
      cx.notify();
    });
    cx.notify();
    return true;
  }

  chooseFolder(cx, agent) {
    cx.spawn(async (cx) => {
      const picked = await pickFolder({ prompt: `Use for ${agent.title}` }).catch(() => null);
      if (picked) this.changeAgents(cx, (s) => withFolder(s, agent.key, picked, { home: home() }));
    });
  }

  folderRow(t, agent) {
    const folder = this.agentSettings.settings.folders[agent.key] ?? null;
    return h_flex().id(`folder-${agent.key}`).flex_none().h(32).px(8).gap(8).items_center()
      .child(div().w(100).flex_none().truncate().child(agent.title))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(folder ? t.foreground : t.muted)
        .child(folder ?? "Not set: Start asks for one"))
      .child(buttonStyle(div().id(`choose-${agent.key}`)).flex_none().h(24).text_size(11).on_click((_e, cx) => this.chooseFolder(cx, agent)).child("Choose…"))
      .when(folder !== null, (el) => el.child(buttonStyle(div().id(`clear-${agent.key}`)).flex_none().h(24).text_size(11)
        .on_click((_e, cx) => this.changeAgents(cx, (s) => withFolder(s, agent.key, null)))
        .child("Clear")));
  }

  // Adds an account named in its box, in the Claude folder the person picks for it.
  addAccount(cx) {
    const name = this.newAccount.value().trim();
    if (!name) {
      this.agentSettings.error = "Name the account first, then choose its Claude folder.";
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      const picked = await pickFolder({ prompt: `Claude folder for ${name}` }).catch(() => null);
      if (!picked) return;
      this.changeAgents(cx, (s) => withAccount(s, { name, configDir: picked }, { home: home() }), null, () => this.newAccount.set_value(""));
    });
  }

  // Removes an account; whatever chose it falls back to its default account, and the tab says which.
  removeAccount(cx, account) {
    const uses = accountUses(this.agentSettings.settings, account.id);
    const note = uses.length > 0 ? `${account.name} removed: ${uses.join(", ")} now use their default account (Default unless another is set).` : null;
    this.changeAgents(cx, (s) => withoutAccount(s, account.id), note);
  }

  // A repository typed in its box gets the first account, to change from there.
  addRepository(cx) {
    const name = this.newRepository.value().trim();
    const first = this.agentSettings.settings.accounts[0];
    if (!first) return;
    this.changeAgents(cx, (s) => withRepositoryAccount(s, name, first.id), null, () => this.newRepository.set_value(""));
  }

  // One rename box per account, Enter keeping the name. herdr refuses InputState.new during render,
  // so the boxes are made here, once the accounts are read and after each save or re-read, and the
  // render only looks them up. A box keeps what is typed in it; a re-read resets it to the stored name.
  syncAccountNames({ reset = false } = {}) {
    const accounts = this.agentSettings.settings.accounts;
    const ids = new Set(accounts.map((a) => a.id));
    for (const id of [...this.accountNames.keys()]) if (!ids.has(id)) this.accountNames.delete(id);
    for (const account of accounts) {
      const kept = this.accountNames.get(account.id);
      if (kept) {
        if (reset && kept.value() !== account.name) kept.set_value(account.name);
        continue;
      }
      const state = InputState.new({ placeholder: "Name", value: account.name });
      state.on("submit", (_e, cx) => { if (cx) this.changeAgents(cx, (s) => withAccount(s, { id: account.id, name: state.value() }, { home: home() })); });
      this.accountNames.set(account.id, state);
    }
  }

  // A segmented choice: `options` as [value, label], the current one selected.
  segmented(t, id, options, current, pick) {
    return h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.background).border(1).border_color(t.border)
      .children(options.map(([value, label]) => div().id(`${id}-${value ?? "inherit"}`).px(8).h(22).flex().items_center().rounded(5).text_size(12).cursor_pointer()
        .when(current === value, (el) => el.bg(t.selected).text_color(t.foreground))
        .when(current !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
        .on_click((_e, cx) => pick(cx, value))
        .child(label)));
  }

  accountOptions() {
    return [[DEFAULT_ACCOUNT.id, DEFAULT_ACCOUNT.name], ...this.agentSettings.settings.accounts.map((a) => [a.id, a.name])];
  }

  inputBox(t, state) {
    return Input.new(state).w_full().h(24).px(6).rounded(5).border_1().border_color(t.input).bg(t.background);
  }

  accountRow(t, account) {
    const warnings = this.agentSettings.warnings?.[account.id] ?? [];
    return v_flex().flex_none()
      .child(h_flex().id(`account-${account.id}`).flex_none().h(32).px(8).gap(8).items_center()
        .child(div().w(140).flex_none().child(this.accountNames.has(account.id)
          ? this.inputBox(t, this.accountNames.get(account.id))
          : div().truncate().child(account.name)))
        .child(div().flex_1().min_w(0).truncate().text_size(12).child(account.configDir))
        .child(buttonStyle(div().id(`remove-account-${account.id}`)).flex_none().h(24).text_size(11)
          .on_click((_e, cx) => this.removeAccount(cx, account))
          .child("Remove")))
      .when(warnings.length > 0, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText)
        .child(`Its folder: ${warnings.join("; ")}. Log in and install the plugins there before a start uses it.`)));
  }

  // The accounts: Default is ~/.claude; each other is a Claude config folder with its own login.
  accountsBlock(t) {
    const accounts = this.agentSettings.settings.accounts;
    return v_flex().flex_none()
      .child(sectionHeader(h_flex().flex_none(), "Accounts"))
      .child(hint(t, "Each account is a Claude config folder (CLAUDE_CONFIG_DIR) with its own login, plugins, backlog MCP server and telemetry settings. Default is ~/.claude."))
      .children(accounts.map((a) => this.accountRow(t, a)))
      .child(h_flex().id("account-add").flex_none().h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).child(this.inputBox(t, this.newAccount)))
        .child(buttonStyle(div().id("account-add-folder")).flex_none().h(24).text_size(11).on_click((_e, cx) => this.addAccount(cx)).child("Add…")));
  }

  // Who runs under which account: each long-running agent (or the long-running agents' account),
  // and each repository's project manager and entry sessions. Only once an account exists.
  accountChoicesBlock(t) {
    const settings = this.agentSettings.settings;
    if (settings.accounts.length === 0) return null;
    const options = this.accountOptions();
    const agentRow = (a) => h_flex().id(`agent-account-${a.key}`).flex_none().h(32).px(8).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().child(a.title))
      .child(this.segmented(t, `agent-account-${a.key}`, [[null, "Agents'"], ...options], settings.agentAccounts[a.key] ?? null,
        (cx, id) => this.changeAgents(cx, (s) => withAgentAccount(s, a.key, id))));
    const repositoryRow = ([repository, id]) => h_flex().id(`repository-${repository}`).flex_none().h(32).px(8).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().child(repository))
      .child(this.segmented(t, `repository-account-${repository}`, options, id, (cx, picked) => this.changeAgents(cx, (s) => withRepositoryAccount(s, repository, picked))))
      .child(buttonStyle(div().id(`repository-clear-${repository}`)).flex_none().h(24).text_size(11)
        .on_click((_e, cx) => this.changeAgents(cx, (s) => withRepositoryAccount(s, repository, null)))
        .child("Clear"));
    return v_flex().flex_none()
      .child(sectionHeader(h_flex().flex_none(), "Who runs under which account"))
      .child(hint(t, "Agents' is the long-running agents' account below."))
      .children(shownAgents(AGENT_FOLDERS, this.agentSettings.installed).map(agentRow))
      .child(hint(t, "A repository's account runs its project manager, the sessions the orchestrator dispatches for it and its plans' entries, and is New session's default there."))
      .children(Object.entries(settings.repositories).map(repositoryRow))
      .child(h_flex().id("repository-add").flex_none().h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).child(this.inputBox(t, this.newRepository)))
        .child(buttonStyle(div().id("repository-add-button")).flex_none().h(24).text_size(11).on_click((_e, cx) => this.addRepository(cx)).child("Add")));
  }

  // Reads the stored choices and gh's accounts; each failure says which
  // and leaves the rest drawn.
  async loadGithub(cx) {
    const g = this.github;
    const problems = [];
    try {
      Object.assign(g, await loadGithubChoices());
    } catch (e) {
      unexpected("read github choices", e);
      problems.push(`the stored choices could not be read: ${message(e)}`);
    }
    try {
      g.accounts = await loadGithubAccounts();
    } catch (e) {
      unexpected("read github accounts", e);
      g.accounts = null;
      problems.push(`gh's accounts could not be read (${message(e)}); check that gh is installed and on PATH`);
    }
    g.error = problems.length > 0 ? `GitHub accounts: ${problems.join("; ")}.` : null;
    g.loaded = true;
    cx.notify();
  }

  // Sets one repository's GitHub account, null for the active account. A file changed elsewhere
  // since it was read is read again, and the change is not kept.
  chooseGithub(cx, repository, login) {
    const g = this.github;
    g.drop = null;
    if (g.busy || !g.loaded) return;
    let next;
    try {
      next = withChoice(g.choices, repository, login);
    } catch (e) {
      unexpected("choose github account", e);
      g.error = message(e);
      cx.notify();
      return;
    }
    g.busy = true;
    g.error = null;
    cx.spawn(async (cx) => {
      try {
        g.text = await saveGithubChoices(g.text, next);
        g.choices = next;
      } catch (e) {
        unexpected("keep github choice", e);
        try {
          Object.assign(g, await loadGithubChoices());
        } catch {}
        g.error = `Not kept: ${message(e)}. The choices were read again; try once more.`;
      }
      g.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  // One repository: its name and a dropdown of Active account and each account gh reports. A chosen
  // account gh no longer has stays chosen and says so.
  githubRow(t, repository) {
    const g = this.github;
    const login = choiceFor(g.choices, repository);
    const state = choiceState(login, g.accounts);
    const open = g.drop === repository;
    const pick = (id, label, on, value, note = null) => h_flex().id(id).gap(8).px(8).h(26).items_center().rounded(5).text_size(12).cursor_pointer()
      .text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => this.chooseGithub(cx, repository, value))
      .child(div().w(12).flex_none().text_color(t.accent).child(on ? "✓" : ""))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(note !== null, (el) => el.child(div().flex_none().text_size(11).text_color(t.errorText).child(note)));
    const accounts = g.accounts ?? [];
    const options = [pick(`github-${repository}-active`, choiceState(null, accounts).label, login === null, null)]
      .concat(accounts.map((a) => pick(`github-${repository}-user-${a.login}`, a.login, login !== null && a.login.toLowerCase() === login.toLowerCase(), a.login, a.signedIn ? null : "not signed in")));
    if (login !== null && !accounts.some((a) => a.login.toLowerCase() === login.toLowerCase())) {
      options.push(pick(`github-${repository}-user-${login}`, login, true, login, state.signedIn === null ? "not checked" : "not signed in"));
    }
    const chip = h_flex().id(`github-chip-${repository}`).flex_none().max_w(220).gap(4).px(8).h(24).items_center().rounded(6)
      .border(1).border_color(open ? t.accent : state.signedIn === false ? t.errorText : t.border).bg(t.background).cursor_pointer()
      .text_size(12).text_color(state.signedIn === false ? t.errorText : state.signedIn === null ? t.muted : t.foreground)
      .child(div().min_w(0).truncate().child(state.label))
      .child(div().flex_none().text_color(t.dim).child("▾"));
    return h_flex().id(`github-${repository}`).flex_none().h(32).px(8).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().child(repository))
      .child(Popover.new(`github-drop-${repository}`).anchor("top_right")
        .open(open)
        .on_open_change((o, cx) => { g.drop = o ? repository : null; cx.notify(); })
        .trigger(chip)
        .content(v_flex().w(240).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border).children(options)));
  }

  // GitHub account per repository: which account gh runs as for each shown repository. Only the
  // review features read it; every other gh call runs as gh's active account.
  githubBlock(t) {
    const g = this.github;
    const repositories = shownOf(this.repos.repositories).map((r) => r.repository);
    const ready = g.loaded && this.repos.loaded;
    const unsigned = ready ? repositories.filter((r) => choiceState(choiceFor(g.choices, r), g.accounts).signedIn === false) : [];
    return v_flex().id("github-accounts").flex_none()
      .child(sectionHeader(h_flex().flex_none(), "GitHub account per repository"))
      .child(hint(t, "The gh account reviews read and post as. Active account is whichever gh has active. A token is never stored here: it is read from gh for each call."))
      .when(!ready, (el) => el.child(hint(t, "Reading the repositories and gh's accounts…")))
      .when(ready && repositories.length === 0, (el) => el.child(h_flex().id("github-no-repositories").flex_none().px(8).pb(4).gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(11).text_color(t.muted).child("No repository is shown. Add the ones you work in on the Repositories tab."))
        .child(buttonStyle(div().id("github-to-repositories")).flex_none().h(24).text_size(11).cursor_pointer()
          .on_click((_e, cx) => { this.tab = REPOSITORIES_TAB; cx.notify(); }).child("Repositories"))))
      .when(ready, (el) => el.children(repositories.map((r) => this.githubRow(t, r))))
      .when(unsigned.length > 0, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText)
        .child(`Not signed in to gh: the account chosen for ${unsigned.join(", ")}. Sign it in with gh auth login, or choose another; it is not replaced on its own.`)))
      .when(g.error !== null, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText).child(g.error)));
  }

  // The model and effort each long-running agent starts on (`--model`, `--effort`): Claude's own
  // default when none is chosen. A pick in the chat's dropdown lasts for that session alone.
  modelsBlock(t) {
    const chosen = this.agentSettings.settings.agentModels ?? {};
    const row = (a, kind, options) => h_flex().id(`agent-${kind}-${a.key}`).flex_none().h(32).px(8).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().text_color(kind === "model" ? t.foreground : t.muted).child(kind === "model" ? a.title : "Effort"))
      .child(this.segmented(t, `agent-${kind}-${a.key}`, [[null, "Claude's"], ...options.map((o) => [o, o[0].toUpperCase() + o.slice(1)])],
        chosen[a.key]?.[kind] ?? null, (cx, value) => this.changeAgents(cx, (s) => withAgentModel(s, a.key, { [kind]: value }))));
    return v_flex().flex_none()
      .child(sectionHeader(h_flex().flex_none(), "Model and effort"))
      .child(hint(t, "What each agent starts on, its resumes included. Claude's is the account's own default. A pick in the chat lasts for that session alone."))
      .children(shownAgents(AGENT_FOLDERS, this.agentSettings.installed).flatMap((a) => [row(a, "model", AGENT_MODELS), row(a, "effort", AGENT_EFFORTS)]));
  }

  // A profile: its mode, one of the three offered (bypassPermissions is not among them), the
  // account it falls back to once one exists, and the switch that lets its sessions read the
  // installed plugins' files without asking.
  profileBlock(t, which) {
    const profile = this.agentSettings.settings[which];
    const [title, note] = PROFILE_TEXT[which];
    const mode = (value) => div().id(`${which}-mode-${value}`).px(8).h(22).flex().items_center().rounded(5).text_size(12).cursor_pointer()
      .when(profile.mode === value, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(profile.mode !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => this.changeAgents(cx, (s) => withProfile(s, which, { mode: value })))
      .child(MODE_TEXT[value]);
    const on = profile.pluginCache;
    return v_flex().flex_none()
      .child(sectionHeader(h_flex().flex_none(), title))
      .child(hint(t, note))
      .child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().child("Permission mode"))
        .child(h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.background).border(1).border_color(t.border).children(MODES.map(mode))))
      .when(this.agentSettings.settings.accounts.length > 0, (el) => el.child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().child("Account"))
        .child(this.segmented(t, `${which}-account`, this.accountOptions(), profile.account ?? DEFAULT_ACCOUNT.id,
          // Default is stored as "default", not cleared: a pick is on purpose, so the start drops an
          // inherited CLAUDE_CONFIG_DIR (`--default-account`).
          (cx, id) => this.changeAgents(cx, (s) => withAgentAccount(s, which, id))))))
      .child(h_flex().id(`${which}-plugin-cache`).flex_none().h(32).px(8).gap(8).items_center().cursor_pointer()
        .on_click((_e, cx) => this.changeAgents(cx, (s) => withProfile(s, which, { pluginCache: !on })))
        .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child("Read installed plugin files without asking"))
        .child(switchView(t, on)));
  }

  // The Agents tab: what each start launches with. A change applies to the next start.
  agentsTab(t) {
    const note = this.agentSettings.note;
    const choices = this.accountChoicesBlock(t);
    return v_flex().id("agent-settings").flex_none().gap(8)
      .when(note !== null, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { tone: "info", marker: div() })
        .child(div().flex_1().min_w(0).child(note))))
      .child(v_flex().flex_none()
        .child(sectionHeader(h_flex().flex_none(), "Folders"))
        .child(hint(t, "Where each agent starts. Never the home folder: Claude Code would ask for workspace trust on every start."))
        .children(shownAgents(AGENT_FOLDERS, this.agentSettings.installed).map((a) => this.folderRow(t, a))))
      .child(this.accountsBlock(t))
      .when(choices !== null, (el) => el.child(choices))
      .child(this.githubBlock(t))
      .child(this.modelsBlock(t))
      .child(this.profileBlock(t, "agents"))
      .child(this.profileBlock(t, "entries"))
      .child(this.quotasBlock(t))
      .child(hint(t, "A change applies to the next start. Read installed plugin files hands Claude a settings file allowing Read(<the account's folder>/plugins/cache/**), ~/.claude's for Default, and nothing more."));
  }

  // Each quota's box shows what is kept.
  syncQuotaBoxes() {
    for (const [field, state] of this.quotaBoxes) state.set_value(quotaShown(this.quotas.read.quotas[field]));
  }

  // Applies one quota change and keeps it against the text last read. A value refused, a newer IDE's
  // file, or a file changed elsewhere since it was read leaves the stored quotas as they were, and
  // says why.
  changeQuota(cx, field, value) {
    const q = this.quotas;
    if (q.busy || !q.loaded) return;
    let next;
    try {
      if (q.read.newer) throw new Error(`quotas.json is a newer herdr IDE's (${q.read.problems.join("; ")}); this one does not change it.`);
      next = withQuota(q.read.quotas, field, value);
    } catch (e) {
      unexpected("change quota", e);
      q.error = message(e);
      this.syncQuotaBoxes();
      cx.notify();
      return;
    }
    q.busy = true;
    q.error = null;
    cx.spawn(async (cx) => {
      try {
        q.text = await saveQuotas(q.text, next);
        q.read = quotasFrom(q.text);
      } catch (e) {
        unexpected("keep quota", e);
        Object.assign(q, await loadQuotas());
        q.error = `Not kept: ${message(e)}. The quotas were read again; try once more.`;
      }
      this.syncQuotaBoxes();
      q.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  keepQuotaBox(cx, field) {
    let value;
    try {
      value = parseQuota(field, this.quotaBoxes.get(field).value());
    } catch (e) {
      unexpected("read quota box", e);
      this.quotas.error = message(e);
      cx.notify();
      return;
    }
    if (value === this.quotas.read.quotas[field]) return;
    this.changeQuota(cx, field, value);
  }

  // The pickup quotas: how much herdr picks up from Backlog's queue (local ADR 0094 §18 and §20). Backlog's
  // own limits hold beside them, the stricter winning.
  quotasBlock(t) {
    const q = this.quotas;
    const read = q.read;
    const row = (field) => h_flex().id(`quota-${field}`).flex_none().h(32).px(8).gap(8).items_center()
      .child(div().w(150).flex_none().truncate().child(QUOTA_LABELS[field]))
      .child(div().w(110).flex_none().child(this.inputBox(t, this.quotaBoxes.get(field))))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(QUOTA_NOTES[field]));
    const stopped = read.quotas.stopAll;
    const problem = read.state === "unreadable"
      ? `quotas.json cannot be read (${read.problems.join("; ")}), so herdr sets no quota.${read.newer ? "" : " Keeping a quota writes the file anew."}`
      : read.problems.length > 0 ? `Not read, so not limiting: ${read.problems.join("; ")}.` : null;
    return v_flex().id("pickup-quotas").flex_none()
      .child(sectionHeader(h_flex().flex_none(), "Pickup quotas"))
      .child(hint(t, "How much herdr picks up from Backlog's queue. Backlog's own limits hold beside these; the stricter wins. Empty is none. Enter keeps a box; tokens take 2M or 400k."))
      .when(!q.loaded, (el) => el.child(hint(t, "Reading quotas.json…")))
      .when(q.loaded, (el) => el.children([...TOKEN_FIELDS, ...COUNT_FIELDS].map(row))
        .child(h_flex().id("quota-stopAll").flex_none().h(32).px(8).gap(8).items_center().cursor_pointer()
          .on_click((_e, cx) => this.changeQuota(cx, "stopAll", !stopped))
          .child(div().flex_1().min_w(0).truncate().text_color(stopped ? t.errorText : t.foreground).child(stopped ? "Stop all is on: the orchestrator and project managers start nothing" : "Stop all agents"))
          .child(switchView(t, stopped))))
      .when(problem !== null, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText).child(problem)))
      .when(q.error !== null, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText).child(q.error)));
  }

  // What to offer for an empty list, each ticked.
  async findOffer() {
    return (await findRepositories([]).catch((e) => (unexpected("find repositories", e), []))).map((r) => ({ ...r, on: true }));
  }

  // Applies one change to the repository list and keeps it, as changeAgents does: a change refused
  // leaves the list as it was and says why; `onKept` runs only once it is kept. A list with a part
  // that cannot be read is not written: Replace does that on purpose.
  changeRepositories(cx, apply, onKept = null) {
    const d = this.repos;
    if (d.busy || !d.loaded) return;
    let next;
    try {
      if (d.problem !== null) throw new Error("The list is not changed while part of it cannot be read: replace it first.");
      next = apply(d.repositories);
    } catch (e) {
      unexpected("change repositories", e);
      d.error = message(e);
      cx.notify();
      return;
    }
    d.busy = true;
    d.error = null;
    d.note = null;
    cx.spawn(async (cx) => {
      try {
        // Looked up before the mods hear of it: Reviews drops the repositories it last read once the list is empty.
        const found = next.length === 0 ? await this.findOffer() : null;
        d.text = await saveRepositories(d.text, next);
        d.repositories = next;
        d.state = "ok";
        if (found) d.offer = found;
        else if (d.offer) d.offer = d.offer.filter((r) => !entryOf(next, r.repository));
        this.syncAliases();
        onKept?.();
      } catch (e) {
        unexpected("keep repositories", e);
        Object.assign(d, await loadRepositories());
        this.syncAliases({ reset: true });
        d.error = `Not kept: ${message(e)}. The list was read again; try once more.`;
      }
      d.busy = false;
      cx.notify();
      await this.checkFolders(cx);
    });
    cx.notify();
  }

  // Writes the part of the list that can be read over a file that cannot be read whole, its old text
  // kept beside it.
  replaceRepositories(cx) {
    const d = this.repos;
    if (d.busy || !d.loaded || d.problem === null || d.text === null) return;
    d.busy = true;
    d.error = null;
    cx.spawn(async (cx) => {
      try {
        const backup = `${repositoriesPath(appHome())}.bak`;
        await writeTextFile(backup, d.text, await readTextFile(backup));
        const found = d.repositories.length === 0 ? await this.findOffer() : null;
        d.text = await saveRepositories(d.text, d.repositories);
        Object.assign(d, { state: "ok", problem: null, note: "The old file is kept beside it as repositories.json.bak." });
        if (found) d.offer = found;
      } catch (e) {
        unexpected("replace repositories", e);
        Object.assign(d, await loadRepositories());
        this.syncAliases({ reset: true });
        d.error = `Not replaced: ${message(e)}.`;
      }
      d.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  // Asks git what is wrong with each clone folder not checked yet: gone, no clone, another repository's.
  async checkFolders(cx) {
    const { repositories, warnings } = this.repos;
    const unchecked = repositories.filter((r) => r.folder && warnings[r.repository]?.folder !== r.folder);
    if (!unchecked.length) return;
    await inBatches(unchecked, async ({ repository, folder }) => {
      const text = folderProblem(folder, repository, await inspect(folder, { exec }));
      if (folderOf(this.repos.repositories, repository) === folder) warnings[repository] = { folder, text };
    });
    cx.notify();
  }

  // One short-name box per repository, made and kept as syncAccountNames makes the accounts'.
  syncAliases({ reset = false } = {}) {
    const list = this.repos.repositories;
    for (const repository of [...this.aliasBoxes.keys()]) if (!list.some((r) => r.repository === repository)) this.aliasBoxes.delete(repository);
    for (const { repository, alias } of list) {
      const kept = this.aliasBoxes.get(repository);
      if (kept) {
        if (reset && kept.value() !== alias) kept.set_value(alias);
        continue;
      }
      const state = InputState.new({ placeholder: "Short name", value: alias });
      state.on("submit", (_e, cx) => {
        if (cx) this.changeRepositories(cx, (l) => withChange(l, repository, { alias: state.value() }), () => state.set_value(entryOf(this.repos.repositories, repository)?.alias ?? ""));
      });
      this.aliasBoxes.set(repository, state);
    }
  }

  addListed(cx) {
    const repository = this.newListed.value().trim();
    this.changeRepositories(cx, (l) => withRepository(l, { repository }), () => this.newListed.set_value(""));
  }

  // Adds the repository a picked folder is a clone of, or gives a listed one without a folder that clone.
  addFolder(cx) {
    cx.spawn(async (cx) => {
      const picked = await pickFolder({ prompt: "Add this clone" }).catch(() => null);
      if (!picked) return;
      const { clone, repository, reason } = await inspect(picked, { exec });
      const refused = !clone ? `${picked} ${reason}` : !repository ? `${clone} has no GitHub origin. Add its owner/name below, then choose this folder for it.` : null;
      if (refused) {
        this.repos.error = refused;
        cx.notify();
        return;
      }
      while (this.repos.busy) await cx.sleep(50);
      const listed = entryOf(this.repos.repositories, repository);
      this.changeRepositories(cx, (l) => (listed && !listed.folder ? withChange(l, repository, { folder: clone }) : withRepository(l, { repository, folder: clone })));
    });
  }

  // A clone folder for a listed repository. One that is no clone is refused; a clone of another
  // repository — a fork's, or one renamed since — is kept, and its row says so.
  chooseClone(cx, repository) {
    cx.spawn(async (cx) => {
      const picked = await pickFolder({ prompt: `Clone of ${repository}` }).catch(() => null);
      if (!picked) return;
      const { clone, reason } = await inspect(picked, { exec });
      if (!clone) {
        this.repos.error = `${picked} ${reason}`;
        cx.notify();
        return;
      }
      while (this.repos.busy) await cx.sleep(50);
      this.changeRepositories(cx, (l) => withChange(l, repository, { folder: clone }));
    });
  }

  repositoryRow(t, r) {
    const { repository, folder, shown } = r;
    const warning = this.repos.warnings[repository];
    const problem = folder && warning?.folder === folder ? warning.text : null;
    const small = (id, label, onClick) => buttonStyle(div().id(`${id}-${repository}`)).flex_none().h(24).text_size(11).cursor_pointer().on_click((_e, cx) => onClick(cx)).child(label);
    const box = this.aliasBoxes.get(repository);
    return v_flex().id(`listed-${repository}`).flex_none().py(4).border_b(1).border_color(t.border)
      .child(h_flex().flex_none().h(28).px(8).gap(8).items_center()
        .child(div().w(130).flex_none().child(box ? this.inputBox(t, box) : div().truncate().child(r.alias)))
        .child(div().flex_1().min_w(0).truncate().text_color(shown ? t.foreground : t.muted).child(repository))
        .child(h_flex().id(`listed-shown-${repository}`).flex_none().gap(6).items_center().cursor_pointer()
          .tooltip(shown ? "Hide it from Reviews, New session and the GitHub accounts" : "Show it again")
          .on_click((_e, cx) => this.changeRepositories(cx, (l) => withChange(l, repository, { shown: !shown })))
          .child(div().text_size(11).text_color(t.muted).child(shown ? "Shown" : "Hidden"))
          .child(switchView(t, shown)))
        .child(small("listed-remove", "Remove", (cx) => this.changeRepositories(cx, (l) => withoutRepository(l, repository)))))
      .child(h_flex().flex_none().h(28).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(folder ?? "No clone folder: New session, its changes and reviews need one"))
        .child(small("listed-folder", "Choose…", (cx) => this.chooseClone(cx, repository)))
        .when(folder !== null, (el) => el.child(small("listed-clear", "Clear", (cx) => this.changeRepositories(cx, (l) => withChange(l, repository, { folder: null }))))))
      .when(problem !== null, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText).child(problem)));
  }

  // While the list is empty: the repositories the IDE already knows, each ticked, added on one click.
  offerBlock(t) {
    const d = this.repos;
    if (d.offer === null) return hint(t, "Looking for the repositories you already work in…");
    const ticked = d.offer.filter((r) => r.on);
    const add = (cx) => this.changeRepositories(cx, (l) => ticked.reduce((list, r) => (entryOf(list, r.repository) ? list : withRepository(list, r)), l));
    const row = (r) => h_flex().id(`offer-${r.repository}`).flex_none().h(30).px(8).gap(8).items_center().rounded(5).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { r.on = !r.on; cx.notify(); })
      .child(div().w(13).h(13).flex_none().rounded(3).border(1).border_color(r.on ? t.accent : t.input).when(r.on, (el) => el.bg(t.accent)))
      .child(div().flex_none().child(r.repository))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(r.folder ?? "no clone folder known"));
    return v_flex().id("repositories-offer").flex_none()
      .child(sectionHeader(h_flex().flex_none(), "Found on this computer"))
      .child(hint(t, "From your open terminals, recent sessions, reviews and account choices. Untick what you do not want here."))
      .children(d.offer.map(row))
      .child(h_flex().flex_none().px(8).py(6).child(buttonStyle(div().id("offer-add"), { primary: true }).flex_none()
        .when(ticked.length === 0 || d.busy, (el) => el.opacity(0.5))
        .when(ticked.length > 0 && !d.busy, (el) => el.cursor_pointer().on_click((_e, cx) => add(cx)))
        .child(`Add ${ticked.length} ${ticked.length === 1 ? "repository" : "repositories"}`)));
  }

  // The Repositories tab: the IDE's own list, which every mod reads.
  repositoriesTab(t) {
    const d = this.repos;
    if (!d.loaded) return hint(t, "Reading the list…");
    const offering = d.offer === null || d.offer.length > 0;
    return v_flex().id("backlog-repositories").flex_none().gap(8)
      .child(hint(t, "The repositories Reviews reads and New session offers, with the GitHub account rows on the Agents tab. A hidden one stays here and is left out there."))
      .when(d.problem !== null, (el) => el.child(v_flex().flex_none().gap(6)
        .child(messageStyle(h_flex().flex_none().mx(8), { marker: div() })
          .child(div().flex_1().min_w(0).child(`${repositoriesPath(appHome())} cannot be read whole: ${d.problem} Correct the file and reopen this dialog${d.text === null ? "" : ", or replace it with what is listed here"}.`)))
        .when(d.text !== null, (el) => el.child(h_flex().flex_none().px(8).child(buttonStyle(div().id("repositories-replace")).flex_none().h(24).text_size(11).cursor_pointer()
          .on_click((_e, cx) => this.replaceRepositories(cx)).child("Replace the file"))))))
      .when(d.note !== null, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { tone: "info", marker: div() })
        .child(div().flex_1().min_w(0).child(d.note))))
      .when(offering, (el) => el.child(this.offerBlock(t)))
      .when(d.repositories.length > 0, (el) => el.child(v_flex().flex_none().children(d.repositories.map((r) => this.repositoryRow(t, r)))))
      .when(d.repositories.length === 0 && d.problem === null && !offering, (el) => el.child(hint(t, "No repositories yet. Reviews and New session list the ones you add here.")))
      .child(v_flex().flex_none()
        .child(sectionHeader(h_flex().flex_none(), "Add a repository"))
        .child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
          .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).child("From its clone folder"))
          .child(buttonStyle(div().id("listed-add-folder")).flex_none().h(24).text_size(11).cursor_pointer().on_click((_e, cx) => this.addFolder(cx)).child("Choose folder…")))
        .child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
          .child(div().flex_1().min_w(0).child(this.inputBox(t, this.newListed)))
          .child(buttonStyle(div().id("listed-add")).flex_none().h(24).text_size(11).cursor_pointer().on_click((_e, cx) => this.addListed(cx)).child("Add")))
        .child(hint(t, "Enter keeps a short name. A change reaches Reviews and New session at once.")));
  }

  // The tab strip, a segmented control; Mods carries a dot while an update is ready.
  tabStrip(t) {
    const ready = this.mods.state.available;
    return h_flex().id("settings-tabs").flex_none().self_start().p(2).gap(2).rounded(7).bg(t.background).border(1).border_color(t.border)
      .children(SETTINGS_TABS.map((id) => h_flex().id(`settings-tab-${id}`).px(12).h(24).gap(6).items_center().rounded(5).cursor_pointer()
        .when(this.tab === id, (el) => el.bg(t.selected).text_color(t.foreground))
        .when(this.tab !== id, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
        .on_click((_e, cx) => { this.tab = id; if (id === SOURCES_TAB) this.readSources(cx); cx.notify(); })
        .child(TAB_TEXT[id])
        .when(id === "mods" && ready, (el) => el.tooltip("A mods update is ready").child(div().size(6).rounded_full().bg(t.accent)))));
  }

  renderDialog() {
    const t = palette(theme());
    const error = this.tab === "layout" ? this.dialog.error : this.tab === "agents" ? this.agentSettings.error : this.tab === REPOSITORIES_TAB ? this.repos.error : this.tab === SOURCES_TAB ? this.sourcesTabState.error : null;
    const body = this.tab === "agents" ? this.agentsTab(t) : this.tab === REPOSITORIES_TAB ? this.repositoriesTab(t) : this.tab === SOURCES_TAB ? this.sourcesTab(t) : this.tab === "mods" ? this.modsTab(t) : this.layoutTab(t);
    return v_flex()
      .id("backlog-settings")
      .size_full()
      .p(12)
      .gap(8)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(div().flex_none().text_size(15).child("Backlog settings"))
      .child(this.tabStrip(t))
      .child(v_flex().id("settings-body").flex_1().min_h(0).overflow_y_scrollbar().child(body))
      .when(error !== null, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(error))))
      .child(h_flex().id("settings-footer").flex_none().pt(10).border_t(1).border_color(t.border).justify_end()
        .child(buttonStyle(div().id("settings-close"), { primary: true }).on_click(() => closeOverlay(this.overlay)).child("Close")));
  }

  button(t, id, icon, label, onClick, color) {
    return div()
      .id(id)
      .p(3)
      .rounded(5)
      .cursor_pointer()
      .text_color(color ?? t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(label)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick();
      })
      .child(svg(`mods/backlog-area/${icon}.svg`).size(14));
  }

  // The Queue's Dispatch switch: on while the orchestrator may claim, off while paused. Absent until
  // backlog-queue has read Backlog once.
  dispatchSwitch(t) {
    const queue = shared(QUEUE);
    if (!queue) return null;
    const on = !queue.paused;
    return h_flex().id("dispatch-switch").flex_none().gap(6).items_center().cursor_pointer()
      .tooltip(on ? "Pause the orchestrator's dispatching" : "Resume the orchestrator's dispatching")
      .when(queue.switching === true, (el) => el.opacity(0.5))
      .on_click((_e, cx) => { cx.stop_propagation(); setShared(DISPATCH, { paused: on, at: Date.now() }); })
      .child(h_flex().w(28).h(16).p(2).rounded(8).bg(on ? t.accent : t.border).when(on, (el) => el.justify_end())
        .child(div().size(12).rounded(6).bg(t.background)))
      .child(div().text_size(12).text_color(on ? t.muted : t.errorText).child(on ? "Dispatch on" : "Dispatch paused"));
  }

  // The Menu's mode switcher, in its header left of the buttons: Work, Reviews, then the bell — icon
  // and count only, each count shown in every mode. A click selects that child of the menu-modes stack.
  // 24 px high, so it fits the 28 px every area header has.
  modesSwitch(t) {
    const buttons = switcherButtons(tree(), shared(NEEDS_YOU), shared(REVIEWS), sources().on("questions"));
    return h_flex().id("menu-modes-switch").flex_1().min_w(0).p(2).gap(2).rounded(6).bg(t.background)
      .children(buttons.map((b) => h_flex().id(`menu-mode-${b.id}`).flex_auto().min_w(0).h(20).px(4).gap(4)
        .items_center().justify_center().rounded(5).whitespace_nowrap().text_size(11).cursor_pointer()
        .tooltip(b.label)
        .when(b.on, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
        .when(!b.on, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_click((_e, cx) => { cx.stop_propagation(); showMode(b.id); })
        .when(b.word === null, (el) => el.child(svg(`mods/backlog-area/${b.icon}.svg`).size(14)))
        .when(b.word !== null, (el) => el.child(b.word))
        .when(b.count > 0, (el) => el.child(badge(div(), { tone: "needsYou" }).h(16).min_w(16).px(4).child(String(b.count))))));
  }

  // The collapsed Menu's icons under Expand: one per mode, its count under it; a click opens the
  // Menu in that mode.
  menuRailModes(t) {
    return railButtons(tree(), shared(NEEDS_YOU), shared(REVIEWS), sources().on("questions")).map((b) => v_flex().id(`rail-mode-${b.id}`).w(28).py(4).gap(2)
      .items_center().rounded(6).cursor_pointer().tooltip(b.label)
      .when(b.on, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(!b.on, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => { cx.stop_propagation(); showMode(b.id, { open: true }); })
      .child(svg(`mods/backlog-area/${b.icon}.svg`).size(15))
      .when(b.count > 0, (el) => el.child(div().text_size(11).font_bold().text_color(t.blocked).child(String(b.count)))));
  }

  railView(t, area, label) {
    if (area === "sidebar") {
      return v_flex().id("rail-sidebar").size_full().pt(4).gap(6).items_center().bg(t.chrome).font_family(fonts.base)
        .cursor_pointer()
        .on_click(() => expand(area))
        .child(this.button(t, "rail-open-sidebar", "rail", `Expand ${label}`, () => expand(area), t.accent))
        .children(this.menuRailModes(t));
    }
    const queue = area === "queue" ? shared(QUEUE) : null;
    const count = queue ? (queue.requests ?? 0) + (queue.deliveries ?? 0) : 0;
    return v_flex()
      .id(`rail-${area}`)
      .size_full()
      .pt(4)
      .gap(10)
      .items_center()
      .bg(t.chrome)
      .font_family(fonts.base)
      .cursor_pointer()
      .on_click(() => expand(area))
      .child(this.button(t, `rail-open-${area}`, "rail", `Expand ${label}`, () => expand(area), t.accent))
      .child(v_flex().items_center().text_size(11).font_semibold().text_color(t.muted)
        .children([...label.toUpperCase()].map((c, i) => div().id(`rail-${area}-${i}`).child(c === " " ? " " : c))))
      .when(count > 0 || queue?.paused === true, (el) => el.child(
        badge(div(), { tone: queue?.paused ? "needsYou" : "working" })
          .child(queue?.paused ? "!" : String(count))));
  }

  // The Menu's footer, in place of workspace-chrome's two rows: Add machine, then the layout
  // settings and Settings as icons on the same line, Settings dotted while an app update is ready.
  footerView(t) {
    const ready = Boolean(updates()?.app?.ready);
    return h_flex()
      .id("menu-footer")
      .size_full()
      .px(8)
      .gap(4)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .font_family(fonts.base)
      .text_size(13)
      .child(h_flex().id("machine").flex_1().min_w(0).h(28).px(8).gap(9).items_center().rounded(8)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(() => run("mod.open", { name: "machine-add" }))
        .child(svg("mods/workspace-chrome/plus.svg").size(14))
        .child("Add machine"))
      .child(div().id("layout-settings").size(28).flex_none().flex().items_center().justify_center().rounded(8)
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .tooltip("Backlog settings")
        .on_click(() => openSettings("layout"))
        .child(svg("mods/backlog-area/layout.svg").size(14)))
      .child(div().id("settings").relative().size(28).flex_none().flex().items_center().justify_center().rounded(8)
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .tooltip(ready ? "Settings: an update is ready" : "Settings")
        .on_click(() => run("app.settings"))
        .child(svg("mods/workspace-chrome/settings.svg").size(14))
        .when(ready, (el) => el.child(div().absolute().top(5).right(5).size(6).rounded_full().bg(t.accent))));
  }

  render() {
    if (this.dialog) return this.renderDialog();
    const t = palette(theme());
    const { area, label = area ?? "", rail: isRail, stack, scope, full: fullScreen, newSession, activity, footer, modes } = props() ?? {};
    if (footer) return this.footerView(t);
    if (!area) return div();
    if (isRail) return this.railView(t, area, label);

    const full = shared(FULL);
    const isFull = full?.area === area;
    const views = area === "session" ? find(tree(), VIEWS.stack) : null;
    const page = area === "session" && onPage(tree());
    // A tool tab's title may carry its pane's mark (./tool-tabs.js tabMark): a count chip, a live dot.
    const tab = (node, id, child, text, mark = null) => h_flex()
      .id(`view-${id}-${child}`)
      .px(8)
      .gap(5)
      .items_center()
      .rounded(5)
      .cursor_pointer()
      .text_color(node?.active === child ? t.foreground : t.muted)
      .when(node?.active === child, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("layout.select", { stack: id, child }))
      .child(text)
      .when(Boolean(mark?.count), (el) => el.child(div().id(`view-${id}-${child}-count`).px(5).rounded_full().border(1).border_color(t.border)
        .text_size(10).text_color(t.muted).child(mark.count)))
      .when(mark?.live === true, (el) => el.child(div().id(`view-${id}-${child}-live`).size(6).rounded_full().bg(t.working)));
    const sessionViews = area === "session" ? sessionTabs(tree()) : [];
    const tabs = stack ? find(tree(), stack) : null;
    // The Tool panes draw only the tabs with content (./tool-tabs.js); hiding one is not drawing it,
    // never layout.hide, so Layout settings' own hide and show stay the person's.
    const toolTabs = stack === TOOL_TABS ? toolTabsNow() : null;
    const shown = (tabs?.children ?? []).filter((c) => !c.hidden && c.id && (!toolTabs || toolTabs.tabs.includes(c.id)));
    const nothing = toolTabs && shown.length === 0 ? emptyLabel(toolTabs.selected) : null;
    const ofSession = scope === "session";
    const here = ofSession ? focused() : null;
    const tabName = here ? spaces().flatMap((s) => s.tabs ?? []).find((tb) => tb.id === here.tab)?.name ?? null : null;
    const followed = ofSession ? followedSessionName(shared(SELECTED), here?.agent, agents(), tabName, here?.tab ?? null) : null;
    // The Session area's own header says New session while that view shows.
    const sessionName = area === "session" ? sessionHeaderName(views?.active, followed, shared(PICKED_REVIEW)) : followed;
    // A pull request's page says "Review" beside its name.
    const sessionKind = area === "session" ? sessionHeaderKind(views?.active) : null;
    // A review session opened from its pull request's page (Show progress) offers the way back.
    const back = area === "session" ? backToReview(views?.active, shared(SELECTED), shared(PICKED_REVIEW)) : null;

    return h_flex()
      .id(`head-${area}`)
      .size_full()
      .pl(modes ? 6 : 10)
      .pr(6)
      .gap(4)
      .items_center()
      .bg(t.chrome)
      .font_family(fonts.base)
      .when(ofSession, (el) => el.border_b_2().border_color(t.accent))
      .when(Boolean(modes), (el) => el.child(this.modesSwitch(t)))
      .when(!modes, (el) => el.child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .when(Boolean(sessionName), (el) => el.child(div().id(`scope-${area}`).min_w(0).truncate().text_size(11)
          .text_color(t.foreground).tooltip(sessionHeaderTip(area === "session" ? views?.active : null, sessionName)).child(sessionName)))
        .when(Boolean(sessionKind), (el) => el.child(div().id(`kind-${area}`).flex_none().text_size(11).text_color(t.muted).child(sessionKind)))
        .when(Boolean(back), (el) => el.child(div().id(`back-${area}`).flex_none().px(6).h(20).flex().items_center().rounded(4).cursor_pointer()
          .text_size(11).text_color(t.accent).hover((s) => s.bg(t.hover))
          .tooltip(`Back to the pull request ${back}`)
          .on_click((_e, cx) => {
            const review = shared(SELECTED)?.review ?? null;
            setShared(SELECTED, { terminal: null, tab: null, from: "review", review, evidence: ["changes"], at: Date.now() });
            openReview();
            cx.notify();
          })
          .child(`← ${back}`)))
        .when(shown.length > 0, (el) => el.child(h_flex().gap(2).text_size(11)
          .children(shown.map((c) => tab(tabs, stack, c.id, c.title ?? c.id, toolTabs ? tabMark(shared(CONTENT), c.id, toolTabs.key) : null)))))
        .when(Boolean(nothing), (el) => el.child(div().id("tools-nothing").min_w(0).truncate().text_size(11).text_color(t.muted).child(nothing)))))
      .when(sessionViews.length > 0, (el) => el.child(h_flex().gap(2).text_size(11)
        .children(sessionViews.map((v) => tab(views, VIEWS.stack, v.child, v.text)))))
      .when(area === "queue", (el) => { const sw = this.dispatchSwitch(t); return sw ? el.child(sw) : el; })
      .children(headerButtons({ full: fullScreen, newSession, activity, isFull, onPage: page }).map((b) => this.headerButton(t, b, area, label, isFull)));
  }

  headerButton(t, kind, area, label, isFull) {
    if (kind === "new") return this.button(t, `new-session-${area}`, "new", "New session", () => openNewSession());
    if (kind === "activity") {
      // The pane is a node of the Session column, so this is Collapse's toggle on it: herdr keeps
      // it shown or hidden, and its width, as it keeps every click on the layout.
      const b = activityButton(tree());
      return this.button(t, `activity-${area}`, "activity", b.tip, () => run(b.command.command, b.command.args), b.active ? t.foreground : undefined)
        .when(b.active, (el) => el.bg(t.selected));
    }
    if (kind === "full") {
      return this.button(t, `full-${area}`, isFull ? "unfull" : "full",
        `${isFull ? "Exit full screen" : "Full screen"}: ${label}`,
        () => toggleFull(area));
    }
    return this.button(t, `collapse-${area}`, "rail", `Collapse ${label}`, () => collapse(area));
  }
}
