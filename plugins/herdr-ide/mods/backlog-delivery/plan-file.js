// The plan file (local ADR 0094 §29), the one place the IDE learns a plan's entries from:
//
//   <herdr app home>/backlog/plans/<tag>.json     the tag without its +
//   { version: 1, source, tag, title, writtenAt, entries: [{ id, title, type, status, effort, after, repo }] }
//
// Whoever runs the plan writes it — `source` names the writer, and nothing here depends on which —
// so it is as fresh as its last write. An unknown field is ignored, and a field of another type is
// left out. Nothing here writes, moves or deletes a file.
//
// The canonical copy lives in backlog-delivery; backlog-projects holds a byte for byte copy, held by
// tests/shared-copies.test.mjs. Free of herdr: the file reads (./claude-files.js) are passed in.
// plan-file.test.mjs holds this.

export const PLAN_FILE_VERSION = 1;

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const word = (v) => (typeof v === "string" ? v.trim() : "");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// The file's name part of a plan tag: `+herdr-sources` -> `herdr-sources`. Null for an empty tag or
// one that would leave the plans folder.
export function planSlug(tag) {
  const slug = word(tag).replace(/^\+/, "");
  return slug && !/[\\/:]|^\.\.?$/.test(slug) ? slug : null;
}

export function planFilePath(appHome, tag) {
  const slug = planSlug(tag);
  return slug ? `${String(appHome).replace(/\\/g, "/").replace(/\/+$/, "")}/backlog/plans/${slug}.json` : null;
}

// One entry, its status in the file's kebab-case (`draft|ready|in-progress|done|archived`), else
// `unknown`; null for one without an id, and for a plan's own card, which is no entry of it.
function entryFrom(e) {
  const id = isObject(e) ? word(e.id) : "";
  const type = word(e?.type).toLowerCase() || "prompt";
  if (!id || type === "plan") return null;
  return {
    id, type,
    title: word(e.title) || id,
    status: word(e.status).toLowerCase().replace(/[\s_]+/g, "-") || "unknown",
    effort: Number.isFinite(e.effort) && e.effort >= 0 ? e.effort : null,
    after: (Array.isArray(e.after) ? e.after : []).map(word).filter((ref) => ref && !same(ref, id)),
    repo: word(e.repo) || null,
  };
}

const unknown = (state, problem = null) => ({ state, problem, source: null, title: null, writtenAt: null, entries: null });

// A plan file's text as a plan: { state, problem, source, title, writtenAt, entries }. `state` is
// "read", "unreadable" (not JSON, or not a plan file) or "newer" (a later version than this reads);
// `entries` is null unless read, and `problem` says why.
export function planFrom(json) {
  let root;
  try { root = JSON.parse(json); } catch { root = null; }
  if (Number.isInteger(root?.version) && root.version > PLAN_FILE_VERSION) {
    return unknown("newer", `This plan's file is version ${root.version}, and this herdr IDE reads version ${PLAN_FILE_VERSION}: update the IDE.`);
  }
  if (root?.version !== PLAN_FILE_VERSION || !Array.isArray(root.entries)) return unknown("unreadable", "This plan's file cannot be read.");
  return {
    state: "read", problem: null,
    source: word(root.source) || null,
    title: word(root.title) || null,
    writtenAt: Number.isFinite(Date.parse(word(root.writtenAt))) ? root.writtenAt : null,
    entries: root.entries.map(entryFrom).filter(Boolean),
  };
}

// The plan of a tag, read now; `state` is "none" where there is no file, or no usable tag. `files` is
// claude-files.js's { exists, readText }.
export async function readPlan(files, appHome, tag) {
  const file = planFilePath(appHome, tag);
  if (!file) return unknown("none");
  const attempt = async () => {
    const text = await files.readText(file);
    if (text !== null) return planFrom(text);
    return (await files.exists(file)) ? planFrom("") : unknown("none");
  };
  // A second try: a read while the writer replaces the file can fail.
  const plan = await attempt();
  return plan.state === "unreadable" ? attempt() : plan;
}

// The entries as they stand now, for a file written a while ago: one whose pull request has merged is
// done, and one whose run is still open is in progress, unless the file has it done or archived.
// `factsOf(entry)`: { merged, open }, null for an entry no session runs. Null entries stay null.
export function entriesNow(entries, factsOf) {
  return entries?.map((entry) => {
    if (entry.status === "done" || entry.status === "archived") return entry;
    const facts = factsOf(entry);
    const status = facts?.merged ? "done" : facts?.open ? "in-progress" : entry.status;
    return status === entry.status ? entry : { ...entry, status };
  }) ?? null;
}

// The entries seen with a merged pull request, by plan: herdr forgets a closed session, and its pull
// request with it, often before the file is written again. Kept while the mod runs.
export class MergedEntries {
  constructor() { this.seen = new Set(); }
  key(tag, id) { return `${planSlug(tag)}/${String(id).toLowerCase()}`; }
  add(tag, id) { this.seen.add(this.key(tag, id)); }
  has(tag, id) { return this.seen.has(this.key(tag, id)); }
}

// How long ago a time was, in words; null for no time. A clock a little behind the writer's reads
// as just now.
export function agoOf(time, now = Date.now()) {
  const at = Date.parse(time ?? "");
  if (!Number.isFinite(at)) return null;
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

// The one line that says how far to trust what is drawn: when the file was written, or that there is
// none; null before the first read.
export function freshnessOf(plan, now = Date.now()) {
  if (!plan) return null;
  if (plan.state === "none") return "No plan file yet: only this plan's sessions are known.";
  if (plan.state !== "read") return plan.problem;
  const ago = agoOf(plan.writtenAt, now);
  return ago ? `Plan file written ${ago}` : "Plan file written at an unknown time";
}
