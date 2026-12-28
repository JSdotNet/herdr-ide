// What `hc read` shows of Claude's terminal once Claude is no longer the one drawing it.
//
// A Claude that dies on a prompt (a crash, a reboot, a herdr restore) leaves its box on screen,
// the shell draws its prompt over the box's last rows, and the mouse and focus reporting Claude
// turned on keeps typing reports into that shell: "[555;148;44M" (urxvt), "[<35;10;4M" (SGR),
// "[I" / "[O" (focus), their ESC lost on the way. Herdr still reads the box and says blocked.

const REPORT = /\x1b?\[<?\d+;\d+;\d+[Mm]/;
const FOCUS = /\x1b?\[[IO]/;
// A run of reports, focus events beside it, and any ESC sequence on its own.
const REPORTS = new RegExp(`(?:${FOCUS.source})*(?:${REPORT.source})+(?:${FOCUS.source})*|\\x1b\\[[IO]|\\x1b\\[[0-9;?]*[A-Za-z]`, "g");

// The screen without leaked reports or escape sequences.
export const cleanScreen = (screen) => String(screen ?? "").replace(REPORTS, "");

// Claude's prompts end in a footer ("Esc to cancel · Tab to amend") or, while still drawing, on
// an option row. Anything else last — a shell prompt — means Claude left it.
const FOOTER = /\b(Esc to (cancel|exit|close|go back)|Enter to (continue|confirm|select|submit))\b/i;
const OPTION = /^\s*(❯\s*)?\d+\.\s/;

// Whether the prompt on this screen is one Claude no longer shows.
export function promptGone(screen) {
  const lines = cleanScreen(screen).replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (!lines.length) return false;
  if (FOOTER.test(lines.slice(-4).join("\n"))) return false;
  return !OPTION.test(lines[lines.length - 1]);
}

// The faces the screen card, tool lines and diffs are drawn in, best first: Backlog's own, then
// what Windows ships with Windows Terminal and Office, then the one every system has. A face not
// installed makes gpui fall back to a proportional one, and the screen's columns stop lining up
// (the user's screenshot 2026-12-09, Fira Code missing).
export const MONO_FACES = ["Fira Code", "Cascadia Mono", "Consolas", "Courier New"];

// The first of MONO_FACES among the installed families, else the fallback.
export function pickMono(installed, fallback) {
  const have = new Set(installed ?? []);
  return MONO_FACES.find((face) => have.has(face)) ?? fallback;
}

// The longest line of a screen, in characters (a box-drawing or ❯ counts once), so the card can
// be as wide as its widest line and scroll sideways instead of wrapping it.
export function widestLine(screen) {
  return String(screen ?? "").split("\n").reduce((most, line) => Math.max(most, [...line.replace(/\r$/, "")].length), 0);
}

// Whether the screen card should be pinned to its bottom again: the prompt's options are the
// screen's last lines, and a scroller opens at the top. Only on a new screen, so a re-read of the
// same one leaves a reader who scrolled up where they are.
export const screenChanged = (before, after) => Boolean(after) && after !== before;

// Claude's permission mode, as its prompt's footer shows it. The prompt box sits between the
// screen's last two rules and the footer under the second; a mode other than the default says so
// there ("⏵⏵ accept edits on (shift+tab to cycle)"), the default says nothing ("? for shortcuts").
// `hc read` gives the history too, and a chat can quote these very lines, so only the footer
// under the last rule counts. The first four strings were read off Claude Code's screen; dontAsk's
// is unconfirmed (the cycle never reaches it, it is set at launch), so it is matched loosely.
const RULE = /^\s*[─━]{20,}\s*$/;
const FOOTER_MODES = [
  [/accept edits on/i, "acceptEdits"],
  [/plan mode on/i, "plan"],
  [/auto mode on/i, "auto"],
  [/bypass permissions on/i, "bypassPermissions"],
  [/don'?t ask/i, "dontAsk"],
];

// The mode the screen's footer shows, "manual" for none; null when the screen holds no prompt
// box of Claude's or a box of Claude's is open on it (its footer is in the screen's last lines).
export function modeFrom(screen) {
  const lines = cleanScreen(screen).replace(/\r/g, "").split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  let bottom = lines.length - 1;
  while (bottom >= 0 && !RULE.test(lines[bottom])) bottom--;
  let top = bottom - 1;
  while (top >= 0 && !RULE.test(lines[top])) top--;
  if (top < 0) return null;
  const footer = lines.slice(bottom + 1).join("\n");
  if (FOOTER.test(footer)) return null;
  return FOOTER_MODES.find(([re]) => re.test(footer))?.[1] ?? "manual";
}

// Claude's own name for a mode (a transcript's `permissionMode`, `--permission-mode`) as the
// chat's: its "default" is New session's "manual"; an unknown one is null.
const KNOWN_MODES = ["manual", "acceptEdits", "plan", "auto", "dontAsk", "bypassPermissions"];
export const modeName = (mode) => (mode === "default" ? "manual" : KNOWN_MODES.includes(mode) ? mode : null);

// The mode Claude was started in, off its command line; null when it names none.
export function launchMode(cmd) {
  const text = String(cmd ?? "");
  if (/(^|\s)--dangerously-skip-permissions(\s|$)/.test(text)) return "bypassPermissions";
  const m = /(?:^|\s)--permission-mode(?:\s+|=)["']?([A-Za-z]+)/.exec(text);
  return m ? modeName(m[1]) : null;
}

// New session's words for each mode (backlog-sessions/sessions.js; screen.test.mjs holds them
// equal), and bypassPermissions, which New session never starts in.
const MODE_LABELS = { acceptEdits: "Accept edits", plan: "Plan", auto: "Auto", manual: "Manual", dontAsk: "Don't ask", bypassPermissions: "Bypass permissions" };
export const modeLabel = (mode) => (mode ? MODE_LABELS[mode] ?? String(mode) : "Mode");

// The modes Claude's shift+tab cycles through, the chip's picks. Auto is always offered: on an
// account without it the pick stops after a full round with the "Couldn't switch" note. dontAsk
// and bypassPermissions are set at launch only, so they show while they are the mode, as a row
// that can't be picked. Leaving dontAsk is for good: the cycle never returns to it. A
// --dangerously-skip-permissions Claude keeps bypassPermissions in its cycle, but the chip never
// offers it (start-claude.ps1 and agent-settings.js refuse it too).
export const CYCLE_MODES = Object.freeze(["manual", "acceptEdits", "plan", "auto"]);

const LAUNCH_REASONS = {
  dontAsk: "Set at launch: switching away can't come back to it",
  bypassPermissions: "Set at launch: the chip never offers it",
};

// The chip's rows for the current mode: { mode, pickable, reason }, the current one not pickable.
export function modeChoices(current) {
  const rows = CYCLE_MODES.map((mode) => ({ mode, pickable: mode !== current, reason: null }));
  if (current && !CYCLE_MODES.includes(current)) {
    rows.push({ mode: current, pickable: false, reason: LAUNCH_REASONS[current] ?? "Set at launch" });
  }
  return rows;
}

// The line Claude draws above its prompt box: a glyph, then the spinner's verb. While a turn runs
// it reads "✶ Herding… (esc to interrupt · 4s)"; once the turn ends Claude leaves
// "✻ Worked for 50s · done 9:24 PM", and background tasks (a Monitor) may still run after it,
// which keeps herdr's status at working.
// Only the spinner's own glyphs: a reply's "* item" bullet is never one.
const SPINNER = /^\s*[·✢✳✶✻✽]\s+\S/;
const SPINNER_DONE = /^\s*[·✢✳✶✻✽]\s+\p{L}+ed for \d/u;

// Whether the screen shows Claude's last turn over: its prompt box is the plain one (no box of
// its own open under it) and the last spinner line above it is the one a finished turn leaves.
// False when it cannot tell.
export function turnOver(screen) {
  const lines = cleanScreen(screen).replace(/\r/g, "").split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  let bottom = lines.length - 1;
  while (bottom >= 0 && !RULE.test(lines[bottom])) bottom--;
  let top = bottom - 1;
  while (top >= 0 && !RULE.test(lines[top])) top--;
  if (top < 0 || FOOTER.test(lines.slice(bottom + 1).join("\n"))) return false;
  for (let i = top - 1; i >= 0; i--) {
    if (!SPINNER.test(lines[i])) continue;
    return SPINNER_DONE.test(lines[i]) && !/esc to interrupt/i.test(lines[i]);
  }
  return false;
}

// The screen card's rows: each line a row this many times the text size tall, inside this much
// padding. Fixed, so the card's height and scroll range come from the line count rather than
// from measuring the text, which stopped short of the prompt's options (the user's screenshot
// 2026-12-16).
export const SCREEN_LINE = 1.4;
export const SCREEN_PAD = 8;

// The screen card's height: every row, its padding and the 1 px end row, up to the most the
// chat leaves it, past which it scrolls.
export const screenHeight = (rows, line, most) => Math.min(rows * line + 2 * SCREEN_PAD + 1, most);

// Claude's empty prompt while it holds queued messages (a narrow terminal wraps it).
export const QUEUE_HINT = { test: (s) => s.replace(/[^a-z]/gi, "") === "Pressuptoeditqueuedmessages" };
// What Claude's prompt holds, read off its screen: the lines between the last two rules, after "❯ ".
export function promptText(screen) {
  const lines = screen.split("\n");
  const rules = [];
  lines.forEach((l, i) => { if (/^\s*─{20,}\s*$/.test(l)) rules.push(i); });
  if (rules.length < 2) return "";
  const [a, b] = rules.slice(-2);
  const text = lines.slice(a + 1, b).map((l) => l.replace(/^\s*❯?\s?/, "")).join("\n").trim();
  // A fresh session's empty prompt shows a hint, `Try "fix typecheck errors"` (2.1.326): empty.
  return /^Try "[^"\n]*"$/.test(text) ? "" : text;
}
