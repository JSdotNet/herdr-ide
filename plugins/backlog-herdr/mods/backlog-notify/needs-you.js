// The needs-you logic without herdr: what the shared state holds, which questions are new, the
// toast a question raises and the answer_question arguments a card's pick makes. main.js draws it;
// needs-you.test.mjs holds it.

// Read by the menu mods for their badges and by the answer card.
export const SHARED = "backlog.needsYou";
// The mod herdr opens as the answer card (mod.json's overlay) when a toast's Open is pressed.
export const MOD = "backlog-notify";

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
// action when clicked, so clicking it is Open — the answer card, mod.json's overlay — and Later
// is letting it go: the question stays on the bell and in backlog.needsYou.
export function toast(question) {
  const n = {
    title: question.title || "Backlog needs you",
    level: "warning",
    action: { name: "mod.open", args: { name: MOD } },
  };
  if (question.summary) n.body = `${question.summary} — click to answer`;
  else n.body = "Click to answer";
  return n;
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
