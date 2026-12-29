// The window's one usage counter (./usage-counting.js) over herdr's files, which every copy of this mod
// shares: the Tool panes' header looks, the Sources tab turns it on and off.

import { mkdir, readdir, unlink } from "fs/promises";
import { appHome, checking, exec, readTextFile, run, writeTextFile } from "herdr";
import { UsageCounting } from "./usage-counting.js";
import { unexpectedOf } from "./unexpected.js";

const unexpected = unexpectedOf("backlog-area", { appHome, checking, exec, readTextFile });

export const usage = new UsageCounting({
  appHome,
  read: (path) => readTextFile(path),
  write: async (path, text, previous) => {
    await mkdir(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    await writeTextFile(path, text, previous);
  },
  list: readdir,
  remove: unlink,
  failed: (_operation, e) => unexpected("count tool pane", e),
});

// Selects a tab for the header itself, which is no opening by the person.
export function headerSelects(stack, child) {
  usage.headerSelected(child);
  run("layout.select", { stack, child });
}
