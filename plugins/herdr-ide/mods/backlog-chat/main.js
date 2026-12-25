// Claude Code as a chat. Shows one Claude agent's conversation, read from Claude's own transcript
// (~/.claude/projects/<folder>/<session>.jsonl), and types what you write into its terminal.
// The terminal stays the real Claude: when it asks something (a permission), the bottom of its
// screen shows here with buttons that press its keys. props: { terminal } (else the shown tab's
// Claude agent). A dev container's Claude (docker exec ... claude) is read through docker.
//
// backlog-chat: Herdr Zoo's claude-chat with Backlog's parts (CHANGES.md). It follows the menu's
// selected session (backlog.selected), names it in the header with its prefix and state, and
// shows a question Backlog holds for it as a card answered through answer_question, so the same
// question answered on the phone or in the Backlog app closes the card (./session.js). Over the box
// it shows the session's delivery run waiting at Personal Validation, with Approve (./gate-bar.js).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, TextareaState, Textarea, InputState, Input, Popover, Popup, ScrollHandle, Scrollbar,
  SliderState, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { readFile, readdir, exists, writeFile, unlink } from "fs/promises";
import os from "os";
import { Buffer } from "buffer";
import { agents, terminals, panes, focused, props, layout, hc, exec, home, run, theme, settings, watchFolder, shared, setShared, openOverlay, appHome, readTextFile, writeTextFile, fonts, checking, pickFiles, pickFolder, notify, window as app } from "herdr";
// Backlog's look (../../theme): herdr's own `fonts()` keeps its name, so the theme's families come in as backlogFonts.
import { design, fonts as backlogFonts, hoverButton, hoverItem, message as messageStyle, palette } from "./backlog-theme.js";
import { claudeFoldersReader, repositoryOfOrigin } from "./agent-settings.js";
import { claudeFiles, sessionFolders, transcriptIn } from "./claude-files.js";
import COMMANDS from "./commands.js";
import * as ask from "./question.js";
import { BacklogClient } from "./backlog.js";
import { SHARED as NEEDS_YOU, answerArgs, without } from "./needs-you.js";
import { APPROVAL_SHOWN_MS, approveGate, boxUp, branchAndPullRequest, ownRun, placesReader } from "./gate.js";
import { gateBar, gateKey, ownsGate } from "./gate-bar.js";
import { SELECTED, followed, titleParts, subtitle, sessionTitle, repositoryFor, questionsFor, bellSaysNone, pickBlocker, NO_CLAUDE, pinnedPrompts, promptLine } from "./session.js";
import { cleanScreen, promptGone, pickMono, widestLine, screenChanged, modeFrom, modeName, launchMode, modeChoices, modeLabel, turnOver, screenHeight, SCREEN_LINE, SCREEN_PAD } from "./screen.js";
import { slashAt, sameSlash, parseSkillListing, matchSlash, plusMenu, pluginRows, pluginSkills, insertAt, fileRef } from "./composer.js";
import { discoverSkills } from "./skills.js";
import { VOICE_TOOLTIP, voiceNote, voiceScript } from "./voice.js";
import { deliveryCommands, isDeliveryRun } from "./delivery-card.js";
import { backgroundTitles, gateText, onlyBackground, statusLine } from "./status-line.js";
import { RunFiles } from "./runs.js";
import { awaitsValidation } from "./run-state.js";
import { queuePick, cancelPick, queuedFor, statusOf, idleSince, canApply, nextPick, prune, queuedLabel, QUEUED_FOOTER, QUEUED_TOOLTIP } from "./deferred-picks.js";
import { ANNOTATED, annotatedFor, attachmentsFrom, clipboardResult, clipboardScript, composeMessage, containerTarget, dockerCopyArgs, viewerRequestId, nameOf, withAttachments, withReplacedAttachment, withoutAttachment } from "./attachments.js";
import ImageViewer from "./image-viewer.js";
import { hostPath, imagePathsIn, imagePathsOfTool } from "./image-view.js";
import { linkTarget } from "./link-target.js";
import { openCommand } from "./open-file.js";
import { AGENT_TOOLS, GROUPS, GROUP_DEFAULTS, collapseRuns, filterTip, forgetRuns, groupTip, groupsChanged, lookGroups, lookReset, runKey, runSummary, seekRows } from "./filter.js";
import { GOTO, GOTO_EXACT_MS, GOTO_MS, deliveries, findSend, senderBadge } from "./sender.js";
import { MODELS, MODEL_LIST, modelName } from "./models.js";
import { closesFence, fenceOpener, hardBreaks, linkCodePaths, linkPullRequests, recommendationRanges } from "./markdown.js";

// Backlog's open questions are read at most this often while the chat shows; after a failure (the
// app closed, the grant revoked) it backs off. Titles change rarely.
const BACKLOG_MS = 5_000;
const BACKLOG_RETRY_MS = 30_000;
const TITLES_MS = 60_000;
// The shown session's delivery run, for the gate bar and the line over the box: its files are read
// again this often, its worktree's runs listed this often, and its pull request asked for this often, only at the gate.
const GATE_MS = 3_000;
const GATE_LIST_MS = 15_000;
const GATE_PR_MS = 60_000;

const CLAUDE = `${home()}/.claude`;
// The skills cache's key: the Claude folder (null for ~/.claude) and the session folder together.
const diskKey = (claude, folder) => `${claude ?? CLAUDE}|${folder}`;
// Every Claude folder a session may run under: ~/.claude, then each account's in the Backlog agent
// settings (./agent-settings.js claudeFoldersReader, backlog-agents' copy), read again at most every 30 s.
const claudeFoldersNow = claudeFoldersReader({ read: (path) => readTextFile(path), appHome, home: home() });
// Those folders' files, an account's outside home included (./claude-files.js, backlog-agents' copy).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });
const runFiles = new RunFiles({ files: claudeFs, exec, home: home() });
const placesOfFolder = placesReader(exec);
// The chat's look, shared by every copy and kept across restarts; the ⚙ popup changes it.
// size: the message text in px (the rest scales with it); font: "ui", "mono" (the terminals') or a family on this computer;
// width: "full" or "narrow" (a readable column); groups: each tool group's rows "show" or
// "collapse" (./filter.js GROUPS; the header's filter dropdown changes them);
// accent: a key of ACCENTS; mine (your messages): "box", "tint" or "bar"; bg: the color
// behind the messages, "theme" or a "#rrggbb"; fg: the text color, "theme" or a "#rrggbb" (a picked
// accent, "#rrggbb" background or text color is the whole app's: syncColors);
// space: "tight", "normal" or "roomy" between them.
const LOOK = "chat.look";
// The Chat / Terminal stack, for the tab bar and the agents list to flip ahead of a tab switch.
const VIEWS = "chat.views";
const FLIPPED = "chat.flipped";
// history: earlier turns "fold" (one row each) or "show"; pins: the first and last prompt under the
// header on "two" lines or side by side on "one".
const LOOK_DEFAULT = { size: 13, font: "ui", width: "full", history: "fold", accent: "theme", mine: "box", bg: "theme", fg: "theme", space: "normal", pins: "two" };
const HEX = /^#[0-9a-f]{6}$/i;
// Ready-made picks beside the hex boxes: dark and light backgrounds, and text for either.
// Four each, so a row stays one line: the dial (the last swatch) does any other color.
const BGS = { "#0d1117": "Night", "#1e1e1e": "Charcoal", "#22201c": "Coffee", "#f6f1e7": "Paper" };
const FGS = { "#e6edf3": "Soft white", "#c9d1d9": "Gray", "#f0dfbf": "Cream", "#24292f": "Ink" };
const ACCENTS = { "#d97757": "Claude", "#4f8cff": "Blue", "#3fb950": "Green", "#a371f7": "Purple" };
// An accent saved by name (until 2026-11-17 it was one of these keys, never a hex).
const ACCENT_NAMES = { claude: "#d97757", blue: "#4f8cff", green: "#3fb950", purple: "#a371f7", pink: "#f778ba" };
// A bg saved as a theme surface ("chrome", "canvas": pills dropped 2026-11-17) reads as the theme's.
// accent, bg and fg come out as "theme" or a "#rrggbb". groups comes out whole (lookGroups),
// from a look saved before them (until 2026-12-16: `tools` "show" or "hide") too; `tools` is
// dropped, so the next save keeps the groups instead.
const chatLook = () => {
  const stored = shared(LOOK) ?? {};
  const look = { ...LOOK_DEFAULT, ...stored, groups: lookGroups(stored) };
  delete look.tools;
  look.accent = ACCENT_NAMES[look.accent] ?? look.accent;
  for (const key of ["accent", "bg", "fg"]) if (!HEX.test(look[key])) look[key] = "theme";
  return look;
};
// The color dial's math: h 0–360, s and l 0–100.
function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (!d) return [0, 0, Math.round(l * 100)];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}
// The font families on this computer, for the ⚙ popup's list and for a saved pick: one this
// computer no longer has (shared state outlives an uninstall) reads as Sans. Asked again once
// for a name not found, since a font can be installed while Herdr runs.
// The ⚙ popup's font list draws this many rows, and as many again each time the wheel turns down
// over it (so the rows are there before the scroll reaches them); a new search starts over.
const FONT_PAGE = 40;
let FAMILIES = null, missed = null;
const hasFont = (name) => {
  if (!FAMILIES || (!FAMILIES.includes(name) && missed !== name)) { FAMILIES = fonts(); missed = name; }
  return FAMILIES.includes(name);
};
// The code face (./screen.js pickMono), picked again only when hasFont reads the families again
// (a face installed while Herdr runs counts from then, or from the next start), and a character's
// width in any of them as a share of the text size: Fira Code and Courier New advance 0.6,
// Cascadia Mono 0.586 and Consolas 0.55, so 0.62 leaves room and a line is never cut short.
const MONO_CHAR = 0.62;
let MONO = null, monoFrom = null;
const monoFace = () => {
  if (!FAMILIES) FAMILIES = fonts();
  if (monoFrom !== FAMILIES) { MONO = pickMono(FAMILIES, backlogFonts.mono); monoFrom = FAMILIES; }
  return MONO;
};
const ownFont = (look) => !["ui", "mono"].includes(look.font) && hasFont(look.font);
const GLOBAL = ["fg", "bg", "accent"];
const setLook = (change) => {
  setShared(LOOK, change ? { ...chatLook(), ...change } : null);
  if (!change || GLOBAL.some((key) => key in change)) syncColors();
};
// The ⚙ Reset: every choice back to its default but the tool groups and the pins (./filter.js lookReset).
const resetLook = () => {
  setShared(LOOK, lookReset(shared(LOOK)));
  syncColors();
};
const mix = (a, b, k) => "#" + [1, 3, 5].map((i) =>
  Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
// The picked colors are the whole app's, not just the chat's (a purple chat beside a black
// sidebar looked bad; the user's report 2026-11-17): the theme colors the look stands for.
// A picked background brings the surfaces around it, since Herdr derives those from the
// theme file, not from an overridden `background` (probed: the sidebar and bars stayed black):
// bars and the canvas a little deeper, raised things a little toward white (black on a light pick).
// Terminal palettes for a background the theme's own doesn't suit (a dark theme's pale ANSI
// colors on Paper were unreadable, the user's screenshot 2026-11-17): light = GitHub's light
// scheme, dark = its dark one, ansi0..ansi15.
const ANSI = {
  light: ["#24292f", "#cf222e", "#116329", "#9a6700", "#0969da", "#8250df", "#1b7c83", "#6e7781",
    "#57606a", "#a40e26", "#1a7f37", "#7d4e00", "#218bff", "#a475f9", "#3192aa", "#8c959f"],
  dark: ["#484f58", "#ff7b72", "#3fb950", "#d29922", "#58a6ff", "#bc8cff", "#39c5cf", "#b1bac4",
    "#6e7681", "#ffa198", "#56d364", "#e3b341", "#79c0ff", "#d2a8ff", "#56d4dd", "#f0f6fc"],
};
const isDark = (color) => [1, 3, 5].reduce((n, i, j) => n + parseInt(color.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][j], 0) < 128;
function lookColors(look) {
  const out = {};
  if (HEX.test(look.fg)) out.foreground = look.fg;
  if (HEX.test(look.accent)) out.accent = look.accent;
  if (HEX.test(look.bg)) {
    const bg = look.bg.toLowerCase();
    const dark = isDark(bg);
    const ink = dark ? "#ffffff" : "#000000";
    // A light background under a dark theme (or the other way) with the text left as the
    // theme's: white text on Paper (the user's report 2026-11-17), so the text goes with the
    // background, Ink or Soft white from FGS.
    // Whether the theme itself is dark comes from its `solid` (a primary button: paper in a dark
    // theme, ink in a light one), a color the chat never writes: `foreground` is already the
    // chat's own override once written (it kept the palette from landing, 2026-11-17).
    const themeDark = HEX.test(palette(theme()).solid) ? !isDark(palette(theme()).solid) : null;
    if (themeDark !== null && themeDark !== dark) {
      if (!out.foreground) out.foreground = dark ? "#e6edf3" : "#24292f";
      ANSI[dark ? "dark" : "light"].forEach((color, i) => { out[`ansi${i}`] = color; });
      // Programs' own 24-bit colors (PowerShell's gray prompt and tables) stay pale on Paper, so
      // Herdr's minimum_contrast (text under the ratio drawn near-black/near-white) goes to 2:
      // readable in the user's terminal, 2026-11-17. Not a color: syncColors takes it out.
      out.$contrast = 2;
    }
    Object.assign(out, {
      background: bg, chrome: mix(bg, "#000000", dark ? 0.3 : 0.04), canvas: mix(bg, "#000000", dark ? 0.42 : 0.07),
      surface: mix(bg, ink, 0.05), input: mix(bg, ink, 0.05), popover: mix(bg, ink, 0.06), hover: mix(bg, ink, 0.08),
      raised: mix(bg, ink, 0.09), selected: mix(bg, ink, 0.13), border: mix(bg, ink, 0.14),
    });
  }
  return out;
}
// They go into settings.json's `colors` (message text is Herdr's TextView, which only ever takes
// the theme's foreground, so for text there was never another way). Shared `chat.wrote` is what
// the chat put there: going back to the theme's removes only those, and only if still as written,
// so colors set by hand stay. writeTextFile refuses if the file changed since it was read.
const WROTE = "chat.wrote";
const CONTRAST = "chat.contrast";
async function syncColors() {
  const path = `${appHome()}/settings.json`;
  for (let tries = 0; tries < 2; tries++) {
    const { $contrast, ...want } = lookColors(chatLook());
    // Until 2026-11-17 only the text color was written, with no record of it.
    const wrote = shared(WROTE) ?? (want.foreground ? { foreground: want.foreground } : {});
    const text = await readTextFile(path);
    const s = JSON.parse(text ?? "{}");
    const colors = { ...(s.colors ?? {}) };
    for (const [key, value] of Object.entries(wrote)) if (!(key in want) && colors[key] === value) delete colors[key];
    Object.assign(colors, want);
    // minimum_contrast: set with the palette, put back to what it was without it (the value
    // before the chat set it is kept beside the record, `$was`).
    const was = shared(CONTRAST);
    let contrast = s.minimum_contrast;
    if ($contrast && (s.minimum_contrast ?? 1) !== $contrast) contrast = $contrast;
    else if (!$contrast && was && s.minimum_contrast === was.set) contrast = was.$was;
    const same = JSON.stringify(colors) === JSON.stringify(s.colors ?? {}) && contrast === s.minimum_contrast;
    if (same && JSON.stringify(wrote) === JSON.stringify(want)) return;
    if (!same) {
      if (Object.keys(colors).length) s.colors = colors;
      else delete s.colors;
      if (contrast !== s.minimum_contrast) {
        if ($contrast) setShared(CONTRAST, { set: $contrast, $was: s.minimum_contrast });
        else setShared(CONTRAST, null);
        if (contrast === undefined) delete s.minimum_contrast;
        else s.minimum_contrast = contrast;
      }
      try {
        await writeTextFile(path, JSON.stringify(s, null, 2) + "\n", text);
      } catch { continue; }
    }
    setShared(WROTE, want);
    return;
  }
}
syncColors().catch(() => {});
// "Claude (dev container)" in the + menu (`my-new-menu`), switched in the ⚙ popup: on = this
// computer's programs.json has the entry, so that file is the setting. On by default (the user's
// choice 2026-11-02; the space's folder must hold the .devcontainer, the standard VS Code layout): the first run
// on Windows (the command is cmd.exe) adds it, once; shared `chat.devContainer` remembers that a
// choice was made, so Off sticks. Turning it on leaves an entry edited by hand alone; off removes
// it. Herdr reloads programs.json live.
const DEV_KEY = "claude-dev-container";
const DEV_ENTRY = { name: "Claude (dev container)", icon: "icons/claude.svg", tint: false,
  run: ["cmd.exe", "/c", "devcontainer up --workspace-folder . && devcontainer exec --workspace-folder . claude"] };
// The entry as it was until 2026-11-07 (a harness-agent checkout beside the space's folder,
// which only worked because the space's folder was itself named harness-agent): an entry
// still exactly like it is moved to the new one, once; an edited one is left alone.
const OLD_RUN = ["cmd.exe", "/c", "devcontainer up --workspace-folder ..\\harness-agent && devcontainer exec --workspace-folder ..\\harness-agent claude"];
const programsPath = () => `${appHome()}/programs.json`;
async function devContainerOn() {
  return Boolean(JSON.parse((await readTextFile(programsPath())) ?? "{}").programs?.[DEV_KEY]);
}
async function setDevContainer(on) {
  for (let tries = 0; tries < 2; tries++) {
    const text = await readTextFile(programsPath());
    const p = JSON.parse(text ?? "{}");
    const programs = { ...(p.programs ?? {}) };
    const stale = on && JSON.stringify(programs[DEV_KEY]?.run) === JSON.stringify(OLD_RUN);
    if (Boolean(programs[DEV_KEY]) === on && !stale) return;
    if (on) programs[DEV_KEY] = DEV_ENTRY;
    else delete programs[DEV_KEY];
    if (Object.keys(programs).length) p.programs = programs;
    else delete p.programs;
    try {
      await writeTextFile(programsPath(), JSON.stringify(p, null, 2) + "\n", text);
      return;
    } catch (e) { if (tries) throw e; }
  }
}
const DEV_CHOICE = "chat.devContainer";
if (shared(DEV_CHOICE) == null && /^win/.test(os.platform())) {
  setShared(DEV_CHOICE, true);
  setDevContainer(true).catch(() => {});
} else if (shared(DEV_CHOICE) === true) {
  setDevContainer(true).catch(() => {}); // moves an OLD_RUN entry to the new one
}
const GAPS = { tight: 6, normal: 10, roomy: 16 };
// The theme with the chat's accent and background swapped in.
function chatTheme() {
  const t = palette(theme());
  const look = chatLook();
  const out = { ...t, accent: HEX.test(look.accent) ? look.accent : t.accent, background: HEX.test(look.bg) ? look.bg : t.background };
  // A chosen text color also makes the secondary text: the same color, fainter.
  if (HEX.test(look.fg)) Object.assign(out, { foreground: look.fg, muted: look.fg + "d9", dim: look.fg + "99" });
  return out;
}
// A color at some opacity ("26" = 15%), for 6-digit hex colors.
const fade = (color, alpha) => /^#[0-9a-f]{6}/i.test(color) ? color.slice(0, 7) + alpha : color;
// A text size from the 13 px design, scaled to the chosen size.
const px = (n) => Math.round((n * chatLook().size) / 13 * 2) / 2;
const NARROW = 820;

// The http(s) links in some markdown or plain text, in order, each once: [label](url), <url> and
// bare addresses (trailing punctuation left off). label = the address without its scheme.
const MAX_LINKS = 5;
// Run by node: exits 0 when argv names an existing file (herdr's fs reads only its own roots).
const IS_FILE = 'process.exit(require("fs").statSync(process.argv[1], { throwIfNoEntry: false })?.isFile() ? 0 : 1)';
function linksIn(text) {
  const out = [], seen = new Set();
  // Code is left out (an address there is an example, and TextView doesn't link it): fenced blocks,
  // then `spans` (not escaped backticks, \`). Then markdown's backslash escapes come off: your
  // messages are drawn escaped (plainEscape).
  text = text.replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?(^ {0,3}\1|$(?![\s\S]))/gm, " ")
    .replace(/(?<![\\`])(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, " ")
    .replace(/\\([\\`*_{}[\]()<>#+\-.!|~&])/g, "$1");
  const re =/\]\(\s*<?(https?:\/\/[^\s)>]+)|<(https?:\/\/[^\s>]+)>|(https?:\/\/[^\s<>()[\]{}"'`|\\^]+)/gi;
  for (const m of text.matchAll(re)) {
    const url = (m[1] ?? m[2] ?? m[3]).replace(/[.,;:!?*_~]+$/, "");
    // a.com and a.com/ are the same link.
    const key = url.replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ url, label: url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") });
  }
  return out;
}
// How many messages to draw at first; "Show earlier" adds this many more.
const PAGE = 120;
// How much of a local transcript is decoded and read at a time (see readAfter).
const LOAD_SLICE = 4 * 1024 * 1024;
const MAX_DETAIL = 4000;
// Bytes of a container's transcript per read (exec's output stops at 8 MiB).
const CHUNK = 4000000;
// Commands that, run bare, open a menu or a screen in Claude's terminal (the chat flips to it).
const OPENS = new Set(["add-dir", "agents", "artifacts", "color", "config", "context", "diff", "effort", "export", "help",
  "hooks", "ide", "keybindings", "list-agents", "login", "logout", "mcp", "memory", "mobile", "model", "output-style",
  "permissions", "plugin", "powerup", "radio", "rate-limit-options", "release-notes", "remote-control", "resume",
  "rewind", "skills", "status", "statusline", "tasks", "theme", "tui", "usage", "workflows"]);
// The / menu shows this many rows at a time; ↑ ↓ scroll the window over the whole match list.
const MENU_ROWS = 8;
// skills.js's file system: this machine's, a missing file null and a missing folder empty.
const DISK = {
  readText: (path) => claudeFs.readText(path),
  readdir: (path) => claudeFs.list(path),
};
// A folder's skills found on disk are read again after this long (the "+" menu reads them on open).
const DISK_MS = 60_000;

// The header's model / effort bar (see pick) names the models as ./models.js does. Its version
// numbers go stale, so only the family counts: the dropdown shows the running model's own name
// for its family, and a pick takes the family's row in Claude's list, whatever version it says.
const family = (label) => String(label ?? "").split(" ")[0];
// Claude's real list, read off its /model picker (2026-11-17: the older ones, Fable 5.1 among
// them, are behind its "More models" row), is shared as MODEL_LIST.
const MORE = "More models";
// The /model picker on a screen: its rows in order ("N.  Opus 5.5 ✔   For…"; `at` = presses of
// Down from the top row, `cursor` = the ❯ is on it, `older` = under "More models") and that
// row ("▸   More models", ▾ when open). Null when the picker isn't up: `hc read` gives the
// history too, and a chat can quote these very lines, so the picker's footer must end the screen.
function modelRows(screen) {
  const from = screen.lastIndexOf("Select model");
  if (from < 0) return null;
  const rows = [];
  let more = null;
  let at = 0;
  const lines = screen.slice(from).trimEnd().split("\n").slice(1);
  if (!/Enter to .*Esc to cancel/.test(lines[lines.length - 1] ?? "")) return null;
  for (const line of lines) {
    const r = /^\s*(❯\s*)?(\d+)\.\s+(.*?)(?:\s*✔)?(?:\s{2,}.*)?$/.exec(line);
    const m = /^\s*(❯\s*)?([▸▾])\s+More models/.exec(line);
    if (r) rows.push({ name: r[3].trim(), at: at++, cursor: Boolean(r[1]), older: Boolean(more) });
    else if (m) more = { at: at++, open: m[2] === "▾", cursor: Boolean(m[1]) };
  }
  return { rows, more };
}
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
// "claude-opus-5-5" → "Opus 5.5"; a display name stays as it is.
const modelLabel = (m) => {
  const id = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?$/.exec(m ?? "");
  return id ? `${id[1][0].toUpperCase()}${id[1].slice(1)} ${id[2]}${id[3] ? `.${id[3]}` : ""}` : m || null;
};
const modelId = (label) => label ? `claude-${label.toLowerCase().replace(/[ .]/g, "-")}` : null;

// The box can't say where its caret is, so it's taken from the edit: the end of what changed
// between the two values (where typing or a paste left it).
function caretAfter(was, now) {
  let a = 0;
  while (a < was.length && a < now.length && was[a] === now[a]) a++;
  let b = 0;
  while (b < was.length - a && b < now.length - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  return now.length - b;
}

// How tall an opened pinned prompt may be before it scrolls: px, and a share of the chat's height,
// so an opened one leaves room for a question's card in a short window (cardMax).
const PIN_MAX = 180, PIN_SHARE = 0.2;

// The header's measures, in px: its side padding, the gap between its parts, the state dot, and
// each icon with the padding around it.
const HEADER = { padX: 12, gap: 8, dot: 8, icon: 14, iconPad: 4 };

// AGENT_TOOLS (./filter.js) start a sub-agent; its card opens the sub-agent's own conversation,
// read from <session>/subagents/agent-<id>.jsonl.
// Shared: how many sub-agents each Claude agent has at work, { "<address>": n }, for my-status.
const SUBS = "chat.subs";
const CONTEXT = "chat.context";
const CONTAINERS = "chat.containers"; // { "<address>": "<container>" }, for my-status
// A sub-agent still at work: its meta doesn't say finished, and a foreground one's call isn't
// answered yet (an interrupted one's meta may never say finished).
const subRunning = (sub, tool) => !sub.finished && (tool?.result === undefined || /^Async agent launched/.test(tool.result));

// Every process by parent: its pid, when it started (ms) and its command line. To find the
// Claude under a terminal's shell.
async function children() {
  const win = /^win/.test(os.platform());
  const r = win
    ? await exec("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}|{2}|{3}' -f $_.ProcessId, $_.ParentProcessId, $(if ($_.CreationDate) { [DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds() } else { 0 }), $_.CommandLine }"])
    : await exec("ps", ["-A", "-o", "pid=,ppid=,etimes=,args="]);
  const map = new Map();
  for (const line of r.stdout.split("\n")) {
    const m = win ? /^(\d+)\|(\d+)\|(\d+)\|(.*)/.exec(line.trim()) : /^(\d+)\s+(\d+)\s+(\d+)\s+(.*)/.exec(line.trim());
    if (!m) continue;
    const p = { pid: Number(m[1]), start: win ? Number(m[3]) : Date.now() - Number(m[3]) * 1000, cmd: m[4] };
    map.set(Number(m[2]), [...(map.get(Number(m[2])) ?? []), p]);
  }
  return map;
}

// `docker exec [-u user] [-e CLAUDE_CONFIG_DIR=dir] ... <container> claude`: a dev container's
// Claude, the way the devcontainer CLI starts it. Never show this line: it carries its env.
function dockerExec(cmd) {
  if (!/docker(\.exe)?"?\s+exec\s/i.test(cmd)) return null;
  const m = /\s(\S+)\s+claude(\s|$)/.exec(cmd);
  if (!m) return null;
  return { container: m[1], user: /\s-u\s+(\S+)/.exec(cmd)?.[1] ?? null, dir: /\sCLAUDE_CONFIG_DIR=(\S+)/.exec(cmd)?.[1] ?? "" };
}

// Runs a shell script in the container, as its Claude's user. $1 is Claude's folder there.
function inDocker(where, script, ...args) {
  return exec("docker", ["exec", ...(where.user ? ["-u", where.user] : []), where.container,
    "sh", "-c", `d=\${1:-$HOME/.claude}; ${script}`, "sh", where.dir, ...args]);
}

// The claude args of a `docker exec … claude …` line, for telling execs apart.
const claudeArgs = (cmd) => (/\sclaude(\s.*)?$/.exec(cmd)?.[1] ?? "").replace(/["']/g, "").replace(/\s+/g, " ").trim();

// A container Claude's sessions/<pid>.json, if it is really this process's. The folder can be
// a volume shared by several containers, each running Claudes with the same low pids, so the
// file can be another container's (its `pidDomain` names the writer's pid namespace) or a dead
// process's with the same pid (its `procStart` is the writer's /proc/<pid>/stat start ticks).
// A good one is current: Claude rewrites it on /clear, unlike the tasks file it opened at start.
function ownSession(file, ns, ticks) {
  if (!file?.sessionId) return null;
  if (file.pidDomain && ns && !file.pidDomain.endsWith(ns)) return null;
  if (file.procStart && ticks && String(file.procStart) !== String(ticks)) return null;
  return file;
}

// The container's Claude: among the container's own `claude` processes started by an exec
// (parent pid 0) with the same args as this agent's `docker exec … claude …` (`p`), the one
// that started nearest to when the exec did (normally a second apart). The start is the
// session file's wall-clock `startedAt` when the file is the process's (`ownSession`), else
// from `ps`'s elapsed time, which drifts by hours after the computer slept (the VM's monotonic
// clock stops): on 2026-11-07 that picked a Claude 36 min off over the right one, 3 h off.
async function inContainer(where, p) {
  const args = claudeArgs(p.cmd);
  const r = await inDocker(where, 'now=$(date +%s); ps -eo pid=,ppid=,etimes=,args= | while read pid ppid et cmd; do [ "$ppid" = 0 ] && case "$cmd" in claude|"claude "*) echo "P $pid $((now-et)) $(awk "{print \\$22}" /proc/$pid/stat 2>/dev/null) $(readlink /proc/$pid/ns/pid 2>/dev/null) $cmd"; echo "F $(cat "$d/sessions/$pid.json" 2>/dev/null | tr -d "\\n")";; esac; done; true');
  const lines = r.stdout.split("\n");
  const claudes = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^P (\d+) (\d+) (\d*) (\S*) claude(.*)$/.exec(lines[i].trim());
    if (!m) continue;
    let file = null;
    try { file = lines[i + 1]?.startsWith("F ") ? ownSession(JSON.parse(lines[i + 1].slice(2)), m[4], m[3]) : null; } catch {}
    claudes.push({ pid: Number(m[1]), start: file?.startedAt ?? Number(m[2]) * 1000, args: claudeArgs(` claude${m[5]}`) });
  }
  const best = claudes.filter((c) => c.args === args)
    .sort((a, b) => Math.abs(a.start - p.start) - Math.abs(b.start - p.start) || b.pid - a.pid)[0];
  return best ? { ...where, pid: best.pid } : null;
}

// Where the Claude running in `address` keeps its session: here ({ pid, claude }: <claude>/sessions/<pid>.json,
// `claude` being ~/.claude or an account's folder), or { container, user, dir, pid } in a dev container.
// `tree` (from children()) can be shared by several lookups: it takes ~2 s on Windows.
async function locate(address, tree = null) {
  const shell = JSON.parse((await hc(["get", address, "--json"])).stdout).pid;
  // pid → the Claude folder whose sessions/ holds it.
  const known = await sessionFolders(claudeFs, await claudeFoldersNow());
  if (known.has(shell)) return { pid: shell, claude: known.get(shell) };
  tree ??= await children();
  const queue = [shell];
  // `launch`: the permission mode Claude's command line started it in, for the mode chip.
  while (queue.length) {
    for (const p of tree.get(queue.shift()) ?? []) {
      if (known.has(p.pid)) return { pid: p.pid, claude: known.get(p.pid), launch: launchMode(p.cmd) };
      const docker = dockerExec(p.cmd);
      if (docker) {
        const found = await inContainer(docker, p);
        return found && { ...found, launch: launchMode(claudeArgs(p.cmd)) };
      }
      queue.push(p.pid);
    }
  }
  return null;
}

const folderName = (cwd) => cwd.replace(/[^A-Za-z0-9]/g, "-");

// A transcript's whole lines after byte `pos`, and the byte they end at; text null if the file
// shrank, nothing new while it cannot be read (./claude-files.js readAfter). Read as bytes, decoding
// only the new part: decoding all of a 10 MB transcript on every change took Herdr's UI thread
// 60–150 ms (the bytes alone take ~25 ms). At most `max` bytes at a time (more: there's more after
// `end`): a 25 MB transcript decoded and read in one go ran past Herdr's time limit and the chat
// stayed empty (2026-10-31).
const readAfter = async (file, pos, max = Infinity) => (await claudeFs.readAfter(file, pos, max)) ?? { text: "", end: pos };

// A session's transcript, under the Claude folder it runs in.
const transcriptOf = (session, claude = CLAUDE) => transcriptIn(claudeFs, [claude], session.sessionId, session.cwd);

// A /resume typed into Claude's own prompt changes its session, but sessions/<pid>.json keeps
// the one from the last /clear (Claude 2.1.306; seen 2026-11-09: a dev-container agent /clear'd,
// then /resume'd its old chat and worked there for a day, while the chat showed the "/clear"-only
// transcript). The file does say when its status last changed (`statusUpdatedAt`): the moment
// a prompt was taken (working) or a turn ended (idle). The session the agent is on has a line
// at that moment: for a prompt, in history.jsonl (each prompt with its session id; cheap), and
// in any case in its transcript (`scan`: the transcripts in that cwd written since, their tails
// searched for a timestamp within 2 s; one shell call, dev containers only). The pick is kept
// on `where` (per agent) until the file's session changes, i.e. the next /clear, and each status
// change is looked at once.
// Dev containers share one Claude folder, so the transcripts scanned include the other
// containers' agents': on 2026-11-10 a Claude just started in one container (no transcript yet)
// showed the chat of one at work in another, which had a line within 2 s of its start. So a
// status that hasn't changed since the start is not looked at (nothing was resumed yet), and
// the sessions the other agents are on (`taken`) never count.
const HISTORY_TAIL = 65536;
async function followResume(where, file, history, scan = null, taken = null) {
  if (where.fileId !== file.sessionId) Object.assign(where, { fileId: file.sessionId, resumed: null });
  const at = file.statusUpdatedAt;
  const fresh = file.status !== "working" && file.startedAt && Math.abs(at - file.startedAt) < 3000;
  if (at && at !== where.matchedAt && !fresh) {
    where.matchedAt = at;
    const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
    let ids = new Set();
    if (file.status === "working") {
      for (const line of ((await history().catch(() => "")) ?? "").split("\n")) {
        let e;
        try { e = JSON.parse(line); } catch { continue; }
        // A /clear is logged under the session it ended.
        if (e?.sessionId && e.display !== "/clear" && same(e.project, file.cwd) && Math.abs(e.timestamp - at) <= 3000) ids.add(e.sessionId);
      }
    }
    if (ids.size !== 1 && scan) ids = new Set(await scan(at).catch(() => []));
    const theirs = taken?.() ?? new Set();
    for (const id of [...ids]) if (id !== file.sessionId && theirs.has(id)) ids.delete(id);
    // Nothing at that moment, or two Claudes in this cwd at once: keep what we had.
    if (ids.size === 1) {
      const [id] = ids;
      where.resumed = id === file.sessionId ? null : id;
    }
  }
  return where.resumed ? { ...file, sessionId: where.resumed } : file;
}

// The sessions in `folder` (a projects/ folder name) with a transcript line stamped within 2 s
// of `at`, among transcripts written since then (`find -mmin`, so a minute's slack), by their tails.
async function scanTranscripts(where, folder, at) {
  const seconds = [-2, -1, 0, 1, 2].map((s) => new Date(at + s * 1000).toISOString().slice(0, 19)).join("|");
  const mins = String(Math.max(1, Math.ceil((Date.now() - at) / 60000) + 1));
  const r = await inDocker(where, 'for f in $(find "$d/projects/$2" -maxdepth 1 -name "*.jsonl" -mmin -$3 2>/dev/null); do tail -c 200000 "$f" | grep -qE "\\"timestamp\\":\\"($4)" && basename "$f" .jsonl; done; true', folder, mins, seconds);
  return r.stdout.split("\n").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/.test(s));
}

// The session a Claude is on now ({ sessionId, cwd, … }): here from its sessions/<pid>.json;
// in a container from that file when it is the process's own (`ownSession`; it is current:
// Claude rewrites it on /clear), else from the process itself: the session id is in the path
// of its open <tmp>/claude-<uid>/<folder>/<session id>/tasks file, the cwd is /proc/<pid>/cwd.
// That file is the one opened at start, so after a /clear it names the old session (seen
// 2026-11-07: the chat showed the old transcript and no question card), hence the file first.
// Neither follows a /resume typed into Claude's own prompt (`followResume`).
async function sessionOf(where, taken = null) {
  if (!where.container) {
    const claude = where.claude ?? CLAUDE;
    const text = await claudeFs.readText(`${claude}/sessions/${where.pid}.json`);
    let file = null;
    try { file = text ? JSON.parse(text) : null; } catch { return null; }
    return file && followResume(where, file, async () => (await claudeFs.readTail(`${claude}/history.jsonl`, HISTORY_TAIL)) ?? "", null, taken);
  }
  const r = await inDocker(where, "p=$2; n=$(readlink /proc/$p/ns/pid 2>/dev/null); k=$(awk '{print $22}' /proc/$p/stat 2>/dev/null); s=$(for f in /proc/$p/fd/*; do readlink \"$f\"; done 2>/dev/null | sed -n \"s#^/tmp/claude-[0-9]*/[^/]*/\\([0-9a-f-]\\{36\\}\\)/.*#\\1#p\" | head -n 1); c=$(readlink /proc/$p/cwd 2>/dev/null); printf '{\"ns\":\"%s\",\"ticks\":\"%s\",\"fd\":\"%s\",\"cwd\":\"%s\",\"file\":' \"$n\" \"$k\" \"$s\" \"$c\"; cat \"$d/sessions/$p.json\" 2>/dev/null || echo null; echo \"}\"; echo --history--; tail -c $3 \"$d/history.jsonl\" 2>/dev/null", String(where.pid), String(HISTORY_TAIL));
  const [head, history = ""] = r.stdout.split("--history--\n");
  let j;
  try { j = JSON.parse(head); } catch { return null; }
  const own = ownSession(j?.file, j?.ns, j?.ticks);
  if (own) return followResume(where, own, async () => history, (at) => scanTranscripts(where, folderName(own.cwd), at), taken);
  // No file of its own: the session the process started on, if it has the tasks file (a
  // --resume'd one on 2.1.306 had none), else nothing rather than another container's.
  return j?.fd && j?.cwd ? { sessionId: j.fd, cwd: j.cwd, pid: where.pid } : null;
}

// Its transcript; in a container, relative to its Claude folder (read through docker).
const fileOf = (where, session) => (where.container ? `projects/${folderName(session.cwd)}/${session.sessionId}.jsonl` : transcriptOf(session, where.claude));

// Plain text as markdown that shows it as typed: punctuation escaped, every line break kept.
const plainEscape = (s) => s.replace(/[\\`*_{}[\]()<>#+\-.!|~&]/g, "\\$&");
// Claude's empty prompt while it holds queued messages (a narrow terminal wraps it).
const QUEUE_HINT = { test: (s) => s.replace(/[^a-z]/gi, "") === "Pressuptoeditqueuedmessages" };
// What Claude's prompt holds, read off its screen: the lines between the last two rules, after "❯ ".
function promptText(screen) {
  const lines = screen.split("\n");
  const rules = [];
  lines.forEach((l, i) => { if (/^\s*─{20,}\s*$/.test(l)) rules.push(i); });
  if (rules.length < 2) return "";
  const [a, b] = rules.slice(-2);
  const text = lines.slice(a + 1, b).map((l) => l.replace(/^\s*❯?\s?/, "")).join("\n").trim();
  // A fresh session's empty prompt shows a hint, `Try "fix typecheck errors"` (2.1.326): empty.
  return /^Try "[^"\n]*"$/.test(text) ? "" : text;
}

const plainMarkdown = (s) => s.replace(/\r/g, "").split(/\n\s*\n/)
  // One pass: punctuation, backslash included, escaped and each line break made a hard one.
  .map((p) => p.replace(/[\\`*_{}[\]()<>#+\-.!|~&\n]/g, (c) => (c === "\n" ? "\\\n" : `\\${c}`))).join("\n\n");
// A random v4 UUID, for a forked session's id.
const newUuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) =>
  (c === "x" ? Math.random() * 16 | 0 : (Math.random() * 4 | 0) + 8).toString(16));
const clip = (s, n = MAX_DETAIL) => (s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s);
const tag = (s, name) => s.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]?.trim();
const plain = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");

function resultText(content) {
  if (typeof content === "string") return content;
  return (content ?? []).map((b) => (b.type === "text" ? b.text : b.type === "image" ? "[image]" : "")).join("\n");
}

// One line about a tool call, like Claude's own "● Bash(...)".
function toolLine(name, input = {}) {
  const base = (p) => p?.split(/[\\/]/).pop();
  const said = input.description ?? base(input.file_path ?? input.notebook_path) ?? input.pattern ?? input.url ?? input.query ?? input.command ?? input.prompt;
  if (typeof said === "string") return said.split("\n")[0];
  const first = Object.values(input).find((v) => typeof v === "string");
  return first?.split("\n")[0] ?? "";
}

// Diffs of Edit / Write calls, drawn like Claude's own: line numbers, red and green rows.
// Once the call is answered, its result carries Claude Code's structuredPatch (hunks with
// context lines and real line numbers); until then the call's own old/new text is shown.
const MAX_DIFF = 400;
const diffText = (s) => s.replace(/\r/g, "").replace(/\t/g, "    ");
const diffLines = (s) => (s ? diffText(s).replace(/\n$/, "").split("\n") : []);
function patchRows(hunks) {
  const rows = [];
  hunks.forEach((h, k) => {
    if (k) rows.push({ kind: "gap" });
    let old = h.oldStart, next = h.newStart;
    for (const line of h.lines) {
      const sign = line[0], text = diffText(line.slice(1));
      if (sign === "-") rows.push({ kind: "-", num: old++, text });
      else if (sign === "+") rows.push({ kind: "+", num: next++, text });
      else if (sign === " ") { old++; rows.push({ kind: " ", num: next++, text }); }
    }
  });
  return rows;
}
const swapRows = (before, after) => [...diffLines(before).map((text) => ({ kind: "-", text })), ...diffLines(after).map((text) => ({ kind: "+", text }))];
// The patch, kept to MAX_DIFF lines (the heap note in ingest), with the whole change's counts.
function keepPatch(hunks) {
  let add = 0, del = 0, room = MAX_DIFF, more = 0;
  const kept = [];
  for (const h of hunks) {
    for (const l of h.lines) { if (l[0] === "+") add++; else if (l[0] === "-") del++; }
    if (room <= 0) { more += h.lines.length; continue; }
    kept.push({ oldStart: h.oldStart, newStart: h.newStart, lines: h.lines.slice(0, room) });
    more += Math.max(0, h.lines.length - room); room -= h.lines.length;
  }
  return { hunks: kept, add, del, more };
}
function diffOf(item) {
  if (item.diff !== undefined) return item.diff;
  const input = item.input ?? {};
  let rows;
  if (item.patch?.hunks.length) rows = patchRows(item.patch.hunks);
  else if (typeof input.content === "string" && input.file_path) rows = diffLines(input.content).map((text, i) => ({ kind: "+", num: i + 1, text }));
  else if (typeof input.old_string === "string") rows = swapRows(input.old_string, input.new_string);
  else if (Array.isArray(input.edits)) rows = input.edits.flatMap((e, k) => [...(k ? [{ kind: "gap" }] : []), ...swapRows(e.old_string, e.new_string)]);
  if (!rows) return (item.diff = null);
  const count = (kind) => rows.filter((r) => r.kind === kind).length;
  const more = (item.patch?.more ?? 0) + Math.max(0, rows.length - MAX_DIFF);
  return (item.diff = { path: input.file_path, rows: rows.slice(0, MAX_DIFF), more,
    add: item.patch?.hunks.length ? item.patch.add : count("+"), del: item.patch?.hunks.length ? item.patch.del : count("-") });
}

function toolDetail(input = {}) {
  if (typeof input.command === "string") return `$ ${input.command}`;
  if (typeof input.old_string === "string") return `${input.file_path}\n- ${input.old_string}\n+ ${input.new_string}`;
  if (typeof input.content === "string") return `${input.file_path}\n${input.content}`;
  return JSON.stringify(input, null, 2);
}

// What the search looks through in an item: its text, and for a tool call its input and output
// too (a hit there opens the row).
function searchText(item) {
  if (item.kind !== "tool") return item.text ?? "";
  const input = item.input ?? {};
  const head = AGENT_TOOLS.has(item.name) ? `${input.subagent_type ?? ""}\n${input.description ?? ""}\n${input.prompt ?? ""}`
    : item.name === "AskUserQuestion" ? JSON.stringify(input) : `${item.name}\n${toolLine(item.name, input)}\n${toolDetail(input)}`;
  return `${head}\n${item.result ?? ""}`;
}
// The query as typed, any case.
const findRe = (q, flags = "i") => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);

// Search hits marked in the text: <mark style="background-color: …"> put into the markdown
// itself (a bare <mark> is a fixed pale yellow the light text can't be read on). Written just
// so: without the space after "background-color:", or with other HTML (<code>, <a>) beside it,
// TextView read the whole message as HTML and its markdown showed as typed (tested 2026-11-02).
// So nothing else changes: marks go into plain text and link text, around a whole code span,
// never into a code block, a table (HTML breaks it) or a link's address.
const MARK = { hit: "#f59e0b59", current: "#f59e0b99" };
// Text with every hit of `re` (global) marked; `esc` escapes the text around and in them.
const marker = (re, color, esc = (s) => s) => (s) => {
  let out = "", last = 0;
  for (const m of s.matchAll(re)) {
    if (!m[0]) break;
    out += `${esc(s.slice(last, m.index))}<mark style="background-color: ${color}">${esc(m[0])}</mark>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
};
// Escapes, code spans, **strong** / *em* / ~~strike~~, [links](…) and images, <autolinks>.
const INLINE = /\[!-\/:-@[-`{-~]|(`+).+?\1(?!`)|(\*\*|__|\*|~~)(\S(?:.*?\S)?)\2|(!?\[)([^\]]*)(\]\([^)]*\))|<https?:\/\/[^>\s]+>/g;
function markInline(s, mark, test, color) {
  let out = "", last = 0;
  for (const m of s.matchAll(INLINE)) {
    out += mark(s.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1] !== undefined) out += test.test(m[0]) ? `<mark style="background-color: ${color}">${m[0]}</mark>` : m[0];
    else if (m[2] !== undefined) out += m[2] + markInline(m[3], mark, test, color) + m[2];
    else if (m[4] !== undefined) out += m[4] + (m[4] === "[" ? markInline(m[5], mark, test, color) : m[5]) + m[6];
    else out += m[0];
  }
  return out + mark(s.slice(last));
}
// Claude's markdown with the hits of `re` (global) marked, line by line after any list, quote
// or heading marker; never in a fenced block (./markdown.js fenceOpener, closesFence).
function markMarkdown(md, re, color) {
  const test = new RegExp(re.source, "i");
  const mark = marker(re, color);
  let fence = null;
  return md.split("\n").map((l) => {
    if (fence) { if (closesFence(l, fence)) fence = null; return l; }
    if ((fence = fenceOpener(l))) return l;
    if (/^\s*\|/.test(l) || !test.test(l)) return l;
    const [, head, rest] = /^(\s*(?:>\s*)*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|#{1,6}\s+)?)(.*)$/.exec(l);
    return head + markInline(rest, mark, test, color);
  }).join("\n");
}
// Claude's markdown cut at its code blocks, so each can have a copy button (TextView draws a
// whole message and has no hook per block): [{ md }] or [{ md, code }], `code` = the block's
// body. Same fence rule as markMarkdown, but only fences at the line's start: one inside a list
// or quote stays in its text (cut out, the list would lose its numbering and indent). An
// unclosed fence runs to the end. Null when there is no block; kept on the item.
function codeParts(item) {
  if (item.parts !== undefined) return item.parts;
  item.parts = null;
  if (!/^(`{3,}|~{3,})/m.test(item.text)) return null;
  const parts = [];
  let text = [], block = null, fence = null;
  const flush = () => { if (text.join("").trim()) parts.push({ md: text.join("\n") }); text = []; };
  for (const l of item.text.split("\n")) {
    if (fence) {
      block.push(l);
      if (closesFence(l, fence, { atStart: true })) {
        parts.push({ md: block.join("\n"), code: block.slice(1, -1).join("\n") });
        fence = null;
      }
    } else if ((fence = fenceOpener(l, { atStart: true }))) { flush(); block = [l]; }
    else text.push(l);
  }
  if (fence) parts.push({ md: block.join("\n"), code: block.slice(1).join("\n") });
  else flush();
  return (item.parts = parts);
}
// Your message (see plainMarkdown) with the hits marked.
const plainMarked = (s, re, color) => s.replace(/\r/g, "").split(/\n\s*\n/)
  .map((p) => p.split("\n").map(marker(re, color, plainEscape)).join("\\\n")).join("\n\n");

// A tab running Claude before Herdr sees an agent there (its first seconds): it opens on the
// chat, not the terminal. `panes()` knows the program at once (key "claude"); `terminals()`
// doesn't list a new terminal yet (seen 2026-11-01).
function starting(tab) {
  return tab != null && panes().some((p) => p.tab === tab && p.terminal && /^claude/.test(p.program?.key ?? ""));
}

// How long the pointer rests on a message or a code block before its button shows: a redraw
// rebuilds every message, so scrolling them past the pointer makes none.
const HOVER_REST_MS = 80;

export default class ClaudeChat extends View {
  init(_props, cx) {
    // The image viewer, a dialog of this mod the chips and the transcript's image links open
    // (./image-viewer.js); New session opens it too.
    if (props()?.imageViewer) {
      this.viewer = new ImageViewer();
      this.viewer.init(props(), cx);
      return;
    }
    // The screen card's scroller, pinned to its bottom when the screen changes (status()).
    this.screenScroll = ScrollHandle.new();
    const { stack, self, other } = props() ?? {};
    if (stack && !props()?.terminal) setShared(VIEWS, { stack, self, other });
    if (props()?.settings) {
      // Hex boxes for any background or text color; a full #rrggbb takes effect as it's typed.
      const look = chatLook();
      this.hex = {};
      for (const key of ["accent", "bg", "fg"]) {
        const s = InputState.new({ placeholder: "#hex", value: HEX.test(look[key]) ? look[key] : "" });
        s.on("change", (_v, cx) => {
          const v = s.value().trim().replace(/^#?/, "#");
          if (!HEX.test(v) || v.toLowerCase() === String(chatLook()[key]).toLowerCase()) return;
          setLook({ [key]: v });
          if (this.dial === key) { this.loadDial(v); cx?.notify(); }
        });
        this.hex[key] = s;
      }
      // The color dial (one, under whichever color row opened it: `dial` = "accent" | "bg" | "fg"):
      // hue, saturation and lightness sliders. A drag only redraws the preview; letting go saves,
      // since a save rewrites settings.json and recolors all of Herdr. The sliders hold the color
      // while it's open (read back from the hex, a gray would lose its hue and the knob would jump).
      this.dial = null;
      this.hsl = {};
      for (const [part, max] of [["h", 360], ["s", 100], ["l", 100]]) {
        const s = SliderState.new({ min: 0, max, step: 1, value: 0 });
        let shown = 0;
        s.on("change", (v, cx) => { if (v !== shown) { shown = v; cx.notify(); } });
        s.on("release", (_v, cx) => {
          // set_value (loadDial) is not a pick.
          if (!this.dial || this.loading || this.dialAt() === this.loaded) return;
          const color = this.dialColor();
          this.loaded = this.dialAt();
          setLook({ [this.dial]: color });
          this.hex[this.dial].set_value(color);
          cx.notify();
        });
        this.hsl[part] = s;
      }
      // The font list under the Font row (`fontList`), with a box to narrow it. "@…" families are
      // Windows' sideways copies for vertical text.
      this.fontList = false;
      this.families = [...new Set(fonts())].filter((name) => !/^[@.]/.test(name)).sort((a, b) => a.localeCompare(b));
      this.fontFind = InputState.new({ placeholder: "Search fonts" });
      this.fontFind.on("change", (_v, cx) => { this.fontMax = FONT_PAGE; cx?.notify(); });
      this.fontMax = FONT_PAGE;
      // null while programs.json is read; "error" if it isn't valid JSON (left alone then).
      this.dev = null;
      cx.spawn(async (cx) => {
        try { this.dev = await devContainerOn(); } catch { this.dev = "error"; }
        cx.notify();
      });
      return;
    }
    this.cache = new Map();
    // Model, effort and mode picks made while Claude works, by agent address (./deferred-picks.js),
    // and since when each agent has been seen stopped: kept here, not in reset's per-agent cache,
    // so they outlive a switch to another agent and back, like the queued messages.
    this.deferred = {};
    this.stoppedAt = {};
    this.reset(null);
    this.open = new Set();
    // Earlier turns whose work was clicked open, as "<address>:<index of its first item>".
    this.unfolded = new Set();
    // Runs of collapsed calls clicked open: the key of each of their calls, by its id (./filter.js
    // runKey), so what is left of a run a failed call splits stays open. Forgotten for an agent
    // when its rows start over (forgetRuns).
    this.runsOpen = new Set();
    // The files the next message attaches, by agent address (./attachments.js): dropped on the chat,
    // copied in Explorer and pasted, or a clipboard image saved as a PNG (see pasteOther).
    this.attached = new Map();
    // The viewers this view opened, by request id: { address, where, from } — `from` the chip's
    // image an annotated copy replaces, null when it attaches as a new one (see takeAnnotated).
    this.viewing = new Map();
    this.box = TextareaState.new({ placeholder: "Message Claude…  (Enter sends, Shift+Enter: new line)" });
    this.box.set_auto_grow(1, 8);
    this.keyboard = cx.focus_handle();
    this.typed = ""; this.menuAt = 0; this.menuTop = 0; this.menuOff = false;
    // The skills on disk for each folder a session runs in: { at, plugins, skills } (see readDisk).
    this.disk = new Map();
    // Each session folder's GitHub owner/name: { at, repository }, null when none was found (readOrigin).
    this.origins = new Map();
    // The "+" menu: null (closed), "root", "plugins" or { plugin: name } (that plugin's skills).
    this.plus = null;
    // Whether the header's filter dropdown is open.
    this.filterOpen = false;
    // The "/word" being typed, anywhere in the box (see slashAt), or null.
    this.slash = null;
    // The right-click menu over the log: { x, y (in the log), text (the message under the pointer),
    // sel (the selection when it opened) }.
    this.ctx = null;
    // The last selection a message's TextView reported (selView): { id, text, md, gone? }.
    this.sel = null; this.selGone = null;
    // A redraw rebuilds every message, so typing redraws only for the / menu, the one thing
    // that depends on what's typed (the box draws its own text).
    this.box.on("change", (_e, cx) => {
      const was = this.typed, had = this.slash;
      this.typed = this.box.value();
      // Enter's newline, typed at the word (it arrives before submit): keep the menu as it was
      // for submit to use; complete() drops the newline.
      if (had && this.typed === was.slice(0, had.end) + "\n" + was.slice(had.end)) return;
      this.slash = slashAt(this.typed, caretAfter(was, this.typed));
      if (!sameSlash(had, this.slash)) { this.menuAt = 0; this.menuTop = 0; this.menuOff = false; }
      if (had || this.slash) cx.notify();
    });
    // Enter has already put its newline in; Shift+Enter keeps it. With the / menu open,
    // Enter runs the highlighted command, as in Claude's own menu, when the command starts the
    // message; further in (a skill named mid-sentence), it only fills the name in.
    this.box.on("submit", (e, cx) => {
      if (e.shift) return;
      const pick = this.matches()[this.menuAt];
      if (pick && this.slash.start > 0) { this.complete(pick[0]); return cx.notify(); }
      if (pick) this.box.set_value(`/${pick[0]}${this.slash.text.slice(this.slash.end)}`);
      this.send(cx);
    });
    this.box.on("paste_other", (_e, cx) => this.pasteOther(cx));
    // The / menu's keys. The box binds ↑ ↓ Tab Esc ← → Home End itself (input::MoveUp,
    // IndentInline, …): those actions run before any key handler around it and stop the key,
    // so an on_key_down on the composer never saw them. Bindings of our own under a deeper
    // context come first (the win98 mod's trick for Escape): the composer is "ChatSlash" while
    // the menu is open, and the box inside it is gpui-component's "Input".
    try {
      cx.bind_keys(["Input", "Textarea", "TextArea"].flatMap((box) => [
        ["down", "claude_chat_menu_down"], ["up", "claude_chat_menu_up"], ["tab", "claude_chat_menu_fill"],
        ["escape", "claude_chat_menu_close"], ["left", "claude_chat_menu_leave"], ["right", "claude_chat_menu_leave"],
        ["home", "claude_chat_menu_leave"], ["end", "claude_chat_menu_leave"],
      ].map(([keystroke, action]) => ({ keystroke, action, context: `ChatSlash > ${box}` }))));
      // Esc while Claude works = Stop (the composer is "ChatStop" then, with the menu closed).
      cx.bind_keys(["Input", "Textarea", "TextArea"].map((box) => ({ keystroke: "escape", action: "claude_chat_stop", context: `ChatStop > ${box}` })));
    } catch {}
    // Search (Ctrl+F, or the header's magnifier): findQ is the query in use (typing settles for
    // 150 ms first, since a redraw rebuilds every message), findList its hits oldest first
    // ({ item, id }: id = the row's), findAt the current one. seek: the row to scroll to.
    this.findOpen = false; this.findQ = ""; this.findList = []; this.findAt = null; this.findKey = null; this.findWhat = null;
    this.findBox = InputState.new({ placeholder: "Search this chat" });
    this.findKeys = cx.focus_handle();
    this.rootKeys = cx.focus_handle();
    this.findBox.on("change", (_e, cx) => {
      const gen = (this.findGen = (this.findGen ?? 0) + 1);
      cx.timer.after(150, (cx) => {
        if (gen !== this.findGen) return;
        this.findQ = this.findBox.value().trim();
        cx.notify();
      });
    });
    // From the newest hit up: Enter goes to the older one, Shift+Enter the newer.
    this.findBox.on("submit", (e, cx) => this.findStep(e.shift ? 1 : -1, cx));
    // Backlog: the session the menu picked, Backlog's session titles and its open questions for
    // the shown session, with the card's own pick and words.
    this.follow = {};
    this.backlog = new BacklogClient(props()?.build);
    this.titles = []; this.titlesAt = 0;
    this.bq = []; this.bqAt = 0; this.bqNext = 0; this.bqBusy = 0; this.bqError = null;
    this.bqPicked = []; this.bqProblem = null; this.bqSending = false;
    // The gate bar: { address, id, at, listedAt, run, pr, prAt, owns, key } for the shown session;
    // approved: terminal → when Approve was pressed; gateNote: { address, text }, why it sent nothing.
    this.gate = null; this.gateBusy = null; this.approved = new Map(); this.gateNote = null;
    this.bqText = InputState.new({ placeholder: "Or answer in your words" });
    this.bqText.on("change", (_e, cx) => { if (this.bqProblem) { this.bqProblem = null; cx.notify(); } });
    this.bqText.on("submit", (_e, cx) => this.answerBacklog(cx));
    cx.timer.every(2000, (cx) => this.tick(cx));
    // A viewer's save is taken within half a second; nothing is read while none is open.
    cx.timer.every(500, (cx) => this.takeAnnotated(cx));
    this.tick(cx);
  }

  // The dialog's copy of the image goes when the viewer closes.
  async close(_cx) {
    await this.viewer?.close();
  }

  // Each agent's chat is kept, so going back to one shows it at once; the tick then catches up.
  reset(address) {
    if (this.address) this.cache.set(this.address, { where: this.where, session: this.session, file: this.file,
      pos: this.pos, items: this.items, tools: this.tools, skills: this.skills, subs: this.subs, looked: this.looked, missing: this.missing, lastReply: this.lastReply,
      model: this.model, effort: this.effort, fill: this.fill, modeSaid: this.modeSaid, modeSeen: this.modeSeen });
    this.address = address;
    const kept = this.cache.get(address) ?? {};
    this.where = kept.where ?? null; this.session = kept.session ?? null; this.file = kept.file ?? null; this.pos = kept.pos ?? 0;
    this.items = kept.items ?? []; this.tools = kept.tools ?? new Map(); this.skills = kept.skills ?? new Map();
    // subs: each sub-agent by the id of the tool call that started it; trail: the ones opened.
    this.subs = kept.subs ?? new Map(); this.trail = [];
    // The "+" menu is the shown session's: another session closes it.
    this.plus = null;
    this.looked = kept.looked ?? 0; this.stale = Boolean(kept.file); this.lastReply = kept.lastReply ?? null;
    // The model as the transcript last named it (a reply's, or /model's output), and the effort
    // /effort last set: { level, model } (the model it was set on).
    this.model = kept.model ?? null; this.effort = kept.effort ?? null;
    // The permission mode as the transcript's last user line carried it, and as Claude's footer
    // last showed it (see modeNow).
    this.modeSaid = kept.modeSaid ?? null; this.modeSeen = kept.modeSeen ?? null; this.modeDrop = false; this.filterOpen = false;
    this.fill = kept.fill ?? null;
    this.drop = null; this.pickNote = null;
    this.missing = kept.missing ?? false;
    this.limit = PAGE; this.problem = null; this.screen = null; this.up = 0;
    // Which agent `screen` was last read for, and the time of the tick that read it.
    this.screenAt = null;
    // Whether the shown agent's screen showed its turn over while herdr called it working
    // ({ address, over }, read each tick; see pickStatus).
    this.over = null;
    // The shown session's background tasks' titles (./status-line.js).
    this.background = [];
    this.rowH = new Map(); this.seek = null; this.arrived = null;
  }

  // The other Claude agents' sessions, found ahead of time (one process walk for all), so
  // switching to one doesn't wait for it.
  async warm() {
    const live = new Set(agents().map((a) => a.address));
    for (const address of [...this.cache.keys()]) if (!live.has(address)) this.cache.delete(address);
    const todo = agents().filter((a) => a.app === "claude-code" && a.address !== this.address
      && !this.cache.get(a.address)?.where && Date.now() - (this.cache.get(a.address)?.looked ?? 0) > 30000);
    if (!todo.length) return;
    const tree = await children();
    for (const { address } of todo) {
      const where = await locate(address, tree).catch(() => null);
      if (address !== this.address) this.cache.set(address, { ...this.cache.get(address), where, looked: Date.now() });
    }
  }

  // The sessions the agents other than `address` are on (and the ones their session files name),
  // for `followResume`.
  takenBy(address) {
    const ids = new Set();
    const add = (a, where, session) => {
      if (a === address) return;
      if (session?.sessionId) ids.add(session.sessionId);
      if (where?.fileId) ids.add(where.fileId);
    };
    for (const [a, kept] of this.cache) if (a !== this.address) add(a, kept.where, kept.session);
    add(this.address, this.where, this.session);
    return ids;
  }

  // The other Claude agents' sub-agents (their meta files only), every 6 s, so the count covers
  // every agent. A changed session (/clear) starts what's kept of that agent over.
  async scanOthers() {
    if (Date.now() - (this.scanned ?? 0) < 6000) return;
    this.scanned = Date.now();
    for (const { address } of agents().filter((a) => a.app === "claude-code" && a.address !== this.address)) {
      const kept = this.cache.get(address);
      if (!kept?.where) continue;
      const session = await sessionOf(kept.where, () => this.takenBy(address)).catch(() => null);
      if (!session || address === this.address || this.cache.get(address) !== kept) continue;
      if (session.sessionId !== kept.session?.sessionId || !kept.file) {
        const file = await fileOf(kept.where, session);
        Object.assign(kept, { session, file, pos: 0, items: [], tools: new Map(), skills: new Map(), subs: new Map() });
      }
      if (kept.file) await this.readSubs(kept.where, kept.subs, kept.file.replace(/\.jsonl$/, "/subagents"), true).catch(() => {});
    }
  }

  // Shares how many sub-agents each agent has at work (SUBS), when that changed.
  publish() {
    const counts = {};
    const count = (address, subs, tools) => {
      const n = [...(subs ?? [])].filter(([id, s]) => subRunning(s, tools?.get(id))).length;
      if (address && n) counts[address] = n;
    };
    for (const [address, kept] of this.cache) if (address !== this.address) count(address, kept.subs, kept.tools);
    count(this.address, this.subs, this.tools);
    const key = (o) => JSON.stringify(Object.entries(o ?? {}).sort());
    if (key(counts) !== key(shared(SUBS))) setShared(SUBS, counts);
    // Which dev container each Claude runs in (its id or name, as `docker exec` got it), for
    // my-status: the container's /workspace holds the repos that agent works on.
    const boxes = {};
    for (const [address, kept] of this.cache) if (address !== this.address && kept.where?.container) boxes[address] = kept.where.container;
    if (this.address && this.where?.container) boxes[this.address] = this.where.container;
    if (key(boxes) !== key(shared(CONTAINERS))) setShared(CONTAINERS, boxes);
  }

  // props.terminal, else the shown tab's Claude (the focused one when it has several).
  target() {
    const claude = agents().filter((a) => a.app === "claude-code");
    if (props()?.terminal) return claude.find((a) => a.address === props().terminal) ?? null;
    const f = focused();
    // Backlog: the session picked in the menu, until focus moves to another tab.
    const picked = this.follow ? followed(shared(SELECTED), f?.tab, claude, this.follow) : null;
    if (picked) return claude.find((a) => a.address === picked) ?? null;
    const mine = claude.filter((a) => a.tab === f?.tab);
    return mine.find((a) => a.address === (f?.agent ?? f?.terminal)) ?? mine.find((a) => a.address === this.address) ?? mine[0] ?? null;
  }

  // In a layout stack (props { stack, self, other }): the chat and the tab's terminals take
  // turns. Whether the chat shows now, from the layout with its clicks.
  showing() {
    const { stack, self } = props() ?? {};
    if (!stack) return true;
    const find = (node) => (node?.id === stack ? node : (node?.children ?? []).map(find).find(Boolean));
    const node = find(layout());
    return (node?.active ?? node?.children?.[0]?.id) === self;
  }

  // A tab with no Claude in it (and none starting) always shows the Terminal: the chat has
  // nothing to show there. The stack is shared by every tab, so it flips back to the chat as
  // soon as a Claude runs there (or on going to a tab with one): the first message can be typed
  // in the chat, it goes by `hc send` like any other. Only a flip made here goes back: Terminal
  // picked by hand stays.
  autoView(agent) {
    const { stack, self, other } = props() ?? {};
    const tab = focused()?.tab;
    if (!stack || props()?.terminal || tab == null) return;
    // Backlog: the stack also holds the New session view (backlog-sessions); while another view
    // than the chat and the terminal shows, the chat flips nothing.
    const find = (node) => (node?.id === stack ? node : (node?.children ?? []).map(find).find(Boolean));
    const active = find(layout())?.active;
    if (active && active !== self && active !== other) return;
    const empty = !agent && !starting(tab);
    const showing = this.showing();
    // Whether the Terminal side is the chat's own doing is shared (chat.flipped): my-tabs and
    // zoo-agents flip the stack ahead of a tab switch (their preflip), which removed the twitch
    // of flipping after the tab drew (2026-11-17); this is the fallback (keys, other mods).
    if (showing && shared(FLIPPED)) setShared(FLIPPED, false);
    if (empty && showing) {
      setShared(FLIPPED, true);
      run("layout.select", { stack, child: other });
    } else if (shared(FLIPPED) && !empty) {
      setShared(FLIPPED, false);
      run("layout.select", { stack, child: self });
    }
  }

  // Claude's settings for the shown agent: this computer's settings.json in the Claude folder it runs in, or the
  // container's own (read in tick). Unknown (null) until the agent is found.
  settingsNow() {
    if (!this.where) return null;
    return this.where.container ? this.containerSettings?.[this.where.container]?.s ?? null : this.claudeSettings;
  }

  // The effort the shown session runs at: what /effort set on this model, else the default
  // Claude's settings keep for the model.
  effortNow() {
    const model = this.modelNow();
    if (!model) return null;
    if (this.effort?.model === model) return this.effort.level;
    const s = this.settingsNow();
    return s?.modelSettings?.[modelId(model)]?.effortLevel ?? s?.effortLevel ?? null;
  }

  // The model: as the transcript last named it, else (a new session, no transcript yet) the
  // default in Claude's settings.
  modelNow() {
    if (this.model) return this.model;
    const m = this.settingsNow()?.model;
    if (MODELS.some(([alias]) => alias === m)) return modelName(m, shared(MODEL_LIST)?.[this.modelsKey()]?.main);
    return /^claude-/.test(m ?? "") ? modelLabel(m) : null;
  }

  // A pick from the model / effort bar, made in Claude's own /model or /effort picker with its
  // "s" key (this session only): `/model opus`, `/effort high` and a digit in the picker all
  // also save it as the default for new sessions (Claude 2.1.318, 2026-11-05). The header says
  // "Switching…" until the transcript shows the change (`pending`), or after 12 s that it didn't.
  pick(kind, value, address, cx) {
    this.drop = null;
    // One run of keys at a time on a terminal.
    if (this.listing || this.pending) return;
    // No keys without a Claude in the tab: its shell would get them.
    if (!this.where) { this.pickNote = pickBlocker({ located: this.located() }); return cx.notify(); }
    // The picker's keys would land in a box that's open on Claude's screen (see boxText).
    if (this.screen) { this.pickNote = "Close the box in Claude's terminal first"; return cx.notify(); }
    this.pending = { kind, value, address, until: Date.now() + 20000 };
    this.pickNote = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const screen = async () => (await hc(["read", address])).stdout.replace(/\r/g, "");
      if (await this.turnBegan(address, kind, value)) return cx.notify();
      // Text left in the prompt (a stopped turn's queue) would take the command: into the box first.
      if (promptText(await screen())) {
        const taken = await this.reclaimPrompt(address, cx).catch(() => null);
        if (taken === null) { this.pending = null; this.pickNote = "Claude's prompt holds text: send or clear it in the Terminal first"; return cx.notify(); }
      }
      // Types the command, waits for its picker (`ready` tests the screen), then `keys`.
      const inPicker = async (command, ready, what) => {
        await hc(["keys", address, ...command.split("")]);
        await hc(["keys", address, "enter"]);
        for (let i = 0; i < 20; i++) {
          await cx.sleep(150);
          if (ready(await screen())) return;
        }
        await hc(["keys", address, "esc"]);
        throw new Error(`Claude's ${what} picker didn't open`);
      };
      try {
        if (kind === "model") {
          // The row of that name (walkModels opens "More models" for an older one); else (a
          // name from MODELS, gone stale) the family's first row, under the name the list gives it.
          await inPicker("/model", (s) => Boolean(modelRows(s)?.rows.length), "model");
          let at = await this.walkModels(address, cx, (name) => name === value);
          if (!at.found) at = await this.walkModels(address, cx, (name) => !/^Default/.test(name) && family(name) === family(value));
          if (!at.found) { await hc(["keys", address, "esc"]); throw new Error(`${value} isn't in Claude's /model list`); }
          value = at.seen[at.seen.length - 1];
          if (this.pending?.address === address && this.pending.kind === "model") this.pending.value = value;
          // Only on the right row: else leave it untouched.
          if (modelRows(await screen())?.rows.find((r) => r.cursor)?.name !== value) { await hc(["keys", address, "esc"]); throw new Error(`Couldn't select ${value}`); }
          await hc(["keys", address, "s"]);
        } else {
          // The effort slider starts at the current level; ← five times is low.
          await inPicker("/effort", (s) => /Faster[\s\S]*Smarter/.test(s), "effort");
          await hc(["keys", address, ...Array(5).fill("left"), ...Array(EFFORTS.indexOf(value)).fill("right"), "s"]);
        }
        // Mid-conversation Claude asks first ("Change effort level? … the full history gets
        // re-read on your next message", "❯ 1. Yes, switch to low"): the pick was the answer.
        for (let i = 0; i < 8; i++) {
          await cx.sleep(200);
          if (/^\s*❯\s*1\.\s+Yes, switch/m.test(await screen())) { await hc(["keys", address, "enter"]); break; }
        }
      } catch (e) {
        this.pending = null;
        this.pickNote = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  // With /model open: walks the cursor down from the top row, a row at a time, until
  // `stop(name)` or the end, opening "More models" on the way (Enter with the cursor read on it:
  // on a model's row Enter would save the default). The names passed, in order, MORE among them.
  // Not by counting rows off the screen: a pane-high terminal shows only some ("↓ 4 more") and
  // scrolls, and a fixed wait after the keys was too short on a long chat ("Couldn't select
  // Fable 5.1", the user's report 2026-11-17), so each press waits for the cursor to move.
  async walkModels(address, cx, stop) {
    const read = async () => modelRows((await hc(["read", address])).stdout.replace(/\r/g, ""));
    const cursor = (list) => (list?.more?.cursor ? MORE : list?.rows.find((r) => r.cursor)?.name);
    const until = async (test, tries) => {
      for (let i = 0; i < tries; i++) {
        await cx.sleep(80);
        const list = await read();
        if (list && test(list)) return list;
      }
      return null;
    };
    await hc(["keys", address, "home"]);
    let list = await until((l) => l.rows[0]?.cursor, 15);
    const seen = [];
    while (list && seen.length < 40) {
      const now = cursor(list);
      if (!now || seen.includes(now)) break; // the end, or the list wrapped round
      seen.push(now);
      if (stop?.(now)) return { seen, found: true, whole: false };
      if (now === MORE && !list.more.open) {
        await hc(["keys", address, "enter"]);
        if (!(await until((l) => l.more?.open && l.more.cursor, 15))) break;
      }
      await hc(["keys", address, "down"]);
      list = await until((l) => cursor(l) && cursor(l) !== now, 10);
    }
    // Whole = it ran off the end (the cursor stopped moving, or came back to the top).
    const whole = seen.length > 1 && (list === null || seen.includes(cursor(list)));
    this.keepModels(seen, whole);
    return { seen, found: false, whole };
  }

  // Claude's list for the dropdown, per computer or container (shared MODEL_LIST).
  // Whether the tab's Claude was found: true, false once a look found none, null while looking.
  located() { return this.where ? true : this.missing ? false : null; }
  modelsKey() { return this.where?.container ?? "local"; }
  keepModels(seen, whole) {
    if (!whole) return;
    const names = seen.filter((name) => !/^Default/.test(name));
    const cutAt = names.indexOf(MORE);
    const main = cutAt < 0 ? names : names.slice(0, cutAt);
    // A session on an older model has it among the first rows as well: listed once.
    const more = cutAt < 0 ? [] : names.slice(cutAt + 1).filter((name) => !main.includes(name));
    setShared(MODEL_LIST, { ...(shared(MODEL_LIST) ?? {}), [this.modelsKey()]: { main, more, at: Date.now() } });
  }

  // The dropdown's "More models": the first time (and once a day) the list is read off Claude's
  // own /model picker, opened on this agent's terminal and closed again with Esc.
  readModels(address, cx) {
    if (this.listing || this.pending) return;
    // No keys without a Claude in the tab: its shell would get them.
    if (!this.where) { this.pickNote = pickBlocker({ located: this.located() }); return cx.notify(); }
    if (this.screen) { this.pickNote = "Close the box in Claude's terminal first"; return cx.notify(); }
    this.listing = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await hc(["keys", address, ..."/model".split("")]);
        await hc(["keys", address, "enter"]);
        let list = null;
        for (let i = 0; i < 20 && !list?.rows.length; i++) {
          await cx.sleep(150);
          list = modelRows((await hc(["read", address])).stdout.replace(/\r/g, ""));
        }
        const walk = list?.rows.length ? await this.walkModels(address, cx) : null;
        await hc(["keys", address, "esc"]);
        if (!walk) this.pickNote = "Claude's model picker didn't open";
        else if (!walk.whole) this.pickNote = "Couldn't read Claude's model list";
      } catch (e) {
        this.pickNote = String(e?.message ?? e);
      }
      this.listing = false;
      cx.notify();
    });
  }

  // The permission mode the shown session runs in: as Claude's footer last showed it (read on
  // every tick while Claude waits), else as the transcript's last user line carried it, else the
  // mode its command line started it in. Null while none of them is known.
  modeNow() {
    return this.modeSeen ?? this.modeSaid ?? this.where?.launch ?? null;
  }

  // A pick from the mode chip: Claude's shift+tab cycles its modes, so it is pressed once at a
  // time, the footer read after each press, until the footer shows `value`; a full round without
  // it (auto not on this account, a mode the cycle skips) stops with a note. One run of keys per
  // terminal: it shares `pending` and `listing` with the model / effort pick.
  pickMode(value, address, cx) {
    this.modeDrop = false;
    if (this.listing || this.pending) return;
    // No keys without a Claude in the tab: its shell would get them.
    if (!this.where) { this.pickNote = pickBlocker({ located: this.located() }); return cx.notify(); }
    if (this.screen) { this.pickNote = "Close the box in Claude's terminal first"; return cx.notify(); }
    this.pending = { kind: "mode", value, address, until: Date.now() + 60000 };
    this.pickNote = null;
    cx.notify();
    cx.spawn(async (cx) => {
      if (await this.turnBegan(address, "mode", value)) return cx.notify();
      const footer = async () => modeFrom((await hc(["read", address])).stdout);
      // The footer after a press: polled until it differs from `was` (a redraw takes a moment).
      const next = async (was) => {
        for (let i = 0; i < 20; i++) {
          await cx.sleep(150);
          const now = await footer();
          if (now && now !== was) return now;
        }
        return null;
      };
      const failed = `Couldn't switch to ${modeLabel(value)}: look at the Terminal`;
      try {
        let now = await footer();
        if (!now) throw new Error("Can't read Claude's mode line: look at the Terminal");
        const seen = [now];
        while (now !== value) {
          await hc(["keys", address, "shift+tab"]);
          now = await next(now);
          if (!now) throw new Error(failed);
          if (this.address === address) this.modeSeen = now;
          if (now !== value && seen.includes(now)) throw new Error(failed);
          seen.push(now);
        }
      } catch (e) {
        this.pickNote = String(e?.message ?? e);
      }
      if (this.pending?.address === address && this.pending.kind === "mode") this.pending = null;
      cx.notify();
    });
  }

  // From tick: the picks queued while Claude worked (./deferred-picks.js), one per tick, through
  // pick / pickMode as a click would, and only for the shown agent: `screen`, settlePick and the
  // mode read off the footer exist for it alone. Another agent's picks wait until it is shown
  // again, and go when it leaves agents(). Each agent's stopped-since clock runs every tick, so a
  // pick applies only once Claude has stayed stopped for two ticks, and `screen` must have been
  // read in that stretch: a box read while it worked (none) says nothing about one open now.
  applyQueued(agent, now, cx) {
    const all = agents();
    this.deferred = prune(this.deferred, all.map((a) => a.address));
    this.stoppedAt = Object.fromEntries(all.map((a) => [a.address, idleSince(this.stoppedAt[a.address] ?? null, this.pickStatus(a), now)]));
    if (!agent || agent.address !== this.address) return;
    const address = agent.address;
    const since = this.stoppedAt[address];
    if (!Object.keys(queuedFor(this.deferred, address)).length) return;
    // No Claude found in the tab: the pick waits rather than being taken and refused.
    if (!this.where) return;
    if (this.screenAt?.address !== address || since == null || this.screenAt.at < since) return;
    if (!canApply({ status: this.pickStatus(agent), screen: this.screen, pending: this.pending, listing: this.listing, idleSince: since, now })) return;
    // Taken off the queue before its keys go out: a failed apply shows its note and is not retried.
    const { pick, store } = nextPick(this.deferred, address, { model: this.modelNow(), effort: this.effortNow(), mode: this.modeNow() });
    this.deferred = store;
    if (!pick) return cx.notify();
    if (pick.kind === "mode") this.pickMode(pick.value, address, cx);
    else this.pick(pick.kind, pick.value, address, cx);
  }

  // Whether the pick in flight has landed (the transcript names it) or timed out. A mode pick
  // settles itself (pickMode), off the footer, not the transcript.
  settlePick() {
    const p = this.pending;
    if (!p || p.address !== this.address || p.kind === "mode") return;
    const now = p.kind === "model" ? this.model : this.effortNow();
    if (now === p.value) this.pending = null;
    else if (Date.now() > p.until) { this.pending = null; this.pickNote = "No change seen: look at the Terminal"; }
  }

  // The model and effort dropdown at the right of the box (one button since 2026-11-17, the
  // user's ask; it was two): the trigger shows both, "Fable 5.2 · high" (the one a pick is landing
  // on as "high…"), the list opens upward: models, then efforts, the current of each ticked.
  // While Claude works or asks, a pick is queued instead (`deferred`, see applyQueued): keys
  // typed then would land in its prompt or behind the turn. The trigger then reads
  // "Sonnet 5.5 · high · after this turn", the queued row carries a dot beside the live one's ✓,
  // and a Cancel row under the kind's list takes it back.
  // How full each agent's context is, for the status bar's context item (my-status): shared
  // `chat.context` = { "<address>": { tokens, model } }, the shown agent's updated on each tick,
  // agents that are gone dropped. The tokens are the last reply's own count in the transcript
  // (what its request held, plus the reply; after a compaction, what was kept), so they're as of
  // the last reply and a dev container's Claude has them too. (`this.fill`, not `this.ctx`: that
  // is the right-click menu's, and reusing it sent every redraw into ctxMenu, which threw and
  // froze the chat, 2026-11-18.)
  shareFill() {
    const now = shared(CONTEXT) ?? {};
    const live = new Set(agents().map((a) => a.address));
    const next = Object.fromEntries(Object.entries(now).filter(([address]) => live.has(address)));
    if (this.address && this.fill?.tokens) next[this.address] = { tokens: this.fill.tokens, model: this.fill.model ?? null };
    if (JSON.stringify(next) !== JSON.stringify(now)) setShared(CONTEXT, next);
  }

  dropdown(t, agent) {
    const now = { model: this.modelNow(), effort: this.effortNow() };
    // A mode pick is the mode chip's to show; only a model or effort pick colours this one.
    const p = this.pending?.address === this.address && this.pending.kind !== "mode" ? this.pending : null;
    // Claude mid-turn: a pick is queued. Not while a pick or a read of the list has Claude's
    // picker open either (`free`), nor with no Claude in the tab (`missing`): its shell would get
    // the keys, so nothing is queued for it either.
    const busy = ["working", "blocked"].includes(this.pickStatus(agent));
    const missing = this.located() === true ? null : pickBlocker({ located: this.located() });
    const free = !this.listing && !this.pending && !missing;
    const ready = !busy && free;
    const queued = queuedFor(this.deferred, agent.address);
    const waiting = !p && ("model" in queued || "effort" in queued);
    const open = Boolean(this.drop);
    const shown = (kind) => (p?.kind === kind ? `${p.value}…` : !p && kind in queued ? queued[kind] : now[kind]);
    const label = [shown("model") ?? "Model", shown("effort")].filter(Boolean).join(" · ");
    const live = [now.model ?? "Model", now.effort].filter(Boolean).join(" · ");
    const trigger = h_flex().id("drop-trigger").flex_none().gap(4).px(8).h(28).items_center().rounded(7)
      .border(1).border_color(open ? t.accent : t.border).bg(t.background).cursor_pointer()
      .text_size(px(12)).text_color(p || waiting ? t.accent : t.muted)
      .hover((s) => s.text_color(t.foreground).border_color(t.input))
      .tooltip(waiting ? `${QUEUED_TOOLTIP} (now ${live})` : "Model and effort (this session only)")
      .child(waiting ? queuedLabel(label) : label)
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).text_color(t.dim));
    // While busy the live row is clickable too, while a pick of its kind is queued: picking the
    // live value takes the queued one back.
    // Busy is decided at click time (`busyNow`): a popover drawn while idle can still be open when
    // Claude starts a turn. A direct pick drops that kind's queued pick first, so an older queued
    // pick never overrides it when the queue applies.
    const take = (kind, value) => (cx) => {
      this.drop = null;
      if (this.busyNow(agent) || this.listing || this.pending) {
        this.deferred = queuePick(this.deferred, agent.address, kind, value, now[kind]);
        cx.notify();
      } else {
        this.deferred = cancelPick(this.deferred, agent.address, kind);
        if (value !== now[kind]) this.pick(kind, value, agent.address, cx);
        else cx.notify();
      }
      this.box.focus();
    };
    const row = (kind) => (value) => {
      const current = value === now[kind];
      const can = free && (busy ? !current || kind in queued : !current);
      return h_flex().id(`drop-${kind}-${value}`).gap(8).px(8).h(26).items_center().rounded(5).text_size(px(12.5))
        .when(current, (el) => el.text_color(t.foreground).bg(t.selected))
        .when(!current, (el) => el.text_color(can ? t.muted : t.dim))
        .when(can, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => take(kind, value)(cx)))
        .when(queued[kind] === value, (el) => el.tooltip(QUEUED_TOOLTIP))
        .child(div().w(12).flex_none().text_color(t.accent).child(current ? "✓" : queued[kind] === value ? "•" : ""))
        .child(value);
    };
    const cancel = (kind) => this.cancelRow(t, `drop-cancel-${kind}`, queued[kind], agent.address, kind);
    const head = (text) => div().px(8).pt(4).pb(2).text_size(px(10.5)).text_color(t.dim).child(text);
    // Claude's own list once it has been read (a pick or "More models" reads it), else MODELS.
    const list = shared(MODEL_LIST)?.[this.modelsKey()];
    const main = list?.main?.length ? list.main : MODELS.map(([, name]) => (family(now.model) === family(name) ? now.model : name));
    const older = list?.more ?? [];
    const stale = Date.now() - (list?.at ?? 0) > 86400000;
    const moreOpen = this.moreOpen ?? older.includes(now.model);
    const more = h_flex().id("drop-more").gap(8).px(8).h(26).items_center().rounded(5).text_size(px(12.5)).text_color(t.dim)
      .when(ready || older.length > 0, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          this.moreOpen = !moreOpen;
          if (this.moreOpen && stale && ready) this.readModels(agent.address, cx);
          cx.notify();
        }))
      .child(div().w(12).flex_none().child(moreOpen ? "▾" : "▸"))
      .child(this.listing ? "Reading Claude's list…" : "More models");
    return Popover.new("drop").anchor("bottom_right")
      .open(open)
      .on_open_change((o, cx) => { this.drop = o ? "open" : null; this.pickNote = null; cx.notify(); })
      .trigger(trigger)
      .content(v_flex().w(230).p(4).gap(1).mb(6).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .child(head("Model"))
        .children(main.map(row("model")))
        .child(more)
        .when(moreOpen, (el) => el.children(older.map(row("model"))))
        .when("model" in queued, (el) => el.child(cancel("model")))
        .child(div().my(4).h(1).bg(t.border))
        .child(head("Effort"))
        .children(EFFORTS.map(row("effort")))
        .when("effort" in queued, (el) => el.child(cancel("effort")))
        .child(div().px(8).pt(6).pb(2).text_size(px(10.5)).text_color(t.dim)
          .child(missing ?? (busy ? QUEUED_FOOTER : "This session only. Mid-chat, a new effort makes the next reply re-read the history."))));
  }

  // A popover's "Cancel <value> after this turn" row, shown only while a pick of the kind is
  // queued; it sends nothing, so it works whatever runs.
  cancelRow(t, id, label, address, kind) {
    return h_flex().id(id).gap(8).px(8).h(26).items_center().rounded(5).text_size(px(12.5)).text_color(t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.deferred = cancelPick(this.deferred, address, kind); cx.notify(); })
      .child(div().w(12).flex_none().child("×"))
      .child(`Cancel ${label} after this turn`);
  }

  // Whether Claude is mid-turn now, read from agents() at click time rather than from the status
  // the popover was drawn with.
  busyNow(agent) {
    const status = agents().find((a) => a.address === agent.address)?.status ?? agent.status;
    return ["working", "blocked"].includes(this.pickStatus(agent, status));
  }

  // Right before a pick's keys go out to a Claude herdr calls working: its screen read again, since
  // the turnOver the pick was allowed on is a tick old and a Monitor may have started a turn since.
  // A turn running again puts the pick back on the queue (true); keys go out only otherwise.
  async turnBegan(address, kind, value) {
    if (agents().find((a) => a.address === address)?.status !== "working") return false;
    const text = (await hc(["read", address]).catch(() => null))?.stdout ?? "";
    if (turnOver(text)) return false;
    this.over = { address, over: false };
    if (this.pending?.address === address && this.pending.kind === kind) this.pending = null;
    this.deferred = queuePick(this.deferred, address, kind, value, null);
    return true;
  }

  // The status the model / effort / mode picks go by: herdr's, but done once the screen showed
  // the turn over while herdr still says working (a Monitor or background task runs on).
  pickStatus(agent, status = agent.status) {
    return statusOf(status, this.over?.address === agent.address && this.over.over);
  }

  // The permission mode chip, left of the model / effort dropdown and drawn like it: the live mode
  // in New session's words ("Accept edits"), "Plan…" while a pick is landing, and a list opening
  // upward of the modes shift+tab reaches, the current ticked. dontAsk (launch only) shows while it
  // is the mode, not as a pick; bypassPermissions is never offered. While Claude works or asks a
  // pick is queued, as in the model / effort dropdown (see applyQueued); while it waits with a box
  // of its own open the chip is off: the presses would land in that box. A queued mode waits for
  // the box to close.
  modeDropdown(t, agent) {
    const now = this.modeNow();
    const p = this.pending?.address === this.address && this.pending.kind === "mode" ? this.pending : null;
    const busy = ["working", "blocked"].includes(this.pickStatus(agent));
    const missing = this.located() === true ? null : pickBlocker({ located: this.located() });
    const free = !this.listing && !this.pending && !missing;
    // While blocked `screen` is Claude's question, not a box in the way of a queued pick.
    const ready = !busy && free && !this.screen;
    const queued = queuedFor(this.deferred, agent.address).mode;
    const waiting = !p && queued != null;
    const open = this.modeDrop;
    const trigger = h_flex().id("mode-trigger").flex_none().gap(4).px(8).h(28).items_center().rounded(7)
      .border(1).border_color(open ? t.accent : t.border).bg(t.background).cursor_pointer()
      .text_size(px(12)).text_color(p || waiting ? t.accent : t.muted)
      .hover((s) => s.text_color(t.foreground).border_color(t.input))
      .tooltip(waiting ? `${QUEUED_TOOLTIP} (now ${modeLabel(now)})` : "Permission mode (Claude's shift+tab)")
      .child(p ? `${modeLabel(p.value)}…` : waiting ? queuedLabel(modeLabel(queued)) : modeLabel(now))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).text_color(t.dim));
    const row = ({ mode, pickable, reason }) => {
      const current = mode === now;
      // While busy the live row takes a queued mode back.
      const can = busy ? free && (current ? queued != null : pickable) : !current && pickable && ready;
      return h_flex().id(`mode-${mode}`).gap(8).px(8).h(26).items_center().rounded(5).text_size(px(12.5))
        .when(current, (el) => el.text_color(t.foreground).bg(t.selected))
        .when(!current, (el) => el.text_color(can ? t.muted : t.dim))
        .when(can, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => {
            // Live status, as in the dropdown's take; a box of Claude's open queues too, so the
            // presses wait for it to close.
            if (this.busyNow(agent) || this.listing || this.pending || this.screen) {
              this.modeDrop = false;
              this.deferred = queuePick(this.deferred, agent.address, "mode", mode, now);
              cx.notify();
            } else {
              this.deferred = cancelPick(this.deferred, agent.address, "mode");
              if (mode !== now) this.pickMode(mode, agent.address, cx);
              else { this.modeDrop = false; cx.notify(); }
            }
            this.box.focus();
          }))
        .when(Boolean(reason) || queued === mode, (el) => el.tooltip(reason || QUEUED_TOOLTIP))
        .child(div().w(12).flex_none().text_color(t.accent).child(current ? "✓" : queued === mode ? "•" : ""))
        .child(modeLabel(mode));
    };
    const cancel = this.cancelRow(t, "mode-cancel", modeLabel(queued), agent.address, "mode");
    const why = missing ?? (busy ? QUEUED_FOOTER
      : this.screen ? "Close the box in Claude's terminal first"
        : now === "dontAsk" ? "Started in Don't ask: once left, it can't be picked again."
          : "This session only, as shift+tab in the Terminal.");
    return Popover.new("mode-drop").anchor("bottom_right")
      .open(open)
      .on_open_change((o, cx) => { this.modeDrop = o; this.pickNote = null; cx.notify(); })
      .trigger(trigger)
      .content(v_flex().w(200).p(4).gap(1).mb(6).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .child(div().px(8).pt(4).pb(2).text_size(px(10.5)).text_color(t.dim).child("Permission mode"))
        .children(modeChoices(now).map(row))
        .when(queued != null, (el) => el.child(cancel))
        .child(div().px(8).pt(6).pb(2).text_size(px(10.5)).text_color(t.dim).child(why)));
  }

  toTerminal(address) {
    const { stack, other } = props() ?? {};
    if (stack) run("layout.select", { stack, child: other });
    if (address) run("pane.focus", { terminal: address });
  }

  // --- Backlog ---------------------------------------------------------------------------------

  // The shown session's transcript id: what Backlog's question relay and list_sessions key on.
  sessionId() { return this.session?.sessionId ?? null; }

  // From tick: Backlog's titles now and then, and the shown session's open questions every
  // BACKLOG_MS while the chat is on screen. The bell's backlog.needsYou says when there is nothing
  // to ask for, so a chat with no question costs no call.
  backlogTick(cx) {
    if (checking() || app()?.visible === false || !this.showing()) return;
    const id = this.sessionId();
    if (Date.now() - this.titlesAt > TITLES_MS && Date.now() >= this.bqNext) {
      this.titlesAt = Date.now();
      cx.spawn(async (cx) => {
        try {
          const listed = await this.backlog.call("list_sessions");
          const titles = (listed?.sessions ?? []).map((s) => ({ id: s.id, title: s.title, state: s.state, repository: s.repository, resolvedRepository: s.resolvedRepository }));
          if (JSON.stringify(titles) !== JSON.stringify(this.titles)) { this.titles = titles; cx.notify(); }
        } catch {
          // The header keeps herdr's title; the question read below says what went wrong.
        }
      });
    }
    // Another session shown: the last one's card goes at once, and its questions are read now.
    if (id !== this.bqFor) {
      this.bqFor = id;
      this.bqGen = (this.bqGen ?? 0) + 1;
      this.bqAt = 0;
      this.showQuestions(cx, [], null);
    }
    if (!id) return;
    const none = bellSaysNone(shared(NEEDS_YOU), id);
    if (none) return this.showQuestions(cx, [], null);
    if (Date.now() < this.bqNext || Date.now() - this.bqAt < BACKLOG_MS) return;
    // A read the listener never answers (fetch has no timeout) is given up after a minute.
    if (this.bqBusy && Date.now() - this.bqBusy < 60_000) return;
    const started = (this.bqBusy = this.bqAt = Date.now());
    // A read started before an answer or a session switch is dropped when it lands.
    const gen = this.bqGen;
    const current = () => gen === this.bqGen && this.sessionId() === id;
    cx.spawn(async (cx) => {
      try {
        const listed = await this.backlog.call("list_needs_you");
        if (current()) this.showQuestions(cx, questionsFor(listed?.questions, id), null);
      } catch (e) {
        this.backlog.forget();
        this.bqNext = Date.now() + BACKLOG_RETRY_MS;
        if (current()) this.showQuestions(cx, this.bq, String(e?.message ?? e));
      } finally {
        if (this.bqBusy === started) this.bqBusy = 0;
      }
    });
  }

  // Redraws only when the questions or the error changed; a question gone (answered here, on the
  // phone or in the Backlog app) clears what was picked and typed for it.
  showQuestions(cx, questions, error) {
    const was = this.bq[0]?.id ?? null;
    const same = JSON.stringify(questions.map((q) => q.id)) === JSON.stringify(this.bq.map((q) => q.id)) && error === this.bqError;
    this.bq = questions;
    this.bqError = error;
    if ((questions[0]?.id ?? null) !== was) {
      this.bqPicked = []; this.bqProblem = null;
      this.bqText.set_value("");
    }
    if (!same) cx.notify();
  }

  pickBacklog(id, cx) {
    const q = this.bq[0];
    const spec = q?.answer;
    if (!spec || this.bqSending) return;
    if (spec.allowMultiple) this.bqPicked = this.bqPicked.includes(id) ? this.bqPicked.filter((c) => c !== id) : [...this.bqPicked, id];
    else this.bqPicked = this.bqPicked[0] === id ? [] : [id];
    this.bqProblem = null;
    // A single pick with nothing to add answers the question, as the bell's card does.
    const choice = spec.choices.find((c) => c.id === id);
    if (!spec.allowMultiple && !choice?.takesText && !this.bqText.value().trim() && this.bqPicked.length) return this.answerBacklog(cx);
    cx.notify();
  }

  // The answer goes to Backlog, never to Claude's keys: Backlog delivers it to the
  // session (local ADR 0094 §9), as it does an answer given on the phone or in the app.
  answerBacklog(cx) {
    const q = this.bq[0];
    if (!q || this.bqSending) return;
    const made = answerArgs(q, { choices: this.bqPicked, text: this.bqText.value() });
    if (made.error) { this.bqProblem = made.error; return cx.notify(); }
    this.bqSending = true;
    this.bqGen = (this.bqGen ?? 0) + 1;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.backlog.call("answer_question", made.args);
        this.bqGen += 1;
        const published = shared(NEEDS_YOU);
        if (published) setShared(NEEDS_YOU, without(published, q.id));
        this.showQuestions(cx, this.bq.filter((o) => o.id !== q.id), null);
        this.bqAt = 0;
      } catch (e) {
        // Answered elsewhere already, or the choices no longer fit: say so and keep the card.
        this.bqProblem = String(e?.message ?? e);
        this.bqAt = 0;
      } finally {
        this.bqSending = false;
        cx.notify();
      }
    });
  }

  // The design's question card: the first open question Backlog holds for this session.
  backlogCard(t) {
    const q = this.bq[0];
    if (!q) return null;
    const spec = q.answer;
    const words = Boolean(spec?.takesText || spec?.choices.some((c) => c.takesText));
    const choice = (c) => {
      const on = this.bqPicked.includes(c.id);
      return div().id(`bq-choice-${c.id}`).h(px(30)).px(12).flex().items_center().rounded(8).border(1)
        .border_color(on ? t.accent : t.strong).text_size(px(13)).cursor_pointer()
        .when(on, (el) => el.bg(t.accent).text_color(t.accent_foreground ?? t.background).font_semibold())
        .when(!on, (el) => el.text_color(t.foreground).hover((s) => s.bg(t.hover)))
        .when(this.bqSending, (el) => el.opacity(0.6))
        .on_click((_e, cx) => { cx.stop_propagation(); this.pickBacklog(c.id, cx); })
        .child(c.label);
    };
    const question = q.summary && q.summary !== q.title ? q.summary : q.title;
    return v_flex().id("backlog-question").gap(10).p(12).rounded(10).border(1).border_color(t.blocked).bg(t.warning)
      .child(h_flex().gap(8).items_center()
        .child(div().size(8).flex_none().rounded(4).bg(t.blocked))
        .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.foreground).child("Question for you"))
        .when(this.bq.length > 1, (el) => el.child(div().flex_none().text_size(px(11)).text_color(t.dim).child(`1 of ${this.bq.length}`))))
      .when(Boolean(q.summary) && q.summary !== q.title, (el) => el.child(div().text_size(px(12)).text_color(t.muted).child(q.title)))
      .child(div().id("bq-text").max_h(this.cardMax()).overflow_y_scrollbar().text_color(t.foreground).child(question))
      .when(Boolean(spec?.choices.length), (el) => el.child(h_flex().flex_wrap().gap(8).children(spec.choices.map(choice))))
      .when(words, (el) => el.child(div().h(px(34)).px(10).flex().items_center().rounded(8).border(1).border_color(t.strong).bg(t.background)
        .child(Input.new(this.bqText).flex_1().text_size(px(13)).text_color(t.foreground))))
      .when(!spec, (el) => el.child(div().text_size(px(12)).text_color(t.muted).child("This one takes no answer here: answer it in Backlog.")))
      .when(Boolean(this.bqProblem), (el) => el.child(messageStyle(h_flex(), { marker: div() }).text_size(px(12))
        .child(div().flex_1().min_w(0).child(this.bqProblem))))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(px(11)).text_color(t.dim).child("Answers go through Backlog, so the phone app can answer too."))
        .when(Boolean(spec) && (words || spec.allowMultiple), (el) => el.child(
          this.button(t, "bq-send", this.bqSending ? "Sending…" : "Answer", (_e, cx) => this.answerBacklog(cx), true))));
  }

  // From tick: the shown session's delivery run, from the run files, so the bar works while the
  // Backlog app is closed. The run is the one naming the transcript Claude is on now, so /clear drops
  // the bar: an approval typed into the new conversation would reach no gate. A dev container's run files are not on this computer.
  gateTick(cx) {
    if (checking() || app()?.visible === false || !this.showing()) return;
    const address = this.address, id = this.sessionId();
    if (this.gate?.address !== address || this.gate.id !== id) this.gate = { address, id, at: 0, listedAt: 0, run: null, pr: null, prAt: 0, owns: false, key: null };
    const g = this.gate;
    if (!address || !id || this.where?.container || this.gateBusy === g || Date.now() - g.at < GATE_MS) return;
    this.gateBusy = g;
    g.at = Date.now();
    cx.spawn(async (cx) => {
      try {
        await this.readGate(g);
      } catch {
        // Tried again on a later tick; what was read last still shows.
      } finally {
        if (this.gateBusy === g) this.gateBusy = null;
      }
      const key = `${g.owns}|${gateText(g.run)}|${gateKey(g.run, g.pr)}`;
      if (key === g.key) return;
      g.key = key;
      if (this.gate === g) cx.notify();
    });
  }

  async readGate(g) {
    g.owns = ownsGate(terminals(), g.address, agents().find((a) => a.address === g.address));
    const cwd = this.session?.cwd;
    if (!cwd) return;
    const { worktree, clone } = await placesOfFolder(cwd);
    let run = null;
    if (g.run && Date.now() - g.listedAt <= GATE_LIST_MS) run = await runFiles.again(g.run);
    // None yet, or its files are gone: listed again, at most every GATE_LIST_MS.
    if (!run) {
      if (Date.now() - g.listedAt <= GATE_LIST_MS) return;
      run = ownRun(await runFiles.list(worktree, { sessions: [g.id], clone }), g.id);
      g.listedAt = Date.now();
    }
    if (awaitsValidation(run) && Date.now() - g.prAt > GATE_PR_MS) {
      g.pr = (await branchAndPullRequest(exec, worktree)).pr;
      g.prAt = Date.now();
    }
    g.run = run;
  }

  // The shown session's delivery run, or null before it is read.
  deliveryRun(address) {
    const g = this.gate;
    return g && g.address === address && g.id === this.sessionId() ? g.run : null;
  }

  // The bar over the box while the session's run waits at Personal Validation, as the Delivery tab's
  // callout says it. The box stays the way to ask for changes.
  gateCard(t, agent) {
    const shown = this.deliveryRun(agent.address);
    if (!shown || !this.gate.owns) return null;
    const bar = gateBar({ run: shown, pr: this.gate.pr, status: agent.status });
    if (!bar) return null;
    const sent = Date.now() - (this.approved.get(agent.address) ?? -Infinity) < APPROVAL_SHOWN_MS;
    const note = this.gateNote?.address === agent.address ? `Not approved: ${this.gateNote.text}` : null;
    // Empty when the Delivery tab already shows, null when it cannot be shown.
    const show = this.deliveryCommands() ?? [];
    return h_flex().id("gate-bar").gap(10).p(10).items_center().rounded(8).border(1).border_color(t.blocked).bg(t.warning)
      .child(div().size(8).flex_none().rounded(4).bg(t.blocked))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_color(t.foreground).child(bar.text))
        .child(div().text_size(px(12)).text_color(t.muted).child(note ?? bar.hint)))
      .when(show.length > 0, (el) => el.child(this.button(t, "gate-show", "Show run", () => { for (const c of show) run(c.command, c.args); })))
      .when(sent, (el) => el.child(div().flex_none().text_size(px(12)).text_color(t.muted).child("Approval sent")))
      .when(!sent && bar.approve, (el) => el.child(this.button(t, "gate-approve", "Approve", (_e, cx) => this.approve(agent.address, cx), true)
        .tooltip("Approve this run's Personal Validation")));
  }

  approve(address, cx) {
    if (Date.now() - (this.approved.get(address) ?? -Infinity) < APPROVAL_SHOWN_MS) return;
    this.approved.set(address, Date.now());
    this.gateNote = null;
    const shown = this.gate?.address === address ? this.gate.run : null;
    cx.notify();
    cx.timer.after(APPROVAL_SHOWN_MS, (cx) => cx.notify());
    cx.spawn(async (cx) => {
      try {
        await approveGate({
          shown,
          status: () => agents().find((a) => a.address === address)?.status,
          again: (r) => runFiles.again(r),
          answer: (args) => this.backlog.call("answer_question", args).catch((e) => { this.backlog.forget(); throw e; }),
          read: async () => { const r = await hc(["read", address]).catch(() => null); return r && !r.code ? r.stdout ?? "" : null; },
          send: async (text) => { const r = await hc(["send", address, text]); if (r?.code) throw new Error((r.stderr || "hc send failed").trim()); },
        });
      } catch (e) {
        this.approved.delete(address);
        const note = { address, text: String(e?.message ?? e) };
        this.gateNote = note;
        cx.timer.after(8000, (cx) => { if (this.gateNote === note) { this.gateNote = null; cx.notify(); } });
      }
      cx.notify();
    });
  }

  // The header's title line: the tab name a dispatcher gave its session, else Backlog's title for
  // it (`sessionTitle`), its prefix coloured as the design's Chat artboard draws it — a plan's bare
  // `+tag` is the prefix alone, truncated in the rest's place; then the session's repository as
  // Backlog knows it, else herdr's space, and herdr's state. The column keeps 160 px, so a long
  // fork note beside it truncates instead.
  headerTitle(t, agent) {
    const terminal = terminals().find((x) => x.address === agent.address);
    const id = this.sessionId();
    const { prefix, rest } = titleParts(sessionTitle(this.titles, id, agent.title, { agent, terminal }));
    return v_flex().flex_1().min_w(160)
      .child(h_flex().min_w(0).gap(6).font_family(backlogFonts.heading).text_size(design.titleSize).font_semibold().text_color(t.foreground)
        .when(Boolean(prefix), (el) => el.child((rest ? div().flex_none() : div().flex_1().min_w(0).truncate()).text_color(t.accent).child(prefix)))
        .when(!prefix || Boolean(rest), (el) => el.child(div().flex_1().min_w(0).truncate().child(rest || "Claude"))))
      .child(div().min_w(0).truncate().text_size(12).text_color(t.muted)
        .child(subtitle(repositoryFor(this.titles, id) ?? agent.space_name, agent.status, this.bq.length > 0)));
  }

  // The filter button left of search and its dropdown: a row per tool group (./filter.js GROUPS),
  // ticked for Show, a click flipping the group for every chat at once (the shared look's
  // `groups`) with the dropdown left open; a stretch of collapsed calls is one row that opens in
  // place. Messages always show and have no row. While a group differs from its default the button
  // is lit in the accent and a Reset row takes the defaults for the groups alone.
  filterDropdown(t) {
    const groups = chatLook().groups;
    const changed = groupsChanged(groups);
    const open = this.filterOpen;
    const row = ({ id, label }) => h_flex().id(`filter-${id}`).gap(8).px(8).h(26).items_center().rounded(5).text_size(12.5)
      .cursor_pointer().text_color(groups[id] === "show" ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
      .tooltip(groupTip(id, groups[id]))
      .on_click((_e, cx) => {
        const now = chatLook().groups;
        setLook({ groups: { ...now, [id]: now[id] === "show" ? "collapse" : "show" } });
        cx.notify();
      })
      .child(div().w(12).flex_none().text_color(t.accent).child(groups[id] === "show" ? "✓" : ""))
      .child(div().flex_1().min_w(0).truncate().child(label));
    const trigger = div().id("chat-filter").flex_none().p(HEADER.iconPad).rounded(6).cursor_pointer()
      .text_color(changed ? t.accent : open ? t.foreground : t.dim).when(open, (el) => el.bg(t.selected))
      .hover((s) => (changed ? s.bg(t.hover) : s.bg(t.hover).text_color(t.foreground)))
      .tooltip(filterTip(groups))
      .child(svg("mods/backlog-chat/filter.svg").size(HEADER.icon));
    return Popover.new("filter-drop").anchor("top_right")
      .open(open)
      .on_open_change((o, cx) => { this.filterOpen = o; cx.notify(); })
      .trigger(trigger)
      .content(v_flex().w(200).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .child(div().px(8).pt(4).pb(2).text_size(10.5).text_color(t.dim).child("Show tool calls"))
        .children(GROUPS.map(row))
        .when(changed, (el) => el
          .child(div().my(4).h(1).bg(t.border))
          .child(h_flex().id("filter-reset").px(8).pl(28).h(26).items_center().rounded(5).text_size(12.5).text_color(t.dim)
            .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Every group back to its default")
            .on_click((_e, cx) => { setLook({ groups: { ...GROUP_DEFAULTS } }); cx.notify(); }).child("Reset"))));
  }

  // Every 2 s: which session the agent is on now (/clear and /resume change it), and while
  // it's asking something, the bottom of its screen.
  tick(cx) {
    if (!this.warming) {
      this.warming = true;
      cx.spawn(async () => { try { await this.warm(); await this.scanOthers(); this.publish(); } finally { this.warming = false; } });
    }
    this.shareFill();
    // The skills on disk for the shown session's folder, for the / and "+" menus.
    this.readDisk(cx);
    this.readOrigin(cx);
    // Claude's own settings, for the effort a session starts on (see effortNow), every 30 s, and
    // at once when the shown session runs under another Claude folder (another account).
    const claudeNow = this.where?.claude ?? CLAUDE;
    if (claudeNow !== this.claudeSettingsOf) this.claudeSettingsAt = 0;
    if (Date.now() - (this.claudeSettingsAt ?? 0) > 30000) {
      this.claudeSettingsAt = Date.now();
      this.claudeSettingsOf = claudeNow;
      cx.spawn(async (cx) => {
        const text = await claudeFs.readText(`${claudeNow}/settings.json`);
        let s = null;
        try { s = text ? JSON.parse(text) : null; } catch {}
        if (JSON.stringify(s) !== JSON.stringify(this.claudeSettings)) { this.claudeSettings = s; cx.notify(); }
      });
    }
    // A dev container's Claude has its own settings (its CLAUDE_CONFIG_DIR): read them there,
    // every 30 s per container (the effort dropdown showed nothing for container agents).
    const container = this.where?.container;
    if (container) {
      const kept = (this.containerSettings ??= {})[container];
      if (Date.now() - (kept?.at ?? 0) > 30000) {
        this.containerSettings[container] = { ...kept, at: Date.now() };
        const where = this.where;
        cx.spawn(async (cx) => {
          const r = await inDocker(where, 'cat "$d/settings.json" 2>/dev/null').catch(() => null);
          let s = null;
          try { s = r?.stdout?.trim() ? JSON.parse(r.stdout) : null; } catch {}
          const now = this.containerSettings[container];
          if (JSON.stringify(s) !== JSON.stringify(now?.s)) { this.containerSettings[container] = { ...now, s }; cx.notify(); }
        });
      }
    }
    const agent = this.target();
    if ((agent?.address ?? null) !== this.address) { this.reset(agent?.address ?? null); cx.notify(); }
    this.autoView(agent);
    this.backlogTick(cx);
    this.gateTick(cx);
    const tickAt = Date.now();
    this.applyQueued(agent, tickAt, cx);
    // One tick at a time per agent; a slow one for the agent left behind doesn't hold this one up.
    if (!agent || this.busy === agent.address) return;
    const address = agent.address;
    this.busy = address;
    // Redraw only when something changed: a redraw rebuilds the markdown, which drops a
    // text selection in progress.
    const before = this.drawn();
    cx.spawn(async (cx) => {
      try {
        if (!this.where && Date.now() - this.looked > 10000) {
          this.looked = Date.now();
          const where = await locate(address);
          if (this.address !== address) return;
          this.where = where;
          this.missing = !where;
          if (!where) this.problem = `${NO_CLAUDE}: if it exited, start it again in the Terminal.`;
        }
        const where = this.where;
        if (where && this.address === address) {
          const session = await sessionOf(where, () => this.takenBy(address));
          if (this.address !== address) return;
          if (!session) { this.where = null; this.looked = 0; }
          else if (session.sessionId !== this.session?.sessionId || !this.file) {
            // In a container the file is read through docker, relative to its Claude folder.
            const file = where.container ? `projects/${folderName(session.cwd)}/${session.sessionId}.jsonl` : await transcriptOf(session, where.claude);
            if (this.address !== address) return;
            this.items = []; this.tools = new Map(); this.skills = new Map(); this.subs = new Map(); this.trail = []; this.pos = 0; this.limit = PAGE;
            this.fill = null; forgetRuns(this.runsOpen, address);
            this.background = [];
            this.session = session; this.file = file; this.problem = file ? null : "No transcript yet: say something.";
            if (file) { await this.load(cx); if (!where.container) this.watch(file, cx); }
          } else if (where.container || this.stale || !claudeFs.inHome(this.file)) {
            // Back to a kept chat: read what was added while away, and watch its folder again. An
            // account's transcript outside home is read every tick as well, as a container's is: herdr
            // may not watch a folder outside its read roots, and only the new bytes are read.
            this.stale = false;
            await this.load(cx);
            if (!where.container && this.address === address) this.watch(this.file, cx);
          }
          if (this.file && this.address === address) await this.loadSubs();
        }
        // While herdr says working the screen is read for turnOver alone: a box is shown only
        // once the turn is over (a Monitor keeps herdr at working after it).
        const text = agent.status === "working" ? (await hc(["read", address]).catch(() => null))?.stdout ?? "" : null;
        const over = text !== null && turnOver(text);
        const screen = agent.status === "blocked" ? await this.tail(address)
          : agent.status === "working" ? (over ? await this.boxText(address, text) : null) : await this.boxText(address);
        // herdr's own list leaves the background tasks' titles out: hc get has them.
        const background = agent.status === "working" && onlyBackground(this.reportOf(address))
          ? backgroundTitles((await hc(["get", address]).catch(() => null))?.stdout ?? "") : [];
        if (this.address === address) {
          this.over = { address, over };
          this.background = background;
          if (screenChanged(this.screen, screen)) this.screenScroll.scroll_to_item(1);
          this.screen = screen; this.screenAt = { address, at: tickAt };
        }
      } catch (e) {
        this.problem = String(e?.message ?? e);
      } finally {
        if (this.busy === address) this.busy = null;
        this.publish();
        if (this.drawn() !== before) cx.notify();
      }
    });
  }

  // What tick and watch can change on screen.
  drawn() {
    // A model / effort pick in flight: its timeout redraws too (see settlePick).
    const agent = this.target();
    const queued = agent ? this.queuedNow(agent).map((q) => `${q.at}:${Boolean(q.acting)}`).join(",") : "";
    // A model / effort / mode pick queued, cancelled or taken off the queue to apply.
    const deferred = JSON.stringify(queuedFor(this.deferred, this.address));
    return `${this.address}|${this.version}|${this.problem}|${this.screen}|${this.pending ? Date.now() > this.pending.until : ""}|${queued}|${this.modeSeen}|${deferred}|${this.background.join("\n")}`;
  }

  async tail(address) {
    const r = await hc(["read", address]);
    const lines = r.stdout.replace(/\r/g, "").split("\n");
    // From the rule above the prompt's first option ("1.") down, without the blank rows. Not the
    // last rule: questions have another one lower down, above "Chat about this".
    // 80 rows: a long question (paragraphs of context, four options with descriptions) is taller than 40.
    let start = Math.max(0, lines.length - 80);
    let first = lines.length - 1;
    while (first > start && !/^\s*(❯\s*)?1\.\s/.test(lines[first])) first--;
    if (first === start) first = lines.length - 3;
    for (let i = first; i > start; i--) if (/^\s*[─━]{20,}/.test(lines[i])) { start = i + 1; break; }
    return cleanScreen(lines.slice(start).join("\n")).split("\n").filter((l) => l.trim()).join("\n");
  }

  // A box of Claude's own on the screen of an agent Herdr calls idle or done (see BOX_FOOTER):
  // its text, from the last rule down. The chat shows it with keys (status), since a message
  // would be typed into it. null when the screen is the plain prompt.
  async boxText(address, read = null) {
    const r = read === null ? await hc(["read", address]).catch(() => null) : { stdout: read };
    const text = (r?.stdout ?? "").replace(/\r/g, "");
    // The screen is read anyway: its footer says the permission mode (the mode chip).
    const mode = modeFrom(text);
    if (mode && this.address === address) this.modeSeen = mode;
    if (!boxUp(text)) return null;
    const lines = text.trimEnd().split("\n");
    let start = Math.max(0, lines.length - 40);
    for (let i = lines.length - 1; i > start; i--) if (/^\s*([^\w\s])\1{19,}\s*$/.test(lines[i])) { start = i + 1; break; }
    return cleanScreen(lines.slice(start).join("\n")).split("\n").filter((l) => l.trim()).join("\n");
  }

  watch(file, cx) {
    const dir = file.replace(/[\\/][^\\/]+$/, "");
    if (this.watched === dir) return;
    this.watched = dir;
    cx.spawn(async (cx) => {
      try {
        while (this.watched === dir) {
          const changed = (await watchFolder(dir)).map((p) => p.replace(/\\/g, "/"));
          if (this.watched !== dir || !this.file) continue;
          const before = this.drawn();
          if (changed.some((p) => p.endsWith(this.file.split("/").pop()))) await this.load(cx);
          if (changed.some((p) => p.includes("/subagents/"))) await this.loadSubs();
          if (this.drawn() !== before) cx.notify();
        }
      } catch { this.watched = null; }
    });
  }

  // Reads what was added since last time. The file only grows; a half-written last line waits.
  async load(_cx) {
    const file = this.file;
    if (this.loading === file) { this.again = true; return; }
    this.loading = file;
    try {
      do {
        this.again = false;
        if (this.where?.container) { await this.loadDocker(this.where); continue; }
        const { text, end, more } = await readAfter(file, this.pos, LOAD_SLICE);
        if (file !== this.file) return;
        if (text === null) {
          this.items = []; this.tools = new Map(); this.skills = new Map(); this.subs = new Map(); this.trail = []; this.pos = 0;
          this.fill = null; forgetRuns(this.runsOpen, this.address);
          this.again = true;
        } else {
          // A part skipped (one line over a read's limit outside home, or not UTF-8) still moves `pos` on.
          if (text) this.ingest(text);
          if (end > this.pos) this.pos = end;
          if (more) this.again = true;
        }
      } while (this.again && file === this.file);
    } finally { if (this.loading === file) this.loading = null; }
  }

  // A container's transcript, polled (no folder watch in there): the bytes after `pos`, at most
  // CHUNK at a time (exec's output is capped), up to the last whole line. `into` is this chat or
  // one of its sub-agents (both have file, pos, items, tools).
  async loadDocker(where, into = this) {
    for (;;) {
      const file = into.file;
      const r = await inDocker(where, 'tail -c +"$3" "$d/$2" 2>/dev/null | head -c "$4"', file, String(into.pos + 1), String(CHUNK));
      if (file !== into.file || where !== this.where) return;
      const text = r.stdout;
      const end = text.lastIndexOf("\n") + 1;
      const full = Buffer.from(text, "utf8").length >= CHUNK - 16;
      if (end === 0) {
        // One line longer than a chunk: skip it.
        if (full) into.pos += Number((await inDocker(where, 'tail -c +"$3" "$d/$2" | head -n 1 | wc -c', file, String(into.pos + 1))).stdout.trim()) || 0;
        if (!full) return;
        continue;
      }
      const part = text.slice(0, end);
      this.ingest(part, into);
      into.pos += Buffer.from(part, "utf8").length;
      if (!full) return;
    }
  }

  // The sub-agents' transcripts, each with a .meta.json naming the tool call that started it,
  // read like the main one: only what was added. A finished one is read once more, then left.
  async loadSubs() {
    if (!this.file) return;
    if (this.subsBusy) { this.subsAgain = true; return; }
    this.subsBusy = true;
    try {
      do {
        this.subsAgain = false;
        await this.readSubs(this.where, this.subs, this.file.replace(/\.jsonl$/, "/subagents"));
      } while (this.subsAgain);
    } finally { this.subsBusy = false; }
  }

  // metasOnly: just the meta files (for the count), not the transcripts.
  async readSubs(where, subs, dir, metasOnly = false) {
    const metas = [];
    if (where?.container) {
      const r = await inDocker(where, 'cd "$d/$2" 2>/dev/null || exit 0; for f in *.meta.json; do [ -f "$f" ] && printf "%s %s\\n" "${f%.meta.json}" "$(tr -d "\\n" < "$f")"; done', dir);
      for (const line of r.stdout.split("\n")) {
        const m = /^(\S+) (\{.*\})$/.exec(line.trim());
        if (m) metas.push([m[1], m[2]]);
      }
    } else {
      const finished = new Set([...subs.values()].filter((s) => s.finished).map((s) => s.name));
      for (const f of await claudeFs.list(dir)) {
        const name = f.endsWith(".meta.json") ? f.slice(0, -".meta.json".length) : null;
        if (name && !finished.has(name)) metas.push([name, await claudeFs.readText(`${dir}/${f}`)]);
      }
    }
    for (const [name, text] of metas) {
      let meta;
      try { meta = JSON.parse(text); } catch { continue; }
      const key = meta.toolUseId ?? name;
      const sub = subs.get(key) ?? { name, file: `${dir}/${name}.jsonl`, pos: 0, items: [], tools: new Map(), skills: new Map() };
      if (Boolean(meta.finished) !== Boolean(sub.finished)) this.version = (this.version ?? 0) + 1;
      Object.assign(sub, { type: meta.agentType, model: meta.model, about: meta.description, finished: Boolean(meta.finished) });
      subs.set(key, sub);
    }
    if (metasOnly) return;
    for (const sub of subs.values()) {
      if (sub.read) continue;
      const finished = sub.finished;
      if (where?.container) await this.loadDocker(where, sub);
      else {
        for (;;) {
          const { text, end, more } = await readAfter(sub.file, sub.pos).catch(() => ({ text: "" }));
          if (text) this.ingest(text, sub);
          if (!(end > sub.pos)) break;
          sub.pos = end;
          if (!more) break;
        }
      }
      if (finished) sub.read = true;
    }
  }

  // `into`: this chat, or a sub-agent (whose lines are all "sidechain" ones).
  ingest(chunk, into = this) {
    for (const line of chunk.split("\n")) {
      // Claude's queue of messages sent during a turn (see queueOp).
      if (into === this && line.startsWith('{"type":"queue-operation"')) { this.queueOp(line); continue; }
      // The conversation's lines; the rest (api requests, snapshots, modes) start with "type".
      if (!line.startsWith('{"parentUuid"')) continue;
      this.version = (this.version ?? 0) + 1;
      let d;
      try { d = JSON.parse(line); } catch { continue; }
      if (d.isSidechain && into === this) continue;
      if (d.type === "system" && d.subtype === "compact_boundary") {
        into.items.push({ kind: "note", text: "Conversation compacted" });
        if (into === this && typeof d.compactMetadata?.postTokens === "number" && d.compactMetadata.postTokens > 0) this.fill = { tokens: d.compactMetadata.postTokens, model: this.fill?.model };
      }
      if (d.type === "attachment" && d.attachment?.type === "skill_listing" && into === this) this.learnSkills(d.attachment.content);
      // A message sent during a turn, as Claude took it at its next step (2.1.323: an attachment
      // line; before, a reminder in a user line, see said).
      if (d.type === "attachment" && d.attachment?.type === "queued_command" && typeof d.attachment.prompt === "string"
        && (d.attachment.origin?.kind ?? "human") === "human") {
        const text = d.attachment.prompt.trim();
        for (const one of deliveries(text) ?? [{ text }]) {
          if (one.text && !into.items.slice(-6).some((x) => x.mid && x.text === one.text)) into.items.push({ kind: "user", ...one, mid: true, at: Date.parse(d.timestamp) });
        }
        continue;
      }
      if (d.isMeta || d.isCompactSummary) continue;
      const content = d.message?.content;
      if (d.type === "user") {
        // Each user line carries the mode it was sent in (the mode chip's fallback, see modeNow).
        if (into === this && typeof d.permissionMode === "string") this.modeSaid = modeName(d.permissionMode) ?? this.modeSaid;
        // The reply before this message: a fork "before this message" resumes up to it.
        const before = into === this && this.lastReply?.session === d.sessionId ? this.lastReply.uuid : undefined;
        if (typeof content === "string") this.said(content, into, before, Date.parse(d.timestamp));
        else for (const b of content ?? []) {
          if (b.type === "tool_result") {
            const tool = into.tools.get(b.tool_use_id);
            // Kept clipped to what's shown: whole file reads add up, and a big heap makes the
            // garbage collector slow enough to run a render past Herdr's time limit.
            if (tool) {
              tool.result = clip(resultText(b.content)); tool.error = Boolean(b.is_error);
              // An Edit's or Write's patch (its originalFile, the whole file, is not kept).
              const done = d.toolUseResult;
              if (Array.isArray(done?.structuredPatch) && done.filePath === tool.input?.file_path) {
                tool.patch = keepPatch(done.structuredPatch); tool.diff = undefined;
              }
            }
          } else if (b.type === "text") this.said(b.text, into, before, Date.parse(d.timestamp));
          else if (b.type === "image") into.items.push({ kind: "user", text: "🖼 image" });
        }
      } else if (d.type === "assistant") {
        // Where a fork made at the next message of yours starts from (see fork).
        if (into === this) this.lastReply = { session: d.sessionId, uuid: d.uuid };
        if (into === this && /^claude-/.test(d.message?.model ?? "")) this.model = modelLabel(d.message.model);
        // How full the context is: what this reply's request held, plus the reply (see shareFill).
        // An API error's line ("<synthetic>") has no usage.
        const u = d.message?.usage;
        const held = (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0);
        if (into === this && held > 0) this.fill = { tokens: held + (u.output_tokens ?? 0), model: d.message.model };
        for (const b of content ?? []) {
          if (b.type === "text" && b.text.trim()) into.items.push({ kind: "claude", text: b.text.trim(), cwd: d.cwd });
          else if (b.type === "tool_use") {
            const tool = { kind: "tool", id: b.id, name: b.name, input: b.input, at: Date.parse(d.timestamp) };
            into.tools.set(b.id, tool);
            into.items.push(tool);
          }
        }
      }
    }
  }

  // What the person typed, or what Claude Code put in their turn (slash commands, ! commands).
  said(raw, into = this, before = undefined, at = undefined) {
    // A message sent during a turn reaches Claude inside a reminder, at its next step.
    const mid = /<system-reminder>\s*The user sent a new message while you were working:\n([\s\S]*?)\n\nThis is how Claude Code surfaces/.exec(raw);
    if (mid) {
      for (const one of deliveries(mid[1]) ?? [{ text: mid[1].trim() }]) into.items.push({ kind: "user", ...one, mid: true, before, at });
      return;
    }
    const text = raw.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
    if (!text || text.startsWith("<local-command-caveat>")) return;
    const command = tag(text, "command-name");
    if (command) return into.items.push({ kind: "user", text: `${command} ${tag(text, "command-args") ?? ""}`.trim() });
    const bash = tag(text, "bash-input");
    if (bash) return into.items.push({ kind: "user", text: `! ${bash}` });
    const out = tag(text, "local-command-stdout") ?? tag(text, "bash-stdout");
    if (out !== undefined && into === this) {
      const model = /^(?:Set model to|Kept model as) `([^`]+)`/.exec(out);
      if (model) this.model = modelLabel(model[1]);
      const effort = /^Set effort level to (\w+)/.exec(out);
      if (effort) this.effort = { level: effort[1], model: this.modelNow() };
    }
    if (out !== undefined) return out && into.items.push({ kind: "note", text: plain(out), mono: true });
    if (text.startsWith("[Request interrupted")) return into.items.push({ kind: "note", text: "Interrupted" });
    // Another session's message (./sender.js); herdr's own notices are left out, as Claude Code's are.
    const sent = deliveries(text);
    if (sent) {
      for (const one of sent) if (one.from && one.text) into.items.push({ kind: "user", ...one, before, at });
      return;
    }
    if (/^<[\w-]+>/.test(text)) return;
    into.items.push({ kind: "user", text, before, at });
  }

  // The session's skills, for the / menu: its skill_listing's "- name: what it does" lines and
  // the "- name" lines that came without a description (most plugin skills), names as listed.
  learnSkills(content) {
    for (const [name, about] of parseSkillListing(content)) this.skills.set(name, about);
  }

  // The skills on disk for the shown session's folder, read off the UI thread and kept per
  // Claude folder (the session's account) and folder for DISK_MS; `fresh` reads again now (the "+"
  // menu opening). Not in a dev container, whose Claude sees its own folders, and not while
  // herdr-app check loads the mod.
  readDisk(cx, fresh = false) {
    const folder = this.session?.cwd;
    if (checking() || this.where?.container || !folder) return;
    const claude = this.where?.claude ?? null;
    const key = diskKey(claude, folder);
    const kept = this.disk.get(key);
    if (kept?.busy || (!fresh && kept && Date.now() - kept.at < DISK_MS)) return;
    this.disk.set(key, { ...(kept ?? { plugins: [], skills: [] }), at: Date.now(), busy: true });
    cx.spawn(async (cx) => {
      let found = null;
      try { found = await discoverSkills({ home: home(), folder, fs: DISK, claude }); } catch {}
      const now = this.disk.get(key);
      this.disk.set(key, { ...(found ?? { plugins: now?.plugins ?? [], skills: now?.skills ?? [] }), at: Date.now(), busy: false });
      cx.notify();
    });
  }

  // Reads the GitHub repository of the shown session's folder, again every DISK_MS until it is found.
  // Not in a dev container, whose folder is not on this machine.
  readOrigin(cx) {
    const folder = this.session?.cwd;
    const kept = this.origins.get(folder);
    if (checking() || this.where?.container || !folder || kept?.repository || Date.now() - (kept?.at ?? 0) < DISK_MS) return;
    this.origins.set(folder, { at: Date.now(), repository: null });
    cx.spawn(async (cx) => {
      const out = await exec("git", ["-C", folder, "remote", "get-url", "origin"], { timeout: 10_000 }).catch(() => null);
      const repository = out?.code === 0 ? repositoryOfOrigin(out.stdout) : null;
      if (!repository) return;
      this.origins.set(folder, { at: Date.now(), repository });
      cx.notify();
    });
  }

  // What Claude reports it is doing, or null.
  reportOf(address) {
    const report = terminals().find((x) => x.address === address)?.report;
    return typeof report === "object" ? report?.msg ?? null : null;
  }

  // The shown session's skills on disk, { plugins, skills }; empty in a dev container.
  diskNow() {
    const kept = !this.where?.container && this.session?.cwd ? this.disk.get(diskKey(this.where?.claude ?? null, this.session.cwd)) : null;
    return { plugins: kept?.plugins ?? [], skills: kept?.skills ?? [] };
  }

  // The plugins the "+" menu drills into: those on disk, else the listing's namespaced skills
  // grouped by plugin (a dev container's Claude, read only through its transcript).
  plusPlugins() {
    const { plugins } = this.diskNow();
    if (plugins.length) return plugins;
    const grouped = new Map();
    for (const [name, description] of this.skills) {
      const plugin = name.slice(0, Math.max(0, name.indexOf(":")));
      if (!plugin) continue;
      if (!grouped.has(plugin)) grouped.set(plugin, []);
      grouped.get(plugin).push({ name, description });
    }
    return [...grouped].map(([name, skills]) => ({ name, skills }));
  }

  // The / menu: Claude's commands and this session's skills matching what's typed after "/"
  // (matchSlash ranks them). The listing's names win; the skills on disk give a listed skill
  // with no description its own, and stand in for the listing until the transcript has one.
  matches() {
    if (!this.slash || this.menuOff) return [];
    const { plugins, skills } = this.diskNow();
    const disk = [...skills, ...plugins.flatMap((p) => p.skills)].map((s) => [s.name, s.description ?? ""]);
    const about = new Map(disk);
    const listed = this.skills.size
      ? [...this.skills].map(([name, text]) => [name, text || about.get(name) || ""])
      : disk;
    const list = matchSlash(this.slash.q, [...COMMANDS, ...listed]);
    // The list can shrink under the highlight while the menu is open (the listing replacing
    // the disk set, a fresh disk read, a session switch): keep the row Tab and Enter act on real.
    if (this.menuAt >= list.length) { this.menuAt = Math.max(0, list.length - 1); this.menuTop = Math.min(this.menuTop, this.menuAt); }
    return list;
  }

  // The window of MENU_ROWS rows over `length` matches that keeps the highlighted one in view.
  menuWindow(length) {
    const last = Math.max(0, length - MENU_ROWS);
    if (this.menuAt < this.menuTop) this.menuTop = this.menuAt;
    else if (this.menuAt >= this.menuTop + MENU_ROWS) this.menuTop = this.menuAt - MENU_ROWS + 1;
    this.menuTop = Math.max(0, Math.min(this.menuTop, last));
    return this.menuTop;
  }

  // Puts the picked name in place of the "/word" being typed (Enter's newline dropped), with
  // a space after it, and the caret after that.
  complete(name) {
    const { text, start, end } = this.slash;
    const rest = text.slice(end);
    const head = `${text.slice(0, start)}/${name}${rest.startsWith(" ") ? "" : " "}`;
    this.slash = null;
    this.box.set_value(head + rest);
    this.box.set_selected_range({ start: head.length, end: head.length });
    this.typed = this.box.value();
    this.box.focus();
  }

  // A / menu key (see the bindings in init).
  menuKey(key, cx) {
    const list = this.matches();
    if (!list.length) return;
    if (key === "down") this.menuAt = (this.menuAt + 1) % list.length;
    else if (key === "up") this.menuAt = (this.menuAt + list.length - 1) % list.length;
    else if (key === "fill") this.complete(list[this.menuAt][0]);
    else if (key === "close") this.menuOff = true;
    else this.slash = null;
    cx.notify();
  }

  // Claude's terminal can be left in one of its own boxes by a stray key (Ctrl+R = "Filter
  // history", seen 2026-11-07: Herdr still says idle, and a send just types into the box, so the
  // chat looked dead). Its footer says "Esc to cancel": press Esc (twice at most) before sending.
  // False = the box is still there, so nothing may be typed.
  async leaveMenu(address, cx) {
    for (let i = 0; i < 3; i++) {
      const r = await hc(["read", address]).catch(() => null);
      if (!boxUp(r?.stdout ?? "")) return true;
      if (i === 2) break;
      await hc(["keys", address, "esc"]);
      await cx.sleep(250);
    }
    return false;
  }

  note(text, cx) {
    this.pasteNote = text;
    cx.notify();
    cx.timer.after(6000, (cx) => { if (this.pasteNote === text) { this.pasteNote = null; cx.notify(); } });
  }

  // Opens Windows voice typing on the box, which types what it hears at the caret.
  // A click while the last one's keys are on their way is ignored: a second Win+H would undo them.
  talk(cx) {
    this.box.focus();
    if (this.talking) return;
    this.talking = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec("powershell", ["-NoProfile", "-Command", voiceScript()], { timeout: 15_000 })
        .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
      this.talking = false;
      cx.notify();
      const note = voiceNote(r);
      if (note) this.note(note, cx);
    });
  }

  send(cx) {
    const text = this.box.value().trim();
    if (!this.address || (!text && !this.imageCount(this.address) && !this.attachedTo(this.address).length)) return;
    const address = this.address;
    // A file still on its way into the container would miss the message.
    if (this.copying) return this.note("Still copying an attachment into the container…", cx);
    this.box.set_value("");
    this.typed = "";
    this.slash = null;
    // While Claude asks, what's typed is the "Type something" answer.
    if (text && ask.typeAnswer(this, text, cx)) { cx.timer.after(600, (cx) => this.tick(cx)); return cx.notify(); }
    this.images = 0;
    // The attachments go as a line each after the text: `[Image: <path>]` or `[File: <path>]`, in a
    // dev container the path of its copy there. Queued while Claude works, they stay with the text.
    const files = this.attachedTo(address);
    this.attached.delete(address);
    const message = composeMessage(text, files);
    // Images pasted with the paste key (off Windows) are already in Claude's prompt: Enter alone sends them.
    // Done too: Herdr keeps an agent "done" while the Chat is in front, and a box left open after
    // a turn (the "Teach auto mode" offer, 2026-11-10) took the message and its Enter.
    const idle = !["working", "blocked"].includes(this.target()?.status);
    // While Claude works, the message waits in its prompt as a queued message: shown in the log
    // until the transcript has it (queuedNow), with "Send now" (steer).
    if (message && this.target()?.status === "working") this.queueFor(address).push({ text: message, at: Date.now() });
    cx.spawn(async (cx) => {
      if (idle && !(await this.leaveMenu(address, cx))) {
        if (this.address === address && !this.box.value()) { this.box.set_value(text); this.typed = text; }
        // Back in front of any attached meanwhile, each path once.
        if (files.length) this.attached.set(address, withAttachments(files, this.attachedTo(address), { windows: /^win/.test(os.platform()) }));
        return this.note("Claude's terminal has a box open that Esc didn't close: answer it there first.", cx);
      }
      await hc(message ? ["send", address, message] : ["keys", address, "enter"]);
    });
    // These open a menu or a screen in Claude's terminal: show it there.
    if (OPENS.has(text.slice(1))) this.toTerminal(address);
    cx.notify();
  }

  menu(t) {
    const list = this.matches();
    if (!list.length) return null;
    const opens = (name) => OPENS.has(name);
    const top = this.menuWindow(list.length);
    const shown = list.slice(top, top + MENU_ROWS);
    const more = list.length > MENU_ROWS ? ` · ${this.menuAt + 1} of ${list.length}` : "";
    return v_flex().p(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
      .children(shown.map(([name, about], k) => [name, about, top + k]).map(([name, about, i]) => h_flex().id(`cmd-${name}`).gap(10).px(8).py(4).rounded(6).items_center()
        .cursor_pointer().when(i === this.menuAt, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { this.complete(name); cx.notify(); })
        .child(div().w(170).flex_none().truncate().text_color(t.foreground).child(`/${name}`))
        .child(div().flex_1().min_w(0).truncate().text_size(px(12)).text_color(t.dim).child(about))
        .when(opens(name), (el) => el.child(div().flex_none().text_size(px(10)).text_color(t.dim).child("opens in Terminal")))))
      .child(div().px(8).pt(4).text_size(px(10)).text_color(t.dim)
        .child((this.slash.start > 0 ? "Enter, Tab or click fills in · ↑↓ · Esc" : "Enter runs · Tab or click fills in · ↑↓ · Esc") + more));
  }

  // --- The "+" menu ----------------------------------------------------------------------------

  // Puts text in the box at the caret (insertAt), the caret after it, and focus back in the box.
  // A `spaced` insert (a file reference) gets a space after it at the end of the box, so the
  // next word typed doesn't run into the path.
  insert(text, cx, spaced = false) {
    const value = this.box.value();
    const caret = Math.min(this.box.selected_range()?.end ?? value.length, value.length);
    let next = insertAt(value, caret, text);
    if (spaced && next.caret === next.text.length) next = { text: `${next.text} `, caret: next.caret + 1 };
    this.box.set_value(next.text);
    this.box.set_selected_range({ start: next.caret, end: next.caret });
    this.typed = next.text;
    // "/" opens the / menu on the empty word; a filled-in skill or a path leaves it closed.
    this.slash = text === "/" ? slashAt(next.text, next.caret) : null;
    this.menuAt = 0; this.menuTop = 0; this.menuOff = false;
    this.box.focus();
    cx.notify();
  }

  // A "+" menu pick (see plusMenu): files as "@" references at the caret, a folder as /add-dir
  // sent to Claude (it asks in its own terminal), "/" to open the / menu, or the Plugins list.
  plusPick(id, cx) {
    if (id === "plugins") { this.plus = "plugins"; return cx.notify(); }
    this.plus = null;
    if (id === "slash") return this.insert("/", cx);
    if (id === "files") {
      const address = this.address;
      cx.spawn(async (cx) => {
        let files = null;
        try { files = await pickFiles({ prompt: "Add", multiple: true }); } catch { return this.note("The file picker didn't open.", cx); }
        // Another session shown by now: its draft is not the one the files were picked for.
        if (files?.length && this.address === address) this.insert(files.map(fileRef).join(" "), cx, true);
      });
    } else if (id === "folder") {
      const address = this.address;
      cx.spawn(async (cx) => {
        let folder = null;
        try { folder = await pickFolder({ prompt: "Add" }); } catch { return this.note("The folder picker didn't open.", cx); }
        if (folder && address) await this.addDir(address, folder, cx);
      });
    }
    cx.notify();
  }

  // Adds a working folder to the session the way Claude Desktop does: /add-dir, which Claude
  // confirms in its own terminal (add-dir is in OPENS), so the chat flips there.
  async addDir(address, folder, cx) {
    const agent = agents().find((a) => a.address === address);
    if (["working", "blocked"].includes(agent?.status)) return this.note("Add a folder once Claude has stopped.", cx);
    if (!(await this.leaveMenu(address, cx))) return this.note("Claude's terminal has a box open that Esc didn't close: answer it there first.", cx);
    await hc(["send", address, `/add-dir ${folder}`]);
    this.toTerminal(address);
  }

  // The talk button at the box's right: voice.js opens Windows voice typing on the box.
  talkButton(t) {
    return div().id("talk-button").flex_none().size(22).flex().items_center().justify_center().rounded(7)
      .cursor_pointer().text_color(this.talking ? t.accent : t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(VOICE_TOOLTIP)
      .on_click((_e, cx) => this.talk(cx))
      .child(svg("mods/backlog-chat/mic.svg").size(15));
  }

  // The "+" button left of the box and its popover: the four items, then Plugins, then a
  // plugin's skills, each list after the first with a back row.
  plusButton(t) {
    const open = Boolean(this.plus);
    const plugins = this.plusPlugins();
    const row = (id, label, onClick, { enabled = true, why = "", dim = false } = {}) => h_flex().id(`plus-${id}`).gap(8).px(8).h(26)
      .items_center().rounded(5).text_size(px(12.5))
      .when(enabled, (el) => el.cursor_pointer().text_color(dim ? t.dim : t.foreground).hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx)))
      .when(!enabled, (el) => el.text_color(t.dim))
      .when(Boolean(why), (el) => el.tooltip(why))
      .child(div().flex_1().min_w(0).truncate().child(label));
    const head = (text) => div().px(8).pt(4).pb(2).text_size(px(10.5)).text_color(t.dim).truncate().child(text);
    let rows;
    if (this.plus && typeof this.plus === "object") {
      const drill = pluginSkills(plugins, this.plus.plugin);
      rows = [row("back", `‹ ${drill?.back ?? "Plugins"}`, (cx) => { this.plus = "plugins"; cx.notify(); }, { dim: true }),
        head(drill?.title ?? this.plus.plugin),
        ...(drill?.skills ?? []).map((s) => row(`skill-${s.name}`, `/${s.name}`, (cx) => { this.plus = null; this.insert(s.fill.trimEnd(), cx, true); },
          { why: s.description }))];
    } else if (this.plus === "plugins") {
      rows = [row("back", "‹ Back", (cx) => { this.plus = "root"; cx.notify(); }, { dim: true }), head("Plugins"),
        ...pluginRows(plugins).map((p) => row(`plugin-${p.name}`, p.label, (cx) => { this.plus = { plugin: p.name }; cx.notify(); }))];
    } else {
      rows = plusMenu({ container: Boolean(this.where?.container), plugins })
        .map((item) => row(item.id, item.label, (cx) => this.plusPick(item.id, cx), item));
    }
    const trigger = div().id("plus-trigger").flex_none().size(28).flex().items_center().justify_center().rounded(7)
      .border(1).border_color(open ? t.accent : t.border).bg(t.background).cursor_pointer()
      .text_size(px(16)).text_color(open ? t.foreground : t.muted)
      .hover((s) => s.text_color(t.foreground).border_color(t.input))
      .tooltip("Add files, a folder, a slash command or a plugin's skill")
      .child("+");
    return Popover.new("plus").anchor("bottom_left")
      .open(open)
      .on_open_change((o, cx) => {
        this.plus = o ? "root" : null;
        if (o) this.readDisk(cx, true);
        cx.notify();
      })
      .trigger(trigger)
      .content(v_flex().id("plus-list").w(280).max_h(360).overflow_y_scroll().p(4).gap(1).mb(6).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .children(rows));
  }

  // A paste with no text: files copied in Explorer, or an image. On Windows the clipboard is read
  // with .NET (PowerShell -STA): copied files attach where they are, an image is saved as
  // %TEMP%\backlog-herdr\<tab id>\paste-<n>.png and attaches as that file, deleted when the tab
  // closes (backlog-sessions sweeps the folder). Elsewhere a local Claude reads the clipboard
  // itself on its paste-image key (Ctrl+V) and puts "[Image #n]" in its prompt, ahead of what we
  // send; typing "[Image #n]" ourselves would only send the words.
  pasteOther(cx) {
    if (!this.address) return;
    const address = this.address;
    const where = this.where;
    if (!/^win/.test(os.platform())) {
      if (where?.container) return this.note("Pasting into a dev container needs Windows; drop the file instead", cx);
      // The paste key would go to a box open on Claude's screen, not its prompt.
      if (this.screen && this.target()?.status !== "blocked") return this.note("Close the box in Claude's terminal first", cx);
      this.images = (this.images ?? 0) + 1;
      cx.spawn(async () => { await hc(["keys", address, "ctrl+v"]); });
      return cx.notify();
    }
    let script;
    try { script = clipboardScript(agents().find((a) => a.address === address)?.tab); }
    catch { return this.note("Couldn't find this session's tab to save the image under", cx); }
    cx.spawn(async (cx) => {
      const r = await exec("powershell", ["-NoProfile", "-STA", "-Command", script], { timeout: 30_000 })
        .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
      const got = r.code === 0 ? clipboardResult(r.stdout) : null;
      if (got?.image) await this.attach(address, where, attachmentsFrom([got.image], { saved: true }), cx);
      else if (got?.files.length) await this.attach(address, where, attachmentsFrom(got.files), cx);
      else if (r.code === 3 || got) this.note("Nothing to attach on the clipboard", cx);
      else this.note(`Couldn't read the clipboard: ${String(r.stderr || `exit ${r.code}`).trim().slice(0, 200)}`, cx);
    });
  }

  // Files dropped on the chat attach to the next message.
  dropFiles(paths, cx) {
    const list = attachmentsFrom(paths);
    if (!this.address || !list.length) return;
    const address = this.address;
    const where = this.where;
    cx.spawn(async (cx) => { await this.attach(address, where, list, cx); });
  }

  // A dev container's Claude runs on Linux and cannot see this computer's files: each one is
  // copied to its /tmp with `docker cp` (no shell between), and that path goes with the message.
  // That Claude runs with bypassPermissions, so it reads /tmp without asking.
  async attach(address, where, list, cx) {
    let ready = list;
    if (where?.container) {
      const copying = "Copying into the container…";
      this.copying = (this.copying ?? 0) + 1;
      this.pasteNote = copying;
      cx.notify();
      ready = [];
      // The count always comes down again, or every later send would wait on it.
      try {
        for (const a of list) {
          const target = containerTarget(a.path, newUuid().slice(0, 8));
          const r = await Promise.resolve()
            .then(() => exec("docker", dockerCopyArgs(a.path, where.container, target), { timeout: 120_000 }))
            .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
          if (r.code === 0) ready.push({ ...a, target });
          else this.note(`Couldn't copy ${a.name} into the container: ${String(r.stderr || `exit ${r.code}`).trim().slice(0, 200)}`, cx);
        }
      } finally {
        this.copying -= 1;
        if (this.pasteNote === copying) this.pasteNote = null;
      }
    }
    this.attached.set(address, withAttachments(this.attachedTo(address), ready, { windows: /^win/.test(os.platform()) }));
    cx.notify();
  }

  attachedTo(address) {
    return this.attached.get(address) ?? [];
  }

  // Removing an attachment before it is sent deletes a clipboard image saved for it.
  detach(address, a, cx) {
    const left = withoutAttachment(this.attachedTo(address), a.path, { windows: /^win/.test(os.platform()) });
    if (left.length) this.attached.set(address, left); else this.attached.delete(address);
    if (a.saved) cx.spawn(async () => { await unlink(a.path).catch(() => {}); });
    cx.notify();
  }

  // How many images wait in Claude's prompt (pasted with its paste key, off Windows).
  imageCount(_address) {
    return this.images ?? 0;
  }

  // Remove: drops every attachment (deleting the saved images), and Esc twice empties Claude's
  // prompt of images pasted into it (not while it's working: Esc stops it).
  dropImages(cx) {
    const address = this.address;
    const saved = this.attachedTo(address).filter((a) => a.saved);
    this.attached.delete(address);
    if (saved.length) cx.spawn(async () => { for (const a of saved) await unlink(a.path).catch(() => {}); });
    if (this.images) {
      this.images = 0;
      cx.spawn(async () => { await hc(["keys", address, "esc", "esc"]); });
    }
    cx.notify();
  }

  // Opens the image viewer (./image-viewer.js) on `path`: from a chip already drawing, its save
  // taking the chip's place; from the transcript view-only, its Annotate's save attaching as a new
  // image. Drawing needs Windows (the save is PowerShell's) and the tab, whose folder under
  // %TEMP%\backlog-herdr the annotated copy goes in, as a paste does.
  openImage(path, { chip = false } = {}) {
    const address = this.address;
    if (!address || !path) return;
    const windows = /^win/.test(os.platform());
    const tab = agents().find((a) => a.address === address)?.tab ?? null;
    const request = viewerRequestId();
    this.viewing.set(request, { address, where: this.where, from: chip ? path : null });
    openOverlay({ mod: "backlog-chat", kind: "dialog", modal: true, width: 0.85, height: 0.85, props: { imageViewer: {
      path: hostPath(path, windows), folder: tab, request, mode: chip ? "annotate" : "view", canAnnotate: windows && tab != null,
    } } });
  }

  // Opens a link of the chat's text (./link-target.js): a web address in the browser, an image in the
  // viewer, a file with the desktop's app where ./open-file.js allows its kind, and any other, which
  // the desktop could run, as text (./open-in-editor.mjs). What is not opened says so.
  openLink(url, folder, cx) {
    const platform = os.platform();
    const target = linkTarget(url, { folder: folder ?? this.session?.cwd, home: home(), windows: /^win/.test(platform) });
    if (target?.kind === "web") return cx.open_url(target.url);
    const refused = (body) => notify({ title: "Link not opened", body, level: "warning" });
    if (!target) return refused(`The chat opens web links and files on this computer, not ${url}`);
    if (this.where?.container) return refused(`${target.path} is in the dev container.`);
    if (target.kind === "image") return this.openImage(target.path);
    const opener = openCommand(platform, target.path)
      ?? { command: "node", args: [`${appHome()}/mods/backlog-chat/open-in-editor.mjs`, target.path, ...(target.line ? [String(target.line)] : [])] };
    cx.spawn(async () => {
      try {
        // A missing "x.md" makes Windows' `start` run an "x.md.cmd" beside it, so the file must be there.
        const there = await exec("node", ["-e", IS_FILE, target.path], { timeout: 15_000 });
        if (there.code !== 0) return refused(`There is no file ${target.path}`);
        const r = await exec(opener.command, opener.args, { timeout: 15_000 });
        // Explorer answers 1 whether or not it opened the file.
        if (r.code !== 0 && opener.command !== "explorer.exe") throw new Error(String(r.stderr || `exit ${r.code}`).trim().slice(0, 200));
      } catch (e) { refused(`${target.path}: ${e?.message ?? e}`); }
    });
  }

  // A viewer's save for one this view opened: the annotated copy takes its chip's place (a saved
  // paste it replaces is deleted, a file of the person's own never touched), or attaches as a new
  // image when it came from the transcript or the chip went with a send meanwhile. A dev container
  // gets its own copy, as any attachment does (attach).
  takeAnnotated(cx) {
    if (!this.viewing.size) return;
    const got = annotatedFor(shared(ANNOTATED), this.viewing);
    if (!got) return;
    const { address, where, from } = this.viewing.get(got.id);
    this.viewing.delete(got.id);
    setShared(ANNOTATED, null);
    const [copy] = attachmentsFrom([got.to], { saved: true });
    if (!copy) return;
    const windows = /^win/.test(os.platform());
    const list = this.attachedTo(address);
    const left = from ? withoutAttachment(list, from, { windows }) : list;
    const old = left.length < list.length ? list.find((a) => !left.includes(a)) : null;
    if (old?.saved) cx.spawn(async () => { await unlink(old.path).catch(() => {}); });
    if (old && !where?.container) {
      this.attached.set(address, withReplacedAttachment(list, from, copy, { windows }));
      return cx.notify();
    }
    if (left.length) this.attached.set(address, left); else this.attached.delete(address);
    cx.spawn(async (cx) => { await this.attach(address, where, [copy], cx); });
  }

  // The image paths a row names, found once per text (a tool's result arrives later).
  imagesOf(item) {
    const from = item.kind === "tool" ? item.result : item.text;
    if (!item.images || item.imagesFrom !== from) {
      item.images = item.kind === "tool" ? imagePathsOfTool(item) : imagePathsIn(item.text);
      item.imagesFrom = from;
    }
    return item.images;
  }

  // A row's images as links under it, each opening the viewer.
  imageLinks(t, paths, key) {
    return h_flex().flex_wrap().gap(6).pt(4).children(paths.slice(0, 12).map((path, k) => h_flex().id(`image-${key}-${k}`).max_w(280).gap(4)
      .px(6).py(1).items_center().rounded(5).bg(t.raised).text_size(px(11.5)).text_color(t.muted).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(`${path}\nOpen in the image viewer`)
      .on_click((_e, cx) => { cx.stop_propagation(); this.openImage(path); })
      .child(div().flex_none().child("🖼"))
      .child(div().min_w(0).truncate().child(nameOf(path)))));
  }

  // An attachment over the box: its kind, its name (the path on hover) and ×. An image's kind and
  // name open it in the image viewer, drawing (openImage).
  attachmentChip(t, address, a, i) {
    const image = a.kind === "image";
    const where = a.target ? `${a.path} → ${a.target}` : a.path;
    return h_flex().id(`attachment-${i}`).flex_none().max_w(260).gap(6).pl(8).pr(4).py(2).items_center().rounded(6)
      .bg(t.raised).text_color(t.foreground)
      .tooltip(image ? `${where}\nClick to view it or draw on it` : where)
      .child(h_flex().id(`attachment-open-${i}`).min_w(0).gap(6).items_center()
        .when(image, (el) => el.cursor_pointer().hover((s) => s.opacity(0.8)).on_click(() => this.openImage(a.path, { chip: true })))
        .child(div().flex_none().text_color(t.muted).child(image ? "🖼" : "📄"))
        .child(div().min_w(0).truncate().child(a.name)))
      .child(div().id(`attachment-x-${i}`).flex_none().px(4).rounded(4).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .tooltip("Remove")
        .on_click((_e, cx) => this.detach(address, a, cx))
        .child("×"));
  }

  // A copy of this conversation in a new tab of the same space: `claude --resume <id> --fork-session`
  // gives the copy its own session id, so the two go on separately. With `at` (the uuid of a reply)
  // the copy ends at that reply: its lines up to there go to a new session file (`cutCopy`),
  // which is resumed. Not --resume-session-at: print mode honors it, the interactive TUI ignores it
  // (tested 2026-10-31). A dev-container agent's copy starts in the dev container (its sessions
  // are on the shared volume) like the "Claude (dev container)" program does.
  // `forkNote` in the header says it's under way, or why it failed (a cut copy takes a few seconds).
  async fork(agent, at, cx) {
    const session = this.session;
    // The last fork's steps in ~/.config/herdr-app/fork.log, to see where a click got to.
    const log = [`${new Date().toISOString()} fork ${agent?.address} at=${at ?? "end"} session=${session?.sessionId}`];
    const note = (text) => {
      this.forkNote = text; cx.notify();
      log.push(text ?? "opened");
      writeFile(`${home()}/.config/herdr-app/fork.log`, log.join("\n") + "\n").catch(() => {});
    };
    if (!session?.sessionId) return note("Fork: no session yet");
    note("Forking…");
    try {
      const where = this.where;
      const args = at ? ["--resume", await this.cutCopy(where, session, this.file, at)] : ["--resume", session.sessionId, "--fork-session"];
      if (!args[1]) return note(`Fork failed: couldn't copy the conversation${this.forkErr ? ` (${this.forkErr})` : ""}`);
      const name = `${agent.title || "Claude"} (fork)`;
      if (where?.container) {
        run("tab.new", { name, space: agent.space,
          argv: ["cmd.exe", "/c", `devcontainer exec --workspace-folder . claude ${args.join(" ")}`] });
      } else {
        run("tab.new", { name, space: agent.space, folder: session.cwd, argv: ["claude", ...args] });
      }
      note(null);
    } catch (e) {
      note(`Fork failed: ${e?.message ?? e}`);
    } finally {
      if (this.forkNote) cx.timer.after(6000, (cx) => { this.forkNote = null; cx.notify(); });
    }
  }

  // A new session file beside the transcript: its lines up to and including the one with uuid
  // `at`, under a new session id. Returns that id, or null if `at` isn't in the file.
  async cutCopy(where, session, file, at) {
    const id = newUuid();
    const mark = `"uuid":"${at}"`;
    if (where?.container) {
      // $2 transcript, $3 mark, $4 old id, $5 new id, $6 new file (all relative to the Claude folder).
      const out = file.replace(/[^/]+\.jsonl$/, `${id}.jsonl`);
      const r = await inDocker(where, 'n=$(grep -n -m1 -F "$3" "$d/$2" | cut -d: -f1) && [ -n "$n" ] && head -n "$n" "$d/$2" | sed "s/\\"sessionId\\":\\"$4\\"/\\"sessionId\\":\\"$5\\"/g" > "$d/$6" && echo ok',
        file, mark, session.sessionId, id, out);
      return r.stdout.trim() === "ok" ? id : null;
    }
    // Cut in a separate process: doing it here (decode, split, write 16 MB) on Herdr's UI thread
    // got cut off by its time limit and the click did nothing (2026-11-01).
    const dest = file.replace(/[^/\\]+\.jsonl$/, `${id}.jsonl`);
    const old = session.sessionId;
    const r = /^win/.test(os.platform()) // "windows" here, not node's "win32"
      ? await exec("powershell", ["-NoProfile", "-Command",
        `$t = [IO.File]::ReadAllText('${file}'); $i = $t.IndexOf('${mark}'); if ($i -lt 0) { exit 3 }; ` +
        `$e = $t.IndexOf([char]10, $i); if ($e -lt 0) { $e = $t.Length - 1 }; ` +
        `$c = $t.Substring(0, $e + 1).Replace('"sessionId":"${old}"', '"sessionId":"${id}"'); ` +
        `[IO.File]::WriteAllText('${dest}', $c, (New-Object Text.UTF8Encoding $false))`]).catch((e) => ({ code: -1, stderr: String(e) }))
      : await exec("sh", ["-c", 'n=$(grep -n -m1 -F "$2" "$1" | cut -d: -f1) && [ -n "$n" ] && head -n "$n" "$1" | sed "s/\\"sessionId\\":\\"$3\\"/\\"sessionId\\":\\"$4\\"/g" > "$5"',
        "sh", file, mark, old, id, dest]).catch((e) => ({ code: -1, stderr: String(e) }));
    this.forkErr = r.code === 0 ? null : (r.code === 3 ? "message not found in the transcript" : (r.stderr || `exit ${r.code}`).slice(0, 300));
    return r.code === 0 && (await claudeFs.exists(dest)) ? id : null;
  }

  keys(...keys) {
    const address = this.address;
    return (_e, cx) => {
      cx.spawn(async (cx) => { await hc(["keys", address, ...keys]); this.screen = null; this.tick(cx); });
    };
  }

  // ---- drawing

  // Who sent a message another session sent, as a pill (./sender.js senderBadge), or null for the
  // person's own. A click opens the sender's session at the call that sent it. `badges` holds a
  // sender's for one render: terminals() and agents() are host calls.
  senderPill(t, id, item) {
    if (item.from === undefined) return null;
    const pill = (el) => el.flex().flex_none().h(design.badgeSize).px(7).rounded(design.badgeSize / 2).items_center()
      .text_size(px(design.labelSize)).whitespace_nowrap();
    if (item.from === null) return pill(div().id(id)).bg(t.raised).text_color(t.dim).tooltip("A notice from herdr").child("herdr");
    const { address } = item.from;
    if (!this.badges.has(address)) this.badges.set(address, senderBadge(item.from, terminals(), agents()));
    const sender = this.badges.get(address);
    return pill(div().id(id)).bg(fade(t.accent, "26")).text_color(t.accent)
      .tooltip(sender.address ? `From ${sender.about}. Click to see it there` : `From ${sender.about}, which is not open here`)
      .when(Boolean(sender.address), (el) => el.cursor_pointer().hover((s) => s.bg(fade(t.accent, "40")))
        .accessibility_label(`Open the sender, ${sender.label}`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.openSender(sender.address, item); }))
      .child(sender.label);
  }

  // Opens the session that sent `item`, as a pick in the menu does, and asks its chat for the send.
  openSender(address, item) {
    setShared(GOTO, { terminal: address, to: this.address, text: item.text, sent: item.at ?? null, at: Date.now() });
    setShared("backlog.selectedSession", { terminal: address, tab: agents().find((a) => a.address === address)?.tab ?? null, from: "chat" });
    run("agent.focus", { terminal: address });
  }

  // Seeks the send a badge clicked in another chat asked for, once this chat has read it: its row is
  // opened, put in the middle and outlined for a few seconds. Not found in time, the chat stays
  // at its newest message.
  arrive(agent, cx) {
    const goal = shared(GOTO);
    if (!goal || goal.terminal !== agent.address || goal.at === this.arrivedAt) return;
    const age = Date.now() - goal.at;
    if (age > GOTO_MS) { this.arrivedAt = goal.at; return; }
    const i = findSend(this.items, goal, { loose: age > GOTO_EXACT_MS });
    if (i < 0) {
      if (!this.arriving) { this.arriving = true; cx.timer.after(500, (cx) => { this.arriving = false; cx.notify(); }); }
      return;
    }
    this.arrivedAt = goal.at;
    this.trail = [];
    this.open.add(this.items[i].id);
    this.seek = i; this.seekTries = 0; this.seekShown = false;
    this.arrived = i;
    cx.timer.after(5000, (cx) => { if (this.arrived === i) { this.arrived = null; cx.notify(); } });
  }

  bubble(t, item, i) {
    if (item.kind === "user") {
      // Full width on the left: a box like the VS Code extension's, tinted with the accent, or a bar.
      const mine = chatLook().mine;
      const images = this.imagesOf(item);
      return hoverItem(div().id(`mine-${i}`), this, `mine-${i}`, { restMs: HOVER_REST_MS }).w_full().px(12).py(8).text_color(t.foreground)
        .on_mouse_down("right", (e) => this.ctxHit(e, item))
        .when(mine === "box", (el) => el.rounded(8).bg(t.surface).border(1).border_color(t.border))
        .when(mine === "tint", (el) => el.rounded(8).bg(fade(t.accent, "1f")).border(1).border_color(fade(t.accent, "59")))
        .when(mine === "bar", (el) => el.border_l(3).border_color(t.accent))
        .when(item.from !== undefined, (el) => el.child(h_flex().w_full().mb(4).child(this.senderPill(t, `from-${i}`, item))))
        // A TextView so it can be selected like Claude's text; escaped so it shows as typed.
        .child(h_flex().w_full().gap(8).items_center()
          .child(div().flex_1().min_w(0).child(this.selView(`me-${i}`,
            this.markIn(i) ? plainMarked(item.text, this.marks.re, this.markIn(i)) : plainMarkdown(item.text))))
          // Sent while Claude worked: it read this at its next step, not as a turn of its own.
          .when(Boolean(item.mid), (el) => el.child(div().flex_none().text_size(px(11)).text_color(t.dim).tooltip("Sent while Claude was working; it read it at its next step").child("mid-turn")))
          .when(Boolean(item.before && this.agentNow), (el) => el.child(hoverButton(div().id(`fork-${i}`), this.hovered === `mine-${i}`).flex_none().p(2).rounded(4)
            .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Fork from here: a copy of the conversation up to just before this message, in a new tab")
            .accessibility_label("Fork from here")
            .on_click((_e, cx) => { const agent = this.agentNow; cx.spawn(async (cx) => { await this.fork(agent, item.before, cx); }); })
            .child(svg("mods/workspace-chrome/git-branch.svg").size(13))))
        // The images it attached, each a link to the viewer.
        .when(images.length > 0, (el) => el.child(this.imageLinks(t, images, `me-${i}`))));
    }
    if (item.kind === "claude") {
      // A file's path in inline code and a pull request's number made links (./markdown.js
      // linkCodePaths, linkPullRequests), kept on the holder too, until the repository is known.
      // Then hits marked, then each of Claude's line breaks kept (./markdown.js hardBreaks): a
      // single newline in markdown joins the lines, so a report's lines ran together. Unmarked,
      // the result is kept on the text's holder (`o`: the item, or a piece of it).
      const repository = (!this.where?.container && this.origins.get(this.session?.cwd)?.repository) || null;
      const shown = (o, md) => {
        if (o.linkedIn !== repository) { o.linkedIn = repository; o.linked = o.broken = o.recommended = undefined; }
        const linked = (o.linked ??= linkPullRequests(linkCodePaths(md), repository));
        return this.markIn(i) ? hardBreaks(markMarkdown(linked, this.marks.re, this.markIn(i))) : (o.broken ??= hardBreaks(linked));
      };
      // "Recommendation" stands out in the accent, except while the message shows search hits:
      // their marks are HTML in the source, and only the hits should stand out then.
      const claudeView = (id, o, md) => {
        const src = shown(o, md);
        const ranges = this.markIn(i) ? [] : (o.recommended ??= recommendationRanges(src));
        return ranges.reduce((view, r) => view.highlight_range(r.start, r.end, fade(t.accent, "59")), this.selView(id, src, item.cwd));
      };
      const parts = codeParts(item);
      return h_flex().w_full().gap(8).items_start()
        .on_mouse_down("right", (e) => this.ctxHit(e, item))
        .child(div().mt(4).size(8).flex_none().rounded(4).bg(t.accent))
        .when(!parts, (el) => el.child(div().flex_1().min_w(0).text_color(t.foreground)
          .child(claudeView(`md-${i}`, item, item.text))))
        // With code blocks: a TextView per piece, each block with its copy button on top.
        .when(Boolean(parts), (el) => el.child(v_flex().flex_1().min_w(0).gap(8).text_color(t.foreground)
          .children(parts.map((p, k) => {
            const view = p.code === undefined ? claudeView(`md-${i}-${k}`, p, p.md) : this.selView(`md-${i}-${k}`, p.md, item.cwd);
            if (p.code === undefined) return div().w_full().child(view);
            const id = `copy-${i}-${k}`, done = this.copied === id;
            return hoverItem(div().id(`code-${i}-${k}`), this, id, { restMs: HOVER_REST_MS }).relative().w_full().child(view)
              .child(hoverButton(div().id(id), done || this.hovered === id).absolute().top(4).right(4).p(4).rounded(4).bg(t.surface)
                .text_color(done ? t.accent : t.dim).cursor_pointer()
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip(done ? "Copied" : "Copy code")
                .accessibility_label(done ? "Copied" : "Copy code")
                .on_click((_e, cx) => {
                  cx.write_to_clipboard(p.code);
                  this.copied = id; cx.notify();
                  cx.spawn(async (cx) => { await cx.sleep(1500); if (this.copied === id) { this.copied = null; cx.notify(); } });
                })
                .child(svg(`mods/workspace-chrome/${done ? "check" : "files"}.svg`).size(12)));
          }))));
    }
    if (item.kind === "note") {
      return div().w_full().px(10).py(4).text_size(px(12)).text_color(t.dim)
        .when(Boolean(item.mono), (el) => el.font_family(this.mono()).rounded(6).bg(t.surface).child(clip(item.text, 1500)))
        .when(!item.mono, (el) => el.flex().justify_center().child(`— ${item.text} —`));
    }
    if (AGENT_TOOLS.has(item.name)) return this.subCard(t, item, i);
    if (item.name === "AskUserQuestion") return ask.asked(t, px, item);
    return this.tool(t, item, i);
  }

  // A sub-agent: its type, task and model, and how far it got. Click opens its conversation; a
  // delivery run's (delivery-card.js) opens the Delivery tab instead, while it works too, unless
  // the tab cannot be shown, when it drills in as any other.
  subCard(t, item, i) {
    const sub = this.subs.get(item.id);
    const input = item.input ?? {};
    const type = sub?.type ?? input.subagent_type;
    const delivery = isDeliveryRun(type) && this.deliveryCommands() !== null;
    const clickable = delivery || Boolean(sub);
    // A background one's call returns at once ("Async agent launched…"); only its meta says when it's done.
    const background = /^Async agent launched/.test(item.result ?? "");
    const state = item.error ? "failed" : (sub ? sub.finished : item.result !== undefined && !background) ? "done" : "working";
    const steps = sub ? sub.items.filter((x) => x.kind === "tool") : [];
    const last = steps[steps.length - 1];
    const count = `${steps.length} ${steps.length === 1 ? "tool" : "tools"}`;
    const line = state === "failed" ? (item.result ?? "").split("\n")[0]
      : state === "done" ? (sub ? `Done · ${count}` : "Done")
      : last ? `${count} · ${last.name} ${toolLine(last.name, last.input)}` : "Starting…";
    const mark = state === "working"
      ? svg("mods/workspace-chrome/spinner.svg").size(11).text_color(t.working).spin(900)
      : div().size(7).rounded(4).bg(state === "failed" ? t.blocked : t.done);
    const model = sub?.model ?? input.model;
    return v_flex().w_full().pl(16)
      .child(v_flex().id(`agent-${i}`).gap(4).px(10).py(8).rounded(8).bg(t.surface).border(1)
        .border_color(state === "failed" ? t.blocked : t.border)
        .when(clickable, (el) => el.cursor_pointer().hover((s) => s.border_color(t.accent))
          .on_click((_e, cx) => (delivery ? this.openDelivery(item, cx) : this.drillIn(item, cx))))
        .when(delivery, (el) => el.tooltip("Open this run in the Delivery tab"))
        .child(h_flex().gap(8).items_center()
          .child(div().flex_none().font_semibold().text_size(px(12)).text_color(t.foreground).child(type ?? "Agent"))
          .child(div().flex_1().min_w(0).truncate().text_size(px(12)).text_color(t.muted).child(input.description ?? ""))
          .when(Boolean(model), (el) => el.child(div().flex_none().text_size(px(10.5)).text_color(t.dim).child(model))))
        .child(h_flex().gap(8).items_center()
          .child(h_flex().w(12).flex_none().justify_center().child(mark))
          .child(div().flex_1().min_w(0).truncate().text_size(px(11.5)).text_color(t.dim).child(line))
          .when(clickable, (el) => el.child(div().flex_none().text_size(px(11.5)).text_color(t.accent).child(delivery ? "Delivery ›" : "Open ›")))));
  }

  // Opens a sub-agent's conversation.
  drillIn(item, cx) {
    this.trail.push(item.id); this.up = 0; this.limit = PAGE; cx.notify();
  }

  // The commands that show the Delivery tab in the layout as it is now, or null when it cannot be
  // shown (delivery-card.js). backlog.full is backlog-area's full-screen state.
  deliveryCommands() {
    return deliveryCommands(layout(), { full: Boolean(shared("backlog.full")) });
  }

  // A delivery run's card: the Delivery tab, which follows the session this chat shows. The layout
  // is read again on the click; should the tab have gone since the card drew, it drills in.
  openDelivery(item, cx) {
    const commands = this.deliveryCommands();
    if (commands === null) {
      if (this.subs.get(item.id)) this.drillIn(item, cx);
      return;
    }
    for (const c of commands) run(c.command, c.args);
  }

  // The chat cut at each of your messages. The last turn is all open; in each earlier one your
  // message and Claude's last reply stay, and the work between them (tool calls, messages along
  // the way) is one row until clicked open, so scrolling up reads like the conversation and a
  // redraw builds less markdown. `runs` (see render) folds the collapsed calls of what shows: the
  // last turn, each reply, and an earlier turn's work once opened.
  turns(all, runs) {
    const turns = [];
    for (const entry of all) {
      if (entry[0].kind === "user" || !turns.length) turns.push([]);
      turns.at(-1).push(entry);
    }
    return turns.flatMap((turn, n) => {
      if (n === turns.length - 1) return runs(turn);
      const from = turn[0][0].kind === "user" ? 1 : 0;
      let to = turn.findLastIndex(([x]) => x.kind === "claude");
      // No reply (interrupted): all of it is work.
      if (to < from) to = turn.length;
      const work = turn.slice(from, to);
      if (!work.length) return runs(turn);
      const key = `${this.address}:${turn[0][1]}`;
      const open = this.unfolded.has(key);
      return [...turn.slice(0, from), { work, key, open }, ...(open ? runs(work) : []), ...runs(turn.slice(to))];
    });
  }

  // A row standing for rows folded away, like a tool row: "▸ <about>", "▾ Fold <about>" once open,
  // and the search hits folded away in it. Clicked, `key` goes in or out of `opened` (`keys`: the
  // keys that do); the row stays where it is and the rows open below it (see log's on_size_change).
  foldRow(t, { key, open }, rows, about, found, opened, keys = [key]) {
    const hits = !open && found.size ? rows.filter(([, id]) => found.has(id)).length : 0;
    return v_flex().w_full().pl(16)
      .child(h_flex().id(`fold-${key}`).gap(8).items_center().py(2).px(6).rounded(6).cursor_pointer()
        .text_size(px(12)).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { for (const k of keys) open ? opened.delete(k) : opened.add(k); this.holdTop = true; cx.notify(); })
        .child(h_flex().w(12).flex_none().justify_center().text_size(px(10)).child(open ? "▾" : "▸"))
        .child(div().flex_1().min_w(0).truncate().child(open ? `Fold ${about}` : about))
        .when(hits > 0, (el) => el.child(div().flex_none().text_color(t.accent).child(hits === 1 ? "1 match" : `${hits} matches`))));
  }

  // The row standing for a turn's work: "▸ 12 tools · 3 messages".
  turnRow(t, fold, found) {
    const count = (kind, one, many) => {
      const n = fold.work.filter(([x]) => x.kind === kind).length;
      return n ? `${n} ${n === 1 ? one : many}` : null;
    };
    const about = [count("tool", "tool", "tools"), count("claude", "message", "messages")].filter(Boolean).join(" · ") || `${fold.work.length} more`;
    return this.foldRow(t, fold, fold.work, about, found, this.unfolded);
  }

  // The row standing for a run of collapsed calls: "▸ 7 steps · 3 commands · 4 reading". Opening
  // it opens each of its calls' keys, so the run stays open as it grows or a failed call splits it.
  runRow(t, run, found) {
    return this.foldRow(t, run, run.run, runSummary(run.run), found, this.runsOpen, run.run.map((e) => runKey(this.address, e)));
  }

  // The session's first and latest prompt (./session.js pinnedPrompts), in a card of their own under
  // the header while the messages scroll: a line each, or side by side on one line (the look's
  // `pins`, for every chat). A click opens one's whole text under them, one at a time. `pinOpen`
  // names the session too, so a prompt opened in one is closed in the next.
  pins(t) {
    const { first, last } = pinnedPrompts(this.items);
    if (!first) { this.pinsH = 0; return null; }
    const keyOf = (label) => `${this.address}:${this.sessionId()}:${label}`;
    const head = (label, item) => {
      const key = keyOf(label), open = this.pinOpen === key;
      return h_flex().id(`pin-${label}`).flex_1().min_w(0).h(28).px(10).gap(8).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(open ? "Close the prompt" : "Show the whole prompt")
        .on_click((_e, cx) => { this.pinOpen = open ? null : key; cx.notify(); })
        .child(div().w(8).flex_none().text_color(t.dim).child(open ? "▾" : "▸"))
        .child(div().flex_none().text_color(t.dim).child(label))
        .when(item.from !== undefined, (el) => el.child(this.senderPill(t, `pin-from-${label}`, item)))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(promptLine(item.text)));
    };
    const text = (label, item) => (this.pinOpen !== keyOf(label) ? null
      : div().id(`pin-text-${keyOf(label)}`).w_full().max_h(Math.min(PIN_MAX, Math.round((this.rootH ?? 600) * PIN_SHARE))).overflow_y_scrollbar()
        .px(10).pb(8).text_color(t.muted).child(item.text));
    const shown = [["First", first], ...(last ? [["Last", last]] : [])];
    const one = Boolean(last) && chatLook().pins === "one";
    const rows = one ? [h_flex().w_full().children(shown.map(([label, item]) => head(label, item))), ...shown.map(([label, item]) => text(label, item))]
      : shown.flatMap(([label, item]) => [h_flex().w_full().child(head(label, item)), text(label, item)]);
    return v_flex().id("pins").flex_none().w_full().px(HEADER.padX).py(10).text_size(12)
      .on_size_change((s, cx) => { if (s.height !== this.pinsH) { this.pinsH = s.height; cx.notify(); } })
      .child(h_flex().w_full().items_start().rounded(8).border(1).border_color(t.border).bg(t.surface).overflow_hidden()
        .child(v_flex().flex_1().min_w(0).children(rows.filter(Boolean)))
        .when(Boolean(last), (el) => el.child(h_flex().id("pins-lines").flex_none().h(28).px(10).items_center().cursor_pointer()
          .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip(one ? "Give each prompt its own line" : "Put both prompts on one line")
          .on_click((_e, cx) => { this.pinOpen = null; setLook({ pins: one ? "two" : "one" }); cx.notify(); })
          .child(one ? "Two lines" : "One line"))));
  }

  // The bar over an opened sub-agent's conversation: back to the chat (or the sub-agent that started it).
  subBar(t, sub) {
    return h_flex().h(30).flex_none().text_size(12).px(12).gap(8).items_center().border_b(1).border_color(t.border).bg(t.surface)
      .child(div().id("sub-back").flex_none().px(6).py(2).rounded(5).cursor_pointer().text_color(t.foreground)
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { this.trail.pop(); this.up = 0; this.limit = PAGE; cx.notify(); })
        .child(this.trail.length > 1 ? "‹ Back" : "‹ Main chat"))
      .child(div().flex_none().font_semibold().text_color(t.foreground).child(sub.type ?? "Agent"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(sub.about ?? ""))
      .when(Boolean(sub.model), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(sub.model)))
      .child(div().flex_none().text_size(11).text_color(sub.finished ? t.done : t.working).child(sub.finished ? "done" : "working"));
  }

  // The shown agent's sub-agents at work, over the box; click one to open it.
  // ---- queued messages (sent while Claude works)

  // A message sent while Claude works (Enter, here or in its terminal) goes into Claude's queue
  // and reaches it at its next step, inside a reminder (`mid` messages in said; "absorbed" in
  // the transcript), or when the turn ends (ctrl+x enter queues it until then). Claude logs the
  // queue in the transcript as queue-operation lines (enqueue; dequeue / remove when taken), so
  // those drive the list (queueOp); a send from here is listed at once and matched to its
  // enqueue. Shown dimmed at the bottom of the log. Per agent, kept across switches.
  queueFor(address) {
    this.queues ??= new Map();
    if (!this.queues.has(address)) this.queues.set(address, []);
    return this.queues.get(address);
  }

  queueOp(line) {
    let d;
    try { d = JSON.parse(line); } catch { return; }
    const text = typeof d.content === "string" ? d.content.trim() : "";
    const list = this.queueFor(this.address);
    const at = Date.parse(d.timestamp) || Date.now();
    // A background task's notice goes through the same queue (enqueue, then a dequeue with no
    // text, mid-turn): not a message of yours, and its dequeue isn't the turn taking the queue.
    this.queueNotes ??= new Map();
    const notes = this.queueNotes.get(this.address) ?? 0;
    if (text.startsWith("<task-notification>")) {
      if (d.operation === "enqueue" && Date.now() - at < 3600000) this.queueNotes.set(this.address, notes + 1);
      else if (notes) this.queueNotes.set(this.address, notes - 1);
      return;
    }
    if (!text && d.operation !== "enqueue" && notes) return void this.queueNotes.set(this.address, notes - 1);
    if (!text) {
      // A dequeue at the turn's end names no message: Claude took the whole queue as its next
      // prompt (seen 2026-11-09: the rows stayed, and Cancel on one re-sent a taken message).
      if (d.operation !== "enqueue" && list.length) { list.length = 0; this.version = (this.version ?? 0) + 1; }
      return;
    }
    if (d.operation === "enqueue") {
      // Old lines are read on load too: their enqueues are long taken (or lost).
      if (Date.now() - at > 3600000) return;
      const mine = list.find((q) => q.text === text && !q.logged);
      if (mine) Object.assign(mine, { logged: true, at });
      else list.push({ text, at, logged: true });
    } else {
      const i = list.findIndex((q) => q.text === text);
      if (i >= 0) list.splice(i, 1);
    }
    this.version = (this.version ?? 0) + 1;
  }

  // The agent's queued messages still waiting: one the transcript shows delivered (its text, on
  // its own or joined with others) is gone, and so is any left when the agent stopped working
  // for 5 s (edited away in the terminal; a remove line should have come).
  queuedNow(agent) {
    const list = this.queues?.get(agent.address);
    if (!list?.length) return [];
    const recent = this.items.slice(-40).filter((x) => x.kind === "user").map((x) => x.text);
    const now = Date.now();
    // Only for one Claude's log hasn't named yet: a logged one goes by its remove / dequeue line
    // (a queued "cancel" was hidden because an earlier message held the word, and a Cancel on
    // the row beside it then dropped both; 2026-11-13).
    const kept = list.filter((q) => !(!q.logged && recent.some((u) => u.includes(q.text)))
      && (agent.status === "working" || now - q.at < 5000) && !(q.acting && now - q.acting > 8000));
    if (kept.length !== list.length) this.queues.set(agent.address, kept);
    return kept;
  }

  // Empties Claude's prompt, which holds `held` (read off the screen), a line at a time: ctrl+u
  // (clears the cursor's line; the cursor is at the end) then backspace (joins the line above),
  // until the screen shows it empty. What is left, "" when it worked.
  async emptyPrompt(t, held, cx, log = []) {
    const prompt = async () => promptText((await hc(["read", t]).catch(() => null))?.stdout ?? "");
    let left = held;
    for (let i = 0; i < 6 && left; i++) {
      const lines = left.split("\n").length + 1;
      await hc(["keys", t, ...Array.from({ length: lines }, () => ["ctrl+u", "backspace"]).flat()]);
      await cx.sleep(300);
      left = await prompt();
      log.push(`cleared ${i}: ${JSON.stringify(left.slice(0, 80))}`);
    }
    return left;
  }

  // Text left in Claude's prompt (Esc on a turn gives the queued messages back to the prompt,
  // where the chat didn't show them and the next /model or /effort would have typed into them;
  // the user's report 2026-11-17) goes into the chat's box instead: the prompt is emptied and the
  // text put under whatever the box holds. The queued messages' own texts are used when the
  // screen shows exactly them (the screen wraps long lines, and folds a long paste to
  // "[Pasted text #1 +19 lines]"). Returns the text taken, or null.
  async reclaimPrompt(t, cx) {
    const held = promptText((await hc(["read", t]).catch(() => null))?.stdout ?? "");
    if (!held || QUEUE_HINT.test(held)) return null;
    const squash = (x) => x.replace(/\s+/g, "");
    const queued = (this.queues?.get(t) ?? []).map((q) => q.text);
    const text = queued.length && (squash(held) === squash(queued.join("")) || /\[Pasted text #\d+/.test(held)) ? queued.join("\n\n") : held;
    if (await this.emptyPrompt(t, held, cx)) return null;
    if (this.queues?.get(t)) this.queues.set(t, []);
    if (this.address === t) {
      const had = this.box.value();
      this.box.set_value(had.trim() ? `${had.replace(/\s+$/, "")}\n\n${text}` : text);
      this.typed = this.box.value();
      this.box.focus();
      cx.notify();
    }
    return text;
  }

  // Up in Claude's empty prompt takes every queued message back into the prompt (one popAll line
  // each, joined by line breaks). The prompt is then emptied a line at a time, ctrl+u (clears
  // the cursor's line; the cursor is at the end) then backspace (joins the line above), until
  // the screen shows it empty. Not ctrl+c: on 2.1.318 it emptied a filled prompt, on 2.1.323 it
  // interrupts the turn and leaves the text (2026-11-13; ctrl+l and Esc did nothing on 2.1.318).
  // Then the messages to keep are sent again, in order (Enter while Claude works queues them
  // again), the one to deliver first, followed by ctrl+enter (Claude's chat:sendNow: the
  // transcript logs it removed, "absorbed_mid_turn"). Only what Up really brought back is sent
  // again. It starts only while the prompt says "Press up to edit queued messages": without a
  // queue (the turn just took it) Up browses history instead, and the last entry is the very
  // message Claude just took. Returns why nothing was done, or null.
  async requeue(agent, keep, first, cx) {
    const t = agent.address;
    const log = [`${new Date().toISOString()} requeue ${t} first=${JSON.stringify(first)} keep=${JSON.stringify(keep)}`];
    const done = (why) => {
      log.push(why ?? "done");
      writeFile(`${appHome()}/queue.log`, log.join("\n") + "\n").catch(() => {});
      return why;
    };
    const prompt = async () => promptText((await hc(["read", t]).catch(() => null))?.stdout ?? "");
    const before = await prompt();
    log.push(`before: ${JSON.stringify(before.slice(0, 80))}`);
    if (!QUEUE_HINT.test(before)) return done("Claude's terminal no longer shows queued messages: nothing changed.");
    await hc(["keys", t, "up"]);
    // The screen lags the key: read right after Up it still showed the hint (2026-11-09).
    let held = before;
    for (let i = 0; i < 5 && QUEUE_HINT.test(held); i++) {
      await cx.sleep(300);
      held = await prompt();
      log.push(`read ${i}: ${JSON.stringify(held.slice(0, 80))}`);
    }
    if (QUEUE_HINT.test(held)) return done("Claude's terminal didn't give its queued messages back: nothing changed.");
    const left = await this.emptyPrompt(t, held, cx, log);
    if (left) return done("Couldn't empty Claude's prompt: the queued messages are in it, in its terminal.");
    // The screen wraps long lines, so compare without spaces.
    const squash = (x) => x.replace(/\s+/g, "");
    const got = squash(held);
    // Claude folds a long paste to "[Pasted text #1 +19 lines]": the texts can't be checked
    // then, and Up took the whole queue (the hint was there), so all are sent again.
    const folded = /\[Pasted text #\d+/.test(held);
    const lost = [];
    const send = async (text) => {
      // Not on the screen: not sent blind, kept for the box.
      if (!folded && !got.includes(squash(text))) { lost.push(text); return log.push(`not popped: ${JSON.stringify(text.slice(0, 80))}`); }
      const r = await hc(["send", t, text]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code) { lost.push(text); log.push(`send failed: ${(r.stderr || "").trim().slice(0, 200)}`); }
      return !r.code;
    };
    if (first && (await send(first)) === true) {
      await hc(["keys", t, "ctrl+enter"]);
      // Claude delivers a moment later (1.4 s seen: it moves a running command to the background
      // first), and takes everything queued by then: the others wait until the hint is gone.
      for (let i = 0; i < 20; i++) {
        await cx.sleep(300);
        if (!QUEUE_HINT.test(await prompt())) break;
        if (i === 19) log.push("still queued 6 s after ctrl+enter");
      }
    }
    for (const text of keep) await send(text);
    if (lost.length) {
      // Not seen in the prompt, or Claude stopped taking messages (a permission prompt): back
      // into the box, not lost.
      if (this.address === t && !this.box.value()) { this.box.set_value(lost.join("\n\n")); this.typed = this.box.value(); }
      return done("Some queued messages couldn't be sent again (is Claude asking something?): they are in the box.");
    }
    return done(null);
  }

  // `work` gets the task's own cx: only that one has sleep (the click's has none, so the first
  // Cancel in the window stopped right after Up, the message left in Claude's prompt; 2026-11-13).
  // A row's button: every row shows "…" while the keys run; a refusal brings the buttons back.
  actOnQueue(agent, cx, work) {
    const list = this.queueFor(agent.address);
    for (const x of list) x.acting ??= Date.now();
    cx.spawn(async (cx) => {
      const why = await work(list, cx).catch((e) => String(e?.message ?? e));
      if (!why) return;
      for (const x of this.queueFor(agent.address)) delete x.acting;
      this.note(why, cx);
    });
    cx.notify();
  }

  sendNow(agent, q, cx) {
    this.actOnQueue(agent, cx, async (list, cx) => {
      const others = list.filter((x) => x !== q).map((x) => x.text);
      if (others.length) return this.requeue(agent, others, q.text, cx);
      await hc(["keys", agent.address, "ctrl+enter"]);
      return null;
    });
  }

  cancelQueued(agent, q, cx) {
    this.actOnQueue(agent, cx, (list, cx) => this.requeue(agent, list.filter((x) => x !== q).map((x) => x.text), null, cx));
  }

  queuedRow(t, q, k, agent) {
    const sent = deliveries(q.text) ?? [{ text: q.text }];
    return div().id(`queued-${k}`).w_full().px(12).py(8).rounded(8).border(1).border_color(fade(t.accent, "40"))
      .bg(fade(t.accent, "0d")).text_color(t.muted)
      .children(sent.map((one, n) => v_flex().w_full().gap(4)
        .when(one.from !== undefined, (el) => el.child(h_flex().child(this.senderPill(t, `queued-from-${k}-${n}`, one))))
        .child(this.selView(`queued-text-${k}-${n}`, plainMarkdown(one.text)))))
      .child(h_flex().mt(6).gap(10).items_center().text_size(px(11.5)).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(q.acting ? "…" : "Queued · Claude reads it at its next step, or when this turn ends"))
        .when(!q.acting, (el) => el
          .child(this.button(t, `cancel-queued-${k}`, "Cancel", (_e, cx) => this.cancelQueued(agent, q, cx))
            .tooltip("Take it out of Claude's queue (the others stay queued)"))
          .child(this.button(t, `send-now-${k}`, "Send now", (_e, cx) => this.sendNow(agent, q, cx))
            .tooltip("Give this one to Claude right away (the others stay queued)"))));
  }

  subChips(t) {
    const list = [...this.subs].filter(([id, s]) => subRunning(s, this.tools.get(id)));
    if (!list.length) return null;
    const open = this.trail[this.trail.length - 1];
    return h_flex().gap(6).items_center().flex_wrap().px(4).text_size(px(11.5))
      .child(div().flex_none().text_color(t.muted).child(list.length === 1 ? "1 sub-agent working" : `${list.length} sub-agents working`))
      .children(list.map(([id, s]) => h_flex().id(`chip-${s.name}`).gap(6).items_center().max_w(300).px(8).py(2).rounded(6)
        .cursor_pointer().bg(id === open ? t.selected : t.raised).text_color(t.foreground).hover((x) => x.opacity(0.85))
        .on_click((_e, cx) => { this.trail = [id]; this.up = 0; this.limit = PAGE; cx.notify(); })
        .child(svg("mods/workspace-chrome/spinner.svg").size(10).flex_none().text_color(t.working).spin(900))
        .child(div().min_w(0).truncate().child(`${s.type ?? "Agent"} · ${s.about ?? ""}`))));
  }

  tool(t, item, i) {
    const open = this.open.has(item.id);
    const pending = item.result === undefined;
    // From render (agents() per row was a host call for each of up to PAGE rows).
    const working = pending && this.agentWorking;
    const diff = diffOf(item);
    const images = this.imagesOf(item);
    const mark = pending
      ? (working ? svg("mods/workspace-chrome/spinner.svg").size(11).text_color(t.working).spin(900) : div().size(7).rounded(4).bg(t.dim))
      : div().size(7).rounded(4).bg(item.error ? t.blocked : t.done);
    return v_flex().w_full().pl(16)
      .child(h_flex().id(`tool-${i}`).gap(8).items_center().py(2).px(6).rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { open ? this.open.delete(item.id) : this.open.add(item.id); cx.notify(); })
        .child(h_flex().w(12).flex_none().justify_center().child(mark))
        .child(div().flex_none().font_semibold().text_size(px(12)).text_color(t.muted).child(item.name))
        .child(div().flex_1().min_w(0).truncate().text_size(px(12)).text_color(t.dim).child(toolLine(item.name, item.input)))
        .when(Boolean(diff), (el) => el
          .when(diff.add > 0, (el) => el.child(div().flex_none().text_size(px(11)).text_color(t.ansi2).child(`+${diff.add}`)))
          .when(diff.del > 0, (el) => el.child(div().flex_none().text_size(px(11)).text_color(t.ansi1).child(`−${diff.del}`))))
        .child(div().flex_none().text_size(px(10)).text_color(t.dim).child(open ? "▾" : "▸")))
      // The images it read, wrote or printed, each a link to the viewer.
      .when(images.length > 0, (el) => el.child(div().pl(26).child(this.imageLinks(t, images, `tool-${i}`))))
      .when(open && Boolean(diff), (el) => el.child(this.diffView(t, item, diff)))
      .when(open && !diff, (el) => el.child(v_flex().ml(26).mt(2).mb(4).p(8).gap(6).rounded(6).bg(t.surface)
        .border(1).border_color(t.border).font_family(this.mono()).text_size(px(11))
        .child(div().text_color(t.muted).child(clip(toolDetail(item.input))))
        .when(!pending, (el) => el.child(div().pt(6).border_t(1).border_color(t.border)
          .text_color(item.error ? t.blocked : t.foreground).child(item.result || "(no output)")))));
  }

  // An Edit's / Write's change: the file, then one row per line, a gutter of new-file line
  // numbers (old ones on removed lines), red for removed, green for added, ⋯ between hunks.
  diffView(t, item, diff) {
    const wide = Math.max(2, ...diff.rows.map((r) => String(r.num ?? "").length));
    const tint = { "+": fade(t.ansi2, "38"), "-": fade(t.ansi1, "38") };
    const ink = { "+": t.ansi2, "-": t.ansi1, " ": t.dim };
    const row = (r) => r.kind === "gap"
      ? div().px(8).text_color(t.dim).child("⋯")
      : h_flex().items_start().when(r.kind !== " ", (el) => el.bg(tint[r.kind]))
        .child(div().flex_none().w(wide * px(7) + 10).pr(6).text_right().text_color(t.dim).child(r.num === undefined ? "" : String(r.num)))
        .child(div().flex_none().w(14).text_color(ink[r.kind]).child(r.kind === " " ? "" : r.kind))
        .child(div().flex_1().min_w(0).pr(8).text_color(t.foreground).child(r.text || " "));
    return v_flex().ml(26).mt(2).mb(4).rounded(6).overflow_hidden().bg(t.surface).border(1).border_color(t.border)
      .font_family(this.mono()).text_size(px(11))
      .child(div().px(8).py(4).border_b(1).border_color(t.border).text_color(t.muted).truncate().child(diff.path ?? item.name))
      .child(v_flex().py(4).children(diff.rows.map(row)))
      .when(diff.more > 0, (el) => el.child(div().px(8).pb(4).text_color(t.dim).child(`… ${diff.more} more lines`)))
      .when(item.error, (el) => el.child(div().p(8).border_t(1).border_color(t.border).text_color(t.blocked).child(item.result || "(failed)")));
  }

  // Backlog's code face, whatever font the terminal uses, or the first monospace face this
  // computer has when it lacks Backlog's: a missing face fell back to a proportional one.
  mono() { return monoFace(); }

  button(t, id, label, onClick, strong) {
    return div().id(id).px(10).py(4).rounded(6).text_size(px(12)).cursor_pointer()
      .bg(strong ? t.solid : t.raised).text_color(strong ? t.solid_foreground : t.foreground)
      .hover((s) => s.opacity(0.85))
      .on_click(onClick)
      .child(label);
  }

  // How tall the middle of a card over the box (a question's options, a prompt's screen) may be
  // before it scrolls: the chat's height less its header, the pinned prompts, the gate bar, the box and the card's own head and
  // buttons. Without it a long question pushed the card's top off the window (the user's report
  // 2026-11-18).
  cardMax() { return Math.max(120, (this.rootH ?? 600) - 380 - (this.pinsH ?? 0) - (this.gateShown ? 80 : 0)); }

  status(t, agent) {
    // A box of Claude's own while Herdr says idle or done (boxText): shown like a blocked prompt.
    const box = agent.status !== "working" && agent.status !== "blocked" && Boolean(this.screen);
    // Herdr still says blocked, but Claude left the terminal and a shell drew over its prompt
    // (./screen.js): no keys to press, since they would only type into that shell.
    if (agent.status === "blocked" && promptGone(this.screen)) {
      return v_flex().gap(8).p(10).rounded(8).bg(t.surface).border(1).border_color(t.border)
        .child(div().font_semibold().text_color(t.foreground).child("Claude is no longer running in this terminal"))
        .child(div().text_size(px(12)).text_color(t.muted)
          .child("Its last question is still on screen, but a shell has taken over. Close the terminal, or start Claude again in it."))
        .child(h_flex().child(div().flex_1())
          .child(this.button(t, "to-terminal", "Open terminal", () => this.toTerminal(agent.address))));
    }
    if (agent.status === "blocked" || box) {
      // An AskUserQuestion: its own card. Anything else (a permission prompt): the screen.
      const asking = box ? null : ask.card(this, t, px);
      if (asking) return asking;
      // The keys the screen itself offers: digits for a numbered list, else arrows.
      const screen = this.screen ?? "";
      const foot = screen.split("\n").slice(-3).join(" ");
      const keys = [...(!screen || /^\s*(❯\s*)?1\.\s/m.test(screen) ? ["1", "2", "3"] : ["up", "down"]),
        ...(/[←→]/.test(foot) ? ["left", "right"] : [])];
      const label = { up: "↑", down: "↓", left: "←", right: "→" };
      return v_flex().gap(8).p(10).rounded(8).bg(t.surface).border(1).border_color(t.blocked)
        .child(h_flex().gap(8).items_center()
          .child(div().size(8).rounded(4).bg(t.blocked).loop("opacity", { from: 0.35, to: 1, period: 1200 }))
          .child(div().font_semibold().text_color(t.foreground).child(box ? "Claude's terminal is showing this" : "Claude is asking"))
          .when(box, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(px(11)).text_color(t.dim)
            .child("Sending a message closes it first (Esc)"))))
        // Drawn as the terminal draws it: monospace, each line unwrapped and as wide as the widest
        // line, in one card that scrolls both ways (a sideways scroller nested in this one took
        // the wheel's downward turns), so its columns and box borders line up (the user's
        // screenshot 2026-12-09). It opens at its bottom, where the prompt's options are: a
        // scroller starts at its top, so it is moved to its last child, an empty 1 px row under the
        // screen, each time the screen changes (the tick). Each line is a row of a fixed height and
        // the box is as tall as they are, up to cardMax, so the scroll range never falls short of
        // the last line; the bars are a Scrollbar of their own, since mode("always") is ignored on
        // overflow_scrollbar, so a long prompt reads as one that scrolls (the user's screenshots
        // 2026-12-15 and 2026-12-16).
        .when(Boolean(this.screen), (el) => {
          const rows = this.screen.split("\n");
          const line = px(11) * SCREEN_LINE;
          return el.child(div().relative().flex_none().h(screenHeight(rows.length, line, this.cardMax()))
            .rounded(6).overflow_hidden().bg(t.background)
            .child(v_flex().id("screen-card").absolute().inset_0().overflow_scroll().track_scroll(this.screenScroll)
              .text_size(px(11)).font_family(this.mono()).text_color(t.foreground)
              .child(v_flex().flex_none().p(SCREEN_PAD).min_w((widestLine(this.screen) + 1) * px(11) * MONO_CHAR + 2 * SCREEN_PAD)
                .children(rows.map((r) => div().flex_none().h(line).line_height(SCREEN_LINE).whitespace_nowrap().child(r || " "))))
              .child(div().id("screen-end").flex_none().h(1)))
            .child(Scrollbar.new("screen-card").mode("always").absolute().inset_0()));
        })
        .child(h_flex().gap(6).flex_wrap()
          .children(keys.map((k) => this.button(t, `key-${k}`, label[k] ?? k, this.keys(k), k === "1")))
          .child(this.button(t, "key-enter", "Enter", this.keys("enter")))
          .child(this.button(t, "key-esc", "Esc", this.keys("esc")))
          .child(div().flex_1())
          .child(this.button(t, "to-terminal", "Open terminal", () => this.toTerminal(agent.address))));
    }
    const line = statusLine({
      status: agent.status, since: agent.since, msg: this.reportOf(agent.address), background: this.background,
      subs: [...this.subs].filter(([id, s]) => subRunning(s, this.tools.get(id))).map(([, s]) => s.about || s.type || "Agent"),
      items: this.items, describe: (item) => toolLine(item.name, item.input) || item.name,
      // The gate bar says it already.
      run: this.gateShown ? null : this.deliveryRun(agent.address),
    });
    if (!line) return null;
    const working = line.state === "working";
    return h_flex().gap(8).items_center().px(4).text_size(px(12)).text_color(line.state === "waiting" ? t.foreground : t.muted)
      .child(working
        ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)
        : div().size(7).flex_none().rounded(4).bg(line.state === "waiting" ? t.blocked : t.dim))
      .child(div().flex_1().min_w(0).truncate().child(working && this.stuck ? "Still working: Esc only stops Claude's own turn, not a background task (like /code-review). Stop that in the terminal." : line.text))
      .when(working && !this.stuck, (el) => el.child(this.button(t, "stop", "Stop", (_e, cx) => this.stop(cx))));
  }

  // The Stop button, and Esc in the chat while Claude works (bound in init; the find bar and the
  // / menu take their own Esc first). Esc, not `hc interrupt`: that presses Ctrl+C for Claude,
  // and a second one quits it.
  stop(cx) {
    const address = this.address;
    cx.spawn(async (cx) => {
      await hc(["keys", address, "esc"]);
      // Claude gives queued messages back to its prompt on the interrupt: into the box.
      for (let i = 0; i < 8; i++) {
        await cx.sleep(400);
        if (agents().find((a) => a.address === address)?.status !== "working") break;
      }
      await this.reclaimPrompt(address, cx).catch(() => {});
    });
    cx.timer.after(3000, (cx) => {
      const still = agents().find((a) => a.address === address)?.status === "working";
      if (!still || this.address !== address) return;
      this.stuck = true;
      cx.notify();
      cx.timer.after(8000, (cx) => { this.stuck = false; cx.notify(); });
    });
  }

  // The color dial: where it starts for a color (the picked one, else the theme's), putting a
  // color on its sliders, and the sliders' color.
  dialStart(key) {
    const now = chatLook()[key];
    const own = String(palette(theme())[{ accent: "accent", bg: "background", fg: "foreground" }[key]] ?? "");
    return HEX.test(now) ? now : /^#[0-9a-f]{6}/i.test(own) ? own.slice(0, 7) : "#808080";
  }
  loadDial(color) {
    this.loading = true;
    hexToHsl(color).forEach((v, i) => this.hsl["hsl"[i]].set_value(v));
    this.loading = false;
    this.loaded = this.dialAt();
  }
  dialAt() { return ["h", "s", "l"].map((part) => this.hsl[part].value()).join(","); }
  dialColor() { return hslToHex(...["h", "s", "l"].map((part) => this.hsl[part].value())); }

  // The ⚙ popup: the chat's look (see LOOK). Every chat follows it at once.
  settingsMenu(t) {
    const look = chatLook();
    const seg = (key, value, label) => div().id(`look-${key}-${value}`).px(8).h(22).flex().items_center().rounded(5)
      .text_size(12).cursor_pointer()
      .when(look[key] === value, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(look[key] !== value, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
      .on_click(() => setLook({ [key]: value }))
      .child(label);
    const pills = (...segs) => h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.surface).border(1).border_color(t.border).children(segs);
    const row = (label, control) => h_flex().h(34).px(8).gap(8).items_center()
      .child(div().flex_1().text_color(t.foreground).child(label)).child(control);
    const step = (id, label, by) => div().id(id).size(24).flex().items_center().justify_center().rounded(5).cursor_pointer()
      .text_color(t.foreground).hover((s) => s.bg(t.hover))
      .on_click(() => setLook({ size: Math.max(10, Math.min(22, look.size + by)) }))
      .child(label);
    // A color: its name and a hex box, then a line of swatches (a ring on the chosen one; the
    // first is the theme's own) ending in the rainbow one, which opens the dial under them.
    const ring = (key) => (key === "accent" ? t.foreground : t.accent);
    const strip = (cells) => cells.map((color) => div().flex_1().h_full().bg(color));
    const slide = (part, label, cells) => {
      const s = this.hsl[part];
      return h_flex().gap(8).items_center()
        .child(div().w(10).flex_none().text_size(11).text_color(t.dim).child(label))
        .child(Slider.new(s).flex_1().min_w(0).child(SliderTrack.new(s).flex().items_center().h(18).w_full().cursor_pointer().child(
          SliderIndicator.new(s).relative().flex().w_full().h(8)
            .range_style((fill) => fill.bg("#00000000"))
            .children(strip(cells))
            .child(SliderThumb.new(s).size(12).rounded(6).bg("#ffffff").border(1).border_color("#000000").ml(-6).mt(-2)))));
    };
    const dial = () => {
      const [h, s, l] = ["h", "s", "l"].map((part) => this.hsl[part].value());
      const steps = [...Array(21).keys()].map((i) => i * 5);
      return h_flex().mt(2).p(8).gap(10).rounded(6).bg(t.surface).border(1).border_color(t.border)
        .child(v_flex().flex_none().gap(4).items_center()
          .child(div().w(34).h(34).rounded(6).bg(this.dialColor()).border(1).border_color(t.border))
          .child(div().text_size(10).text_color(t.dim).child(this.dialColor())))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(slide("h", "H", [...Array(36).keys()].map((i) => hslToHex(i * 10 + 5, 100, 50))))
          .child(slide("s", "S", steps.map((v) => hslToHex(h, v, l))))
          .child(slide("l", "L", steps.map((v) => hslToHex(h, s, v)))));
    };
    const colors = (key, label, choices) => v_flex()
      .child(row(label, h_flex().flex_none().gap(6).items_center()
        .children(Object.entries({ theme: "Theme's", ...choices }).map(([value, name]) => div().id(`look-${key}-${value}`).size(18).rounded(9).cursor_pointer()
          .bg(value !== "theme" ? value : key === "bg" ? "#00000000" : palette(theme())[key === "fg" ? "foreground" : "accent"])
          .border(2).border_color(look[key].toLowerCase() === value ? ring(key) : t.border)
          .tooltip(name)
          .on_click((_e, cx) => {
            setLook({ [key]: value });
            this.hex[key].set_value(HEX.test(value) ? value : "");
            if (this.dial === key) this.loadDial(this.dialStart(key));
            cx.notify();
          })))
        // Three dots in a ring: cells clipped to the circle drew as a square (overflow_hidden
        // doesn't follow the rounding; the user's screenshot 2026-11-17).
        .child(h_flex().id(`look-${key}-dial`).size(18).rounded(9).gap(1).items_center().justify_center().cursor_pointer()
          .border(2).border_color(this.dial === key ? ring(key) : t.border)
          .tooltip("Any color: hue, saturation, lightness")
          .on_click((_e, cx) => {
            this.dial = this.dial === key ? null : key;
            if (this.dial) { this.loadDial(this.dialStart(key)); this.fontList = false; }
            cx.notify();
          })
          .children(["#f85149", "#3fb950", "#4f8cff"].map((color) => div().size(4).rounded(2).flex_none().bg(color))))
        .child(div().w(76).h(24).px(6).flex().items_center().rounded(5).border(1).border_color(t.border).bg(t.surface)
          .text_size(12).text_color(t.foreground).child(Input.new(this.hex[key])))))
      .when(this.dial === key, (el) => el.child(div().px(8).pb(4).child(dial())));
    // Any font on this computer: the third pill (the picked family's name, else "Other…") opens
    // a list under the row, each family with a sample in its own face (the name stays in the
    // popup's font: a symbol font's own name can't be read). It draws FONT_PAGE rows and more as
    // you scroll (`fontMax`), since each row is a font to load.
    const own = ownFont(look);
    const fontPill = div().id("look-font-own").px(8).h(22).max_w(130).flex().items_center().gap(4).rounded(5)
      .text_size(12).cursor_pointer()
      .when(own, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(!own, (el) => el.text_color(this.fontList ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => { this.fontList = !this.fontList; if (this.fontList) this.dial = null; cx.notify(); })
      .child(div().min_w(0).truncate().child(own ? look.font : "Other…"))
      .child(div().flex_none().text_size(9).child(this.fontList ? "▴" : "▾"));
    const fontList = () => {
      const find = this.fontFind.value().trim().toLowerCase();
      const found = this.families.filter((name) => name.toLowerCase().includes(find));
      return v_flex().mx(8).mb(4).rounded(6).bg(t.surface).border(1).border_color(t.border)
        .child(div().h(28).px(8).flex().items_center().border_b(1).border_color(t.border)
          .text_size(12).text_color(t.foreground).child(Input.new(this.fontFind)))
        .child(v_flex().id("look-fonts").flex_none().h(150).p(2).overflow_y_scrollbar()
          .on_scroll_wheel((e, cx) => {
            if (e.delta.y >= 0 || this.fontMax >= found.length) return;
            this.fontMax += FONT_PAGE;
            cx.notify();
          })
          .children(found.slice(0, this.fontMax).map((name, i) => h_flex().id(`look-font-${i}`).flex_none().h(24).px(6).gap(8).items_center().rounded(4).cursor_pointer()
            .when(look.font === name, (el) => el.bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { setLook({ font: name }); cx.notify(); })
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(name))
            .child(div().flex_none().font_family(name).text_size(13).text_color(t.muted).child("Hello 123"))))
          .when(found.length > this.fontMax, (el) => el.child(div().id("look-fonts-more").flex_none().h(24).px(6).flex().items_center().text_size(11).text_color(t.dim)
            .cursor_pointer().hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => { this.fontMax += FONT_PAGE; cx.notify(); })
            .child(`Show more (${found.length - this.fontMax} left)`)))
          .when(!found.length, (el) => el.child(div().h(24).px(6).flex().items_center().text_size(11).text_color(t.dim).child("No font by that name"))));
    };
    return v_flex().w_full().p(5).bg(t.popover).text_size(12.8)
      .child(h_flex().px(8).pt(4).pb(4).items_center().justify_between()
        .child(div().text_size(11).text_color(t.dim).child("Chat"))
        .child(div().id("look-reset").text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { resetLook(); this.dial = null; this.fontList = false; for (const s of Object.values(this.hex)) s.set_value(""); cx.notify(); }).child("Reset")))
      .child(row("Text size", pills(step("look-smaller", "A−", -1), div().w(28).text_center().text_color(t.foreground).child(String(look.size)), step("look-bigger", "A+", 1))))
      .child(row("Font", pills(seg("font", "ui", "Sans"), seg("font", "mono", "Mono"), fontPill)))
      .when(this.fontList, (el) => el.child(fontList()))
      .child(row("Width", pills(seg("width", "full", "Full"), seg("width", "narrow", "Narrow"))))
      .child(row("Earlier turns", pills(seg("history", "fold", "Fold"), seg("history", "show", "Show"))))
      .child(row("Your messages", pills(seg("mine", "box", "Box"), seg("mine", "tint", "Tint"), seg("mine", "bar", "Bar"))))
      // "(all of Herdr)" was in each label until 2026-11-18: with it the rows were wider than the
      // popup and the hex boxes were cut off at its right edge (the user's screenshot).
      .child(div().px(8).pt(10).pb(4).text_size(11).text_color(t.dim).child("Colors · all of Herdr"))
      .child(colors("accent", "Accent", ACCENTS))
      .child(colors("bg", "Background", BGS))
      .child(colors("fg", "Text", FGS))
      .child(div().h(6))
      .child(row("Spacing", pills(seg("space", "tight", "Tight"), seg("space", "normal", "Normal"), seg("space", "roomy", "Roomy"))))
      .child(div().px(8).pt(10).pb(4).text_size(11).text_color(t.dim).child("+ menu"))
      .child(row("Claude (dev container)", this.dev === "error"
        ? div().text_size(11).text_color(t.dim).child("programs.json isn't valid JSON")
        : pills(...[[false, "Off"], [true, "On"]].map(([on, label]) => div().id(`dev-${label}`).px(8).h(22).flex().items_center().rounded(5)
          .text_size(12).cursor_pointer()
          .when(this.dev === on, (el) => el.bg(t.selected).text_color(t.foreground))
          .when(this.dev !== on, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => {
            if (this.dev === on || this.dev === null) return;
            this.dev = on;
            setShared(DEV_CHOICE, on);
            cx.spawn(async (cx) => {
              try { await setDevContainer(on); } catch { this.dev = "error"; }
              cx.notify();
            });
          })
          .child(label)))));
  }

  // A scroller held at the bottom (GPUI's start at the top and can't be moved from here): the
  // messages hang from the bottom edge, `this.up` px lowered to show older ones. While scrolled
  // up, new messages grow `up` too, so what you're reading stays put.
  log(t, agent, rows, sub) {
    const clamp = (up) => Math.max(0, Math.min(up, (this.contentH ?? 0) - (this.viewH ?? 0)));
    const key = sub ? `${agent.address}-${sub.name}` : agent.address;
    return div().id(`log-${key}`).relative().flex_1().min_h(0).overflow_hidden()
      .on_size_change((s, cx) => { this.viewH = s.height; this.viewW = s.width; this.up = clamp(this.up ?? 0); cx.notify(); })
      .on_scroll_wheel((e, cx) => { this.up = clamp((this.up ?? 0) + e.delta.y); this.ctx = null; cx.notify(); })
      .on_mouse_down("right", (e, cx) => this.openCtx(e, cx))
      .child(v_flex().id(`log-body-${key}`).absolute().left(0).right(0).bottom(-(this.up ?? 0))
        .px(chatLook().width === "narrow" ? Math.max(16, ((this.viewW ?? 0) - NARROW) / 2) : 16).py(12).gap(GAPS[chatLook().space] ?? 10)
        .on_size_change((s, cx) => {
          if ((this.up > 0 || this.holdTop) && this.contentH) this.up += s.height - this.contentH;
          this.holdTop = false;
          this.contentH = s.height;
          this.up = clamp(this.up ?? 0);
          cx.notify();
        })
        .when(Boolean(this.problem) && !this.items.length && !sub, (el) => el.child(div().text_color(t.dim).child(this.problem)))
        .children(rows))
      .when(Boolean(this.ctx), (el) => el.child(this.ctxMenu(t)))
      .when(this.up > 40, (el) => {
        const prev = this.prevMine();
        const to = prev === null ? null : clamp(prev);
        return el
          .when(to !== null && to > this.up + 1, (el) => el.child(h_flex().absolute().top(10).left(0).right(0).justify_center()
            .child(this.button(t, "prev-mine", "↑ Previous message", (_e, cx) => { this.up = to; cx.notify(); }))))
          .child(h_flex().absolute().bottom(10).left(0).right(0).justify_center()
            .child(this.button(t, "newest", "↓ Newest", (_e, cx) => { this.up = 0; cx.notify(); }, true)));
      });
  }

  // ---- the right-click menu

  // A right-click on a message: the menu is about this message. The log's handler (openCtx) runs
  // too, in either order: whichever comes second completes the other's half.
  ctxHit(e, item) {
    if (this.ctx && this.ctx.at.x === e.position.x && this.ctx.at.y === e.position.y) this.ctx.text = item.text;
    else this.ctxItem = { at: e.position, text: item.text };
  }

  // A selectable message view that reports its selection (Herdr 0.1.18's on_selection_change: on
  // release, double/triple click, select-all; null when it's cleared). `src` is the markdown the
  // view draws, so the selection's range maps into it and the links inside can be found. A link in it opens
  // through openLink, a relative one from `folder`, else the session's.
  selView(id, src, folder) {
    return TextView.markdown(id, src).selectable(true).on_link_click((url, cx) => this.openLink(url, folder, cx)).on_selection_change((s) => {
      if (s && s.text) {
        this.sel = { id, text: s.text, md: s.range ? src.slice(s.range.start, s.range.end) : s.text };
      } else if (this.sel?.id === id) {
        this.selGone = { ...this.sel, gone: Date.now() }; this.sel = null;
      }
    });
  }

  // A right-click anywhere in the log opens the menu there. It also takes the selection as it was:
  // the right press may clear it before this runs, so one cleared a moment ago still counts.
  openCtx(e, cx) {
    const hit = this.ctxItem;
    // The position comes in window pixels; lengths are laid out at the zoom (as my-tabs does).
    const z = settings().zoom || 1;
    const local = e.local_position ?? { x: 0, y: 0 };
    const text = hit && hit.at.x === e.position.x && hit.at.y === e.position.y ? hit.text : null;
    const sel = this.sel ?? (this.selGone && Date.now() - this.selGone.gone < 400 ? this.selGone : null);
    this.ctxItem = null;
    this.ctx = { at: e.position, x: local.x / z, y: local.y / z, text, sel };
    cx.notify();
  }

  // Copy selection = the selected text as it reads; Copy message = the whole message as written
  // (markdown); Quote in chat = it goes into the box as a "> " quote. Then a row per link: the
  // links inside the selection if it has any, else the clicked message's (a TextView doesn't say
  // which link is under the pointer). A press anywhere else closes the menu.
  ctxMenu(t) {
    const { text, sel } = this.ctx;
    const links = linksIn(sel?.md ?? "");
    if (!links.length && text) links.push(...linksIn(text));
    links.splice(MAX_LINKS);
    const W = links.length ? 280 : 200;
    const H = ((sel ? 1 : 0) + 2 + links.length) * 27 + (links.length ? 9 : 0) + 8;
    const x = Math.max(0, Math.min(this.ctx.x, (this.viewW ?? W) - W));
    const y = this.ctx.y + H > (this.viewH ?? 0) ? Math.max(0, this.ctx.y - H) : this.ctx.y;
    const close = (cx) => { this.ctx = null; cx.notify(); };
    const row = (id, label, onClick, on = true) => h_flex().id(`ctx-${id}`).h(26).px(8).gap(8).items_center().rounded(5)
      .text_size(px(12.5)).text_color(on ? t.foreground : t.dim)
      .when(on, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { onClick(cx); close(cx); }))
      .child(label);
    // A link: its address (shortened) opens it; Copy beside it copies it.
    const linkRow = (l, k) => h_flex().id(`ctx-link-${k}`).h(26).pl(8).pr(2).gap(4).items_center().rounded(5)
      .text_size(px(12.5)).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(`Open ${l.url}`)
      .on_click((_e, cx) => { cx.open_url(l.url); close(cx); })
      .child(div().flex_none().text_color(t.dim).child("↗"))
      .child(div().flex_1().min_w(0).truncate().child(l.label))
      .child(div().id(`ctx-link-copy-${k}`).flex_none().px(6).py(1).rounded(4).text_size(px(11.5)).text_color(t.dim)
        .hover((s) => s.bg(t.surface).text_color(t.foreground)).tooltip("Copy link")
        .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(l.url); close(cx); })
        .child("Copy"));
    const menu = v_flex().id("ctx-menu").w(W).p(4).gap(1).rounded(8)
      .bg(t.popover).border(1).border_color(t.border).shadow_md()
      .on_mouse_down_out((_e, cx) => close(cx))
      .when(Boolean(sel), (el) => el.child(row("copy-sel", "Copy selection", (cx) => cx.write_to_clipboard(sel.text))))
      .child(row("copy-msg", "Copy message", (cx) => cx.write_to_clipboard(text), Boolean(text)))
      .child(row("quote", "Quote message in chat", () => this.quote(text), Boolean(text)))
      .when(links.length > 0, (el) => el
        .child(div().my(4).h(1).bg(t.border))
        .children(links.map(linkRow)));
    // A Popup, unlike an absolute element, keeps the pointer from the messages the menu covers.
    return Popup.new("ctx-popup", div()).absolute().left(x).top(y).anchor("top_left").content(menu);
  }

  // Puts text into the box as a markdown quote, after what's there, and gives the box the keyboard.
  quote(text) {
    const quoted = text.trim().split(/\r?\n/).map((l) => `> ${l}`).join("\n");
    const had = this.box.value();
    this.box.set_value(had.trim() ? `${had.replace(/\s+$/, "")}\n\n${quoted}\n\n` : `${quoted}\n\n`);
    this.box.focus();
  }

  // The `up` that puts the nearest of your messages starting above the view at its top, or null
  // if none is loaded. Rows hang from the bottom, so a row's top is the heights below it summed.
  prevMine() {
    const room = 44; // below the button, which floats at the top

    const gap = GAPS[chatLook().space] ?? 10;
    const viewTop = (this.up ?? 0) + (this.viewH ?? 0) - room;
    let below = 12; // the body's bottom padding
    for (let k = (this.rowList ?? []).length - 1; k >= 0; k--) {
      const h = this.rowH.get(this.rowList[k].id);
      if (h === undefined) return null;
      const top = below + h;
      if (this.rowList[k].mine && top > viewTop + 4) return top - (this.viewH ?? 0) + room;
      below = top + gap;
    }
    return null;
  }

  // ---- search

  openFind(cx) {
    this.findOpen = true;
    // What was searched last is kept, selected, so typing replaces it.
    this.findQ = this.findBox.value().trim();
    this.findBox.set_selected_range({ start: 0, end: this.findBox.value().length });
    cx.timer.after(30, () => this.findBox.focus());
    cx.notify();
  }

  closeFind(cx) {
    this.findOpen = false; this.findQ = ""; this.findList = []; this.findAt = null; this.findKey = null; this.findWhat = null; this.seek = null;
    this.box.focus();
    cx.notify();
  }

  // -1: the older hit, 1: the newer (both wrap round). A query still settling is taken first.
  findStep(dir, cx) {
    const q = this.findBox.value().trim();
    if (q !== this.findQ) { this.findQ = q; return cx.notify(); }
    const n = this.findList.length;
    if (!n) return;
    this.findAt = ((this.findAt ?? n - 1) + dir + n) % n;
    this.seekTo(this.findList[this.findAt]);
    cx.notify();
  }

  // Scrolls to a hit (see resolveSeek). A hit in a tool's input or output, not its one-line
  // summary, opens the row.
  seekTo({ item, id }) {
    this.seek = id; this.seekTries = 0; this.seekShown = false;
    if (item.kind === "tool" && !AGENT_TOOLS.has(item.name) && item.name !== "AskUserQuestion"
      && !findRe(this.findQ).test(`${item.name} ${toolLine(item.name, item.input)}`)) this.open.add(item.id);
  }

  // The hits among what can be shown ([item, row id] pairs), as a set of row ids. Searched again
  // only when the query or the conversation changed; a new query (or agent) goes to the newest
  // hit, new lines keep the current one.
  findings(entries, sub) {
    if (!this.findOpen || !this.findQ) { this.findList = []; this.findAt = null; this.findKey = null; this.findWhat = null; return new Set(); }
    const what = JSON.stringify([this.findQ, this.address, sub?.name ?? null]);
    const key = `${what}|${entries.length}|${this.version}`;
    if (key !== this.findKey) {
      const re = findRe(this.findQ);
      const was = this.findList[this.findAt]?.id;
      this.findList = entries.filter(([item]) => re.test(searchText(item))).map(([item, id]) => ({ item, id }));
      const k = what === this.findWhat ? this.findList.findIndex((m) => m.id === was) : -1;
      this.findAt = k >= 0 ? k : this.findList.length ? this.findList.length - 1 : null;
      if (what !== this.findWhat && this.findAt !== null) this.seekTo(this.findList[this.findAt]);
      this.findWhat = what; this.findKey = key;
    }
    return new Set(this.findList.map((m) => m.id));
  }

  // The mark color for the hits in row `id`'s text (brighter in the current one), or null.
  markIn(id) {
    const m = this.marks;
    return m?.found.has(id) ? (id === m.current ? MARK.current : MARK.hit) : null;
  }

  // Puts the row being sought in the middle of the view (its top, if it's taller), once the rows
  // are measured: a frame or more after the jump, so a turn or tool row it opened has its height.
  resolveSeek(cx) {
    const list = this.rowList ?? [];
    const k = list.findIndex((r) => r.id === this.seek);
    const tries = this.seekTries++;
    const ready = k >= 0 && tries > 0 && list.slice(k).every((r) => this.rowH.has(r.id));
    if (!ready && tries < 6) { cx.timer.after(80, (cx) => cx.notify()); return; }
    this.seek = null;
    if (k < 0) return;
    const gap = GAPS[chatLook().space] ?? 10;
    let below = 12; // the body's bottom padding
    for (let j = list.length - 1; j > k; j--) below += (this.rowH.get(list[j].id) ?? 0) + gap;
    const h = this.rowH.get(list[k].id) ?? 0;
    const view = this.viewH ?? 0;
    const up = h > view - 60 ? below + h - view + 30 : below + h / 2 - view / 2;
    this.up = Math.max(0, Math.min(up, (this.contentH ?? 0) - view));
  }

  findBar(t) {
    const n = this.findList.length;
    const count = !this.findQ ? "" : n ? `${this.findAt + 1} of ${n}` : "No matches";
    const icon = (id, label, tip, onClick) => div().id(id).flex_none().size(24).flex().items_center().justify_center().rounded(5)
      .cursor_pointer().text_color(n ? t.foreground : t.dim).hover((s) => s.bg(t.hover)).tooltip(tip).on_click(onClick).child(label);
    return h_flex().id("find-bar").track_focus(this.findKeys).h(38).flex_none().px(12).gap(8).items_center()
      .border_b(1).border_color(t.border).bg(t.chrome).text_size(12)
      // Keys pass through here on their way up from the search box.
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.closeFind(cx);
        else if (e.key === "up") this.findStep(-1, cx);
        else if (e.key === "down") this.findStep(1, cx);
        else return;
        cx.stop_propagation();
      })
      .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).h(26).px(6).flex().items_center().rounded(6).bg(t.background).border(1).border_color(t.input)
        .text_color(t.foreground).child(Input.new(this.findBox)))
      .child(div().flex_none().text_color(n || !this.findQ ? t.dim : t.blocked).child(count))
      .child(icon("find-prev", "↑", "Older match (Enter, ↑)", (_e, cx) => this.findStep(-1, cx)))
      .child(icon("find-next", "↓", "Newer match (Shift+Enter, ↓)", (_e, cx) => this.findStep(1, cx)))
      .child(div().id("find-close").flex_none().size(24).flex().items_center().justify_center().rounded(5).cursor_pointer()
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close (Esc)")
        .on_click((_e, cx) => this.closeFind(cx)).child("×"));
  }

  render(cx) {
    if (this.viewer) return this.viewer.render(cx);
    if (props()?.settings) return this.settingsMenu(palette(theme()));
    const t = chatTheme();
    const agent = this.target();
    // Another agent: show what's kept of it now and catch up at once, not on the next 2 s tick.
    if ((agent?.address ?? null) !== this.address) {
      this.reset(agent?.address ?? null);
      cx.timer.after(0, (cx) => this.tick(cx));
    }
    // Clicking a character or a tab gives the keyboard to that (hidden) terminal: take it back
    // whenever the chat comes on screen or changes agent, so typing lands in the box.
    const seen = this.showing() ? agent?.address ?? "" : null;
    if (seen && seen !== this.seen) cx.timer.after(50, () => this.box.focus());
    this.seen = seen;
    const look = chatLook();
    const root = v_flex().size_full().min_h(0).bg(t.background).font_family(backlogFonts.base).text_size(px(13));
    // The chosen font goes to the messages and the box, not the header.
    const family = look.font === "mono" ? this.mono() : ownFont(look) ? look.font : null;
    const font = (el) => el.when(Boolean(family), (el) => el.font_family(family));
    // Both flips happen now rather than on the next 2 s tick: a tab with no Claude goes to the
    // Terminal, and a tab with one comes back to the chat when the chat itself flipped the stack
    // away (going from a shell tab to a Claude tab showed its terminal for up to 2 s, then the
    // chat; the user's report 2026-11-17). The stack is one per layout, so a flip is unavoidable
    // when the tabs differ; this keeps it to a frame.
    if (props()?.stack && (!agent || shared(FLIPPED))) cx.timer.after(0, () => this.autoView(agent));
    if (!agent) {
      const text = starting(focused()?.tab) ? "Starting Claude…" : "No Claude agent in this tab.";
      return root.items_center().justify_center().gap(10).text_color(t.dim).child(text)
        .when(Boolean(props()?.stack), (el) => el.child(this.button(t, "show-terminal", "Show terminal", () => this.toTerminal())));
    }
    this.badges = new Map();
    this.arrive(agent, cx);
    // An opened sub-agent shows its conversation instead (gone after /clear: back to the chat).
    const sub = this.subs.get(this.trail[this.trail.length - 1]) ?? null;
    if (!sub) this.trail = [];
    this.agentNow = sub ? null : agent;
    // Each item with its index, which its row ids use. Questions a hook sent back are left out:
    // Claude asks again at once.
    const all = (sub ? sub.items : this.items).map((item, i) => [item, sub ? `${sub.name}-${i}` : i])
      .filter(([item]) => !ask.rejected(item));
    const found = this.findings(all, sub);
    const current = this.findList[this.findAt]?.id;
    this.marks = found.size ? { re: findRe(this.findQ, "gi"), found, current } : null;
    // The rows: an entry ([item, row id]), a folded turn ({ work, key, open }) or a run of collapsed
    // calls ({ run, key, open }, ./filter.js collapseRuns) — in the last turn, each reply, an
    // opened turn, every row with earlier turns shown, and a sub-agent's conversation.
    const runs = (entries) => collapseRuns(entries, look.groups, this.runsOpen, (e) => runKey(this.address, e));
    const build = () => (sub || look.history === "show" ? runs(all) : this.turns(all, runs));
    let listed;
    // The hit being sought: inside a folded turn the turn opens, then inside a folded run the run
    // (./filter.js seekRows); above the loaded rows, more load.
    if (this.seek === null || this.seekShown) listed = build();
    else {
      this.seekShown = true;
      listed = seekRows(build, this.seek, (fold) => {
        if (fold.work) this.unfolded.add(fold.key);
        else for (const e of fold.run) this.runsOpen.add(runKey(this.address, e));
      });
      const at = listed.findIndex((x) => Array.isArray(x) && x[1] === this.seek);
      if (at >= 0 && listed.length - at > this.limit) this.limit = listed.length - at + 10;
    }
    const shown = listed.slice(-this.limit);
    const hidden = listed.length - shown.length;
    this.agentWorking = agent.status === "working";
    // Each row measured, so ↑ Previous message knows where your messages are (see prevMine).
    this.rowList = shown.map((x) => (Array.isArray(x) ? { id: x[1], mine: x[0].kind === "user" } : { id: x.key, mine: false }));
    const rows = shown.map((x, k) => {
      const id = this.rowList[k].id;
      const hit = Array.isArray(x) && found.has(id);
      return div().id(`row-${id}`).w_full()
        .on_size_change((s) => { this.rowH.set(id, s.height); })
        // Search hits tinted, the current one outlined (the same padding on all, so moving between
        // them doesn't shift the rows).
        .when(hit, (el) => el.p(3).rounded(8).border(1).bg(fade(t.accent, id === current ? "1f" : "0d"))
          .border_color(id === current ? t.accent : fade(t.accent, "33")))
        // The send a sender badge led to.
        .when(!hit && !sub && Array.isArray(x) && id === this.arrived, (el) => el.p(3).rounded(8).border(1).bg(fade(t.accent, "1f")).border_color(t.accent))
        .child(Array.isArray(x) ? this.bubble(t, x[0], x[1]) : x.work ? this.turnRow(t, x, found) : this.runRow(t, x, found));
    });
    if (this.seek !== null) this.resolveSeek(cx);
    // Messages sent while Claude works, waiting in its prompt (not in a sub-agent's view).
    if (!sub) {
      const queued = this.queuedNow(agent);
      rows.push(...queued.map((q, k) => this.queuedRow(t, q, k, agent)));
    }
    // Built once each: they're shown only when there is one. The pins come before the cards, whose
    // height allows for them (cardMax).
    const pins = sub ? null : this.pins(t);
    if (sub) this.pinsH = 0;
    const chips = this.subChips(t);
    // Before the status card, whose height allows for it (cardMax).
    const gate = sub ? null : this.gateCard(t, agent);
    this.gateShown = Boolean(gate);
    // Backlog's question for this session first: its relay holds Claude's own question until
    // Backlog answers it, so the card that answers through Backlog is the one to show.
    const status = this.backlogCard(t) ?? this.status(t, agent);
    const images = this.imageCount(agent.address);
    const attached = this.attachedTo(agent.address);
    const menu = this.menu(t);
    this.settlePick();
    if (hidden > 0) rows.unshift(h_flex().w_full().justify_center().child(
      this.button(t, "earlier", `Show earlier (${hidden})`, (_e, cx) => { this.limit += PAGE; cx.notify(); })));

    // Ctrl+F from anywhere in the chat (the box, the search box) opens the search, or goes back to it.
    return root.id("chat-root").track_focus(this.rootKeys)
      .on_size_change((s, cx) => { if (s.height !== this.rootH) { this.rootH = s.height; cx.notify(); } })
      // Files dropped on the chat attach to the next message (not on a sub-agent's read-only view).
      // herdr reports no drag hovering a mod, so nothing lights up while dragging.
      .on_drop((e, cx) => { if (!sub) this.dropFiles(e?.paths ?? [], cx); })
      .on_key_down((e, cx) => {
        if (e.keystroke === "escape" && agent.status === "working" && !this.stuck && !menu) { cx.stop_propagation(); this.stop(cx); return; }
        if (!["ctrl-f", "cmd-f"].includes(e.keystroke)) return;
        cx.stop_propagation();
        this.openFind(cx);
      })
      .child(h_flex().h(48).flex_none().text_size(13).px(HEADER.padX).gap(HEADER.gap).items_center().border_b(1).border_color(t.border).bg(t.chrome)
        .child(div().size(HEADER.dot).flex_none().rounded(HEADER.dot / 2).bg(this.bq.length ? t.blocked : t[agent.status] ?? t.dim))
        .child(this.headerTitle(t, agent))
        .when(Boolean(this.forkNote), (el) => el.child(div().id("fork-note").flex_shrink_1().min_w(0).truncate()
          .text_size(11).text_color(t.accent).tooltip(this.forkNote).child(this.forkNote)))
        .child(this.filterDropdown(t))
        .child(div().id("chat-find").flex_none().p(HEADER.iconPad).rounded(6).cursor_pointer()
          .text_color(this.findOpen ? t.foreground : t.dim).when(this.findOpen, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Search this chat (Ctrl+F)")
          .on_click((_e, cx) => (this.findOpen ? this.closeFind(cx) : this.openFind(cx)))
          .child(svg("mods/workspace-chrome/search.svg").size(HEADER.icon)))
        .child(div().id("chat-settings").flex_none().p(HEADER.iconPad).rounded(6).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Chat settings")
          .on_click(() => openOverlay({ mod: "backlog-chat", kind: "popup", width: 360, height: 680, props: { settings: true } }))
          .child(svg("mods/workspace-chrome/settings.svg").size(HEADER.icon)))
        // Stacked, the session area's header (backlog-area) carries the Chat / Terminal switch.
        .when(!props()?.stack, (el) => el.child(this.button(t, "terminal", "Terminal", () => this.toTerminal(agent.address)))))
      .when(Boolean(pins), (el) => el.child(pins))
      .when(Boolean(sub), (el) => el.child(this.subBar(t, sub)))
      .when(this.findOpen, (el) => el.child(this.findBar(t)))
      .child(font(this.log(t, agent, rows, sub)))
      .child(font(v_flex()).flex_none().p(10).gap(8).border_t(1).border_color(t.border).bg(t.chrome)
        .when(Boolean(chips), (el) => el.child(chips))
        .when(Boolean(status), (el) => el.child(status))
        .when(Boolean(gate), (el) => el.child(gate))
        .when(Boolean(this.pasteNote), (el) => el.child(div().px(4).text_size(px(12)).text_color(t.muted).child(this.pasteNote)))
        .when(Boolean(this.pickNote), (el) => el.child(div().px(4).text_size(px(12)).text_color(t.accent).child(this.pickNote)))
        .when(images > 0 || attached.length > 0, (el) => el.child(h_flex().flex_wrap().gap(8).items_center().px(4).text_size(px(12)).text_color(t.muted)
          .children(attached.map((a, i) => this.attachmentChip(t, agent.address, a, i)))
          .when(images > 0, (el) => el.child(div().px(8).py(2).rounded(6).bg(t.raised).text_color(t.foreground)
            .child(images === 1 ? "🖼 1 image" : `🖼 ${images} images`)))
          .child(div().flex_1().min_w(0).truncate().child(this.where?.container
            ? "copied into the container, sent with your message" : images > 0 ? "in Claude's prompt, sent with your message" : "sent with your message"))
          // Esc empties Claude's prompt of pasted images, and while it works Esc stops it.
          .when(images === 0 || agent.status !== "working", (el) => el.child(this.button(t, "drop-images", attached.length + images > 1 ? "Remove all" : "Remove", (_e, cx) => this.dropImages(cx))))))
        .when(Boolean(menu), (el) => el.child(menu))
        // While the menu is open, ↑ ↓ Tab Esc are its keys (bound in init); ← → Home End close
        // it (the caret would leave the word with no change event), and the next press moves.
        // No Send button: Enter sends (the placeholder says so).
        .child(h_flex().id("composer").track_focus(this.keyboard)
          .when(Boolean(menu), (el) => el.key_context("ChatSlash"))
          .when(!menu && agent.status === "working" && !this.stuck, (el) => el.key_context("ChatStop"))
          .on_action("claude_chat_stop", (_e, cx) => this.stop(cx))
          .on_action("claude_chat_menu_down", (_e, cx) => this.menuKey("down", cx))
          .on_action("claude_chat_menu_up", (_e, cx) => this.menuKey("up", cx))
          .on_action("claude_chat_menu_fill", (_e, cx) => this.menuKey("fill", cx))
          .on_action("claude_chat_menu_close", (_e, cx) => this.menuKey("close", cx))
          .on_action("claude_chat_menu_leave", (_e, cx) => this.menuKey("leave", cx))
          .gap(6).items_end()
          .child(h_flex().flex_none().pb(4).child(this.plusButton(t)))
          .child(h_flex().flex_1().min_w(0).gap(6).items_end().p(6).rounded(8).bg(t.background).border(1).border_color(t.input)
            .child(div().flex_1().min_w(0).child(Textarea.new(this.box)))
            .when(/^win/.test(os.platform()), (el) => el.child(this.talkButton(t))))
          .child(h_flex().flex_none().gap(6).pb(4).child(this.modeDropdown(t, agent)).child(this.dropdown(t, agent)))));
  }
}
