// The project manager's decisions, free of Node and of herdr so `node --test` can hold them (local
// ADR 0080 §2–§3): what its check-in lets the tick do, where each question one of its sessions
// waits on goes — answered here, passed up to the orchestrator, or left for the person — which of
// its sessions is stuck and may be steered, and with what words, which run ended blocked and wants
// a follow-up, which merged pull request moves its entry to Done, and the digest line each answer
// and steer leaves. It queues nothing. pm-call.mjs feeds them what Backlog answered; the model
// writes the answers and the steers itself.

import { aboutOf as orchestratorAboutOf } from "../../orchestrator/assets/orchestrator-logic.mjs";

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

// The transcript id a question waits for: its subject `sessions/session/<id>`, else none.
export function sessionOf(question) {
  const s = question?.subject;
  return s && same(s.context, "sessions") && same(s.type, "session") && s.id ? String(s.id) : null;
}

// A gate is the person's and no agent answers one (ADR 0080 §3): Personal Validation, approving
// or merging a pull request, signing off, a delivery run's own question.
const GATE = /personal validation|\bapprov(e|al|ing)\b|\bmerg(e|ing)\b|ready for review|create (the |a )?pull request|open (the |a )?pull request|sign[ -]?off|\bgate\b/i;

// What crosses projects and is the orchestrator's (ADR 0080 §1, §3): Backlog's limits and capacity.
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
//   route "person"     a gate, or already passed to the person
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

// ── Passing a question up (the orchestrator's inbox, ADR 0080 §3) ─────────────────────────────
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

// ── The check-in (ADR 0080 §2.1, ADR 0051) ──────────────────────────────────────────────────

// What a check_in answer lets the tick do: `stop` (the person's stop or Backlog's kill switch)
// ends the turn and the loop, `pause` does no work this tick. A paused repository holds its
// sessions' starts, never the project manager's answering, watching or closing (ADR 0080 §5).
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

// ── Watching its sessions (ADR 0080 §2.4–§2.6) ──────────────────────────────────────────────

// Minutes with no transcript activity before a session counts as stalled: the `stall` argument.
export const STALL_MINUTES = 30;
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

// The sessions a tick watches — its own: those the orchestrator started for this repository, fixers
// included, never a person's own session in the clone — still live, or finished within
// FOLLOW_UP_HOURS, whose run may have ended blocked. `records` are the orchestrator's records for
// this repository; `sessions` the list_sessions rows that give a record's state and last activity,
// else its transcript's last write.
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
      state: stateWord(s) || null,
      lastActivityAt: s?.lastActivityAt ?? r.lastActivityAt ?? null,
      fixer: r.kind === "fixer",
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
  const base = { session: session.id, title: session.title ?? null, worktree: session.worktree ?? null, fixer: Boolean(session.fixer) };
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

// The runs of its sessions that ended blocked and were not followed up yet (ADR 0080 §2.6): the
// person gets one proposal per run — retry, split or drop — and decides.
export function blockedOf({ watched = [], runsBySession = {}, followed = new Set() }) {
  const out = [];
  for (const s of watched) {
    for (const run of runsBySession[s.id] ?? []) {
      if (String(run?.status ?? "").toLowerCase() !== "blocked" || !run.id || followed.has(String(run.id))) continue;
      const stage = (run.stages ?? []).find((x) => x?.status === "blocked")?.name ?? null;
      out.push({ session: s.id, title: s.title ?? null, run: String(run.id), runTitle: run.title ?? null, stage, worktree: run.worktree ?? s.worktree ?? null, fixer: Boolean(s.fixer) });
    }
  }
  return out;
}

// Words that answer a gate rather than nudge: an approval, a sign-off, a go to merge, open the pull
// request or mark it ready. Naming the gate ("you are at Personal Validation") is not answering it.
const GATE_ANSWER = /\b(approved?|approving|lgtm|signed[ -]?off|sign[ -]?off)\b|\bpersonal validation (is |has )?(passed|done|approved|granted)\b|\bmark (it |the (pr|pull request) )?(as )?ready\b|\bgo ahead and (merge|create|open)\b|\bmerge (it|the (pr|pull request))\b/i;

// Why a steer may not be sent, or null. A steer nudges, relays a fact from the entry or plan, or
// points at a review finding; it never answers a gate, stops a session or changes its brief, and
// never runs a command in it (ADR 0080 §2.5).
export function steerRefusal(text) {
  const words = String(text ?? "").trim();
  if (!words) return "a steer needs words";
  if (/^[/!]/.test(words)) return "a steer runs no command in the session";
  if (GATE_ANSWER.test(words)) return "a steer never answers a gate";
  if (/\b(stop|abort|cancel|quit|exit|end|kill)\b[^.\n]{0,20}\b(session|run|work|flow)\b/i.test(words)) return "a steer never stops a session";
  if (/\b(ignore|replace|drop|forget|change|rewrite|new)\b[^.\n]{0,20}\b(brief|instructions?|prompt|task you were given)\b/i.test(words)) return "a steer never changes a session's brief";
  return null;
}

// ── Closing merged entries (close-merged, ADR 0080 §2.8) ─────────────────────────────────────

// The entries a merge may move to Done: prompts in progress or ready, as close-merged keeps them.
export function closableEntries(entries) {
  return (entries ?? []).filter((e) => e?.id && (e.type ?? "prompt") === "prompt" && ["in_progress", "ready"].includes(String(e.status ?? "").replace(/-/g, "_").toLowerCase()));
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

// ── The digest (ADR 0080 §2.9) ──────────────────────────────────────────────────────────────

export const DIGEST_KINDS = new Set(["answer", "steer", "follow-up", "pass-up", "close"]);

// One digest line: what it decided, about which question, session, run or entry, the words it
// sent, and the line of the entry, plan or chapter that settled it — required for an answer and a
// steer, the decisions the person reads the digest to check.
export function digestLineOf({ kind, repository, subject = null, text = "", settledBy = "", at = new Date().toISOString() }) {
  if (!DIGEST_KINDS.has(kind)) throw new Error(`Unknown digest kind ${kind}.`);
  const settled = String(settledBy ?? "").trim();
  if ((kind === "answer" || kind === "steer") && !settled) {
    throw new Error(`An ${kind} records the line that settled it: give "settledBy".`);
  }
  return { at, kind, repository, subject: subject === null ? null : String(subject), text: String(text ?? ""), settledBy: settled || null };
}
