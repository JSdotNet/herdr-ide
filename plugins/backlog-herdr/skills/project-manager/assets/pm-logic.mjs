// The project manager's decisions, free of Node and of herdr so `node --test` can hold them (local
// ADR 0094 §16 and §17): what its check-in lets the tick do, where each question one of its sessions
// waits on goes — answered here, passed up to the orchestrator, or left for the person — which of
// its sessions is stuck and may be steered, and with what words, which run ended blocked and wants
// a follow-up, which merged pull request moves its entry to Done, what each of its pull requests'
// review may say and in which order they merge, which gate it may approve, and the digest line each
// decision leaves. It queues nothing. pm-call.mjs feeds them what Backlog answered; the model
// writes the answers and the steers itself.

import { planParentsOf } from "../../orchestrator/assets/herdr-host.mjs";
import { aboutOf as orchestratorAboutOf } from "../../orchestrator/assets/orchestrator-logic.mjs";
import { canCleanUp, sessionHost } from "../../orchestrator/assets/session-host-port.mjs";

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

// The transcript id a question waits for: its subject `sessions/session/<id>`, else none.
export function sessionOf(question) {
  const s = question?.subject;
  return s && same(s.context, "sessions") && same(s.type, "session") && s.id ? String(s.id) : null;
}

// A gate is the person's and no agent answers one (ADR 0094 §17): Personal Validation, approving
// or merging a pull request, signing off, a delivery run's own question.
const GATE = /personal validation|\bapprov(e|al|ing)\b|\bmerg(e|ing)\b|ready for review|create (the |a )?pull request|open (the |a )?pull request|sign[ -]?off|\bgate\b/i;

// What crosses projects and is the orchestrator's (ADR 0094 §15 and §17): Backlog's limits and capacity.
const CROSSING = /\bbudget\b|\b(per-item |token )?cap\b|capacity|paused repositor|repository (is )?paused|kill switch|stop all agents|another repositor|other repositor|across repositor|cross-repo/i;

// The known repositories, other than its own, a text names: matched whole and without regard to
// case, so a file path such as plugins/backlog-herdr is never taken for one.
export function otherRepositoriesIn(text, repository, repositories = []) {
  const lower = String(text ?? "").toLowerCase();
  return [...new Set(repositories)].filter((r) => r && !same(r, repository)
    && new RegExp(`(^|[^\\w./-])${String(r).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w/-])`).test(lower));
}

// Where one waiting question goes:
//   mine: false        not one of this repository's sessions — leave it alone
//   route "person"     a gate, already passed to the person, or no longer held for this project
//                      manager: its one-tick hold ended and Backlog published it (local ADR 0094 §17)
//   route "orchestrator" it crosses projects, or names another repository
//   route "answer"     the project manager answers it from the entry, its plan and chapters 1, 2
//                      and 10 — or, when they do not settle it, passes it to the person
// `sessions` holds this repository's transcript ids; `passed` the question ids already routed on;
// `repositories` the repositories Backlog knows, owner/name.
export function routeQuestion(question, { repository, sessions = new Set(), passed = new Map(), repositories = [] } = {}) {
  const session = sessionOf(question);
  if (!session || !sessions.has(session)) return { mine: false, route: null, session };
  const earlier = passed.get(String(question.id));
  if (earlier) return { mine: true, route: earlier, session, already: true };
  if (question?.held !== true) return { mine: true, route: "person", session, why: "its hold ended: it is the person's" };
  if (question?.sourceContext && !same(question.sourceContext, "sessions")) {
    return { mine: true, route: "person", session, why: "asked by another context" };
  }
  const text = `${question?.title ?? ""}\n${question?.summary ?? ""}`;
  if (GATE.test(text)) return { mine: true, route: "person", session, why: "a gate is the person's" };
  const others = otherRepositoriesIn(text, repository, repositories);
  if (CROSSING.test(text) || others.length > 0) {
    return { mine: true, route: "orchestrator", session, why: others.length > 0 ? `names ${others[0]}` : "Backlog's limits" };
  }
  return { mine: true, route: "answer", session };
}

// The questions this project manager acts on this tick, each with its route; others' are dropped.
export function routeAll(questions, context) {
  return (questions ?? []).map((q) => ({ question: q, ...routeQuestion(q, context) })).filter((r) => r.mine);
}

// ── Passing a question up (the orchestrator's inbox, ADR 0094 §17) ─────────────────────────────
//
// One JSON file per question in the orchestrator's inbox,
// ~/.config/herdr-app/backlog/orchestrator-inbox/<id>.json, in the shape its
// orchestrator-logic.mjs reads: { id, repository, question, about?, entryId?, sessionId?, passedAt }.
// The orchestrator adds `routed` to that same file — { to: "project-manager", answer, about,
// routedAt } or { to: "person", reason, about, routedAt } — and the project manager acts on it,
// then deletes the file.

// What a question's words cross, or null — the orchestrator's own reading, so the `about` the
// project manager writes is the one the orchestrator would have read itself.
export function aboutOf(text) {
  return orchestratorAboutOf({ question: String(text ?? "") });
}

// The inbox file for one question passed up. `question` is list_needs_you's row; its title and
// summary are the words the orchestrator reads.
export function passUpOf({ question, repository, entryId = null, sessionId = null, now = () => new Date().toISOString() }) {
  const words = [question?.title, question?.summary].map((s) => String(s ?? "").trim()).filter(Boolean).join("\n");
  const passed = { id: String(question.id), repository, question: words, passedAt: now() };
  const about = aboutOf(words);
  if (about) passed.about = about;
  if (entryId) passed.entryId = String(entryId);
  if (sessionId) passed.sessionId = String(sessionId);
  return passed;
}

// The inbox files the orchestrator has answered for this repository, each with what to do:
//   answer  → answer the session's question with the orchestrator's `answer`, Backlog's figure
//   person  → raise it to the person with the orchestrator's `reason`
export function returnedOf(inboxFiles, repository) {
  return (inboxFiles ?? [])
    .filter((f) => f?.id && f.routed && same(f.repository, repository))
    .map((f) => f.routed.to === "project-manager"
      ? { id: f.id, act: "answer", text: String(f.routed.answer ?? ""), about: f.routed.about ?? null }
      : { id: f.id, act: "person", reason: String(f.routed.reason ?? ""), about: f.routed.about ?? null });
}

// ── The check-in (ADR 0094 §16.1, ADR 0094 §12) ──────────────────────────────────────────────────

// What a check_in answer lets the tick do: `stop` (the person's stop or Backlog's kill switch)
// ends the turn and the loop, `pause` does no work this tick. A paused repository holds its
// sessions' starts, never the project manager's answering, watching or closing (ADR 0094 §19).
export function checkInOf(answer, repository) {
  const command = String(answer?.command ?? "").toLowerCase() || null;
  const limits = answer?.limits ?? null;
  const stop = command === "stop" || Boolean(limits?.killSwitch);
  return {
    command,
    stop,
    pause: !stop && command === "pause",
    repositoryPaused: (limits?.pausedRepositories ?? []).some((p) => same(p?.repository ?? p, repository)),
  };
}

// The project manager grant's id the app recorded for a repository in its settings.json:
// mcpServer.grants.projectManagers["owner/name"], matched without regard to case. Null when the
// file is unreadable or records none for it.
export function projectManagerGrantOf(settingsText, repository) {
  let grants;
  try {
    grants = JSON.parse(String(settingsText ?? ""))?.mcpServer?.grants?.projectManagers;
  } catch {
    return null;
  }
  if (!grants || typeof grants !== "object") return null;
  const found = Object.entries(grants).find(([r]) => same(r, repository))?.[1];
  return typeof found === "string" && found.trim() ? found.trim() : null;
}

// ── Watching its sessions (ADR 0094 §16.4–§16.6) ──────────────────────────────────────────────

// Minutes with no transcript activity before a session counts as stalled: the `stall` argument.
export const STALL_MINUTES = 30;
// The longest heartbeat Backlog takes (LoopSessions.MaxHeartbeatMinutes): one day.
export const MAX_HEARTBEAT_MINUTES = 1440;

// A minutes option — `--every`, `--stall` — as a whole number, bare or with an `m` (`30`, `30m`).
// `undefined`, the option not given, is the fallback; anything else, a missing value (`""`) among
// it, is refused by name, so a pace such as `1h` never reaches Backlog as no number at all.
export function minutesOf(value, { option, fallback, max = Infinity }) {
  if (value === undefined) return fallback;
  const match = /^(\d+)m?$/i.exec(String(value));
  const minutes = match ? Number(match[1]) : NaN;
  if (Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= max) return minutes;
  const range = Number.isFinite(max) ? `from 1 to ${max}` : "at least 1";
  const given = value === "" ? "it was given no value" : `not '${value}'`;
  throw new Error(`--${option} takes a whole number of minutes, e.g. 30 or 30m, ${range}: ${given}.`);
}
// A stage passed this many times in one run — its done count, plus the pass under way — is a
// session going round the same stage.
export const REPEAT_PASSES = 3;
// A finished session is still read for a blocked run this long after its last activity.
export const FOLLOW_UP_HOURS = 24;

const timeOf = (value) => {
  const t = typeof value === "number" ? value : Date.parse(String(value ?? ""));
  return Number.isFinite(t) ? t : null;
};
const stateWord = (session) => String(session?.state ?? "").toLowerCase();

// The plan tag and the entry title a session's title names, `<tag>:<n> - <Title>` as run-plan-item
// titles it, else nulls: what the model looks the entry and its plan up by.
export function entryHintOf(title) {
  const m = String(title ?? "").match(/^\s*([\w.-]+):(\d+\s*-\s*.+?)\s*$/);
  return m ? { plan: m[1], title: m[2] } : { plan: null, title: null };
}

// The herdr children of the plan sessions the orchestrator recorded for this repository, as records
// the watch list takes: the entry sessions an execute-plan run starts under its tab (`hc run --bg`),
// which the orchestrator never records itself. A child is one of this repository's only when its
// worktree is — `repositories` maps a child's cwd to the owner/name its origin names, an unread one
// counting as another's — and it carries the `claude.session` label execute-plan gives it; a
// person's own session in the clone is no plan's child and never one. `records` are the
// orchestrator's records for this repository, `rows` `hc ls --json --all`'s terminals, `labels`
// each child terminal's `hc get` labels by address. herdr's state stands in where list_sessions
// lists no state: a child no longer live, or whose turn ended (`done`, `idle`), counts as finished,
// one `blocked` on a dialog as waiting on the person, any other as working.
const CHILD_STATE_OF_STATUS = Object.freeze({ blocked: "waiting", done: "finished", idle: "finished" });
export function childStateOf(row) {
  if (row?.state !== "live") return "finished";
  return CHILD_STATE_OF_STATUS[String(row.status ?? "").toLowerCase()] ?? null;
}

export function planChildRecordsOf({ records = [], rows = [], labels = {}, repositories = {}, repository }) {
  const known = new Set(records.filter((r) => r?.transcriptId).map((r) => String(r.transcriptId)));
  const plans = planParentsOf(records, rows);
  const out = [];
  for (const row of rows ?? []) {
    const plan = row?.parent ? plans.get(String(row.parent)) : null;
    if (!plan || !row.address) continue;
    const transcriptId = labels[row.address]?.["claude.session"];
    if (!transcriptId || known.has(String(transcriptId))) continue;
    if (!same(repositories[row.cwd], repository)) continue;
    known.add(String(transcriptId));
    out.push({
      transcriptId: String(transcriptId),
      repository,
      kind: "plan-child",
      plan: String(plan.transcriptId),
      entryId: labels[row.address]?.["backlog.entry"] ?? null,
      terminal: String(row.address),
      folder: row.cwd ?? null,
      configDir: plan.configDir ?? null,
      state: childStateOf(row),
    });
  }
  return out;
}

// The sessions a tick watches — its own: those the orchestrator started for this repository, fixers
// included, and the herdr children of its plan sessions whose worktree is in this repository
// (planChildRecordsOf), never a person's own session in the clone — still live, or finished within
// FOLLOW_UP_HOURS, whose run may have ended blocked. `records` are the orchestrator's records for
// this repository and those children; `sessions` the list_sessions rows that give a record's state
// and last activity, else its record's: herdr's state and its transcript's last write.
export function watchListOf({ sessions = [], records = [], now = Date.now() }) {
  const listed = new Map(sessions.filter((s) => s?.id).map((s) => [String(s.id), s]));
  const rows = new Map();
  for (const r of records) {
    if (!r?.transcriptId) continue;
    const id = String(r.transcriptId);
    const s = listed.get(id);
    rows.set(id, {
      id,
      title: s?.title ?? r.title ?? null,
      worktree: s?.workingFolder ?? r.folder ?? null,
      state: stateWord(s) || (r.state ? String(r.state).toLowerCase() : null),
      lastActivityAt: s?.lastActivityAt ?? r.lastActivityAt ?? null,
      fixer: r.kind === "fixer",
      parent: r.kind === "plan-child" ? r.plan ?? null : null,
      entryId: r.entryId ?? null,
    });
  }
  return [...rows.values()]
    .filter((s) => {
      const at = timeOf(s.lastActivityAt);
      return s.state !== "finished" || (at !== null && now - at <= FOLLOW_UP_HOURS * 3_600_000);
    })
    .map((s) => {
      const hint = entryHintOf(s.title);
      return { ...s, fixer: Boolean(s.fixer), plan: hint.plan, entryTitle: hint.title };
    });
}

// Whether a session's worktree is gone: no `.git` in its folder or in one above it, so a released
// worktree whose folder was left behind counts as gone — unless it lies inside a clone — and a
// session started in a subfolder does not. A session with no folder recorded is not known to be gone. `exists` answers for one path.
export function worktreeGone(folder, exists) {
  let at = String(folder ?? "").trim().replaceAll("\\", "/").replace(/\/+$/, "");
  if (!at) return false;
  if (!exists(at)) return true;
  for (; at; at = at.slice(0, Math.max(at.lastIndexOf("/"), 0))) if (exists(`${at}/.git`)) return false;
  return true;
}

// The latest in-progress run of a session's runs, or null.
const liveRunOf = (runs) =>
  (runs ?? []).filter((r) => r?.inProgress || r?.status === "in_progress")
    .sort((a, b) => (timeOf(b.updatedAt) ?? 0) - (timeOf(a.updatedAt) ?? 0))[0] ?? null;

// The stage a run keeps going round, or null: one passed REPEAT_PASSES times.
export function repeatedStageOf(run) {
  let worst = null;
  for (const stage of run?.stages ?? []) {
    const passes = Number(stage?.doneCount ?? 0) + (stage?.status === "in_progress" ? 1 : 0);
    if (passes >= REPEAT_PASSES && (!worst || passes > worst.passes)) worst = { stage: stage.name, passes };
  }
  return worst;
}

// Whether one watched session is stuck, and whether to steer it now:
//   null                     it moves, waits on a question (its answer is on its way), or ended
//   { why: "stalled", … }    no transcript activity for `stallMinutes`
//   { why: "repeating", … }  its live run passed one stage REPEAT_PASSES times
// `steer` is false once this same spell was steered — a stall steered after its last activity, or
// the same stage at the same pass count — so one stuck spell is steered once.
export function stuckOf({ session, runs = [], now = Date.now(), stallMinutes = STALL_MINUTES, steered = null }) {
  const state = stateWord(session);
  if (state === "finished" || state === "waiting") return null;
  const base = { session: session.id, title: session.title ?? null, worktree: session.worktree ?? null, fixer: Boolean(session.fixer), parent: session.parent ?? null };
  const run = liveRunOf(runs);
  const repeated = run ? repeatedStageOf(run) : null;
  if (repeated) {
    const again = steered?.why === "repeating" && steered.stage === repeated.stage && Number(steered.passes) >= repeated.passes;
    return { ...base, why: "repeating", run: run.id ?? null, stage: repeated.stage, passes: repeated.passes, steer: !again };
  }
  const last = timeOf(session.lastActivityAt);
  if (last === null || now - last < stallMinutes * 60_000) return null;
  const again = steered?.why === "stalled" && (timeOf(steered.at) ?? 0) >= last;
  return { ...base, why: "stalled", run: run?.id ?? null, idleMinutes: Math.floor((now - last) / 60_000), steer: !again };
}

// The runs of its sessions that ended blocked and were not followed up yet (ADR 0094 §16.6): the
// person gets one proposal per run — retry, split or drop — and decides.
export function blockedOf({ watched = [], runsBySession = {}, followed = new Set() }) {
  const out = [];
  for (const s of watched) {
    for (const run of runsBySession[s.id] ?? []) {
      if (String(run?.status ?? "").toLowerCase() !== "blocked" || !run.id || followed.has(String(run.id))) continue;
      const stage = (run.stages ?? []).find((x) => x?.status === "blocked")?.name ?? null;
      out.push({ session: s.id, title: s.title ?? null, run: String(run.id), runTitle: run.title ?? null, stage, worktree: run.worktree ?? s.worktree ?? null, fixer: Boolean(s.fixer), parent: s.parent ?? null });
    }
  }
  return out;
}

// Words that answer a gate rather than nudge: an approval, a sign-off, a go to merge, open the pull
// request or mark it ready. Naming the gate ("you are at Personal Validation") is not answering it.
const GATE_ANSWER = /\b(approved?|approving|lgtm|signed[ -]?off|sign[ -]?off)\b|\bpersonal validation (is |has )?(passed|done|approved|granted)\b|\bmark (it |the (pr|pull request) )?(as )?ready\b|\bgo ahead and (merge|create|open)\b|\bmerge (it|the (pr|pull request))\b/i;

// Why a steer may not be sent, or null. A steer nudges, relays a fact from the entry or plan, or
// points at a review finding; it never answers a gate, stops a session or changes its brief, and
// never runs a command in it (ADR 0094 §16.5).
export function steerRefusal(text) {
  const words = String(text ?? "").trim();
  if (!words) return "a steer needs words";
  if (/^[/!]/.test(words)) return "a steer runs no command in the session";
  if (GATE_ANSWER.test(words)) return "a steer never answers a gate";
  if (/\b(stop|abort|cancel|quit|exit|end|kill)\b[^.\n]{0,20}\b(session|run|work|flow)\b/i.test(words)) return "a steer never stops a session";
  if (/\b(ignore|replace|drop|forget|change|rewrite|new)\b[^.\n]{0,20}\b(brief|instructions?|prompt|task you were given)\b/i.test(words)) return "a steer never changes a session's brief";
  return null;
}

// ── Closing merged entries (close-merged, ADR 0094 §16.8) ─────────────────────────────────────

// The statuses `close` asks list_entries for; an app that predates the filter answers every entry,
// so closableEntries applies them again.
export const CLOSABLE_STATUSES = ["in_progress", "ready"];

// The entries a merge may move to Done: prompts in progress or ready, as close-merged keeps them.
export function closableEntries(entries) {
  return (entries ?? []).filter((e) => e?.id && (e.type ?? "prompt") === "prompt" && CLOSABLE_STATUSES.includes(String(e.status ?? "").replace(/-/g, "_").toLowerCase()));
}

// The day the merged search starts from: the oldest `startedOn` of the in-progress entries, else
// 30 days back, as YYYY-MM-DD.
export function mergedSinceOf(entries, now = Date.now()) {
  const started = closableEntries(entries)
    .filter((e) => String(e.status).replace(/-/g, "_").toLowerCase() === "in_progress")
    .map((e) => timeOf(e.startedOn))
    .filter((t) => t !== null);
  const from = started.length ? Math.min(...started) : now - 30 * 86_400_000;
  return new Date(from).toISOString().slice(0, 10);
}

// The merged pull requests that finish an entry: merged into the default branch or a `plan/`
// integration branch; one merged into a stacked parent's branch finishes nothing yet.
export function closingPullRequests(prs, defaultBranch) {
  return (prs ?? []).filter((p) => p?.number && (same(p.baseRefName, defaultBranch) || /^plan\//i.test(String(p.baseRefName ?? ""))));
}

// ── The digest (ADR 0094 §16.9) ──────────────────────────────────────────────────────────────

// The digest is the app's, one per machine, the one the project manager's loop card shows (local
// ADR 0094 §16.9). An answer and a gate it approves the app records from the answer_question and
// decide_gate call itself; the rest of the tick — these kinds — it records through record_digest.
export const DIGEST_KINDS = new Set(["steer", "verdict", "gate-to-person", "follow-up"]);

// The line of the entry, plan or chapter that settled an answer or a steer: required, so the
// person can check the decisions the digest records.
export function settledByOf(kind, settledBy) {
  const settled = String(settledBy ?? "").trim();
  if (!settled) throw new Error(`An ${kind} records the line that settled it: give "settledBy".`);
  return settled;
}

// The answer_question arguments for an answer, its settling line among them: the app keeps that
// line in its digest beside the answer, and never sends it to the waiting session.
export function answerArgsOf(questionId, { choiceIds, text, note, settledBy } = {}) {
  return {
    notificationId: String(questionId),
    choiceIds: choiceIds ?? undefined,
    text: text ?? undefined,
    note: note ?? undefined,
    settledBy: settledByOf("answer", settledBy),
  };
}

// The record_digest arguments for one step of the tick: what it did, about which session, pull
// request, gate or run, the words it sent, and what settled it — required for a steer. A verdict
// carries its pull request, head commit and the merge order then; no other kind carries them.
export function digestLineOf({ kind, repository, subject = null, text = "", settledBy = "", pullRequest = null, head = null, mergeOrder = null }) {
  if (!DIGEST_KINDS.has(kind)) throw new Error(`Unknown digest kind ${kind}.`);
  const settled = kind === "steer" ? settledByOf(kind, settledBy) : String(settledBy ?? "").trim();
  const line = { repository, kind, subject: String(subject ?? "").trim() || "-", decision: String(text ?? "").trim() || "-" };
  if (settled) line.note = settled;
  if (kind === "verdict") {
    line.pullRequest = Number(pullRequest);
    line.head = String(head ?? "");
    if (Array.isArray(mergeOrder)) line.mergeOrder = mergeOrder.map(Number).filter(Number.isInteger);
  }
  return line;
}

// ── Reviewing its pull requests (ADR 0094 §16.7) ─────────────────────────────────────────────
//
// Read only: what `gh pr list`, `gh pr diff` and the checks answer. A verdict advises the person;
// it never posts to GitHub, approves, marks ready or merges.

// The verdicts a review gives one head commit:
//   ready  nothing on its side holds it: it fits its entry, its checks are green, it is level with
//          its base, has no conflict and no open thread
//   fix    its session has something to fix: a misfit, red checks, a conflict, behind its base, an
//          open thread
//   hold   it waits on something else: a stacked parent, an overlapping pull request ahead of it,
//          checks still running, or the person's validation of a draft
export const VERDICTS = new Set(["ready", "fix", "hold"]);

// One rollup of `gh pr view --json statusCheckRollup`: green, red, pending or none.
export function checksStateOf(rollup) {
  const rows = Array.isArray(rollup) ? rollup : [];
  if (rows.length === 0) return "none";
  const word = (r) => String(r?.conclusion || r?.state || r?.status || "").toUpperCase();
  if (rows.some((r) => ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(word(r)))) return "red";
  if (rows.some((r) => ["", "PENDING", "QUEUED", "IN_PROGRESS", "EXPECTED", "WAITING", "REQUESTED"].includes(word(r)))) return "pending";
  return "green";
}

// The paths a pull request touches, from `gh pr view --json files`.
export const filesOf = (pr) => (pr?.files ?? []).map((f) => String(f?.path ?? f ?? "")).filter(Boolean);

// Its readiness, as GitHub answers it: checks, behind its base, a conflict, open review threads.
export function readinessOf(pr, openThreads = 0) {
  const merge = String(pr?.mergeStateStatus ?? "").toUpperCase();
  return {
    checks: checksStateOf(pr?.statusCheckRollup),
    behind: merge === "BEHIND",
    conflicts: String(pr?.mergeable ?? "").toUpperCase() === "CONFLICTING" || merge === "DIRTY",
    draft: pr?.isDraft === true,
    openThreads: Number(openThreads) || 0,
  };
}

// The open pull requests whose head commit no verdict was recorded for yet. `reviewed` maps a
// number to the head its last verdict was for.
export function reviewTargetsOf(prs, reviewed = {}) {
  return (prs ?? []).filter((p) => p?.number && p.headRefOid && reviewed[String(p.number)] !== String(p.headRefOid));
}

// For each open pull request, the others that touch one of its files, and which files.
export function overlapOf(prs) {
  const out = {};
  const list = (prs ?? []).filter((p) => p?.number);
  for (const a of list) {
    const mine = new Set(filesOf(a));
    out[String(a.number)] = list
      .filter((b) => b.number !== a.number)
      .map((b) => ({ with: b.number, files: filesOf(b).filter((f) => mine.has(f)) }))
      .filter((o) => o.files.length > 0);
  }
  return out;
}

// Why a verdict may not be recorded as given, or null. `ready` needs what GitHub answers to agree:
// green checks, level with its base, no conflict, no open thread. Every verdict carries a reason.
export function verdictRefusal({ verdict, reasons = [] } = {}, readiness = null, threadsRead = true) {
  if (!VERDICTS.has(String(verdict))) return `a verdict is one of ${[...VERDICTS].join(", ")}`;
  if (!(reasons ?? []).some((r) => String(r ?? "").trim())) return "a verdict names its reasons";
  if (verdict === "ready" && readiness) {
    if (readiness.draft) return "it is a draft waiting on the person's validation: hold";
    if (!threadsRead) return "its review threads could not be read, so an open one cannot be ruled out";
    if (readiness.checks !== "green") return `its checks are ${readiness.checks}, not green`;
    if (readiness.behind) return "it is behind its base";
    if (readiness.conflicts) return "it has a conflict";
    if (readiness.openThreads > 0) return `it has ${readiness.openThreads} open review thread(s)`;
  }
  return null;
}

// The verdict note, one per head commit: what the person reads in Backlog against the entry.
export function verdictNoteOf({ number, head, verdict, reasons = [] }) {
  return `Review of #${number} at ${String(head ?? "").slice(0, 7)}: ${verdict} — ${(reasons ?? []).map((r) => String(r).trim()).filter(Boolean).join("; ")}.`;
}

// The order to merge in: each pull request after its stacked parent (the one whose head branch is
// its base) and after any earlier-numbered one it overlaps; otherwise ready before fix before hold,
// then by number. `verdicts` maps a number to its last verdict.
export function mergeOrderOf(prs, verdicts = {}) {
  const list = (prs ?? []).filter((p) => p?.number);
  const rank = (p) => ({ ready: 0, fix: 1, hold: 2 })[verdicts[String(p.number)]] ?? 3;
  const overlaps = overlapOf(list);
  const after = new Map(list.map((p) => {
    const parents = list.filter((q) => q.number !== p.number && q.headRefName && q.headRefName === p.baseRefName).map((q) => q.number);
    const earlier = (overlaps[String(p.number)] ?? []).map((o) => o.with).filter((n) => n < p.number);
    return [p.number, [...new Set([...parents, ...earlier])]];
  }));
  const pending = [...list].sort((a, b) => rank(a) - rank(b) || a.number - b.number);
  const order = [];
  const placed = new Set();
  while (pending.length) {
    const at = pending.findIndex((p) => after.get(p.number).every((n) => placed.has(n)));
    const [next] = pending.splice(at < 0 ? 0 : at, 1);
    placed.add(next.number);
    order.push({ number: next.number, verdict: verdicts[String(next.number)] ?? null, after: after.get(next.number) });
  }
  return order;
}

// ── Gates (ADR 0094 §17 and §26) ────────────────────────────────────────────────────────

// The paths always protected — the plugin's own list, first copied from Backlog's stand-in
// (StandIn.AlwaysProtected) and no longer held to it — and the devbook, where every decision record
// lives, but for its requirement and invariant chapters, which are proof (ADR 0094 §17): a gate
// touching one of the rest is the person's. tests/stand-in-contract.test.mjs holds these two lists to
// StandIn.DecisionRecords and StandIn.Specs.
export const ALWAYS_PROTECTED = [".devbook/config.json", ".github/workflows/**", "LICENSE", "LICENSE.*", "infra/**", "**/*.bicep"];
export const DECISION_RECORDS = [".devbook/**"];
export const SPECS = [".devbook/domain/**/requirements*.md", ".devbook/domain/**/*invariants*.md"];

// A path glob: `**` any depth, `*` within one segment; case-insensitive unless `exact`, which a glob
// that exempts a path asks for, as Backlog's matching is.
export function globMatches(glob, file, { exact = false } = {}) {
  const source = String(glob).replace(/\\/g, "/").split("**").map((part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")).join(".*");
  return new RegExp(`^${source.replace(/\.\*\//g, "(?:.*/)?")}$`, exact ? "" : "i").test(String(file).replace(/\\/g, "/"));
}

const inDevbook = (file) => DECISION_RECORDS.some((g) => globMatches(g, file));

// Whether a path is a decision record or another devbook chapter that is no requirement or invariant.
export const isDecisionRecord = (file) => inDevbook(file) && !SPECS.some((g) => globMatches(g, file, { exact: true }));

// Where one held gate goes before anything is judged: a gate with no queue approval — a fixer's,
// or a run the person did not queue — is the person's, and so is every gate but Personal
// Validation, the only one a delegated answer counts at; any other is judged.
export function gateRouteOf(gate) {
  if (!gate?.approval) return { route: "person", why: "no queue approval: a fixer's gate, or a run the person did not queue, is the person's" };
  if (gate.kind && gate.kind !== "personal-validation") return { route: "person", why: `the ${gate.kind} gate asks the person: a project manager decides Personal Validation alone` };
  return { route: "judge", why: null };
}

// The run stages a gate with no pull request yet stands on: the flow's own checks.
export const GATE_STAGES = ["Review", "Build & Test", "Verify"];

// The checks a script can make of a gate, each failure a reason for the person:
//   files     the change's paths, or null when they could not be read
//   flow      the run's flow (its skillId): a spec lane's change has no code behind it, so no evidence
//             to show; one touching the devbook with its flow unknown cannot be told from it
//   pr        the open pull request, when one exists: its checks must be green
//   stages    otherwise the run's stages: Review, Build & Test and Verify must be done (or skipped)
//   limits    the check-in's limits with the herdr IDE's quotas: neither day's budget reached,
//             neither per-item cap, and no Stop all
//   itemSpentTokens  what the entry's runs spent so far, held to each cap when one is set
export function gateChecksOf({ files = null, protectedPaths = [], flow = null, pr = null, stages = null, limits = null, entryId = null, itemSpentTokens = null } = {}) {
  const failures = [];
  const lane = String(flow ?? "").trim().split(":").pop();
  if (same(lane, "flow-spec")) failures.push("it ran on the spec lane, which has no code behind it and so no evidence to show");
  if (!Array.isArray(files)) failures.push("the change's files could not be read, so a protected path cannot be ruled out");
  else {
    const guarded = [...ALWAYS_PROTECTED, ...(protectedPaths ?? [])];
    const hit = files.find((f) => guarded.some((g) => globMatches(g, f)));
    if (hit) failures.push(`it touches the protected path ${hit}`);
    const record = files.find(isDecisionRecord);
    if (record && record !== hit) failures.push(`it touches the decision record or devbook chapter ${record}`);
    if (!lane && !record && files.some((f) => f !== hit && inDevbook(f))) failures.push("the run's flow is unknown and it touches a requirement or invariant, so a spec lane cannot be ruled out");
  }
  if (pr) {
    const checks = checksStateOf(pr.statusCheckRollup);
    if (checks !== "green") failures.push(`its pull request's checks are ${checks}, not green`);
  } else if (Array.isArray(stages)) {
    for (const name of GATE_STAGES) {
      const stage = stages.find((s) => same(s?.name, name));
      if (!stage || !["done", "skipped"].includes(String(stage.status ?? "").toLowerCase())) failures.push(`its ${name} stage is ${stage?.status ?? "missing"}, not done`);
    }
  } else failures.push("neither a pull request's checks nor the run's stages could be read");
  if (!limits?.budget) failures.push("Backlog's budget could not be read");
  else if (limits.budget.reached) failures.push("today's token budget is spent");
  if (entryId && (limits?.entriesAtCap ?? []).map(String).includes(String(entryId))) failures.push("the entry is at its per-item cap");
  else if (limits?.budget && Number.isFinite(Number(limits.budget.itemCapTokens)) && limits.budget.itemCapTokens !== null) {
    const spent = itemSpentTokens === null || itemSpentTokens === undefined ? NaN : Number(itemSpentTokens);
    if (!Number.isFinite(spent)) failures.push("the entry's spend could not be read against its per-item cap");
    else if (spent >= Number(limits.budget.itemCapTokens)) failures.push("the entry is at its per-item cap");
  }
  // The herdr IDE's quotas, merged into `limits` by limitsFrom (local ADR 0094 §18, §20): its budget
  // and cap are held against Backlog's count of the spend — the budget's spentTodayTokens and
  // `itemSpentTokens` — and an unknown spend adds no failure of its own.
  const ide = limits?.ide;
  if (ide?.stopAll) failures.push("the herdr IDE's Stop all is on");
  if (ide?.budgetReached) failures.push("the herdr IDE's daily token budget is spent, by Backlog's count");
  const ideCap = ide?.itemCapTokens;
  const spentOnEntry = itemSpentTokens === null || itemSpentTokens === undefined ? NaN : Number(itemSpentTokens);
  if (entryId && Number.isInteger(ideCap) && Number.isFinite(spentOnEntry) && spentOnEntry >= ideCap) failures.push("the entry is at the herdr IDE's per-item cap, by Backlog's count");
  return failures;
}

// The judge's answer, from a fresh context: { approve, scope, evidence, reasons[], settledBy }.
// Why it cannot carry an approval, or null.
export function judgeRefusal(judge) {
  if (!judge || typeof judge !== "object") return "the judge answered nothing";
  if (judge.scope !== true) return "the judge did not find the change inside the entry's scope and acceptance criteria";
  if (judge.evidence !== true) return "the judge did not find its evidence present: tests, QA captures, review findings closed";
  if (judge.approve !== true) return "the judge did not approve";
  if (!String(judge.settledBy ?? "").trim()) return 'the judge named no line that settled it: give "settledBy"';
  return null;
}

// What the project manager does with one gate: approve it through decide_gate only when it carries
// the person's queue approval, every scripted check passed and the judge approved; otherwise pass
// it to the person with every reason. It never revises or declines a gate: those are the person's.
export function gateDecisionOf({ gate, failures = [], judge = null }) {
  const route = gateRouteOf(gate);
  if (route.route === "person") return { decision: "person", reasons: [route.why] };
  const reasons = [...failures];
  const refused = judgeRefusal(judge);
  if (refused) reasons.push(refused);
  for (const r of judge?.reasons ?? []) if (judge?.approve !== true && String(r ?? "").trim()) reasons.push(String(r).trim());
  if (reasons.length) return { decision: "person", reasons };
  const by = [judge.provider, judge.model].filter(Boolean).join("/");
  return { decision: "approve", note: `${String(judge.settledBy).trim()}${by ? ` (judged by ${by} in a fresh context)` : ""}` };
}

// ── Release (ADR 0094 §16 item 9) ────────────────────────────────────────────────────────────
//
// After merged or closed work, the project manager releases what each of its repository's sessions
// the orchestrator started used: its worktree and disk, its tab, the Docker containers — their
// anonymous volumes with them —, volumes and networks labelled with that worktree, the Aspire
// network its containers used and its devcontainer. A session qualifies once its tab ended and
// its pull request merged or closed; the host's cleanUp skips a worktree with uncommitted changes
// and everything while Docker's engine is down. Another repository's session is never looked at.
// The kill switch holds it like every other step.

export const FINISHED_PR_STATES = Object.freeze(["MERGED", "CLOSED"]);

// Releases every session in `records` of `repository` — a request's or a fixer's — not yet
// released, whose tab ended and whose pull request `pullRequestOf(record)` answers { number, state }
// MERGED or CLOSED. One outcome per session it acted on or skipped for a reason the person should
// hear: { transcriptId, title, folder, pr, outcome, reason?, removed?, unlabelled? }. A session
// still running, or whose pull request is open or not found, is passed over in silence.
export async function releaseEnded({ host, records, repository, limits = null, pullRequestOf }) {
  sessionHost(host);
  if (limits?.killSwitch || limits?.ide?.stopAll) return { stopped: true, outcomes: [] };
  if (!canCleanUp(host)) return { stopped: false, outcomes: [] };
  const listed = await host.list();
  const outcomes = [];
  for (const record of records.all().filter((r) => r.folder && !r.cleanedAt && same(r.repository, repository))) {
    const row = listed.find((s) => s.id === record.transcriptId);
    if (row && !row.archived) continue;
    let pr = null;
    try {
      pr = await pullRequestOf(record);
    } catch (failure) {
      outcomes.push({ transcriptId: record.transcriptId, title: record.title ?? "", folder: record.folder, pr: null, outcome: "error", reason: failure?.message ?? String(failure) });
      continue;
    }
    if (!pr || !FINISHED_PR_STATES.includes(String(pr.state ?? "").toUpperCase())) continue;
    let answer;
    try {
      answer = await host.cleanUp(record.transcriptId);
    } catch (failure) {
      answer = { outcome: "error", reason: failure?.message ?? String(failure) };
    }
    outcomes.push({ transcriptId: record.transcriptId, title: record.title ?? "", folder: record.folder, pr: { number: pr.number ?? null, state: String(pr.state).toUpperCase() }, ...answer });
  }
  return { stopped: false, outcomes };
}

const folderOf = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() || String(folder ?? "");

// The report's release line, or null when nothing was released or skipped: how many were released
// and what they freed, each worktree left behind and why — uncommitted changes above all, which
// only the person resolves — and, as a warning, each unlabelled container left inside a worktree,
// or each worktree whose unlabelled containers could not be read.
export function releaseLine(outcomes) {
  const all = outcomes ?? [];
  if (!all.length) return null;
  const cleaned = all.filter((o) => o.outcome === "cleaned");
  const sum = (key) => cleaned.reduce((n, o) => n + (o.removed?.[key] ?? 0), 0);
  const parts = [`removed ${cleaned.length}`];
  const freed = [["projects", "compose projects"], ["containers", "containers"], ["volumes", "volumes"], ["networks", "networks"]].filter(([key]) => sum(key) > 0).map(([key, word]) => `${sum(key)} ${word}`);
  if (freed.length) parts[0] += ` (${freed.join(", ")})`;
  const left = all.filter((o) => o.outcome !== "cleaned");
  if (left.length) parts.push(`skipped ${left.length}: ${left.map((o) => `${folderOf(o.folder)} (${o.reason ?? o.outcome})`).join(", ")}`);
  const unlabelled = all.flatMap((o) => (o.unlabelled ?? []).map((u) => `${u.name || u.id} (${folderOf(o.folder)}, ${u.via})`));
  if (unlabelled.length) parts.push(`warning, unlabelled containers left inside a worktree: ${unlabelled.join(", ")}`);
  const unread = all.filter((o) => o.unlabelledUnread).map((o) => `${folderOf(o.folder)} (${o.unlabelledUnread})`);
  if (unread.length) parts.push(`warning, the unlabelled-container read failed for ${unread.join(", ")}`);
  return `Release: ${parts.join("; ")}`;
}

// The pull request a recorded session opened, for Release: an update fixer's is the one it was
// started on — it pushes to a pull request it did not open, from a branch of its own; any other
// session's is the newest on the branch its worktree has checked out — a session switches off its
// herdr/ branch to its own — else on the herdr/ branch it started on. `run(command, args)` answers
// { status, stdout, stderr }; `repositoryOf(cwd)` the owner/name of a clone. { number, state } as gh
// answers it (OPEN, MERGED, CLOSED), or null when it opened none.
export async function pullRequestOfRecord(record, { run, repositoryOf }) {
  const repository = record.repository ?? repositoryOf(record.cwd);
  if (!repository) return null;
  if (record.kind === "fixer" && Number.isInteger(record.pullRequest)) {
    const viewed = await run("gh", ["pr", "view", String(record.pullRequest), "-R", repository, "--json", "number,state"]);
    if (viewed.status !== 0) throw new Error(`gh pr view: ${viewed.stderr.trim() || `exit ${viewed.status}`}`);
    return JSON.parse(viewed.stdout);
  }
  const current = await run("git", ["-C", record.folder, "branch", "--show-current"]);
  const branches = [...new Set([current.status === 0 ? current.stdout.trim() : "", record.branch ?? ""].filter(Boolean))];
  for (const branch of branches) {
    const found = await run("gh", ["pr", "list", "-R", repository, "--head", branch, "--state", "all", "--limit", "1", "--json", "number,state"]);
    if (found.status !== 0) throw new Error(`gh pr list: ${found.stderr.trim() || `exit ${found.status}`}`);
    const pr = JSON.parse(found.stdout || "[]")[0];
    if (pr) return pr;
  }
  return null;
}

// ── What a gate is judged on (ADR 0094 §26) ─────────────────────────────────────────────────

// The provider and model the gate judge runs on, from the project manager's gateProvider and
// gateModel arguments: null for either not given, which is this session's.
export function gateJudgeOf({ provider = null, model = null } = {}) {
  const named = (v) => String(v ?? "").trim() || null;
  return { provider: named(provider), model: named(model) };
}

// Whether decide_gate answered with this project manager's own approval: a stand-in's, delegated to
// it. An app from before the delegated answer said so in `by`.
export function approvedByManager(answered) {
  if (answered?.decision !== "approve") return false;
  return answered.by === "project-manager" || (answered.by === "stand-in" && answered.delegated?.to === "project-manager");
}

// decide_gate's arguments for an approval: the provider and model that judged it — the settings',
// else what the judge reported of itself — and neither when nothing names one.
export function decideGateArgsOf({ gate, note, judgeOn = gateJudgeOf(), judge = null }) {
  const provider = judgeOn?.provider ?? gateJudgeOf({ provider: judge?.provider }).provider;
  const model = judgeOn?.model ?? gateJudgeOf({ model: judge?.model }).model;
  return { runId: gate.runId, gate: gate.gate, decision: "approve", note, ...(provider ? { provider } : {}), ...(model ? { model } : {}) };
}
