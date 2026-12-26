// The Agents menu's model, free of herdr so `node --test agents.test.mjs` can hold it: which
// long-running agents there are, how one is found among herdr's terminals, how one is started, and
// what its row says about its ticks.

import { randomUUID } from "crypto";
import { accountFor, defaultChosen, folderFor, modelArguments, profileArguments } from "./agent-settings.js";
import { withSkill } from "./installed-plugins.js";
import { isSkill, skillsFrom } from "./sources-settings.js";

// The label a started agent's terminal carries, so its row finds it again after a restart of the
// window or a reboot (a kept terminal keeps its address and labels).
export const LABEL = "backlog.agent";

// The long-running agents, in the design's order. `job` names the setting that holds the skill it runs
// under `/loop` (./sources-settings.js JOBS); the assistant has none and is a plain Claude session kept
// in its tab. `pace` is the starting skill's own fallback tick in minutes when its /loop gets no
// interval (orchestrator, tend-brain and track-goals: 30). `icon` names the row's glyph, `<icon>.svg`
// beside this file. Its row shows only while its skill is found (./installed-plugins.js shownAgents).
export const AGENTS = [
  { key: "orchestrator", title: "Orchestrator", job: "orchestrator", pace: 30, icon: "network" },
  { key: "tend-brain", title: "tend-brain", job: "inbox", pace: 30, icon: "brain" },
  { key: "goal-tracker", title: "Goal tracker", job: "goals", pace: 30, icon: "target" },
  { key: "assistant", title: "Assistant", job: null, pace: null, icon: "chat" },
];

// A layout's own skill, a leading slash allowed: its name, null for none, undefined when it names none.
function layoutSkill(value) {
  if (value === null) return null;
  const name = typeof value === "string" ? value.replace(/^\//, "") : "";
  return isSkill(name) ? name : undefined;
}

// The agents with the skills the person set (`skills`, skillsFrom's answer) and the layout's
// overrides: props.agents = { <key>: { folder?, pace?, skill? } }. Each has `skill`, a name or null,
// `off` and `chosen` (withSkill). A layout folder is where the agent's tab starts when the person set
// none in the settings dialog; a layout skill applies only while the person chose none.
export function agentsFrom(overrides, skills = skillsFrom({}, true)) {
  const given = overrides && typeof overrides === "object" ? overrides : {};
  return AGENTS.map((a) => {
    const o = given[a.key] && typeof given[a.key] === "object" ? given[a.key] : {};
    const agent = withSkill(a, skills);
    const own = agent.chosen ? undefined : layoutSkill(o.skill);
    return {
      ...agent,
      ...(own === undefined ? {} : { skill: own, off: false }),
      folder: typeof o.folder === "string" && o.folder ? o.folder : null,
      pace: o.pace === null ? null : Number.isFinite(o.pace) && o.pace > 0 ? o.pace : a.pace,
    };
  });
}

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// The live terminal running an agent: the one labelled with its key. Two (a second Start before
// the first was labelled) → the first in herdr's order, which is the older.
export function terminalOf(key, terminals) {
  return (terminals ?? []).find((t) => t?.state === "live" && labelsOf(t)[LABEL] === key) ?? null;
}

// A tab's live terminal no agent label claims yet: the one a Start just opened.
export function unlabelledIn(tabId, terminals) {
  return (terminals ?? []).find((t) => t?.state === "live" && labelsOf(t)["herdr.tab"] === tabId && !labelsOf(t)[LABEL]) ?? null;
}

// The tab.new arguments that start an agent: its pinned tab, named for the agent, in the folder the
// person set for it (./agent-settings.js), running Claude through the start-claude.ps1 launcher (so
// a reboot brings it back on the same conversation) under the long-running agents' profile and the
// account the person chose for it (`--config-dir` first; `--default-account` for Default chosen on
// purpose while accounts exist; none for Default otherwise), with `/loop /<skill>` as
// its first message, on the model and effort chosen for it. `pluginCacheFile` is that account's (agent-settings.js pluginCachePath). herdr appends `task` to argv as one more argument.
// The conversation is named up front (`--session-id`), so the terminal can carry it as
// `claude.session=<id>` and a Backlog question its session asks reaches the row's badge.
// `resume` restarts a stopped agent on the conversation it had (`--resume <transcriptId>`), so a
// Start does not lose what the agent knew; its /loop task is sent again all the same.
// null when the agent has no folder to start in, the home folder included: Start asks for one then,
// rather than open it where Claude Code would ask for workspace trust on every start.
export function startArguments(agent, { launcher, settings, home = null, pluginCacheFile = null, transcriptId, resume = false, shell = "pwsh" }) {
  const folder = folderFor(agent.key, settings, agent.folder, { home });
  if (!folder) return null;
  const argv = [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher];
  if (transcriptId) argv.push(resume ? "--resume" : "--session-id", transcriptId);
  const chosen = accountFor(agent.key, settings);
  argv.push(...profileArguments(settings?.agents, { pluginCacheFile, configDir: chosen.account.configDir, defaultAccount: defaultChosen(settings, chosen) }));
  // Its own model and effort (agent-settings.js modelArguments), else Claude's default: a pick in
  // the chat's dropdown lasts only for the session it was made in.
  argv.push(...modelArguments(settings, agent.key));
  const args = { name: agent.title, argv, focus: true, folder };
  if (agent.skill) args.task = `/loop /${agent.skill}`;
  return args;
}

// How long a labelled terminal may run without its agent reporting before its row reads stopped:
// Claude reports within seconds of starting, and a terminal lost in a reboot, or one Claude left on
// its own, is a plain shell that keeps its labels.
export const GRACE_MS = 60_000;

// An agent's state for its row: herdr's agent status when it reports one; a live terminal that has
// not reported yet is starting, and stopped once GRACE_MS passed since it was made; none is missing.
export function stateOf(terminal, agent, now = Date.now()) {
  if (!terminal) return "missing";
  const status = agent?.status ?? terminal.status ?? null;
  if (["working", "blocked", "done", "idle"].includes(status)) return status;
  const made = Number(terminal.created_ms);
  return Number.isFinite(made) && now - made > GRACE_MS ? "stopped" : "starting";
}

// A random version-4 UUID (crypto.randomUUID; `random` only for a test), the shape Claude's --session-id takes.
export function newTranscriptId(random = null) {
  if (!random) return randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The conversation a stopped agent's terminal still names (`claude.session`, labelled at its Start),
// so Start can resume it; null when the label is missing or not a transcript id, since it goes on
// the command line.
export function resumeIdOf(terminal) {
  const id = labelsOf(terminal)["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
}

// A Claude projects/ folder name for a working folder, as Claude Code makes it (the same line as
// backlog-session/session.js: a mod cannot import a sibling's file).
export const folderName = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");

// Where Claude keeps the transcript of conversation `id` started in `folder`: Start resumes only a
// conversation whose transcript is there, since `--resume` of a missing one fails.
export const transcriptPath = (claudeHome, folder, id) => `${claudeHome}/projects/${folderName(folder)}/${id}.jsonl`;

// Whether the agent waits on the person: herdr reports it blocked, or Backlog holds a question its
// session asked — `backlog.needsYou`, which backlog-notify publishes, lists those sessions by the
// transcript id the terminal carries as `claude.session`.
export function needsYou(state, terminal, waiting) {
  if (state === "blocked") return true;
  const session = labelsOf(terminal)["claude.session"];
  return Boolean(session) && Array.isArray(waiting?.sessions) && waiting.sessions.includes(session);
}

// Whether a row offers Start: no agent runs for it.
export const startable = (state) => state === "missing" || state === "stopped";

// Whether an agent runs or starts: its labelled terminal does, not a shell its agent left.
export function runs(key, terminals, reporting, now = Date.now()) {
  const terminal = terminalOf(key, terminals);
  return !startable(stateOf(terminal, (reporting ?? []).find((a) => a.address === terminal?.address), now));
}

// The herdr command that stops a running agent: closing its tab ends the agent's terminals with it
// (herdr asks first when the tab is busy); a terminal whose tab is not known is ended alone. null
// when nothing runs to stop.
export function stopCommand(terminal, tabId) {
  if (!terminal?.address) return null;
  return tabId ? { command: "tab.close", args: { id: tabId } } : { command: "terminal.kill", args: { terminal: terminal.address } };
}

// When the agent last ticked: since when it works while it works, else the last working start the
// mod saw for this very terminal, else when its tab last changed state.
export function lastTickOf({ state, workingSince, remembered, address, changedAt }) {
  if (state === "working" && Number.isFinite(workingSince)) return workingSince;
  if (remembered && remembered.address === address && Number.isFinite(remembered.at)) return remembered.at;
  return Number.isFinite(changedAt) ? changedAt : null;
}

function span(ms) {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ""}` : `${Math.floor(hours / 24)}d`;
}

// The row's tick text: "now" while it ticks, else "<last> ago · in <next>" ("due" once the next
// tick is late). An agent with no pace shows its last tick only; one never seen ticking, nothing.
export function tickText({ state, lastTick, pace, now }) {
  if (state === "missing") return "";
  if (state === "stopped") return "stopped";
  if (state === "working" || state === "starting") return "now";
  if (!Number.isFinite(lastTick)) return "";
  const last = `${span(now - lastTick)} ago`;
  if (!pace) return last;
  const next = lastTick + pace * 60_000 - now;
  return `${last} · ${next > 0 ? `in ${span(next)}` : "due"}`;
}
