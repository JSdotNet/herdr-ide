// node --test attachments.test.mjs
// attachments.js is copied byte for byte into backlog-chat (tests/shared-copies.test.mjs), so this
// one test file holds both mods' copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ROOT_FOLDER, attachmentLine, attachmentsFrom, clipboardResult, clipboardScript, composeMessage, containerTarget,
  dockerCopyArgs, folderName, isImagePath, nameOf, psQuote, sweep, withAttachments, withoutAttachment,
  ANNOTATED, annotatedFor, annotatedStem, annotateScript, viewerRequestId, withReplacedAttachment,
} from "./attachments.js";

test("an image is told by its extension, any case; anything else is a file", () => {
  for (const p of ["C:/a/shot.png", "C:\\a\\b.JPG", "/x/y.jpeg", "D:/g.gif", "D:/w.webp", "D:/b.bmp"]) assert.equal(isImagePath(p), true, p);
  for (const p of ["C:/a/notes.md", "C:/a/png", "C:/a/x.png.txt", "", null]) assert.equal(isImagePath(p), false, String(p));
});

test("a path's name is its last part, either slash", () => {
  assert.equal(nameOf("C:\\Users\\me\\shot.png"), "shot.png");
  assert.equal(nameOf("/tmp/x/y.txt"), "y.txt");
  assert.equal(nameOf("D:/folder/"), "folder");
});

test("paths become classified attachments; blanks and paths with control characters are left out", () => {
  const list = attachmentsFrom(["C:\\a\\shot.png", "  ", "D:/b/spec.md", "C:/bad\nname.txt", null]);
  assert.deepEqual(list, [
    { path: "C:\\a\\shot.png", name: "shot.png", kind: "image", saved: false },
    { path: "D:/b/spec.md", name: "spec.md", kind: "file", saved: false },
  ]);
  assert.equal(attachmentsFrom(["C:/t/paste-1.png"], { saved: true })[0].saved, true);
});

test("adding keeps the first of each path once, case and slashes aside on Windows", () => {
  const first = attachmentsFrom(["C:\\a\\shot.png"]);
  const next = withAttachments(first, attachmentsFrom(["c:/A/shot.png", "D:/b.md", "D:/b.md"]));
  assert.deepEqual(next.map((a) => a.path), ["C:\\a\\shot.png", "D:/b.md"]);
  // Elsewhere case matters.
  const posix = withAttachments(attachmentsFrom(["/a/X.png"]), attachmentsFrom(["/a/x.png"]), { windows: false });
  assert.equal(posix.length, 2);
  assert.deepEqual(withAttachments(null, null), []);
});

test("removing drops that path, however it is spelled on Windows", () => {
  const list = attachmentsFrom(["C:\\a\\shot.png", "D:/b.md"]);
  assert.deepEqual(withoutAttachment(list, "c:/a/SHOT.png").map((a) => a.path), ["D:/b.md"]);
  assert.equal(withoutAttachment(list, "c:/a/SHOT.png", { windows: false }).length, 2);
});

test("an attachment reads as [Image: …] or [File: …]", () => {
  assert.equal(attachmentLine({ kind: "image", path: "C:/a.png" }), "[Image: C:/a.png]");
  assert.equal(attachmentLine({ kind: "file", path: "C:/a.md" }), "[File: C:/a.md]");
  // In a container, its path there.
  assert.equal(attachmentLine({ kind: "image", path: "C:/a.png", target: "/tmp/x.png" }), "[Image: /tmp/x.png]");
});

test("the message: the text, then each attachment on a line of its own", () => {
  const list = attachmentsFrom(["C:\\a\\shot.png", "D:/b/spec.md"]);
  assert.equal(composeMessage("  Look at these\nplease ", list), "Look at these\nplease\n[Image: C:\\a\\shot.png]\n[File: D:/b/spec.md]");
  assert.equal(composeMessage("", list), "[Image: C:\\a\\shot.png]\n[File: D:/b/spec.md]");
  assert.equal(composeMessage("just text", []), "just text");
  assert.equal(composeMessage("   ", null), "");
});

test("a PowerShell literal doubles every kind of single quote and refuses control characters", () => {
  assert.equal(psQuote("C:/it's"), "'C:/it''s'");
  // PowerShell takes the curly quotes for ' too: a name with one must not end the literal.
  assert.equal(psQuote("a\u2019b"), "'a\u2019\u2019b'");
  assert.equal(psQuote("$(Remove-Item x)"), "'$(Remove-Item x)'");
  assert.throws(() => psQuote("a\nb"), /control/);
});

test("a folder name keeps letters, digits, dot, dash and underscore; nothing else", () => {
  assert.equal(folderName("2f6c-4e"), "2f6c-4e");
  assert.equal(folderName("tab:1/../x"), "tab_1_.._x");
  assert.throws(() => folderName(""), /folder/);
  assert.throws(() => folderName(".."), /folder/);
});

test("the clipboard script saves an image under %TEMP%\\backlog-herdr\\<folder> and lists copied files", () => {
  const script = clipboardScript("tab-7");
  assert.match(script, /GetFileDropList\(\)/);
  assert.match(script, /GetImage\(\)/);
  assert.ok(script.includes(`Join-Path $env:TEMP '${ROOT_FOLDER}\\tab-7'`));
  assert.match(script, /paste-\$n\.png/);
  assert.match(script, /exit 3/);
  // The folder is a folder name, never a command.
  assert.ok(clipboardScript("x'; Remove-Item C:\\ #").includes("'backlog-herdr\\x___Remove-Item_C____'"));
});

test("the clipboard's answer: the saved image, or the copied files", () => {
  assert.deepEqual(clipboardResult("image\tC:\\T\\backlog-herdr\\t1\\paste-2.png\r\n"), { image: "C:\\T\\backlog-herdr\\t1\\paste-2.png", files: [] });
  assert.deepEqual(clipboardResult("file\tC:\\a b\\x.md\r\nfile\tD:\\y.png\r\nnoise\r\n"), { image: null, files: ["C:\\a b\\x.md", "D:\\y.png"] });
  assert.deepEqual(clipboardResult(""), { image: null, files: [] });
  assert.deepEqual(clipboardResult(null), { image: null, files: [] });
});

test("a container copy: under /tmp, its name kept safe, docker cp without a shell", () => {
  assert.equal(containerTarget("C:\\a\\my shot (1).png", "u1"), "/tmp/herdr-u1-my_shot__1_.png");
  assert.equal(containerTarget("D:/x/$(rm).md", "u2"), "/tmp/herdr-u2-__rm_.md");
  assert.deepEqual(dockerCopyArgs("C:\\a\\x.png", "devbox", "/tmp/herdr-u1-x.png"), ["cp", "C:\\a\\x.png", "devbox:/tmp/herdr-u1-x.png"]);
  assert.throws(() => dockerCopyArgs("C:/x", "", "/tmp/y"), /container/);
  assert.throws(() => dockerCopyArgs("-x", "box", "/tmp/y"), /path/);
});

test("the sweep removes a folder only once it was stale twice", () => {
  const first = sweep(["t1", "t2", "gone"], new Set(["t1", "t2"]), []);
  assert.deepEqual(first, { remove: [], suspects: ["gone"] });
  const second = sweep(["t1", "gone", "new-stale"], new Set(["t1"]), first.suspects);
  assert.deepEqual(second, { remove: ["gone"], suspects: ["new-stale"] });
  // A folder kept again is no longer suspected.
  assert.deepEqual(sweep(["gone"], new Set(["gone"]), ["gone"]), { remove: [], suspects: [] });
});

test("an annotated copy takes its image's place; added at the end once the image is gone", () => {
  const list = attachmentsFrom(["C:\\t\\paste-1.png", "D:/b.md"], { saved: true });
  const copy = attachmentsFrom(["C:\\t\\paste-1-annotated.png"], { saved: true })[0];
  assert.deepEqual(withReplacedAttachment(list, "c:/T/paste-1.png", copy).map((a) => a.path), ["C:\\t\\paste-1-annotated.png", "D:/b.md"]);
  assert.deepEqual(withReplacedAttachment(list, "C:/gone.png", copy).map((a) => a.path), ["C:\\t\\paste-1.png", "D:/b.md", "C:\\t\\paste-1-annotated.png"]);
  // Already there: once.
  assert.equal(withReplacedAttachment([...list, copy], "C:\\t\\paste-1.png", copy).length, 2);
  assert.deepEqual(withReplacedAttachment(null, "C:/x.png", copy), [copy]);
});

test("the viewer's answer is taken only by the view that opened it", () => {
  const pending = new Set(["r1"]);
  const answer = { id: "r1", from: "C:/a.png", to: "C:/t/a-annotated.png" };
  assert.equal(annotatedFor(answer, pending), answer);
  assert.equal(annotatedFor({ ...answer, id: "r2" }, pending), null);
  assert.equal(annotatedFor({ ...answer, to: "" }, pending), null);
  assert.equal(annotatedFor({ ...answer, to: "C:/a\nb.png" }, pending), null);
  assert.equal(annotatedFor(null, pending), null);
  assert.equal(ANNOTATED, "backlog-chat.annotated");
  assert.notEqual(viewerRequestId(1, 0.1), viewerRequestId(1, 0.2));
});

test("an annotated copy is named after its image, an earlier annotation's suffix dropped", () => {
  assert.equal(annotatedStem("C:\\t\\paste-1.png"), "paste-1");
  assert.equal(annotatedStem("C:/t/paste-1-annotated-3.png"), "paste-1");
  assert.equal(annotatedStem("D:/my shot (2).JPG"), "my_shot__2_");
  assert.equal(annotatedStem("C:/t/.png"), "image");
});

test("the annotate script burns numbers-only strokes into the next free <stem>-annotated[-n].png", () => {
  const script = annotateScript({
    source: "C:\\Users\\me\\it's\\paste-1.png", folder: "tab-7",
    strokes: [{ color: "#ff3b30", width: 8, points: [[1, 2], [30.25, 40.04]] }, { color: "#0a84ff", width: 6, points: [[5, 5]] }],
  });
  assert.ok(script.includes(`Join-Path $env:TEMP '${ROOT_FOLDER}\\tab-7'`));
  assert.ok(script.includes("[Drawing.Image]::FromFile('C:\\Users\\me\\it''s\\paste-1.png')"));
  assert.ok(script.includes("'paste-1-annotated.png'"));
  assert.ok(script.includes("Test-Path -LiteralPath $p"));
  assert.ok(script.includes("Stroke '#ff3b30' 8 @(1,2,30.3,40)"));
  assert.ok(script.includes("Stroke '#0a84ff' 6 @(5,5)"));
  assert.match(script, /ImageFormat\]::Png/);
  assert.match(script, /"image`t\$p"/);
  // The folder is a folder name, never a command.
  assert.ok(annotateScript({ source: "C:/a.png", folder: "x'; rm", strokes: [{ color: "#000000", width: 1, points: [[0, 0]] }] }).includes("'backlog-herdr\\x___rm'"));
});

test("the annotate script refuses what is no stroke, colour or image", () => {
  const ok = { color: "#ff0000", width: 4, points: [[1, 1]] };
  assert.throws(() => annotateScript({ source: "C:/a.png", folder: "t", strokes: [] }), /Nothing drawn/);
  assert.throws(() => annotateScript({ source: "C:/a.png", folder: "t", strokes: [{ ...ok, color: "red'); rm" }] }), /colour/);
  assert.throws(() => annotateScript({ source: "C:/a.png", folder: "t", strokes: [{ ...ok, points: [["1; rm", 2]] }] }), /number/);
  assert.throws(() => annotateScript({ source: "", folder: "t", strokes: [ok] }), /No image/);
  assert.throws(() => annotateScript({ source: "C:/a\n.png", folder: "t", strokes: [ok] }), /No image/);
});
