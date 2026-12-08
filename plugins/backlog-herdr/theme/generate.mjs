// Writes backlog-theme.js, the module every Backlog herdr mod imports, from the design tokens in
// components.css, copies it into each local mod's folder (a mod imports only its own folder), and
// sets the Backlog layout's theme, colours and fonts from the same values.
//
//   node plugins/backlog-herdr/theme/generate.mjs           regenerate both
//   node plugins/backlog-herdr/theme/generate.mjs --check   exit 1 when either is stale
//
// The stylesheet's :root block is the authority; a token here names the custom property it is
// read from, var() references are followed, and rem becomes px at 16px, the size herdr draws at.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..", "..");
export const STYLESHEET = path.join(ROOT, "src", "Core", "Backlog.UI.Components", "wwwroot", "components.css");
export const MODULE = path.join(HERE, "backlog-theme.js");
export const HELPERS = path.join(HERE, "helpers.js");
export const LAYOUT = path.join(HERE, "..", "layouts", "backlog.json");
export const LOCK = path.join(HERE, "..", "mods.lock.json");

// A herdr mod imports only from its own folder, so each of our mods carries a copy of the module,
// byte for byte: every `local:` mod mods.lock.json lists.
export function modCopies() {
  const lock = JSON.parse(fs.readFileSync(LOCK, "utf8"));
  return lock
    .filter((entry) => entry.kind === "mod" && String(entry.source).startsWith("local:"))
    .map((entry) => path.join(HERE, "..", entry.source.slice("local:".length), "backlog-theme.js"));
}

const REM = 16;

// group → key → [custom property, kind]. Kinds: color (as written), px (rem or px to px), number,
// em (a number of em), family (the first family of the stack).
export const TOKENS = {
  colors: {
    background: ["--color-background", "color"],
    backgroundAlt: ["--color-background-alt", "color"],
    backgroundRaised: ["--color-background-raised", "color"],
    backgroundOverlay: ["--color-background-overlay", "color"],
    border: ["--color-border", "color"],
    borderStrong: ["--color-border-strong", "color"],
    borderFocus: ["--color-border-focus", "color"],
    primary: ["--color-primary", "color"],
    primaryLight: ["--color-primary-light", "color"],
    primaryDark: ["--color-primary-dark", "color"],
    secondary: ["--color-secondary", "color"],
    textPrimary: ["--color-text-primary", "color"],
    textSecondary: ["--color-text-secondary", "color"],
    textDisabled: ["--color-text-disabled", "color"],
    textInverse: ["--color-text-inverse", "color"],
    textLink: ["--color-text-link", "color"],
    success: ["--color-success", "color"],
    successText: ["--color-success-text", "color"],
    warning: ["--color-warning", "color"],
    error: ["--color-error", "color"],
    errorText: ["--color-error-text", "color"],
    info: ["--color-info", "color"],
  },
  // The four agent states as the design draws them, each a hue the stylesheet already carries:
  // working teal, needs you orange, done the success ink, idle slate.
  state: {
    working: ["--color-band-2", "color"],
    needsYou: ["--color-band-4", "color"],
    done: ["--color-success-text", "color"],
    idle: ["--color-band-5", "color"],
  },
  fonts: {
    base: ["--font-family-base", "family"],
    heading: ["--font-family-heading", "family"],
    mono: ["--font-family-mono", "family"],
  },
  fontStacks: {
    base: ["--font-family-base", "stack"],
    heading: ["--font-family-heading", "stack"],
    mono: ["--font-family-mono", "stack"],
  },
  fontSize: {
    "2xs": ["--font-size-2xs", "px"],
    xs: ["--font-size-xs", "px"],
    sm: ["--font-size-sm", "px"],
    base: ["--font-size-base", "px"],
    lg: ["--font-size-lg", "px"],
    xl: ["--font-size-xl", "px"],
    "2xl": ["--font-size-2xl", "px"],
    "3xl": ["--font-size-3xl", "px"],
    "4xl": ["--font-size-4xl", "px"],
  },
  fontWeight: {
    normal: ["--font-weight-normal", "number"],
    medium: ["--font-weight-medium", "number"],
    semibold: ["--font-weight-semibold", "number"],
    bold: ["--font-weight-bold", "number"],
  },
  lineHeight: {
    tight: ["--line-height-tight", "number"],
    normal: ["--line-height-normal", "number"],
  },
  letterSpacing: {
    widest: ["--letter-spacing-widest", "em"],
  },
  spacing: {
    "2xs": ["--spacing-2xs", "px"],
    xs: ["--spacing-xs", "px"],
    sm: ["--spacing-sm", "px"],
    md: ["--spacing-md", "px"],
    lg: ["--spacing-lg", "px"],
    xl: ["--spacing-xl", "px"],
  },
  radius: {
    none: ["--border-radius-none", "px"],
    sm: ["--border-radius-sm", "px"],
    md: ["--border-radius-md", "px"],
    lg: ["--border-radius-lg", "px"],
    full: ["--border-radius-full", "px"],
  },
  borderWidth: {
    default: ["--border-width", "px"],
    2: ["--border-width-2", "px"],
    4: ["--border-width-4", "px"],
  },
};

// herdr's theme colour names (its layout `colors`) → the token each takes.
export const HERDR_COLORS = {
  background: "colors.background",
  canvas: "colors.background",
  chrome: "colors.backgroundAlt",
  surface: "colors.backgroundAlt",
  popover: "colors.backgroundRaised",
  raised: "colors.backgroundRaised",
  hover: "colors.backgroundRaised",
  selected: "colors.backgroundRaised",
  border: "colors.border",
  input: "colors.border",
  foreground: "colors.textPrimary",
  muted: "colors.textSecondary",
  dim: "colors.textDisabled",
  accent: "colors.primary",
  accent_foreground: "colors.textInverse",
  solid: "colors.primary",
  solid_foreground: "colors.textInverse",
  working: "state.working",
  blocked: "state.needsYou",
  done: "state.done",
  idle: "state.idle",
  unknown: "colors.secondary",
};

// herdr's dark built-in theme the colours override; its ANSI palette stays.
export const HERDR_THEME = "graphite";

// The custom properties of the stylesheet's first :root block, as written.
export function readRoot(css) {
  const text = css.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const start = text.search(/:root\s*\{/);
  if (start < 0) throw new Error("components.css has no :root block");
  const open = text.indexOf("{", start);
  const close = text.indexOf("}", open);
  const props = new Map();
  for (const m of text.slice(open + 1, close).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) props.set(m[1], m[2].trim());
  return props;
}

// A property's value with every var() followed.
export function resolve(props, name, seen = new Set()) {
  if (seen.has(name)) throw new Error(`${name} refers to itself`);
  const raw = props.get(name);
  if (raw === undefined) throw new Error(`components.css declares no ${name}`);
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolve(props, ref[1], new Set([...seen, name])) : raw;
}

export function convert(value, kind, name) {
  switch (kind) {
    case "color":
      return value;
    case "stack":
      return value;
    case "family":
      return value.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
    case "number":
      return Number(value);
    case "em": {
      const m = value.match(/^(-?[\d.]+)em$/);
      if (!m) throw new Error(`${name} is not in em: ${value}`);
      return Number(m[1]);
    }
    case "px": {
      if (value === "0") return 0;
      const m = value.match(/^(-?[\d.]+)(rem|px)$/);
      if (!m) throw new Error(`${name} is not in rem or px: ${value}`);
      return m[2] === "rem" ? Number(m[1]) * REM : Number(m[1]);
    }
    default:
      throw new Error(`unknown kind ${kind}`);
  }
}

// { group: { key: value } } for every token, read from the stylesheet.
export function tokenValues(css) {
  const props = readRoot(css);
  const out = {};
  for (const [group, keys] of Object.entries(TOKENS)) {
    out[group] = {};
    for (const [key, [name, kind]] of Object.entries(keys)) out[group][key] = convert(resolve(props, name), kind, name);
  }
  return out;
}

export function herdrColors(values) {
  const out = {};
  for (const [name, ref] of Object.entries(HERDR_COLORS)) {
    const [group, key] = ref.split(".");
    out[name] = values[group][key];
  }
  return out;
}

const object = (value) => JSON.stringify(value, null, 2);
const oneLine = (value) => `{ ${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;

export function buildModule(css, helpers) {
  const values = tokenValues(css);
  const source = {};
  for (const [group, keys] of Object.entries(TOKENS)) for (const [key, [name]] of Object.entries(keys)) source[`${group}.${key}`] = name;
  const lines = [
    "// GENERATED by plugins/backlog-herdr/theme/generate.mjs from",
    "// src/Core/Backlog.UI.Components/wwwroot/components.css — do not edit. Change the stylesheet's",
    "// tokens or theme/helpers.js, then run `node plugins/backlog-herdr/theme/generate.mjs`.",
    "//",
    "// Backlog's dark design tokens for herdr mods: colours, the Inter, Poppins and Fira Code",
    "// families, type sizes, spacing and radii in px, the state colours for working, needs you, done",
    "// and idle, herdr's theme colour names, and helpers for a row, a badge, a section header, a",
    "// button and an inline message. A mod imports only its own folder, so every local mod carries a copy of this file.",
    "",
  ];
  for (const group of Object.keys(TOKENS)) lines.push(`export const ${group} = Object.freeze(${object(values[group])});`, "");
  lines.push("// herdr's theme colour names, as layouts/backlog.json sets them.");
  lines.push(`export const herdr = Object.freeze({ theme: ${JSON.stringify(HERDR_THEME)}, colors: Object.freeze(${object(herdrColors(values))}), font: fonts.mono, ui_font: fonts.base });`, "");
  lines.push("// The stylesheet custom property behind each token, so a test can hold the two together.");
  lines.push(`export const SOURCE = Object.freeze(${object(source)});`, "");
  const body = helpers.replace(/\r\n/g, "\n").replace(/^import [^\n]*\n/m, "").replace(/^\n+/, "");
  return `${lines.join("\n")}${body.endsWith("\n") ? body : `${body}\n`}`;
}

const LOOK_KEYS = ["theme", "colors", "font", "ui_font"];

// The layout with its root's theme, colours and fonts set; every other line kept as it is.
export function buildLayout(layout, css) {
  const values = tokenValues(css);
  const eol = layout.includes("\r\n") ? "\r\n" : "\n";
  const lines = layout.split(/\r?\n/).filter((line) => !LOOK_KEYS.some((key) => line.startsWith(`  "${key}": `)));
  const anchor = lines.findIndex((line) => line.startsWith('  "type": '));
  if (anchor < 0) throw new Error("layouts/backlog.json's root has no type line");
  const look = [
    `  "theme": ${JSON.stringify(HERDR_THEME)},`,
    `  "colors": ${oneLine(herdrColors(values))},`,
    `  "font": ${JSON.stringify(values.fonts.mono)},`,
    `  "ui_font": ${JSON.stringify(values.fonts.base)},`,
  ];
  lines.splice(anchor + 1, 0, ...look);
  return lines.join(eol);
}

export function generate({ check = false } = {}) {
  const css = fs.readFileSync(STYLESHEET, "utf8");
  const module = buildModule(css, fs.readFileSync(HELPERS, "utf8"));
  const wanted = [
    [MODULE, module],
    ...modCopies().map((copy) => [copy, module]),
    [LAYOUT, buildLayout(fs.readFileSync(LAYOUT, "utf8"), css)],
  ];
  const stale = [];
  for (const [file, text] of wanted) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (current?.replace(/\r\n/g, "\n") === text.replace(/\r\n/g, "\n")) continue;
    stale.push(path.relative(ROOT, file));
    if (!check) fs.writeFileSync(file, text);
  }
  return stale;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const stale = generate({ check });
  if (check && stale.length > 0) {
    console.error(`Stale, run node plugins/backlog-herdr/theme/generate.mjs: ${stale.join(", ")}`);
    process.exit(1);
  }
  console.log(stale.length === 0 ? "Up to date." : `Wrote ${stale.join(", ")}`);
}
