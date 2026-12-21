// What the Evidence tab shows, without herdr: the files a session's run left under its worktree's
// `.evidence/` (or on its `evidence/<branch-slug>` branch), grouped, and what each file previews as
// — an image, a TRX file's results, a publish run's manifest, text — plus which session the tab
// follows and where its worktree is. main.js reads and draws; evidence.test.mjs holds this.
//
// The layout is the repository's evidence procedures' (.agents/skills/test-evidence.md,
// publish-evidence.md): `verify/` from QA, `red/` a new test's failing run, `tests/` the suites'
// TRX files, `publish/<short-sha>/` a run's manifest.json with its copies.

// The session selected in the menu, shared by Shaping, Agents and Projects: { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

// What the tab says instead of a listing.
export const MANAGER_NOTE = "A project manager keeps no evidence itself; pick one of its sessions in the menu to see theirs.";
export const NO_SESSION = "Pick a session in the menu, or focus a Claude tab.";

// The most bytes a file is read for its preview; a bigger one is offered to open only. herdr's exec
// output stops at 8 MiB: a manifest crosses it whole (a full run's lists thousands of items), a TRX
// file only as its digest (trxDigest), read beside the file.
export const TEXT_CAP = 256 * 1024;
export const MANIFEST_CAP = 4 * 1024 * 1024;
export const TRX_CAP = 64 * 1024 * 1024;
export const IMAGE_CAP = 32 * 1024 * 1024;
// The failed test names a TRX summary lists before it counts the rest.
export const FAILED_CAP = 10;

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
// A run's manifest: publish/<sha>/manifest.json in the worktree, <sha>/manifest.json at an evidence
// branch's root — directly in the folder runFolderOf finds, so every manifest previewed is read for
// its run. A sha is the manifest's own rule for a commit: 7 to 40 hex characters.
const SHA = /^[0-9a-f]{7,40}$/i;
const MANIFEST = /^publish\/[^/]+\/manifest\.json$|^[0-9a-f]{7,40}\/manifest\.json$/i;
const ORDER = ["verify", "red", "tests"];

// A path relative to .evidence/ or a run folder: forward slashes, no leading `/` or `./`.
const slashed = (path) => String(path ?? "").replace(/\\/g, "/").replace(/^(?:\.?\/)+/, "");
// Whether a name under .evidence/ is listed, by its path there and whether it is a folder. A dot-file
// is never evidence, nor a dot-folder a tool left (verify/.playwright-cli) — except inside a run
// folder (publish/<sha>/ or <sha>/), where a journey's files mirror the repository's paths
// (journeys/.devbook/…). Self-contained: the mod's node helper runs its source as it walks, so the
// listing and groupsOf keep one rule.
export function listedName(path, folder) {
  const parts = String(path).split("/");
  if (!parts[parts.length - 1].startsWith(".")) return true;
  if (!folder) return false;
  return (parts[0] === "publish" && parts.length > 2 && !parts[1].startsWith("."))
    || (parts.length > 1 && /^[0-9a-f]{7,40}$/i.test(parts[0]));
}

// A file is left out when its name or any folder on its way is.
function hidden(path) {
  const parts = path.split("/");
  return !parts.every((_, i) => listedName(parts.slice(0, i + 1).join("/"), i < parts.length - 1));
}

// The key of the group a file sits in: its top-level folder, `publish/<sha>` for a publish run, ""
// for a file directly in `.evidence/`.
function groupKey(path) {
  const parts = path.split("/");
  if (parts.length === 1) return "";
  if (parts[0] === "publish" && parts.length > 2) return `publish/${parts[1]}`;
  return parts[0];
}

const newest = (files) => files.reduce((at, f) => Math.max(at, Number(f.mtime) || 0), 0);

// The listing, `{ path, size, mtime }` relative to `.evidence/`, as groups `{ key, files }`: `verify`,
// `red`, `tests`, each `publish/<sha>` run with its newest first, every other folder by name, then
// the files at the top. Newest file first within a group. Dot-files and dot-folders are left out.
export function groupsOf(files) {
  const byKey = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    const path = slashed(f?.path);
    if (!path || hidden(path)) continue;
    const key = groupKey(path);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ ...f, path });
  }
  const rank = (key) => {
    const at = ORDER.indexOf(key);
    if (at >= 0) return at;
    if (key.startsWith("publish/")) return ORDER.length;
    return key ? ORDER.length + 1 : ORDER.length + 2;
  };
  const groups = [...byKey].map(([key, list]) => ({
    key,
    files: list.sort((a, b) => (Number(b.mtime) || 0) - (Number(a.mtime) || 0) || a.path.localeCompare(b.path)),
  }));
  return groups.sort((a, b) => rank(a.key) - rank(b.key)
    || (a.key.startsWith("publish/") ? newest(b.files) - newest(a.files) : 0)
    || a.key.localeCompare(b.key));
}

// How a file previews: "image", "trx", "manifest" (a publish run's manifest.json), "markdown",
// "text", or "open-only" — any other kind, or one past its size cap.
export function previewKindOf(path, size) {
  const name = slashed(path);
  const bytes = Number(size) || 0;
  const within = (cap) => bytes <= cap;
  if (IMAGE.test(name)) return within(IMAGE_CAP) ? "image" : "open-only";
  if (/\.trx$/i.test(name)) return within(TRX_CAP) ? "trx" : "open-only";
  if (MANIFEST.test(name)) return within(MANIFEST_CAP) ? "manifest" : "open-only";
  if (/\.md$/i.test(name)) return within(TEXT_CAP) ? "markdown" : "open-only";
  if (/\.(txt|log|json)$/i.test(name)) return within(TEXT_CAP) ? "text" : "open-only";
  return "open-only";
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (text) => String(text).replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, name) => {
  if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? m;
  const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return Number.isFinite(code) ? String.fromCodePoint(code) : m;
});

// The value of `name` among a tag's attributes, in any order.
function attribute(tag, name) {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? unescapeXml(m[1]) : null;
}

const count = (tag, name) => {
  const value = Number(attribute(tag, name));
  return Number.isFinite(value) ? value : 0;
};

const NOT_PASSED = new Set(["Failed", "Error", "Timeout"]);

// A TRX file's results: { outcome, total, passed, failed, failedTests, more } — its ResultSummary's
// outcome, its Counters, and the first `cap` failed, errored or timed-out tests' names with how many
// more there are. Null for
// anything that is no TRX file.
export function trxSummary(xmlText, cap = FAILED_CAP) {
  const text = String(xmlText ?? "");
  if (!/<TestRun[\s>]/.test(text)) return null;
  const summary = /<ResultSummary\b[^>]*>/.exec(text)?.[0] ?? null;
  const counters = /<Counters\b[^>]*>/.exec(text)?.[0] ?? null;
  if (!summary && !counters) return null;
  // A data-driven test's parent and its rows both report Failed: each name counts once. An Error or
  // a Timeout is counted by Counters too, so it is named, with its outcome.
  const failedTests = [];
  for (const m of text.matchAll(/<UnitTestResult\b[^>]*>/g)) {
    const outcome = attribute(m[0], "outcome");
    if (!NOT_PASSED.has(outcome)) continue;
    const name = attribute(m[0], "testName");
    if (name === null) continue;
    const label = outcome === "Failed" ? name : `${name} (${outcome})`;
    if (!failedTests.includes(label)) failedTests.push(label);
  }
  return {
    outcome: summary ? attribute(summary, "outcome") : null,
    total: counters ? count(counters, "total") : 0,
    passed: counters ? count(counters, "passed") : 0,
    failed: counters ? count(counters, "failed") : 0,
    failedTests: failedTests.slice(0, cap),
    more: Math.max(0, failedTests.length - cap),
  };
}

const shortSha = (sha) => (sha ? String(sha).slice(0, 9) : null);
const text = (value) => (typeof value === "string" && value ? value : null);

// A publish run's manifest.json (its text or parsed): its header { branch, commit (short), ranAt,
// depth }, its items { claim, kind, path, outcome, role, verdict }, and those items by the path, relative to the
// run's folder, of the file each names. A missing or broken manifest gives an empty view.
export function manifestView(json) {
  let manifest = json;
  if (typeof json === "string") {
    try { manifest = JSON.parse(json); } catch { manifest = null; }
  }
  const m = manifest && typeof manifest === "object" && !Array.isArray(manifest) ? manifest : {};
  const items = (Array.isArray(m.items) ? m.items : [])
    .filter((item) => item && typeof item === "object" && text(item.path))
    .map((item) => ({
      claim: text(item.claim), kind: text(item.kind), path: slashed(item.path), outcome: text(item.outcome),
      // A before/after pair's side, and a proof item's verdict.
      role: text(item.role), verdict: text(item.verdict),
    }));
  const byPath = {};
  for (const { path, ...rest } of items) (byPath[path] ??= []).push(rest);
  return {
    header: { branch: text(m.branch), commit: shortSha(text(m.commit)), ranAt: text(m.ranAt), depth: text(m.depth) },
    items,
    byPath,
  };
}

// A branch's evidence branch slug, as publish-evidence names it: lowercased, every run of characters
// other than a-z0-9 one `-`, trimmed of `-`. Null for no branch.
export function branchSlug(branch) {
  const slug = String(branch ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || null;
}

// The run folder to show on an evidence branch, from its file paths listed newest commit first (as
// `git log --name-only` lists them): the folder of HEAD's short sha, at whatever length either is
// abbreviated to, else the newest. Only a folder named as a sha (7 to 40 hex characters) is a run,
// and only such a HEAD is matched. Null with no run folder.
export function evidenceRunFolder(paths, headShort) {
  const folders = [];
  for (const p of Array.isArray(paths) ? paths : []) {
    const parts = slashed(p).split("/");
    if (parts.length < 2 || !SHA.test(parts[0]) || folders.includes(parts[0])) continue;
    folders.push(parts[0]);
  }
  const head = String(headShort ?? "").trim().toLowerCase();
  const own = SHA.test(head) ? folders.find((f) => f.toLowerCase().startsWith(head) || head.startsWith(f.toLowerCase())) : null;
  return own ?? folders[0] ?? null;
}

// Which source the tab shows: the worktree's folder, or a run on the evidence branch.
export function sourceLabel(source) {
  if (source?.kind === "branch") return `evidence/${source.slug} @ ${shortSha(source.commit) ?? "?"}`;
  return "Local .evidence/";
}

// The run folder a listed file sits in, and its path inside it — what a manifest names it by:
// publish/<sha>/ in the worktree, <sha>/ at an evidence branch's root. Null for any other file.
export function runFolderOf(path) {
  const parts = slashed(path).split("/");
  if (parts[0] === "publish" && parts.length > 2 && parts[1]) return { folder: `publish/${parts[1]}`, rest: parts.slice(2).join("/") };
  if (parts.length > 1 && SHA.test(parts[0])) return { folder: parts[0], rest: parts.slice(1).join("/") };
  return null;
}

// Bytes from hex, as the mod's node helper hands an image's first bytes back.
export function fromHex(hex) {
  const text = String(hex ?? "").replace(/[^0-9a-f]/gi, "");
  const bytes = new Uint8Array(text.length >> 1);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

// An image's pixel size from its first bytes — PNG, GIF, JPEG (its first frame header) or WebP
// (lossy, lossless, extended) — so the tab draws it at the pane's width in proportion. Null when
// the header is not one of them or is cut short.
export function imageSize(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : null;
  if (!b || b.length < 10) return null;
  const size = (width, height) => (width > 0 && height > 0 ? { width, height } : null);
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && ascii(b, 12, 4) === "IHDR") return size(u32be(b, 16), u32be(b, 20));
  if (ascii(b, 0, 3) === "GIF") return size(u16le(b, 6), u16le(b, 8));
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) { i++; continue; }
      // SOF0–SOF15, less DHT (C4), JPG (C8) and DAC (CC): height, then width.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return size(u16be(b, i + 7), u16be(b, i + 5));
      i += 2 + u16be(b, i + 2);
    }
    return null;
  }
  if (b.length >= 30 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") {
    const chunk = ascii(b, 12, 4);
    if (chunk === "VP8 ") return size(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff);
    if (chunk === "VP8L" && b[20] === 0x2f) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return size((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (chunk === "VP8X") return size(u24le(b, 24) + 1, u24le(b, 27) + 1);
  }
  return null;
}

// The files `git ls-tree -r -l -z <ref> -- <folder>/` lists: { path, size, mtime } per blob, `at`
// (the evidence commit's time) as each one's mtime. A tree or a submodule is no file.
export function lsTreeFiles(stdout, at = 0) {
  const files = [];
  for (const record of String(stdout ?? "").split("\0")) {
    const m = /^\d+ blob [0-9a-f]+ +(\d+)\t(.+)$/.exec(record);
    if (m) files.push({ path: m[2], size: Number(m[1]), mtime: at });
  }
  return files;
}

// The kinds of file Open hands to the desktop's default app: what a run leaves as evidence. Any other
// kind — an executable, a script, a shortcut (.bat .cmd .exe .ps1 .js .vbs .hta .lnk .url …), or one
// not named here — would be run rather than shown, so it is refused and Copy path offered instead.
const OPENABLE = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "webm", "mp4", "trx", "xml", "json", "txt", "md", "log", "html", "zip"]);

// Whether Open may hand a file to the desktop: its name's last extension is an evidence kind. A name
// ending in a dot or a space (which Windows drops, leaving the kind before it) or holding a `:` (an
// NTFS stream) is refused.
export function canOpen(path) {
  const name = String(path ?? "").replace(/\\/g, "/").split("/").pop();
  if (!name || /[.\s]$/.test(name) || name.includes(":")) return false;
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return Boolean(m) && OPENABLE.has(m[1].toLowerCase());
}

// The characters a path may hold to reach cmd's `start`: everything else — cmd's own syntax, its
// token delimiters (`;` `,` `=`), quotes and anything not ASCII — goes to Explorer.
const PLAIN = /^[A-Za-z0-9 \\/:._\-()]+$/;

// How the desktop opens a file with its default app, or null for a kind canOpen refuses. herdr's
// cx.open_url takes only http and https URLs, so a file goes to the platform's own opener: `start`
// through cmd on Windows (its empty first argument is the window title, and the path takes
// backslashes), `open` on a Mac, `xdg-open` elsewhere. On Windows a path of anything but plain
// characters goes to Explorer, which gives no exit code to tell a refusal by — except one holding a
// comma, which Explorer splits its command line on: that one gets no opener, and Copy path stays.
export function openCommand(platform, path) {
  const file = String(path ?? "");
  if (!canOpen(file)) return null;
  if (/^win/.test(String(platform))) {
    const windows = file.replace(/\//g, "\\");
    if (windows.includes(",")) return null;
    if (!PLAIN.test(windows)) return { command: "explorer.exe", args: [windows] };
    return { command: "cmd", args: ["/d", "/c", "start", "", windows] };
  }
  if (platform === "darwin") return { command: "open", args: [file] };
  return { command: "xdg-open", args: [file] };
}

// The git arguments that ask origin whether evidence/<slug> is there. The tab asks in the background,
// so it must never prompt: Git Credential Manager is told not to (credential.interactive) and no
// askpass program runs. herdr's exec takes no environment, so GIT_TERMINAL_PROMPT cannot be set;
// an origin that needs a credential answers an error, read as no evidence branch.
export function lsRemoteArgs(slug) {
  return ["-c", "credential.interactive=false", "-c", "core.askPass=", "ls-remote", "--heads", "origin", `refs/heads/evidence/${slug}`];
}

// The git arguments Fetch runs: an explicit refspec, so the tracking ref is written even where
// origin's configured fetch (a single-branch clone, a narrowed refspec) does not cover the branch.
export function fetchArgs(slug) {
  return ["fetch", "origin", `+refs/heads/evidence/${slug}:refs/remotes/origin/evidence/${slug}`];
}

// Whether the tab has content for backlog.toolContent: true while it lists a file, or while its
// evidence branch is on origin and not fetched yet (`remote`) — publish-evidence pushes a run or
// nothing, and the tab must show for its Fetch to be clicked; false with neither, no git checkout,
// or a project manager; null before the first read (no state yet).
export function hasContent(state) {
  if (!state) return null;
  if (state.manager || state.checkout === false) return false;
  return (Array.isArray(state.files) && state.files.length > 0) || state.remote === true;
}

// The follow rule and the session's folder below are copies of backlog-changes' (changes.js), since
// a mod imports only its own folder; the session keeps only what this tab reads.

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// Whether a terminal is a repository's project manager. A copy of backlog-projects' (projects.js).
export const isManager = (t) => labelsOf(t)["backlog.agent"] === "project-manager";

// Which terminal the tab follows: the menu's pick while it names a live terminal, else the focused
// tab's agent.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  // A pull request's page (from "review") follows nothing either.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// The session the tab follows: its terminal, the tab showing it, its folder (the live cwd of its
// pane, else herdr's terminal row), its Claude transcript, and whether it is a project manager.
export function followedSession(selected, focusedAgent, panes, terminals) {
  const live = new Set((terminals ?? []).filter((t) => t?.state !== "dead" && t?.state !== "exited").map((t) => t?.address));
  const address = followedAddress(selected, focusedAgent, live);
  if (!address) return null;
  const terminal = (terminals ?? []).find((t) => t?.address === address) ?? null;
  const pane = (panes ?? []).find((p) => p?.terminal === address && p.cwd) ?? null;
  if (!terminal && !pane) return null;
  const picked = selected?.terminal === address ? selected.tab ?? null : null;
  return {
    terminal: address,
    tab: picked ?? pane?.tab ?? null,
    cwd: pane?.cwd ?? terminal?.cwd ?? null,
    claudeSession: labelsOf(terminal)["claude.session"] ?? null,
    manager: isManager(terminal),
  };
}

// A folder as Windows writes it: Git Bash's `/d/x` is `D:/x`, backslashes are forward slashes, and
// a trailing slash goes (a drive root keeps its own). Null for nothing.
export function normalisePath(cwd) {
  let path = String(cwd ?? "").trim().replace(/\\/g, "/");
  if (!path) return null;
  const drive = /^\/([a-z])(?=\/|$)/i.exec(path);
  if (drive) path = `${drive[1].toUpperCase()}:${path.slice(2) || "/"}`;
  if (path.length > 1 && !/^[A-Z]:\/$/i.test(path)) path = path.replace(/\/+$/, "");
  return path;
}

// The session's current folder, before git names its top level: the latest main-thread cwd of its
// transcript (the session moves into a flow's worktree), else the cwd its ~/.claude/sessions file
// records, else the folder herdr reports for its pane.
export function worktreeOf({ transcriptCwd, sessionCwd: fileCwd, paneCwd } = {}) {
  return normalisePath(transcriptCwd) ?? normalisePath(fileCwd) ?? normalisePath(paneCwd);
}

// The cwd of the last main-thread line in a transcript's tail: a sub-agent's line, a line cut off at
// the start of the tail, and a line with no cwd say nothing.
export function latestCwd(tail) {
  const lines = String(tail ?? "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const raw = lines[i].trim();
    if (!raw) continue;
    let line;
    try { line = JSON.parse(raw); } catch { continue; }
    if (line && typeof line === "object" && !line.isSidechain && typeof line.cwd === "string" && line.cwd) return line.cwd;
  }
  return null;
}

// The cwd ~/.claude/sessions/<pid>.json records for the transcript, from those files parsed.
export function sessionCwd(files, sessionId) {
  if (!sessionId) return null;
  const file = (files ?? []).find((f) => f?.sessionId === sessionId && typeof f.cwd === "string");
  return file?.cwd ?? null;
}


// A TRX file cut to what trxSummary reads: its TestRun, each result that did not pass, its
// ResultSummary and Counters — a few kilobytes of a file that may run to megabytes. Null for anything
// that is no TRX file. Self-contained: the mod's node helper runs its source beside the file, so a
// large file never crosses exec's output whole.
export function trxDigest(xml) {
  const text = String(xml ?? "");
  if (!/<TestRun[\s>]/.test(text)) return null;
  const kept = [];
  for (const m of text.matchAll(/<UnitTestResult\b[^>]*>/g)) if (!/\soutcome="(Passed|NotExecuted)"/.test(m[0])) kept.push(m[0]);
  const summary = /<ResultSummary\b[^>]*>/.exec(text)?.[0] ?? "";
  const counters = /<Counters\b[^>]*>/.exec(text)?.[0] ?? "";
  return `<TestRun>${kept.join("\n")}${summary}${counters}</TestRun>`;
}
