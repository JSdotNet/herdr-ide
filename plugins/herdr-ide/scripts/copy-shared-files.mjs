#!/usr/bin/env node
// Copies the files several mods, scripts and skills share. herdr lets a mod import only from its own
// folder, so each of them carries a copy; shared-files.json names the one file to edit and its copies.
//
//   node plugins/herdr-ide/scripts/copy-shared-files.mjs           write every stale or missing copy
//   node plugins/herdr-ide/scripts/copy-shared-files.mjs --check   write nothing, exit 1 when one is stale
//
// An edit made in a copy is overwritten: make it in the original. backlog-theme.js is not listed,
// because theme/generate.mjs writes it into every mod of mods.lock.json.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const readList = (plugin = PLUGIN) => JSON.parse(fs.readFileSync(path.join(plugin, "shared-files.json"), "utf8"));

// A checkout may hold one file with CRLF and its copy with LF; git stores both the same.
const textOf = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

// The copies that differ from their original or are missing, as { original, copy }.
export function staleCopies(plugin = PLUGIN) {
  return readList(plugin).flatMap(({ original, copies }) => {
    const wanted = textOf(path.join(plugin, original));
    return copies
      .filter((copy) => !fs.existsSync(path.join(plugin, copy)) || textOf(path.join(plugin, copy)) !== wanted)
      .map((copy) => ({ original, copy }));
  });
}

export function copyStale(plugin = PLUGIN) {
  const stale = staleCopies(plugin);
  for (const { original, copy } of stale) fs.copyFileSync(path.join(plugin, original), path.join(plugin, copy));
  return stale;
}

function main(args) {
  if (args.some((a) => a !== "--check")) {
    process.stderr.write("usage: copy-shared-files.mjs [--check]\n");
    return 2;
  }
  const check = args.length > 0;
  const stale = check ? staleCopies() : copyStale();
  for (const { original, copy } of stale) process.stdout.write(`${check ? "stale" : "copied"}: ${copy} (from ${original})\n`);
  if (stale.length === 0) process.stdout.write("Every copy is up to date.\n");
  return check && stale.length > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
