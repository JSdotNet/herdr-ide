// The Projects menu's model, free of herdr so `node --test projects.test.mjs` can hold it: which
// repository a session works in, which sessions are plans and which are a plan's sub-sessions,
// each row's delivery state — needs you, running, parked, landed, idle or ended, from herdr's turn,
// Backlog's questions, the session's delivery run (./run-state.js, a copy of backlog-delivery's),
// its plan entry and its pull request, else herdr's turn alone — the order rows take by it, which
// worktrees to read the runs of each tick, and a plan's progress as the plan-based task list
// marks it (./progress.js, re-exported here).

export { progressOf, segmentsOf } from "./progress.js";

import { randomUUID } from "crypto";
import { profileArguments } from "./agent-settings.js";
import { claudeFolderOf, lookFor } from "./installed-plugins.js";
import { entriesNow } from "./plan-file.js";
import { awaitsValidation, hasEnded, isOpen, isValidation, labelledSession, landsItself, namesSession } from "./run-state.js";
import { JOBS, OFF } from "./sources-settings.js";

// The label the Agents mod gives a long-running agent's terminal: those rows are part 2's.
export const AGENT_LABEL = "backlog.agent";
// The label execute-plan gives each entry session it starts as a child of the plan's terminal.
export const ENTRY_LABEL = "backlog.entry";
// A pull request's review session (backlog-reviews' review-session.js): reached from the pull
// request's page alone, so no row of Projects.
export const REVIEW_LABEL = "backlog.review";
// A project manager is a long-running agent of one repository (local ADR 0094 §16): its terminal
// carries `backlog.agent=project-manager` and `backlog.repository=<owner/name>`, and heads its
// repository's group here rather than standing in the Agents part.
export const MANAGER_KEY = "project-manager";
export const REPOSITORY_LABEL = "backlog.repository";

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const last = (p) => slashed(p).split("/").filter(Boolean).pop() ?? null;

// The repository a folder belongs to, by its path alone: a worktree the orchestrator, execute-plan
// or Claude Desktop made (`…/worktrees/<host>/<repo>/<name>`, `<clone>/.claude/worktrees/<name>`)
// names its repository; any other folder is taken for a clone and named by its last segment.
// `common` — `git rev-parse --git-common-dir`, when it has answered — wins: it is the clone's `.git`.
export function repositoryOf(cwd, common = null) {
  const git = slashed(common);
  if (git) {
    const parts = git.split("/").filter(Boolean);
    if (parts.at(-1) === ".git" && parts.length > 1) return parts.at(-2);
    if (parts.at(-1)?.endsWith(".git")) return parts.at(-1).slice(0, -4) || null;
  }
  const path = slashed(cwd);
  if (!path) return null;
  const parts = path.split("/").filter(Boolean);
  const claude = parts.lastIndexOf(".claude");
  if (claude > 0 && parts[claude + 1] === "worktrees") return parts[claude - 1];
  const worktrees = parts.lastIndexOf("worktrees");
  if (worktrees >= 0 && parts.length >= worktrees + 4) return parts[worktrees + 2];
  return last(path);
}

// The plan tag a plan session runs, with its `+`: execute-plan titles its tab `<tag>:execute-plan`
// (handoff.md, Names); a session the orchestrator started carries `/backlog-herdr:execute-plan
// +<tag>` in its launch argv. herdr keeps no first message's text.
export function planTagOf(terminal, title = null) {
  const named = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return `+${named[1]}`;
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  const m = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/.exec(argv);
  return m ? m[1] : null;
}

// Whether a terminal is a repository's project manager.
export const isManager = (t) => labelsOf(t)[AGENT_LABEL] === MANAGER_KEY;

// The skills the Agents menu's long-running agents run under /loop: what each job but the project
// manager's starts as, and what the person set it to (`skills`, ./sources-settings.js skillsFrom).
const AGENT_JOBS = JOBS.filter((j) => j.id !== "manager");
export const AGENT_SKILLS = Object.freeze(AGENT_JOBS.map((j) => `/${j.withBacklog}`));
export const agentSkillsOf = (skills) => [...new Set([...AGENT_SKILLS, ...AGENT_JOBS.map(({ id }) => skills[id].value).filter((s) => s !== OFF).map((s) => `/${s}`)])];

// Whether a terminal runs one of the Agents menu's agents, which Projects never lists: its
// backlog.agent label names one, or — a label cleared, or not written yet — its launch argv holds
// `/loop [interval] <agent skill>`, one of `agentSkills`. A project manager is not one: it heads its
// group (isManager). Only the label and argv say so, never a tab's name.
export function isAgentTerminal(terminal, agentSkills = AGENT_SKILLS) {
  if (!terminal) return false;
  const label = labelsOf(terminal)[AGENT_LABEL];
  if (label) return label !== MANAGER_KEY;
  const words = argvWords(terminal.argv);
  return words.some((w, i) => w === "/loop" && (agentSkills.includes(words[i + 1]) || (/^\d+[smhd]$/.test(words[i + 1] ?? "") && agentSkills.includes(words[i + 2]))));
}

// The clone folder of a `git rev-parse --path-format=absolute --git-common-dir` answer: the folder
// holding `.git`, so a worktree's project manager starts in its clone.
export function cloneFolderOf(common) {
  const git = slashed(common);
  return git.endsWith("/.git") ? git.slice(0, -5) : null;
}

// The repository's owner/name from its `origin` URL — https or ssh, `.git` or not — else null.
export function ownerNameOf(url) {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(String(url ?? "").trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

// The tab.new arguments that start a repository's project manager: a tab named for it, in the
// clone folder, running Claude through the start-claude.ps1 launcher on a conversation named up
// front under the long-running agents' profile (./agent-settings.js; auto when none is set)
// and its repository's account (`configDir`, null for Default; `defaultAccount` when Default was
// chosen on purpose), with
// `/loop /<skill> <owner/name>` as its first message, `skill` the one the person set.
export function managerStartArguments({ repository, skill, folder, launcher, transcriptId, profile = null, pluginCacheFile = null, configDir = null, defaultAccount = false, shell = "pwsh" }) {
  const argv = [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher];
  if (transcriptId) argv.push("--session-id", transcriptId);
  argv.push(...profileArguments(profile, { pluginCacheFile, configDir, defaultAccount }));
  return { name: managerTabName(repository), folder, argv, task: `/loop /${skill} ${repository}`, focus: true };
}

// The project manager's tab name: `PM <name>`, the repository's name without its owner.
export const managerTabName = (repository) => `PM ${String(repository ?? "").split("/").pop()}`;

// A random version-4 UUID (crypto.randomUUID; `random` only for a test), the shape Claude's --session-id takes (agents.js has the same; a mod
// reaches no sibling's files once installed).
export function newTranscriptId(random = null) {
  if (!random) return randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

// The labels a started project manager's terminal gets, so its group finds it again after a restart.
export const managerLabels = ({ repository, transcriptId }) => [
  `${AGENT_LABEL}=${MANAGER_KEY}`,
  `${REPOSITORY_LABEL}=${repository}`,
  ...(transcriptId ? [`claude.session=${transcriptId}`] : []),
];

// owner/name → { skill, found }: whether the project manager's skill is in the Claude folder that
// repository's starts under (./installed-plugins.js lookFor), its account's, ~/.claude for Default.
export const managersFound = (repositories, skill, settings, { home, ...reads }) =>
  lookFor(skill === OFF ? [] : repositories.map((repository) => ({ key: repository, skill, folder: claudeFolderOf(MANAGER_KEY, settings, home, repository) })), reads);

// A group's head row, by the project manager's skill (`value` a name or "off", `chosen` when the person
// set it) and whether it was `found` where this repository's starts: "manager" while a labelled one
// runs, whatever the setting, or stopped with its skill found; "start" when the skill is found and the
// repository is a clone with a GitHub origin (`ownerName`, from ownerNameOf), as a project manager
// needs one (local ADR 0094 §16); "missing" in place of either when a chosen skill is not found; else
// null, no row.
export function managerRowOf(group, ownerName, { value, chosen = false, found }) {
  if (group?.manager && !group.manager.stopped) return "manager";
  if (value === OFF || (!found && !chosen) || (!group?.manager && !ownerName)) return null;
  if (!found) return "missing";
  return group?.manager ? "manager" : "start";
}

// How the head row's Stop ends a running project manager (a groupsOf manager row): its tab closed
// when herdr names it, which herdr confirms while the agent works, else its terminal killed; null
// without a terminal. backlog-agents' stopCommand, for the row this mod builds.
export function managerStopCommand(manager) {
  if (!manager?.address) return null;
  return manager.tab ? { command: "tab.close", args: { id: manager.tab } } : { command: "terminal.kill", args: { terminal: manager.address } };
}

// Rank by state: needs you, running, parked, idle, landed, a finished terminal last. herdr's own
// states, which a row takes until its worktree's runs are read, rank beside their delivery
// counterparts: working and starting as running, done (a turn ended unseen) as landed.
export const RANK = { needs: 0, blocked: 0, running: 1, working: 1, starting: 1, parked: 2, idle: 3, landed: 4, done: 4, ended: 5 };

const asked = (terminal, waiting) => {
  const session = labelsOf(terminal)["claude.session"];
  return Boolean(session) && Array.isArray(waiting?.sessions) && waiting.sessions.includes(session);
};

// A session's state by herdr alone, the row's state until its worktree's runs are read:
// blocked or asked → needs; herdr's report; a finished terminal ended; a live one that has not
// reported, starting.
export function stateOf(terminal, waiting) {
  if (terminal?.state && terminal.state !== "live") return "ended";
  const status = terminal?.status ?? null;
  if (status === "blocked" || asked(terminal, waiting)) return "needs";
  if (["working", "idle", "done"].includes(status)) return status;
  return "starting";
}

const lower = (v) => String(v ?? "").toLowerCase();
// A run's status, the older dashboard's spellings of done read as done.
const statusOf = (run) => (["completed", "success"].includes(lower(run?.status)) ? "done" : lower(run?.status));
const runOpen = (run) => isOpen(run) || statusOf(run) === "in_progress";
// A flow escalation that waits on a person: the run left blocked, or a stage of an open run blocked.
const runBlocked = (run) => Boolean(run) && (statusOf(run) === "blocked" || (runOpen(run) && (run.stages ?? []).some((s) => s?.status === "blocked")));
const turnEnded = (terminal) => terminal?.status === "idle" || terminal?.status === "done";
const prOpen = (pr) => lower(pr?.state) === "open";
const prMerged = (pr) => lower(pr?.state) === "merged";
// A session's delivery state for its row, once its worktree's runs are read (`known`):
// a finished terminal ended; herdr blocked, a question Backlog holds for it, its run's Personal
// Validation (unless parked on a draft the run lands: run-state.js landsItself) or a blocked
// run → needs; a turn under way → running; a turn ended on a Done entry, a
// merged pull request, or a finished run with no pull request still open → landed; on an open pull
// request (a finished run's too), an entry in progress or a run still open or parked → parked; else
// idle. Not known — the runs not read yet — it is herdr's state alone (stateOf).
export function deliveryStateOf(terminal, { waiting = null, run = null, entry = null, pr = null, known = false } = {}) {
  if (known !== true) return stateOf(terminal, waiting);
  if (terminal?.state && terminal.state !== "live") return "ended";
  if (terminal?.status === "blocked" || asked(terminal, waiting) || (awaitsValidation(run) && !landsItself(run, pr)) || runBlocked(run)) return "needs";
  if (!turnEnded(terminal)) return "running";
  if (entry?.status === "done" || prMerged(pr) || (statusOf(run) === "done" && !prOpen(pr))) return "landed";
  if (prOpen(pr) || entry?.status === "in-progress" || runOpen(run) || statusOf(run) === "parked") return "parked";
  return "idle";
}

// The stage a run stands at: the one under way or blocked, else the next to do; null when none.
function stageOf(run) {
  const list = run?.stages ?? [];
  const at = list.find((s) => s?.status === "in_progress" || s?.status === "blocked")
    ?? (hasEnded(run) ? null : list.find((s) => !s?.status || s.status === "pending"));
  return at?.name ? String(at.name) : null;
}

// The one line a row's dot says as its tooltip: why it needs you — the gate's stage, a question,
// a block — what it is parked on — its pull request, its run's stage, its entry — or what landed
// it; null for running, idle and ended.
export function reasonOf(state, terminal, { waiting = null, run = null, entry = null, pr = null } = {}) {
  if (state === "needs") {
    if (awaitsValidation(run) && !landsItself(run, pr)) return String((run.stages ?? []).find(isValidation)?.name || "Personal Validation");
    if (asked(terminal, waiting)) return "Question waiting";
    return "Blocked";
  }
  if (state === "parked") {
    if (prOpen(pr) && pr.number) return `PR #${pr.number} ${pr.isDraft ? "draft" : "open"}`;
    const stage = runOpen(run) || statusOf(run) === "parked" ? stageOf(run) : null;
    if (stage) return stage;
    return entry?.status === "in-progress" ? "Entry in progress" : null;
  }
  if (state === "landed") {
    if (prMerged(pr) && pr.number) return `PR #${pr.number} merged`;
    if (entry?.status === "done") return "Entry done";
    return statusOf(run) === "done" ? "Run done" : null;
  }
  return null;
}

// A session's own run of its worktree's runs (newest first, as ./runs.js lists them): for a session
// labelled with its transcript, the newest run naming it, an open one first; for an unlabelled one,
// only the worktree's open run — never an old finished run of a shared clone.
export function ownRun(runs, terminal) {
  const list = Array.isArray(runs) ? runs : [];
  const id = labelledSession(terminal);
  if (id) {
    const own = list.filter((r) => namesSession(r, id));
    return own.find(isOpen) ?? own[0] ?? null;
  }
  return list.find(isOpen) ?? null;
}

// The worktrees to ask this tick (their runs, or gh for a pull request): of the live rows' worktrees,
// those not being read and not read within `listMs`, the longest unread first, at most `max`; and
// the held ones no live row has any more, to drop. held: worktree -> { listedAt, busy }.
export function dueWorktrees(worktrees, held, now, listMs, max) {
  const live = [...new Set((Array.isArray(worktrees) ? worktrees : []).filter((w) => typeof w === "string" && w))];
  const map = held instanceof Map ? held : new Map();
  const due = live
    .map((w) => ({ w, h: map.get(w) }))
    .filter(({ h }) => !h?.busy && now - (h?.listedAt ?? 0) > listMs)
    .sort((a, b) => (a.h?.listedAt ?? 0) - (b.h?.listedAt ?? 0))
    .slice(0, max)
    .map(({ w }) => w);
  const kept = new Set(live);
  return { due, gone: [...map.keys()].filter((w) => !kept.has(w)) };
}

// The worktrees to ask gh for this tick, as dueWorktrees answers them: those of the live
// terminals, and of a plan's finished sessions until their pull request has merged — a merge its
// session did not live to see still counts, and once merged it is kept for as long as the row shows.
export function duePullRequests(terminals, worktreeOf, held, now, listMs, max) {
  const asks = (t) => t.state === "live" || !prMerged(held.get(worktreeOf(t))?.pr);
  const { gone } = dueWorktrees(terminals.map(worktreeOf), held, now, listMs, 0);
  return { due: dueWorktrees(terminals.filter(asks).map(worktreeOf), held, now, listMs, max).due, gone };
}

// The pull request `gh pr view --json number,state,isDraft,baseRefName` answered for a worktree's branch, else
// null: no pull request, gh missing or failing.
export function pullRequestOf(stdout) {
  try {
    const pr = JSON.parse(String(stdout ?? "").trim());
    if (!Number.isInteger(pr?.number) || typeof pr?.state !== "string") return null;
    return { number: pr.number, state: pr.state, isDraft: pr.isDraft === true, base: typeof pr.baseRefName === "string" ? pr.baseRefName : null };
  } catch {
    return null;
  }
}

// How a row draws its pull request (pullRequestOf's answer): the icon's file name, its tone — a
// palette name, or "merged", which main.js colours — and its words. Null without one.
export function pullRequestLook(pr) {
  if (!pr) return null;
  const state = prOpen(pr) && pr.isDraft ? "draft" : lower(pr.state);
  const tone = { draft: "muted", open: "successText", merged: "merged", closed: "errorText" }[state] ?? "muted";
  return { icon: state === "merged" ? "merged" : "pull-request", tone, text: `PR #${pr.number} ${state}` };
}

// Whether a terminal is a session the menu lists: a Claude (or other agent) terminal — one that
// reports a status, or carries a transcript id — that no long-running agent claims, by label or
// argv (isAgentTerminal), and no pull request's review session.
export function isSession(terminal, reporting = new Set(), agentSkills = AGENT_SKILLS) {
  const labels = labelsOf(terminal);
  if (labels[AGENT_LABEL] || labels[REVIEW_LABEL] || isAgentTerminal(terminal, agentSkills)) return false;
  return reporting.has(terminal?.address) || Boolean(terminal?.status) || Boolean(labels["claude.session"]);
}

const PROVIDER = { "claude-code": "Claude", claude: "Claude", codex: "Codex", copilot: "Copilot", pi: "Pi" };
export const providerOf = (app) => (app ? PROVIDER[app] ?? app : "");

// The icon a row shows for its provider, from the icons herdr ships in its app home; null for one
// the row names in text.
const PROVIDER_ICON = { Claude: "icons/claude.svg" };
export const providerIconOf = (provider) => PROVIDER_ICON[provider] ?? null;

const byState = (a, b) => (RANK[a.state] ?? 9) - (RANK[b.state] ?? 9) || String(a.title).localeCompare(String(b.title));

// A plan's entry an entry session works on (its backlog.entry label), of the plan's entries.
const entryOf = (entries, id) => (Array.isArray(entries) && id ? entries.find((e) => lower(e?.id) === lower(id)) ?? null : null);

// A plan row's state from its own row and its sub-sessions'. With neither its entries nor its runs known,
// its most urgent session's state. Else needs you when any of them does; landed
// when every entry the plan holds (archived ones left out) is done — its sign-off entry is Done only
// once the closing pull request merged, so a finished run alone never lands a plan; ended when
// every one of its sessions has; running while any runs; else parked.
function planStateOf(own, subs, { run = null, entries = null, known = false }) {
  const all = [own, ...subs];
  const urgent = [...all].sort((a, b) => (RANK[a.state] ?? 9) - (RANK[b.state] ?? 9))[0];
  if (!known) return urgent.state === "ended" ? { state: own.state, reason: own.reason } : { state: urgent.state, reason: urgent.reason };
  if (urgent.state === "needs") return { state: "needs", reason: urgent.reason };
  const live = (entries ?? []).filter((e) => e.status !== "archived");
  if (live.length > 0 && live.every((e) => e.status === "done")) return { state: "landed", reason: "All entries done" };
  if (all.every((s) => s.state === "ended")) return { state: "ended", reason: null };
  if (all.some((s) => RANK[s.state] === RANK.running)) return { state: "running", reason: null };
  return { state: "parked", reason: own.state === "parked" ? own.reason : null };
}

// What a group header's + hands New session, { folder }: the clone it opens on. backlog-sessions
// (sessions.js) holds the same name and clears it once taken.
export const NEW_SESSION_FOLDER = "backlog.newSessionFolder";
// backlog-area's own command, which shows New session, expanding a collapsed Session area.
export const OPEN_NEW_SESSION = "backlog-area.new-session";

// The menu's groups: one per repository, in name order, each with its rows ordered by state. A plan
// is the terminal its entry sessions name as parent (or one running execute-plan); its sub-sessions
// sit under it, live and finished, and leave the repository's own rows. `info(t)` gives a row's
// facts herdr knows beyond the terminal: { title, tab, app, reported } (main.js reads them);
// `facts(t)` its delivery facts — { run, pr, known }, known once its worktree's
// runs are read — and `entries(tag)` a plan's entries from its plan file (./plan-file.js), else null. A plan row's
// `plan.entries` are those entries as its sessions' pull requests and runs have them now (entriesNow);
// `merged(tag, id)` says a pull request of an entry was seen merged before its session closed.
// `agentSkills` (agentSkillsOf) tells a long-running agent without its label.
export function groupsOf(terminals, { reporting = new Set(), waiting = null, repoOf = (t) => repositoryOf(t.cwd), info = () => ({}), facts = () => ({}), entries = () => null, merged = () => false, agentSkills = AGENT_SKILLS } = {}) {
  const all = (terminals ?? []).filter(Boolean);
  const children = new Map();
  for (const t of all) {
    if (!t.parent || !labelsOf(t)[ENTRY_LABEL]) continue;
    const list = children.get(t.parent) ?? [];
    list.push(t);
    children.set(t.parent, list);
  }
  // A row; `planEntries` its plan's entries when it is a plan's sub-session. A project manager's
  // state is herdr's alone (`herdrOnly`): it runs no flow.
  const row = (t, { herdrOnly = false, planEntries = null } = {}) => {
    const known = info(t) ?? {};
    const entry = labelsOf(t)[ENTRY_LABEL] ?? null;
    const delivery = herdrOnly ? {} : { waiting, ...(facts(t) ?? {}), entry: entryOf(planEntries, entry) };
    const state = herdrOnly ? stateOf(t, waiting) : deliveryStateOf(t, delivery);
    return {
      address: t.address,
      title: known.title || t.name || t.title || t.address,
      tab: known.tab ?? labelsOf(t)["herdr.tab"] ?? null,
      reported: Boolean(known.reported),
      provider: providerOf(known.app ?? t.report?.app ?? null),
      entry,
      state,
      reason: herdrOnly ? null : reasonOf(state, t, delivery),
      pr: delivery.pr ?? null,
      merged: prMerged(delivery.pr),
      runOpen: runOpen(delivery.run),
    };
  };
  const childAddresses = new Set([...children.values()].flat().map((t) => t.address));
  const groups = new Map();
  // Each repository's project manager heads its group: the first live one in herdr's order that
  // still runs its agent, else the first whose agent stopped — a tab left at its shell, which no
  // longer reports and has no status — so the head row offers Start again.
  for (const t of all) {
    if (t.state !== "live" || !isManager(t)) continue;
    const repo = repoOf(t) ?? "Other folders";
    const group = groups.get(repo) ?? { repository: repo, rows: [] };
    const m = row(t, { herdrOnly: true });
    m.stopped = !m.reported && !reporting.has(t.address) && !t.status;
    if (!group.manager || (group.manager.stopped && !m.stopped)) {
      m.needs = m.state === "needs";
      m.repository = labelsOf(t)[REPOSITORY_LABEL] ?? null;
      group.manager = m;
    }
    groups.set(repo, group);
  }
  for (const t of all) {
    if (t.state !== "live" || labelsOf(t)[AGENT_LABEL] || labelsOf(t)[REVIEW_LABEL] || isAgentTerminal(t, agentSkills)) continue;
    // A sub-session shows under its plan while the plan runs; one whose plan is gone stands alone.
    if (childAddresses.has(t.address) && all.some((p) => p.address === t.parent && p.state === "live")) continue;
    const tag = planTagOf(t, info(t)?.title);
    const planEntries = tag ? entries(tag) ?? null : null;
    const subs = (children.get(t.address) ?? []).map((c) => row(c, { planEntries })).sort(byState);
    if (subs.length === 0 && !tag && !isSession(t, reporting, agentSkills)) continue;
    const repo = repoOf(t) ?? "Other folders";
    const r = row(t);
    r.ownNeeds = r.state === "needs";
    for (const s of subs) s.needs = s.state === "needs";
    if (subs.length > 0 || tag) {
      const now = entriesNow(planEntries, (entry) => {
        const own = subs.filter((s) => lower(s.entry) === lower(entry.id));
        return { merged: merged(tag, entry.id) || own.some((s) => s.merged), open: own.some((s) => s.runOpen) };
      });
      r.plan = { tag, sessions: subs, entries: now };
      // A plan row says what its sessions add up to, so a folded plan still says it needs you.
      const own = facts(t) ?? {};
      const known = own.known === true || Array.isArray(planEntries);
      Object.assign(r, planStateOf(r, subs, { run: own.run ?? null, entries: now, known }));
    }
    r.needs = r.state === "needs";
    const group = groups.get(repo) ?? { repository: repo, rows: [] };
    group.rows.push(r);
    groups.set(repo, group);
  }
  return [...groups.values()]
    .map((g) => {
      g.rows.sort(byState);
      g.needs = g.rows.reduce((n, r) => n + (r.ownNeeds ? 1 : 0) + (r.plan?.sessions.filter((s) => s.needs).length ?? 0), 0)
        + (g.manager?.needs ? 1 : 0);
      g.manager ??= null;
      return g;
    })
    .sort((a, b) => a.repository.localeCompare(b.repository));
}

// The fold state, kept as the set of keys folded: `repo:<name>` and `plan:<address>`.
export function toggled(folded, key) {
  const next = new Set(folded);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

// The rows a person marked unread from the session menu (backlog-sessions): terminal addresses,
// shared as `backlog.unread`. A row draws the unread dot while its address is listed.
export const UNREAD = "backlog.unread";

export function unreadOf(value) {
  return new Set((Array.isArray(value) ? value : []).filter((a) => typeof a === "string" && a));
}

// The marks once the row at `address` is opened, or null when it carried none (nothing to write).
export function markedRead(value, address) {
  const marks = unreadOf(value);
  if (!marks.delete(address)) return null;
  return [...marks];
}

// The person's New session starts backlog-sessions' view hands on: { transcriptId, before (the
// tab ids before its tab.new), folder, name, since }. This mod's pane always runs, so it
// claims each one as it claims a project manager: labels its terminal `claude.session=<id>` and
// selects it in the menu, then drops it.
export const PENDING_STARTS = "backlog.pendingStarts";

export function pendingStarts(value) {
  return (Array.isArray(value) ? value : []).filter((s) => s && typeof s === "object" && typeof s.transcriptId === "string" && s.transcriptId);
}

export function withoutStart(value, transcriptId) {
  return pendingStarts(value).filter((s) => s.transcriptId !== transcriptId);
}

// The menu's pick while a New session start runs: backlog-sessions sets `{ terminal: null,
// pending: <transcript id> }`, which every reader of `.terminal` takes for no pick. The start's
// transcript id, else null.
export function pendingPickOf(selected) {
  return !selected?.terminal && typeof selected?.pending === "string" && selected.pending ? selected.pending : null;
}

// The pick once the start `transcriptId` is claimed by `terminal` — or dropped, `terminal` null —
// when the pick still waits on it or nothing is picked; undefined leaves the pick alone, so a
// session the person picked meanwhile stays picked.
export function pickAfterClaim(selected, transcriptId, terminal) {
  const waiting = pendingPickOf(selected);
  if (terminal) {
    if (selected?.terminal || (waiting && waiting !== transcriptId)) return undefined;
    return { terminal: terminal.address, tab: labelsOf(terminal)["herdr.tab"] ?? null, from: "projects" };
  }
  return waiting === transcriptId ? null : undefined;
}

// The groups with the starts not yet claimed: each a Starting row (`starting`: { key, title,
// selected }) in the group `repoOf(folder)` names — made when none lists yet — unless
// `terminalOf(start)` is a terminal the groups already list, which then stands for it. `selected`
// is that row's address when the pick (`pick`, a transcript id) waits on its start, else null.
export function withStarts(groups, starts, { repoOf = () => null, terminalOf = () => null, pick = null } = {}) {
  const listed = new Set();
  for (const g of groups) {
    if (g.manager?.address) listed.add(g.manager.address);
    for (const r of g.rows) {
      listed.add(r.address);
      for (const s of r.plan?.sessions ?? []) listed.add(s.address);
    }
  }
  const byRepo = new Map(groups.map((g) => [g.repository, g]));
  let selected = null;
  for (const start of pendingStarts(starts)) {
    const terminal = terminalOf(start);
    if (terminal && listed.has(terminal.address)) {
      if (start.transcriptId === pick) selected = terminal.address;
      continue;
    }
    const repo = repoOf(start.folder) ?? "Other folders";
    const group = byRepo.get(repo) ?? { repository: repo, rows: [], needs: 0, manager: null };
    byRepo.set(repo, group);
    group.starting = [...(group.starting ?? []), { key: start.transcriptId, title: start.name || "New session", selected: start.transcriptId === pick }];
  }
  return { groups: [...byRepo.values()].sort((a, b) => a.repository.localeCompare(b.repository)), selected };
}

// The view's error line as render reads it — { tone, text } — from a line or a plain message (in
// `tone`), else null: a string reaching render as is gave child(undefined), which froze the view.
export function errorLineOf(value, tone = "error") {
  if (!value) return null;
  if (typeof value === "object") return { tone: value.tone ?? tone, text: String(value.text ?? "") };
  return { tone, text: String(value) };
}

const folderKey = (p, windows) => (windows ? slashed(p).toLowerCase() : slashed(p));

// The words of an argv, quotes dropped: herdr's tab.new wraps the argv it was given in the default
// shell (`pwsh.exe -NoExit -Command "& 'pwsh' '-File' '…' '--session-id' '<id>' …"`), so an
// argument can arrive inside one quoted -Command string rather than as an element of its own.
function argvWords(argv) {
  return (Array.isArray(argv) ? argv : []).flatMap((a) => String(a).trim().split(/\s+/))
    .map((w) => w.replace(/^['"`]+|['"`]+$/g, "")).filter(Boolean);
}

// The --session-id a terminal's launch argv names — split, joined or shell-wrapped — else the one
// its foreground process's argv names, else null.
export function sessionIdOf(terminal) {
  for (const argv of [terminal?.argv, terminal?.foreground?.argv]) {
    const words = argvWords(argv);
    for (let i = 0; i < words.length; i++) {
      if (words[i] === "--session-id" && i + 1 < words.length) return words[i + 1];
      if (words[i].startsWith("--session-id=")) return words[i].slice("--session-id=".length);
    }
  }
  return null;
}

// A start's terminal: the live one whose launch argv names the start's conversation (`--session-id
// <id>`, read through herdr's shell wrapping by sessionIdOf), so a project manager starting in the
// same clone, or a second start in the same folder, is never taken for it. Only when herdr gives no
// argv, and `fallback` allows it (no project manager is starting), is it the unlabelled live
// terminal of a tab the snapshot did not hold (named as asked, when it was named) in the start's
// folder. Else null.
export function startedTerminal(start, { tabs = [], terminals = [], windows = true, fallback = true, agentSkills = AGENT_SKILLS } = {}) {
  const live = (terminals ?? []).filter((t) => t?.state === "live" && !labelsOf(t)[AGENT_LABEL] && !labelsOf(t)["claude.session"] && !isAgentTerminal(t, agentSkills));
  const named = live.find((t) => sessionIdOf(t) === start?.transcriptId);
  if (named || !fallback) return named ?? null;
  const before = new Set(Array.isArray(start?.before) ? start.before : []);
  const fresh = new Set((tabs ?? []).filter((t) => t && !before.has(t.id) && (!start?.name || t.name === start.name)).map((t) => t.id));
  const want = folderKey(start?.folder, windows);
  return live.find((t) => !Array.isArray(t.argv) && fresh.has(labelsOf(t)["herdr.tab"])
    && (!t.cwd || !want || folderKey(t.cwd, windows) === want)) ?? null;
}

// Whether a row belongs to a plan — the plan's own row, or one of its entry sessions (a child of
// its terminal, labelled backlog.entry) — which the session menu offers no Move to Shaping
// (backlog-sessions' menuFor holds the same rule).
export function inPlan(row, terminal) {
  return Boolean(row?.plan) || Boolean(row?.entry) || Boolean(terminal?.parent) || Boolean(labelsOf(terminal)[ENTRY_LABEL]);
}
