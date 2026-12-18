// remarks-store.mjs: the one module that changes a pull request's remarks.json, shared byte for byte
// by pr-walkthrough's walkthrough.mjs (the skills' remarks) and the herdr Reviews mod (the person's
// decisions, edits and own remarks). Every change takes the file's lock, reads the file again, applies
// itself to what it read, writes beside and renames, then lets go: a remark the session saves while
// the person decides one is never lost, and a tab that polls never reads half a file.
//
//   remarks.json  [{ id, head, from: "person" | "review", decision: null | "approved" | "rejected",
//                    kind, file, line, side, text, drafted?, editedAt? }]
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

// The remarks after a review: its own undecided ones from an earlier run go, the decided ones and
// every remark of the person stay, and the new ones follow in the order given, most serious first.
export function mergeReview(remarks, drafted, head) {
  // An undecided remark the person edited is theirs now too: its words stay.
  const kept = remarks.filter((r) => r?.from !== "review" || (r.decision ?? null) !== null || Number.isFinite(r.editedAt));
  const next = [...kept];
  for (const { kind, file, line, side, text } of drafted) {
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

// Takes the file's lock: a file created only when none is there, holding this writer's token. One
// older than STALE_MS was left by a writer that died: it is renamed aside first, so of two writers
// that find it only the one whose rename worked takes it over, and never a lock just taken anew.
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
      if (Date.now() - fs.statSync(at).mtimeMs > stale) {
        const aside = `${at}.${mine}.stale`;
        fs.renameSync(at, aside);
        fs.rmSync(aside, { force: true });
        continue;
      }
    } catch {
      // Gone, or another writer moved it aside first: try to take it again.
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
