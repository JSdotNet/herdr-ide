// The usage data a repository names in its .devbook/scout.json: which files are read, which are refused,
// and what is passed on.
//   node --test plugins/herdr-ide/tests/scout-data.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { BYTES_MAX, FIELDS_MAX, SOURCES_MAX, VALUES_MAX, countsFrom, readRepositoryData, rowsFrom } from "../skills/scout/assets/repository-data.mjs";

const source = (file, over = {}) => ({ id: "exports", file, question: "Which export formats are used?", ...over });
const lines = (...rows) => rows.map((r) => JSON.stringify(r)).join("\n");

// A clone with `files`, beside a folder `outside` that holds usage.jsonl. `declared` is what
// .devbook/scout.json holds, `link` makes links before the read.
async function read({ files = {}, declared, link = () => {} }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scout-data-"));
  try {
    const put = (file, text) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), text);
    };
    put("clone/README.md", "");
    put("outside/usage.jsonl", lines({ secret: "yes" }));
    put("outside/scout.json", JSON.stringify({ version: 1, sources: [] }));
    for (const [file, text] of Object.entries(files)) put(`clone/${file}`, text);
    if (declared !== undefined) put("clone/.devbook/scout.json", typeof declared === "string" ? declared : JSON.stringify(declared));
    link(root);
    const problems = [];
    const data = await readRepositoryData(path.join(root, "clone"), problems);
    return { data, problems: problems.map((p) => p.problem), tools: problems.map((p) => p.tool) };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const one = (file, more = {}) => read({ declared: { version: 1, sources: [source(file)] }, ...more });
// A junction needs no rights on Windows, and is a link to a folder elsewhere.
const linkFolder = (target, at) => fs.symlinkSync(target, at, "junction");

test("a source is read as counts per field value, with its question", async () => {
  const { data, problems } = await one("logs/usage.jsonl", { files: { "logs/usage.jsonl": lines({ format: "pdf", ok: true }, { format: "csv", ok: true }, { format: "pdf", ok: false }) } });
  assert.deepEqual(problems, []);
  assert.match(data[0].changed, /^\d{4}-\d{2}-\d{2}$/);
  const { changed, ...rest } = data[0];
  assert.deepEqual(rest, {
    id: "exports", question: "Which export formats are used?", file: "logs/usage.jsonl", rows: 3,
    fields: [
      { field: "format", distinct: 2, values: [{ value: "pdf", count: 2 }, { value: "csv", count: 1 }] },
      { field: "ok", distinct: 2, values: [{ value: "true", count: 2 }, { value: "false", count: 1 }] },
    ],
  });
});

test("without the file there is no data and no problem", async () => {
  assert.deepEqual(await read({}), { data: [], problems: [], tools: [] });
});

test("an absolute path is refused and named, in the form of any system", async () => {
  for (const file of ["/etc/usage.json", "C:\\data\\usage.json", "C:/data/usage.json", "C:usage.json", "\\\\server\\share\\usage.json", "//server/share/usage.json", "\\usage.json"]) {
    const { data, problems, tools } = await one(file);
    assert.deepEqual([data, tools], [[], [".devbook/scout.json"]], file);
    assert.match(problems[0], /source "exports".*is an absolute path/, file);
  }
});

test("a path that leaves the clone is refused and named", async () => {
  for (const file of ["../outside/usage.jsonl", "logs/../../outside/usage.jsonl", "..\\outside\\usage.jsonl", "../clone/usage.jsonl"]) {
    const { data, problems } = await one(file, { files: { "usage.jsonl": lines({ a: 1 }) } });
    assert.deepEqual(data, [], file);
    assert.match(problems[0], /leaves the clone/, file);
  }
});

test("a path through a link out of the clone is refused and named, also when it leads back in", async () => {
  const link = (root) => {
    linkFolder(path.join(root, "outside"), path.join(root, "clone", "logs"));
    linkFolder(path.join(root, "clone"), path.join(root, "outside", "back"));
    linkFolder(root, path.join(root, "clone", "up"));
  };
  for (const file of ["logs/usage.jsonl", "logs/back/usage.jsonl", "up/clone/usage.jsonl"]) {
    const { data, problems } = await one(file, { link, files: { "usage.jsonl": lines({ a: 1 }) } });
    assert.deepEqual(data, [], file);
    assert.match(problems[0], /passes through a link out of the clone/, file);
  }
});

test("a link that stays inside the clone is read", async () => {
  const { data } = await one("now/usage.jsonl", { files: { "logs/usage.jsonl": lines({ a: 1 }) }, link: (root) => linkFolder(path.join(root, "clone", "logs"), path.join(root, "clone", "now")) });
  assert.equal(data[0].rows, 1);
});

test(".devbook/scout.json behind a link out of the clone is refused too", async () => {
  const { data, problems } = await read({ link: (root) => linkFolder(path.join(root, "outside"), path.join(root, "clone", ".devbook")) });
  assert.equal(data, null);
  assert.match(problems[0], /the file passes through a link/);
});

test("one refused source leaves the others, and a command in the file is no part of it", async () => {
  const files = { "a.json": JSON.stringify([{ a: 1 }]), "bad.json": "{", "dir.json/x": "" };
  const sources = [
    source("a.json", { command: "calc" }), source("a.json"), source("a.json", { id: "Up" }), source("a.json", { id: "b", question: " " }), source("a.txt", { id: "c" }), source(7, { id: "d" }), null,
    source("gone.json", { id: "e" }), source("bad.json", { id: "f" }), source("dir.json", { id: "g" }),
  ];
  const { data, problems } = await read({ files, declared: { version: 1, sources } });
  assert.deepEqual(data.map((s) => [s.id, Object.keys(s)]), [["exports", ["id", "question", "file", "changed", "rows", "fields"]]]);
  const why = [/id of its own/, /id of its own/, /needs a question/, /no \.json or \.jsonl/, /no \.json or \.jsonl/, /id of its own/, /cannot be read \(ENOENT\)/, /no row/, /is no file/];
  assert.equal(problems.length, why.length);
  why.forEach((expected, i) => assert.match(problems[i], expected));
});

test("a declaration of another form or version is named and gives null", async () => {
  for (const declared of ["{", "[]", { version: 2, sources: [] }, { version: 1 }, { version: 1, sources: Array(SOURCES_MAX + 1).fill(source("a.json")) }]) {
    const { data, problems } = await read({ declared });
    assert.deepEqual([data, problems.length], [null, 1], JSON.stringify(declared));
  }
});

test("only the newest 1 MB is read, from the first whole row", async () => {
  const row = (n) => ({ n, age: n < 20_000 ? "old" : "new", pad: "x".repeat(60), list: [{ a: 1 }, { b: 2 }] });
  const rows = Array.from({ length: 30_000 }, (_, n) => row(n));
  for (const [file, text] of [["u.jsonl", lines(...rows)], ["u.json", JSON.stringify(rows)], ["u.json", JSON.stringify(rows, null, 1)]]) {
    assert.ok(text.length > 2 * BYTES_MAX);
    const { data, problems } = await one(file, { files: { [file]: text } });
    assert.deepEqual(problems, []);
    const size = file === "u.jsonl" ? lines(rows.at(-1)).length + 1 : null;
    if (size) assert.equal(data[0].rows, Math.floor(BYTES_MAX / size));
    assert.ok(data[0].rows > 1000 && data[0].rows < 15_000, String(data[0].rows));
  }
});

test("a large .json that is one object cannot be cut, and says so in good time", async () => {
  const { data, problems } = await one("u.json", { files: { "u.json": JSON.stringify({ all: Array.from({ length: 200_000 }, () => ({ a: 1 })) }) } });
  assert.deepEqual(data, []);
  assert.match(problems[0], /no row/);
});

test("a field has at most 20 values, the most frequent, and says how many there are", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ v: `v${String(i).padStart(2, "0")}` }));
  const [{ distinct, values }] = countsFrom([...rows, { v: "v49" }]);
  assert.equal(VALUES_MAX, 20);
  assert.deepEqual([distinct, values.length, values[0]], [50, 20, { value: "v49", count: 2 }]);
});

test("the fields are limited, a long value is cut, and nested values are left out", () => {
  const wide = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`f${i}`, i]));
  assert.equal(countsFrom([wide]).length, FIELDS_MAX);
  assert.deepEqual(countsFrom([{ a: { b: 1 }, c: [1], d: null, e: "x".repeat(200) }]).map((f) => [f.field, f.values[0].value.length]), [["d", 4], ["e", 80]]);
});

test("a source with anything but text as its id or file is named, and stops nothing", async () => {
  const odd = { toString: 1 };
  const { data, problems } = await read({ files: { "a.json": '{"a":1}' }, declared: { version: 1, sources: [source(odd), source("a.json", { id: odd }), source("a.json", { id: "b" })] } });
  assert.deepEqual([data.length, problems.length], [1, 2]);
});

test("a file with content but no row is named, and an empty one is no problem", async () => {
  for (const [file, text] of [["u.jsonl", "[\n1\n]"], ["u.jsonl", "nothing"], ["u.json", "[1]"], ["u.json", "7"]]) {
    const { data, problems } = await one(file, { files: { [file]: text } });
    assert.deepEqual(data, []);
    assert.match(problems[0], /holds no row/);
  }
  for (const [file, text] of [["u.jsonl", "\n"], ["u.json", "[]"]]) assert.equal((await one(file, { files: { [file]: text } })).data[0].rows, 0);
});

test("a lone object is one row, and a line that is no object none", () => {
  assert.deepEqual(rowsFrom('{"a":1}', { lines: false }), [{ a: 1 }]);
  assert.deepEqual(rowsFrom('{"a":1}\n\n7\nnot json\r\n{"a":2}\r\n', { lines: true }), [{ a: 1 }, { a: 2 }]);
});
