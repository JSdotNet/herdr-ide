// Which files a mod may hand to the desktop, and the command that opens one. The canonical copy is
// backlog-evidence's; backlog-chat carries it byte for byte (tests/shared-copies.test.mjs), since a
// mod imports only its own folder. Free of herdr; backlog-evidence/evidence.test.mjs holds this.

// The kinds of file Open hands to the desktop's default app: what a run leaves as evidence. Any other
// kind — an executable, a script, a shortcut (.bat .cmd .exe .ps1 .js .vbs .hta .lnk .url …), or one
// not named here — would be run rather than shown, so it is refused and Copy path offered instead.
const OPENABLE = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "webm", "mp4", "trx", "tap", "xml", "json", "txt", "md", "log", "patch", "diff", "html", "zip"]);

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
