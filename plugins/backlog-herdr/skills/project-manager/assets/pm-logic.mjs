// The project manager's decisions, free of Node and of herdr so `node --test` can hold them (local
// ADR 0079 §2–§3): which ready entry of its repository it queues next, and where each question one
// of its sessions waits on goes — answered here, passed up to the orchestrator, or left for the
// person. pm-call.mjs feeds them what Backlog answered; the model writes the answer itself.

// A request still on its way to a session, or running one: the entry is taken.
export const OPEN_REQUEST_STATES = new Set(["requested", "claimed", "started", "linked"]);

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const statusOf = (entry) => String(entry?.status ?? "").replace(/-/g, "_").toLowerCase();

// Whether an entry is filed against the repository.
export function namesRepository(entry, repository) {
  return Array.isArray(entry?.repositories) && entry.repositories.some((r) => same(r, repository));
}

// The entry ids a request already holds: one still open for an entry is never queued twice.
export function takenEntries(requests) {
  return new Set((requests ?? []).filter((r) => r?.entryId && OPEN_REQUEST_STATES.has(String(r.state).toLowerCase())).map((r) => String(r.entryId)));
}

// The next entry to queue: the first, in the order given (rank order), that is a ready prompt of
// this repository, held by no open request, whose every dependency is done. `known` maps an
// entry id to what Backlog said of it, for dependencies outside `entries`; one nobody knows has
// not landed. Answers { entry, held } — `held` the ready entries passed over and why — so the
// tick can say what waits.
export function nextReady({ entries = [], repository, requests = [], known = new Map() }) {
  const byId = new Map(known);
  for (const e of entries) if (e?.id) byId.set(String(e.id), e);
  const taken = takenEntries(requests);
  const held = [];
  for (const e of entries) {
    if (!e || e.type !== "prompt" || statusOf(e) !== "ready" || !namesRepository(e, repository)) continue;
    if (taken.has(String(e.id))) {
      held.push({ id: e.id, title: e.title, why: "queued" });
      continue;
    }
    const missing = (e.dependsOn ?? []).filter((d) => statusOf(byId.get(String(d))) !== "done");
    if (missing.length > 0) {
      held.push({ id: e.id, title: e.title, why: "after", missing });
      continue;
    }
    return { entry: e, held };
  }
  return { entry: null, held };
}

// The transcript id a question waits for: its subject `sessions/session/<id>`, else none.
export function sessionOf(question) {
  const s = question?.subject;
  return s && same(s.context, "sessions") && same(s.type, "session") && s.id ? String(s.id) : null;
}

// A gate is the person's and no agent answers one (ADR 0079 §3): Personal Validation, approving
// or merging a pull request, signing off, a delivery run's own question.
const GATE = /personal validation|\bapprov(e|al|ing)\b|\bmerg(e|ing)\b|ready for review|create (the |a )?pull request|open (the |a )?pull request|sign[ -]?off|\bgate\b/i;

// What crosses projects and is the orchestrator's (ADR 0079 §1, §3): Backlog's limits and capacity.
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

// The line handed up to the orchestrator's tab: one line, naming the repository, the question by
// id and why it crosses projects, so the orchestrator reads it from Backlog rather than the line.
export function handUpLine({ repository, questionId, why }) {
  const reason = String(why ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  return `Project manager for ${repository} passes up Backlog question ${questionId}: ${reason || "it crosses projects"}. Read it with list_needs_you and route it per local ADR 0079 §3.`;
}

// Whether the tick does anything: Backlog's kill switch stops it, and a paused queue or a
// repository paused after three failed sessions stops its queueing, never its answering.
export function holdsOf(requestsAnswer, repository) {
  const killSwitch = Boolean(requestsAnswer?.killSwitch);
  const repositoryPaused = (requestsAnswer?.pausedRepositories ?? []).some((p) => same(p?.repository, repository));
  return { stop: killSwitch, queue: !killSwitch && !requestsAnswer?.paused && !repositoryPaused, repositoryPaused, queuePaused: Boolean(requestsAnswer?.paused) };
}
