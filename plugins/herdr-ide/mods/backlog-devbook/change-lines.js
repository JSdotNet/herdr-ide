// What the session's worktree added or changed, for the coloured line the Devbook tab draws beside
// it: per block of an open chapter against its merge-base copy, and per chapter, group and area for
// the lists. The comparison is spec-manager's (its BlockComparison): blocks matched in order, and a
// run of removed blocks followed by added ones read by position as changed. A block only removed has
// no line, since the pane shows the chapter as it is now. Pure functions, no herdr import, so
// node --test reads them; change-line-view.js draws the line.

import { colors, state } from "./backlog-theme.js";
import { headingsOf } from "./devbook-source.js";

// The two kinds a line has: its colour, and the words its tooltip says.
export const CHANGES = Object.freeze({
  added: Object.freeze({ colour: state.done, label: "Added on this branch" }),
  changed: Object.freeze({ colour: colors.primary, label: "Changed on this branch" }),
});

// The most blocks added and removed that are matched in order within one script turn; past it, a
// block the copy also holds anywhere is unchanged and any other is changed.
const MAX_EDITS = 500;

const FENCE = /^( *)(`{3,}|~{3,})/;
const ATX = /^ {0,3}#{1,6}(\s|$)/;
const ITEM = /^ {0,3}(?:[-*+]|\d+[.)])\s/;
const ORDERED = /^ {0,3}\d+[.)]\s/;

// A line's words on one space each, a nested list item led by its depth.
const wordsOf = (line) => {
  const words = line.replace(/\s+/g, " ").trim();
  const nested = /^(\s+)(?:[-*+]|\d+[.)])\s/.exec(line);
  return nested ? `\u0000${nested[1].length}\u0000${words}` : words;
};

// A chapter's blocks, covering it without gaps: [{ start, end, key }], the blank lines after a block
// part of it. `key` is what two blocks are equal on: outside a fence its words, however wrapped, and
// how deep each nested list item is. An ordered list stays one block, so a line beside half of it never restarts its numbers.
export function markdownBlocks(markdown) {
  const text = String(markdown ?? "");
  const blocks = [];
  let open = null; // { start, lines, list, ordered, fenced }
  let fence = null; // the open fence's marker
  let comment = false;
  let blank = false;
  let at = 0;
  const begin = (line, more = {}) => {
    if (open) blocks.push({ ...open, end: at });
    open = { start: at, lines: [line], list: ITEM.test(line), ordered: ORDERED.test(line), fenced: false, done: false, ...more };
  };
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const marker = FENCE.exec(line);
    if (fence) {
      open.lines.push(line);
      if (marker && marker[2][0] === fence[0] && marker[2].length >= fence.length && line.trim() === marker[2]) {
        fence = null;
        if (open.fenced) open.done = true;
      }
    } else if (comment) {
      open.lines.push(line);
      comment = !line.includes("-->");
    } else if (!line.trim()) {
      blank = true;
      if (open) open.lines.push("");
    } else {
      const inItem = open?.list && /^( {2,}|\t)/.test(line);
      const goesOn = open && !open.done && !ATX.test(line)
        && (inItem || (!blank && !(marker && !open.list)) || (blank && open.ordered && ORDERED.test(line)));
      if (goesOn) open.lines.push(line);
      else begin(line, { fenced: Boolean(marker), done: ATX.test(line) });
      if (marker) fence = marker[2];
      else {
        const said = line.replace(/`[^`]*`/g, "");
        comment = said.includes("<!--") && !said.slice(said.lastIndexOf("<!--")).includes("-->");
      }
      blank = false;
    }
    at = Math.min(at + raw.length + 1, text.length);
  }
  if (open) blocks.push({ ...open, end: text.length });
  return blocks.map(({ start, end, lines, fenced }) => ({
    start,
    end,
    key: fenced ? lines.map((l) => l.trimEnd()).join("\n").trimEnd() : lines.map(wordsOf).join(" ").replace(/ +/g, " ").trim(),
  }));
}

// Which of `now`'s keys match one of `was`, in order: [[index in was, index in now]] — Myers' shortest
// edit script, whose cost follows the edits and not the chapter's length — or null past MAX_EDITS.
function matchesOf(was, now) {
  let head = 0;
  while (head < was.length && head < now.length && was[head] === now[head]) head++;
  let tail = 0;
  while (tail < was.length - head && tail < now.length - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  const n = was.length - head - tail;
  const m = now.length - head - tail;
  const most = Math.min(n + m, MAX_EDITS);
  const middle = most + 1;
  const reach = new Int32Array(2 * most + 3); // the furthest x on each diagonal k = x - y
  const trail = []; // reach's used part before each round
  let found = false;
  for (let d = 0; d <= most && !found; d++) {
    trail.push(reach.slice(middle - d - 1, middle + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && reach[middle + k - 1] < reach[middle + k + 1]);
      let x = down ? reach[middle + k + 1] : reach[middle + k - 1] + 1;
      while (x < n && x - k < m && was[head + x] === now[head + x - k]) x++;
      reach[middle + k] = x;
      if (x >= n && x - k >= m) {
        found = true;
        break;
      }
    }
  }
  if (!found) return null;
  const matches = [];
  for (let k = tail; k > 0; k--) matches.push([was.length - k, now.length - k]);
  matches.reverse();
  let x = n;
  let y = m;
  for (let d = trail.length - 1; d >= 0; d--) {
    const at = (k) => trail[d][k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const fromX = d === 0 ? 0 : down ? at(k + 1) : at(k - 1);
    const fromY = d === 0 ? 0 : fromX - (down ? k + 1 : k - 1);
    while (x > fromX && y > fromY) matches.push([head + --x, head + --y]);
    x = fromX;
    y = fromY;
  }
  for (let k = head - 1; k >= 0; k--) matches.push([k, k]);
  return matches.reverse();
}

// The chapter's blocks with what the branch did to each: [{ start, end, change }], `change` "added",
// "changed" or null. `base` is the merge-base text: null when the branch adds the chapter, undefined
// when it does not change it — then the answer is empty.
export function changedBlocks(markdown, base) {
  if (base === undefined) return [];
  const now = markdownBlocks(markdown);
  const ranges = (kind) => now.map(({ start, end }, i) => ({ start, end, change: kind(i) }));
  if (base === null) return ranges(() => "added");
  const was = markdownBlocks(base).map((b) => b.key);
  const matches = matchesOf(was, now.map((b) => b.key));
  if (!matches) {
    const kept = new Set(was);
    return ranges((i) => (kept.has(now[i].key) ? null : "changed"));
  }
  const kinds = new Array(now.length).fill(null);
  let a = 0;
  let b = 0;
  for (const [i, j] of [...matches, [was.length, now.length]]) {
    const removed = i - a;
    for (let k = b; k < j; k++) kinds[k] = k - b < removed ? "changed" : "added";
    a = i + 1;
    b = j + 1;
  }
  return ranges((i) => kinds[i]);
}

// What the branch did to the part of the chapter from `from` to `to`: "added" when all of it is new,
// "changed" when some of it is new or changed, null when none is.
export function changeIn(blocks, from, to) {
  const kinds = new Set((blocks ?? []).filter((b) => b.start < to && b.end > from).map((b) => b.change));
  if (!kinds.has("added") && !kinds.has("changed")) return null;
  return kinds.size === 1 && kinds.has("added") ? "added" : "changed";
}

// Each section's change by its heading's anchor: Map slug → "added" | "changed", an unchanged one
// left out. A section runs to the next heading of its level or above; the title's to the first `##`.
export function sectionChanges(markdown, blocks) {
  const changes = new Map();
  if (!blocks?.length) return changes;
  const text = String(markdown ?? "");
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  // A heading opens a block of its own, so a section is a run of whole blocks, found by counting.
  const at = new Map(blocks.map((b, i) => [b.start, i]));
  const added = [0];
  const changed = [0];
  blocks.forEach((b, i) => {
    added.push(added[i] + (b.change === "added" ? 1 : 0));
    changed.push(changed[i] + (b.change === "changed" ? 1 : 0));
  });
  const headings = headingsOf(text);
  headings.forEach((h, i) => {
    const from = at.get(starts[h.line - 1]);
    if (from === undefined) return;
    let n = i + 1;
    while (n < headings.length && headings[n].level > Math.max(2, h.level)) n++;
    const to = (n < headings.length ? at.get(starts[headings[n].line - 1]) : undefined) ?? blocks.length;
    const fresh = added[to] - added[from];
    const change = fresh === to - from ? "added" : fresh || changed[to] - changed[from] ? "changed" : null;
    if (change && !changes.has(h.slug)) changes.set(h.slug, change);
  });
  return changes;
}

// A run of the chapter's text, `offset` where it starts, split where the change differs: [{ start,
// end, change }] in the chapter's offsets, neighbours alike joined; null when nothing in it changed.
export function changeRuns(text, offset, blocks) {
  const stop = offset + text.length;
  const runs = [];
  for (const b of blocks ?? []) {
    const start = Math.max(b.start, offset);
    const end = Math.min(b.end, stop);
    if (start >= end || !text.slice(start - offset, end - offset).trim()) continue;
    const last = runs.at(-1);
    if (last && last.change === b.change) last.end = end;
    else runs.push({ start, end, change: b.change });
  }
  return runs.some((r) => r.change) ? runs : null;
}

// What the branch did to what a table and its notes say of `id`: the row that opens with it and the
// bullets that do, against the copy's.
export function itemChange(markdown, base, id) {
  if (base === undefined) return null;
  const saidOf = (text) => {
    const said = [];
    let bullet = false;
    for (const line of String(text ?? "").split(/\r?\n/)) {
      const words = line.replace(/[*`]/g, "").replace(/\s+/g, " ").trim();
      const goesOn = bullet && /^\s+\S/.test(line);
      bullet = goesOn || (/^\s*[-*+]\s/.test(line) && words.replace(/^[-+]\s/, "").split(/[:\s]/).find(Boolean) === id);
      if (bullet || (words.startsWith("|") && words.slice(1).split("|")[0].trim() === id)) said.push(words);
    }
    return said.join(" ");
  };
  const now = saidOf(markdown);
  const was = base === null ? "" : saidOf(base);
  if (!now || now === was) return null;
  return was ? "changed" : "added";
}

// The changes of several chapters as one, for a group or an area: "added" when each change is an
// added chapter, else "changed"; null when none has one.
export function joinedChange(changes) {
  const kinds = new Set([...changes].filter(Boolean));
  if (kinds.size === 0) return null;
  return kinds.size === 1 && kinds.has("added") ? "added" : "changed";
}

// Each changed chapter's change: Map path → "added" | "changed".
export const chapterChanges = (changed = [], added = []) => {
  const fresh = new Set(added);
  return new Map(changed.map((p) => [p, fresh.has(p) ? "added" : "changed"]));
};

// Whether a changed path is a source of the C4 view: Structurizr text under the architecture folder.
export const isC4Source = (path) => /^\.devbook\/(?:architecture|arc42)\/.*\.dsl$/i.test(String(path));
