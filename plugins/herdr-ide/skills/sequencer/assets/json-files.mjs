// The files under herdr's app home that the sequencer and the project manager hand each other: read
// whole or not at all, and written so that no reader ever sees half of one.

import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// An expected failure, printed as its message. Anything else is a bug and shows its stack, which the
// plugin's tool-failure hook looks for.
export class Refusal extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// `work`, tried again for a moment when Windows refuses a file that another process has open or replaces.
async function patiently(work) {
  for (let left = 5; ; left--) {
    try {
      return await work();
    } catch (e) {
      if (left === 0 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e;
      await sleep(50);
    }
  }
}

// Null for a file that is not there. One that cannot be read throws.
export const readText = (file) => patiently(() => fs.readFile(file, "utf8")).catch((e) => {
  if (e.code === "ENOENT") return null;
  throw new Refusal(`${file} could not be read: ${e.message}`);
});

// Null for a file that is not there or holds no JSON.
export async function readJson(file) {
  try {
    return JSON.parse((await readText(file)).replace(/^\uFEFF/, ""));
  } catch (e) {
    if (e instanceof Refusal) throw e;
    return null;
  }
}

// Writes `value` whole: a reader never sees half a file. With `once`, an existing file stays as it is.
export async function writeJson(file, value, { once = false } = {}) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`);
  try {
    if (once) {
      await fs.link(temp, file).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
      return;
    }
    await patiently(() => fs.rename(temp, file));
  } finally {
    await fs.rm(temp, { force: true });
  }
}
