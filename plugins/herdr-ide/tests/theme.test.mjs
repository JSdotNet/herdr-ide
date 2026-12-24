// backlog-theme.js against tokens.json, the plugin's own design tokens it is generated from.
//   node --test plugins/herdr-ide/tests/theme.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as theme from "../theme/backlog-theme.js";
import { buildLayout, buildModule, GROUPS, HELPERS, LAYOUT, modCopies, MODULE, readTokens, TOKENS_FILE } from "../theme/generate.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tokensText = fs.readFileSync(TOKENS_FILE, "utf8");
const tokens = JSON.parse(tokensText);
const lf = (text) => text.replace(/\r\n/g, "\n");

test("the module exports every group of tokens.json with its values, and no other token", () => {
  for (const group of Object.keys(GROUPS)) assert.deepEqual({ ...theme[group] }, tokens[group], group);
  assert.ok(Object.values(tokens).reduce((n, g) => n + Object.keys(g).length, 0) >= 60);
  assert.equal("SOURCE" in theme, false, "no token names a source outside the plugin");
});

test("tokens.json refuses a missing group, an extra group and a value of the wrong kind", () => {
  const without = { ...tokens };
  delete without.radius;
  assert.throws(() => readTokens(JSON.stringify(without)), /radius/);
  assert.throws(() => readTokens(JSON.stringify({ ...tokens, extra: { a: 1 } })), /extra/);
  assert.throws(() => readTokens(JSON.stringify({ ...tokens, colors: { ...tokens.colors, primary: "yellow" } })), /colors\.primary/);
  assert.throws(() => readTokens(JSON.stringify({ ...tokens, spacing: { ...tokens.spacing, sm: "8px" } })), /spacing\.sm/);
});

test("nothing in the theme reads a file outside the plugin", () => {
  for (const file of ["theme/generate.mjs", "theme/helpers.js", "theme/backlog-theme.js"]) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.doesNotMatch(text, /components\.css|src\/Core/, file);
  }
});

test("the families are Inter, Poppins and Fira Code", () => {
  assert.deepEqual({ ...theme.fonts }, { base: "Inter", heading: "Poppins", mono: "Fira Code" });
});

test("the state colours are the design's: working teal, needs you orange, done green, idle slate", () => {
  assert.deepEqual({ ...theme.state }, { working: "#7FD1C1", needsYou: "#F0A868", done: "#72C086", idle: "#8595AD" });
});

test("every herdr theme colour is a #rrggbb from the module's tokens", () => {
  const values = new Set([...Object.values(theme.colors), ...Object.values(theme.state)]);
  for (const [name, value] of Object.entries(theme.herdr.colors)) {
    assert.match(value, /^#[0-9A-Fa-f]{6}$/, name);
    assert.ok(values.has(value), `${name} ${value} is no token`);
  }
  assert.equal(theme.herdr.colors.blocked, theme.state.needsYou);
});

test("the module and the layout are what generate.mjs writes from tokens.json", () => {
  assert.equal(lf(fs.readFileSync(MODULE, "utf8")), buildModule(tokensText, fs.readFileSync(HELPERS, "utf8")), "run node plugins/herdr-ide/theme/generate.mjs");
  const layout = fs.readFileSync(LAYOUT, "utf8");
  assert.equal(lf(layout), lf(buildLayout(layout, tokensText)), "run node plugins/herdr-ide/theme/generate.mjs");
});

test("layouts/backlog.json sets the theme, the colours and the fonts from the module", () => {
  const root = JSON.parse(fs.readFileSync(LAYOUT, "utf8"));
  assert.equal(root.theme, theme.herdr.theme);
  assert.deepEqual(root.colors, { ...theme.herdr.colors });
  assert.equal(root.font, "Fira Code");
  assert.equal(root.ui_font, "Inter");
});

test("a change in tokens.json reaches the module and the layout", () => {
  const changed = JSON.stringify({ ...tokens, colors: { ...tokens.colors, primary: "#123456" } });
  assert.match(buildModule(changed, ""), /"primary": "#123456"/);
  assert.match(buildModule(changed, ""), /"textLink": "#F2C14E"/);
  assert.match(buildLayout(fs.readFileSync(LAYOUT, "utf8"), changed), /"accent": "#123456"/);
});

test("every local mod mods.lock.json lists gets a copy, and the lock keeps herdr's three kinds", () => {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "mods.lock.json"), "utf8"));
  // The person's install-herdr.ps1 refuses any other kind.
  for (const entry of lock) assert.ok(["mod", "layout", "file"].includes(entry.kind), `${entry.name}: kind ${entry.kind}`);
  const copies = modCopies();
  assert.equal(copies.length, lock.filter((e) => e.kind === "mod" && e.source.startsWith("local:")).length);
  for (const copy of copies) assert.equal(path.basename(copy), "backlog-theme.js");
});

// A stand-in for a gpui-kit element: records each styling call.
function element() {
  const calls = [];
  const el = new Proxy({}, {
    get(_t, name) {
      if (name === "calls") return calls;
      return (...args) => {
        if (name === "when") return args[0] ? args[1](el) : el;
        if (name === "hover") {
          const inner = element();
          args[0](inner);
          calls.push(["hover", inner.calls]);
        } else calls.push([name, ...args]);
        return el;
      };
    },
  });
  return el;
}
const callOf = (el, name) => el.calls.find((c) => c[0] === name);

test("row: 30px, the body ink, the raised surface when selected", () => {
  const plain = theme.row(element());
  assert.deepEqual(callOf(plain, "h"), ["h", 30]);
  assert.deepEqual(callOf(plain, "text_color"), ["text_color", theme.colors.textPrimary]);
  assert.equal(callOf(plain, "bg"), undefined);
  assert.deepEqual(callOf(plain, "hover")[1], [["bg", theme.colors.backgroundRaised]]);
  assert.deepEqual(callOf(theme.row(element(), { selected: true }), "bg"), ["bg", theme.colors.backgroundRaised]);
  assert.equal(callOf(theme.row(element(), { hover: false }), "hover"), undefined);
});

test("badge: a pill in the state colour with inverse ink; needs you by default", () => {
  const needs = theme.badge(element());
  assert.deepEqual(callOf(needs, "bg"), ["bg", theme.state.needsYou]);
  assert.deepEqual(callOf(needs, "rounded"), ["rounded", theme.radius.full]);
  assert.deepEqual(callOf(needs, "text_color"), ["text_color", theme.colors.textInverse]);
  assert.deepEqual(callOf(theme.badge(element(), { tone: "working" }), "bg"), ["bg", theme.state.working]);
  assert.deepEqual(callOf(theme.badge(element(), { tone: "blocked" }), "bg"), ["bg", theme.state.needsYou]);
});

test("section header: 11px semibold secondary caps", () => {
  const header = theme.sectionHeader(element(), "2 · agents");
  assert.deepEqual(callOf(header, "text_size"), ["text_size", 11]);
  assert.deepEqual(callOf(header, "font_weight"), ["font_weight", theme.fontWeight.semibold]);
  assert.deepEqual(callOf(header, "text_color"), ["text_color", theme.colors.textSecondary]);
  assert.deepEqual(callOf(header, "child"), ["child", "2 · AGENTS"]);
  assert.equal(callOf(theme.sectionHeader(element()), "child"), undefined);
});

test("button: outlined by default, the brand fill when primary", () => {
  const plain = theme.button(element());
  assert.deepEqual(callOf(plain, "border_color"), ["border_color", theme.colors.border]);
  assert.deepEqual(callOf(plain, "text_color"), ["text_color", theme.colors.textPrimary]);
  const primary = theme.button(element(), { primary: true });
  assert.deepEqual(callOf(primary, "bg"), ["bg", theme.colors.primary]);
  assert.deepEqual(callOf(primary, "text_color"), ["text_color", theme.colors.textInverse]);
  assert.deepEqual(callOf(primary, "hover")[1], [["bg", theme.colors.primaryLight]]);
});

test("message: each tone's surface, edge and marker ink, and its own glyph; any other tone is an error", () => {
  const tones = {
    error: [theme.colors.error, theme.colors.errorText, "✕"],
    warning: [theme.colors.warning, theme.state.needsYou, "!"],
    info: [theme.colors.info, theme.state.working, "i"],
  };
  for (const [tone, [surface, ink, glyph]] of Object.entries(tones)) {
    assert.deepEqual({ ...theme.messageTone(tone) }, { surface, ink, glyph }, tone);
    const marker = element();
    const strip = theme.message(element(), { tone, marker });
    assert.deepEqual(callOf(strip, "bg"), ["bg", surface], tone);
    assert.deepEqual(callOf(strip, "border_color"), ["border_color", ink], tone);
    assert.deepEqual(callOf(strip, "text_color"), ["text_color", theme.colors.textPrimary], tone);
    assert.equal(strip.calls.filter((c) => c[0] === "child")[0][1], marker, `${tone}: the marker leads`);
    assert.deepEqual(callOf(marker, "border_color"), ["border_color", ink], tone);
    assert.deepEqual(callOf(marker, "text_color"), ["text_color", ink], tone);
    assert.deepEqual(callOf(marker, "rounded"), ["rounded", theme.radius.full], tone);
    assert.deepEqual(callOf(marker, "child"), ["child", glyph], tone);
  }
  assert.equal(new Set(Object.values(tones).map(([, , glyph]) => glyph)).size, 3, "every tone has its own glyph");
  assert.deepEqual(theme.messageTone("nonsense"), theme.messageTone("error"));
  assert.deepEqual(callOf(theme.message(element()), "bg"), ["bg", theme.colors.error]);
  assert.deepEqual(callOf(theme.message(element(), { tone: "nonsense" }), "border_color"), ["border_color", theme.colors.errorText]);
  assert.equal(callOf(theme.message(element()), "child"), undefined, "no marker without one passed");
});

test("stateColor maps herdr's states and falls back to idle", () => {
  assert.equal(theme.stateColor("working"), theme.state.working);
  assert.equal(theme.stateColor("blocked"), theme.state.needsYou);
  assert.equal(theme.stateColor("done"), theme.state.done);
  assert.equal(theme.stateColor("nonsense"), theme.state.idle);
});

test("palette: Backlog's colour for every herdr name, whatever theme herdr picked", () => {
  const picked = { background: "#ffffff", foreground: "#000000", accent: "#0000ff", ansi: ["#111111"], selection: "#222222" };
  const t = theme.palette(picked);
  for (const [name, value] of Object.entries(theme.herdr.colors)) assert.equal(t[name], value, name);
  assert.deepEqual(t.ansi, picked.ansi);
  assert.equal(t.selection, picked.selection);
  assert.equal(t.strong, theme.colors.borderStrong);
  assert.equal(t.warning, theme.colors.warning);
  assert.equal(t.errorText, theme.colors.errorText);
  assert.equal(t.info, theme.colors.info);
  assert.equal(theme.palette().background, theme.colors.background);
});

// Every local mod draws in Backlog's look: it imports its copy of the theme and reads herdr's
// theme only through palette(), never bare.
test("every local mod draws from the theme module, not herdr's theme alone", () => {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "mods.lock.json"), "utf8"));
  const mods = lock.filter((e) => e.kind === "mod" && e.source.startsWith("local:"));
  assert.ok(mods.length > 0);
  for (const mod of mods) {
    const folder = path.join(ROOT, mod.source.slice("local:".length));
    const sources = fs.readdirSync(folder).filter((f) => f.endsWith(".js") && f !== "backlog-theme.js")
      .map((f) => [f, fs.readFileSync(path.join(folder, f), "utf8")]);
    const main = sources.find(([f]) => f === "main.js")?.[1] ?? "";
    assert.match(main, /from "\.\/backlog-theme\.js"/, `${mod.name}/main.js imports ./backlog-theme.js`);
    for (const [file, text] of sources) {
      const bare = text.split("\n").filter((line) => /\btheme\(\)/.test(line) && !/[pP]alette\(theme\(\)\)/.test(line) && !/^\s*\/\//.test(line));
      assert.deepEqual(bare, [], `${mod.name}/${file} reads herdr's theme() outside palette()`);
    }
  }
});

// An item and its handler, driven as herdr drives on_hover, with a timer that runs on demand.
function hovering(options) {
  const view = {};
  const timers = [];
  const cx = { redraws: 0, notify() { this.redraws++; }, timer: { after: (ms, fn) => timers.push(fn) } };
  const item = (key) => {
    let handler;
    theme.hoverItem({ on_hover(fn) { handler = fn; return this; } }, view, key, options);
    return (over) => handler(over, cx);
  };
  return { view, cx, item, rest: () => timers.splice(0).forEach((fn) => fn(cx)) };
}

test("hoverItem: the item under the pointer is the hovered one, whichever of leave and enter comes first", () => {
  const { view, cx, item } = hovering();
  const [a, b] = [item("a"), item("b")];
  a(true);
  assert.equal(view.hovered, "a");
  b(true);
  a(false);
  assert.equal(view.hovered, "b");
  assert.equal(cx.redraws, 2);
  b(false);
  assert.equal(view.hovered, null);
});

test("hoverItem: with restMs, items passing under the pointer redraw nothing until it rests", () => {
  const { view, cx, item, rest } = hovering({ restMs: 80 });
  const [a, b] = [item("a"), item("b")];
  a(true);
  a(false);
  b(true);
  assert.equal(cx.redraws, 0);
  rest();
  assert.equal(view.hovered, "b");
  assert.equal(cx.redraws, 1);
});

test("hoverButton: transparent at rest, so it keeps its place", () => {
  const el = { opacity(v) { this.value = v; return this; } };
  assert.equal(theme.hoverButton(el, false).value, 0);
  assert.equal(theme.hoverButton(el, true).value, 1);
});

test("the Activity pane and the chat show an item's button on hover, a tick and an open menu keeping theirs", () => {
  const session = fs.readFileSync(path.join(ROOT, "mods/backlog-session/main.js"), "utf8");
  assert.match(session, /hoverButton\(div\(\)\.id\(id\), done \|\| this\.hovered === item\)/);
  assert.match(session, /hoverButton\(div\(\)\.id\(`\$\{id\}-more`\), this\.hovered === id \|\| this\.menu === `\$\{id\}-menu`\)/);
  const chat = fs.readFileSync(path.join(ROOT, "mods/backlog-chat/main.js"), "utf8");
  assert.match(chat, /hoverButton\(div\(\)\.id\(`fork-\$\{i\}`\), this\.hovered === `mine-\$\{i\}`\)/);
  assert.match(chat, /hoverButton\(div\(\)\.id\(id\), done \|\| this\.hovered === id\)/);
});
