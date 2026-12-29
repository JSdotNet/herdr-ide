// The delivery plugin the sequencer's tests run on, and a stand-in for its walker where it is not installed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Walks the list of steps in the committed file, each { step, phase } or { gate }, and records how it was started.
export const WALKER = `
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const [command, ...rest] = process.argv.slice(2);
const o = {};
for (let i = 0; i < rest.length; i += 2) o[rest[i].slice(2)] = rest[i + 1];
const state = command === "start"
  ? { list: JSON.parse(execFileSync("git", ["show", o.commit + ":.devbook/factory.json"], { encoding: "utf8" })).list, at: 0, started: o, cwd: process.cwd() }
  : JSON.parse(fs.readFileSync(o.state, "utf8"));
const next = () => state.list[state.at] ?? { done: true };
if (command === "complete") {
  const now = next();
  if ((now.gate?.id ?? now.step) !== o.step) { console.error("step " + o.step + " is not the current step"); process.exit(1); }
  state.at++;
  state.changed = o.changed ? fs.readFileSync(o.changed, "utf8").split("\\n").sort() : null;
  state.kind ??= o.kind;
}
fs.writeFileSync(o.state, JSON.stringify(state));
console.log(JSON.stringify({ ...(command === "start" && { autonomy: { level: o.ceiling ?? state.list[0].level ?? "assisted" } }), ...next(), ...(command === "complete" && { skipped: next().skipped ?? [] }) }));
`;

// The plugin's folder: DELIVERY_SOURCE, or the one installed here; null without either.
export function deliveryFolder() {
  if (process.env.DELIVERY_SOURCE) return path.resolve(process.env.DELIVERY_SOURCE);
  try {
    const { plugins } = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "plugins/installed_plugins.json"), "utf8"));
    return Object.entries(plugins).filter(([id]) => id.startsWith("delivery@")).flatMap(([, list]) => list).map((i) => i.installPath).find((f) => fs.existsSync(path.join(f, "resources/factory/walks"))) ?? null;
  } catch {
    // No plugins on this machine.
    return null;
  }
}
