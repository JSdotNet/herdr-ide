// change-marks.mjs — which trace rows a change added or touched, from the diff
// against a base. See `.devbook/architecture/adr/0098-c4-model.md`.
//
//   node .devbook/_tools/devbook-meta/build.mjs --check --results <manifest.json> --base <ref>
//
// The working tree, uncommitted and untracked files included, is compared with
// the merge base of `HEAD` and `<ref>`. A row is `added` when its chapter does
// not exist at the base, `changed` when its text outside the `meta` block
// differs, and `test` when the text is the same but its `tests` links differ or
// a changed line lies inside a test one of them names. A requirement or
// invariant the base has and the working tree does not is listed as removed. No
// test runner is called: `test-spans.mjs` finds a test by the names in its
// selector.

import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEVBOOK_PREFIX, chapterText, expectedTestLevels, folderKindForPath, parseDocument, resolveType } from "./metadata.mjs";
import { mayHold, readTests, testTarget } from "./test-spans.mjs";

export const CHANGE_VALUES = ["added", "changed", "test"];

const asList = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");
const isDevbookMarkdown = (rel) => rel.startsWith(DEVBOOK_PREFIX) && rel.endsWith(".md");

/**
 * The text of the chapter whose heading is on `line`, outside its `meta` block
 * and without any nested chapter that carries a block of its own — so a
 * requirement's `#### Scenario:` cases count as its text, and a requirement
 * edited under a parent chapter does not mark the parent.
 */
export function ownText(markdown, line) {
    const lines = markdown.split(/\r?\n/);
    const { chapters } = parseDocument(markdown);
    const index = chapters.findIndex((entry) => entry.line === line);
    if (index === -1) return null;
    const { level } = chapters[index];
    const endOf = (from, atLevel) => {
        const next = chapters.slice(from + 1).find((entry) => entry.level <= atLevel);
        return next ? next.line - 1 : lines.length;
    };
    const end = endOf(index, level);
    const cut = new Set();
    chapters.forEach((entry, at) => {
        if (at <= index || entry.line > end || !entry.meta) return;
        for (let n = entry.line; n <= Math.min(endOf(at, entry.level), end); n++) cut.add(n);
    });
    const kept = [];
    for (let n = line; n <= end; n++) if (!cut.has(n)) kept.push(lines[n - 1]);
    return chapterText(kept.join("\n"), 1);
}

/** The chapter `slug` names in `markdown` with a `meta` block, the first one as the graph keeps it. */
const chapterAt = (markdown, slug) => parseDocument(markdown).chapters.find((entry) => entry.level > 1 && entry.slug === slug) ?? null;

/** A line that says nothing about which test it belongs to: blank, or closing punctuation. */
const isFiller = (line) => /^[\s{}()[\];,]*$/.test(line);

/**
 * One side of a changed file, as a check whether the change touched a target's
 * test there: `ranges` are the lines it added to the working tree's text, or
 * removed from the base's.
 */
function readSide(rel, text, ranges) {
    const lines = text.split("\n");
    const spansOf = readTests(rel, text);
    const isTouched = ([from, to]) =>
        ranges.some(([first, last]) => {
            for (let n = Math.max(first, from); n <= Math.min(last, to, lines.length); n++) if (!isFiller(lines[n - 1])) return true;
            return false;
        });
    return (target) => spansOf(target).some(isTouched);
}

/**
 * The marks for a trace's rows and the rule chapters the change removed.
 * `changed` lists the paths that differ from the base; `baseText(path)` and
 * `workText(path)` give a file's text at the base and in the working tree, or
 * null where it does not exist; `changedLines(path)` gives the lines that differ
 * as `{ base, work }`, each a list of `[first, last]` from 1. Returns `{ marks, removed }`: `marks` a Map from
 * a row's chapter to its change value, `removed` `[{ chapter, kind }]`.
 */
export async function markChanges(graph, rows, { changed, baseText, workText, changedLines }) {
    const nodes = new Map(graph.nodes.filter((node) => node.type === "chapter").map((node) => [node.id, node]));
    const derivedOf = graph.trace?.derived ?? new Map();
    const changedSet = new Set(changed);
    const sides = new Map();
    const sidesOf = async (rel) => {
        if (!sides.has(rel)) {
            const lines = await changedLines(rel);
            const [work, base] = [await workText(rel), await baseText(rel)];
            sides.set(rel, [...(work === null ? [] : [readSide(rel, work, lines.work)]), ...(base === null ? [] : [readSide(rel, base, lines.base)])]);
        }
        return sides.get(rel);
    };
    const testFiles = changed.filter((rel) => !rel.startsWith(DEVBOOK_PREFIX));

    const marks = new Map();
    for (const row of rows) {
        const node = nodes.get(row.chapter);
        if (!node) continue;
        const tests = asList(node.tests);
        if (changedSet.has(node.path)) {
            const base = await baseText(node.path);
            const before = base === null ? null : chapterAt(base, node.slug);
            if (!before?.meta) {
                marks.set(node.id, "added");
                continue;
            }
            const work = await workText(node.path);
            if (work !== null && ownText(work, node.line) !== ownText(base, before.line)) {
                marks.set(node.id, "changed");
                continue;
            }
            const derived = new Set(derivedOf.get(node.id) ?? []);
            if (!sameSet(tests.filter((entry) => !derived.has(entry)), asList(before.meta.tests))) {
                marks.set(node.id, "test");
                continue;
            }
        }
        for (const entry of tests) {
            const target = testTarget(entry);
            if (!target) continue;
            let hit = false;
            for (const rel of testFiles) {
                if (!mayHold(target, rel)) continue;
                if ((await sidesOf(rel)).some((touches) => touches(target))) {
                    hit = true;
                    break;
                }
            }
            if (hit) {
                marks.set(node.id, "test");
                break;
            }
        }
    }

    const removed = [];
    for (const rel of changed.filter(isDevbookMarkdown).sort()) {
        const base = await baseText(rel);
        if (base === null) continue;
        const folder = folderKindForPath(rel);
        const seen = new Set();
        for (const chapter of parseDocument(base).chapters) {
            if (chapter.level === 1 || seen.has(chapter.slug)) continue;
            seen.add(chapter.slug);
            if (!chapter.meta) continue;
            const kind = resolveType(folder, chapter.meta);
            const id = `${rel}#${chapter.slug}`;
            if (expectedTestLevels(folder, kind) && !nodes.has(id)) removed.push({ chapter: id, kind });
        }
    }
    return { marks, removed };
}

/**
 * The diff against `ref` as `markChanges` reads it: the merge base of `HEAD`
 * and `ref`, every path the working tree changed against it — uncommitted and
 * untracked included, a rename as its two paths — and readers for both sides
 * and for the lines that differ.
 * Throws when git cannot resolve the base.
 */
export function readBase(repoRoot, ref) {
    const git = (args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const commit = git(["merge-base", "HEAD", ref]).trim();
    const list = (args) => git(args).split("\0").filter(Boolean);
    const untracked = new Set(list(["ls-files", "--others", "--exclude-standard", "-z"]));
    const changed = [...new Set([...list(["diff", "--name-only", "--no-renames", "--relative", "-z", commit]), ...untracked])].sort();
    return {
        ref,
        commit,
        changed,
        baseText: async (rel) => {
            try {
                return git(["show", `${commit}:./${rel}`]);
            } catch {
                return null;
            }
        },
        workText: async (rel) => {
            try {
                return await readFile(path.join(repoRoot, rel), "utf8");
            } catch {
                return null;
            }
        },
        changedLines: async (rel) => {
            // git diff against a commit reports no hunk for an untracked file.
            if (untracked.has(rel)) return { base: [[1, Infinity]], work: [[1, Infinity]] };
            const lines = { base: [], work: [] };
            const diff = git(["--literal-pathspecs", "diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "--indent-heuristic", "--unified=0", "--inter-hunk-context=0", commit, "--", rel]);
            for (const [, baseFirst, baseCount = "1", workFirst, workCount = "1"] of diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
                if (Number(baseCount)) lines.base.push([Number(baseFirst), Number(baseFirst) + Number(baseCount) - 1]);
                if (Number(workCount)) lines.work.push([Number(workFirst), Number(workFirst) + Number(workCount) - 1]);
            }
            return lines;
        },
    };
}
