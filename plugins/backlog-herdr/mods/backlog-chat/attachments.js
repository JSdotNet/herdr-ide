// What a person attaches to a message for Claude, free of herdr so `node --test
// attachments.test.mjs` can hold it. backlog-sessions (New session) and backlog-chat (the chat's
// composer) each carry this file, byte for byte (tests/shared-copies.test.mjs): an installed mod
// reaches no sibling's files.
//
// A file dropped on the view, or copied in Explorer and pasted, is referenced where it is. A
// clipboard image is saved as %TEMP%\backlog-herdr\<folder>\paste-<n>.png, <folder> being the tab's
// id (the chat) or the new conversation's id (New session), and backlog-sessions deletes a folder
// once neither is live any more (`sweep`). Each attachment goes to Claude as a line after the text:
// `[Image: <path>]` or `[File: <path>]`, the path in a dev container being its `docker cp` copy.

// The folder under %TEMP% the saved images live in.
export const ROOT_FOLDER = "backlog-herdr";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;
// herdr refuses paths with control characters, clipboard files included; so do we.
const CONTROL = /[\x00-\x1f\x7f]/;

export const isImagePath = (path) => IMAGE.test(String(path ?? ""));

// A path's last part, whichever slash it uses.
export function nameOf(path) {
  return String(path ?? "").split(/[\\/]+/).filter(Boolean).pop() ?? "";
}

const keyOf = (path, windows) => {
  const p = String(path ?? "").trim().replace(/\\/g, "/");
  return windows ? p.toLowerCase() : p;
};

// Paths as attachments: { path, name, kind: "image" | "file", saved } (saved: a clipboard image
// this mod wrote, so removing it deletes the file). Blank paths and paths with control
// characters are left out.
export function attachmentsFrom(paths, { saved = false } = {}) {
  return (Array.isArray(paths) ? paths : [])
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter((p) => p && !CONTROL.test(p))
    .map((path) => ({ path, name: nameOf(path), kind: isImagePath(path) ? "image" : "file", saved }));
}

// The list with `added` after it, each path once (on Windows `C:\A` and `c:/a` are one), the
// first kept.
export function withAttachments(list, added, { windows = true } = {}) {
  const out = [];
  const seen = new Set();
  for (const a of [...(Array.isArray(list) ? list : []), ...(Array.isArray(added) ? added : [])]) {
    const key = keyOf(a?.path, windows);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}

// The list without `path`.
export function withoutAttachment(list, path, { windows = true } = {}) {
  const key = keyOf(path, windows);
  return (Array.isArray(list) ? list : []).filter((a) => keyOf(a?.path, windows) !== key);
}

// How Claude reads one: the chat's existing `[Image: …]`, and `[File: …]` for the rest. `target`
// is its copy in a dev container, when it has one.
export function attachmentLine(a) {
  return `[${a.kind === "image" ? "Image" : "File"}: ${a.target ?? a.path}]`;
}

// The message: the text, then each attachment on a line of its own. Empty when both are.
export function composeMessage(text, attachments) {
  const lines = (Array.isArray(attachments) ? attachments : []).map(attachmentLine);
  return [String(text ?? "").trim(), ...lines].filter(Boolean).join("\n");
}

// A PowerShell single-quoted literal. PowerShell ends one on the curly quotes too, so every kind
// is doubled; a control character is refused rather than passed on.
export function psQuote(value) {
  const s = String(value ?? "");
  if (CONTROL.test(s)) throw new Error("A PowerShell literal cannot hold a control character.");
  return `'${s.replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;
}

// A tab or conversation id as a folder name: letters, digits, `.`, `_` and `-`; the rest `_`.
export function folderName(id) {
  const name = String(id ?? "").replace(/[^A-Za-z0-9._-]/g, "_");
  if (!name || name === "." || name === "..") throw new Error(`No folder name in "${id}".`);
  return name;
}

// The PowerShell (-STA) that reads the clipboard: files copied in Explorer print as
// `file<TAB><path>` lines; else an image is saved as the next free paste-<n>.png in
// %TEMP%\backlog-herdr\<folder> and prints as `image<TAB><path>`; else it exits 3.
export function clipboardScript(folder) {
  const under = psQuote(`${ROOT_FOLDER}\\${folderName(folder)}`);
  return [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
    "Add-Type -AssemblyName System.Windows.Forms, System.Drawing",
    "$files = [Windows.Forms.Clipboard]::GetFileDropList()",
    "if ($files.Count -gt 0) { foreach ($f in $files) { \"file`t$f\" }; exit 0 }",
    "$img = [Windows.Forms.Clipboard]::GetImage()",
    "if (-not $img) { exit 3 }",
    `$d = Join-Path $env:TEMP ${under}`,
    "New-Item -ItemType Directory -Force -Path $d | Out-Null",
    "$n = 1; while (Test-Path -LiteralPath (Join-Path $d \"paste-$n.png\")) { $n++ }",
    "$p = Join-Path $d \"paste-$n.png\"",
    "$img.Save($p, [Drawing.Imaging.ImageFormat]::Png); $img.Dispose()",
    "\"image`t$p\"",
  ].join("; ");
}

// clipboardScript's output: the saved image's path, or the copied files.
export function clipboardResult(stdout) {
  const out = { image: null, files: [] };
  for (const line of String(stdout ?? "").split(/\r?\n/)) {
    const m = /^(image|file)\t(.+)$/.exec(line);
    if (!m) continue;
    if (m[1] === "image") out.image = m[2].trim();
    else out.files.push(m[2].trim());
  }
  return out;
}

// Where a file goes in a dev container: /tmp, under a unique prefix, its name kept to safe characters.
export function containerTarget(path, unique) {
  const name = nameOf(path).replace(/[^A-Za-z0-9._-]/g, "_") || "file";
  return `/tmp/herdr-${unique}-${name}`;
}

// `docker cp`'s arguments, for exec without a shell.
export function dockerCopyArgs(path, container, target) {
  if (!container) throw new Error("No container to copy into.");
  if (!path || String(path).startsWith("-")) throw new Error(`Not a path to copy: ${path}`);
  return ["cp", path, `${container}:${target}`];
}

// One pass over the folders under %TEMP%\backlog-herdr: those not in `keep` (the live tabs' and
// conversations' folder names) are suspected, and removed when the pass before suspected them
// too, so a tab or a start the listing has not caught up with yet keeps its folder.
export function sweep(names, keep, suspects) {
  const before = new Set(Array.isArray(suspects) ? suspects : []);
  const remove = [];
  const next = [];
  for (const name of Array.isArray(names) ? names : []) {
    if (keep.has(name)) continue;
    (before.has(name) ? remove : next).push(name);
  }
  return { remove, suspects: next };
}
