// Which tool rows the chat shows and which it collapses into one summary row, without herdr.
// main.js draws the header's filter dropdown and the run rows; filter.test.mjs holds the rules.
//
// Each item is a message (yours, Claude's, a note, a question: always shown) or a call in one of
// GROUPS. The person picks per group "show" or "collapse"; a stretch of consecutive collapsed
// calls is one run row that opens in place.

// The tool that starts a sub-agent ("Task" in older Claude Codes). Its rows are cards that open
// the sub-agent's own conversation.
export const AGENT_TOOLS = new Set(["Agent", "Task"]);

const CHANGES = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const COMMANDS = new Set(["Bash", "PowerShell", "BashOutput", "KillShell"]);
const READING = new Set(["Read", "Grep", "Glob", "WebFetch", "WebSearch", "LSP", "NotebookRead", "ListMcpResourcesTool", "ReadMcpResourceTool"]);
const names = (set) => [...set].join(", ");

// The groups in the filter dropdown's order: `label` is its row, `tools` what its tooltip says it
// holds, `one` / `many` the run row's words.
export const GROUPS = [
  { id: "failed", label: "Failed", tools: "any call whose result is an error", one: "failed", many: "failed" },
  { id: "changes", label: "Changes", tools: names(CHANGES), one: "change", many: "changes" },
  { id: "agents", label: "Agents", tools: names(AGENT_TOOLS), one: "agent", many: "agents" },
  { id: "commands", label: "Commands", tools: names(COMMANDS), one: "command", many: "commands" },
  { id: "mcp", label: "MCP", tools: "Backlog's and every other mcp__ tool", one: "call", many: "calls" },
  { id: "reading", label: "Reading", tools: names(READING), one: "reading", many: "reading" },
  { id: "other", label: "Other", tools: "Skill, ToolSearch, Monitor, the task list and any other tool", one: "other", many: "other" },
];

export const GROUP_DEFAULTS = Object.freeze({
  failed: "show", changes: "show", agents: "show",
  commands: "collapse", mcp: "collapse", reading: "collapse", other: "collapse",
});

// An item's group: "message" (never collapsed) or one of GROUPS' ids. A call whose result is an
// error is "failed" whatever its name; a pending call is grouped by its name until its result.
export function groupOf(item) {
  if (item.kind !== "tool" || item.name === "AskUserQuestion") return "message";
  if (item.error === true) return "failed";
  if (CHANGES.has(item.name)) return "changes";
  if (AGENT_TOOLS.has(item.name)) return "agents";
  if (COMMANDS.has(item.name)) return "commands";
  if (item.name?.startsWith("mcp__")) return "mcp";
  if (READING.has(item.name)) return "reading";
  return "other";
}

const CHOICES = new Set(["show", "collapse"]);

// The groups' choices from a stored chat.look: its `groups`, each missing or invalid one at its
// default. A look stored before the groups (its `tools` "show" or "hide", and no `groups`): "hide"
// collapses every group, "show" takes the defaults.
export function lookGroups(look) {
  const stored = look?.groups;
  if ((stored == null || typeof stored !== "object") && look?.tools === "hide") {
    return Object.fromEntries(GROUPS.map((g) => [g.id, "collapse"]));
  }
  const groups = { ...GROUP_DEFAULTS };
  if (stored && typeof stored === "object") {
    for (const { id } of GROUPS) if (CHOICES.has(stored[id])) groups[id] = stored[id];
  }
  return groups;
}

// The ⚙ settings Reset: every choice back to its default but two not shown there: the pins, and the groups, which only the filter
// dropdown's own Reset touches. `stored` is chat.look as saved (an old `tools` migrates).
export function lookReset(stored) {
  return { groups: lookGroups(stored), ...(stored?.pins ? { pins: stored.pins } : {}) };
}

// An entry's key in the set of opened runs: its call's id (the tool_use id, the same for the call
// whatever row it lands on), so a /clear, whose new rows reuse the old indexes, opens no other run.
// `address` is the agent's, so its keys can be forgotten (forgetRuns). An entry with no id (none
// starts a run today) takes its row id.
export function runKey(address, [item, rowId]) {
  return `run:${address}:${item.id ?? rowId}`;
}

// Drops an agent's opened runs, when its rows start over (a /clear, a rewritten transcript).
export function forgetRuns(opened, address) {
  const prefix = `run:${address}:`;
  for (const key of [...opened]) if (key.startsWith(prefix)) opened.delete(key);
}

// The rows with each longest stretch of consecutive collapsed entries ([item, rowId]) made one
// run, { run: [...entries], key, open }; an open run is followed by its entries. `groups` is
// lookGroups' result and `keyOf(entry)` an entry's key (runKey); a run's key is its first
// entry's, so it holds as the run grows at its tail. `opened` holds the keys of every entry of
// each run opened, and a run is open while any of its entries' is there: a pending call that fails
// leaves its run, and what is left of the run, before and after it, stays open. A shown entry and
// anything that is not an entry (a turn's fold) end a stretch and pass through as they are.
export function collapseRuns(entries, groups, opened, keyOf) {
  const out = [];
  let stretch = [];
  const flush = () => {
    if (!stretch.length) return;
    const key = keyOf(stretch[0]);
    const open = stretch.some((entry) => opened.has(keyOf(entry)));
    out.push({ run: stretch, key, open });
    if (open) out.push(...stretch);
    stretch = [];
  };
  for (const entry of entries) {
    const group = Array.isArray(entry) ? groupOf(entry[0]) : "message";
    if (group !== "message" && groups[group] === "collapse") stretch.push(entry);
    else { flush(); out.push(entry); }
  }
  flush();
  return out;
}

// The rows once the row `id` being sought shows: the closed fold holding it (a turn's or a run's)
// is opened with `open(fold)` and the rows built again with `build()`, at most twice — the turn,
// then the run inside it, whose rows exist only once the turn is open. A row already shown, or
// not there, opens nothing.
export function seekRows(build, id, open) {
  let rows = build();
  for (let n = 0; n < 2; n++) {
    const fold = rows.find((x) => !Array.isArray(x) && !x.open && (x.work ?? x.run).some(([, rowId]) => rowId === id));
    if (!fold) break;
    open(fold);
    rows = build();
  }
  return rows;
}

// A run row's words: "7 steps · 3 commands · 4 reading", the groups in the dropdown's order.
export function runSummary(entries) {
  const counts = new Map();
  for (const [item] of entries) {
    const group = groupOf(item);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  const parts = [`${entries.length} ${entries.length === 1 ? "step" : "steps"}`];
  for (const { id, one, many } of GROUPS) {
    const n = counts.get(id);
    if (n) parts.push(`${n} ${n === 1 ? one : many}`);
  }
  return parts.join(" · ");
}

// A filter row's tooltip: "Commands: Bash, PowerShell, … — collapsed; click to show".
export function groupTip(id, choice) {
  const { label, tools } = GROUPS.find((g) => g.id === id);
  return choice === "collapse" ? `${label}: ${tools} — collapsed; click to show` : `${label}: ${tools} — shown; click to collapse`;
}

// The filter button's tooltip, naming the groups that show: "Filter tool calls (shown: Failed, Changes)".
export function filterTip(groups) {
  const shown = GROUPS.filter(({ id }) => groups[id] === "show").map((g) => g.label);
  return `Filter tool calls (shown: ${shown.length === GROUPS.length ? "all" : shown.join(", ") || "none"})`;
}

// Whether any group is set other than its default: the dropdown's Reset shows, and its button is
// lit, only then.
export function groupsChanged(groups) {
  return GROUPS.some(({ id }) => groups[id] !== GROUP_DEFAULTS[id]);
}
