// Every changed file's diff as one list to scroll, as Claude Desktop's Changes view has it, without
// herdr: the files as a tree and in its order, which start folded, git's output cut into files, and
// the list's items with where each starts. main.js draws it; stack.test.mjs holds it.
import { appendRow, logicalRow } from "./wrap.js";

// The faces code is drawn in, best first, each with a character's width as a share of the text size.
// A face that is not installed makes gpui fall back to a proportional one: columns no longer line up
// and the wrap's estimate is wrong.
const FACES = [["Fira Code", 0.6], ["Cascadia Mono", 0.586], ["Consolas", 0.55], ["Courier New", 0.6]];

// The first of FACES among the installed families, else the fallback: { face, advance }.
export function monoFace(installed, fallback) {
  const have = new Set(installed ?? []);
  const [face, advance] = FACES.find(([name]) => have.has(name)) ?? [fallback, 0.6];
  return { face, advance };
}

export const fileId = (f) => `${f.group}\0${f.path}`;

const byName = (a, b) => {
  const x = a.toLowerCase(), y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
};

// The files as a tree's rows, folders first and by name: { kind: "dir", path, name, depth, open } and
// { kind: "file", file, name, depth }. A folder that holds one folder alone is one row with it
// ("skills/execute-plan"); one in `closed`, by its path, hides what it holds.
export function treeRows(files, closed = new Set()) {
  const root = { dirs: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/"), name = parts.pop();
    let at = root;
    for (const part of parts) {
      if (!at.dirs.has(part)) at.dirs.set(part, { dirs: new Map(), files: [] });
      at = at.dirs.get(part);
    }
    at.files.push({ file, name });
  }
  const out = [];
  const walk = (node, prefix, depth) => {
    for (const first of [...node.dirs.keys()].sort(byName)) {
      let name = first, dir = node.dirs.get(first);
      while (!dir.files.length && dir.dirs.size === 1) {
        const [next, inner] = [...dir.dirs][0];
        name += `/${next}`; dir = inner;
      }
      const path = prefix + name, open = !closed.has(path);
      out.push({ kind: "dir", path, name, depth, open });
      if (open) walk(dir, `${path}/`, depth + 1);
    }
    for (const f of node.files.sort((a, b) => byName(a.name, b.name))) out.push({ kind: "file", file: f.file, name: f.name, depth });
  };
  walk(root, "", 0);
  return out;
}

// The files in the tree's order, so the list scrolls as the tree reads.
export const inTreeOrder = (files) => treeRows(files).filter((r) => r.kind === "file").map((r) => r.file);

// More changed lines than FILE_LINES in one file, or than ALL_LINES over it and the files before it:
// that file starts folded, and is read when it is unfolded.
export const FILE_LINES = 1500, ALL_LINES = 20000;
export function startFolded(files) {
  const out = new Set();
  let total = 0;
  for (const f of files) {
    const lines = (f.add ?? 0) + (f.del ?? 0);
    if (lines > FILE_LINES || total + lines > ALL_LINES) out.add(fileId(f));
    else total += lines;
  }
  return out;
}

// `git diff` of several files, cut into one text a file, each as git prints it for that file alone.
// Null when it is not `paths` in order — a file with no diff, a conflict, or two entries for one path.
export function sections(text, paths) {
  const starts = [];
  for (let at = text.startsWith("diff --git ") ? 0 : -1; at >= 0;) {
    starts.push(at);
    const next = text.indexOf("\ndiff --git ", at);
    at = next < 0 ? -1 : next + 1;
  }
  if (starts.length !== paths.length) return null;
  const out = starts.map((at, i) => text.slice(at, starts[i + 1]));
  // Git quotes a path with other than plain characters; the count vouches for those.
  const named = out.every((part, i) => {
    const line = part.slice(0, part.indexOf("\n"));
    return line.endsWith('"') || line === `diff --git a/${paths[i]} b/${paths[i]}`;
  });
  return named ? out : null;
}

// The order git prints files in, whatever order they are asked for.
export const inGitOrder = (files) => [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

// A file's rows without the "@@" headers: the unchanged lines between two hunks say as much. A hunk
// that can be staged keeps its action, on the row of the lines before it when that comes right
// before, else on a row of its own.
export function withoutHeaders(rows, patches = null) {
  const out = [];
  for (const row of rows) {
    if (row.kind !== "hunk") { out.push(row); continue; }
    if (!patches?.[row.hunk]) continue;
    const last = out[out.length - 1];
    if (last?.kind === "gap" && last.action === "show") out[out.length - 1] = { ...last, stage: row.hunk };
    else out.push({ ...row, stage: row.hunk });
  }
  return out;
}

// Heights in px: a line of code, a row of unchanged lines, a file's header, the space under a
// file and under a folded one.
export const ROW = 20, GAP = 30, HEAD = 34, SPACE = 12, FOLDED = 4;

// One file's items: its rows, wrapped at `columns` (null: not wrapped), then `say`, words in place of
// rows or after them, `room` px high; neither when it is folded. Each is { kind: "row" | "say" |
// "space", row, part, ends, height }, the space last.
export function fileItems({ rows = null, say = null, split = false, columns = null, room = HEAD } = {}) {
  const out = [];
  if (rows) {
    for (const row of rows) {
      if (row.kind === "gap" || row.kind === "hunk") { out.push({ kind: "row", row, part: 0, ends: null, height: GAP }); continue; }
      const one = { starts: [0], ends: [] };
      if (columns) appendRow(one, row, split, columns);
      const ends = one.ends[0] ?? null;
      for (let part = 0; part < (columns ? one.starts[1] : 1); part++) out.push({ kind: "row", row, part, ends, height: ROW });
    }
  }
  if (say !== null) out.push({ kind: "say", words: say, height: room });
  out.push({ kind: "space", height: out.length ? SPACE : FOLDED });
  return out;
}

// The whole list: each file's header, then its items. `files` is [{ id, items }]. Answers { items,
// sizes, tops, starts, ids }: `tops[i]` is where item i starts, with the end after the last; `starts`
// each file's first item by id; `ids[i]` the file item i is of. The first file has no header: the bar
// over the list, which names the file at its top, is that.
export function stack(files) {
  const items = [], sizes = [], tops = [0], starts = new Map(), ids = [];
  const push = (id, item) => { items.push(item); ids.push(id); sizes.push(item.height); tops.push(tops[tops.length - 1] + item.height); };
  files.forEach((f, i) => {
    starts.set(f.id, items.length);
    if (i > 0) push(f.id, { kind: "head", height: HEAD });
    for (const item of f.items) push(f.id, item);
  });
  return { items, sizes, tops, starts, ids };
}

// The item drawn at `y`, -1 in an empty list.
export const itemAt = (plan, y) => (plan.items.length ? logicalRow(plan.tops, Math.max(0, y)) : -1);

// The file the bar over the list names at `y`: the one whose lines are at the top. While the next
// one's header is still there to read, that is the file before it.
export function fileAt(plan, y) {
  const at = itemAt(plan, y);
  return at < 0 ? null : plan.ids[plan.items[at].kind === "head" ? at - 1 : at];
}

// Where a file starts under the bar that names it: the item after its header.
export function fileStart(plan, id) {
  const at = plan.starts.get(id);
  return at === undefined ? -1 : plan.items[at].kind === "head" ? at + 1 : at;
}

const lineOf = (item) => {
  const r = item?.row;
  return r ? [r.kind ?? "split", r.action ?? "", r.old ?? r.left?.n ?? "", r.next ?? r.right?.n ?? "", item.part].join(" ") : item?.kind;
};

// The item of `next` that shows what `plan` had at `y`, so the reader stays on it when files above are
// read, folded or wrapped anew; -1 when nothing has to move. Of a line that is gone, the same place in
// its file, and of a file that is gone, nothing.
export function keepPlace(plan, next, y) {
  const at = plan ? itemAt(plan, y) : -1;
  if (at < 0) return -1;
  const id = plan.ids[at], from = next.starts.get(id);
  if (from === undefined) return -1;
  let end = from;
  while (next.ids[end] === id) end++;
  const line = lineOf(plan.items[at]);
  let to = -1;
  for (let i = from; i < end && to < 0; i++) if (lineOf(next.items[i]) === line) to = i;
  if (to < 0) to = Math.max(from, Math.min(from + at - plan.starts.get(id), end - 1));
  return next.tops[to] === plan.tops[at] ? -1 : to;
}

// `git log --format=LOG` as [{ sha, parent, title, author, at }], newest first; `at` in ms.
export const LOG = "%H%x1f%P%x1f%s%x1f%an%x1f%ct";
export function parseLog(text) {
  return String(text ?? "").split("\n").filter(Boolean).map((line) => {
    const [sha, parents, title, author, at] = line.split("\x1f");
    return { sha, parent: parents.split(" ")[0] || null, title, author, at: Number(at) * 1000 };
  });
}

// How long ago, short: "now", "5m ago", "2h ago", "3d ago".
export function ago(at, now) {
  const m = Math.floor((now - at) / 60000);
  return m < 1 ? "now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}
