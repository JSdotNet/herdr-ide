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

// What backlog.needsYou holds: every open question in short, and the sessions waiting, once each,
// in the order their newest question was asked. `error` is true while Backlog cannot be read, so a
// menu keeps its badges rather than clearing them.
export function publish(questions, error = false) {
  const list = questions.map((q) => ({ id: q.id, title: q.title, session: sessionOf(q), askedAt: q.createdAt }));
  const sessions = [...new Set(list.map((q) => q.session).filter(Boolean))];
  return { count: list.length, sessions, questions: list, error: Boolean(error) };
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
// notifications (the bell's click) the oldest open one, or none ({ id: null }) so the page says
// nothing is waiting. Null for any other command. `published` is backlog.needsYou. The palette goes
// through backlog-area's answer-notifications instead.
export function pickOf(command, published, now = Date.now()) {
  const name = String(command ?? "");
  if (name === "notifications") {
    const oldest = [...(published?.questions ?? [])]
      .sort((a, b) => String(a.askedAt ?? "").localeCompare(String(b.askedAt ?? "")))[0];
    return { id: oldest?.id ?? null, at: now };
  }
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
