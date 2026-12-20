// The Remarks tab of a pull request's page: what it draws from the stored remarks.json — the list
// ./remarks-store.mjs keeps, [{ id, head, from, decision: null | "approved" | "rejected", kind, file,
// line, side, text, posted? }] — and the Review card's state (./review-session.js cardsOf). Pure, so the tests
// load it without herdr; main.js draws it and changes a remark through remarks.mjs.
//
//   not-started  what the skill does and Review it
//   running      "Claude is reviewing 3 files. Its remarks appear here." and Stop
//   done         each remark: kind, file and line, text, Approve, Reject and Edit; none: Claude found
//                nothing to remark on
//   outdated     done, for an older head commit: says the pull request changed since, with Review it again
//   unreadable   remarks.json cannot be read: says so, with Review it again
//
// The bar under the remarks (postBarOf) is drawn in every state in which a remark waits to be posted —
// one of the person's own before any review included — and always once a review is finished.
//
// The tab's title says "3 to decide" while remarks wait and "all decided" once a review is finished
// and none does, the Reviews row "3 to decide", and "reviewing" while the skill runs. Every word of a remark is drawn as text:
// nothing is rendered as Markdown, run or followed.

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
export const ALL_DECIDED = "all decided";
export const POSTED = "Posted";
export const MESSAGE_LABEL = "Message to go with them, optional";
// The bar's three buttons, in the order drawn: Comment only alone on the left, the others on the right.
export const POST_ACTIONS = Object.freeze([
  { id: "COMMENT", label: "Comment only" },
  { id: "REQUEST_CHANGES", label: "Request changes" },
  { id: "APPROVE", label: "Approve pull request" },
]);
export const POSTING = "Posting the review…";
export const NEEDS_WORDS = "Approve a remark or write a message first.";
export const NO_HEAD = "The pull request's head commit is not read yet.";

const filled = (v) => typeof v === "string" && v.trim() !== "";
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const decisionOf = (r) => (r?.decision === "approved" || r?.decision === "rejected" ? r.decision : null);
// A remark the tab can draw: one it cannot is neither shown nor posted.
const drawable = (r) => Boolean(r) && filled(r.id) && KINDS.includes(r.kind) && filled(r.file) && filled(r.text);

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
    .filter(drawable)
    .map((r) => ({
      id: r.id, kind: r.kind, file: r.file, text: String(r.text), from: r.from === "review" ? "review" : "person",
      line: Number.isInteger(r.line) && r.line > 0 ? r.line : null, side: r.side === "old" ? "old" : "new",
      head: filled(r.head) ? r.head : null, decision: decisionOf(r), edited: Number.isFinite(r.editedAt),
      posted: r.posted ? { url: filled(r.posted.url) ? r.posted.url : null, at: Number.isFinite(r.posted.at) ? r.posted.at : null } : null,
    }));
  return { list };
}

// How many remarks wait on the person's decision.
export const undecidedOf = (list) => (list ?? []).filter((r) => r.decision === null).length;
// Whether a remark was made for `head`: one with no head recorded is, and so is every one while
// `head` is not known.
const forHead = (r, head) => !filled(r.head) || !head || r.head === head;
// What a press posts, the one rule the bar counts by and post-review.mjs sends by: a remark the tab
// can draw, approved, not posted before and made for `head`. One approved at an older head stays
// here, since its line may have moved.
export const isPending = (r, head = null) => drawable(r) && r.decision === "approved" && !r.posted && forHead(r, head);
export const toPostOf = (list, head = null) => (list ?? []).filter((r) => isPending(r, head));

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
    posted: remark.posted ? { label: POSTED, url: remark.posted.url } : null,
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

// The tab's title note: "running" while the review runs, "3 to decide" while remarks wait, "all
// decided" once a review is finished — done, or outdated, which is done at an older head — and there
// are remarks of which none waits, else none. The person's own remarks alone decide nothing.
export function tabNoteOf(reviewCard, stored) {
  if (reviewCard?.state === "running" || reviewCard?.text === STARTING) return "running";
  const list = remarksOf(stored)?.list ?? [];
  return toDecideText(undecidedOf(list)) ?? (reviewCard?.state === "done" && list.length ? ALL_DECIDED : "");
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

// The tab: { state, text, note, actions: [{ id, label, primary }], disabled, error, remarks, undecided,
// bar }. `card` is the Review card (null while the plugin has no pr-review skill), `stored` the
// status's remarks, `reviewed` the head commit the last review ran at, `head` the pull request's (null
// while unknown), `files` the number of changed files, `ready` false until the session's status is
// read. `bar` says whether the post bar is drawn: once a review is finished, and in any state while a
// remark waits to be posted.
export function remarksTabOf(input = {}) {
  const view = stateOf(input);
  return { ...view, bar: view.state === "done" || view.state === "outdated" || toPostOf(view.remarks, input.head ?? null).length > 0 };
}

function stateOf({ card = null, stored = null, reviewed = null, head = null, files = null, ready = true } = {}) {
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

// The label GitHub shows before a remark Claude drafted (post-review.mjs AI_LABEL).
export const AI_LABEL = "AI: ";

// The bar under the remarks: what a press posts and to whose pull request, how many stay here, and
// the three buttons. `list` is remarksOf's list, `message` the words typed, `author` the pull
// request's author, `busy` true while a post runs, `moved` true when the review ran at another head
// (nothing can be posted then), `head` the page's head commit (null while unread), `last`
// post-review.mjs's last answer for this pull request and `prUrl` the pull request's page.
//   { line, actions: [{ id, label, disabled }], note: { tone, text, again, url } | null }
export function postBarOf({ list = [], message = "", author = null, busy = false, moved = false, head = "known", last = null, prUrl = null } = {}) {
  const posted = toPostOf(list, head === "known" ? null : head);
  const toPost = posted.length;
  const drafted = posted.filter((r) => r.from === "review").length;
  const undecided = undecidedOf(list);
  const rejected = (list ?? []).filter((r) => r.decision === "rejected").length;
  const older = head && head !== "known" ? (list ?? []).filter((r) => isPending(r) && !forHead(r, head)).length : 0;
  const whose = author ? `${author}'s pull request` : "the pull request";
  const posting = toPost === 0 ? "No remarks" : count(toPost, "approved remark");
  const stay = [undecided ? `${undecided} still to decide` : null, rejected ? `${rejected} rejected` : null, older ? `${older} approved ${OLDER}` : null].filter(Boolean);
  // post-review.mjs puts AI_LABEL before every remark Claude drafted; the bar says so before the press.
  const marked = !drafted ? "" : drafted === 1 && toPost === 1 ? `, marked "${AI_LABEL}" as Claude drafted it`
    : `, ${drafted === toPost ? "all" : drafted} marked "${AI_LABEL}" as Claude drafted ${drafted === 1 ? "it" : "them"}`;
  const line = `${posting} will be posted to ${whose}${marked}.${stay.length ? ` ${stay.join(stay.length > 2 ? ", " : " and ")} ${undecided + rejected + older === 1 ? "stays" : "stay"} here.` : ""}`;
  const words = filled(message);
  const off = (id) => {
    if (busy) return POSTING;
    if (moved) return CHANGED_SINCE;
    if (!head) return NO_HEAD;
    if (id !== "APPROVE" && toPost === 0 && !words) return NEEDS_WORDS;
    return null;
  };
  return { line, actions: POST_ACTIONS.map((a) => ({ ...a, disabled: off(a.id) })), note: busy ? { tone: "info", text: POSTING } : postNoteOf(last, prUrl) };
}

// post-review.mjs's exit code when it refuses to run: its environment is a Claude session's
// (BACKLOG_REVIEW is 1, or CLAUDECODE is set), which herdr inherits when it is started from such a
// session's shell. Nothing was read or sent.
export const REFUSED_EXIT = 2;
export const NOT_POSTED_SESSION = "The review was not posted: herdr was started from a Claude session's shell. Start herdr from another shell, then post again.";

// The answer the bar keeps from a run of post-review.mjs, `run` being its { code, stdout, stderr }:
// the script's own answer, `session` when it refused to run, and `unknown` when it gave none — it may
// have ended after GitHub took the review.
export function postAnswerOf(run) {
  if (run?.code === REFUSED_EXIT) return { outcome: "session", error: null };
  let doc = null;
  try { doc = run?.code === 0 ? JSON.parse(String(run.stdout).trim()) : null; } catch { doc = null; }
  return doc?.outcome ? doc : { outcome: "unknown", error: `post-review.mjs gave no answer (${String(run?.stderr ?? "").trim() || "no output"}).` };
}

// What the bar says after a press, from postAnswerOf's answer: { tone, text, again, url } or null.
export function postNoteOf(last, prUrl = null) {
  if (!last?.outcome) return null;
  const why = last.error ? String(last.error) : "";
  switch (last.outcome) {
    case "session": return { tone: "warning", text: NOT_POSTED_SESSION, again: false, url: null };
    case "posted": return { tone: "info", text: "The review is posted.", again: false, url: last.review?.url ?? prUrl };
    case "moved": return { tone: "warning", text: why || "The pull request moved on since this review: nothing was posted.", again: true, url: null };
    case "refused": return { tone: "error", text: `GitHub refused the review: ${why || "it gave no reason"}. Your remarks and message are kept.`, again: false, url: null };
    case "lost": return { tone: "warning", text: `${why} Post it again.`.trim(), again: false, url: null };
    case "unknown": return { tone: "error", text: `${why} Look on the pull request before you post again.`.trim(), again: false, url: prUrl };
    case "failed": return { tone: "error", text: why || "Nothing was posted.", again: false, url: null };
    case "off": return { tone: "warning", text: why || NEEDS_WORDS, again: false, url: null };
    default: return { tone: "error", text: why || "The review could not be posted.", again: false, url: null };
  }
}
