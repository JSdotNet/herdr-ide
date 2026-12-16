// node --test evidence.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MANAGER_NOTE, NO_SESSION, branchSlug, evidenceRunFolder, followedAddress, followedSession, fromHex, groupsOf, hasContent, imageSize,
  canOpen, fetchArgs, isManager, latestCwd, listedName, lsRemoteArgs, lsTreeFiles, manifestView, normalisePath, openCommand, previewKindOf, runFolderOf, sessionCwd, sourceLabel,
  trxDigest, trxSummary, worktreeOf,
} from "./evidence.js";

const file = (path, mtime = 0, size = 10) => ({ path, mtime, size });

test("a worktree's evidence is grouped verify, red, tests, then each publish run newest first, then any other folder", () => {
  const groups = groupsOf([
    file("notes/extra.md", 1),
    file("publish/aaaaaaa/manifest.json", 100),
    file("tests/Backlog.UnitTests.trx", 50),
    file("red/herdr/evidence.xml", 40),
    file("publish/bbbbbbb/manifest.json", 200),
    file("verify/01-tab.png", 60),
    file("archive/old.log", 2),
  ]);
  assert.deepEqual(groups.map((g) => g.key), ["verify", "red", "tests", "publish/bbbbbbb", "publish/aaaaaaa", "archive", "notes"]);
});

test("within a group the newest file comes first, and each file keeps its path relative to .evidence/", () => {
  const [verify] = groupsOf([file("verify/a.png", 1), file("verify\\trx\\b.trx", 3), file("verify/c.png", 2)]);
  assert.deepEqual(verify.files.map((f) => f.path), ["verify/trx/b.trx", "verify/c.png", "verify/a.png"]);
});

test("dot-files and dot-folders are not evidence, and a listing with nothing else has no groups", () => {
  assert.deepEqual(groupsOf([file(".DS_Store"), file("verify/.gitkeep"), file(".cache/x.png")]), []);
  assert.deepEqual(groupsOf(null), []);
});

test("inside a run folder a dot-folder is a repository path a journey mirrors, and is kept; a dot-file never is", () => {
  const groups = groupsOf([
    file("publish/97ba4048f/journeys/.devbook/domain/x/run.png"),
    file("97ba4048f/journeys/.devbook/domain/x/run.json"),
    file("publish/97ba4048f/journeys/.DS_Store"),
    file("verify/.playwright-cli/page.yml"),
  ]);
  assert.deepEqual(groups.flatMap((g) => g.files.map((f) => f.path)), [
    "publish/97ba4048f/journeys/.devbook/domain/x/run.png",
    "97ba4048f/journeys/.devbook/domain/x/run.json",
  ]);
});

test("a file directly in .evidence/ sits in a group of its own after every folder", () => {
  const groups = groupsOf([file("README.md", 5), file("zeta/z.txt", 1)]);
  assert.deepEqual(groups.map((g) => g.key), ["zeta", ""]);
});

test("each file is previewed by what it is: image, test results, a run's manifest, Markdown, text, or open only", () => {
  assert.equal(previewKindOf("verify/01-tab.PNG", 2_000), "image");
  for (const ext of ["jpg", "jpeg", "gif", "webp"]) assert.equal(previewKindOf(`verify/x.${ext}`, 10), "image", ext);
  assert.equal(previewKindOf("tests/Backlog.UnitTests.trx", 2_000), "trx");
  assert.equal(previewKindOf("publish/33b3a9780/manifest.json", 2_000), "manifest");
  assert.equal(previewKindOf("verify/notes.md", 2_000), "markdown");
  assert.equal(previewKindOf("verify/run.log", 2_000), "text");
  assert.equal(previewKindOf("verify/out.txt", 2_000), "text");
  assert.equal(previewKindOf("verify/state.json", 2_000), "text", "a JSON file outside a publish run is text");
  assert.equal(previewKindOf("verify/trace.zip", 2_000), "open-only");
  assert.equal(previewKindOf("verify/video.webm", 2_000), "open-only");
});

test("a text file past the size cap is open only; a small one is shown", () => {
  assert.equal(previewKindOf("verify/huge.log", 50 * 1024 * 1024), "open-only");
  assert.equal(previewKindOf("tests/huge.trx", 100 * 1024 * 1024), "open-only");
  assert.equal(previewKindOf("verify/huge.png", 500 * 1024 * 1024), "open-only");
});

const TRX = `\uFEFF<?xml version="1.0" encoding="utf-8"?>
<TestRun id="a" name="run" xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010">
  <Results>
    <UnitTestResult executionId="1" testName="Ns.A.Passes" outcome="Passed" />
    <UnitTestResult executionId="2" outcome="Failed" testName="Ns.B.Fails(x: &quot;1&quot;)" duration="00:00:01" />
    <UnitTestResult executionId="3" testName="Ns.C.Breaks &amp; stays" computerName="PC" outcome="Failed">
      <Output><ErrorInfo><Message>boom</Message></ErrorInfo></Output>
    </UnitTestResult>
  </Results>
  <ResultSummary outcome="Failed">
    <Counters total="3" executed="3" passed="1" failed="2" error="0" />
  </ResultSummary>
</TestRun>`;

test("a TRX file reads as its outcome, total, passed and failed counts, and the names of the failed tests", () => {
  assert.deepEqual(trxSummary(TRX), {
    outcome: "Failed", total: 3, passed: 1, failed: 2,
    failedTests: ['Ns.B.Fails(x: "1")', "Ns.C.Breaks & stays"], more: 0,
  });
});

test("the failed tests a TRX file names are capped, and the rest are counted", () => {
  const rows = Array.from({ length: 12 }, (_, i) => `<UnitTestResult testName="T${i}" outcome="Failed" />`).join("\n");
  const text = `<TestRun><Results>${rows}</Results><ResultSummary outcome="Failed"><Counters total="12" passed="0" failed="12" /></ResultSummary></TestRun>`;
  const summary = trxSummary(text, 5);
  assert.deepEqual(summary.failedTests, ["T0", "T1", "T2", "T3", "T4"]);
  assert.equal(summary.more, 7);
});

test("a file that is no TRX has no summary", () => {
  assert.equal(trxSummary("<html><body>nope</body></html>"), null);
  assert.equal(trxSummary(""), null);
  assert.equal(trxSummary(null), null);
});

const MANIFEST = {
  version: 1,
  branch: "herdr/build-alert-acknowledgement-phone-dismis-3d17e641",
  commit: "33b3a97806514242863055200f1ce262b8731513",
  ranAt: "2026-12-15T22:10:47.641Z",
  depth: "full",
  items: [
    { claim: ".devbook/a.md#one", kind: "test", path: "tests/A.trx", outcome: "passed" },
    { claim: ".devbook/b.md#two", kind: "test", path: "tests/A.trx", outcome: "failed" },
    { claim: ".devbook/c.md#three", kind: "screenshot", path: "verify/01.png", outcome: "passed" },
  ],
};

test("a run's manifest reads as its branch, short commit, time and depth, with each item against the file it names", () => {
  const view = manifestView(JSON.stringify(MANIFEST));
  assert.deepEqual(view.header, {
    branch: "herdr/build-alert-acknowledgement-phone-dismis-3d17e641", commit: "33b3a9780", ranAt: "2026-12-15T22:10:47.641Z", depth: "full",
  });
  assert.deepEqual(view.byPath["tests/A.trx"], [
    { claim: ".devbook/a.md#one", kind: "test", outcome: "passed", role: null, verdict: null },
    { claim: ".devbook/b.md#two", kind: "test", outcome: "failed", role: null, verdict: null },
  ]);
  assert.deepEqual(view.byPath["verify/01.png"], [{ claim: ".devbook/c.md#three", kind: "screenshot", outcome: "passed", role: null, verdict: null }]);
  assert.equal(view.items.length, 3);
});

test("a missing or broken manifest gives an empty view, and an item without a path is skipped", () => {
  const empty = { header: { branch: null, commit: null, ranAt: null, depth: null }, items: [], byPath: {} };
  assert.deepEqual(manifestView("{ not json"), empty);
  assert.deepEqual(manifestView(null), empty);
  const view = manifestView({ branch: "b", items: [{ claim: "x", outcome: "passed" }, "junk"] });
  assert.deepEqual(view.items, []);
  assert.equal(view.header.branch, "b");
});

test("a branch's evidence branch slug follows publish-evidence: lowercased, every other run one dash, trimmed", () => {
  assert.equal(branchSlug("claude/guest-checkout"), "claude-guest-checkout");
  assert.equal(branchSlug("herdr/Build_Alert--X/"), "herdr-build-alert-x");
  assert.equal(branchSlug("  "), null);
  assert.equal(branchSlug(null), null);
});

test("on an evidence branch the run folder is HEAD's short sha when it is there, whatever length either is abbreviated to", () => {
  const paths = ["bbbbbbb1/manifest.json", "33b3a9780/manifest.json", "33b3a9780/tests/A.trx"];
  assert.equal(evidenceRunFolder(["a/x.png", "bbbbbbb1/manifest.json"], "abcdef0"), "bbbbbbb1", "a short non-sha folder never matches HEAD");
  assert.equal(evidenceRunFolder(["33b3a9780/manifest.json", "bbbbbbb1/m.json"], "33b"), "33b3a9780", "a HEAD under 7 characters matches nothing: the newest wins");
  assert.equal(evidenceRunFolder(["bbbbbbb1/m.json", "33b3a9780/manifest.json"], "33b"), "bbbbbbb1");
  assert.equal(evidenceRunFolder(paths, "33b3a97"), "33b3a9780");
  assert.equal(evidenceRunFolder(paths, "33b3a97806514242863055200f1ce262b8731513"), "33b3a9780");
});

test("without HEAD's folder the newest run folder is taken: the first a newest-first listing names", () => {
  assert.equal(evidenceRunFolder(["README.md", "ccccccc/manifest.json", "aaaaaaa/manifest.json"], "fffffff"), "ccccccc");
  assert.equal(evidenceRunFolder(["docs/a.md", "ccccccc/manifest.json"], "fffffff"), "ccccccc", "a folder that is no sha is no run");
  assert.equal(evidenceRunFolder(["README.md"], "fffffff"), null, "a file at the branch's root is no run");
  assert.equal(evidenceRunFolder([], null), null);
});

test("the tab says which source it shows", () => {
  assert.equal(sourceLabel({ kind: "local" }), "Local .evidence/");
  assert.equal(sourceLabel({ kind: "branch", slug: "claude-guest-checkout", commit: "33b3a97806514242" }), "evidence/claude-guest-checkout @ 33b3a9780");
});

test("the tab has content while it lists a file, none with no file, no checkout or a manager, and is unknown before the first read", () => {
  assert.equal(hasContent(null), null);
  assert.equal(hasContent({ files: [file("verify/a.png")] }), true);
  assert.equal(hasContent({ files: [] }), false);
  assert.equal(hasContent({ checkout: false, files: [] }), false);
  assert.equal(hasContent({ manager: true, files: [file("verify/a.png")] }), false, "a project manager keeps no evidence");
  assert.equal(hasContent({ files: [], remote: true }), true, "an evidence branch on origin, not fetched yet: the tab shows so Fetch can be clicked");
});

test("a project manager and an empty pick say why there is nothing", () => {
  assert.match(MANAGER_NOTE, /project manager/i);
  assert.equal(NO_SESSION, "Pick a session in the menu, or focus a Claude tab.");
  assert.equal(isManager({ labels: { "backlog.agent": "project-manager" } }), true);
  assert.equal(isManager({ labels: {} }), false);
});

// Copied from backlog-changes' changes.test.mjs key cases: the follow rule and the session's folder.
test("the tab follows the menu's live pick, else the focused agent; a Notifications pick with no terminal follows nothing", () => {
  const live = new Set(["t1", "t2"]);
  assert.equal(followedAddress({ terminal: "t2" }, "t1", live), "t2");
  assert.equal(followedAddress({ terminal: "gone" }, "t1", live), "t1");
  assert.equal(followedAddress(null, "t1", live), "t1");
  assert.equal(followedAddress({ from: "notifications", terminal: null }, "t1", live), null);
});

test("the followed session carries its folder, its transcript and whether it is a project manager", () => {
  const terminals = [
    { address: "t7", state: "idle", cwd: "D:/w/x", labels: { "claude.session": "s-7" } },
    { address: "t8", state: "idle", cwd: "D:/w/pm", labels: { "backlog.agent": "project-manager" } },
    { address: "t9", state: "dead" },
  ];
  const panes = [{ terminal: "t7", tab: "tab-1", cwd: "D:/w/x/live" }];
  assert.deepEqual(followedSession(null, "t7", panes, terminals), { terminal: "t7", tab: "tab-1", cwd: "D:/w/x/live", claudeSession: "s-7", manager: false });
  assert.equal(followedSession({ terminal: "t8" }, "t7", panes, terminals).manager, true);
  assert.equal(followedSession({ terminal: "t9" }, null, panes, terminals), null, "a dead pick follows nothing");
  assert.equal(followedSession(null, null, panes, terminals), null);
});

test("the session's worktree: the transcript's latest main-thread cwd, else its sessions file, else the pane's, as Windows writes it", () => {
  assert.equal(normalisePath("/d/worktrees/herdr/Backlog/x"), "D:/worktrees/herdr/Backlog/x");
  assert.equal(normalisePath("D:\\worktrees\\claude\\x\\"), "D:/worktrees/claude/x");
  assert.equal(normalisePath("/home/you/src"), "/home/you/src");
  assert.equal(normalisePath(""), null);
  assert.equal(worktreeOf({ transcriptCwd: "/d/w/x/.claude/worktrees/flow", sessionCwd: "D:/w/x", paneCwd: "D:/w/x" }), "D:/w/x/.claude/worktrees/flow");
  assert.equal(worktreeOf({ sessionCwd: "D:\\w\\y", paneCwd: "D:/w/x" }), "D:/w/y");
  assert.equal(worktreeOf({ paneCwd: "D:/w/x" }), "D:/w/x");
  assert.equal(worktreeOf({}), null);
  const tail = [
    JSON.stringify({ cwd: "D:/w/x" }),
    JSON.stringify({ cwd: "/d/w/x/.claude/worktrees/flow" }),
    JSON.stringify({ cwd: "D:/w/x/agent", isSidechain: true }),
    "cut-off line {",
  ].join("\n");
  assert.equal(latestCwd(tail), "/d/w/x/.claude/worktrees/flow");
  assert.equal(sessionCwd([{ sessionId: "s", cwd: "D:/b" }], "s"), "D:/b");
  assert.equal(sessionCwd([{ sessionId: "s", cwd: "D:/b" }], null), null);
});

// Review S1, advisories 1, 2, 3 and 5; and the helpers main.js reads the disk and git through.

test("a run's manifest at an evidence branch's root previews as a manifest; a manifest.json elsewhere is text", () => {
  assert.equal(previewKindOf("33b3a9780/manifest.json", 2_000), "manifest");
  assert.equal(previewKindOf("33b3a97806514242863055200f1ce262b8731513/manifest.json", 2_000), "manifest");
  assert.equal(previewKindOf("notes/manifest.json", 2_000), "text");
  assert.equal(previewKindOf("abc/manifest.json", 2_000), "text", "a folder under seven hex characters is no run");
});

test("a manifest item named with a leading ./ is found under its plain path", () => {
  const view = manifestView({ items: [{ claim: "c", kind: "screenshot", path: "./verify/01.png", outcome: "captured", role: "after" }] });
  assert.deepEqual(view.byPath["verify/01.png"], [{ claim: "c", kind: "screenshot", outcome: "captured", role: "after", verdict: null }]);
});

test("a proof item keeps its verdict, and a before/after item its role", () => {
  const view = manifestView({ items: [{ claim: "c", kind: "proof", path: "proof/p.json", outcome: "passed", verdict: "PROVEN" }] });
  assert.equal(view.byPath["proof/p.json"][0].verdict, "PROVEN");
});

test("a failed test listed twice, as a data-driven test's parent and its row, is named once; an Error or Timeout is named with its outcome", () => {
  const text = `<TestRun><Results>
    <UnitTestResult testName="Ns.Rows" outcome="Failed" />
    <UnitTestResult testName="Ns.Rows" outcome="Failed" />
    <UnitTestResult testName="Ns.Crash" outcome="Error" />
    <UnitTestResult testName="Ns.Slow" outcome="Timeout" />
    <UnitTestResult testName="Ns.Fine" outcome="Passed" />
  </Results><ResultSummary outcome="Failed"><Counters total="4" passed="1" failed="1" error="1" timeout="1" /></ResultSummary></TestRun>`;
  const summary = trxSummary(text);
  assert.deepEqual(summary.failedTests, ["Ns.Rows", "Ns.Crash (Error)", "Ns.Slow (Timeout)"]);
  assert.equal(summary.more, 0);
});

test("a file's run folder: publish/<sha>/ in the worktree, <sha>/ on an evidence branch; anything else is in none", () => {
  assert.deepEqual(runFolderOf("publish/33b3a9780/tests/A.trx"), { folder: "publish/33b3a9780", rest: "tests/A.trx" });
  assert.deepEqual(runFolderOf("33b3a9780/manifest.json"), { folder: "33b3a9780", rest: "manifest.json" });
  assert.equal(runFolderOf("verify/01.png"), null);
  assert.equal(runFolderOf("publish/manifest.json"), null);
});

// The first bytes of each format, as their specifications lay them out.
const PNG = "89504e470d0a1a0a0000000d49484452" + "00000280" + "000001e0" + "0806000000";
const GIF = "474946383961" + "4001" + "f000";
const JPEG = "ffd8" + "ffe00010" + "4a46494600010100000100010000" + "ffc00011" + "08" + "01e0" + "0280" + "03012200021101031101";
const WEBP_LOSSY = "52494646" + "00000000" + "57454250" + "56503820" + "00000000" + "000000" + "9d012a" + "8002" + "e001";
const WEBP_X = "52494646" + "00000000" + "57454250" + "56503858" + "0a000000" + "00000000" + "7f0200" + "df0100";

test("an image's size is read from its header: PNG, GIF, JPEG and WebP", () => {
  assert.deepEqual(imageSize(fromHex(PNG)), { width: 640, height: 480 });
  assert.deepEqual(imageSize(fromHex(GIF)), { width: 320, height: 240 });
  assert.deepEqual(imageSize(fromHex(JPEG)), { width: 640, height: 480 });
  assert.deepEqual(imageSize(fromHex(WEBP_LOSSY)), { width: 640, height: 480 });
  assert.deepEqual(imageSize(fromHex(WEBP_X)), { width: 640, height: 480 });
  assert.equal(imageSize(fromHex("00112233")), null);
  assert.equal(imageSize(null), null);
});

test("an evidence branch's tree lists each file with its size; a tree or a submodule is no file", () => {
  const out = [
    "100644 blob 1111111111111111111111111111111111111111    1234\t33b3a9780/manifest.json",
    "100644 blob 2222222222222222222222222222222222222222  987654\t33b3a9780/tests/A b.trx",
    "040000 tree 3333333333333333333333333333333333333333       -\t33b3a9780/tests",
    "160000 commit 4444444444444444444444444444444444444444       -\t33b3a9780/sub",
    "",
  ].join("\0");
  assert.deepEqual(lsTreeFiles(out, 1_700_000_000_000), [
    { path: "33b3a9780/manifest.json", size: 1234, mtime: 1_700_000_000_000 },
    { path: "33b3a9780/tests/A b.trx", size: 987654, mtime: 1_700_000_000_000 },
  ]);
  assert.deepEqual(lsTreeFiles(""), []);
});

test("a file opens with the desktop's own opener: start on Windows, open on a Mac, xdg-open elsewhere", () => {
  assert.deepEqual(openCommand("win32", "D:/worktrees/x/.evidence/verify/01 tab.png"), { command: "cmd", args: ["/d", "/c", "start", "", "D:\\worktrees\\x\\.evidence\\verify\\01 tab.png"] });
  assert.deepEqual(openCommand("win32", "D:/w/R&D/.evidence/a%PATH%.png"), { command: "explorer.exe", args: ["D:\\w\\R&D\\.evidence\\a%PATH%.png"] },
    "a path cmd would read as its own syntax goes to Explorer, which parses nothing");
  assert.deepEqual(openCommand("darwin", "/Users/me/x/.evidence/a.png"), { command: "open", args: ["/Users/me/x/.evidence/a.png"] });
  assert.deepEqual(openCommand("linux", "/home/me/x/.evidence/a.png"), { command: "xdg-open", args: ["/home/me/x/.evidence/a.png"] });
});

// Real evidence (a herdr worktree's run): a 512 KB manifest, TRX files up to 9.4 MB.
test("a big run's manifest still previews as one; a TRX file previews up to tens of megabytes", () => {
  assert.equal(previewKindOf("publish/33b3a9780/manifest.json", 512_074), "manifest");
  assert.equal(previewKindOf("tests/Backlog.Desktop.UI.UnitTests.trx", 9_460_774), "trx");
});

test("a TRX file's digest keeps only what its summary reads, so a large file crosses exec's output whole", () => {
  const digest = trxDigest(TRX);
  assert.deepEqual(trxSummary(digest), trxSummary(TRX));
  assert.ok(digest.length < TRX.length);
  assert.ok(!digest.includes("Ns.A.Passes"), "a passed test is left out");
  assert.equal(trxDigest("<html/>"), null);
});

test("the digest runs on its own, as the mod's node helper runs its source", () => {
  const alone = new Function(`return (${trxDigest.toString()})`)();
  assert.deepEqual(trxSummary(alone(TRX)), trxSummary(TRX));
});

// Review S2 (review-evidence-tab-r1.md), advisories 1, 2, 5, 6 and 7, and the dot-folder smell.

test("only an evidence kind opens; an executable, a script or a shortcut is refused, and so is any kind not on the list", () => {
  for (const ext of ["png", "jpg", "jpeg", "gif", "webp", "svg", "webm", "mp4", "trx", "xml", "json", "txt", "md", "log", "html", "zip"]) {
    assert.equal(canOpen(`verify/x.${ext}`), true, ext);
    assert.equal(canOpen(`verify/X.${ext.toUpperCase()}`), true, ext.toUpperCase());
  }
  for (const ext of ["bat", "cmd", "com", "exe", "msi", "ps1", "js", "jse", "vbs", "vbe", "wsf", "wsh", "hta", "lnk", "url", "scr", "pif", "reg", "cpl"]) {
    assert.equal(canOpen(`verify/repro.${ext}`), false, ext);
  }
  assert.equal(canOpen("verify/thing.dll"), false, "a kind not on the list");
  assert.equal(canOpen("verify/README"), false, "no kind at all");
  assert.equal(canOpen("verify/still.png.exe"), false, "the last extension decides");
  assert.equal(canOpen("verify/run.exe."), false, "Windows drops a trailing dot, so the kind is .exe");
  assert.equal(canOpen("verify/run.exe "), false, "nor a trailing space");
  assert.equal(canOpen("verify/a.png:evil.exe"), false, "a name holding a stream separator");
  assert.equal(canOpen(""), false);
});

test("a refused kind gets no opener on any desktop; the tab offers Copy path instead", () => {
  for (const platform of ["win32", "darwin", "linux"]) {
    assert.equal(openCommand(platform, "D:/w/.evidence/verify/repro.cmd"), null, platform);
    assert.equal(openCommand(platform, "/home/me/x/.evidence/link.lnk"), null, platform);
  }
});

test("on Windows only a path of plain characters goes through cmd; anything else goes to Explorer", () => {
  const viaCmd = (path) => openCommand("win32", path)?.command === "cmd";
  assert.ok(viaCmd("D:/worktrees/x (1)/.evidence/verify/a_b-c.d 2.png"), "letters, digits, space, \\ / : . _ - ( )");
  for (const path of ["D:/w/a;b.png", "D:/w/a=b.png", "D:/w/a+b.png", "D:/w/[a].png", "D:/w/caf\u00e9.png", "D:/w/a'b.png", "D:/w/a\tb.png", "D:/w/a`b.png"]) {
    assert.deepEqual(openCommand("win32", path), { command: "explorer.exe", args: [path.replace(/\//g, "\\")] }, path);
  }
});

test("on Windows a path holding a comma gets no opener: Explorer splits its command line on commas", () => {
  assert.equal(openCommand("win32", "D:/w/.evidence/verify/x,calc,.png"), null);
  assert.equal(openCommand("win32", "D:/w,x/.evidence/a.png"), null);
  assert.deepEqual(openCommand("linux", "/home/me/a,b.png"), { command: "xdg-open", args: ["/home/me/a,b.png"] });
});

test("a manifest previews as one only where its run folder is found: a nested publish/<id>/manifest.json is text", () => {
  assert.equal(previewKindOf("x/publish/33b3a9780/manifest.json", 2_000), "text");
  assert.equal(previewKindOf("publish/33b3a9780/sub/manifest.json", 2_000), "text");
  assert.equal(previewKindOf("33b3a9780/sub/manifest.json", 2_000), "text");
  const paths = [
    "publish/33b3a9780/manifest.json", "33b3a9780/manifest.json", "x/publish/33b3a9780/manifest.json",
    "publish/33b3a9780/sub/manifest.json", "verify/publish/abc/manifest.json", "notes/manifest.json",
  ];
  for (const path of paths) {
    if (previewKindOf(path, 10) !== "manifest") continue;
    assert.equal(runFolderOf(path)?.rest, "manifest.json", path);
  }
});

test("origin is asked about the evidence branch without ever prompting for a credential", () => {
  assert.deepEqual(lsRemoteArgs("claude-x"), [
    "-c", "credential.interactive=false", "-c", "core.askPass=",
    "ls-remote", "--heads", "origin", "refs/heads/evidence/claude-x",
  ]);
});

test("Fetch names its refspec, so the tracking ref is written whatever origin's configured fetch covers", () => {
  assert.deepEqual(fetchArgs("claude-x"), ["fetch", "origin", "+refs/heads/evidence/claude-x:refs/remotes/origin/evidence/claude-x"]);
});

test("a listed name: a dot-file never, a dot-folder only inside a run folder, everything else", () => {
  assert.equal(listedName("verify/a.png", false), true);
  assert.equal(listedName("verify", true), true);
  assert.equal(listedName(".DS_Store", false), false);
  assert.equal(listedName("verify/.gitkeep", false), false);
  assert.equal(listedName(".cache", true), false);
  assert.equal(listedName("verify/.playwright-cli", true), false);
  assert.equal(listedName("publish/97ba4048f/journeys/.devbook", true), true);
  assert.equal(listedName("publish/97ba4048f/.devbook", true), true);
  assert.equal(listedName("97ba4048f/journeys/.devbook", true), true);
  assert.equal(listedName("publish/.hidden", true), false, "the run folder itself is no dot-folder");
  assert.equal(listedName("publish/97ba4048f/journeys/.DS_Store", false), false);
});

test("the listing's rule runs on its own, as the mod's node helper runs its source, and agrees with the grouping", () => {
  const alone = new Function(`return (${listedName.toString()})`)();
  const paths = [
    "verify/a.png", ".DS_Store", "verify/.gitkeep", ".cache/x.png", "verify/.playwright-cli/page.yml",
    "publish/97ba4048f/journeys/.devbook/domain/x/run.png", "97ba4048f/journeys/.devbook/domain/x/run.json",
    "publish/97ba4048f/journeys/.DS_Store", "publish/.hidden/a.png", "abc1234/.x/a.png", "notes/.x/y/a.md",
  ];
  const kept = new Set(groupsOf(paths.map((p) => file(p))).flatMap((g) => g.files.map((f) => f.path)));
  for (const path of paths) {
    const parts = path.split("/");
    const walked = parts.every((_, i) => alone(parts.slice(0, i + 1).join("/"), i < parts.length - 1));
    assert.equal(kept.has(path), walked, path);
  }
});
