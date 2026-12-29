// The agents that head a repository's group, its project manager and its scout: what their row
// shows, how each is started, labelled, stopped and found again, and why a scout may not start. Free of
// herdr, so projects.test.mjs and tests/scout-row.test.mjs hold it; ./head-rows.js draws the rows.
// See .devbook/architecture/adr/0007-backlog-as-a-setting.md#consequences.

import { profileArguments } from "./agent-settings.js";
import { claudeFolderOf, foundOf, lookFor } from "./installed-plugins.js";
import { AGENT_LABEL, MANAGER_KEY, REPOSITORY_LABEL, SCOUT_KEY } from "./projects.js";
import { entryOf } from "./repositories.js";
import { OFF } from "./sources-settings.js";

// The launcher's flag that marks a scout for the plugin's hook, and the variable it sets, which that
// hook reads (hooks/review-policy.mjs SCOUT_MARKER).
export const SCOUT_OPTION = "--backlog-scout";
export const SCOUT_MARKER = "BACKLOG_SCOUT";

// In row order. `key` is the group's field and the job's id (./sources-settings.js JOBS), `agent` the
// backlog.agent label, `tab` the word before the repository's name on its tab; `switched` one that
// shows only while the repository's Scout switch is on; `held` one that starts only when held to reading.
export const MANAGER = Object.freeze({ key: "manager", agent: MANAGER_KEY, title: "Project manager", name: "project manager", tab: "PM", icon: "clipboard", options: [], switched: false, held: false });
export const SCOUT = Object.freeze({ key: "scout", agent: SCOUT_KEY, title: "Scout", name: "scout", tab: "Scout", icon: "scout", options: [SCOUT_OPTION], switched: true, held: true });
export const HEADS = Object.freeze([MANAGER, SCOUT]);

// Whether a head may show for the GitHub repository `ownerName`, by the person's repository list.
export const switchedOn = (head, repositories, ownerName) => !head.switched || entryOf(repositories, ownerName)?.scout === true;

const foundKey = (head, ownerName) => `${head.key}:${ownerName}`;

// Whether each head's skill is in the Claude folder that repository's starts under
// (./installed-plugins.js lookFor), its account's, ~/.claude for Default. A scout starts under the
// project manager's account. A head switched off for a repository is not looked for. headSkillOf reads it.
export const headsFound = (ownerNames, skills, repositories, settings, { home, ...reads }) =>
  lookFor(HEADS.filter(({ key }) => skills[key].value !== OFF).flatMap((head) => ownerNames.filter((name) => switchedOn(head, repositories, name))
    .map((name) => ({ key: foundKey(head, name), skill: skills[head.key].value, folder: claudeFolderOf(MANAGER_KEY, settings, home, name) }))), reads);

// A head's skill for one repository, as headRowOf takes it, from headsFound's answer.
export function headSkillOf(head, ownerName, { skills, found, repositories }) {
  const { value, chosen } = skills[head.key];
  return { value, chosen, found: foundOf(found, foundKey(head, ownerName), value) === true, on: switchedOn(head, repositories, ownerName) };
}

// What a head's row offers. "running" while a labelled one runs, whatever is set. Without one, or with
// one whose agent stopped: null, no row, while it is switched off (`on`) or its job is off; "start" when
// its skill (`value`) was `found`; "missing" when it was not and the person `chosen` it, else null. A
// repository with no head tab also needs a GitHub origin (`ownerName`, from ownerNameOf).
export function headRowOf(running, ownerName, { value, chosen = false, found, on = true }) {
  if (running && !running.stopped) return "running";
  if (!on || value === OFF || (!found && !chosen) || (!running && !ownerName)) return null;
  return found ? "start" : "missing";
}

// `PM <name>` or `Scout <name>`, the repository's name without its owner.
export const headTabName = (head, repository) => `${head.tab} ${String(repository ?? "").split("/").pop()}`;

// The tab.new arguments that start a head: a tab named for it, in the clone folder, running Claude
// through the start-claude.ps1 launcher on a conversation named up front, with the launcher's own
// `options` for it, under the long-running agents' profile (./agent-settings.js; auto when none is set)
// and its repository's account (`configDir`, null for Default; `defaultAccount` when Default was chosen
// on purpose), with `/loop /<skill> <owner/name>` as its first message, `skill` the one the person set.
// No interval: that needs CronCreate, which the hook denies a scout.
export function headStartArguments(head, { repository, skill, folder, launcher, transcriptId, profile = null, pluginCacheFile = null, configDir = null, defaultAccount = false, shell = "pwsh" }) {
  const argv = [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher];
  if (transcriptId) argv.push("--session-id", transcriptId);
  argv.push(...head.options, ...profileArguments(profile, { pluginCacheFile, configDir, defaultAccount }));
  return { name: headTabName(head, repository), folder, argv, task: `/loop /${skill} ${repository}`, focus: true };
}

// The labels a started head's terminal gets, so its group finds it again after a restart.
export const headLabels = (head, { repository, transcriptId }) => [
  `${AGENT_LABEL}=${head.agent}`,
  `${REPOSITORY_LABEL}=${repository}`,
  ...(transcriptId ? [`claude.session=${transcriptId}`] : []),
];

// How a head row's Stop ends a running one (a groupsOf head): its tab closed when herdr names it,
// which herdr confirms while the agent works, else its terminal killed; null without a terminal.
// backlog-agents' stopCommand, for the row this mod builds.
export function headStopCommand(running) {
  if (!running?.address) return null;
  return running.tab ? { command: "tab.close", args: { id: running.tab } } : { command: "terminal.kill", args: { terminal: running.address } };
}

// Whether the installed launcher takes SCOUT_OPTION (its "# accepts:" line): an older one hands the
// flag to claude, which stops on it.
export const launcherHolds = (text) => /^\s*# accepts: --backlog-scout\s*$/m.test(String(text ?? ""));

// Why no scout may start, or null when one may: the installed launcher's text, and whether the
// plugin in the account it starts under holds one (./installed-hook.js installedPolicy).
export function holdRefusal({ launcherText, held }) {
  if (!launcherHolds(launcherText)) return "No scout was started: the installed launcher cannot hold it to reading. Update the Backlog mods first, from the Mods tab.";
  return held === true ? null : "No scout was started: the herdr-ide plugin of the account it runs under is missing or too old to hold it to reading. Install or update herdr-ide@jsdotnet-herdr there first.";
}
