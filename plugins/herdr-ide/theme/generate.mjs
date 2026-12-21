// Writes backlog-theme.js, the module every Backlog herdr mod imports, from the plugin's own design
// tokens in tokens.json, copies it into each local mod's folder (a mod imports only its own
// folder), and sets the Backlog layout's theme, colours and fonts from the same values.
//
//   node plugins/backlog-herdr/theme/generate.mjs           regenerate both
//   node plugins/backlog-herdr/theme/generate.mjs --check   exit 1 when either is stale
//
// tokens.json is the authority: the plugin owns its look and follows no other source. Its values
// are as herdr draws them — colours as written, sizes in px, weights and line heights as numbers,
// letter spacing in em, a font as its first family and a stack as CSS writes it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN = path.resolve(HERE, "..");
export const TOKENS_FILE = path.join(HERE, "tokens.json");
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

// The groups tokens.json holds, in the order the module exports them, and the kind of value each
// takes. state is the four agent states as the design draws them: working teal, needs you orange,
// done the success ink, idle slate.
export const GROUPS = {
  colors: "color",
  state: "color",
  fonts: "family",
  fontStacks: "stack",
  fontSize: "px",
  fontWeight: "number",
  lineHeight: "number",
  letterSpacing: "number",
  spacing: "px",
  radius: "px",
  borderWidth: "px",
};

const COLOR = /^(#[0-9A-Fa-f]{6}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\))$/;

// tokens.json read and held to GROUPS: every group present and no other, each value of its kind.
export function readTokens(text) {
  const tokens = JSON.parse(text);
  const groups = Object.keys(tokens);
  const wanted = Object.keys(GROUPS);
  if (groups.join() !== wanted.join()) throw new Error(`tokens.json holds ${groups.join(", ")}, not ${wanted.join(", ")}`);
  for (const [group, kind] of Object.entries(GROUPS)) {
    const values = tokens[group];
    if (!values || typeof values !== "object" || Array.isArray(values) || Object.keys(values).length === 0) throw new Error(`tokens.json: ${group} is no group of tokens`);
    for (const [key, value] of Object.entries(values)) {
      const ok = kind === "color" ? typeof value === "string" && COLOR.test(value)
        : kind === "family" || kind === "stack" ? typeof value === "string" && value.trim() !== ""
        : typeof value === "number" && Number.isFinite(value) && (kind !== "px" || value >= 0);
      if (!ok) throw new Error(`tokens.json: ${group}.${key} is not a ${kind}: ${JSON.stringify(value)}`);
    }
  }
  return tokens;
}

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

export function herdrColors(values) {
  const out = {};
  for (const [name, ref] of Object.entries(HERDR_COLORS)) {
    const [group, key] = ref.split(".");
    if (values[group]?.[key] === undefined) throw new Error(`herdr's ${name} takes ${ref}, which tokens.json does not hold`);
    out[name] = values[group][key];
  }
  return out;
}

const object = (value) => JSON.stringify(value, null, 2);
const oneLine = (value) => `{ ${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;

export function buildModule(tokensText, helpers) {
  const values = readTokens(tokensText);
  const lines = [
    "// GENERATED by plugins/backlog-herdr/theme/generate.mjs from theme/tokens.json — do not edit.",
    "// Change tokens.json or theme/helpers.js, then run `node plugins/backlog-herdr/theme/generate.mjs`.",
    "//",
    "// Backlog's dark design tokens for herdr mods: colours, the Inter, Poppins and Fira Code",
    "// families, type sizes, spacing and radii in px, the state colours for working, needs you, done",
    "// and idle, herdr's theme colour names, and helpers for a row, a badge, a section header, a",
    "// button and an inline message. A mod imports only its own folder, so every local mod carries a copy of this file.",
    "",
  ];
  for (const group of Object.keys(GROUPS)) lines.push(`export const ${group} = Object.freeze(${object(values[group])});`, "");
  lines.push("// herdr's theme colour names, as layouts/backlog.json sets them.");
  lines.push(`export const herdr = Object.freeze({ theme: ${JSON.stringify(HERDR_THEME)}, colors: Object.freeze(${object(herdrColors(values))}), font: fonts.mono, ui_font: fonts.base });`, "");
  const body = helpers.replace(/\r\n/g, "\n").replace(/^import [^\n]*\n/m, "").replace(/^\n+/, "");
  return `${lines.join("\n")}${body.endsWith("\n") ? body : `${body}\n`}`;
}

const LOOK_KEYS = ["theme", "colors", "font", "ui_font"];

// The layout with its root's theme, colours and fonts set; every other line kept as it is.
export function buildLayout(layout, tokensText) {
  const values = readTokens(tokensText);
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
  const tokens = fs.readFileSync(TOKENS_FILE, "utf8");
  const module = buildModule(tokens, fs.readFileSync(HELPERS, "utf8"));
  const wanted = [
    [MODULE, module],
    ...modCopies().map((copy) => [copy, module]),
    [LAYOUT, buildLayout(fs.readFileSync(LAYOUT, "utf8"), tokens)],
  ];
  const stale = [];
  for (const [file, text] of wanted) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (current?.replace(/\r\n/g, "\n") === text.replace(/\r\n/g, "\n")) continue;
    stale.push(path.relative(PLUGIN, file));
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
