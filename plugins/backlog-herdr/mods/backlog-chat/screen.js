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
