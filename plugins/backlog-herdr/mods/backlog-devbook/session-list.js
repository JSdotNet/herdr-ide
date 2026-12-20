// The Devbook tab's "This session" list (design artboards Main and Session): the chapters related
// to the session the tab belongs to, each for one or more reasons — Referenced, its entry
// names it; Changed, its worktree changes it; Noted, an open note this session posted is on it.
// A chapter the session only read is not related. Pure functions, no herdr import, so node --test
// reads them; main.js reads the transcript, git and the notes.

import { canonicalPath, chapterKey } from "./delivery-state.js";
import { folderOf, headingsOf } from "./devbook-source.js";
import { colors, state } from "./backlog-theme.js";
import { chapterVerdict } from "./reading-header.js";

// The reasons, in the order a row lists its chips, each in its own colour.
export const REASONS = Object.freeze({
  referenced: Object.freeze({ key: "referenced", label: "Referenced", colour: colors.primary }),
  changed: Object.freeze({ key: "changed", label: "Changed", colour: state.working }),
  noted: Object.freeze({ key: "noted", label: "Noted", colour: state.needsYou }),
  read: Object.freeze({ key: "read", label: "read by the project manager", colour: state.idle }),
});
const ORDER = [REASONS.referenced, REASONS.changed, REASONS.noted];

// The teal of the header dot and of the tree's related mark.
export const RELATED_COLOUR = state.working;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The run-plan-item marker an entry pasted into the session carries: "entry `<id>`".
const ENTRY_MARKER = /\bentry `([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})`/i;

// The entry's title as pasted: the line under the marker's own, a leading `# ` left out.
const PASTED_TITLE = /^:?[ \t]*\r?\n(?:[ \t]*\r?\n)*(?:#[ \t]+)?(\S[^\r\n]{0,199})/;

const toolName = (name) => String(name ?? "").split("__").pop();

const textOf = (content) => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((b) => b?.type === "text").map((b) => String(b.text ?? "")).join("\n");
};

// What the session's transcript says for the list. A `link_session` call names its entry, else the
// first pasted `entry` marker does, with the title under it (`pastedTitle`). `items` holds each entry
// the session read or moved, as `read_item` and `transition` last answered it, by id. `notes` are the
// ones it posted with devbook_post_note, each id from the call's answer. `pending` holds the calls
// not answered yet.
export function emptySessionFacts() {
  return { entryId: null, linked: false, pastedTitle: null, items: {}, notes: [], pending: {} };
}

// The entry the session works on, from its facts: { id, title, status, devbookReferences }, null when
// it names none. The title is null, the status null and the references empty when its transcript
// never says them.
export function entryOf(facts) {
  if (!facts?.entryId) return null;
  const item = facts.items[facts.entryId] ?? {};
  return { id: facts.entryId, title: item.title ?? facts.pastedTitle, status: item.status ?? null, devbookReferences: item.devbookReferences ?? [] };
}

// A tool answer's JSON object, null for anything else.
function answerOf(content) {
  try {
    const parsed = JSON.parse(textOf(content));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// The tools whose answers say what an entry is: read_item its title, status and references,
// transition its status, set_devbook_references and list_devbook_references its references.
const ITEM_TOOLS = new Set(["read_item", "transition", "set_devbook_references", "list_devbook_references"]);

// Takes one of ITEM_TOOLS' answers into `facts.items`; a refused move still names the status.
function foldItem(facts, tool, answer) {
  if (!GUID.test(String(answer?.id ?? ""))) return;
  const id = answer.id.toLowerCase();
  const item = facts.items[id] ?? {};
  if (typeof answer.status === "string") item.status = answer.status;
  if (tool === "read_item") {
    item.title = typeof answer.title === "string" ? answer.title : null;
    item.devbookReferences = Array.isArray(answer.devbookReferences) ? answer.devbookReferences.filter((r) => typeof r === "string") : [];
  } else if (Array.isArray(answer.references)) {
    item.devbookReferences = answer.references.map((r) => r?.reference).filter((r) => typeof r === "string");
  }
  facts.items[id] = item;
}

// Folds one transcript line (parsed JSON) into the facts. A sub-agent's line counts for nothing.
export function foldSessionLine(facts, line) {
  if (!line || typeof line !== "object" || line.isSidechain) return facts;
  const content = line.message?.content;
  if (line.type === "user" && facts.entryId === null) {
    const text = textOf(content);
    const m = ENTRY_MARKER.exec(text);
    if (m) {
      facts.entryId = m[1].toLowerCase();
      facts.pastedTitle = PASTED_TITLE.exec(text.slice(m.index + m[0].length))?.[1] ?? null;
    }
  }
  if (!Array.isArray(content)) return facts;
  for (const block of content) {
    if (block?.type === "tool_use") {
      const tool = toolName(block.name);
      const input = block.input ?? {};
      if (tool === "link_session" && GUID.test(String(input.id ?? ""))) {
        const id = String(input.id).toLowerCase();
        if (id !== facts.entryId) facts.pastedTitle = null;
        facts.entryId = id;
        facts.linked = true;
      } else if (ITEM_TOOLS.has(tool)) {
        facts.pending[block.id] = { tool };
      } else if (tool === "devbook_post_note" && !input.replyTo && typeof input.address === "string") {
        facts.pending[block.id] = { address: input.address };
      }
    } else if (block?.type === "tool_result" && facts.pending[block.tool_use_id]) {
      const use = facts.pending[block.tool_use_id];
      delete facts.pending[block.tool_use_id];
      if (block.is_error) continue;
      if (use.tool) {
        foldItem(facts, use.tool, answerOf(block.content));
        continue;
      }
      const id = noteIdOf(textOf(block.content) || block.content);
      if (id && !facts.notes.some((n) => n.id === id)) facts.notes.push({ id, address: use.address });
    }
  }
  return facts;
}

// The id devbook_post_note answered, from its JSON; null for a refusal or anything else.
export function noteIdOf(answer) {
  let parsed = answer;
  if (typeof answer === "string") {
    try {
      parsed = JSON.parse(answer);
    } catch {
      return null;
    }
  }
  return parsed && typeof parsed === "object" && !parsed.refused && typeof parsed.id === "string" && parsed.id ? parsed.id : null;
}

// What a line must hold to say anything foldSessionLine reads, besides the answer to a pending call:
// one of its tools' names as a whole JSON string, bare or prefixed (`"mcp__backlog__read_item"`), or a
// pasted marker.
const TELLING = /"(?:[^"\\]*__)?(?:link_session|read_item|transition|set_devbook_references|list_devbook_references|devbook_post_note)"|\bentry `/i;

// Folds a transcript's text, a whole line at a time; a line that is not JSON is skipped. Only a line
// that can matter is parsed: a transcript is mostly other tools' output, and parsing is what a script
// turn has no time for.
export function foldSessionText(facts, text) {
  for (const raw of String(text ?? "").split("\n")) {
    if (!TELLING.test(raw) && !Object.keys(facts.pending).some((id) => raw.includes(id))) continue;
    try {
      foldSessionLine(facts, JSON.parse(raw));
    } catch {
      // not a JSON line
    }
  }
  return facts;
}

// The notes the tab itself posted, as it keeps them in <appHome>/backlog/devbook-session-notes.json:
// { "<sessionId>": [{ id, address }] }. Unreadable text keeps nothing.
export function postedNotesOf(text) {
  try {
    const parsed = JSON.parse(String(text ?? ""));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// The file's text after the tab posted one more note for `sessionId`; the newest 200 per session.
export function withPostedNote(text, sessionId, note) {
  const all = postedNotesOf(text);
  const mine = (Array.isArray(all[sessionId]) ? all[sessionId] : []).filter((n) => n?.id !== note.id);
  all[sessionId] = [...mine, { id: note.id, address: note.address }].slice(-200);
  return `${JSON.stringify(all, null, 2)}\n`;
}

// The chapter paths `git diff --name-only` and `git ls-files --others` printed, under .devbook/.
export function changedChapters(...outputs) {
  const paths = new Set();
  for (const out of outputs) {
    for (const line of String(out ?? "").split(/\r?\n/)) {
      const p = line.trim();
      if (p && folderOf(p)) paths.add(p);
    }
  }
  return [...paths].sort();
}

// What `git diff --name-status -M` printed: the paths changed now (a deleted one is gone, so not
// listed) and, for each renamed or moved one, the path it had: { paths, renamed: Map(now → was) }.
export function diffChanges(nameStatus) {
  const paths = [];
  const renamed = new Map();
  for (const line of String(nameStatus ?? "").split(/\r?\n/)) {
    const [status, first, second] = line.split("\t");
    if (!status || !first) continue;
    if (/^[RC]/.test(status) && second) {
      paths.push(second);
      if (status[0] === "R") renamed.set(second, first);
    } else if (status[0] !== "D") {
      paths.push(first);
    }
  }
  return { paths, renamed };
}

// The headings of the chapter now whose text the base's copy does not have: added or renamed. A
// chapter new on the branch (base null) has every heading changed here. [{ slug, text, line }].
export function changedHeadings(baseMarkdown, markdown) {
  const now = headingsOf(markdown);
  if (baseMarkdown === null || baseMarkdown === undefined) return now.map(({ slug, text, line }) => ({ slug, text, line }));
  const before = new Set(headingsOf(baseMarkdown).map((h) => `${h.level}:${h.text}`));
  return now.filter((h) => !before.has(`${h.level}:${h.text}`)).map(({ slug, text, line }) => ({ slug, text, line }));
}

// A short kind for a row: the chapter's meta `type`, else its folder, in capitals.
export function kindOf(chapter) {
  const type = typeof chapter?.meta?.type === "string" ? chapter.meta.type : chapter?.folder ?? "";
  return String(type).replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase();
}

// The related chapters: [{ path, reasons: [REASONS.*] }], in the order the tree lists them, each
// with its reasons in chip order. `references` is the entry's Devbook references as stored
// (`path` or `path#anchor`; a #brain: one never counts), `changed` the changed chapter paths,
// `noted` the paths an open note of this session is on; `paths` the tree's chapters, so a
// reference written the short way (`arc42/…`) finds its `.devbook/arc42/…` file.
export function relatedChapters({ references = [], changed = [], noted = [], paths = [] } = {}) {
  const known = new Map(paths.map((p) => [canonicalPath(p).toLowerCase(), p]));
  const pathOf = (p) => known.get(canonicalPath(p).toLowerCase()) ?? null;
  const reasons = new Map();
  const add = (path, reason) => {
    if (!path) return;
    if (!reasons.has(path)) reasons.set(path, new Set());
    reasons.get(path).add(reason);
  };
  for (const r of references) {
    if (typeof r !== "string" || r.trim().startsWith("#brain:")) continue;
    add(pathOf(chapterKey(r).path), REASONS.referenced);
  }
  for (const p of changed) add(pathOf(p), REASONS.changed);
  for (const p of noted) add(pathOf(String(p).split("#")[0]), REASONS.noted);
  return paths.filter((p) => reasons.has(p)).map((path) => ({ path, reasons: ORDER.filter((r) => reasons.get(path).has(r)) }));
}

// A project manager's list: the arc42 chapters 1, 2 and 10 it reads, in the tree's order.
export function managerChapters(paths = []) {
  return paths.filter((p) => /(^|\/)arc42\/(01|02|10)-[^/]+$/i.test(String(p))).map((path) => ({ path, reasons: [REASONS.read] }));
}

// The default branch patterns of .devbook/backlog-tools.json (backlog-tools'
// repository-conventions.md): integrationBranch and entryBranch.
const BRANCHES = Object.freeze({ integrationBranch: "plan/{slug}", entryBranch: "{slug}/{id}" });

// A branch pattern as a regular expression over a remote branch: {slug} the plan's, {id} and
// {ticket} any.
function branchPattern(pattern, slug) {
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = String(pattern).split(/(\{slug\}|\{id\}|\{ticket\})/).map((part) =>
    part === "{slug}" ? escape(slug) : part === "{id}" ? ".+" : part === "{ticket}" ? "[^/]+" : escape(part)).join("");
  return new RegExp(`^origin/${body}$`);
}

// A plan's branches among the remote's (`git for-each-ref --format=%(refname:short)
// refs/remotes/origin`): its integration branch, null when not pushed, and each entry branch still
// open there. `conventions` is .devbook/backlog-tools.json's text; a key absent or unreadable keeps
// its default.
export function planBranches(refs, conventions, slug) {
  let config = {};
  try {
    const parsed = JSON.parse(String(conventions ?? ""));
    if (parsed && typeof parsed === "object") config = parsed;
  } catch {
    // no file, or not JSON: the defaults
  }
  const pick = (key) => (typeof config[key] === "string" && config[key].includes("{slug}") ? config[key] : BRANCHES[key]);
  const names = String(refs ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("origin/") && l !== "origin/HEAD");
  const plan = names.filter((n) => branchPattern(pick("integrationBranch"), slug).test(n)).sort()[0] ?? null;
  const entry = branchPattern(pick("entryBranch"), slug);
  return { plan, entries: names.filter((n) => n !== plan && entry.test(n)).sort() };
}

// The sync verdict a row's dot shows — the one the reading header's badge shows for the chapter:
// its file's own, else the most serious of its sections' (reading-header.js's chapterVerdict).
// `verdictsIn` is deliveryContext's, `model` the chapter's (for its title's anchor), null when the
// tree has none. Answers VERDICTS' { key, label, ink, bg }, or null for no verdict or unresolved.
export function rowVerdict(verdictsIn, path, model = null) {
  if (typeof verdictsIn !== "function") return null;
  const title = model?.headings?.find((h) => h.level === 1)?.slug ?? null;
  return chapterVerdict(verdictsIn(path), title);
}

// The header's line: the session's name and its entry's title, either left out when unknown.
export function sessionLine(name, entryTitle) {
  return [name, entryTitle ? `entry “${entryTitle}”` : null].filter(Boolean).join(" · ");
}

// What the Devbook tab reports to the Tool panes header: { key, has } for `startedOn`, the session
// the list was read for, when that is still the session the tab shows (`now`); null when there is
// none or it changed meanwhile, so one session's rows are never reported under another's key. No
// devbook in the session's folder has no content; a list not read yet is unknown.
export function contentReport(startedOn, now, related, noDevbook) {
  if (!startedOn || startedOn !== now) return null;
  return { key: startedOn, has: noDevbook ? false : hasContent(related) };
}

// Whether the Devbook tab has content for the session: "This session" lists a chapter for any
// reason (Referenced, Changed or Noted, or read by the project manager). Null before the list is read.
export function hasContent(related) {
  if (!related) return null;
  return (related.rows ?? []).length > 0;
}
