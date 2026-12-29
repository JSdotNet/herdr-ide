// What the Artifacts tab lists, without herdr: the artifacts a Claude Code session published, folded
// out of its transcript (~/.claude/projects/<folder>/<session>.jsonl). main.js reads the file and
// draws; artifacts.test.mjs holds this.
//
// An artifact is a claude.ai artifact link the session made:
// - an `Artifact` publish — a page published from a local HTML file (`file_path`), or one created
//   from an artifact type (`type_url`), named by the type the session's quickstart matched;
// - a publish with the artifacts connector, such as `publish_files` (artifact-publish.js);
// - a Claude Doc — a document of the Claude Docs connector, whose results carry the doc's
//   `frame` ({ slug, url }); the connector's `export` with `format: "markdown"` gives its Markdown.

import { connectorPublish } from "./artifact-publish.js";

// The session selected in the menu, shared by Shaping, Agents and Projects: { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ARTIFACT_URL = /https:\/\/claude\.ai\/(?:code\/)?artifact\/[A-Za-z0-9-]+/;
const HTML_FILE = /\.html?$/i;

// A transcript's facts before any line is read. A sub-agent's transcript marks every line a
// sidechain, so its facts are made with `sidechain` to fold them; a session's own skips them.
export function emptyFacts({ sidechain = false } = {}) {
  return {
    sidechain,
    // { url, title, kind, file, doc, markdown, at } in the order first published; `file` is the
    // local HTML a page was published from, `doc` the Claude Docs container id, `markdown` the
    // doc's last Markdown export.
    artifacts: [],
    // type url → the type's title, from the quickstart's match.
    types: {},
    // Claude Docs container id → artifact url; and a doc's Markdown exported before its url was known.
    docs: {},
    exports: {},
    // tool_use id → { name, input }, until its result line arrives.
    pending: {},
    seq: 0,
    cwd: null,
  };
}

const shortName = (name) => String(name ?? "").split("__").pop();
const isMcp = (name) => String(name ?? "").startsWith("mcp__");

function resultText(content) {
  if (typeof content === "string") return content;
  return (content ?? []).map((b) => (b?.type === "text" ? b.text : "")).join("\n");
}

// A tool result's JSON: Claude Code keeps an MCP tool's text blocks as toolUseResult, an array.
function resultJson(text, result) {
  if (result && typeof result === "object" && !Array.isArray(result)) return result;
  const raw = Array.isArray(result) ? resultText(result) : text;
  const start = String(raw ?? "").indexOf("{");
  if (start < 0) return null;
  // A connector's JSON is often followed by a line of prose: take the first balanced object.
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      try { return JSON.parse(raw.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

// How a type's title reads as a kind: the Docs type makes a Claude Doc, the Design type a Claude
// Design, any other type its own title.
export function kindOf(typeTitle) {
  const title = String(typeTitle ?? "").trim();
  if (!title) return "Artifact";
  if (/^docs?$/i.test(title)) return "Claude Doc";
  if (/^claude\b/i.test(title)) return title;
  if (/^(design|slides|deck)$/i.test(title)) return `Claude ${title[0].toUpperCase()}${title.slice(1).toLowerCase()}`;
  return title;
}

// The mark drawn in the row's square: what kind of thing it is, in two or three letters.
export function markOf(artifact) {
  const kind = String(artifact?.kind ?? "");
  if (kind === "Claude Doc") return "DOC";
  if (kind === "Claude Design") return "DS";
  if (/slides|deck/i.test(kind)) return "SL";
  if (artifact?.file) return "WEB";
  const words = String(artifact?.title ?? "").match(/[A-Za-z0-9]+/g) ?? [];
  return (words.slice(0, 2).map((w) => w[0]).join("") || "A").toUpperCase();
}

function upsert(facts, url, fields) {
  const at = facts.artifacts.findIndex((a) => a.url === url);
  if (at >= 0) {
    const was = facts.artifacts[at];
    const next = { ...was };
    for (const [key, value] of Object.entries(fields)) if (value !== null && value !== undefined) next[key] = value;
    // A doc's kind wins over the plain kind a type it was created from had none for.
    if (was.kind === "Claude Doc") next.kind = "Claude Doc";
    next.at = ++facts.seq;
    facts.artifacts[at] = next;
    return next;
  }
  const artifact = { url, title: url, kind: "Artifact", file: null, doc: null, markdown: null, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined)), at: ++facts.seq };
  facts.artifacts.push(artifact);
  return artifact;
}

// A type is known by its link, whichever of the two link forms names it.
const typeKey = (url) => String(url ?? "").replace("claude.ai/code/artifact/", "claude.ai/artifact/");

// A path the session gave relative to its working folder, made absolute.
export function absolute(path, cwd) {
  if (/^([A-Za-z]:[\\/]|[\\/])/.test(path) || !cwd) return path;
  return `${String(cwd).replace(/[\\/]+$/, "")}/${path.replace(/^\.[\\/]/, "")}`;
}

// An `Artifact` call and its result.
function onArtifact(facts, input, text, result, cwd) {
  const action = input?.action ?? "publish";
  const json = result && typeof result === "object" ? result : null;
  if (action === "quickstart") {
    // A matched type, or the list an `other` quickstart answers with.
    const q = json?.quickstart;
    for (const t of [q?.match, ...(Array.isArray(q?.types) ? q.types : [])]) {
      if (t?.type_url && t.title) facts.types[typeKey(t.type_url)] = String(t.title);
    }
    return;
  }
  if (action !== "publish" || input?.asset) return;
  const url = (typeof json?.url === "string" && ARTIFACT_URL.test(json.url) ? json.url : null) ?? ARTIFACT_URL.exec(text)?.[0] ?? null;
  if (!url) return;
  // The result names the type by its claude.ai/artifact link; the input may use a code/artifact one.
  const typeUrl = json?.type?.url ?? input?.type_url ?? null;
  const known = facts.artifacts.find((a) => a.url === url);
  const page = typeof input?.file_path === "string" && HTML_FILE.test(input.file_path) && !typeUrl && !known?.typed;
  const title = json?.title ?? input?.title ?? null;
  const fields = {
    title: title ? String(title) : null,
    file: page ? absolute(String(json?.path ?? input.file_path), cwd) : null,
  };
  if (typeUrl) {
    const typeTitle = facts.types[typeKey(json?.type?.url ?? "")] ?? facts.types[typeKey(input?.type_url ?? "")];
    // A type no quickstart named keeps a kind an earlier publish gave it.
    if (typeTitle || !known) fields.kind = kindOf(typeTitle);
    fields.typed = true;
  } else if (!known) fields.kind = "Artifact";
  upsert(facts, url, fields);
}

// A publish with the artifacts connector. True when it was one.
function onConnectorPublish(facts, name, input, text, cwd) {
  const page = connectorPublish(name, input, text);
  if (!page) return false;
  const row = upsert(facts, page.url, { title: page.title, file: page.file ? absolute(page.file, cwd) : null });
  if (page.file === null) row.file = null;
  return true;
}

// A Claude Docs connector call: any MCP result that answers with the doc's frame.
function onDocs(facts, name, input, text, result) {
  const tool = shortName(name);
  const json = resultJson(text, result);
  const frame = json?.frame;
  const container = input?.container?.id ?? frame?.slug ?? null;
  if (frame?.url && ARTIFACT_URL.test(frame.url)) {
    const url = ARTIFACT_URL.exec(frame.url)[0];
    const slug = frame.slug ?? container;
    if (slug) facts.docs[slug] = url;
    const created = input?.container?.create;
    // A doc counts as published here when this call created it or this session published it; a
    // reply on a doc made elsewhere only names its frame.
    const known = facts.artifacts.find((a) => a.url === url);
    if (created || known) {
      const title = typeof created?.title === "string" ? created.title : null;
      const doc = upsert(facts, url, { kind: "Claude Doc", doc: slug ?? null, title });
      const waiting = slug ? facts.exports[slug] : null;
      if (waiting) { doc.markdown = waiting; delete facts.exports[slug]; }
    }
  }
  if (tool === "export") {
    const data = json?.data;
    if (!data || String(data.format ?? input?.format ?? "").toLowerCase() !== "markdown" || typeof data.bytes_b64 !== "string") return;
    const markdown = utf8Base64(data.bytes_b64);
    if (markdown === null || !container) return;
    let url = facts.docs[container];
    if (!url) {
      // A doc created from the Docs type and exported before any connector result named its frame:
      // the session's one doc that no container claims yet.
      const unclaimed = facts.artifacts.filter((a) => a.kind === "Claude Doc" && !a.doc);
      if (unclaimed.length === 1) {
        url = facts.docs[container] = unclaimed[0].url;
        unclaimed[0].doc = container;
      }
    }
    const doc = url ? facts.artifacts.find((a) => a.url === url) : null;
    if (doc) {
      doc.markdown = markdown;
      if (doc.title === doc.url && data.name) doc.title = String(data.name).replace(/\.md$/i, "");
    } else facts.exports[container] = markdown;
  }
}

// Folds one transcript line (parsed JSON) into the facts. Lines that are not JSON objects, or
// carry nothing the tab shows, change nothing.
export function fold(facts, line) {
  if (!line || typeof line !== "object" || (line.isSidechain && !facts.sidechain)) return facts;
  // The folder the session started in, against which a relative file_path is read.
  if (facts.cwd === null && typeof line.cwd === "string" && line.cwd) facts.cwd = line.cwd;
  const content = line.message?.content;
  if (!Array.isArray(content)) return facts;
  for (const block of content) {
    if (block?.type === "tool_use") {
      if (block.name === "Artifact" || isMcp(block.name)) facts.pending[block.id] = { name: block.name, input: block.input ?? {} };
    } else if (block?.type === "tool_result") {
      const use = facts.pending[block.tool_use_id];
      if (!use) continue;
      delete facts.pending[block.tool_use_id];
      if (block.is_error) continue;
      const text = resultText(block.content);
      if (use.name === "Artifact") onArtifact(facts, use.input, text, line.toolUseResult ?? null, line.cwd ?? facts.cwd);
      else if (!onConnectorPublish(facts, use.name, use.input, text, line.cwd ?? facts.cwd)) onDocs(facts, use.name, use.input, text, line.toolUseResult ?? null);
    }
  }
  return facts;
}

// Folds a chunk of whole transcript lines.
export function foldText(facts, text) {
  for (const raw of String(text ?? "").split("\n")) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let line;
    try { line = JSON.parse(trimmed); } catch { continue; }
    fold(facts, line);
  }
  return facts;
}

// The artifacts as the tab lists them: the last one published or changed first.
export function listed(facts) {
  return facts.artifacts.slice().sort((a, b) => b.at - a.at);
}

// What the preview shows for an artifact: a still of its local HTML, its exported Markdown, or
// only Open in browser.
export function previewOf(artifact) {
  if (!artifact) return "none";
  if (artifact.file) return "still";
  if (artifact.kind === "Claude Doc") return artifact.markdown !== null && artifact.markdown !== undefined ? "markdown" : "doc";
  return "link";
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Base64 to UTF-8 text, or null when it is not base64 (this runtime has no atob or TextDecoder).
export function utf8Base64(b64) {
  const clean = String(b64 ?? "").replace(/\s+/g, "").replace(/=+$/, "");
  if (/[^A-Za-z0-9+/]/.test(clean)) return null;
  let bin = "", bits = 0, value = 0;
  for (const ch of clean) {
    value = (value << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bin += String.fromCharCode((value >> bits) & 0xff);
    }
  }
  try { return decodeURIComponent(escape(bin)); } catch { return null; }
}

// The transcript id herdr labelled the terminal with (`claude.session`), when it has one.
export function labelledSession(terminal) {
  const id = terminal?.labels?.["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
}

// Which terminal the tab follows: the menu's pick while it names a live terminal, else the
// focused tab's agent.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  // A pull request's page (from "review") follows nothing either.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// A Claude projects/ folder name for a working folder, as Claude Code makes it.
export const folderName = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");

// The plan tag a plan session runs, with its `+`: execute-plan titles its tab `<tag>:execute-plan`;
// a session started for a plan carries `execute-plan +<tag>` in its launch argv. A copy of
// backlog-projects/projects.js planTagOf, which this mod cannot import.
export function planTagOf(terminal, title = null) {
  const named = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return `+${named[1]}`;
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  const m = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/.exec(argv);
  return m ? m[1] : null;
}

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// Whether a terminal is a repository's project manager. A copy of backlog-projects/projects.js isManager.
export const isManager = (t) => labelsOf(t)["backlog.agent"] === "project-manager";
// Whether it is a repository's scout, likewise.
export const isScout = (t) => labelsOf(t)["backlog.agent"] === "scout";

// What the pane says for a session that publishes nothing itself, by sessionKind.
export const NO_ARTIFACTS = Object.freeze({
  manager: "A project manager publishes no artifact itself: the sessions it queues publish theirs. Pick one of them in the menu to see what it published.",
  scout: "A scout publishes no artifact itself: the Shaping session it starts for a suggestion publishes its own. Pick that session in the menu to see what it published.",
});

// The terminals herdr started for a plan's entries (backlog-herdr execute-plan): its children
// labelled backlog.entry, as backlog-delivery's entryChildren reads them. Any other child — a dev
// server a task started under `hc run --bg` — is no entry.
const entryTerminals = (terminals, address) =>
  (terminals ?? []).filter((t) => address && t?.parent === address && labelsOf(t)["backlog.entry"]);

// The sub-agents that are a plan's entries, as backlog-delivery's entryAgents reads them: top-level
// ones given a worktree. An Explore agent, or a reviewer an entry spawned, is none.
const isEntryAgent = (meta) =>
  typeof meta?.worktreePath === "string" && Boolean(meta.worktreePath) && !meta.parentAgentId && (meta.spawnDepth ?? 1) <= 1;

// What the followed session is: a project manager, a scout, a plan — titled or launched as one, or with
// entry sessions of its own, live or finished — or a task session.
export function sessionKind(terminal, title, terminals) {
  if (isManager(terminal)) return "manager";
  if (isScout(terminal)) return "scout";
  if (planTagOf(terminal, title)) return "plan";
  return entryTerminals(terminals, terminal?.address).length > 0 ? "plan" : "task";
}

// Where a session's sub-agents keep their transcripts: subagents/ in the folder named after its own.
export function subagentsFolder(transcript) {
  if (!transcript || !/\.jsonl$/.test(transcript)) return null;
  return `${String(transcript).replace(/\.jsonl$/, "")}/subagents`;
}

// The sub-agent transcripts among a subagents/ folder's names, each with its .meta.json beside it.
export function subagentTranscripts(folder, names) {
  const found = [];
  for (const name of names ?? []) {
    const m = /^agent-([\w-]+)\.jsonl$/.exec(name);
    if (m) found.push({ id: m[1], file: `${folder}/${name}`, meta: `${folder}/agent-${m[1]}.meta.json` });
  }
  return found;
}

const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true });

// The transcripts a session's artifacts are folded from. A task session: its own. A plan: its own,
// then each entry's — a backlog-desktop entry's sub-agent transcript (`subagents`: { id, file, meta },
// meta the parsed .meta.json, named by its description), then a backlog-herdr entry's child
// terminal's own session, oldest first, finished once the terminal is no longer live.
export function transcriptSet({ terminal, kind, sessionId, subagents = [], terminals = [] }) {
  const own = { key: "own", label: kind === "plan" ? "Plan" : null, own: true, sessionId, sidechain: false };
  if (kind !== "plan") return [own];
  const agents = subagents.filter((s) => isEntryAgent(s.meta)).map((s) => ({
    key: `agent-${s.id}`,
    label: typeof s.meta?.description === "string" && s.meta.description.trim() ? s.meta.description.trim() : `Entry ${s.id}`,
    own: false, file: s.file, sidechain: true, finished: s.meta?.finished === true,
  })).sort(byLabel);
  const children = entryTerminals(terminals, terminal?.address)
    .slice().sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0))
    .map((t) => ({
      key: `terminal-${t.address}`,
      label: String(t.title || t.name || t.labels?.["backlog.entry"] || t.address),
      own: false, address: t.address, sessionId: labelledSession(t), cwd: t.cwd ?? null, sidechain: false, finished: t.state !== "live",
    }));
  return [own, ...agents, ...children];
}

// Whether an entry's transcript is read this tick: unread or still catching up, at once; one that
// may still grow every quietMs; a finished sub-agent's never again once read to its end.
export function entryDue(entry, now, quietMs) {
  if (!entry.pos) return true;
  if (Number.isFinite(entry.size) && entry.pos < entry.size) return true;
  if (entry.finished) return false;
  return now - (entry.readAt ?? 0) >= quietMs;
}

// The list as the tab shows it, one group per transcript in the set's order, each listed() with a
// `uid` unique across groups — the session's own keeps its artifact's `at` — leaving out a group
// with nothing published and a url an earlier group lists.
export function groupedView(sources, factsOf) {
  const seen = new Set();
  const groups = [];
  for (const source of sources) {
    const facts = factsOf(source.key);
    if (!facts) continue;
    const artifacts = listed(facts).filter((a) => !seen.has(a.url))
      .map((a) => ({ ...a, uid: source.own ? String(a.at) : `${source.key}-${a.at}` }));
    for (const a of artifacts) seen.add(a.url);
    if (artifacts.length > 0) groups.push({ key: source.key, label: source.label, own: Boolean(source.own), artifacts });
  }
  return groups;
}

// Whether the Artifacts tab has content: the transcript lists an artifact. Null before it is read.
export function hasContent(facts) {
  if (!facts) return null;
  return listed(facts).length > 0;
}
