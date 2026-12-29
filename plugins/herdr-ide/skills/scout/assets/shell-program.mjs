// Which program decided how a shell command ended, so failed shell calls can be told apart by kind. The
// exit code is the last statement's; in `a && b` it is taken as the first link's that can fail, and in
// a pipe as the last program's. Null when that cannot be told.

const SHELLS = { Bash: "\\", PowerShell: "`" };
// They end as they started, so they never decide it.
const PASSING = new Set(["cd", "pushd", "popd", "export", "set", "true", "set-location"]);
const PREFIXES = new Set(["time", "sudo", "env", "command", "exec", "nohup"]);
const UNKNOWN = new Set(["if", "then", "else", "fi", "for", "foreach", "while", "until", "do", "done", "case", "esac", "function", "try", "catch", "echo", "printf", "sleep", "exit"]);
// Programs whose first word says what they do, and their options that take a value.
const WITH_VERB = new Set(["git", "gh", "npm", "npx", "dotnet", "docker", "hc", "aspire", "claude", "az", "cargo"]);
const TAKES_VALUE = new Set(["-C", "-c", "-R", "--repo", "--prefix"]);

// The command cut at what separates its parts, outside quotes, brackets, comments and here-documents:
// [{ text, before }], `before` being the separator in front.
function partsOf(command, escape) {
  const parts = [{ text: "", before: ";" }];
  const add = (text) => { parts.at(-1).text += text; };
  let quote = null;
  let depth = 0;
  let endings = [];
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (c === escape && quote !== "'") { add(command.slice(i, i + 2)); i++; continue; }
    if (quote) { if (c === quote) quote = null; add(c); continue; }
    if (c === "'" || c === '"') { quote = c; add(c); continue; }
    if (c === "#" && /(^|\s)$/.test(parts.at(-1).text)) { while (i + 1 < command.length && command[i + 1] !== "\n") i++; continue; }
    if ("({".includes(c)) depth++;
    if (")}".includes(c)) depth = Math.max(0, depth - 1);
    const here = escape === "\\" ? /^<<-?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(command.slice(i, i + 80)) : null;
    if (here) { endings.push(here[2]); i += here[0].length - 1; continue; }
    if (c === "\n") {
      for (const ending of endings) {
        const rest = command.slice(i + 1).split("\n");
        const at = rest.findIndex((l) => l.trim() === ending);
        i = at < 0 ? command.length : i + rest.slice(0, at + 1).join("\n").length + 1;
      }
      endings = [];
    }
    const separator = depth ? null : /^(&&|\|\||[|;\n])/.exec(command.slice(i, i + 2))?.[0] ?? (i >= command.length ? ";" : null);
    if (separator) { parts.push({ text: "", before: separator }); i += separator.length - 1; continue; }
    add(c);
  }
  return parts.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.text);
}

// The program of one part, with the word that says what it does: "git push". Null for none it can name.
function nameOf(text) {
  const words = text.split(/\s+/);
  while (words.length && (/^\w+=/.test(words[0]) || words[0] === "&" || PREFIXES.has(words[0]))) words.shift();
  if (words[0] === "timeout") words.splice(0, words.findIndex((w) => /^\d+[smh]?$/.test(w)) + 1);
  const name = String(words.shift() ?? "").replace(/^["']|["']$/g, "").split(/[\\/]/).pop().replace(/\.(exe|cmd)$/i, "");
  if (!/^[A-Za-z][\w.-]*$/.test(name) || UNKNOWN.has(name.toLowerCase())) return null;
  if (!WITH_VERB.has(name)) return name;
  while (words[0]?.startsWith("-")) words.splice(0, TAKES_VALUE.has(words[0]) ? 2 : 1);
  return /^[a-z][a-z-]*$/.test(words[0] ?? "") ? `${name} ${words[0]}` : name;
}

// Null when a shell command's program cannot be told; "" for a tool that is no shell.
export function programOf(tool, input) {
  const escape = SHELLS[tool];
  if (!escape) return "";
  const parts = partsOf(String(input?.command ?? "").replace(/\r\n/g, "\n"), escape);
  const statement = parts.slice(Math.max(0, parts.findLastIndex((p) => p.before === ";" || p.before === "\n")));
  const links = [];
  for (const part of statement) {
    if (part.before === "|" && links.length) links[links.length - 1] = part.text;
    else links.push(part.text);
  }
  const deciding = links.find((l) => !PASSING.has(l.split(/\s/)[0].toLowerCase()));
  return deciding === undefined ? null : nameOf(deciding);
}
