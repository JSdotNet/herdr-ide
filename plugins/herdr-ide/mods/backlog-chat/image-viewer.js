// The image viewer: a dialog of this mod (main.js routes props().imageViewer here, as backlog-changes
// routes its changeNote) that shows one image fitted to the dialog — its aspect kept, never past
// 100 % — and lets the person draw over it. Opened from an image attachment's chip, here and in
// New session (backlog-sessions opens this same overlay), already drawing; from an image path the
// transcript names, view-only with an Annotate button.
//
// props().imageViewer: { path, folder, request, mode: "view" | "annotate", canAnnotate }.
// - The image is copied under <appHome>/data/backlog-chat/view-<time>-<n>/ (GPUI's image() loads
//   only from the app's own folder, as backlog-evidence's previews do) and sized from its first
//   bytes; the copy goes when the dialog closes, and a copy older than an hour, left by a viewer
//   that never closed, on the next viewer's start. A file that is gone or no image shows a message.
// - Strokes are freehand, left button drag, in one of four pens (red first), kept in the image's
//   own pixels (./image-view.js) so they burn in where they were drawn; Undo drops the last, Clear
//   all of them.
// - Save writes a new PNG with the strokes burned in, by PowerShell's System.Drawing
//   (./attachments.js annotateScript, run from a .ps1 beside the copy so no stroke count meets the
//   command line's limit), as %TEMP%\backlog-herdr\<folder>\<stem>-annotated[-n].png — never over
//   an existing file — then hands { id: request, from, to } to the opener under the shared
//   ANNOTATED key and closes. Cancel, the header's × or Esc changes nothing.

import { div, image, PathBuilder } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { mkdir, readdir, rmdir, unlink, writeFile } from "fs/promises";
import { appHome, checking, closeOverlay, exec, setShared, settings, theme, readTextFile } from "herdr";
import { palette } from "./backlog-theme.js";
import { ANNOTATED, annotateScript, clipboardResult, nameOf } from "./attachments.js";
import {
  PENS, PEN_WIDTH, beginStroke, clearStrokes, copyFolderName, endStroke, extendStroke, fitSize, fromHex, imageSize, noStrokes,
  shownStrokes, staleCopies, toImage, undoStroke,
} from "./image-view.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-chat", { appHome, checking, exec, readTextFile });

const COPIES = "data/backlog-chat";
// The first bytes read back for the image's size; an image larger than MAX_BYTES is not copied.
const HEAD_BYTES = 256 * 1024;
const MAX_BYTES = 64 * 1024 * 1024;
// A copy older than this is a closed viewer's.
const STALE_MS = 3_600_000;
// A drag adds a point once it moved this far on screen, px.
const STEP = 2;
const EXEC_MS = 20_000;
const SAVE_MS = 60_000;

// The copy, run by node off the UI thread: argv src dest head max. Answers { hex } (the copy's
// first bytes) or { error: "missing" | "large" | <message> }.
const COPY = [
  "(()=>{const fs=require('fs');const [src,dest,head,max]=process.argv.slice(1);const out=(v)=>process.stdout.write(JSON.stringify(v));",
  "try{let s;try{s=fs.statSync(src)}catch{out({error:'missing'});return}if(!s.isFile()){out({error:'missing'});return}",
  "if(s.size>+max){out({error:'large'});return}fs.copyFileSync(src,dest);const fd=fs.openSync(dest,'r');",
  "try{const b=Buffer.alloc(+head);out({hex:b.subarray(0,fs.readSync(fd,b,0,+head,0)).toString('hex')})}finally{fs.closeSync(fd)}",
  "}catch(e){out({error:String(e&&e.message||e)})}})()",
].join("");

const slash = (path) => String(path).replace(/\\/g, "/");
const appZoom = () => Number(settings()?.zoom) || 1;
const copiesRoot = () => `${slash(appHome())}/${COPIES}`;
let copies = 0;

// A copy's folder holds its image and, once saved, its script; herdr's fs/promises has no recursive rm.
async function dropCopy(dir) {
  if (!dir) return;
  for (const name of await readdir(dir).catch(() => [])) await unlink(`${dir}/${name}`).catch(() => {});
  await rmdir(dir).catch(() => {});
}

const button = (t, id, label, action, { enabled = true, strong = false, tip = null } = {}) => div().id(id).flex_none().px(10).py(4).rounded(6).text_size(12)
  .text_color(!enabled ? t.dim : strong ? t.solid_foreground : t.foreground)
  .bg(!enabled ? t.background : strong ? t.solid : t.raised)
  .when(Boolean(tip), (el) => el.tooltip(tip))
  .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click(action))
  .child(label);

export default class ImageViewer {
  init(p, cx) {
    const v = p.imageViewer ?? {};
    this.id = p.overlay;
    this.path = String(v.path ?? "");
    this.name = nameOf(this.path) || "Image";
    this.folder = v.folder ?? null;
    this.request = v.request ?? null;
    this.canAnnotate = Boolean(v.canAnnotate && this.folder && this.request);
    // Opened view-only, Cancel goes back to viewing; opened drawing, it closes.
    this.startedDrawing = v.mode === "annotate" && this.canAnnotate;
    this.drawing = this.startedDrawing;
    this.pen = PENS[0];
    this.ink = noStrokes();
    // The copy shown: { dir, file, asset, width, height }; the box the image fits in, px.
    this.image = null;
    this.error = null;
    this.box = null;
    this.saving = false;
    this.problem = null;
    // Each finished stroke's path, built once per scale.
    this.built = new WeakMap();
    this.closed = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.load();
      cx.notify();
    });
  }

  // The image copied under the app's folder and sized; a leftover copy older than an hour swept first.
  async load() {
    const root = copiesRoot();
    for (const name of staleCopies(await readdir(root).catch(() => []), Date.now(), STALE_MS)) await dropCopy(`${root}/${name}`);
    if (!this.path) { this.error = "No image to show."; return; }
    const folder = copyFolderName(Date.now(), ++copies);
    const dir = `${root}/${folder}`;
    const file = `${dir}/${this.name.replace(/[^\w.-]+/g, "_").slice(-120) || "image"}`;
    try {
      await mkdir(dir, { recursive: true });
      const r = await exec("node", ["-e", COPY, this.path, file, String(HEAD_BYTES), String(MAX_BYTES)], { timeout: EXEC_MS })
        .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
      let got = null;
      try { got = r.code === 0 ? JSON.parse(r.stdout) : null; } catch {}
      if (!got) throw new Error(`The image could not be read: ${String(r.stderr || `exit ${r.code}`).trim().slice(0, 200)}`);
      if (got.error === "missing") throw new Error("This image is no longer there.");
      if (got.error === "large") throw new Error("This image is too large to show here.");
      if (got.error) throw new Error(`The image could not be read: ${String(got.error).slice(0, 200)}`);
      const size = imageSize(fromHex(got.hex));
      if (!size) throw new Error("This file is not an image the viewer can show (PNG, JPEG, GIF, WebP or BMP).");
      if (this.closed) throw new Error("closed");
      this.image = { dir, file, asset: `${COPIES}/${folder}/${nameOf(file)}`, ...size };
    } catch (e) {
      unexpected("load image", e);
      await dropCopy(dir);
      this.error = String(e?.message ?? e);
    }
  }

  // The dialog closing, by a button or Esc: the copy goes with it.
  async close() {
    this.closed = true;
    await dropCopy(this.image?.dir);
  }

  // A pointer's place on the image, in the dialog's px, from where the press found the image.
  at(e) {
    const z = appZoom();
    if (!this.origin || !e?.position) return null;
    return { x: (e.position.x - this.origin.x) / z, y: (e.position.y - this.origin.y) / z };
  }

  down(e, fit, cx) {
    if (!this.drawing || this.saving || !e?.position) return;
    const local = e.local_position ?? (e.bounds ? { x: e.position.x - e.bounds.x, y: e.position.y - e.bounds.y } : null);
    if (!local) return;
    this.origin = { x: e.position.x - local.x, y: e.position.y - local.y };
    this.ink = beginStroke(this.ink, toImage(this.at(e), fit.scale, this.image), { color: this.pen.color, width: PEN_WIDTH / fit.scale });
    cx.notify();
  }

  move(e, fit, cx) {
    if (!this.ink.drawing) return;
    // A move with the left button no longer held ends a stroke whose release was missed.
    if (e.pressed_button !== "left") return this.up(cx);
    const next = extendStroke(this.ink, toImage(this.at(e), fit.scale, this.image), STEP / fit.scale);
    if (next !== this.ink) { this.ink = next; cx.notify(); }
  }

  up(cx) {
    if (!this.ink.drawing) return;
    this.ink = endStroke(this.ink);
    cx.notify();
  }

  save(cx) {
    if (!this.ink.strokes.length || this.saving || !this.image) return;
    this.saving = true;
    this.problem = null;
    cx.notify();
    const { dir, file } = this.image;
    cx.spawn(async (cx) => {
      try {
        const script = annotateScript({ source: file, folder: this.folder, strokes: this.ink.strokes });
        const ps1 = `${dir}/annotate.ps1`;
        // With a BOM, so Windows PowerShell reads a non-ASCII path in it as UTF-8.
        await writeFile(ps1, `\uFEFF${script}`);
        const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ps1], { timeout: SAVE_MS })
          .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
        const to = r.code === 0 ? clipboardResult(r.stdout).image : null;
        if (!to) throw new Error(`Couldn't save the annotated image: ${String(r.stderr || `exit ${r.code}`).trim().slice(0, 300)}`);
        setShared(ANNOTATED, { id: this.request, from: this.path, to, at: Date.now() });
        this.saving = false;
        closeOverlay(this.id);
      } catch (e) {
        unexpected("save image", e);
        this.problem = String(e?.message ?? e);
        this.saving = false;
      }
      cx.notify();
    });
  }

  cancel(cx) {
    if (!this.startedDrawing) {
      this.drawing = false;
      this.ink = clearStrokes();
      this.problem = null;
      return cx.notify();
    }
    closeOverlay(this.id);
  }

  // One stroke as a path at the view's scale: a polyline, or a dot for a single point.
  strokePath(s, scale) {
    const kept = this.built.get(s);
    if (kept?.scale === scale) return kept.path;
    const pts = s.points.map(([x, y]) => [x * scale, y * scale]);
    const w = Math.max(1, s.width * scale);
    let path;
    if (pts.length === 1) {
      const [cx, cy] = pts[0];
      const ring = Array.from({ length: 16 }, (_, k) => [cx + (w / 2) * Math.cos((k * Math.PI) / 8), cy + (w / 2) * Math.sin((k * Math.PI) / 8)]);
      path = PathBuilder.fill().add_polygon(ring, true).build();
    } else {
      const b = PathBuilder.stroke(w);
      b.move_to(pts[0][0], pts[0][1]);
      for (const [x, y] of pts.slice(1)) b.line_to(x, y);
      path = b.build();
    }
    // The stroke being drawn grows each move: only a finished one is kept.
    if (s !== this.ink.drawing) this.built.set(s, { scale, path });
    return path;
  }

  canvas(t) {
    const measured = (el) => el.id("image-canvas").flex_1().min_h(0).w_full().relative().overflow_hidden().rounded(6).bg(t.background)
      .on_size_change((size, cx) => {
        const z = appZoom();
        const next = { w: size.width / z, h: size.height / z };
        const was = this.box;
        if (was && Math.abs(was.w - next.w) < 0.5 && Math.abs(was.h - next.h) < 0.5) return;
        this.box = next;
        cx.notify();
      });
    const note = (text, color) => measured(h_flex()).items_center().justify_center().p(16).child(div().text_size(13).text_color(color).child(text));
    if (this.error) return note(this.error, t.errorText);
    if (!this.image) return note("Loading…", t.dim);
    const fit = fitSize(this.image, this.box);
    if (!fit.scale) return measured(h_flex());
    const frame = div().id("image-frame").relative().flex_none().w(fit.w).h(fit.h)
      .child(image(this.image.asset).absolute().top(0).left(0).w(fit.w).h(fit.h))
      .children(shownStrokes(this.ink).map((s) => window.paint_path(this.strokePath(s, fit.scale), s.color).absolute().top(0).left(0).size_full()))
      .when(this.drawing, (el) => el.cursor_crosshair()
        .on_mouse_down("left", (e, cx) => this.down(e, fit, cx))
        .on_window_mouse_move((e, cx) => this.move(e, fit, cx))
        .on_window_mouse_up("left", (_e, cx) => this.up(cx)));
    return measured(h_flex()).items_center().justify_center().child(frame);
  }

  pens(t) {
    return h_flex().gap(6).items_center().children(PENS.map((pen) => div().id(`pen-${pen.id}`).flex_none().size(20).rounded(10).cursor_pointer()
      .bg(pen.color).border(2).border_color(pen === this.pen ? t.foreground : t.background)
      .tooltip(`${pen.label} pen`)
      .on_click((_e, cx) => { this.pen = pen; cx.notify(); })));
  }

  // The header's ×, there while viewing and drawing alike: it closes the dialog and, like Esc, drops
  // strokes not saved. Off while a save runs, as Cancel is.
  closeButton(t) {
    return h_flex().id("close-viewer").flex_none().size(24).items_center().justify_center().rounded(5).text_size(20).text_color(t.muted)
      .tooltip("Close (Esc)")
      .when(!this.saving, (el) => el.cursor_pointer().hover((s) => s.bg(t.background).text_color(t.foreground)).on_click(() => closeOverlay(this.id)))
      .child("×");
  }

  render(_cx) {
    const t = palette(theme());
    const fit = this.image ? fitSize(this.image, this.box) : null;
    const info = this.image ? `${this.image.width}×${this.image.height}${fit?.scale ? ` · ${Math.round(fit.scale * 100)} %` : ""}` : "";
    const strokes = this.ink.strokes.length;
    const footer = this.drawing
      ? h_flex().gap(8).items_center()
        .child(this.pens(t))
        .child(button(t, "undo", "Undo", (_e, cx) => { this.ink = undoStroke(this.ink); cx.notify(); }, { enabled: strokes > 0 && !this.saving }))
        .child(button(t, "clear", "Clear", (_e, cx) => { this.ink = clearStrokes(); cx.notify(); }, { enabled: strokes > 0 && !this.saving }))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(this.problem ? t.errorText : t.dim)
          .child(this.problem ?? "Drag to draw. Save attaches a copy with your drawing; the original stays as it is."))
        .child(button(t, "cancel", "Cancel", (_e, cx) => this.cancel(cx), { enabled: !this.saving }))
        .child(button(t, "save", this.saving ? "Saving…" : "Save", (_e, cx) => this.save(cx), { enabled: strokes > 0 && !this.saving, strong: true }))
      : h_flex().gap(8).items_center()
        .child(div().flex_1())
        .when(this.canAnnotate && Boolean(this.image), (el) => el.child(button(t, "annotate", "Annotate",
          (_e, cx) => { this.drawing = true; cx.notify(); }, { tip: "Draw on a copy of this image and attach it to your next message" })))
        .child(button(t, "close", "Close", () => closeOverlay(this.id), { strong: true }));
    return v_flex().id("image-viewer").size_full().min_h(0).p(12).gap(8).bg(t.popover).text_color(t.foreground).text_size(12.5)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().font_semibold().text_size(14).child(this.name))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).tooltip(this.path).child(this.path))
        .when(Boolean(info), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.muted).child(info)))
        .child(this.closeButton(t)))
      .child(this.canvas(t))
      .child(footer);
  }
}
