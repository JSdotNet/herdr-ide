// node --test image-view.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PENS, beginStroke, clearStrokes, copyFolderName, endStroke, extendStroke, fitSize, fromHex, hostPath, imagePathsIn,
  imagePathsOfTool, imageSize, noStrokes, shownStrokes, staleCopies, toImage, toView, undoStroke,
} from "./image-view.js";

test("a message's [Image: …] lines name their images, spaces in the path and all", () => {
  const text = "Look at this\n[Image: C:\\Users\\me\\AppData\\Local\\Temp\\backlog-herdr\\t1\\paste-1.png]\n[Image: D:/my shots/a b.JPG]\n[File: C:/notes.md]";
  assert.deepEqual(imagePathsIn(text), ["C:\\Users\\me\\AppData\\Local\\Temp\\backlog-herdr\\t1\\paste-1.png", "D:/my shots/a b.JPG"]);
  // A dev container's copy is a POSIX path.
  assert.deepEqual(imagePathsIn("[Image: /tmp/herdr-u1-paste-1.png]"), ["/tmp/herdr-u1-paste-1.png"]);
  // Not a path: a relative name, another kind of file.
  assert.deepEqual(imagePathsIn("[Image: shot.png]\n[Image: C:/x.txt]"), []);
});

test("free text names absolute image paths of either kind, each once", () => {
  const text = "Saved C:\\evidence\\verify\\home.png and /home/me/shots/a.webp; again c:/evidence/verify/HOME.png.";
  assert.deepEqual(imagePathsIn(text), ["C:\\evidence\\verify\\home.png", "/home/me/shots/a.webp"]);
  // Quoted, in brackets, or ending a sentence.
  assert.deepEqual(imagePathsIn(`"D:/a/b.jpeg" (E:\\c.gif) see /x/y.bmp.`), ["D:/a/b.jpeg", "E:\\c.gif", "/x/y.bmp"]);
});

test("free text leaves out what is no absolute image path", () => {
  assert.deepEqual(imagePathsIn("docs/shot.png ./a.png https://example.com/x.png C:/a/b.pngx /a/b.png.txt"), []);
  assert.deepEqual(imagePathsIn(""), []);
  assert.deepEqual(imagePathsIn(null), []);
});

test("a tool call names the image it read, wrote or printed", () => {
  assert.deepEqual(imagePathsOfTool({ name: "Read", input: { file_path: "C:\\a\\shot.png" }, result: "(image)" }), ["C:\\a\\shot.png"]);
  assert.deepEqual(imagePathsOfTool({ name: "Bash", input: { command: "playwright screenshot --path D:/run/verify/home.png" }, result: "Wrote D:/run/verify/home.png\nand /tmp/x/side.jpg" }),
    ["D:/run/verify/home.png", "/tmp/x/side.jpg"]);
  // A file that is no image, a relative path, no input at all.
  assert.deepEqual(imagePathsOfTool({ name: "Read", input: { file_path: "C:/a/notes.md" } }), []);
  assert.deepEqual(imagePathsOfTool({ name: "Read", input: { file_path: "shot.png" } }), []);
  assert.deepEqual(imagePathsOfTool({ name: "Glob" }), []);
  assert.deepEqual(imagePathsOfTool(null), []);
});

test("on Windows a Git Bash path opens as the drive's", () => {
  assert.equal(hostPath("/c/Users/me/x.png", true), "C:/Users/me/x.png");
  assert.equal(hostPath("/tmp/x.png", true), "/tmp/x.png");
  assert.equal(hostPath("/c/Users/me/x.png", false), "/c/Users/me/x.png");
});

test("an image fits its box, its aspect kept, never past 100 %", () => {
  assert.deepEqual(fitSize({ width: 2000, height: 1000 }, { w: 1000, h: 800 }), { w: 1000, h: 500, scale: 0.5 });
  assert.deepEqual(fitSize({ width: 1000, height: 2000 }, { w: 1000, h: 500 }), { w: 250, h: 500, scale: 0.25 });
  // A small image keeps its own size.
  assert.deepEqual(fitSize({ width: 200, height: 100 }, { w: 1000, h: 800 }), { w: 200, h: 100, scale: 1 });
  // Nothing to fit yet.
  assert.deepEqual(fitSize(null, { w: 10, h: 10 }), { w: 0, h: 0, scale: 0 });
  assert.deepEqual(fitSize({ width: 10, height: 10 }, null), { w: 0, h: 0, scale: 0 });
});

test("a pointer in the view maps to image pixels and back, kept on the image", () => {
  const image = { width: 2000, height: 1000 };
  assert.deepEqual(toImage({ x: 100, y: 50 }, 0.5, image), { x: 200, y: 100 });
  assert.deepEqual(toImage({ x: -5, y: 900 }, 0.5, image), { x: 0, y: 1000 });
  assert.equal(toImage(null, 0.5, image), null);
  assert.equal(toImage({ x: 1, y: 1 }, 0, image), null);
  assert.deepEqual(toView({ x: 200, y: 100 }, 0.5), { x: 100, y: 50 });
});

test("strokes: drawn, thinned, ended, undone and cleared", () => {
  const pen = { color: PENS[0].color, width: 8 };
  let s = beginStroke(noStrokes(), { x: 1, y: 1 }, pen);
  s = extendStroke(s, { x: 2, y: 1 }, 3); // too close: skipped
  s = extendStroke(s, { x: 10, y: 1 }, 3);
  assert.deepEqual(shownStrokes(s), [{ color: "#ff3b30", width: 8, points: [[1, 1], [10, 1]] }]);
  s = endStroke(s);
  assert.equal(s.drawing, null);
  s = endStroke(beginStroke(s, { x: 5, y: 5 }, { color: PENS[3].color, width: 8 }));
  assert.equal(s.strokes.length, 2);
  s = undoStroke(s);
  assert.deepEqual(s.strokes.map((x) => x.color), ["#ff3b30"]);
  assert.deepEqual(clearStrokes(), noStrokes());
  // Nothing drawing: extend and end change nothing.
  assert.equal(extendStroke(s, { x: 1, y: 1 }), s);
  assert.equal(endStroke(s), s);
});

test("the pens are red first, then yellow, green and blue", () => {
  assert.deepEqual(PENS.map((p) => p.id), ["red", "yellow", "green", "blue"]);
});

test("an image's size comes from its first bytes", () => {
  const png = fromHex("89504e470d0a1a0a0000000d49484452" + "00000500" + "000002d0" + "0806000000");
  assert.deepEqual(imageSize(png), { width: 1280, height: 720 });
  const gif = fromHex("474946383961" + "4000" + "2000" + "0000");
  assert.deepEqual(imageSize(gif), { width: 64, height: 32 });
  const jpeg = fromHex("ffd8" + "ffe00010" + "4a46494600010100000100010000" + "ffc00011" + "08" + "0064" + "00c8" + "03012200021101031101");
  assert.deepEqual(imageSize(jpeg), { width: 200, height: 100 });
  // BMP, top-down (negative height).
  const bmp = new Uint8Array(30);
  bmp.set([0x42, 0x4d]);
  new DataView(bmp.buffer).setInt32(14, 40, true);
  new DataView(bmp.buffer).setInt32(18, 300, true);
  new DataView(bmp.buffer).setInt32(22, -150, true);
  assert.deepEqual(imageSize(bmp), { width: 300, height: 150 });
  assert.equal(imageSize(fromHex("00112233445566778899")), null);
  assert.equal(imageSize(null), null);
});

test("a viewer's copies are swept once older than the cut-off, never another's", () => {
  const now = 1_800_000_000_000;
  const old = copyFolderName(now - 2 * 3_600_000, 1);
  const young = copyFolderName(now - 60_000, 2);
  assert.deepEqual(staleCopies([old, young, "other", "view-zz"], now, 3_600_000), [old]);
  assert.deepEqual(staleCopies(null, now, 1), []);
});
