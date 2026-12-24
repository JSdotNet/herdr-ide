// Claude's message text before TextView draws it, without herdr. markdown.test.mjs holds it.

// A line markdown gives its own block, so no break is added on it or before it: a table row, a
// heading, a list item, a quote, a setext underline or a thematic break (a fence: fenceOpener).
const BLOCK = /^\s*\||^\s{0,3}#{1,6}(?:\s|$)|^\s*(?:[-*+]|\d+[.)])(?:\s|$)|^\s*>|^\s{0,3}(?:=+|-+)\s*$|^\s{0,3}(?<rule>[-*_])(?:\s*\k<rule>){2,}\s*$/;
// A GFM table's delimiter row, leading and trailing pipes optional: "--- | :---:" or "|---|---|".
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/;
// A list item's marker and the spaces after it: its text starts after them (one, when there are
// none or five and more: then the rest is code in the item).
const ITEM = /^([ \t]*)([-*+]|\d+[.)])([ \t]*)(.*)$/;
const RULE = /^\s{0,3}(?<rule>[-*_])(?:\s*\k<rule>){2,}\s*$/;
const HEADING = /^\s{0,3}#{1,6}(?:\s|$)/;
// The HTML blocks CommonMark knows, by their first line, and what ends each: the line holding its
// end mark, or (null) the next blank line. The last, a tag alone on its line, starts a block only
// after a blank line; a line markMarkdown begins with a search mark is never one.
const BLOCK_TAGS = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
const HTML = [
  { start: /^\s*<(?:script|pre|style|textarea)(?:\s|>|$)/i, end: /<\/(?:script|pre|style|textarea)>/i },
  { start: /^\s*<!--/, end: /-->/ },
  { start: /^\s*<\?/, end: /\?>/ },
  { start: /^\s*<![A-Za-z]/, end: />/ },
  { start: /^\s*<!\[CDATA\[/, end: /\]\]>/ },
  { start: new RegExp(`^\\s*</?(?:${BLOCK_TAGS})(?:\\s|/?>|$)`, "i"), end: null },
  { start: /^\s*(?:<[A-Za-z][\w-]*(?:\s+[^<>]*)?\/?>|<\/[A-Za-z][\w-]*\s*>)\s*$/, end: null, afterBlank: true },
];
const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/;

// The fence a line opens ("```", "~~~~"), or null: three or more backticks or tildes, where a
// backtick run with a backtick after it is inline code. `atStart`: only a fence at the line's
// start (codeParts), else any indent (markMarkdown, hardBreaks).
export function fenceOpener(line, { atStart = false } = {}) {
  const f = FENCE.exec(line);
  if (!f || (atStart && f[1]) || (f[2][0] === "`" && f[3].includes("`"))) return null;
  return f[2];
}

// Whether a line closes `fence`: a bare run of its character at least as long, nothing after it
// (CommonMark: a closing fence takes no info string).
export function closesFence(line, fence, { atStart = false } = {}) {
  const f = FENCE.exec(line);
  return Boolean(f) && !(atStart && f[1]) && f[2][0] === fence[0] && f[2].length >= fence.length && !f[3].trim();
}

// The column after the spaces and tabs `ws` from column `w`, a tab to the next multiple of four.
const advance = (w, ws) => {
  for (const c of ws) w = c === "\t" ? w + 4 - (w % 4) : w + 1;
  return w;
};
// A line's indent in columns.
const indentOf = (line) => advance(0, /^[ \t]*/.exec(line)[0]);

// The column a list item's text starts at, or null when the line starts none.
const itemColumn = (line) => {
  const m = ITEM.exec(line);
  if (!m || RULE.test(line) || (m[3] === "" && m[4] !== "")) return null;
  const at = indentOf(m[1]) + m[2].length;
  const gap = advance(at, m[3]) - at;
  return at + (m[4] === "" || gap > 4 ? 1 : gap);
};

// Each single newline in plain text made a hard break (a "\" before it), so a line of Claude's
// stays a line as in the terminal: in markdown a single newline only joins two lines. None at a
// blank line, on or before a BLOCK line, inside a fenced block (its fences included), an indented
// code block (four columns past the text of the list item it is in, if any), an HTML block, a
// table (a delimiter row, the line above it and the rows below to a blank line) or a code span
// running on to the next line, or after a line already ending in one (a "\" or two spaces), so it
// can run twice.
export function hardBreaks(md) {
  const lines = md.replace(/\r/g, "").split("\n");
  const blank = (i) => lines[i].trim() === "";
  const code = codeLines(lines);
  const table = tableLines(lines, code);
  const verbatim = lines.map((_l, i) => code[i] || table[i]);
  const spans = codeSpans(lines, (i) => verbatim[i] || blank(i));
  const starts = lineStarts(lines);
  const spanned = lines.map((l, i) => spans.some((s) => starts[i] + l.length > s.start && starts[i] + l.length < s.end));
  const plain = (i) => !verbatim[i] && !blank(i) && !BLOCK.test(lines[i]);
  return lines.map((l, i) => (i < lines.length - 1 && plain(i) && plain(i + 1) && !spanned[i] && !/(\\| {2})$/.test(l) ? `${l}\\` : l)).join("\n");
}

// The offset each line starts at in the lines joined.
function lineStarts(lines) {
  let at = 0;
  return lines.map((l) => { const start = at; at += l.length + 1; return start; });
}

// Which lines are a table's, `code` telling the lines that are none.
function tableLines(lines, code) {
  const blank = (i) => lines[i].trim() === "";
  const table = [];
  lines.forEach((l, i) => {
    if (code[i] || table[i] || i === 0 || blank(i - 1) || code[i - 1] || table[i - 1] || !DELIMITER.test(l)) return;
    table[i - 1] = true;
    for (let j = i; j < lines.length && !blank(j) && !fenceOpener(lines[j]); j++) table[j] = true;
  });
  return table;
}

// Which lines are in a fenced block (its fences included), an indented code block or an HTML block.
function codeLines(lines) {
  const blank = (i) => lines[i].trim() === "";
  const verbatim = [];
  let fence = null;
  let html = null;
  // The columns the text of each list item the line is in starts at, innermost last.
  const items = [];
  let code = false;
  lines.forEach((l, i) => {
    const afterBlank = i === 0 || blank(i - 1);
    if (fence) {
      verbatim[i] = true;
      if (closesFence(l, fence)) fence = null;
      return;
    }
    if (html) {
      if (!html.end && blank(i)) html = null;
      else {
        verbatim[i] = true;
        if (html.end?.test(l)) html = null;
        return;
      }
    }
    if (blank(i)) return;
    const indent = indentOf(l);
    // After a blank line, a line short of an item's text ends that item.
    if (afterBlank) while (items.length && indent < items.at(-1)) items.pop();
    const base = items.at(-1) ?? 0;
    code = indent - base >= 4 && (afterBlank || code);
    if (code) return void (verbatim[i] = true);
    if ((fence = fenceOpener(l))) return void (verbatim[i] = true);
    const tag = HTML.find((h) => h.start.test(l) && (!h.afterBlank || afterBlank));
    if (tag) {
      verbatim[i] = true;
      const opened = tag.start.exec(l)[0].length;
      if (!tag.end || !tag.end.test(l.slice(opened))) html = tag;
      return;
    }
    const column = itemColumn(l);
    if (column !== null) {
      while (items.length && indent < items.at(-1)) items.pop();
      items.push(column);
    } else if (RULE.test(l) || HEADING.test(l)) items.length = 0;
  });
  return verbatim;
}

// The code spans, as { start, end } offsets into the lines joined: within each paragraph (lines
// between ones `apart` tells; a BLOCK line starts a new one, a heading or a `row` is one alone), a run of
// backticks opens a span the next run of the same length closes, and is plain backticks when none
// does. A backslash before a backtick outside a span makes it plain.
function codeSpans(lines, apart, row = () => false) {
  const spans = [];
  const starts = lineStarts(lines);
  let from = 0;
  const scan = (to) => {
    if (to <= from) return;
    const text = lines.slice(from, to).join("\n");
    const runs = [...text.matchAll(/`+/g)].map((m) => ({ at: m.index, length: m[0].length }));
    for (let k = 0; k < runs.length; k++) {
      let { at, length } = runs[k];
      if (text[at - 1] === "\\") { at += 1; length -= 1; }
      if (!length) continue;
      const close = runs.findIndex((r, j) => j > k && r.length === length);
      if (close < 0) continue;
      spans.push({ start: starts[from] + at, end: starts[from] + runs[close].at + length });
      k = close;
    }
  };
  lines.forEach((l, i) => {
    if (apart(i)) { scan(i); from = i + 1; } else if ((BLOCK.test(l) || row(i)) && i > from) { scan(i); from = i; }
    if (!apart(i) && (HEADING.test(l) || row(i))) { scan(i + 1); from = i + 1; }
  });
  scan(lines.length);
  return spans;
}

// What is no prose outside code: a link's address or a bare URL. A reference
// definition needs no rule: it is never drawn.
const ADDRESS = /\]\((?:[^()\n]|\([^()\n]*\))*\)|https?:\/\/[^\s<>]+/g;
// The word alone, an emphasis's underscores beside it no part of it.
const RECOMMENDATION = /(?<![\p{L}\p{N}]_*)Recommendations?(?!_*[\p{L}\p{N}])/gu;

// What of `md` is no prose, as { start, end } offsets into it: `code` its code spans, `apart` those,
// its code and HTML blocks and its addresses.
function notProse(md) {
  const lines = md.split("\n");
  const block = codeLines(lines);
  const table = tableLines(lines, block);
  const code = codeSpans(lines, (i) => block[i] || lines[i].trim() === "", (i) => table[i]);
  const apart = [...code];
  lineStarts(lines).forEach((start, i) => { if (block[i]) apart.push({ start, end: start + lines[i].length }); });
  for (const m of md.matchAll(ADDRESS)) apart.push({ start: m.index, end: m.index + m[0].length });
  return { code, apart };
}

// Where `md` says "Recommendation" or "Recommendations", capitalised as Claude labels its advice,
// as { start, end } offsets into `md` for TextView's highlight_range. Never in code, an HTML block
// or a link's address.
export function recommendationRanges(md) {
  if (!md.includes("Recommendation")) return [];
  const { apart } = notProse(md);
  return [...md.matchAll(RECOMMENDATION)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length }))
    .filter((r) => !apart.some((s) => r.start < s.end && r.end > s.start));
}

// The line, or the lines, after a path.
const LINE = /(?:(?::\d+(?:-\d+)?){1,2}|#L\d+(?:-L?\d+)?)$/;
// A path from a drive or the root, spaces allowed past its first folder, and one from the working
// folder or "~", with a slash and no spaces; `foo\.bar` is a pattern. No "[": it would end the
// link's text for main.js's search marks.
const ROOTED = /^(?:[A-Za-z]:[\\/]|\/(?=[^\s\\/]+\/))(?![\\/])[^<>:"|?*[\]\r\n]+$/;
const RELATIVE = /^(?![\\/])(?!\w+\\\.\w+$)[\p{L}\p{N}_.@+~()\\/-]*[\\/][\p{L}\p{N}_.@+~-]+$/u;
// A file's name: it ends in an extension that starts with a letter.
const FILE_NAME = /(?:^|[\\/]|[^\\/.\s])\.[A-Za-z][A-Za-z0-9]{0,11}$/;

// The link address for what a code span holds, or null when it names no file.
function pathAddress(code) {
  const line = LINE.exec(code)?.[0] ?? "";
  const path = code.slice(0, code.length - line.length);
  // " -" is a command's option, not a path.
  if (!FILE_NAME.test(path) || path.includes(" -")) return null;
  const rooted = ROOTED.test(path);
  if (!rooted && !RELATIVE.test(path)) return null;
  const address = path.replace(/\\/g, "/").split("/")
    .map((part, i) => (rooted && i === 0 ? part : encodeURIComponent(part).replace(/[()*']/g, (c) => `%${c.charCodeAt(0).toString(16)}`)))
    .join("/");
  return `${rooted ? `file://${address.startsWith("/") ? "" : "/"}` : ""}${address}${line}`;
}

// The spans that stand in a link's or an image's text: "[…](" and "[…][", read in one pass.
function linkedSpans(md, spans) {
  const linked = new Set();
  const open = [];
  let next = 0;
  for (let i = 0; i < md.length; i++) {
    if (spans[next]?.start === i) { i = spans[next++].end - 1; continue; }
    const c = md[i];
    if (c === "\\") i++;
    else if (c === "[") open.push(next);
    else if (c === "]" && open.length) {
      const first = open.pop();
      if (md[i + 1] === "(" || md[i + 1] === "[") for (let k = first; k < next; k++) linked.add(spans[k]);
    }
  }
  return linked;
}

// `md` with each code span that names a file made a link to it (./link-target.js reads the
// address), the span kept as the link's text. None in a code block, an HTML block or a link.
export function linkCodePaths(md) {
  if (!md.includes("`")) return md;
  const lines = md.split("\n");
  const code = codeLines(lines);
  const table = tableLines(lines, code);
  const spans = codeSpans(lines, (i) => code[i] || lines[i].trim() === "", (i) => table[i]);
  const linked = linkedSpans(md, spans);
  let out = "", last = 0;
  for (const s of spans) {
    const span = md.slice(s.start, s.end);
    // After a "!" the link would be an image.
    const address = linked.has(s) || md[s.start - 1] === "!" ? null : pathAddress(span.replace(/^`+|`+$/g, "").trim());
    if (!address) continue;
    out += `${md.slice(last, s.start)}[${span}](${address})`;
    last = s.end;
  }
  return out + md.slice(last);
}

// "#12" or "owner/name#12" as GitHub reads it in prose: not a part of a word, a path, an entity or a
// quoted value, and after no "!", which would make the link an image; a "-" or "/" before it only
// after another number ("#12/#13"). Five digits at most: six are a colour.
const PULL_REQUEST = /(?<![\p{L}\p{N}&\\#"'=.!]_{0,3})(?<!(?<!#\d{1,5})[-/])([A-Za-z0-9][\w-]*\/[\w.-]+)?#([1-9]\d{0,4})(?!-?_{0,3}[\p{L}\p{N}])/gu;
// A file's name before the "#", not a repository's. No "js": next.js is a repository.
const FILE = /\.(?:cs|css|html|json|md|mdx|mjs|ps1|py|razor|ts|tsx|txt|ya?ml)$/i;
// An HTML tag or comment in a line, and a reference's definition with the label it defines.
const TAG = /<!--[\s\S]*?-->|<\/?[A-Za-z][^<>\n]*>/g;
const DEFINITION = /^ {0,3}\[([^\]\n]+)\]:.*$/gm;

// `md` with each pull request it names by number made a link to it on GitHub, a bare "#12" in
// `repository` (owner/name; null when not known: then only "owner/name#12" is). GitHub sends the
// address on to the issue when the number is one's. None in code, HTML, a link or its definition.
export function linkPullRequests(md, repository) {
  if (!md.includes("#")) return md;
  const named = [...md.matchAll(PULL_REQUEST)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length, repository: m[1] ?? repository, number: m[2] }))
    .filter((r) => r.repository && !FILE.test(r.repository));
  if (!named.length) return md;
  const { code, apart } = notProse(md);
  const defined = new Set();
  for (const m of md.matchAll(TAG)) apart.push({ start: m.index, end: m.index + m[0].length });
  for (const m of md.matchAll(DEFINITION)) {
    defined.add(m[1].toLowerCase());
    apart.push({ start: m.index, end: m.index + m[0].length });
  }
  const label = (r) => md[r.start - 1] === "[" && md[r.end] === "]" && defined.has(md.slice(r.start, r.end).toLowerCase());
  const prose = named.filter((r) => !apart.some((s) => r.start < s.end && r.end > s.start));
  const linked = linkedSpans(md, [...code, ...prose].sort((a, b) => a.start - b.start));
  let out = "", last = 0;
  for (const r of prose) {
    if (linked.has(r) || label(r)) continue;
    out += `${md.slice(last, r.start)}[${md.slice(r.start, r.end)}](https://github.com/${r.repository}/pull/${r.number})`;
    last = r.end;
  }
  return out + md.slice(last);
}
