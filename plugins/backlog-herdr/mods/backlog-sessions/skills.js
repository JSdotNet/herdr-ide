// The skills Claude Code would offer in a folder, found on disk: a new session has no transcript
// yet, so no skill_listing to learn them from. Free of herdr, its file system passed in as
// { readText(path) → string | null, readdir(path) → string[] }, so `node --test skills.test.mjs`
// can feed it a fake tree. Only frontmatter is read; nothing is kept beyond a name and a
// description, and nothing is written.
//
// The canonical copy lives in backlog-chat; backlog-sessions holds a byte-for-byte copy, held by
// tests/shared-copies.test.mjs.
//
// Claude Code's layout, as it writes it:
//   ~/.claude/plugins/installed_plugins.json  v2: plugins["name@marketplace"][] with scope,
//                                             installPath and, for a project install, projectPath
//   enabledPlugins in ~/.claude/settings.json, then <folder>/.claude/settings.json, then
//   <folder>/.claude/settings.local.json      the later file wins; a plugin is enabled when true
//   <installPath>/skills/<skill>/SKILL.md     or the folders .claude-plugin/plugin.json `skills` names
//   ~/.claude/skills/<skill>/SKILL.md, <folder>/.claude/skills/<skill>/SKILL.md   by bare name

const slashed = (p) => String(p).replace(/\\/g, "/").replace(/\/+$/, "");
const sameFolder = (a, b) => slashed(a).toLowerCase() === slashed(b).toLowerCase();
const byName = (a, b) => a.name.localeCompare(b.name);

// A YAML scalar on one line: quotes taken off, '' inside single quotes read as one.
function scalar(value) {
  const v = value.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1).replace(/\\"/g, '"');
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

// name, description and user-invocable from a SKILL.md's frontmatter. A folded (>) or literal (|)
// description is joined onto one line, since a menu row shows one.
export function parseFrontmatter(text) {
  const found = { name: null, description: "", userInvocable: true };
  const lines = String(text ?? "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return found;
  for (let i = 1; i < lines.length && lines[i].trim() !== "---"; i++) {
    const m = /^([\w-]+):\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const [, key, raw] = m;
    let value = raw;
    if (/^[>|][+-]?\s*$/.test(raw.trim())) {
      const block = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === "")) block.push(lines[++i].trim());
      value = block.filter(Boolean).join(" ");
    } else value = scalar(raw);
    if (key === "name") found.name = value || null;
    else if (key === "description") found.description = value;
    else if (key === "user-invocable") found.userInvocable = value.toLowerCase() !== "false";
  }
  return found;
}

// The installed plugins Claude Code loads in `folder`: user-scope installs, and project or local
// installs whose projectPath is the folder, that the merged enabledPlugins says true.
export function enabledPlugins({ installed, folder = null, userSettings, projectSettings, localSettings } = {}) {
  const enabled = { ...userSettings?.enabledPlugins, ...projectSettings?.enabledPlugins, ...localSettings?.enabledPlugins };
  const out = [];
  for (const [id, entries] of Object.entries(installed?.plugins ?? {})) {
    if (enabled[id] !== true || !Array.isArray(entries)) continue;
    const entry = entries.find((e) => e?.installPath && (!e.projectPath || (folder && sameFolder(e.projectPath, folder))));
    if (entry) out.push({ id, name: id.split("@")[0], installPath: slashed(entry.installPath) });
  }
  return out;
}

// Never throws: a file that is missing, unreadable or not JSON reads as nothing.
async function readJson(fs, path) {
  try {
    const text = await fs.readText(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function list(fs, path) {
  try {
    return (await fs.readdir(path)) ?? [];
  } catch {
    return [];
  }
}

// Every user-invocable skill under a skills folder, one SKILL.md per subfolder.
async function skillsIn(fs, root) {
  const out = [];
  for (const entry of await list(fs, root)) {
    const dir = typeof entry === "string" ? entry : entry?.name;
    if (!dir) continue;
    let text = null;
    try {
      text = await fs.readText(`${root}/${dir}/SKILL.md`);
    } catch {}
    if (!text) continue;
    const meta = parseFrontmatter(text);
    if (meta.userInvocable) out.push({ name: meta.name ?? dir, description: meta.description });
  }
  return out;
}

// A plugin's skills folders: those its manifest names (a string or a list), else skills/.
async function skillRoots(fs, installPath) {
  const named = (await readJson(fs, `${installPath}/.claude-plugin/plugin.json`))?.skills;
  const paths = (Array.isArray(named) ? named : named ? [named] : ["./skills"]).filter((p) => typeof p === "string");
  return paths.map((p) => slashed(`${installPath}/${p.replace(/^\.\//, "")}`));
}

// { plugins: [{ name, skills: [{ name: "plugin:skill", description }] }], skills: [{ name, description }] }
// for `folder` (null reads the user's alone). Plugin skill names are namespaced as the slash menu
// fills them; personal and project skills keep their bare names. Both lists are sorted by name.
// `claude` is the Claude folder the session runs in (an account's CLAUDE_CONFIG_DIR); ~/.claude by default.
export async function discoverSkills({ home, folder = null, fs, claude: given = null }) {
  const claude = given ? slashed(given) : `${slashed(home)}/.claude`;
  const project = folder ? `${slashed(folder)}/.claude` : null;
  const [installed, userSettings, projectSettings, localSettings] = await Promise.all([
    readJson(fs, `${claude}/plugins/installed_plugins.json`),
    readJson(fs, `${claude}/settings.json`),
    project ? readJson(fs, `${project}/settings.json`) : null,
    project ? readJson(fs, `${project}/settings.local.json`) : null,
  ]);

  const plugins = [];
  for (const plugin of enabledPlugins({ installed, folder, userSettings, projectSettings, localSettings })) {
    const skills = [];
    for (const root of await skillRoots(fs, plugin.installPath)) {
      for (const s of await skillsIn(fs, root)) skills.push({ name: `${plugin.name}:${s.name}`, description: s.description });
    }
    if (skills.length) plugins.push({ name: plugin.name, skills: skills.sort(byName) });
  }

  const skills = [...(await skillsIn(fs, `${claude}/skills`)), ...(project ? await skillsIn(fs, `${project}/skills`) : [])];
  return { plugins: plugins.sort(byName), skills: skills.sort(byName) };
}
