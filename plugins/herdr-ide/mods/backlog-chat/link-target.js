// What a link in the chat's text opens, free of herdr so `node --test link-target.test.mjs` can hold
// it. herdr's cx.open_url takes only http and https, so main.js opens a file's link itself.
import { hostPath, isImagePath } from "./image-view.js";

// A path with its "." and ".." taken out, forward slashes.
function normalised(path) {
  const root = /^(?:[A-Za-z]:)?\//.exec(path)[0];
  const parts = [];
  for (const part of path.slice(root.length).split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return root + parts.join("/");
}

const decoded = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

// { kind: "web", url }, { kind: "image", path }, { kind: "file", path, line? } with `path`
// absolute, or null for what the
// chat opens nothing for: another scheme, or a file on another computer (Windows would sign in to a
// server the text names). `folder` is what a relative path starts from,
// `home` what "~/" stands for.
export function linkTarget(link, { folder, home, windows }) {
  const url = String(link ?? "").trim();
  if (/^https?:\/\//i.test(url)) return { kind: "web", url };
  // "a.js:42", "a.js:42:7", "a.js:42-50" and "a.js#L42" all go to line 42.
  const line = Number(/#L(\d+)/.exec(url)?.[1] ?? /:(\d+)(?:-\d+)?(?::\d+(?:-\d+)?)?$/.exec(url.replace(/#.*$/, ""))?.[1]) || null;
  let path = url.replace(/#.*$/, "").replace(/(?::\d+(?:-\d+)?){1,2}$/, "");
  const file = /^file:\/\/(?:localhost(?=\/))?(\/.*|[A-Za-z]:\/.*)$/i.exec(path);
  if (file) path = file[1];
  else if (/^[A-Za-z][\w+.-]*:/.test(path) && !/^[A-Za-z]:[\\/]/.test(path)) return null;
  path = decoded(path);
  if (windows) path = path.replace(/\\/g, "/").replace(/^\/(?=[A-Za-z]:\/)/, "");
  if (path.startsWith("~/")) path = `${windows ? String(home).replace(/\\/g, "/") : home}${path.slice(1)}`;
  if (!path || /[\x00-\x1f]/.test(path) || /^[\\/]{2}/.test(path)) return null;
  if (!/^(?:[A-Za-z]:)?\//.test(path)) {
    const from = windows ? String(folder ?? "").replace(/\\/g, "/") : String(folder ?? "");
    if (!/^(?:[A-Za-z]:)?\/(?!\/)/.test(from)) return null;
    path = `${from}/${path}`;
  }
  path = normalised(hostPath(path, windows));
  if (isImagePath(path)) return { kind: "image", path };
  return { kind: "file", path, ...(line ? { line } : {}) };
}
