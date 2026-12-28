// A machine for the tests of what the mods ask Backlog: the real client (mods/backlog-area/sources.js)
// over a small stand-in for the herdr functions it imports, with the requests it sends kept.
import { registerHooks } from "node:module";
import { KINDS, SOURCES_CHANGED, sourcesPath } from "../../mods/backlog-area/sources-settings.js";

// The machine a test runs on; each stand-in reads it at the call.
let world;
globalThis.sourcesTest = () => world;
const module = (code) => `data:text/javascript,${encodeURIComponent(`const world = () => globalThis.sourcesTest();\n${code}`)}`;
const STAND_INS = {
  herdr: module(`
    export const home = () => "C:/Users/p";
    export const appHome = () => "C:/herdr";
    export const shared = (key) => world().shared[key];
    export const readTextFile = async (path) => world().read(path);
    export const exec = async (...args) => world().exec(...args);`),
  "fs/promises": module("export const exists = (path) => world().exists(path);"),
};
registerHooks({
  resolve: (name, context, next) => (/\/(sources|backlog-set-up)\.js$/.test(context.parentURL ?? "") && Object.hasOwn(STAND_INS, name)
    ? { url: STAND_INS[name], format: "module", shortCircuit: true }
    : next(name, context)),
});
export const { BacklogClient, SourceOff } = await import("../../mods/backlog-area/sources.js");
export const { backlogSetUp } = await import("../../mods/backlog-area/backlog-set-up.js");

export const FILE = sourcesPath("C:/herdr");
process.env.LOCALAPPDATA = "C:\\local";
export const INSTALLED = "C:/local/Backlog/settings.json";
export const DEBUG = "C:/local/Backlog.Debug/settings.json";
export const GRANTED = JSON.stringify({ mcpServer: { port: 5999, grants: { herdrMods: "g1" } } });

// A machine with these files. `asked` is each settings.json looked for, `tokens` each helper started
// and `sent` each tool requested.
export function machine(files = {}, over = {}) {
  world = {
    files, shared: {}, asked: [], tokens: [], sent: [],
    read: (path) => files[path] ?? null,
    exists: async (path) => { world.asked.push(path); return path in files; },
    exec: async (_program, args) => { world.tokens.push(args); return { code: 0, stdout: '{"Authorization":"Bearer t"}', stderr: "" }; },
    ...over,
  };
  globalThis.fetch = over.fetch ?? (async (_url, { body }) => {
    world.sent.push(JSON.parse(body).params.name);
    return { status: 200, ok: true, text: async () => '{"result":{"structuredContent":{"ok":true}}}' };
  });
  return world;
}
// Lets the settings file's next `times` reads fail, as a locked file's do.
export function lockSettings(w, times = 1) {
  const read = w.read;
  w.read = (path) => {
    if (path !== FILE || times === 0) return read(path);
    times -= 1;
    throw new Error("locked");
  };
}
export const client = () => new BacklogClient(null, () => new Promise(() => {}));
export const saved = (sources) => JSON.stringify({ sources });

// A machine with Backlog set up and every kind on but those in `off`. `answers` holds each tool's
// structured result, or a function of its arguments that gives one or throws. `turn(kind, value)`
// changes the settings as the dialog does; `sent` is each tool requested and
// `files` the machine's own.
export function backlogWith(off, answers = {}) {
  const sources = Object.fromEntries(KINDS.map(({ id }) => [id, off.includes(id) ? "off" : "backlog"]));
  const w = machine({ [INSTALLED]: GRANTED, [FILE]: saved(sources) }, {
    fetch: async (_url, { body }) => {
      const { name, arguments: args } = JSON.parse(body).params;
      w.sent.push(name);
      const answer = typeof answers[name] === "function" ? await answers[name](args) : answers[name];
      return { status: 200, ok: true, text: async () => JSON.stringify({ result: { structuredContent: answer ?? {} } }) };
    },
  });
  let at = 0;
  const turn = (kind, value) => {
    sources[kind] = value;
    w.files[FILE] = saved(sources);
    w.shared[SOURCES_CHANGED] = { at: ++at };
  };
  return { client: client(), sent: w.sent, turn, files: w.files };
}
