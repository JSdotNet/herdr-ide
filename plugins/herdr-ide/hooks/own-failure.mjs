// Records a bug in one of this plugin's hooks for report-errors.mjs. A hook calls it last, once its
// answer and exit code are set: it changes neither. A policy hook loads this file only then, and this file the
// recorder, so a broken recorder costs no session a tool call.

import fs from "node:fs";

// `hook` is the file's name in this folder.
export async function recordFailure(hook, error) {
  try {
    const { isEngineError, recordError } = await import("../scripts/error-record.mjs");
    // Any other error is the pipe to Claude Code, gone when the session ends meanwhile.
    if (!isEngineError(error?.name)) return;
    const { version } = JSON.parse(fs.readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8"));
    recordError({ component: `hooks/${hook}`, operation: "answer a tool call", kind: error.name, message: error.message, stack: error.stack, pluginVersion: version });
  } catch {
    // Recording a failure must not become one.
  }
}
