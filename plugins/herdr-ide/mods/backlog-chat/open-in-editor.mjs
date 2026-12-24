// Opens a file as text: in VS Code, at a line when one is given, else its folder in the file manager.
// The file is never run. main.js runs this with node (herdr's exec waits for the program it starts,
// and a first VS Code window stays):
//   node open-in-editor.mjs <file> [line]
// open-in-editor.test.mjs holds editorCommand.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The program and its arguments; `verbatim` for a command line Node must not quote. On Windows
// Code.exe itself: code.cmd would put the path through cmd, which reads & and %.
export function editorCommand({ platform, env, isFile }, file, line) {
  const windows = platform === "win32";
  const { join, dirname, isAbsolute } = windows ? path.win32 : path.posix;
  const folders = String(env.PATH ?? env.Path ?? "").split(windows ? ";" : ":").filter(isAbsolute);
  const target = windows ? file.replace(/\//g, "\\") : file;
  const code = windows
    ? [
        ...[env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs"), env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean)
          .map((f) => join(f, "Microsoft VS Code", "Code.exe")),
        ...folders.filter((f) => isFile(join(f, "code.cmd"))).map((f) => join(dirname(f), "Code.exe")),
      ].find(isFile)
    : folders.map((f) => join(f, "code")).find(isFile);
  // VS Code loads a workspace file, its settings and remote included, rather than showing it.
  if (code && !/\.code-workspace[. ]*$/i.test(target)) return { command: code, args: line ? ["--goto", `${target}:${line}`] : [target] };
  if (windows) return { command: join(env.SystemRoot ?? "C:\\Windows", "explorer.exe"), args: [`/select,"${target}"`], verbatim: true };
  return platform === "darwin" ? { command: "open", args: ["-R", target] } : { command: "xdg-open", args: [dirname(target)] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const isFile = (p) => fs.statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;
  // Set in a program VS Code or another Electron app started; Code.exe would start as plain Node.
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
  const { command, args, verbatim } = editorCommand({ platform: process.platform, env, isFile }, process.argv[2], process.argv[3]);
  const child = spawn(command, args, { env, detached: true, stdio: "ignore", windowsVerbatimArguments: Boolean(verbatim) });
  child.on("error", (e) => { console.error(e.message); process.exitCode = 1; });
  child.on("spawn", () => child.unref());
}
