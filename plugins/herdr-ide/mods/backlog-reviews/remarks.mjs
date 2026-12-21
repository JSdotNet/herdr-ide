// remarks.mjs: the Remarks tab's and the Changes tab's way to change a pull request's remarks.json,
// one command a run, one JSON document on stdout. Every change goes through ./remarks-store.mjs, the
// module pr-walkthrough's walkthrough.mjs writes through too, so a remark the session saves at the
// same moment is kept.
//
//   node remarks.mjs decide --repository <owner/name> --number <n> --id <r1> --decision approved|rejected [--app-home <dir>]
//   node remarks.mjs edit   --repository <owner/name> --number <n> --id <r1> --text <words> [--app-home <dir>]
//   node remarks.mjs add    --repository <owner/name> --number <n> --kind <kind> --file <path> --line <n> [--side old|new] [--head <sha>] --text <words> [--app-home <dir>]
//
// { v, remarks } on success; exit 1 with the reason on stderr.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { addOwn, decide, edit, updateRemarks } from "./remarks-store.mjs";
import { reviewFolder } from "./review-session.mjs";
import { sessionKey } from "./review-session.js";

export const VERSION = 1;
const COMMANDS = ["decide", "edit", "add"];
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

export function argsOf(argv) {
  const [command, ...rest] = argv;
  if (!COMMANDS.includes(command)) throw new Error(`Unknown command: ${command ?? "(none)"}`);
  const out = { command };
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i], value = rest[i + 1];
    if (!flag?.startsWith("--") || value === undefined) throw new Error(`Cannot read ${flag}.`);
    out[flag.slice(2)] = value;
  }
  out.number = Number(out.number);
  if (!sessionKey(out.repository, out.number)) throw new Error("--repository and --number name no pull request.");
  if (command !== "add" && !out.id) throw new Error(`${command} takes --id.`);
  if (out.line !== undefined) out.line = Number(out.line);
  return out;
}

// The change a command makes to the remarks as they are in the file.
export function changeOf(args, at = Date.now()) {
  if (args.command === "decide") return (now) => decide(now, args.id, args.decision);
  if (args.command === "edit") return (now) => edit(now, args.id, args.text ?? "", at);
  return (now) => addOwn(now, { head: args.head ?? null, kind: args.kind, file: args.file, line: args.line, side: args.side, text: args.text ?? "" });
}

export function run(argv, env = process.env, home = null) {
  const args = argsOf(argv);
  const appHome = slashed(args["app-home"] ?? env.HERDR_APP_HOME ?? `${home}/.config/herdr-app`);
  const file = `${reviewFolder(appHome, args.repository, args.number)}/remarks.json`;
  return { v: VERSION, remarks: updateRemarks(file, changeOf(args)) };
}

const invoked = process.argv[1] ? slashed(resolve(process.argv[1])).toLowerCase() : "";
if (invoked && slashed(fileURLToPath(import.meta.url)).toLowerCase() === invoked) {
  const os = await import("node:os");
  try {
    process.stdout.write(`${JSON.stringify(run(process.argv.slice(2), process.env, slashed(os.homedir())))}\n`);
  } catch (e) {
    process.stderr.write(`${e?.message ?? e}\n`);
    process.exitCode = 1;
  }
}
