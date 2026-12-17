// The needs-you logic without herdr: what the shared state holds, which questions are new, the
// toast a question raises, the bell's label and the answer_question arguments a card's pick makes.
// main.js draws it; needs-you.test.mjs holds it.

// Read by the menu mods for their badges and by the answer card.
export const SHARED = "backlog.needsYou";
// The mod that lists the open questions (the Menu's Notifications part) and shows the
// Notifications page.
export const MOD = "backlog-notify";

// The mod that polls Backlog, raises the toasts and opens the page: the top bar's bell, which is
// always on screen, so its commands always arrive (herdr delivers <mod>.<command> to shown copies
// only).
export const TOPBAR = "backlog-topbar";

// The question the Menu's part highlights and the page shows: { id, at }. The top bar's bell, a
// toast, the palette, a row's click, and the page's Previous, Next and answer write it.
export const PICKED = "backlog.selectedQuestion";

// What opens the Notifications page once the pick is written: backlog-area's own command, which
// expands a collapsed Session area (leaving full screen) and selects the page (buttons.js
// NOTIFICATIONS_COMMAND). Some backlog-area copy always shows to run it.
export const OPEN_PAGE = "backlog-area.notifications";

// The origin system the card wears the sparkles glyph for: NotificationOrigins.ClaudeCode on the
// server, as the phone's card does. Any other system keeps its name.
export const CLAUDE_CODE = "Claude Code";

// The most questions the pager draws a dot for; past it the "n / total" alone says where.
export const MAX_DOTS = 12;

// The card's meta line, as the phone's card draws it: the kind and severity as glyphs (each with
// its word), where it came from — the system and the place — and its age. `now` in ms.
export function metaOf(question, now = Date.now()) {
  const severity = ["critical", "warning"].includes(question?.severity) ? question.severity : "info";
  const origin = question?.origin?.system ? { system: question.origin.system, place: question.origin.place || null } : null;
  return { kind: "question", severity, severityLabel: severity[0].toUpperCase() + severity.slice(1), origin, age: ageOf(question?.createdAt, now) };
}

// How long ago, in the phone's short words: "just now", "5m", "3h", "2d".
export function ageOf(at, now = Date.now()) {
  const ms = now - Date.parse(at);
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The session a question waits in: a question Backlog's relay registered for a Claude session
// carries the subject sessions/session/<transcript id> (local ADR 0041 §1).
export function sessionOf(question) {
  const s = question?.subject;
  return s?.context === "sessions" && s?.type === "session" && s.id ? s.id : null;
}

// What a question is: a delivery run's (subject sessions/run/<runId>) an approval, every other one a
// question. The list's filters and rows use the id; LABELS holds the word each draws.
export const KINDS = Object.freeze(["approval", "question"]);
export const LABELS = Object.freeze({ approval: "Approval", question: "Question" });

export function kindOf(question) {
  const s = question?.subject;
  return s?.context === "sessions" && s?.type === "run" && s.id ? "approval" : "question";
}

// The filters the Menu's bell mode sets and the page's pager follows: { project, kind }. `project`
// null is every project, "" the questions without one, else a repository's key (projectKey);
// `kind` "all" or one of KINDS.
export const FILTER = "backlog.notificationFilter";
export const ALL = Object.freeze({ project: null, kind: "all" });

// A repository as the filters and groups compare it: owner/name in lower case, "" for none.
export function projectKey(repository) {
  return typeof repository === "string" ? repository.trim().toLowerCase() : "";
}

// list_repositories' answer as { <projectKey>: alias }, for publish.
export function aliasesOf(answer) {
  const list = Array.isArray(answer) ? answer : Array.isArray(answer?.repositories) ? answer.repositories : [];
  const aliases = {};
  for (const r of list) {
    const key = projectKey(r?.fullName);
    const alias = typeof r?.alias === "string" ? r.alias.trim() : "";
    if (key && alias) aliases[key] = alias;
  }
  return aliases;
}

// The name a question's project goes by: the repository's alias, else its owner/name; null for a
// question without a repository.
export function projectOf(repository, aliases = {}) {
  const key = projectKey(repository);
  return key ? aliases?.[key] ?? repository.trim() : null;
}

// The Claude sessions herdr runs, by transcript id: the name their tab carries (the orchestrator
// names it after the entry), else their terminal's. `terminals`, `panes` and `spaces` are herdr's;
// a terminal is a session's when it carries the label claude.session=<id>.
export function sessionNames(terminals, panes, spaces) {
  const tabs = new Map();
  for (const s of spaces ?? []) for (const t of s?.tabs ?? []) if (t?.id) tabs.set(t.id, t.name);
  const tabOf = new Map((panes ?? []).filter((p) => p?.terminal).map((p) => [p.terminal, p.tab]));
  const names = {};
  for (const t of terminals ?? []) {
    const id = t?.labels?.["claude.session"];
    if (typeof id !== "string" || !id) continue;
    const name = [tabs.get(tabOf.get(t.address)), t.name].map((n) => String(n ?? "").trim()).find(Boolean);
    if (name) names[id.toLowerCase()] = name;
  }
  return names;
}

// Where a question came from, in a few words: "Delivery run" for a run's, the session's name
// (sessionNames) for a session's, else the place or the system the origin names.
export function sourceOf(question, names = {}) {
  if (kindOf(question) === "approval") return "Delivery run";
  const session = sessionOf(question);
  if (session) return names?.[session.toLowerCase()] ?? "Claude session";
  const o = question?.origin;
  return [o?.place, o?.via, o?.system].map((n) => String(n ?? "").trim()).find(Boolean) ?? "Backlog";
}

// What backlog.needsYou holds: every open question in short — its repository (owner/name or null),
// its project's name (projectOf), its kind and its source — and the sessions waiting, once each, in
// the order their newest question was asked. `error` is true while Backlog cannot be read, so a
// menu keeps its badges rather than clearing them. `aliases` is aliasesOf's, `names` sessionNames'.
export function publish(questions, error = false, { aliases = {}, names = {} } = {}) {
  const list = questions.map((q) => {
    const repository = typeof q.repository === "string" && q.repository.trim() ? q.repository.trim() : null;
    return {
      id: q.id, title: q.title, session: sessionOf(q), askedAt: q.createdAt,
      repository, project: projectOf(repository, aliases), kind: kindOf(q), source: sourceOf(q, names),
    };
  });
  const sessions = [...new Set(list.map((q) => q.session).filter(Boolean))];
  return { count: list.length, sessions, questions: list, error: Boolean(error) };
}

// Whether `filter` (FILTER's) lets a question through; `item` carries a repository and a kind.
export function passes(filter, item) {
  const f = filter ?? ALL;
  if (f.project != null && projectKey(item?.repository) !== f.project) return false;
  return !f.kind || f.kind === "all" || item?.kind === f.kind;
}

// The list's order, shared by the bell mode, the page's pager and the bell's pick: one group per
// project — the questions without one last, the others by their oldest open question, filtered or
// not, so a filter never reorders the groups — and the questions inside a group oldest first.
// `items` carry { repository, askedAt }; `keep` is the filter's test. The answer is the groups with
// a question kept, each { key: projectKey, items }.
export function listOrder(items, keep = () => true) {
  const asked = (item) => String(item?.askedAt ?? "");
  const groups = new Map();
  for (const item of [...(items ?? [])].sort((a, b) => asked(a).localeCompare(asked(b)))) {
    const key = projectKey(item.repository);
    if (!groups.has(key)) groups.set(key, []);
    if (keep(item)) groups.get(key).push(item);
  }
  // A Map keeps insertion order, and items went in oldest first: each group sits at its oldest.
  return [...groups].map(([key, list]) => ({ key, items: list }))
    .filter((g) => g.items.length > 0)
    .sort((a, b) => (a.key === "") - (b.key === ""));
}

// The first question the list shows under `filter`, else — the filter hiding every one — the
// first it shows unfiltered; null with nothing open. `published` is backlog.needsYou.
export function firstListed(published, filter) {
  const items = published?.questions ?? [];
  const first = (keep) => listOrder(items, keep)[0]?.items[0] ?? null;
  return first((q) => passes(filter, q)) ?? first(() => true);
}

// The filter to write when the page opens on `id` from a toast or the bell: ALL when the filter
// hides that open question, so the list shows it; null to leave the filter as it is.
export function revealing(filter, published, id) {
  const item = (published?.questions ?? []).find((q) => q.id === id);
  return item && !passes(filter, item) ? { ...ALL } : null;
}

// What backlog.needsYou holds while Backlog cannot be read: what was published last, flagged, so a
// menu keeps its badges and a reload does not raise every question again.
export function unreachable(published) {
  return { ...(published ?? publish([])), error: true };
}

// What backlog.needsYou holds once `id` was answered here, before the bell's next read confirms it.
export function without(published, id) {
  const questions = (published?.questions ?? []).filter((q) => q.id !== id);
  const sessions = [...new Set(questions.map((q) => q.session).filter(Boolean))];
  return { count: questions.length, sessions, questions, error: Boolean(published?.error) };
}

// The questions not yet raised, in the order asked (oldest first, so the newest toast lands on
// top). `seen` keeps every id raised; one no longer open drops out so it can never grow unbounded.
export function fresh(questions, seen) {
  const open = new Set(questions.map((q) => q.id));
  for (const id of [...seen]) if (!open.has(id)) seen.delete(id);
  const added = questions.filter((q) => !seen.has(q.id));
  for (const q of added) seen.add(q.id);
  return added.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

// The notify() call a new question makes: the design's needs-you toast. herdr's toast runs one
// action when clicked: the top bar's command notification-<id>, which opens the Notifications page
// on that question (pickOf). Letting the toast go leaves the question on the bell and in
// backlog.needsYou.
export function toast(question) {
  const n = {
    title: question.title || "Backlog needs you",
    level: "warning",
    action: { name: `${TOPBAR}.notification-${question.id}` },
  };
  if (question.summary) n.body = `${question.summary} — click to answer`;
  else n.body = "Click to answer";
  return n;
}

// The question a top bar command opens the page on: notification-<id> (a toast's click) that one;
// notifications (the bell's click) the list's first row under `filter` (firstListed), or none
// ({ id: null }) so the page says nothing is waiting. Null for any other command. `published` is
// backlog.needsYou. The palette goes through backlog-area's answer-notifications instead.
export function pickOf(command, published, now = Date.now(), filter = ALL) {
  const name = String(command ?? "");
  if (name === "notifications") return { id: firstListed(published, filter)?.id ?? null, at: now };
  const m = /^notification-(.+)$/.exec(name);
  return m ? { id: m[1], at: now } : null;
}

// The bell's tooltip and accessible name, from backlog.needsYou and the last read's error.
export function bellLabel(published, error) {
  const count = published?.count ?? 0;
  if (error) return `Backlog unreachable: ${error}`;
  return count ? `Notifications, ${count} waiting on you` : "Notifications, nothing waiting on you";
}

// The answer_question arguments for a pick: `choices` the choice ids picked, `text` what was
// typed. Refuses, with the reason the card shows, what the question's spec would refuse.
export function answerArgs(question, { choices = [], text = "" } = {}) {
  const spec = question?.answer;
  const typed = (text ?? "").trim();
  if (!spec) return { error: "This question takes no answer here: answer it in Backlog." };
  const known = new Set(spec.choices.map((c) => c.id));
  const picked = choices.filter((id) => known.has(id));
  if (picked.length > 1 && !spec.allowMultiple) return { error: "Pick one answer." };
  const needsText = picked.some((id) => spec.choices.find((c) => c.id === id)?.takesText);
  if (picked.length === 0 && !typed) return { error: spec.takesText ? "Pick an answer or write one." : "Pick an answer." };
  if (picked.length === 0 && !spec.takesText) return { error: "Pick an answer." };
  if (needsText && !typed) return { error: "That answer needs a few words." };
  // Backlog takes a choice or an open answer, never both: words go with a pick only when the pick
  // takes them.
  const args = { notificationId: question.id };
  if (picked.length) args.choiceIds = picked;
  if (typed && (picked.length === 0 || needsText)) args.text = typed;
  return { args };
}
