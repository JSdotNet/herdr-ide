// The composer helpers both session input boxes share, without herdr: the "/word" being typed,
// the skills a transcript lists, how the / menu ranks them, the "+" menu's items and its Plugins
// drill-in, and what an insert does to the box's text. backlog-chat's main.js and
// backlog-sessions' view.js draw them; composer.test.mjs holds them. This file is the canonical
// copy: backlog-sessions holds a byte-for-byte copy (tests/shared-copies.test.mjs).

// The "/word" the caret is in, if the "/" starts the box or follows a space or line break:
// { text, start (the "/"), end, q (what's after the "/") }, else null.
export function slashAt(text, caret) {
  let start = caret;
  while (start > 0 && /[\w:-]/.test(text[start - 1])) start--;
  if (text[start - 1] !== "/") return null;
  start--;
  if (start > 0 && !/\s/.test(text[start - 1])) return null;
  let end = caret;
  while (end < text.length && /[\w:-]/.test(text[end])) end++;
  return { text, start, end, q: text.slice(start + 1, end) };
}

export const sameSlash = (a, b) => Boolean(a && b) && a.start === b.start && a.q === b.q;

// A transcript's skill_listing attachment: "- name: what it does" lines, and "- name" lines for
// the skills that came without a description (most plugin skills do). Names are kept as listed,
// plugin skills namespaced ("backlog-tools:catch-up"). Answers Map<name, description or "">.
export function parseSkillListing(content) {
  const skills = new Map();
  for (const line of String(content ?? "").split("\n")) {
    const m = /^- ([\w:-]+)(?:: (.*?))?\s*$/.exec(line);
    if (m) skills.set(m[1], m[2] ?? "");
  }
  return skills;
}

// The / menu: the [name, description] entries matching q, ranked exact first — the whole name,
// or the part after its last colon, so "/catch-up" finds "backlog-tools:catch-up" as soon as a
// bare "catch-up" — then names starting with q, then names whose part after the colon starts
// with q, then names containing q. Case-insensitive; a name listed twice keeps its first entry,
// so the caller orders its sources (commands, then skills). Uncapped: the menu windows it.
export function matchSlash(q, entries) {
  const want = String(q ?? "").toLowerCase();
  const seen = new Set();
  const tiers = [[], [], [], []];
  for (const entry of entries) {
    const [name] = entry;
    if (seen.has(name)) continue;
    seen.add(name);
    const n = name.toLowerCase();
    const after = n.slice(n.lastIndexOf(":") + 1);
    const tier = n === want || after === want ? 0
      : n.startsWith(want) ? 1
      : after.startsWith(want) ? 2
      : n.includes(want) ? 3
      : -1;
    if (tier >= 0) tiers[tier].push(entry);
  }
  return tiers.flat();
}

// The "+" menu beside a box: { id, label, enabled, why } per item, why saying what disables it.
// A dev-container session can't see this machine's files, so files and folder are off there.
export function plusMenu({ container = false, plugins = [] } = {}) {
  const away = (what) => container ? `A dev container session can't see this machine's ${what}` : "";
  const item = (id, label, why) => ({ id, label, enabled: !why, why });
  return [
    item("files", "Add files or photos", away("files")),
    item("folder", "Add folder", away("folders")),
    item("slash", "Slash commands", ""),
    item("plugins", "Plugins", plugins.length ? "" : "No enabled plugin with skills was found"),
  ];
}

const counted = (plugin) => {
  const count = plugin.skills?.length ?? 0;
  return `${plugin.name} · ${count} ${count === 1 ? "skill" : "skills"}`;
};

// The Plugins list: one row per plugin, by name, with its skill count.
export function pluginRows(plugins) {
  return [...plugins]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((plugin) => ({ name: plugin.name, label: counted(plugin), count: plugin.skills?.length ?? 0 }));
}

// A plugin's drill-in: its title row, the back row's label, and its skills by name, each with
// the "/plugin:skill " a pick fills in. A skill already named "plugin:skill" is not prefixed
// again. Null for a plugin not in the list.
export function pluginSkills(plugins, name) {
  const plugin = plugins.find((p) => p.name === name);
  if (!plugin) return null;
  const skills = (plugin.skills ?? [])
    .map((skill) => {
      const full = skill.name.startsWith(`${plugin.name}:`) ? skill.name : `${plugin.name}:${skill.name}`;
      return { name: full, description: skill.description ?? "", fill: `/${full} ` };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { title: counted(plugin), back: "Plugins", skills };
}

// Puts insert at the caret, apart from the words either side: a space before it unless it starts
// the box or follows whitespace, and one after it when a word follows. The caret lands right
// after the insert, so an inserted "/" is an empty slash word the menu opens on.
export function insertAt(text, caret, insert) {
  const at = Math.max(0, Math.min(caret, text.length));
  const head = text.slice(0, at);
  const tail = text.slice(at);
  const before = head && !/\s$/.test(head) ? " " : "";
  const after = tail && !/^\s/.test(tail) ? " " : "";
  const placed = head + before + insert;
  return { text: placed + after + tail, caret: placed.length };
}

// A file as Claude Code's "@" reference: forward slashes, and quoted when the path has whitespace.
export function fileRef(path) {
  const forward = String(path).replace(/\\/g, "/");
  return /\s/.test(forward) ? `@"${forward}"` : `@${forward}`;
}
