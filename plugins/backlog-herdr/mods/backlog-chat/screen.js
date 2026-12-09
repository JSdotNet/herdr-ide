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
