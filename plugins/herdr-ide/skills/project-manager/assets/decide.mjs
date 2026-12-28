// What look.mjs concludes from what it read, free of files and processes so
// tests/project-manager.test.mjs can hold it: which terminals are a repository's sessions, which of
// them wait on the person or may be stuck, how a pull request stands, and a merge order.
import { createHash } from "node:crypto";
import { JOBS, OFF } from "./sources-settings.mjs";

export const STUCK_MS = 30 * 60_000;
// `gh pr view` names at most this many of a pull request's changed files.
export const FILES_MAX = 100;

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const lower = (v) => String(v ?? "").toLowerCase();
const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};
const words = (argv) => (Array.isArray(argv) ? argv : []).flatMap((a) => String(a).trim().split(/\s+/))
  .map((w) => w.replace(/^['"`]+|['"`]+$/g, "")).filter(Boolean);

// The repository name of a folder, by the rules of repositoryOf in mods/backlog-projects/projects.js;
// the tests hold the two equal. `common` is git's common dir, null when git did not answer.
export function repositoryNameOf(cwd, common = null) {
  const git = slashed(common).split("/").filter(Boolean);
  if (git.at(-1) === ".git" && git.length > 1) return git.at(-2);
  if (git.at(-1)?.endsWith(".git")) return git.at(-1).slice(0, -4) || null;
  const parts = slashed(cwd).split("/").filter(Boolean);
  const claude = parts.lastIndexOf(".claude");
  if (claude > 0 && parts[claude + 1] === "worktrees") return parts[claude - 1];
  const worktrees = parts.lastIndexOf("worktrees");
  if (worktrees >= 0 && parts.length >= worktrees + 4) return parts[worktrees + 2];
  return parts.at(-1) ?? null;
}

// Whether a folder belongs to `repository` (owner/name): by its origin on GitHub when it has one,
// else by its folder's name alone.
export function inRepository(repository, { cwd, common = null, origin = null }) {
  if (origin) return lower(origin) === lower(repository);
  return lower(repositoryNameOf(cwd, common)) === lower(String(repository).split("/").pop());
}

// The skills a long-running agent runs under /loop, for one whose label is missing: what each job
// starts as, and with agentSkillsOf also what the person set it to (`choices`, ./sources-settings.mjs
// skillChoicesFrom).
const commandsOf = (skills) => [...new Set(skills.filter((s) => s !== OFF).map((s) => `/${s}`))];
const STARTING = JOBS.flatMap((j) => [j.withBacklog, j.without]);
export const AGENT_SKILLS = Object.freeze(commandsOf(STARTING));
export const agentSkillsOf = (choices) => commandsOf([...STARTING, ...Object.values(choices)]);

function runsAgent(argv, agentSkills) {
  const w = words(argv);
  return w.some((word, i) => word === "/loop" && agentSkills.includes(/^\d+[smhd]$/.test(w[i + 1] ?? "") ? w[i + 2] : w[i + 1]));
}

// Whether a terminal is a session to report: live, running an agent, and no long-running agent, no
// pull request's review session, and not `own`, the terminal this project manager runs in.
// `agentSkills` (agentSkillsOf) tells a long-running agent without its label.
export function isSession(terminal, own = null, agentSkills = AGENT_SKILLS) {
  if (terminal?.state !== "live" || (own && terminal.address === own)) return false;
  const labels = labelsOf(terminal);
  if (labels["backlog.agent"] || labels["backlog.review"]) return false;
  if (runsAgent(terminal.argv, agentSkills) || runsAgent(terminal.foreground?.argv, agentSkills)) return false;
  return Boolean(terminal.status?.state) || Boolean(labels["claude.session"]);
}

// The id of the session's transcript: its label, else what its command line names; null for none.
export function transcriptIdOf(terminal) {
  const label = labelsOf(terminal)["claude.session"];
  if (label) return label;
  for (const argv of [terminal?.argv, terminal?.foreground?.argv]) {
    const w = words(argv);
    const at = w.findIndex((word) => word === "--session-id" || word === "--resume");
    if (at >= 0 && w[at + 1]) return w[at + 1];
    const joined = w.find((word) => word.startsWith("--session-id="));
    if (joined) return joined.slice("--session-id=".length);
  }
  return null;
}

// The tab's name: herdr's `where` label is "<space> / <tab>".
const tabOf = (t) => {
  const where = String(labelsOf(t).where ?? "");
  const cut = where.indexOf(" / ");
  return (cut < 0 ? where : where.slice(cut + 3)).trim() || t.name || t.title || t.address;
};
const short = (text) => {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > 200 ? `${s.slice(0, 199)}…` : s;
};

// The conversations whose transcripts tell a terminal's activity. The label keeps the id the terminal
// started with, so after /clear it names a silent one: when the Claudes running in its folder
// (`running`, [{ sessionId, cwd }]) are all others, theirs are read instead.
export function conversationsOf(terminal, running) {
  const id = transcriptIdOf(terminal);
  const here = running.filter((r) => r.sessionId && slashed(r.cwd) && lower(slashed(r.cwd)) === lower(slashed(terminal.cwd))).map((r) => r.sessionId);
  return here.length === 0 || here.includes(id) ? [id].filter(Boolean) : here;
}

// One session's row. `activity` is its transcript's last write in ms, null when no transcript was
// found. state: waiting (blocked, or stopped on an error), stuck, working, unknown (working, but its activity cannot be read), idle, or
// starting (its agent has not reported).
export function sessionRow(terminal, activity, now) {
  const status = terminal.status ?? {};
  const row = { address: terminal.address, tab: tabOf(terminal), state: "idle", waitsOn: null, quietMinutes: null };
  if (status.state === "blocked" || status.state === "error") {
    row.state = "waiting";
    row.waitsOn = [status.state === "error" ? "error" : status.kind, short(status.msg)].filter(Boolean).join(": ") || null;
  } else if (status.state === "working") {
    if (activity === null) row.state = "unknown";
    else {
      // A turn younger than the transcript's silence has not been quiet for that long.
      const quiet = now - Math.max(activity, Number(terminal.status_ms) || 0);
      row.quietMinutes = Math.max(0, Math.floor(quiet / 60_000));
      row.state = quiet >= STUCK_MS ? "stuck" : "working";
    }
  } else if (!status.state) row.state = "starting";
  return row;
}

const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

// Whether a check has not ended; a commit status has no `status`, only a `state`.
const waits = (check) => (check.status ? check.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(check.state));

// A pull request's checks from gh's statusCheckRollup:
// { state: "failing" | "pending" | "green" | "none", failing, pending }, the last two by name.
// A job rerun inside one workflow run counts by its latest try. Two runs of a workflow both count,
// since a push and a pull request each start their own, but not one cancelled beside another.
export function checksOf(rollup) {
  const latest = new Map();
  for (const check of Array.isArray(rollup) ? rollup : []) {
    const name = [check.workflowName, check.name ?? check.context].filter(Boolean).join(" / ");
    const run = /\/runs\/(\d+)/.exec(check.detailsUrl ?? "")?.[1] ?? "";
    const held = latest.get(`${run} ${name}`);
    const later = !held || waits(check) || (!waits(held.check) && String(check.startedAt ?? "") >= String(held.check.startedAt ?? ""));
    if (later) latest.set(`${run} ${name}`, { name, check });
  }
  const all = [...latest.values()];
  const counted = all.filter(({ name, check }) => check.conclusion !== "CANCELLED" || !all.some((o) => o.name === name && o.check.conclusion !== "CANCELLED"));
  const names = (some) => [...new Set(some.map(({ name }) => name))];
  const pending = names(counted.filter(({ check }) => waits(check)));
  const failing = names(counted.filter(({ check }) => !waits(check) && !PASSED.has(check.conclusion || check.state)));
  return { state: failing.length ? "failing" : pending.length ? "pending" : counted.length ? "green" : "none", failing, pending };
}

// One pull request's row from its `gh pr list` row and its `gh pr view` answer (null when that
// failed: then nothing but its number, title and draft state is known). conflict: true, false, or null
// while GitHub has not worked it out. Ready: no draft, no conflict, no check failing or pending.
export function pullRequestRow(listed, view) {
  const pr = { ...listed, ...view };
  const checks = view ? checksOf(view.statusCheckRollup) : { state: "unknown", failing: [], pending: [] };
  const conflict = { CONFLICTING: true, MERGEABLE: false }[pr.mergeable] ?? null;
  const draft = pr.isDraft === true;
  const files = view ? (view.files ?? []).map((f) => f.path) : [];
  return {
    number: pr.number, title: short(pr.title), url: pr.url ?? null, base: pr.baseRefName ?? null,
    draft, conflict, checks: checks.state, failing: checks.failing, pending: checks.pending,
    ready: Boolean(view) && !draft && conflict === false && ["green", "none"].includes(checks.state),
    files, filesComplete: Boolean(view) && !(files.length >= FILES_MAX && (pr.changedFiles ?? FILES_MAX + 1) > files.length),
  };
}

// The ready pull requests in the order to merge them, as [{ number, sharesWith }]: those sharing no
// file with another ready one first, each part oldest first. One whose files were not all read counts
// as sharing, with null for what it shares with.
export function mergeOrder(rows) {
  const ready = rows.filter((r) => r.ready).sort((a, b) => a.number - b.number);
  const order = ready.map((r) => {
    const sharesWith = ready.filter((o) => o !== r && o.files.some((f) => r.files.includes(f))).map((o) => o.number);
    return { number: r.number, sharesWith: sharesWith.length || r.filesComplete ? sharesWith : null };
  });
  const shares = (o) => o.sharesWith === null || o.sharesWith.length > 0;
  return [...order.filter((o) => !shares(o)), ...order.filter(shares)];
}

// A short text that differs when something worth reporting does, and not as minutes pass or one of
// several pending checks ends.
export function stateKey({ sessions, pullRequests, order, problems }) {
  const held = {
    sessions: sessions?.filter((s) => s.state !== "idle" && s.state !== "working" && s.state !== "starting")
      .map((s) => [s.address, s.tab, s.state, s.waitsOn]) ?? null,
    pullRequests: pullRequests?.map(({ number, draft, conflict, checks, failing }) => [number, draft, conflict, checks, failing]) ?? null,
    order: order.map((o) => [o.number, o.sharesWith]),
    problems,
  };
  return createHash("sha256").update(JSON.stringify(held)).digest("hex").slice(0, 12);
}
