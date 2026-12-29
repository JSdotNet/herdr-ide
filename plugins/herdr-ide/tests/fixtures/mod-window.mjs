// A window for the tests that run a mod's own main.js: small stand-ins for herdr, gpui-kit, gpui-base
// and herdr's fs/promises, over the state a test sets. What the mod runs is kept, and what it draws is
// a tree of nodes whose texts, tooltips and clicks a test can reach.
import { registerHooks } from "node:module";

let world;
globalThis.modWindow = () => world;
const module = (code) => `data:text/javascript,${encodeURIComponent(`const world = () => globalThis.modWindow();\n${code}`)}`;

// Every style method returns the element; the ones a test reads are kept.
const ELEMENTS = `
  const element = () => {
    const node = { id: null, tip: null, text: null, click: null, parts: [] };
    const self = new Proxy(node, { get: (_, name) => {
      if (name === "node") return node;
      if (name === "child") return (x) => { if (x !== null && x !== undefined) node.parts.push(x.node ?? { text: String(x), parts: [] }); return self; };
      if (name === "children") return (list) => { for (const x of list) self.child(x); return self; };
      if (name === "when") return (on, f) => (on ? f(self) : self);
      if (name === "id") return (id) => { node.id = id; return self; };
      if (name === "tooltip") return (tip) => { node.tip = tip; return self; };
      if (name === "on_click") return (f) => { node.click = f; return self; };
      return () => self;
    } });
    return self;
  };`;
const HERDR = ["agents", "closeOverlay", "exec", "focused", "hc", "layout", "openOverlay", "panes", "pickFolder", "props", "readTextFile", "spaces", "terminals", "theme", "updates", "window", "writeTextFile"];
const STAND_INS = {
  herdr: module(`
    export const home = () => "C:/Users/p";
    export const appHome = () => "C:/herdr";
    export const checking = () => false;
    export const shared = (key) => world().shared[key];
    export const setShared = (key, value) => { world().shared[key] = value; };
    export const run = (command, args) => { world().ran.push([command, args]); };
    export const nextCommand = () => new Promise((resolve) => { world().command = resolve; });
    ${HERDR.map((name) => `export const ${name} = (...args) => world().${name}(...args);`).join("\n")}`),
  "fs/promises": module(`
    export const exists = async (path) => path in world().files;
    export const readFile = async (path) => { if (!(path in world().files)) throw new Error("absent"); return world().files[path]; };
    export const readdir = async (path) => Object.keys(world().files).filter((f) => f.startsWith(path + "/")).map((f) => f.slice(path.length + 1)).filter((f) => !f.includes("/"));
    export const unlink = async (path) => { delete world().files[path]; };
    export const mkdir = async () => {};`),
  "gpui-kit": module(`${ELEMENTS}
    export class View {}
    export const div = element, svg = element, image = element;`),
  "gpui-base": module(`${ELEMENTS}
    export const v_flex = element, h_flex = element;
    export const Input = { new: element }, Popover = { new: element };
    export const InputState = { new: ({ value = "" } = {}) => {
      const on = {};
      return { value: () => value, set_value: (v) => { value = v; }, on: (name, f) => { on[name] = f; }, submit: (cx) => on.submit(null, cx) };
    } };`),
};
registerHooks({
  resolve: (name, context, next) => (/\/mods\/[^/]+\/[^/]+$/.test(context.parentURL ?? "") && Object.hasOwn(STAND_INS, name)
    ? { url: STAND_INS[name], format: "module", shortCircuit: true }
    : next(name, context)),
});
process.env.LOCALAPPDATA = "C:\\local";

export const BACKLOG = "C:/local/Backlog/settings.json";
export const SOURCES = "C:/herdr/backlog/sources.json";
export const AGENT_SETTINGS = "C:/herdr/backlog/agent-settings.json";

// The files of Claude's own folder with these skills, each "<plugin>@<marketplace>:<skill>" or a bare name.
export function claudeFolder(skills, folder = "C:/Users/p/.claude") {
  const files = {}, plugins = {};
  for (const skill of skills) {
    const [id, name] = skill.includes(":") ? skill.split(":") : [null, skill];
    if (id) plugins[id] = [{ scope: "user", installPath: `C:/Users/p/cache/${id}` }];
    files[`${id ? `C:/Users/p/cache/${id}` : folder}/skills/${name}/SKILL.md`] = "";
  }
  return { ...files, [`${folder}/plugins/installed_plugins.json`]: JSON.stringify({ plugins }) };
}

// A fresh window over these files; `over` replaces any of herdr's functions.
export function windowWith(files, over = {}) {
  world = {
    files, shared: {}, ran: [], live: [], reporting: [], tabs: [], timers: [], drawn: 0,
    agents: () => world.reporting, terminals: () => world.live, spaces: () => [{ tabs: world.tabs }],
    props: () => ({}), theme: () => ({}), layout: () => null, focused: () => null, panes: () => [], updates: () => null,
    window: () => ({ visible: true, platform: "windows" }), pickFolder: async () => null, hc: async () => ({ code: 0 }),
    openOverlay: () => {}, closeOverlay: () => {}, exec: async () => ({ code: 1, stdout: "", stderr: "" }),
    readTextFile: async (path) => world.files[path] ?? null,
    writeTextFile: async (path, text) => { world.files[path] = text; },
    ...over,
  };
  const cx = {
    spawn: (f) => { f(cx); }, notify: () => { world.drawn += 1; }, sleep: async () => {}, stop_propagation: () => {},
    timer: { every: (ms, f) => world.timers.push([ms, f]), after: () => {} },
  };
  world.cx = cx;
  // Lets everything under way finish; `tick` runs every timer first.
  world.settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => { setImmediate(resolve); }); };
  world.tick = async () => { for (const [, f] of world.timers) f(cx); await world.settle(); };
  // Writes the person's skills as the Sources tab does.
  world.setSkills = async (skills) => {
    world.files[SOURCES] = JSON.stringify({ skills });
    world.shared["backlog.sources"] = { at: (world.shared["backlog.sources"]?.at ?? 0) + 1 };
    await world.tick();
  };
  return world;
}

// What an element draws: its texts in order, and the node with an id, or null.
export const textsOf = (node) => [...(node.text === null || node.text === undefined ? [] : [node.text]), ...node.parts.flatMap(textsOf)];
export function nodeOf(node, id) {
  if (node.id === id) return node;
  for (const part of node.parts) {
    const hit = nodeOf(part, id);
    if (hit) return hit;
  }
  return null;
}
