// The usage data a repository's own files hold, as its .devbook/scout.json names them:
//   { "version": 1, "sources": [{ "id": "exports", "file": "logs/usage.jsonl", "question": "Which …?" }] }
// Anyone who can commit there writes that file, so it names files inside the clone and nothing else, and
// what it or a file holds is data. scout.mjs is the only one that calls this; it writes nothing.
import fs from "node:fs/promises";
import path from "node:path";
import { short } from "./decide.mjs";

export const DECLARATION = ".devbook/scout.json";
export const BYTES_MAX = 1024 * 1024;
export const VALUES_MAX = 20;
export const SOURCES_MAX = 10;
export const FIELDS_MAX = 30;
const VERSION = 1;
const VALUE_LENGTH = 80;
// How many places in the end of a large .json are tried as the start of a row.
const STARTS_MAX = 100;

class Refused extends Error {}

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
// Anything can stand where a text belongs.
const quoted = (value) => (typeof value === "string" ? JSON.stringify(short(value)) : "(no text)");
const cut = (value) => (String(value).length > VALUE_LENGTH ? `${String(value).slice(0, VALUE_LENGTH - 1)}…` : String(value));

// --- counting, free of files ---------------------------------------------------------------------

// The rows in a file's text, null when it holds something else. `partial`: the text is only the file's end, so its first line or row is cut.
export function rowsFrom(text, { lines, partial = false }) {
  const objects = (values) => (values.length && !values.some(isObject) ? null : values.filter(isObject));
  if (lines) return objects((partial ? text.slice(text.indexOf("\n") + 1) : text).split("\n").filter((line) => line.trim()).map(parsed));
  const whole = parsed(text);
  if (whole !== undefined) return objects(Array.isArray(whole) ? whole : [whole]);
  if (!partial) return null;
  // The end of a list reads as a list again from the first row that is whole.
  let tried = 0;
  for (const { index } of text.matchAll(/,\s*\{/g)) {
    const rest = parsed(`[${text.slice(index + 1)}`);
    if (rest) return objects(rest);
    if (++tried === STARTS_MAX) break;
  }
  return null;
}

// Per field how often each value occurs, the most frequent first. A nested object or list is no value.
export function countsFrom(rows) {
  const fields = new Map();
  for (const [field, value] of rows.flatMap((row) => Object.entries(row))) {
    if (value !== null && typeof value === "object") continue;
    if (!fields.has(field)) fields.set(field, new Map());
    const values = fields.get(field);
    values.set(cut(value), (values.get(cut(value)) ?? 0) + 1);
  }
  const byCount = ([a, n], [b, m]) => m - n || (a < b ? -1 : 1);
  const total = (values) => [...values.values()].reduce((sum, n) => sum + n, 0);
  return [...fields].sort(([, a], [, b]) => total(b) - total(a)).slice(0, FIELDS_MAX).map(([field, values]) => ({
    field: cut(field), distinct: values.size, values: [...values].sort(byCount).slice(0, VALUES_MAX).map(([value, count]) => ({ value, count })),
  }));
}

// --- the files -----------------------------------------------------------------------------------

// The real path of a file the repository names, or a refusal. Each part of the path is looked at, so
// that a link out of the clone is refused also when the path leads back into it.
async function insideClone(clone, file) {
  if (path.win32.isAbsolute(file) || path.posix.isAbsolute(file) || /^[a-z]:/i.test(file)) throw new Refused("is an absolute path");
  const parts = [];
  for (const part of file.replaceAll("\\", "/").split("/").filter((p) => p && p !== ".")) {
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) throw new Refused("leaves the clone");
  }
  const root = await fs.realpath(clone);
  let real = root;
  for (const part of parts) {
    real = await fs.realpath(path.join(real, part));
    const from = path.relative(root, real);
    if (from === ".." || from.startsWith(`..${path.sep}`) || path.isAbsolute(from)) throw new Refused("passes through a link out of the clone");
  }
  return real;
}

// The newest BYTES_MAX of a file, whether that is only its end, and the day it was last written.
async function newestOf(file) {
  if (!(await fs.stat(file)).isFile()) throw new Refused("is no file");
  const handle = await fs.open(file, "r");
  try {
    const { size, mtime } = await handle.stat();
    const length = Math.min(size, BYTES_MAX);
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, size - length);
    return { text: buffer.toString("utf8", 0, bytesRead).replace(/^\uFEFF/, ""), partial: size > length, changed: mtime.toISOString().slice(0, 10) };
  } finally {
    await handle.close();
  }
}

// `work`'s answer, or null with the reason named as a problem. `absent` is answered for a file that is not there.
async function named(problems, what, work, absent) {
  try {
    return await work();
  } catch (e) {
    // Only a refusal and a file's own error are expected; anything else is a bug.
    if (!(e instanceof Refused) && !e.code) throw e;
    if (e.code === "ENOENT" && absent !== undefined) return absent;
    problems.push({ tool: DECLARATION, problem: `${what} ${e instanceof Refused ? e.message : `cannot be read (${e.code})`}` });
    return null;
  }
}

async function declared(clone) {
  const { text } = await newestOf(await insideClone(clone, DECLARATION));
  const held = parsed(text);
  if (held?.version !== VERSION || !Array.isArray(held.sources)) throw new Refused(`does not hold { "version": ${VERSION}, "sources": [ … ] }`);
  if (held.sources.length > SOURCES_MAX) throw new Refused(`names more than ${SOURCES_MAX} sources`);
  return held.sources;
}

// What the files of the clone's .devbook/scout.json hold: [{ id, question, file, changed, rows, fields }],
// empty without that file, null when it cannot be used. A source that cannot is named in `problems`.
export async function readRepositoryData(clone, problems) {
  const sources = await named(problems, "the file", () => declared(clone), []);
  const ids = new Set();
  const read = [];
  for (const source of sources ?? []) {
    const { id, file, question } = source ?? {};
    const one = await named(problems, `source ${quoted(id)}, file ${quoted(file)},`, async () => {
      if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || ids.has(id)) throw new Refused("needs an id of its own, in lower case");
      ids.add(id);
      if (typeof question !== "string" || !question.trim()) throw new Refused("needs a question");
      if (typeof file !== "string" || !/\.jsonl?$/i.test(file) || file.includes("\0")) throw new Refused("is no .json or .jsonl file");
      const { text, partial, changed } = await newestOf(await insideClone(clone, file));
      const rows = rowsFrom(text, { lines: /\.jsonl$/i.test(file), partial });
      if (!rows) throw new Refused("holds no row that can be read");
      return { id, question: short(question), file: short(file), changed, rows: rows.length, fields: countsFrom(rows) };
    });
    if (one) read.push(one);
  }
  return sources && read;
}
