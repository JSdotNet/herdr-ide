// remarks-store.mjs: the one module that changes a pull request's remarks.json, shared byte for byte
// by pr-walkthrough's walkthrough.mjs (the skills' remarks) and the herdr Reviews mod (the person's
// decisions, edits and own remarks). Every change takes the file's lock, reads the file again, applies
// itself to what it read, writes beside and renames, then lets go: a remark the session saves while
// the person decides one is kept, and a tab that polls never reads half a file. A change can be lost
// in two cases only, both set out at `lock`: a writer that holds the lock longer than STALE_MS is
// taken for dead, and three writers meeting as a left takeover guard is cleared beside a left lock.
//
//   remarks.json  [{ id, head, from: "person" | "review", decision: null | "approved" | "rejected",
//                    kind, file, line, side, text, drafted?, editedAt?, posted?: { id, url, at } }]
//
// `posted` is set by the Reviews mod's post-review.mjs once GitHub took the remark in a review.
//
// Node only: no herdr import, so node runs it from either folder.

import fs from "node:fs";
import path from "node:path";

export const KINDS = Object.freeze(["Problem", "Question", "Suggestion"]);
export const DECISIONS = Object.freeze(["approved", "rejected"]);
// How long a change waits for another writer's lock, and when a lock is taken to be left behind.
export const WAIT_MS = 10_000;
export const STALE_MS = 15_000;
const STEP_MS = 15;

const filled = (v) => typeof v === "string" && v.trim() !== "";
const decisionOf = (r) => (DECISIONS.includes(r?.decision) ? r.decision : null);

// The next remark id, r<n> one past the highest; an entry without such an id is passed over.
export const nextRemarkId = (remarks) =>
  `r${1 + Math.max(0, ...remarks.map((r) => Number(/^r(\d+)$/.exec(r?.id ?? "")?.[1] ?? 0)))}`;

// Where a remark stands: its file, line and side, a remark without a side being on the new file.
const placeKey = (r) => JSON.stringify([r?.file ?? null, r?.line ?? null, r?.side === "old" ? "old" : "new"]);

// The remarks after a review: its own undecided ones from an earlier run go, the decided ones and
// every remark of the person stay, and the new ones follow in the order given, most serious first.
export function mergeReview(remarks, drafted, head) {
  // An undecided remark the person edited is theirs now too: its words stay.
  const edited = (r) => r?.from === "review" && (r.decision ?? null) === null && Number.isFinite(r.editedAt);
  const kept = remarks.filter((r) => r?.from !== "review" || (r.decision ?? null) !== null || edited(r));
  // A draft on the place of such a remark is taken for the same finding again, and the person's
  // words stand for it. The place is the file, line and side alone, whatever the head: another
  // finding that lands on that place after the head moved is dropped as well. A remark without a
  // line stands for its whole file, so one edited whole-file remark holds back every later
  // whole-file draft on that file.
  const standing = new Set(kept.filter(edited).map(placeKey));
  const next = [...kept];
  for (const { kind, file, line, side, text } of drafted) {
    if (standing.has(placeKey({ file, line, side }))) continue;
    // The id counts past every remark ever stored, so a dropped draft's id is never reused.
    next.push({ id: nextRemarkId([...remarks, ...next]), head, from: "review", decision: null, kind, file, line, side, text });
  }
  return next;
}

// A remark appended as it is given, numbered past every stored one.
export function appendRemark(remarks, remark) {
  return [...remarks, { id: nextRemarkId(remarks), ...remark }];
}

// The person's decision on `id`: approved or rejected, or taken back when the same one is pressed
// again. A remark that is gone is no change.
export function decide(remarks, id, decision) {
  if (!DECISIONS.includes(decision)) throw new Error(`decision is one of ${DECISIONS.join(", ")}`);
  return remarks.map((r) => (r?.id === id ? { ...r, decision: decisionOf(r) === decision ? null : decision } : r));
}

// The person's words for `id`, saved as they type: the decision stays as it is, and the first edit
// keeps the drafted text beside. Empty words are not saved: the last ones stay.
export function edit(remarks, id, text, at = Date.now()) {
  if (!filled(text)) return remarks;
  return remarks.map((r) => (r?.id === id ? { ...r, drafted: r.drafted ?? r.text, text: String(text), editedAt: at } : r));
}

// A remark of the person's own, made on a line of the diff: already approved.
export function addOwn(remarks, { head, kind, file, line, side, text }) {
  if (!KINDS.includes(kind)) throw new Error(`kind is one of ${KINDS.join(", ")}`);
  if (!filled(text)) throw new Error("text is empty");
  if (!filled(file) || !Number.isInteger(line) || line < 1) throw new Error("a remark of your own is on a file and a line");
  return appendRemark(remarks, { head: head ?? null, from: "person", decision: "approved", kind, file, line, side: side === "old" ? "old" : "new", text: String(text) });
}

// The stored remarks; an empty list when none are stored. Throws when the file is no list.
export function readRemarks(file) {
  if (!fs.existsSync(file)) return [];
  const value = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  if (!Array.isArray(value)) throw new Error(`${path.basename(file)} holds no list of remarks`);
  return value;
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// What Windows answers while another process holds a file or it is being deleted: try again.
const BUSY = new Set(["EEXIST", "EPERM", "EACCES", "EBUSY"]);
const token = () => `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`;

// How many times older than a left lock a left takeover guard is before it is cleared.
const GUARD_STALE = 10;

// Whether `at` is there and last written more than `ms` ago.
function olderThan(at, ms) {
  try {
    return Date.now() - fs.statSync(at).mtimeMs > ms;
  } catch {
    return false;
  }
}

// Removes a lock left behind, one writer at a time: under `${at}.takeover`, created only when none is
// there, the lock's age is read again and the lock removed only if it is still old. A second writer
// that saw the same old lock so never removes the fresh one the first then took. Answers whether
// this writer held the guard. A guard already there means another writer is at it: nothing is removed.
function takeOver(at, stale) {
  const guard = `${at}.takeover`;
  try {
    fs.writeFileSync(guard, `${token()}\n`, { flag: "wx" });
  } catch (e) {
    if (!BUSY.has(e?.code)) throw e;
    if (olderThan(guard, stale * GUARD_STALE)) fs.rmSync(guard, { force: true });
    return false;
  }
  try {
    if (olderThan(at, stale)) fs.rmSync(at, { force: true });
  } finally {
    fs.rmSync(guard, { force: true });
  }
  return true;
}

// Takes the file's lock: a file created only when none is there, holding this writer's token. One
// older than `stale` was left by a writer that died and is taken over (takeOver). What that costs: a
// writer that dies between creating the guard and removing it leaves the guard, and every takeover
// then fails closed — "being changed by another writer", nothing lost — until the guard is
// GUARD_STALE times older than a left lock and is cleared. Clearing it is unguarded, so a change can
// still be lost when a guard and a lock were both left and three writers meet at that instant. And a
// writer that lives but holds the lock longer than `stale` is taken for dead: no scheme on plain
// files tells the two apart. The file is never half written: every change is written beside and
// renamed (updateRemarks).
function lock(file, { wait = WAIT_MS, stale = STALE_MS } = {}) {
  const at = `${file}.lock`;
  const mine = token();
  const since = Date.now();
  for (;;) {
    try {
      fs.writeFileSync(at, `${mine}\n`, { flag: "wx" });
      return { at, mine };
    } catch (e) {
      if (!BUSY.has(e?.code)) throw e;
    }
    try {
      if (olderThan(at, stale) && takeOver(at, stale)) continue;
    } catch (e) {
      // Windows holds the lock or the guard for a moment: wait and try again.
      if (!BUSY.has(e?.code)) throw e;
    }
    if (Date.now() - since > wait) throw new Error(`${path.basename(file)} is being changed by another writer: try again`);
    sleep(STEP_MS);
  }
}

// Lets go of the lock, only while it is still this writer's.
function unlock({ at, mine }) {
  try {
    if (fs.readFileSync(at, "utf8").trim() === mine) fs.rmSync(at, { force: true });
  } catch {
    // Already gone.
  }
}

// Renames `temp` over `file`, trying again while Windows holds `file` (a reader, the indexer).
function replace(temp, file, { wait = WAIT_MS } = {}) {
  const since = Date.now();
  for (;;) {
    try {
      fs.renameSync(temp, file);
      return;
    } catch (e) {
      if (!BUSY.has(e?.code) || Date.now() - since > wait) {
        fs.rmSync(temp, { force: true });
        throw e;
      }
      sleep(STEP_MS);
    }
  }
}

// The one way remarks.json is changed: `change(remarks)` answers the new list, from the file as it is
// now. Answers that list.
export function updateRemarks(file, change, options = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const held = lock(file, options);
  try {
    const next = change(readRemarks(file));
    const temp = `${file}.${token()}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`);
    replace(temp, file, options);
    return next;
  } finally {
    unlock(held);
  }
}
