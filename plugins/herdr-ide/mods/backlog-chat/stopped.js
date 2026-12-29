// A session whose Claude stopped while its terminal lives on: an updater that ends every claude.exe
// leaves each tab at a shell, with herdr's last status still on it. The chat then shows the
// conversation the terminal is labelled with, types nothing into that shell, and offers Resume,
// which starts the launcher again in the same terminal, so its labels and its tab stay.
// Without herdr, so the tests load it; main.js draws it.

export const STOPPED_TITLE = "Claude is no longer running in this terminal";
export const STOPPED_NOTE = "Claude isn't running in this terminal, so nothing was sent: resume it first.";
// How long a resume may take to show its Claude before the button comes back.
export const RESUME_MS = 60_000;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The conversation a terminal is labelled with (`claude.session`), or null.
export function stoppedSession(terminal) {
  const id = terminal?.labels?.["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
}

// The launcher's and claude's options a resume keeps. An option in none of these gives no resume
// line: dropping one could lift a limit the session was started with.
const FLAGS = new Set(["--default-account", "--backlog-review", "--backlog-scout", "--verbose", "--chrome", "--no-chrome", "--ide", "--strict-mcp-config", "--disable-slash-commands"]);
const VALUES = new Set(["--config-dir", "--backlog-unattended", "--backlog-worktree", "--permission-mode", "--settings", "--model", "--effort", "--name", "--agent", "--append-system-prompt"]);
const LISTS = new Set(["--add-dir", "--allowedTools", "--disallowedTools", "--mcp-config"]);
const NAMES_SESSION = new Set(["--session-id", "--resume", "-r"]);
const DROPPED = new Set(["--continue", "-c", "--fork-session"]);

// The words of a terminal's launch: its argv, or the one `& 'pwsh' '-File' …` line herdr wraps it in.
function launchWords(argv) {
  const list = (Array.isArray(argv) ? argv : []).map(String);
  const line = list.at(-1) ?? "";
  if (!/^&\s+'/.test(line)) return list;
  const words = [];
  const rest = line.slice(1).replace(/\s*'((?:[^']|'')*)'/gy, (_m, word) => { words.push(word.replace(/''/g, "'")); return ""; });
  return rest.trim() ? [] : words;
}

// The words that start the launcher again on conversation `id`, as it was started but for its first
// message; a long-running agent's `/loop` goes along, since a resumed session has no loop. Null when
// the terminal was not started through the launcher, or with an option not known here.
export function resumeWords(terminal, id) {
  const words = launchWords(terminal?.argv);
  const at = words.findIndex((w, i) => i > 0 && /^-f(ile)?$/i.test(words[i - 1]) && /(^|[\\/])start-claude\.ps1$/i.test(w));
  if (at < 0 || !GUID.test(id ?? "")) return null;
  const kept = [];
  let loop = null;
  const args = words.slice(at + 1);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("-")) { if (/^\/loop\s/.test(arg)) loop = arg; continue; }
    if (arg === "--") break;
    if (DROPPED.has(arg)) continue;
    if (FLAGS.has(arg)) { kept.push(arg); continue; }
    if (!NAMES_SESSION.has(arg) && !VALUES.has(arg) && !LISTS.has(arg)) return null;
    if (i + 1 >= args.length) return null;
    const values = [args[++i]];
    while (LISTS.has(arg) && i + 1 < args.length && !args[i + 1].startsWith("-")) values.push(args[++i]);
    if (!NAMES_SESSION.has(arg)) kept.push(arg, ...values);
  }
  const out = [...words.slice(0, at + 1), ...kept, "--resume", id, ...(loop ? [loop] : [])];
  return out.some((w) => /[\u0000-\u001f\u007f]/.test(w)) ? null : out;
}

// Those words as the text sent after a typed `'`. A Claude that was killed leaves bracketed paste
// and raw input on, and PowerShell then reads herdr's paste marks as text: "[200~", less a
// character or more, before it and "[" after it. The quote takes the first and the # the last.
export const resumeText = (words) => `x'; & ${words.map((w) => `'${w.replace(/'/g, "''")}'`).join(" ")} #`;

// Types the resume into the terminal's shell, whatever was on its line cleared first. Answers why
// it could not, or null.
export async function resumeIn(hc, terminal, id) {
  const words = resumeWords(terminal, id);
  if (!words) return "This session's start command can't be read: resume it in the Terminal.";
  for (const args of [["keys", terminal.address, "esc", "'"], ["send", "--force", terminal.address, resumeText(words)]]) {
    const r = await hc(args).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
    if (r?.code) return `Couldn't resume: ${String(r.stderr || `exit ${r.code}`).trim().slice(0, 200)}`;
  }
  return null;
}
