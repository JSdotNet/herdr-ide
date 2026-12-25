// How a file's diff is drawn, row by row: the face and its measures, a line of code with its edge and
// numbers, the unchanged lines between two hunks, and a picked remark. The rows hold no handlers:
// main.js's press() tells from where a click fell what it was on.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import * as wrap from "./wrap.js";
import { GAP, ROW, monoFace } from "./stack.js";
import { rowMarked } from "./changes.js";
import { fonts } from "./backlog-theme.js";

// The code's size, its edge's width, and the room between the numbers and the text.
export const SIZE = 12, STRIPE = 3, AFTER = 14;
// The room of a hunk's Stage button.
export const STAGE = 92;
// The face code is drawn in, a character's width in it at SIZE, and the width of one line number.
export const metrics = { face: null, char: 7.2, number: 36 };

// Settles the face from the installed ones, once.
export function face(installed) {
  if (metrics.face) return;
  const found = monoFace(installed, fonts.mono);
  metrics.face = found.face; metrics.char = SIZE * found.advance;
}

// Makes room for line numbers of `digits` digits.
export function measure(digits) { metrics.number = Math.ceil(digits * metrics.char) + 10; }

const toneColor = { keyword: "ansi5", string: "ansi2", number: "ansi6", comment: "muted" };
// A row of code of a file drawn side by side, whatever the pane's own layout.
export const isSplit = (row) => row?.left !== undefined || row?.right !== undefined;
export const lineKey = (line) => line.pair == null ? line.text : `${line.text}\0${line.pair}`;
// A space the text element can't drop at the start or the end of a piece of a line.
const hard = (text) => text.replace(/ /g, "\u00a0");

// The text of one line: in pieces where words changed, so those are colored stronger.
function words(doc, line, t, part, ends) {
  if (part > 0 && (!ends || part >= ends.length)) return div();
  const strong = line.kind === "+" ? t.successText + "50" : t.errorText + "50";
  let pieces = doc.styles.get(lineKey(line));
  const start = ends?.[part - 1] ?? 0, end = ends?.[part] ?? line.text.length;
  if (!pieces) return div().flex_none().whitespace_nowrap().child(hard(line.text.slice(start, end)) || " ");
  if (ends) pieces = wrap.clipPieces(pieces, start, end);
  return h_flex().flex_none().children(pieces.map((p) => div().flex_none().whitespace_nowrap()
    .when(Boolean(p.tone), (e) => e.text_color(t[toneColor[p.tone]]))
    .when(p.marked, (e) => e.bg(strong).rounded(2)).child(hard(p.text))));
}

// The unchanged lines between two hunks, a click on which shows them, and the hunk's Stage or
// Unstage at the right (main.js press()).
function gap(doc, row, t, busy) {
  const hide = row.action === "hide", staging = busy.staging !== undefined && busy.staging === row.stage;
  const reading = !hide && busy.reading !== undefined && busy.reading === row.hunk;
  const count = hide ? row.showing : row.count - row.showing;
  const said = row.kind === "hunk" ? "" : reading ? "Reading…" : `${hide ? "Hide " : ""}${count} unmodified line${count === 1 ? "" : "s"}`;
  return h_flex().w_full().h(GAP).flex_none().px(10).gap(8).items_center().font_family(fonts.base).text_size(12).text_color(t.muted)
    .when(row.stage !== undefined || Boolean(doc.oldBlob), (e) => e.cursor_pointer())
    .child(div().flex_1().min_w(0).truncate().child(said))
    .when(row.stage !== undefined, (e) => e.child(div().flex_none().w(STAGE).h(20).flex().items_center().justify_center().rounded(5).bg(t.raised).text_size(11)
      .text_color(staging ? t.muted : t.foreground).child(staging ? "Updating…" : doc.stage?.staged ? "Unstage hunk" : "Stage hunk")));
}

// An added or removed line's background and the ink of its edge.
const tint = (kind, t) => (kind === "+" ? `${t.successText}26` : kind === "-" ? `${t.errorText}26` : null);
const edge = (kind, t) => (kind === "+" ? t.successText : kind === "-" ? t.errorText : null);

// A walkthrough step's lines (REVIEW_JUMP): the accent, faint, over whatever the line was.
const lit = (t) => `${t.accent}38`;

// A picked remark's rows under its line: the head (kind, line, decision), then its words.
function remarkRow(row, t) {
  const ink = row.decision === "approved" ? t.successText : row.decision === "rejected" ? t.muted : t.blocked;
  return h_flex().w_full().h(ROW).flex_none().items_center().bg(t.raised).border_l(3).border_color(t.accent)
    .pl(metrics.number).pr(10).font_family(fonts.base).text_size(11.5)
    .child(div().min_w(0).truncate().text_color(row.head ? ink : t.foreground).when(row.head, (e) => e.font_semibold())
      .when(!row.head && row.decision === "rejected", (e) => e.line_through()).child(hard(row.words)));
}

function number(n, t, kind) {
  return div().w(metrics.number).flex_none().pr(6).text_right().text_size(11).text_color(edge(kind, t) ?? t.dim).child(n === undefined || n === null ? "" : String(n));
}

// One line of code, or half of a row side by side: its edge, its numbers, its text.
function line(el, doc, code, t, part, ends, picked, numbers) {
  const bg = picked ? lit(t) : tint(code.kind, t), ink = edge(code.kind, t);
  return el.items_center().when(Boolean(bg), (e) => e.bg(bg))
    .child(div().w(STRIPE).h_full().flex_none().when(Boolean(ink), (e) => e.bg(ink)))
    .children(numbers.map((n) => number(part ? null : n, t, code.kind)))
    .child(div().w(AFTER).flex_none()).child(words(doc, code, t, part, ends));
}

// One row of a file's diff. `look`: { mark, staging, reading } — the picked lines in this file or
// null, and the hunks of it being staged and having their unchanged lines read.
export function codeRow(doc, { row, part, ends }, t, look) {
  if (row.kind === "remark") return remarkRow(row, t);
  if (row.kind === "gap" || row.kind === "hunk") return gap(doc, row, t, look);
  const { mark } = look;
  const el = h_flex().w_full().h(ROW).flex_none();
  if (!isSplit(row)) return line(el, doc, row, t, part, ends?.[0], mark && rowMarked(row, mark, false), [row.old, row.next]);
  // A jump's lines are on one side: the left half for removed code, the right one else.
  const half = (side, cuts, old) => {
    const box = h_flex().flex_1().flex_basis(0).min_w(0).h_full().overflow_hidden();
    if (!side) return box.bg(t.raised + "50");
    return line(box, doc, side, t, part, cuts, mark && (mark.side === "old") === old && rowMarked(row, mark, true), [side.n]);
  };
  return el.child(half(row.left, ends?.[0], true)).child(div().w(1).h_full().flex_none().bg(t.border)).child(half(row.right, ends?.[1], false));
}
