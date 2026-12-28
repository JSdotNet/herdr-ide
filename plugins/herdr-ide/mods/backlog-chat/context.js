// What the shown session's context holds and the window it is measured against, for the context
// chip (./context-chip.js), without herdr: folded out of the session's transcript, main thread only.
// context.test.mjs holds it.

// A session's context before any line is read. The text is counted in characters, never kept.
export const emptyContext = () => ({
  context: null, // { tokens, model }
  replyTokens: 0, // the last reply's own output, which `context` leaves out
  model: null,
  shape: null, // the latest main-thread request's: { systemChars, tools: { system, mcp } }
  shapes: new Map(), // shapeHash → shape, the few newest, until a request names one
  firstRequestTokens: null,
  memory: [], // { path, type, chars }
  skills: null, // { count, chars, names }
  mcpInstructions: new Map(), // server name → chars
  agents: new Map(), // custom agent type → chars
  deferred: new Set(), // tool names loaded on demand, not in context
  compactions: [], // { trigger, pre, post, model }
});

const MAX_COMPACTIONS = 20;
const MAX_SHAPES = 4;
const MAX_MEMORY = 200;
const MAX_SKILLS = 1000;
const strings = (list) => (Array.isArray(list) ? list.filter((s) => typeof s === "string") : []);
const length = (text) => (typeof text === "string" ? text.length : 0);

// A request shape (api-request-shape) as counts: the system prompt's characters, and each loaded
// tool's, MCP (`mcp__…`) apart from the rest. It waits in `shapes` until a request names it.
function foldShape(facts, line) {
  const hash = line.shapeHash;
  const shape = line.shape;
  if (typeof hash !== "string" || !shape || typeof shape !== "object") return facts;
  const tools = { system: { count: 0, chars: 0, names: [] }, mcp: { count: 0, chars: 0, names: [] } };
  for (const tool of Array.isArray(shape.tools) ? shape.tools : []) {
    const name = String(tool?.name ?? "");
    const group = name.startsWith("mcp__") ? tools.mcp : tools.system;
    group.count++;
    group.chars += JSON.stringify(tool ?? {}).length;
    group.names.push(name);
  }
  const systemChars = (Array.isArray(shape.system) ? shape.system : []).reduce((n, b) => n + length(b?.text), 0);
  facts.shapes.delete(hash);
  facts.shapes.set(hash, { systemChars, tools });
  while (facts.shapes.size > MAX_SHAPES) facts.shapes.delete(facts.shapes.keys().next().value);
  return facts;
}

// The session's own requests: the REPL's main thread in a terminal, `sdk` in Desktop. A
// sub-agent's, a title's or a compaction's request says otherwise.
const MAIN_THREAD = /^(repl_main_thread|sdk)\b/;
function foldRequest(facts, line) {
  if (typeof line.querySource === "string" && !MAIN_THREAD.test(line.querySource)) return facts;
  const shape = facts.shapes.get(line.shapeHash);
  if (shape) {
    facts.shape = shape;
    // A shape in use stays among the newest, so newer one-off shapes never evict it.
    facts.shapes.delete(line.shapeHash);
    facts.shapes.set(line.shapeHash, shape);
  }
  if (typeof line.params?.model === "string" && line.params.model) facts.model = line.params.model;
  return facts;
}

// The attachments that put memory files, skills, MCP instructions and agents in the context, and
// the tools left out of it.
function foldAttachment(facts, a) {
  if (!a || typeof a !== "object") return facts;
  if (a.type === "instructions" && Array.isArray(a.files)) {
    const byPath = new Map(facts.memory.map((m) => [m.path, m]));
    for (const file of a.files) {
      if (typeof file?.path !== "string") continue;
      byPath.set(file.path, { path: file.path, type: String(file.type ?? ""), chars: length(file.content) });
    }
    facts.memory = [...byPath.values()].slice(-MAX_MEMORY);
  } else if (a.type === "skill_listing") {
    // An initial listing (sent again after a resume or a compaction) is the whole list; a later one
    // adds skills. A name already listed is not counted again.
    const initial = a.isInitial !== false;
    const before = !initial && facts.skills ? facts.skills : { count: 0, chars: 0, names: [] };
    const known = new Set(before.names);
    const added = strings(a.names).filter((n) => !known.has(n) && known.add(n));
    const count = added.length || (initial && Number.isFinite(a.skillCount) ? a.skillCount : 0);
    const chars = added.length || initial ? length(a.content) : 0;
    facts.skills = { count: Math.min(MAX_SKILLS, before.count + count), chars: before.chars + chars, names: [...before.names, ...added].slice(0, MAX_SKILLS) };
  } else if (a.type === "mcp_instructions_delta") {
    const names = strings(a.addedNames);
    const blocks = Array.isArray(a.addedBlocks) ? a.addedBlocks : [];
    names.forEach((name, i) => facts.mcpInstructions.set(name, length(blocks[i])));
    for (const name of strings(a.removedNames)) facts.mcpInstructions.delete(name);
  } else if (a.type === "agent_listing_delta") {
    if (a.isInitial) facts.agents = new Map();
    const builtIn = new Set(strings(a.builtInTypes));
    const types = strings(a.addedTypes);
    const lines = strings(a.addedLines);
    types.forEach((type, i) => {
      if (builtIn.has(type)) return;
      const own = lines.find((l) => l.startsWith(`- ${type}:`)) ?? lines[i];
      facts.agents.set(type, length(own));
    });
    for (const type of strings(a.removedTypes)) facts.agents.delete(type);
  } else if (a.type === "deferred_tools_delta") {
    for (const name of strings(a.addedNames)) facts.deferred.add(name);
    for (const name of strings(a.removedNames)) facts.deferred.delete(name);
  } else if (a.type === "model") {
    const id = a.identity?.modelId;
    if (typeof id === "string" && id) facts.model = id;
  } else {
    return facts;
  }
  return facts;
}

// Whether a transcript line is one of the two foldContext reads that are no part of the conversation.
export const isRequestLine = (line) => /^\{"type":"api-request(-shape)?"/.test(line);

// Folds one transcript line (parsed JSON) into what the context holds. A sub-agent's changes nothing.
export function foldContext(facts, line) {
  if (!line || typeof line !== "object" || line.isSidechain) return facts;
  // A compaction keeps fewer tokens than the last reply held.
  const meta = line.compactMetadata;
  const post = meta?.postTokens;
  if (typeof post === "number" && post > 0) {
    facts.context = { tokens: post, model: facts.context?.model ?? null };
    facts.replyTokens = 0;
    const pre = Number.isFinite(meta.preTokens) ? meta.preTokens : null;
    facts.compactions = [...facts.compactions, { trigger: String(meta.trigger ?? "auto"), pre, post, model: facts.model ?? facts.context.model }].slice(-MAX_COMPACTIONS);
  }
  if (line.type === "assistant") {
    const u = line.message?.usage;
    const held = (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0);
    // An API error's line ("<synthetic>") has no usage. The reply's output is not counted, as
    // Desktop and the statusline leave it out.
    if (held > 0) {
      facts.context = { tokens: held, model: line.message.model ?? null };
      facts.replyTokens = u.output_tokens ?? 0;
      facts.firstRequestTokens ??= held;
    }
  }
  if (line.type === "api-request-shape") return foldShape(facts, line);
  if (line.type === "api-request") return foldRequest(facts, line);
  if (line.type === "attachment") return foldAttachment(facts, line.attachment);
  return facts;
}

// Every agent's fill as herdr's shared `chat.context` holds it, { "<address>": { tokens, model } },
// with the shown agent's put in and the agents that are gone (not in `live`) dropped. The tokens are
// the last reply's request plus the reply, so they are as of the last reply.
export function sharedFill(now, live, address, facts) {
  const next = Object.fromEntries(Object.entries(now ?? {}).filter(([a]) => live.has(a)));
  if (address && facts?.context) next[address] = { tokens: facts.context.tokens + facts.replyTokens, model: facts.context.model };
  return next;
}

// The project's settings files of the folder `cwd`, parsed, the most specific first; a missing or
// broken one is left out. They can set the auto-compact window over the Claude folder's own.
export async function folderSettings(readText, cwd) {
  const files = cwd ? [`${cwd}/.claude/settings.local.json`, `${cwd}/.claude/settings.json`] : [];
  const read = await Promise.all(files.map(async (file) => {
    try { return JSON.parse(await readText(file)); } catch { return null; }
  }));
  return read.filter((s) => s && typeof s === "object");
}

// The window a session's context is measured against: Claude Code's auto-compact window, as
// Desktop's Context view shows it, beside the model's own window. Neither is in the transcript, so
// the first of these answers:
//   1. `configured`, the layout's props.contextWindow;
//   2. `settings`, the parsed settings files, most specific first: a model's own
//      modelSettings[model].autoCompactWindow, then autoCompactWindow, capped at the model window;
//      env.CLAUDE_CODE_DISABLE_1M_CONTEXT makes that window 200K;
//   3. an auto compaction: it ran about BUFFER short of the window, snapped to a tier;
//   4. auto: 400K for a model with a native 1M window or a `[1m]` id, else 200K.
// A context already past a derived window (3, 4) means a raised one: the next tier up.
export const BUFFER = 33_000;
const TIERS = [200_000, 400_000, 1_000_000];

// Fable, Opus 4.7 and later, Sonnet 5 and later, Haiku 5.5 and later have a 1M window of their own.
function nativeMillion(model) {
  const id = String(model ?? "").toLowerCase();
  if (/fable/.test(id)) return true;
  // claude-<family>-<major>[-<minor>][-<date>]; the older claude-<major>[-<minor>]-<family>-<date>
  // carries no version after the family and has a 200K window.
  const m = /(opus|sonnet|haiku)-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?/.exec(id);
  if (!m) return false;
  const version = Number(m[2]) + Number(m[3] ?? 0) / 10;
  return version >= { opus: 4.7, sonnet: 5, haiku: 5.5 }[m[1]];
}

const truthy = (v) => v === true || /^(1|true|yes)$/i.test(String(v ?? ""));
const positive = (v) => (Number.isFinite(v) && v > 0 ? v : null);
// The tier nearest a compaction's point plus the buffer — among those it did not run far past, since
// a compaction can overshoot its window by a little (a precomputed one), never by more than the buffer.
function snap(pre) {
  const fits = TIERS.filter((tier) => tier >= pre - BUFFER);
  const n = pre + BUFFER;
  return (fits.length ? fits : TIERS.slice(-1)).reduce((best, tier) => (Math.abs(tier - n) < Math.abs(best - n) ? tier : best));
}
function raised(window, tokens) {
  let w = window;
  while (Number.isFinite(tokens) && tokens > w && TIERS.some((t) => t > w)) w = TIERS.find((t) => t > w);
  return w;
}

export function resolveWindow({ model = null, settings = [], compactions = [], tokens = null, configured = null } = {}) {
  const files = (Array.isArray(settings) ? settings : []).filter((s) => s && typeof s === "object");
  const id = String(model ?? "");
  const oneM = /\[1m\]/i.test(id) || nativeMillion(id);
  const capped = files.some((s) => truthy(s.env?.CLAUDE_CODE_DISABLE_1M_CONTEXT));
  const modelWindow = oneM && !capped ? 1_000_000 : 200_000;
  const own = configured === null ? null : positive(Number(configured));
  if (own) return { window: own, modelWindow: Math.max(modelWindow, own), source: "layout" };
  const keys = [id, id.replace(/\[1m\]/i, "")];
  const set = files.map((s) => keys.map((k) => positive(s.modelSettings?.[k]?.autoCompactWindow)).find(Boolean)).find(Boolean)
    ?? files.map((s) => positive(s.autoCompactWindow)).find(Boolean);
  if (set) return { window: Math.min(set, modelWindow), modelWindow, source: "settings" };
  if (capped) return { window: 200_000, modelWindow, source: "settings" };
  // Only a compaction made under this model says anything about its window. One recorded under this
  // very model is evidence of the window it ran on — a 1M session whose id lacks `[1m]` compacts
  // near 1M — so it may raise the model window too. One with no recorded model is capped at it.
  const auto = [...(compactions ?? [])].reverse()
    .find((c) => c?.trigger === "auto" && positive(c.pre) && (c.model == null || c.model === id));
  if (auto) {
    const snapped = snap(auto.pre);
    if (auto.model == null) return { window: Math.min(snapped, modelWindow), modelWindow, source: "compaction" };
    return { window: snapped, modelWindow: Math.max(modelWindow, snapped), source: "compaction" };
  }
  // A context already past the auto window shows a larger one was in use, and so a larger model window.
  const window = raised(oneM ? 400_000 : 200_000, tokens);
  return { window, modelWindow: Math.max(modelWindow, window), source: "auto" };
}

// How the window line names its source, as Desktop does: "Set" only where a person set it — the
// layout or a settings file. A window read off a compaction or Claude Code's auto setting is "Auto".
export const windowLabel = (source) => (source === "layout" || source === "settings" ? "Set" : "Auto");

// How full the context is against a window, as a whole percentage (0–100), or null with nothing known.
export function contextPercent(context, window) {
  if (!context?.tokens || !(window > 0)) return null;
  return Math.max(0, Math.min(100, Math.round((context.tokens / window) * 100)));
}

// Characters per token, measured on a Desktop transcript against its Context view. The mod has no
// tokenizer, so every category but Messages is an estimate from these.
const CHARS_PER_TOKEN = { systemPrompt: 3.2, systemTools: 2.6, mcpTools: 2.9, memory: 2.55, skills: 3, mcpInstructions: 3.1, agents: 3 };
const LABELS = {
  systemTools: "System tools", mcpTools: "MCP tools", messages: "Messages", memory: "Memory files", systemPrompt: "System prompt",
  skills: "Skills", mcpInstructions: "MCP server instructions", agents: "Custom agents", buffer: "Autocompact buffer", free: "Free space",
};
const ORDER = ["systemTools", "mcpTools", "messages", "memory", "systemPrompt", "skills", "mcpInstructions", "agents"];
const share = (tokens, window) => Math.round((tokens / window) * 10_000) / 100;

// Rounds parts so they sum exactly to `total` (largest remainder first).
function apportion(parts, total) {
  const floors = parts.map((p) => Math.floor(p));
  let left = Math.round(total) - floors.reduce((n, f) => n + f, 0);
  const order = parts.map((p, i) => [p - floors[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; floors[i]++; left--; }
  return floors;
}

// What the context holds, as Desktop's Context view breaks it down. `rows` are the in-context
// categories in Desktop's order, each { key, label, tokens, share, estimated, count?, items? };
// the estimated ones are scaled down so they never exceed the first request's measured total (or
// the used total), and Messages is the rest, so the rows sum to `used`. `reserve` is the
// autocompact buffer and the free space. A category whose line is missing has no row; with no
// request shape there are no rows at all, only the total.
export function contextBreakdown(facts, { window, modelWindow = window, source = "auto" } = {}) {
  const used = facts?.context?.tokens ?? null;
  const percent = contextPercent(facts?.context, window);
  const deferred = { mcp: 0, system: 0 };
  for (const name of facts?.deferred ?? []) deferred[String(name).startsWith("mcp__") ? "mcp" : "system"]++;
  const compactions = facts?.compactions ?? [];
  const base = { used, window, modelWindow, source, percent, deferred, compactions, rows: [], reserve: [] };
  if (used === null || !facts.shape) return base;
  const { shape } = facts;
  const found = [];
  const add = (key, chars, extra = {}) => found.push({ key, raw: chars / CHARS_PER_TOKEN[key], ...extra });
  if (shape.tools?.system?.count) add("systemTools", shape.tools.system.chars, { count: shape.tools.system.count });
  if (shape.tools?.mcp?.count) add("mcpTools", shape.tools.mcp.chars, { count: shape.tools.mcp.count, items: shape.tools.mcp.names });
  if (facts.memory?.length) add("memory", facts.memory.reduce((n, m) => n + m.chars, 0), { count: facts.memory.length, items: facts.memory.map((m) => m.path) });
  if (shape.systemChars) add("systemPrompt", shape.systemChars);
  if (facts.skills?.count) add("skills", facts.skills.chars, { count: facts.skills.count, items: facts.skills.names });
  if (facts.mcpInstructions?.size) add("mcpInstructions", [...facts.mcpInstructions.values()].reduce((n, c) => n + c, 0));
  if (facts.agents?.size) add("agents", [...facts.agents.values()].reduce((n, c) => n + c, 0), { count: facts.agents.size, items: [...facts.agents.keys()] });
  const raw = found.reduce((n, r) => n + r.raw, 0);
  const cap = Math.min(used, positive(facts.firstRequestTokens) ?? used);
  const scale = raw > cap ? cap / raw : 1;
  const tokens = apportion(found.map((r) => r.raw * scale), Math.min(raw * scale, cap));
  const rows = found.map(({ raw: _raw, ...r }, i) => ({ ...r, label: LABELS[r.key], tokens: tokens[i], estimated: true }));
  rows.push({ key: "messages", label: LABELS.messages, tokens: Math.max(0, used - tokens.reduce((n, t) => n + t, 0)), estimated: false });
  rows.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  for (const r of rows) r.share = share(r.tokens, window);
  const buffer = Math.min(BUFFER, window);
  const reserve = [
    { key: "buffer", label: LABELS.buffer, tokens: buffer, share: share(buffer, window), estimated: true },
    { key: "free", label: LABELS.free, tokens: Math.max(0, window - used - buffer), share: share(Math.max(0, window - used - buffer), window), estimated: false },
  ];
  return { ...base, rows, reserve };
}

// Token counts and shares as Desktop writes them: 850, 33.1K, 400K, 1M; 8.3%.
export function formatTokens(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  const one = (x) => String(Math.round(x * 10) / 10);
  if (v >= 999_950) return `${one(v / 1_000_000)}M`;
  if (v >= 1_000) return `${one(v / 1_000)}K`;
  return String(v);
}
export const formatShare = (pct) => `${Math.round((Number(pct) || 0) * 10) / 10}%`;

// Each category's colour in the bar and before its row, from the palette's names — none
// of the needs-you or error colours, so the bar never reads as a warning.
export const CATEGORY_COLOR = {
  systemTools: "idle", mcpTools: "working", messages: "accent", memory: "done", systemPrompt: "unknown",
  skills: "muted", mcpInstructions: "strong", agents: "light", buffer: "dim",
};
