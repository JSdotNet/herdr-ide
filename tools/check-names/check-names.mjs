#!/usr/bin/env node
// Finds names that nothing defines and imports that lead nowhere in the plugin's scripts: a typo in
// a main.js otherwise shows only when somebody presses that button, since no test runs those files.
// TypeScript reads the plain JavaScript and only the faults in CODES count; its types are not checked
// here (ADR 0004). CI runs it. By hand, once: npm ci --ignore-scripts --prefix tools/check-names
//
//   node tools/check-names/check-names.mjs [<plugin folder>]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TSC = path.join(HERE, "node_modules", "typescript", "bin", "tsc");

const CODES = new Set([
  2304, 2552, 2580, 2584, 2591, 18004, // a name that nothing defines
  2305, 2307, 2613, 2614, 2724, // an import of a file or an export that is not there
  2300, 2451, // a name declared twice
  2448, 2454, // a name used before it has a value
  2588, // a const assigned to
]);

// What a script may use without an import. herdr's engine has no setTimeout, so a mod that names it is
// at fault; the .mjs files run on Node.
const PLACES = [
  { what: "herdr", holds: (file) => file.endsWith(".js"), globals: ["fetch", "localStorage", "process", "window"] },
  { what: "Node", holds: (file) => file.endsWith(".mjs"), globals: ["AbortController", "AbortSignal", "Buffer", "clearInterval", "clearTimeout", "console", "fetch", "performance", "process", "queueMicrotask", "setImmediate", "setInterval", "setTimeout", "structuredClone", "TextDecoder", "TextEncoder", "URL", "URLSearchParams"] },
];
// The modules that come with herdr or Node. What they export is not checked.
const MODULES = ["buffer", "crypto", "fs/promises", "gpui-base", "gpui-kit", "herdr", "node:*", "notifications", "os", "review"];

// The faults in `folder`'s scripts, as { file, line, message }.
export function faultsIn(folder) {
  const root = path.resolve(folder);
  const files = fs.readdirSync(root, { recursive: true })
    .map((file) => String(file).replace(/\\/g, "/"))
    .filter((file) => /\.m?js$/.test(file) && !file.split("/").includes("node_modules"));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "check-names-"));
  try {
    return PLACES.flatMap(({ what, holds, globals }) => {
      const own = files.filter(holds);
      if (own.length === 0) return [];
      const known = path.join(temp, `${what}.d.ts`);
      fs.writeFileSync(known, [...MODULES.map((m) => `declare module "${m}";`), ...globals.map((g) => `declare var ${g}: any;`)].join("\n"));
      const config = path.join(temp, `${what}.json`);
      fs.writeFileSync(config, JSON.stringify({
        compilerOptions: { allowJs: true, checkJs: true, noEmit: true, strict: false, target: "esnext", module: "esnext", moduleResolution: "bundler", lib: ["esnext"], types: [] },
        files: [known, ...own.map((file) => path.join(root, file))],
      }));
      const ran = spawnSync(process.execPath, [TSC, "-p", config, "--pretty", "false"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, timeout: 120_000 });
      const found = faultsFrom(ran, root);
      // A script of the other place is read too when one here imports it; its own run judges it.
      return found.filter(({ file }) => holds(file));
    });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

// One line of tsc's report, `file(line,column): error TScode: message`; null when it names no file.
function reportOf(line) {
  const at = /\((\d+),\d+\): error TS(\d+): /.exec(line);
  return at && { file: line.slice(0, at.index), line: Number(at[1]), code: Number(at[2]), message: line.slice(at.index + at[0].length) };
}

// tsc's report, narrowed to CODES. A run that did not check the files throws: no report is no pass.
export function faultsFrom({ status, stdout, stderr, error }, root) {
  if (error) throw error;
  const reports = stdout.split(/\r?\n/).filter((line) => /\berror TS\d+:/.test(line));
  const parsed = reports.map(reportOf);
  if (parsed.includes(null) || (status !== 0 && reports.length === 0)) throw new Error(`TypeScript did not check the files:\n${stdout}${stderr}`);
  return parsed.filter(({ code }) => CODES.has(code)).map(({ file, line, message }) => ({
    file: path.relative(root, path.resolve(root, file)).replace(/\\/g, "/"), line, message,
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2] ?? path.join(HERE, "..", "..", "plugins", "herdr-ide");
  if (!fs.existsSync(TSC)) {
    console.error("TypeScript is not installed: npm ci --ignore-scripts --prefix tools/check-names");
    process.exit(2);
  }
  const faults = faultsIn(folder);
  for (const { file, line, message } of faults) {
    const shown = path.relative(process.cwd(), path.resolve(folder, file)).replace(/\\/g, "/");
    console.log(process.env.GITHUB_ACTIONS ? `::error file=${path.relative(process.env.GITHUB_WORKSPACE ?? process.cwd(), path.resolve(folder, file))},line=${line}::${message}` : `${shown}:${line} ${message}`);
  }
  if (faults.length === 0) console.log("Every name and import is defined.");
  process.exitCode = faults.length ? 1 : 0;
}
