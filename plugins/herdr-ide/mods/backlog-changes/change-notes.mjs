// change-notes.mjs: the one way the notes for a session are changed, on a line of its uncommitted
// diff or on a devbook chapter, and how a session reads one. One command a run, one JSON document on
// stdout. The Changes and Devbook tabs run `add` and `sent`; the line Send to session types names
// `read` and `resolve` for the session to run. It needs node
// alone: no Backlog app, no GitHub, no repository.
//
//   node change-notes.mjs add --worktree <dir> --path <file> --line <n> --side old|new --body <words>
//                             [--quote <line>] [--repository <owner/name>] [--branch <name>] [--head <sha>]
//                             [--terminal <address>] [--session <transcript>] [--entry <id>] [--app-home <dir>]
//   node change-notes.mjs add --kind chapter --worktree <dir> --path <chapter> --body <words>
//                             [--section <slug> [--heading <text>]] [--quote <words>] [the same others]
//   node change-notes.mjs read|sent|resolve --id <id> [--app-home <dir>]
//
// { v, note } on success; exit 1 with the reason on stderr. The app home is --app-home, else
// $HERDR_APP_HOME, else ~/.config/herdr-app. change-notes.js says what a note holds.

import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { noteFrom, noteOf, notesFile, withNote, withResolved, withSent } from "./change-notes.js";
// The lock, the re-read and the rename beside, written for remarks.json; they hold any JSON list.
import { readRemarks as readList, updateRemarks as updateList } from "./remarks-store.mjs";

export const VERSION = 1;
const COMMANDS = {
  add: ["kind", "worktree", "path", "line", "side", "section", "heading", "body", "quote", "repository", "branch", "head", "terminal", "session", "entry"],
  read: ["id"], sent: ["id"], resolve: ["id"],
};

export function argsOf(argv) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(COMMANDS, command ?? "")) throw new Error(`Unknown command: ${command ?? "(none)"}. One of ${Object.keys(COMMANDS).join(", ")}.`);
  const out = { command };
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i].replace(/^--/, "");
    if (!rest[i].startsWith("--") || ![...COMMANDS[command], "app-home"].includes(name)) throw new Error(`${command} takes no ${rest[i]}.`);
    if (rest[i + 1] === undefined) throw new Error(`${rest[i]} needs a value.`);
    out[name] = rest[i + 1];
  }
  if (command !== "add" && !out.id) throw new Error(`${command} takes --id.`);
  if (out.line !== undefined) out.line = Number(out.line);
  return out;
}

export function run(argv, env = process.env, at = Date.now()) {
  const args = argsOf(argv);
  const file = notesFile(args["app-home"] || env.HERDR_APP_HOME || `${homedir()}/.config/herdr-app`);
  if (args.command === "read") return { v: VERSION, note: noteOf(readList(file), args.id) };
  if (args.command === "add") {
    const note = noteFrom(args, `n${randomBytes(6).toString("hex")}`, at);
    updateList(file, (notes) => withNote(notes, note));
    return { v: VERSION, note };
  }
  const change = args.command === "sent" ? withSent : withResolved;
  return { v: VERSION, note: noteOf(updateList(file, (notes) => change(notes, args.id, at)), args.id) };
}

// Run by node itself, through a link too, rather than imported.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  try {
    process.stdout.write(`${JSON.stringify(run(process.argv.slice(2)), null, 2)}\n`);
  } catch (e) {
    // For a session a bug shows its stack, which the plugin's tool-failure hook looks for; a pane shows the message.
    const bug = process.env.CLAUDECODE && ["TypeError", "ReferenceError", "RangeError"].includes(e?.name);
    process.stderr.write(`${bug ? e.stack : e?.message ?? e}\n`);
    process.exitCode = 1;
  }
}
