// The Shaping menu's model, free of herdr so `node --test shaping.test.mjs` can hold it: which
// sessions are shaping work, what their row says, and the order the rows come in.

// The prefixes a person puts on a session's title to mark shaping work (an artifact, a design
// canvas, an investigation, a plan being drafted, `+PLAN` once it is imported), plus CHECK, which
// the mod gives a plan-check run.
export const PREFIXES = ["+PLAN", "PLAN", "ARTIFACT", "DESIGN", "RESEARCH", "CHECK"];

// The row order: needs you, working, idle, done; within a state the latest activity first.
export const RANK = { needs: 0, working: 1, idle: 2, done: 3 };

// The prefix, then a separator — a colon, a dash, a space — or the title's end; `PLANNING` is no
// PLAN. `+PLAN` is listed before PLAN so it wins.
const PREFIX = new RegExp(`^(${PREFIXES.map((p) => p.replace("+", "\\+")).join("|")})(?=$|[\\s:\\-–—])[\\s:\\-–—]*`);
// The skill a CHECK row runs: devbook's plan-check, or final-check, its name in backlog-tools before
// it moved, for sessions started then.
const CHECK_SKILL = /(?:^|[\s/:])(plan-check|final-check)\b/i;
const CHECK_NAME = /^(?:plan-check|final-check)\b/i;

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// A name as a person reads it: Claude Code's title starts with a spinner or a ✳, which is not part
// of what it says.
export function clean(name) {
  return typeof name === "string" ? name.replace(/^[^\p{L}\p{N}+]+/u, "").trim() : "";
}

// What a name marks: { prefix, title } for a shaping name, else null. A plan-check run named for
// its skill reads CHECK with its name kept whole.
export function parse(name) {
  const text = clean(name);
  if (!text) return null;
  const m = PREFIX.exec(text);
  if (m) return { prefix: m[1], title: text.slice(m[0].length).trim() || m[1] };
  if (CHECK_NAME.test(text)) return { prefix: "CHECK", title: text };
  return null;
}

// The check skill a terminal runs, as its argv names it, or null.
export function checkSkillOf(terminal) {
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  return CHECK_SKILL.exec(argv)?.[1].toLowerCase() ?? null;
}

// Whether a terminal belongs to another part of the menu: a long-running agent (Agents), or a
// session a plan started (Projects, under its project) — a child of the plan's terminal, labelled
// with the entry it runs. A `+PLAN` session itself stays here, even one the orchestrator started
// (labelled `backlog.request`). A pull request's review session (labelled `backlog.review`) is in no
// part of the menu: it is reached from the pull request's page.
export function elsewhere(terminal) {
  const labels = labelsOf(terminal);
  return Boolean(terminal?.parent) || Boolean(labels["backlog.agent"]) || Boolean(labels["backlog.entry"]) || Boolean(labels["backlog.review"]);
}

// A session's state for its row: needs you while herdr reports it blocked or `backlog.needsYou`
// lists its conversation, else herdr's status; one that has not reported is idle.
export function stateOf(status, session, waiting) {
  if (status === "blocked") return "needs";
  if (session && Array.isArray(waiting?.sessions) && waiting.sessions.includes(session)) return "needs";
  return ["working", "idle", "done"].includes(status) ? status : "idle";
}

// The rows, one per shaping session, in RANK order. `agents` is herdr's agents(), `terminals` its
// terminals(), `tabs` a Map of tab id → TabInfo, `waiting` shared("backlog.needsYou"). A session's
// name is the first of its pane's name, its tab's name and its terminal's title that carries a
// prefix; a plan-check run with none reads CHECK under its title.
export function rowsFrom({ agents, terminals, tabs, waiting }) {
  const byAddress = new Map((terminals ?? []).map((t) => [t.address, t]));
  const rows = [];
  for (const agent of agents ?? []) {
    const terminal = byAddress.get(agent.address) ?? null;
    if (elsewhere(terminal)) continue;
    const names = [agent.pane_name, agent.tab_name, agent.title];
    let mark = null;
    for (const n of names) if ((mark = parse(n))) break;
    const skill = mark ? null : checkSkillOf(terminal);
    if (skill) mark = { prefix: "CHECK", title: clean(agent.tab_name) || clean(agent.title) || skill };
    if (!mark) continue;
    const session = labelsOf(terminal)["claude.session"] ?? null;
    const tab = tabs?.get?.(agent.tab) ?? null;
    const activity = [tab?.changed_at, tab?.working_since, terminal?.created_ms].find(Number.isFinite) ?? 0;
    rows.push({
      address: agent.address,
      tab: agent.tab,
      prefix: mark.prefix,
      title: mark.title,
      status: agent.status,
      state: stateOf(agent.status, session, waiting),
      activity,
      seq: Number.isFinite(agent.seq) ? agent.seq : 0,
    });
  }
  return rows.sort((a, b) => RANK[a.state] - RANK[b.state] || b.activity - a.activity || b.seq - a.seq);
}

// The rows a person marked unread from the session menu (backlog-sessions): terminal addresses,
// shared as `backlog.unread`. A row draws the unread dot while its address is listed.
export const UNREAD = "backlog.unread";

export function unreadOf(value) {
  return new Set((Array.isArray(value) ? value : []).filter((a) => typeof a === "string" && a));
}

// The marks once the row at `address` is opened, or null when it carried none (nothing to write).
export function markedRead(value, address) {
  const marks = unreadOf(value);
  if (!marks.delete(address)) return null;
  return [...marks];
}

// The block's size in the menu column (layouts/backlog.json `backlog-shaping`): with no row it
// shrinks to its header, so Agents, Projects and Notifications take the height, and with a row it
// takes its weight back. COLLAPSED_PX is the header's height (an 11 px label at gpui's line height,
// sectionHeader's padding) with the block's padding; the layout's `min` is no higher, or herdr would
// hold the block open.
export const COLLAPSED_PX = 34;
export const OPEN_WEIGHT = 1;

// The `layout.resize` arguments (without the id) that bring the block to its size for `rows` rows
// from `size`, its current layout size ({ px } or { weight }), or null when it already has it — so
// the mod resizes only when the section empties or fills, never on every tick. Only its own
// collapsed height is opened again: any other size a filled section has, the person gave it. An
// unknown size (the block not in this layout) is left alone.
export function resizeFor(rows, size) {
  if (!size || typeof size !== "object") return null;
  if (rows > 0) return size.px === COLLAPSED_PX ? { weight: OPEN_WEIGHT } : null;
  return size.px === COLLAPSED_PX ? null : { px: COLLAPSED_PX };
}
