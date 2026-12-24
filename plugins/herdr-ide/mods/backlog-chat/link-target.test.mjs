// node --test link-target.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkTarget } from "./link-target.js";

const win = { folder: "D:\\work\\app", home: "C:\\Users\\me", windows: true };
const posix = { folder: "/home/me/app", home: "/home/me", windows: false };

test("a file: link to a screenshot opens as an image", () => {
  assert.deepEqual(linkTarget("file:///D:/worktrees/x/.evidence/verify/01-tab.png", win), { kind: "image", path: "D:/worktrees/x/.evidence/verify/01-tab.png" });
  assert.deepEqual(linkTarget("file:///home/me/shots/a.webp", posix), { kind: "image", path: "/home/me/shots/a.webp" });
  assert.deepEqual(linkTarget("file://localhost/D:/x/a.png", win), { kind: "image", path: "D:/x/a.png" });
});

test("a path opens as the file it names, either slash, escaped or not", () => {
  assert.deepEqual(linkTarget("D:/shots/a.PNG", win), { kind: "image", path: "D:/shots/a.PNG" });
  assert.deepEqual(linkTarget("D:\\shots\\a.png", win), { kind: "image", path: "D:/shots/a.png" });
  assert.deepEqual(linkTarget("file:///D:/my%20shots/a.png", win), { kind: "image", path: "D:/my shots/a.png" });
  assert.deepEqual(linkTarget("/d/shots/a.png", win), { kind: "image", path: "D:/shots/a.png" });
  // An escaped drive colon, and a drive after two slashes or one.
  assert.deepEqual(linkTarget("file:///D%3A/shots/a.png", win), { kind: "image", path: "D:/shots/a.png" });
  assert.deepEqual(linkTarget("file://D:/shots/a.png", win), { kind: "image", path: "D:/shots/a.png" });
  assert.deepEqual(linkTarget("/D:/shots/a.png", win), { kind: "image", path: "D:/shots/a.png" });
  // A name that is no valid escape stays as written.
  assert.deepEqual(linkTarget("D:/shots/100%.png", win), { kind: "image", path: "D:/shots/100%.png" });
});

test("a relative path is taken from the folder Claude worked in", () => {
  assert.deepEqual(linkTarget("docs/./notes.md", win), { kind: "file", path: "D:/work/app/docs/notes.md" });
  assert.deepEqual(linkTarget("../b/shot.png", posix), { kind: "image", path: "/home/me/b/shot.png" });
  assert.deepEqual(linkTarget("a.png", { folder: "/d/work/app", windows: true }), { kind: "image", path: "D:/work/app/a.png" });
  assert.equal(linkTarget("docs/notes.md", { folder: null, windows: true }), null);
});

test("~ is the person's home folder", () => {
  assert.deepEqual(linkTarget("~/notes.md", win), { kind: "file", path: "C:/Users/me/notes.md" });
  assert.deepEqual(linkTarget("~/a.png", posix), { kind: "image", path: "/home/me/a.png" });
});

test("a line after the path is told apart from it, a heading left off", () => {
  assert.deepEqual(linkTarget("src/main.js:42", win), { kind: "file", path: "D:/work/app/src/main.js", line: 42 });
  assert.deepEqual(linkTarget("D:/a/main.js:42:7", win), { kind: "file", path: "D:/a/main.js", line: 42 });
  assert.deepEqual(linkTarget("docs/a.md:42-50", win), { kind: "file", path: "D:/work/app/docs/a.md", line: 42 });
  assert.deepEqual(linkTarget("src/main.js#L42-L50", win), { kind: "file", path: "D:/work/app/src/main.js", line: 42 });
  assert.deepEqual(linkTarget("docs/notes.md#a-heading", win), { kind: "file", path: "D:/work/app/docs/notes.md" });
});

test("a web link stays a web link", () => {
  assert.deepEqual(linkTarget("https://example.com/x.png#a", win), { kind: "web", url: "https://example.com/x.png#a" });
  assert.deepEqual(linkTarget("HTTP://localhost:5001/", win), { kind: "web", url: "HTTP://localhost:5001/" });
});

test("another computer's file, another scheme and no path at all open nothing", () => {
  for (const url of ["file://server/share/a.png", "//server/share/a.png", "\\\\server\\share\\a.png", "file:////server/share/a.png", "/%5Cserver/share/a.png", "%2F%2Fserver/a.png",
    "javascript:alert(1)", "ms-settings:display", "mailto:a@example.com", "D:/a%00.png", "#heading", "", null]) {
    assert.equal(linkTarget(url, win), null, String(url));
  }
});
