// node --test open-in-editor.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { editorCommand } from "./open-in-editor.mjs";

const windows = (files, env = {}) => ({ platform: "win32", env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local", ProgramFiles: "C:\\Program Files", SystemRoot: "C:\\Windows", ...env }, isFile: (p) => files.includes(p) });
const USER = "C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe";

test("VS Code itself is started, never code.cmd, so no shell reads the path", () => {
  assert.deepEqual(editorCommand(windows([USER]), "D:/w/R&D %PATH%/a.ps1"), { command: USER, args: ["D:\\w\\R&D %PATH%\\a.ps1"] });
  const all = "C:\\Program Files\\Microsoft VS Code\\Code.exe";
  assert.equal(editorCommand(windows([all]), "D:/w/a.js").command, all);
});

test("a line is gone to", () => {
  assert.deepEqual(editorCommand(windows([USER]), "D:/w/a.js", 42).args, ["--goto", "D:\\w\\a.js:42"]);
});

test("a VS Code installed elsewhere is found by its bin folder on the PATH", () => {
  const files = ["E:\\Tools\\VSCode\\bin\\code.cmd", "E:\\Tools\\VSCode\\Code.exe"];
  assert.equal(editorCommand(windows(files, { Path: "C:\\Windows;E:\\Tools\\VSCode\\bin" }), "D:/w/a.js").command, "E:\\Tools\\VSCode\\Code.exe");
});

test("without VS Code the file is shown in Explorer, not opened", () => {
  assert.deepEqual(editorCommand(windows([]), "D:/w/a, b.cmd", 3), { command: "C:\\Windows\\explorer.exe", args: ['/select,"D:\\w\\a, b.cmd"'], verbatim: true });
});

test("a Mac and Linux use code from the PATH, else show the file's folder", () => {
  const host = (platform, files) => ({ platform, env: { PATH: "/usr/bin:/opt/bin" }, isFile: (p) => files.includes(p) });
  assert.deepEqual(editorCommand(host("linux", ["/opt/bin/code"]), "/w/a.sh", 7), { command: "/opt/bin/code", args: ["--goto", "/w/a.sh:7"] });
  assert.deepEqual(editorCommand(host("darwin", []), "/w/a.sh"), { command: "open", args: ["-R", "/w/a.sh"] });
  assert.deepEqual(editorCommand(host("linux", []), "/w/a.sh"), { command: "xdg-open", args: ["/w"] });
});

test("a workspace file, which VS Code would load rather than show, is shown in its folder", () => {
  for (const name of ["a.code-workspace", "a.CODE-WORKSPACE"]) {
    assert.equal(editorCommand(windows([USER]), `D:/w/${name}`).command, "C:\\Windows\\explorer.exe", name);
  }
});

test("a PATH entry relative to the working folder is passed over", () => {
  assert.equal(editorCommand(windows(["code.cmd", "Code.exe", "bin\\code.cmd"], { PATH: ".;bin;" }), "D:/w/a.js").command, "C:\\Windows\\explorer.exe");
});
