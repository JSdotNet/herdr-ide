#!/usr/bin/env node
// Writes the plan file of local ADR 0094 §29 from one plan read:
//   node write-plan-file.mjs @<answer.json> [--tag +<tag>] [--title <title>] [--source backlog]
//   node write-plan-file.mjs -            (the answer on stdin)
// The answer is get_plan_items' answer, or for a run from a plan file the same shape built from
// it with read_item's statuses (plan-file.mjs). Prints { path, tag, entries }; exit 1 on refusal.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { appHomeFrom } from "./agent-settings.mjs";
import { planFileOf, planFilePath } from "./plan-file.mjs";

const RENAME_TRIES = 5;
const RENAME_GAP_MS = 50;

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Replaces `file` whole with `text`: a temp file beside it, then a rename, so a reader sees the
// old file or the new one, never half. A rename Windows refuses while a reader holds the file is
// tried again; the temp file never outlives a failure.
export function writeAtomically(file, text, { fsApi = fs, tries = RENAME_TRIES, gapMs = RENAME_GAP_MS } = {}) {
  fsApi.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}-${Date.now()}.tmp`;
  fsApi.writeFileSync(temp, text, "utf8");
  for (let attempt = 1; ; attempt++) {
    try {
      fsApi.renameSync(temp, file);
      return;
    } catch (error) {
      if (attempt >= tries || !["EPERM", "EACCES", "EBUSY"].includes(error.code)) {
        try { fsApi.unlinkSync(temp); } catch { /* already gone */ }
        throw error;
      }
      pause(gapMs);
    }
  }
}

// Maps `answer` and writes it under `appHome`; answers { path, tag, entries }.
export function writePlanFile(answer, { appHome, fsApi = fs, ...options }) {
  const plan = planFileOf(answer, options);
  const file = planFilePath(appHome, plan.tag);
  writeAtomically(file, `${JSON.stringify(plan, null, 2)}\n`, { fsApi });
  return { path: file, tag: plan.tag, entries: plan.entries.length };
}

export function parseArguments(argv) {
  const options = {};
  let input = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (["--tag", "--title", "--source"].includes(arg)) {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = argv[++i];
    } else if (input === null) input = arg;
    else throw new Error(`unexpected argument ${arg}`);
  }
  if (input !== "-" && !input?.startsWith("@")) throw new Error("give the answer as @<file> or - for stdin");
  return { input, options };
}

function main(argv) {
  try {
    const { input, options } = parseArguments(argv);
    const text = input === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(input.slice(1), "utf8");
    const answer = JSON.parse(text);
    const appHome = appHomeFrom(process.env, os.homedir());
    process.stdout.write(`${JSON.stringify(writePlanFile(answer, { appHome, ...options }))}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`write-plan-file: ${error.message}\n`);
    return 1;
  }
}

// Real paths on both sides, so a run through a junction or link still counts as this module.
const isMain = () => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (process.argv[1] && isMain()) {
  process.exitCode = main(process.argv.slice(2));
}
