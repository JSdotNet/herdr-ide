// The Remarks tab of a pull request's page: what it draws from the stored remarks.json — the list
// ./remarks-store.mjs keeps, [{ id, head, from, decision: null | "approved" | "rejected", kind, file,
// line, side, text }] — and the Review card's state (./review-session.js cardsOf). Pure, so the tests
// load it without herdr; main.js draws it and changes a remark through remarks.mjs.
//
//   not-started  what the skill does and Review it
//   running      "Claude is reviewing 3 files. Its remarks appear here." and Stop
//   done         each remark: kind, file and line, text, Approve, Reject and Edit; none: Claude found
//                nothing to remark on
//   outdated     done, for an older head commit: says the pull request changed since, with Review it again
//   unreadable   remarks.json cannot be read: says so, with Review it again
//
// The tab's title and the Reviews row say "3 to decide" while remarks wait, the row "reviewing" while
// the skill runs. Every word of a remark is drawn as text: nothing is rendered as Markdown, run or followed.

import { SKILLS, STARTING, WAITING, skillState } from "./review-session.js";

const REVIEW = SKILLS.find((s) => s.id === "review");
// Published when a remark is saved — by the Remarks tab, or one of the person's own by the Changes tab
// (backlog-changes' changes.js names it too): { review, at }. The page and the mode's rows read again.
export const REMARKS_CHANGED = "backlog.reviewRemarks";
export const KINDS = Object.freeze(["Problem", "Question", "Suggestion"]);
export const NOTHING = "Claude found nothing to remark on.";
export const REVIEW_AGAIN = "Review it again";
export const CHANGED_SINCE = "The pull request changed since this review: its remarks may be on lines that moved.";
export const OLDER = "on an older commit";
export const NO_SKILL = "The installed backlog-herdr has no pr-review skill: update the plugin to review here.";
export const REVIEWING = "reviewing";

const filled = (v) => typeof v === "string" && v.trim() !== "";
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const decisionOf = (r) => (r?.decision === "approved" || r?.decision === "rejected" ? r.decision : null);

// "Claude is reviewing 3 files. Its remarks appear here.", from the files the fetch counted.
export function reviewingText(files) {
  return Number.isInteger(files) && files > 0
    ? `Claude is reviewing ${count(files, "file")}. Its remarks appear here.`
    : "Claude is reviewing the pull request. Its remarks appear here.";
}

// "3 to decide", or null when nothing waits.
export const toDecideText = (n) => (n > 0 ? `${n} to decide` : null);

// The stored remarks (review-session.mjs status `remarks`: null, { list } or { error }) read into
// { list } — each remark the tab can draw, the rest left out — or { error }, or null when none are stored.
export function remarksOf(stored) {
  if (!stored) return null;
  if (stored.error) return { error: String(stored.error) };
  const list = (Array.isArray(stored.list) ? stored.list : [])
    .filter((r) => r && filled(r.id) && KINDS.includes(r.kind) && filled(r.file) && filled(r.text))
    .map((r) => ({
      id: r.id, kind: r.kind, file: r.file, text: String(r.text), from: r.from === "review" ? "review" : "person",
      line: Number.isInteger(r.line) && r.line > 0 ? r.line : null, side: r.side === "old" ? "old" : "new",
      head: filled(r.head) ? r.head : null, decision: decisionOf(r), edited: Number.isFinite(r.editedAt),
    }));
  return { list };
}

// How many remarks wait on the person's decision.
export const undecidedOf = (list) => (list ?? []).filter((r) => r.decision === null).length;

// Where a remark is, as its row says it: `SignInHandler.cs:17`, `… (removed line)` on the old side.
export function placeOf(remark) {
  const name = String(remark?.file ?? "").split("/").pop();
  if (!remark?.line) return name;
  return `${name}:${remark.line}${remark.side === "old" ? " (removed line)" : ""}`;
}

// A remark as its row draws it: the buttons' words follow its decision, a rejected one struck through;
// `older` says it was made on another head commit than the pull request's `head`.
export function rowOf(remark, head = null) {
  const d = remark.decision;
  return {
    ...remark, place: placeOf(remark), struck: d === "rejected", older: Boolean(head && remark.head && remark.head !== head) ? OLDER : null,
    approve: { label: d === "approved" ? "Approved" : "Approve", on: d === "approved" },
    reject: { label: d === "rejected" ? "Rejected" : "Reject", on: d === "rejected" },
    tip: `${remark.from === "person" ? "Your remark" : "Claude's remark"} on ${remark.file}${remark.line ? ` line ${remark.line}` : ""}`,
  };
}

// What a remark's pick publishes for the Changes tab (backlog.reviewJump): its line, and the remark
// drawn under it.
export function remarkJumpOf(review, remark, at = Date.now()) {
  if (!review || !remark?.file) return null;
  const jump = { review, file: remark.file, at, remark: { id: remark.id, kind: remark.kind, text: remark.text, decision: remark.decision, line: remark.line, side: remark.side } };
  return remark.line ? { ...jump, start: remark.line, end: remark.line, side: remark.side } : jump;
}

// The tab's title note: "running" while the review runs, "3 to decide" while remarks wait, else none.
export function tabNoteOf(reviewCard, stored) {
  if (reviewCard?.state === "running" || reviewCard?.text === STARTING) return "running";
  return toDecideText(undecidedOf(remarksOf(stored)?.list)) ?? "";
}

// What the Reviews mode's row says of a pull request: "reviewing" while its review runs, "3 to decide"
// while remarks wait, else null. `mark` is review-session.mjs marks' entry, `session` the live
// terminal's { live, status } or null.
export function rowNoteOf(mark, session = null) {
  if (!mark) return null;
  const { state } = skillState("review", { record: mark.record, outputs: mark.outputs ?? {}, outputsAt: mark.outputsAt ?? {}, session });
  if (state === "running") return { text: REVIEWING, tone: "working" };
  const text = toDecideText(mark.undecided ?? 0);
  return text ? { text, tone: "blocked" } : null;
}

// The tab: { state, text, note, actions: [{ id, label, primary }], disabled, error, remarks, undecided }.
// `card` is the Review card (null while the plugin has no pr-review skill), `stored` the status's
// remarks, `reviewed` the head commit the last review ran at, `head` the pull request's (null while
// unknown), `files` the number of changed files, `ready` false until the session's status is read.
export function remarksTabOf({ card = null, stored = null, reviewed = null, head = null, files = null, ready = true } = {}) {
  const read = remarksOf(stored);
  const list = read?.list ?? [];
  const remarks = list.map((r) => rowOf(r, head));
  const base = { state: "not-started", text: REVIEW.what, note: null, actions: [], disabled: null, error: card?.error ?? null, remarks, undecided: undecidedOf(list) };
  if (!ready) return { ...base, disabled: "Reading this pull request's session…" };
  if (!card) return { ...base, state: remarks.length ? "done" : "not-started", text: remarks.length ? null : REVIEW.what, disabled: NO_SKILL };
  if (card.text === STARTING) return { ...base, state: "running", text: STARTING };
  if (card.state === "running") {
    return { ...base, state: "running", text: card.waiting ? WAITING : reviewingText(files),
      actions: [...(card.waiting ? [{ id: "show", label: "Show progress", primary: true }] : []), { id: "stop", label: "Stop", primary: false }] };
  }
  const again = card.state === "done" && !card.again ? [{ id: "start", label: REVIEW_AGAIN, primary: true }] : [];
  if (read?.error) return { ...base, state: "unreadable", text: `The stored remarks cannot be read. ${read.error}`, remarks: [], undecided: 0, actions: again, disabled: card.again ?? null };
  if (card.state !== "done") {
    const start = card.actions?.find((a) => a.id === "start");
    return { ...base, text: card.text ?? REVIEW.what, actions: start ? [{ id: "start", label: REVIEW.act, primary: true }] : [], disabled: card.disabled ?? null };
  }
  // The review ran at another head: its remarks may sit on lines that moved. A remark kept from
  // before says so on its own row (`older`), and a review at this head clears the note.
  const older = Boolean(head && reviewed && reviewed !== head);
  const done = { ...base, state: older ? "outdated" : "done", text: remarks.length ? null : NOTHING };
  return older ? { ...done, note: CHANGED_SINCE, actions: again, disabled: card.again ?? null } : done;
}
