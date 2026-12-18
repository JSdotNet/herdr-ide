// Which tool rows the chat shows and which it collapses into one summary row, without herdr.
// main.js draws the header's group chips and the run rows; filter.test.mjs holds the rules.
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

// The groups in the header chips' order: `label` is its chip, `tools` what its tooltip says it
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

// The ⚙ settings Reset: every choice back to its default but the groups, which only the header
// chips' own Reset touches. `stored` is chat.look as saved (an old `tools` migrates).
export function lookReset(stored) {
  return { groups: lookGroups(stored) };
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

// A run row's words: "7 steps · 3 commands · 4 reading", the groups in the chips' order.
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

// A group chip's tooltip: "Commands: Bash, PowerShell, … — collapsed; click to show".
export function chipTip(id, choice) {
  const { label, tools } = GROUPS.find((g) => g.id === id);
  return choice === "collapse" ? `${label}: ${tools} — collapsed; click to show` : `${label}: ${tools} — shown; click to collapse`;
}

// Whether any group is set other than its default: the chips' Reset shows only then.
export function groupsChanged(groups) {
  return GROUPS.some(({ id }) => groups[id] !== GROUP_DEFAULTS[id]);
}

// The chips as main.js draws them (groupChips builds them from these): text 11 px (a character
// taken as `char` of it, wide enough for the UI fonts), `padX` px padding and a `border` either
// side, `height` px tall, `gap` px apart. Their row is measured with the Reset, so it does not move
// to another line when the Reset shows.
export const CHIP = { text: 11, char: 0.6, padX: 5, border: 1, height: 18, gap: 3 };
export function chipsWidth({ char = CHIP.char * CHIP.text } = {}) {
  const labels = [...GROUPS.map((g) => g.label), "Reset"];
  return labels.reduce((w, label) => w + label.length * char + 2 * (CHIP.padX + CHIP.border), 0) + (labels.length - 1) * CHIP.gap;
}

// The chat's header as main.js draws it (its header and `button` are built from these, so the
// room chipsFit leaves cannot drift from the header): `padX` px padding either side, `gap` px
// between its parts, the state dot `dot` px, then the title column, then `icons` icons (search, ⚙)
// each `icon` px padded `iconPad` px, then, beside a pane that is not stacked, the Terminal button.
export const HEADER = { padX: 12, gap: 8, dot: 8, icon: 14, iconPad: 4, icons: 2 };
export const BUTTON = { padX: 10, text: 12 };
export const TERMINAL = "Terminal";

// A text button's width (main.js `button`): its label, by the chips' character width, and padding.
export function buttonWidth(label) {
  return label.length * CHIP.char * BUTTON.text + 2 * BUTTON.padX;
}

// What the header's parts other than the title column take: the padding, the dot and the gaps, the
// icons, and the Terminal button when `terminal` (its label) shows. A fork note is not counted: it
// gives way to the chips (see chipsRoom), so a note that comes and goes never moves them.
export function headerReserved({ terminal = null } = {}) {
  const icon = HEADER.icon + 2 * HEADER.iconPad;
  return 2 * HEADER.padX + HEADER.dot + HEADER.gap + HEADER.icons * (HEADER.gap + icon)
    + (terminal ? HEADER.gap + buttonWidth(terminal) : 0);
}

// The least the subtitle keeps beside the chips ("Claude Code · <repository> · <state>" cut short),
// and the gap between them.
export const SUBTITLE_MIN = 160;
export const SUBTITLE_GAP = 8;

// Whether the chips go on the header's subtitle line, in a pane `width` px wide whose header's
// other parts take `reserved` px (headerReserved); else they get a line of their own under the
// header, which wraps them rather than cut one. A pane not yet measured: the subtitle line.
export function chipsFit(width, reserved) {
  if (width == null) return true;
  return width >= reserved + chipsWidth() + SUBTITLE_GAP + SUBTITLE_MIN;
}

// The least width the title column keeps while the chips are on the subtitle line: the chips and
// their gap. A fork note shrinks (and truncates) before the column goes under it, taking at most
// the subtitle's room, so it never pushes the chips out of view.
export function chipsRoom() {
  return chipsWidth() + SUBTITLE_GAP;
}
