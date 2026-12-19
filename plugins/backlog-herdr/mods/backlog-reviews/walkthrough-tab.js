// The Walkthrough tab of a pull request's page: what it draws from the stored walkthrough.json — the
// shape skills/pr-walkthrough/assets/walkthrough.mjs saves, { repository, number, head, writtenAt,
// gist, steps: [{ title, text, file, start?, end?, side? }], rest: [{ file, why }] } — and the Walkthrough
// card's state (./review-session.js cardsOf). Pure, so the tests load it without herdr; main.js draws
// it, and backlog-changes follows the jump a step's click publishes (REVIEW_JUMP).
//
//   not-started  what the skill does and Walk me through it
//   running      "Claude is reading 3 files for the walkthrough." and Stop
//   done         the gist, the numbered steps — the one whose lines Changes shows marked — and the
//                files in `rest` folded under them
//   outdated     done, for an older head commit: still readable, saying the pull request changed since,
//                with Walk me through it again
//   unreadable   the stored file cannot be read, an empty one included: says so, with Walk me through
//                it again
//
// Every word of the walkthrough is drawn as text: nothing is rendered as Markdown, run or followed.

import { SKILLS, STARTING, WAITING } from "./review-session.js";

// What a step's click publishes for the Changes tab: { review, file, start, end, side, at }. A copy of
// backlog-changes' changes.js name, since a mod imports only its own folder.
export const REVIEW_JUMP = "backlog.reviewJump";

const WALK = SKILLS.find((s) => s.id === "walk");
export const WALK_AGAIN = "Walk me through it again";
export const CHANGED_SINCE = "The pull request changed since this walkthrough: its lines may have moved.";
export const ASK_LABEL = "Ask Claude about this change";
export const SEE_REMARKS = "See remarks";

const filled = (v) => typeof v === "string" && v.trim() !== "";
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "Claude is reading 3 files for the walkthrough.", from the files the fetch counted, else the
// pull request as a whole.
export function readingText(files) {
  return Number.isInteger(files) && files > 0
    ? `Claude is reading ${count(files, "file")} for the walkthrough.`
    : "Claude is reading the pull request for the walkthrough.";
}

// The stored walkthrough (review-session.mjs status `walkthrough`: null, { doc } or { error }) read
// into { head, gist, steps: [{ no, title, text, file, start, end, side }], rest: [{ file, why }] },
// { error } when it cannot be drawn, or null when none is stored.
export function walkthroughOf(stored) {
  if (!stored) return null;
  if (stored.error) return { error: String(stored.error) };
  const doc = stored.doc;
  const broken = (why) => ({ error: `walkthrough.json holds no walkthrough this tab can show: ${why}.` });
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return broken("it is not a JSON object");
  if (!filled(doc.gist)) return broken("its gist is empty");
  if (!Array.isArray(doc.steps) || doc.steps.length === 0) return broken("it has no steps");
  const steps = [];
  for (const [i, s] of doc.steps.entries()) {
    if (!s || !filled(s.title) || !filled(s.text) || !filled(s.file)) return broken(`step ${i + 1} lacks a title, a text or a file`);
    const lines = Number.isInteger(s.start) && Number.isInteger(s.end) && s.start > 0 && s.start <= s.end;
    steps.push({ no: i + 1, title: s.title, text: s.text, file: s.file, start: lines ? s.start : null, end: lines ? s.end : null, side: s.side === "old" ? "old" : "new" });
  }
  const rest = (Array.isArray(doc.rest) ? doc.rest : []).filter((r) => r && filled(r.file)).map((r) => ({ file: r.file, why: filled(r.why) ? r.why : "" }));
  return { head: typeof doc.head === "string" ? doc.head : null, gist: doc.gist, steps, rest };
}

// Where a step points, as its row says it: `Basket/SignInHandler.cs:16-18`, `… (removed)` on the old side.
export function placeOf(step) {
  if (!step?.start) return step?.file ?? "";
  const lines = step.start === step.end ? `${step.start}` : `${step.start}-${step.end}`;
  return `${step.file}:${lines}${step.side === "old" ? " (removed lines)" : ""}`;
}

// What a step's click publishes: the file, and its lines on their side when it has them.
export function jumpOf(review, step, at = Date.now()) {
  if (!review || !step?.file) return null;
  const jump = { review, file: step.file, at };
  return step.start ? { ...jump, start: step.start, end: step.end, side: step.side === "old" ? "old" : "new" } : jump;
}

// Whether `jump`, the published REVIEW_JUMP, is this step's of the pull request `review`: the same
// file and lines on the same side, and no remark's pick. Two steps on the same lines are both shown.
function stepShown(step, jump, review) {
  if (!jump || !review || jump.review !== review || jump.remark || jump.file !== step.file) return false;
  if (!step.start) return !jump.start;
  return jump.start === step.start && jump.end === step.end && (jump.side === "old" ? "old" : "new") === step.side;
}

// What opening the finished tab publishes: the first step's jump, so Changes shows where the
// walkthrough begins; null while one of its steps is shown already, or there is no walkthrough to
// show. `view` is walkTabOf's answer.
export function openJumpOf(view, review, at = Date.now()) {
  const steps = view?.walk?.steps ?? [];
  if (!steps.length || steps.some((s) => s.on)) return null;
  return jumpOf(review, steps[0], at);
}

// The folded list under the steps: "4 files you can skim", null when there are none.
export const restLabel = (rest) => (rest?.length ? `${count(rest.length, "file")} you can skim` : null);

// The question Ask sends, trimmed; null when nothing was typed.
export const askText = (value) => (filled(value) ? String(value).trim().replace(/\s+/g, " ") : null);

// The button beside Ask: Review it while the review is not started, its progress while it runs, See
// remarks once it is done; none while the installed plugin has no pr-review skill (no Review card).
export function nextOf(reviewCard) {
  if (!reviewCard) return null;
  if (reviewCard.state === "done") return { id: "remarks", label: SEE_REMARKS, disabled: null };
  if (reviewCard.state === "running") return { id: "show-review", label: "Show progress", disabled: null };
  const start = reviewCard.actions?.find((a) => a.id === "start");
  return { id: "review", label: start?.label ?? "Review it", disabled: start ? null : reviewCard.disabled ?? null };
}

// The tab: { state, text, note, actions: [{ id, label, primary }], disabled, error, walk, next }.
// `card` is the Walkthrough card, `stored` the status's walkthrough, `head` the pull request's head
// commit (null while unknown), `files` the number of changed files, `reviewCard` the Review card or
// null, `review` the pull request's key and `jump` the published REVIEW_JUMP: each step of `walk`
// carries `on`, true for the one Changes shows.
export function walkTabOf({ card, stored = null, head = null, files = null, reviewCard = null, review = null, jump = null } = {}) {
  const base = { state: "not-started", text: WALK.what, note: null, actions: [], disabled: null, error: card?.error ?? null, walk: null, next: null };
  if (!card) return { ...base, disabled: "Reading this pull request's session…" };
  // A start or a send under way, a first one or a rerun.
  if (card.text === STARTING) return { ...base, state: "running", text: STARTING };
  if (card.state === "running") {
    return { ...base, state: "running", text: card.waiting ? WAITING : readingText(files),
      actions: [...(card.waiting ? [{ id: "show", label: "Show progress", primary: true }] : []), { id: "stop", label: "Stop", primary: false }] };
  }
  if (card.state !== "done") {
    const start = card.actions?.find((a) => a.id === "start");
    // A file that is there and is not JSON — an empty one, which the status does not count as the
    // skill's output, so the card is not done — is still a walkthrough that cannot be read.
    if (stored?.error) {
      return { ...base, state: "unreadable", text: `The stored walkthrough cannot be read. ${stored.error}`, actions: start ? [{ id: "start", label: WALK_AGAIN, primary: true }] : [], disabled: card.disabled ?? null };
    }
    return { ...base, text: card.text ?? WALK.what, actions: start ? [{ id: "start", label: WALK.act, primary: true }] : [], disabled: card.disabled ?? null };
  }
  const again = card.again ? [] : [{ id: "start", label: WALK_AGAIN, primary: true }];
  const read = walkthroughOf(stored);
  const walk = read && !read.error ? { ...read, steps: read.steps.map((s) => ({ ...s, on: stepShown(s, jump, review) })) } : read;
  if (!walk || walk.error) {
    return { ...base, state: "unreadable", text: `The stored walkthrough cannot be read. ${walk?.error ?? "walkthrough.json is gone."}`, actions: again, disabled: card.again ?? null };
  }
  const next = nextOf(reviewCard);
  if (head && walk.head && walk.head !== head) {
    return { ...base, state: "outdated", text: walk.gist, note: CHANGED_SINCE, actions: again, disabled: card.again ?? null, walk, next };
  }
  return { ...base, state: "done", text: walk.gist, walk, next };
}
