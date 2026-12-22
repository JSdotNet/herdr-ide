// node --test skills.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { discoverSkills, enabledPlugins, parseFrontmatter } from "./skills.js";

// A fake file system over a { path: text } map: a folder is every path under it.
function fakeFs(files, { broken = [] } = {}) {
  const fail = (p) => broken.some((b) => p.startsWith(b));
  return {
    async readText(path) {
      if (fail(path)) throw new Error(`EACCES ${path}`);
      return files[path] ?? null;
    },
    async readdir(path) {
      if (fail(path)) throw new Error(`EACCES ${path}`);
      const prefix = `${path}/`;
      const names = new Set(Object.keys(files).filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length).split("/")[0]));
      if (names.size === 0) throw new Error(`ENOENT ${path}`);
      return [...names];
    },
  };
}

const skill = (name, description, extra = "") => `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n# ${name}\n`;

test("frontmatter: name, a plain, quoted or folded description, and user-invocable", () => {
  assert.deepEqual(parseFrontmatter(skill("catch-up", "Bring a session level.")), { name: "catch-up", description: "Bring a session level.", userInvocable: true });
  assert.equal(parseFrontmatter(`---\nname: a\ndescription: "Quoted: with a colon"\n---\n`).description, "Quoted: with a colon");
  assert.equal(parseFrontmatter(`---\nname: a\ndescription: 'It''s single'\n---\n`).description, "It's single");
  assert.equal(parseFrontmatter(`---\r\nname: a\r\ndescription: >-\r\n  Folded over\r\n  two lines.\r\nuser-invocable: false\r\n---\r\n`).description, "Folded over two lines.");
  assert.equal(parseFrontmatter(`---\nname: a\ndescription: |\n  Literal\n  block\n---\n`).description, "Literal block");
  assert.equal(parseFrontmatter(`---\nname: a\nuser-invocable: false\n---\n`).userInvocable, false);
  assert.equal(parseFrontmatter(`---\nname: a\nuser-invocable: "false"\n---\n`).userInvocable, false);
  assert.deepEqual(parseFrontmatter("# no frontmatter"), { name: null, description: "", userInvocable: true });
  assert.deepEqual(parseFrontmatter(null), { name: null, description: "", userInvocable: true });
});

const installed = (plugins) => ({ version: 2, plugins });

test("enabled plugins: user installs and this folder's project installs, settings merged user, project, local", () => {
  const all = installed({
    "backlog-tools@jsdotnet-backlog": [{ scope: "user", installPath: "C:\\Users\\me\\.claude\\plugins\\cache\\jsdotnet-backlog\\backlog-tools\\1.0.0" }],
    "delivery@jsdotnet-devbook": [{ scope: "user", installPath: "C:/c/delivery/1.41.0" }],
    "here@m": [{ scope: "project", projectPath: "D:\\Repos\\Backlog", installPath: "C:/c/here" }],
    "elsewhere@m": [{ scope: "project", projectPath: "D:/Repos/Other", installPath: "C:/c/elsewhere" }],
    "off@m": [{ scope: "user", installPath: "C:/c/off" }],
    "unlisted@m": [{ scope: "user", installPath: "C:/c/unlisted" }],
  });
  const got = enabledPlugins({
    installed: all,
    folder: "d:/repos/backlog/",
    userSettings: { enabledPlugins: { "backlog-tools@jsdotnet-backlog": true, "delivery@jsdotnet-devbook": true, "off@m": true, "elsewhere@m": true } },
    projectSettings: { enabledPlugins: { "here@m": true, "delivery@jsdotnet-devbook": false } },
    localSettings: { enabledPlugins: { "delivery@jsdotnet-devbook": true, "off@m": false, "missing@m": true } },
  });
  assert.deepEqual(got, [
    { id: "backlog-tools@jsdotnet-backlog", name: "backlog-tools", installPath: "C:/Users/me/.claude/plugins/cache/jsdotnet-backlog/backlog-tools/1.0.0" },
    { id: "delivery@jsdotnet-devbook", name: "delivery", installPath: "C:/c/delivery/1.41.0" },
    { id: "here@m", name: "here", installPath: "C:/c/here" },
  ]);
});

test("enabled plugins: nothing installed or no settings yields none", () => {
  assert.deepEqual(enabledPlugins({}), []);
  assert.deepEqual(enabledPlugins({ installed: { version: 2 }, userSettings: { enabledPlugins: { "a@m": true } } }), []);
  assert.deepEqual(enabledPlugins({ installed: installed({ "a@m": [{ scope: "user", installPath: "C:/a" }] }) }), []);
  assert.deepEqual(enabledPlugins({ installed: installed({ "a@m": "junk" }), userSettings: { enabledPlugins: { "a@m": true } } }), []);
});

const HOME = "C:/Users/me";
const FOLDER = "D:/Repos/Backlog";

function tree() {
  return {
    [`${HOME}/.claude/plugins/installed_plugins.json`]: JSON.stringify(installed({
      "backlog-tools@jsdotnet-backlog": [{ scope: "user", installPath: "C:\\cache\\backlog-tools" }],
      "moved@m": [{ scope: "user", installPath: "C:/cache/moved" }],
      "listed@m": [{ scope: "user", installPath: "C:/cache/listed" }],
      "disabled@m": [{ scope: "user", installPath: "C:/cache/disabled" }],
    })),
    [`${HOME}/.claude/settings.json`]: JSON.stringify({ enabledPlugins: { "backlog-tools@jsdotnet-backlog": true, "moved@m": true, "listed@m": true, "disabled@m": true } }),
    [`${FOLDER}/.claude/settings.local.json`]: JSON.stringify({ enabledPlugins: { "disabled@m": false } }),
    "C:/cache/backlog-tools/skills/catch-up/SKILL.md": skill("catch-up", "Bring a session level."),
    "C:/cache/backlog-tools/skills/close-merged/SKILL.md": skill("close-merged", ">-\n  Move merged\n  entries to Done."),
    "C:/cache/backlog-tools/skills/hidden/SKILL.md": skill("hidden", "Model only.", "user-invocable: false\n"),
    "C:/cache/backlog-tools/skills/no-file/README.md": "nothing",
    "C:/cache/moved/.claude-plugin/plugin.json": JSON.stringify({ name: "moved", skills: "./custom/" }),
    "C:/cache/moved/custom/relocated/SKILL.md": skill("relocated", "From a relocated folder."),
    "C:/cache/moved/skills/ignored/SKILL.md": skill("ignored", "Not read once relocated."),
    "C:/cache/listed/.claude-plugin/plugin.json": JSON.stringify({ name: "listed", skills: ["./a", "./b/"] }),
    "C:/cache/listed/a/one/SKILL.md": skill("one", "First."),
    "C:/cache/listed/b/two/SKILL.md": `---\ndescription: No name, so the folder's.\n---\n`,
    "C:/cache/disabled/skills/never/SKILL.md": skill("never", "Disabled locally."),
    [`${HOME}/.claude/skills/personal/SKILL.md`]: skill("personal", "Mine."),
    [`${FOLDER}/.claude/skills/run-backlog/SKILL.md`]: skill("run-backlog", '"Build and launch."'),
  };
}

test("discovery: enabled plugins' skills as plugin:skill, user and project skills by bare name", async () => {
  const got = await discoverSkills({ home: HOME, folder: FOLDER, fs: fakeFs(tree()) });
  assert.deepEqual(got.plugins, [
    { name: "backlog-tools", skills: [
      { name: "backlog-tools:catch-up", description: "Bring a session level." },
      { name: "backlog-tools:close-merged", description: "Move merged entries to Done." },
    ] },
    { name: "listed", skills: [
      { name: "listed:one", description: "First." },
      { name: "listed:two", description: "No name, so the folder's." },
    ] },
    { name: "moved", skills: [{ name: "moved:relocated", description: "From a relocated folder." }] },
  ]);
  assert.deepEqual(got.skills, [
    { name: "personal", description: "Mine." },
    { name: "run-backlog", description: "Build and launch." },
  ]);
});

test("discovery: Windows backslashes in home and folder still find the files", async () => {
  const got = await discoverSkills({ home: "C:\\Users\\me", folder: "D:\\Repos\\Backlog\\", fs: fakeFs(tree()) });
  assert.equal(got.plugins.length, 3);
  assert.equal(got.skills.length, 2);
});

test("discovery: a session under an account reads that account's Claude folder, not ~/.claude", async () => {
  const files = {};
  for (const [file, text] of Object.entries(tree())) files[file.replace(`${HOME}/.claude/`, "D:/claude-work/")] = text;
  const got = await discoverSkills({ home: HOME, folder: FOLDER, fs: fakeFs(files), claude: "D:\\claude-work\\" });
  assert.equal(got.skills.some((s) => s.name === "personal"), true);
  assert.deepEqual(await discoverSkills({ home: HOME, folder: null, fs: fakeFs(tree()), claude: "D:/claude-work" }), { plugins: [], skills: [] });
});

test("discovery: missing or unreadable sources yield nothing and never throw", async () => {
  assert.deepEqual(await discoverSkills({ home: HOME, folder: FOLDER, fs: fakeFs({}) }), { plugins: [], skills: [] });
  assert.deepEqual(await discoverSkills({ home: HOME, folder: null, fs: fakeFs({}) }), { plugins: [], skills: [] });

  const files = tree();
  files[`${HOME}/.claude/settings.json`] = "{ not json";
  assert.deepEqual((await discoverSkills({ home: HOME, folder: FOLDER, fs: fakeFs(files) })).plugins, [], "no readable user settings: nothing enabled");

  const broken = await discoverSkills({ home: HOME, folder: FOLDER, fs: fakeFs(tree(), { broken: ["C:/cache/backlog-tools", `${FOLDER}/.claude/skills`] }) });
  assert.deepEqual(broken.plugins.map((p) => p.name), ["listed", "moved"], "an unreadable plugin is skipped, the rest still listed");
  assert.deepEqual(broken.skills.map((s) => s.name), ["personal"]);

  const throwing = { readText: () => { throw new Error("boom"); }, readdir: () => { throw new Error("boom"); } };
  assert.deepEqual(await discoverSkills({ home: HOME, folder: FOLDER, fs: throwing }), { plugins: [], skills: [] });
});

test("discovery: no folder still reads the user's plugins and skills", async () => {
  const got = await discoverSkills({ home: HOME, fs: fakeFs(tree()) });
  assert.deepEqual(got.plugins.map((p) => p.name), ["backlog-tools", "disabled", "listed", "moved"], "no local settings to disable one");
  assert.deepEqual(got.skills.map((s) => s.name), ["personal"]);
});
