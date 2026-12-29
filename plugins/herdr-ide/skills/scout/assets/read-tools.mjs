// How a skill's script reads: programs with a time limit, files, and a few reads at a time. The project
// manager and the scout each hold a copy (../../../shared-files.json).
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { repositoryOfOrigin } from "./agent-settings.mjs";

const LIMIT_MS = { hc: 15_000, git: 15_000, gh: 60_000, "herdr-app": 30_000 };
const AT_ONCE = 6;

// The programs that were not found.
export const missing = new Set();

// Runs one program and answers { code, stdout, stderr }; code is null when it did not run or did not
// end in time.
export function run(command, args, { env } = {}) {
  return new Promise((resolve) => {
    execFile(command, args, { env, windowsHide: true, timeout: LIMIT_MS[command], maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error?.code === "ENOENT") missing.add(command);
      const code = error ? (typeof error.code === "number" ? error.code : null) : 0;
      const why = error?.killed ? `${command} did not end within ${LIMIT_MS[command] / 1000} seconds.` : String(error?.message ?? "");
      resolve({ code, stdout: String(stdout ?? ""), stderr: code === null ? why : String(stderr ?? "") });
    });
  });
}

export const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
// Null for a file that is missing or unreadable: no Stop all, no account beside the default one.
export const readText = (file) => fs.readFile(file, "utf8").catch(() => null);
export const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// `work` over every item, AT_ONCE at a time, in the items' order.
export async function each(items, work) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < items.length) {
      const at = next++;
      out[at] = await work(items[at]);
    }
  }));
  return out;
}

export const git = async (folder, ...args) => {
  const r = await run("git", ["-C", folder, ...args]);
  return r.code === 0 ? firstLine(r.stdout) || null : null;
};

// What tells a folder's repository, for inRepository (./in-repository.mjs).
export async function folderFacts(cwd) {
  const common = await git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir");
  return { cwd, common, origin: common ? repositoryOfOrigin(await git(cwd, "remote", "get-url", "origin")) : null };
}
