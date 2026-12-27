#!/usr/bin/env node
// Holds every delivered copy to the hash its stamp recorded.
//
//   node delivered.mjs                 check; exit 1 when a copy was edited or is gone
//   node delivered.mjs --hash <path>   print a file's or folder's hash, as a stamp records it
//   node delivered.mjs --root ../other-repo
//
// A rule, its two host wrappers, and a tool under .devbook/_tools/ belong to the
// plugin that installed them. An edit in the repository froze the copy at its
// release, because a reconcile left an edited file alone, so the edit is an error
// here and `init` restores the copy. The stamp's `managed` flag is not read: no
// repository takes one of these over. Procedures, the workflow, the demo template,
// and the AGENTS.md section are the repository's to edit and are never checked.
//
// The hash rules are the reconcile protocol's, under "The stamp". `build.mjs
// --check` runs this. Dependency-free ESM against node built-ins.

import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG = ".devbook/config.json";
const LOCKED = [".agents/rules/", ".claude/rules/", ".github/instructions/", ".devbook/_tools/"];

const lf = (text) => text.replace(/\r\n/g, "\n");

/** Whether a stamped path is a copy no repository edits. */
export const isLocked = (key) => !key.includes("#") && LOCKED.some((prefix) => key.startsWith(prefix));

async function walk(dir, prefix = "") {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const rel = `${prefix}${entry.name}`;
        if (entry.isDirectory()) out.push(...(await walk(path.join(dir, entry.name), `${rel}/`)));
        else if (entry.isFile()) out.push(rel);
    }
    return out;
}

/** The stamp's hash of a file or a folder, or null when nothing is there. */
export async function hashOf(target) {
    const info = await stat(target).catch(() => null);
    if (!info) return null;
    const hash = createHash("sha256");
    if (info.isDirectory()) {
        const files = (await walk(target)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        for (const file of files) hash.update(`${file}\n${lf(await readFile(path.join(target, file), "utf8"))}\n`, "utf8");
    } else {
        hash.update(lf(await readFile(target, "utf8")), "utf8");
    }
    return `sha256:${hash.digest("hex")}`;
}

/** One error per delivered copy, of any component, that is not what its stamp says landed. */
export async function checkDelivered(root) {
    const problems = [];
    let copies = 0;
    const error = (message) => problems.push({ severity: "error", message });
    const text = await readFile(path.join(root, CONFIG), "utf8").catch(() => null);
    if (text === null) return { copies, problems };
    let components;
    try {
        components = JSON.parse(text.replace(/^\uFEFF/, "")).components ?? {};
    } catch (cause) {
        error(`${CONFIG} is not valid JSON, so no delivered copy can be checked (${cause.message})`);
        return { copies, problems };
    }
    for (const [name, component] of Object.entries(components)) {
        for (const [key, entry] of Object.entries(component?.materialized ?? {})) {
            if (!isLocked(key)) continue;
            copies++;
            const hash = await hashOf(path.join(root, key));
            if (hash === entry?.hash) continue;
            error(
                hash === null
                    ? `${key} is stamped in ${CONFIG} and missing; the \`init\` that wrote components.${name} puts it back`
                    : `${key} was edited here, and a plugin owns it; the \`init\` that wrote components.${name} restores it. ` +
                          "Put a rule of this repository's own in its own file under .agents/rules/, and a fix for every repository in the plugin"
            );
        }
    }
    return { copies, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
    const args = process.argv.slice(2);
    const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
    const root = path.resolve(valueOf("--root") ?? process.cwd());
    if (args.includes("--hash")) {
        const target = valueOf("--hash");
        const hash = target ? await hashOf(path.resolve(root, target)) : null;
        if (hash) console.log(hash);
        else console.error(`--hash needs a path that exists: ${target ?? "none given"}`);
        process.exit(hash ? 0 : 2);
    }
    const { copies, problems } = await checkDelivered(root);
    for (const problem of problems) console.log(`[${problem.severity}] ${problem.message}`);
    console.log(`${copies} delivered copies checked, ${problems.length} problem(s).`);
    process.exit(problems.length ? 1 : 0);
}
