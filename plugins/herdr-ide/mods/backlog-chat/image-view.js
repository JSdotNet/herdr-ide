// The image viewer's logic, free of herdr so `node --test image-view.test.mjs` can hold it: which
// image paths a conversation names (the person's `[Image: …]` lines, a tool call's input and its
// result), how an image fits the viewer, where a pointer lands on the image, the strokes drawn
// over it, an image's pixel size from its first bytes, and which copies a viewer left behind.
// ./image-viewer.js draws the viewer from these; main.js finds the paths in the transcript.

const IMAGE_EXT = "png|jpe?g|gif|webp|bmp";
// `[Image: <path>]`, as the chat and New session send an attachment (./attachments.js).
const IMAGE_LINE = /\[Image:\s*([^\]\r\n]+?)\s*\]/g;
// An absolute image path in free text: `C:\…\x.png` or `C:/…/x.png`, or `/…/x.png`. No spaces
// (a path with one comes through `[Image: …]`); quotes, brackets and the like end it.
const WINDOWS_PATH = new RegExp(String.raw`(?<![\w/\\])[A-Za-z]:[\\/](?:[^\s"'\x60<>|*?\[\]()]*[\\/])?[^\s"'\x60<>|*?\[\]()\\/]+\.(?:${IMAGE_EXT})(?!\w|\.\w)`, "gi");
const POSIX_PATH = new RegExp(String.raw`(?<![\w.:/\\~-])\/(?:[^\s"'\x60<>|*?:\[\]()\\/]+\/)*[^\s"'\x60<>|*?:\[\]()\\/]+\.(?:${IMAGE_EXT})(?!\w|\.\w)`, "gi");
const IS_IMAGE = new RegExp(String.raw`\.(?:${IMAGE_EXT})$`, "i");
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\/)/;

// The input fields a tool names a file in: Read's and Edit's file_path, a screenshot's path.
const PATH_FIELDS = ["file_path", "filePath", "path", "image_path", "imagePath", "screenshot", "filename", "output"];

// Whether a path names an image the viewer shows.
export const isImagePath = (path) => IS_IMAGE.test(String(path ?? ""));

const keyOf = (path) => String(path).replace(/\\/g, "/").toLowerCase();

// Each path once, in order (on Windows `C:\A` and `c:/a` are one).
function unique(paths) {
  const seen = new Set();
  return paths.filter((p) => {
    const key = keyOf(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The absolute image paths a piece of text names: its `[Image: …]` lines first, then any other.
export function imagePathsIn(text) {
  const s = String(text ?? "");
  if (!s) return [];
  const found = [];
  for (const m of s.matchAll(IMAGE_LINE)) if (ABSOLUTE.test(m[1]) && IS_IMAGE.test(m[1])) found.push(m[1].trim());
  const rest = s.replace(IMAGE_LINE, " ");
  for (const m of rest.matchAll(WINDOWS_PATH)) found.push(m[0]);
  for (const m of rest.matchAll(POSIX_PATH)) found.push(m[0]);
  return unique(found);
}

// The image paths a tool call names: an input field that is one (Read of a .png), any other its
// input's text holds (a Bash command, a script), then what its result printed (a screenshot's path).
export function imagePathsOfTool(item) {
  const input = item?.input && typeof item.input === "object" ? item.input : {};
  const named = PATH_FIELDS.map((k) => input[k]).filter((v) => typeof v === "string" && ABSOLUTE.test(v.trim()) && IS_IMAGE.test(v.trim())).map((v) => v.trim());
  const texts = Object.values(input).filter((v) => typeof v === "string");
  return unique([...named, ...texts.flatMap(imagePathsIn), ...imagePathsIn(typeof item?.result === "string" ? item.result : "")]);
}

// A path as this computer opens it: on Windows Git Bash's `/c/Users/…` is `C:/Users/…`.
export function hostPath(path, windows) {
  const p = String(path ?? "").trim();
  if (!windows) return p;
  const m = /^\/([A-Za-z])\/(.*)$/.exec(p);
  return m ? `${m[1].toUpperCase()}:/${m[2]}` : p;
}

// The image's size in a box: its aspect kept, never larger than its own pixels. `scale` is view
// px per image px.
export function fitSize(image, box) {
  const w = Number(image?.width), h = Number(image?.height);
  const bw = Math.max(0, Number(box?.w) || 0), bh = Math.max(0, Number(box?.h) || 0);
  if (!(w > 0 && h > 0) || !(bw > 0 && bh > 0)) return { w: 0, h: 0, scale: 0 };
  const scale = Math.min(1, bw / w, bh / h);
  return { w: w * scale, h: h * scale, scale };
}

// A point in the fitted view as image pixels, kept on the image.
export function toImage(point, scale, image) {
  if (!point || !(scale > 0)) return null;
  const clamp = (v, max) => Math.min(Math.max(v, 0), max);
  return { x: clamp(point.x / scale, image.width), y: clamp(point.y / scale, image.height) };
}

// An image point in the fitted view.
export function toView(point, scale) {
  return { x: point.x * scale, y: point.y * scale };
}

// The pens the toolbar offers, red the default.
export const PENS = Object.freeze([
  Object.freeze({ id: "red", label: "Red", color: "#ff3b30" }),
  Object.freeze({ id: "yellow", label: "Yellow", color: "#ffcc00" }),
  Object.freeze({ id: "green", label: "Green", color: "#34c759" }),
  Object.freeze({ id: "blue", label: "Blue", color: "#0a84ff" }),
]);
// A stroke's width on screen, px; kept in image pixels, so it burns in as wide as it was drawn.
export const PEN_WIDTH = 4;

// The strokes drawn over an image, in image pixels: { strokes: [{ color, width, points: [[x, y]…] }],
// drawing } — `drawing` the one the pointer is still drawing. Each step answers a new state.
export const noStrokes = () => ({ strokes: [], drawing: null });

export function beginStroke(state, point, { color, width }) {
  if (!point) return state;
  return { strokes: state.strokes, drawing: { color, width, points: [[point.x, point.y]] } };
}

// A point joins the stroke once it is `minStep` image px from the last one, so a slow drag does
// not pile up points.
export function extendStroke(state, point, minStep = 0) {
  const d = state.drawing;
  if (!d || !point) return state;
  const [lx, ly] = d.points[d.points.length - 1];
  if (Math.hypot(point.x - lx, point.y - ly) < minStep) return state;
  return { strokes: state.strokes, drawing: { ...d, points: [...d.points, [point.x, point.y]] } };
}

export function endStroke(state) {
  if (!state.drawing) return state;
  return { strokes: [...state.strokes, state.drawing], drawing: null };
}

export function undoStroke(state) {
  return { strokes: state.strokes.slice(0, -1), drawing: null };
}

export const clearStrokes = () => noStrokes();

// The strokes shown: the finished ones and the one being drawn.
export const shownStrokes = (state) => (state.drawing ? [...state.strokes, state.drawing] : state.strokes);

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const i32le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

// Bytes from hex, as the copy helper hands an image's first bytes back.
export function fromHex(hex) {
  const text = String(hex ?? "").replace(/[^0-9a-f]/gi, "");
  const bytes = new Uint8Array(text.length >> 1);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

// An image's pixel size from its first bytes — PNG, GIF, JPEG, WebP (as backlog-evidence's
// evidence.js reads them) and BMP — null when the header is none of them or cut short.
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
    return null;
  }
  // BMP: BITMAPINFOHEADER and later; a negative height is a top-down bitmap.
  if (b.length >= 26 && ascii(b, 0, 2) === "BM" && i32le(b, 14) >= 40) return size(i32le(b, 18), Math.abs(i32le(b, 22)));
  return null;
}

// A viewer's copy folder name: `view-<base36 time>-<n>`, so a later sweep knows its age.
export const copyFolderName = (now, n) => `view-${Math.floor(now).toString(36)}-${n}`;

// The copy folders a viewer left behind — herdr quit, or the overlay closed without its close
// running — older than `maxAge` ms; a younger one may be another viewer's, still open.
export function staleCopies(names, now, maxAge) {
  return (Array.isArray(names) ? names : []).filter((name) => {
    const m = /^view-([0-9a-z]+)-\d+$/.exec(name);
    if (!m) return false;
    const at = parseInt(m[1], 36);
    return Number.isFinite(at) && now - at > maxAge;
  });
}
