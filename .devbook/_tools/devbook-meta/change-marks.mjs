// change-marks.mjs — which trace rows a change added or touched, from the diff
// against a base. See `.devbook/architecture/adr/0098-c4-model.md`.
//
//   node .devbook/_tools/devbook-meta/build.mjs --check --results <manifest.json> --base <ref>
//
// The working tree, uncommitted and untracked files included, is compared with
// the merge base of `HEAD` and `<ref>`. A row is `added` when its chapter does
// not exist at the base, `changed` when its text outside the `meta` block
// differs, and `test` when the text is the same but its `tests` links differ or
// a changed line lies inside a test one of them names, one its C# class inherits
// included. A requirement or invariant the base has and the working tree does
// not is listed as removed. No test runner is called: `test-spans.mjs` finds a
// test by the names in its selector.

import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEVBOOK_PREFIX, chapterText, expectedTestLevels, folderKindForPath, parseDocument, resolveType } from "./metadata.mjs";
import { baseNames, hides, mayHold, readTests, readTypes, resolveBase, testTarget } from "./test-spans.mjs";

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
const CSHARP_FILE = /\.cs$/i;

/**
 * Every place a range could stand and describe the same change. Lines added or
 * removed between two that repeat have more than one: a test put above another
 * reads as `[Fact]` to `}`, or as its own name to the next test's `[Fact]`, and
 * git picks one. A test the change touched is touched in all of them.
 */
function placesOf([first, last, room], lines) {
    const places = [[first, last]];
    if (!room) return places;
    for (let [from, to] = [first, last]; from > room[0] && lines[from - 2] === lines[to - 1]; ) places.push([--from, --to]);
    for (let [from, to] = [first, last]; to < Math.min(room[1], lines.length) && lines[to] === lines[from - 1]; ) places.push([++from, ++to]);
    return places;
}

/**
 * One side of a changed file: `touches(target)`, whether the change touched the
 * target's test there, and `typesHolding(name)`, the C# types of a file that
 * holds the word, whose `declares(method)` says which methods the change touched.
 * `ranges` are the lines the change added to the working tree's text, or removed
 * from the base's, as `changedLines` gives them.
 */
function readSide(rel, text, ranges) {
    const lines = text.split("\n");
    const spansOf = readTests(rel, text);
    const places = ranges.map((range) => placesOf(range, lines));
    const holds = ([first, last], [from, to]) => {
        for (let n = Math.max(first, from); n <= Math.min(last, to, lines.length); n++) if (!isFiller(lines[n - 1])) return true;
        return false;
    };
    const isTouched = (span) => places.some((equal) => equal.every((place) => holds(place, span)));
    let types = null;
    return {
        touches: (target) => spansOf(target).some(isTouched),
        typesHolding: (name) => {
            if (!CSHARP_FILE.test(rel) || !text.includes(name)) return [];
            types ??= readTypes(rel, text).map((type) => ({ ...type, declares: (method) => type.declares(method).map((one) => ({ ...one, isTouched: isTouched(one.lines) })) }));
            return types;
        },
    };
}

/**
 * Whether the change touched the test `method` that a class named `names`
 * inherits, on one side: an ancestor's method counts unless a nearer class hides
 * it. The parts of a type are read together, so `typesOf(name)` gives the types
 * of every file that holds the word.
 */
async function touchesInherited(names, method, typesOf) {
    const known = new Set();
    const learn = async (name) => {
        for (const type of await typesOf(name)) known.add(type);
    };
    await learn(names.at(-1));
    const starts = [...known].filter((type) => type.isClass && type.isNamed(names));
    for (const id of new Set(starts.map((type) => type.id))) {
        const visited = new Set();
        // What each class of the chain declares by that name, the nearest first.
        const chain = [];
        let parts = starts.filter((type) => type.id === id);
        while (parts.length && !visited.has(parts[0].id)) {
            visited.add(parts[0].id);
            chain.push(parts.flatMap((type) => type.declares(method)));
            const heirs = parts;
            parts = [];
            for (const heir of heirs) {
                for (const name of baseNames(heir)) await learn(name);
                parts = resolveBase(heir, [...known]).filter((type) => type.isClass);
                if (parts.length) break;
            }
        }
        const isHidden = (far, n) => chain.slice(0, n).some((nearer, k) => nearer.some((near) => hides(near, far, chain.slice(k + 1).flat())));
        if (chain.some((declared, n) => n > 0 && declared.some((far) => far.isTouched && !isHidden(far, n)))) return true;
    }
    return false;
}

/**
 * The marks for a trace's rows and the rule chapters the change removed.
 * `changed` lists the paths that differ from the base; `baseText(path)` and
 * `workText(path)` give a file's text at the base and in the working tree, or
 * null where it does not exist; `changedLines(path)` gives the lines that differ
 * as `{ base, work }`, each a list of `[first, last]` from 1, with `[from, to]`
 * third when the other side has no line for it: the lines around it up to the
 * next difference, which it may shift over; `filesHolding(name)`
 * gives the tracked C# files that hold a word. Returns `{ marks, removed }`: `marks` a Map from
 * a row's chapter to its change value, `removed` `[{ chapter, kind }]`.
 */
export async function markChanges(graph, rows, { changed, baseText, workText, changedLines, filesHolding }) {
    const nodes = new Map(graph.nodes.filter((node) => node.type === "chapter").map((node) => [node.id, node]));
    const derivedOf = graph.trace?.derived ?? new Map();
    const changedSet = new Set(changed);
    const sides = new Map();
    const sidesOf = async (rel) => {
        if (!sides.has(rel)) {
            const lines = await changedLines(rel);
            const [work, base] = [await workText(rel), await baseText(rel)];
            sides.set(rel, { work: work === null ? null : readSide(rel, work, lines.work), base: base === null ? null : readSide(rel, base, lines.base) });
        }
        return sides.get(rel);
    };
    const testFiles = changed.filter((rel) => !rel.startsWith(DEVBOOK_PREFIX));

    const changedTypes = async (side, name) => {
        const types = [];
        for (const rel of testFiles) if (CSHARP_FILE.test(rel)) types.push(...((await sidesOf(rel))[side]?.typesHolding(name) ?? []));
        return types;
    };
    // An unchanged file reads the same on both sides, and nothing in it is touched.
    const unchanged = new Map();
    const holding = new Map();
    const unchangedTypes = async (name) => {
        if (!holding.has(name)) holding.set(name, (await filesHolding(name)).filter((rel) => !changedSet.has(rel) && !rel.startsWith(DEVBOOK_PREFIX)));
        const types = [];
        for (const rel of holding.get(name)) {
            if (!unchanged.has(rel)) unchanged.set(rel, readTypes(rel, (await workText(rel)) ?? ""));
            types.push(...unchanged.get(rel));
        }
        return types;
    };
    /** Whether the change touched the C# test `target` names in a class it is inherited from. */
    const isInheritedHit = async ({ runner, names }) => {
        if (runner !== "dotnet" || names.length < 2) return false;
        const method = names.at(-1);
        for (const side of ["work", "base"]) {
            // Without a changed method of that name no ancestor can hit, so no other file is read.
            if (!(await changedTypes(side, method)).some((type) => type.declares(method).some((one) => one.isTouched))) continue;
            if (await touchesInherited(names.slice(0, -1), method, async (name) => [...(await changedTypes(side, name)), ...(await unchangedTypes(name))])) return true;
        }
        return false;
    };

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
                const { work, base } = await sidesOf(rel);
                if (work?.touches(target) || base?.touches(target)) {
                    hit = true;
                    break;
                }
            }
            if (hit || (await isInheritedHit(target))) {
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
 * untracked included, a rename as its two paths — and readers for both sides,
 * for the lines that differ, and for the files that hold a word.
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
            // The lines a hunk covers on one side. With none, git names the line before it.
            const cover = (first, count) => (count ? [first, first + count - 1] : [first + 1, first]);
            const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map(([, baseFirst, baseCount = "1", workFirst, workCount = "1"]) => ({
                base: cover(Number(baseFirst), Number(baseCount)),
                work: cover(Number(workFirst), Number(workCount)),
            }));
            const isEmpty = ([first, last]) => last < first;
            hunks.forEach((hunk, n) => {
                for (const [side, other] of [["base", "work"], ["work", "base"]]) {
                    if (isEmpty(hunk[side])) continue;
                    const room = [(hunks[n - 1]?.[side][1] ?? 0) + 1, (hunks[n + 1]?.[side][0] ?? Infinity) - 1];
                    lines[side].push(isEmpty(hunk[other]) ? [...hunk[side], room] : hunk[side]);
                }
            });
            return lines;
        },
        filesHolding: async (name) => {
            try {
                return list(["grep", "-l", "-z", "-w", "-F", "--no-color", "--no-full-name", "--no-recurse-submodules", "-e", name, "--", ":(icase)*.cs"]);
            } catch (error) {
                // Git exits 1 when no file holds the word.
                if (error.status === 1) return [];
                throw error;
            }
        },
    };
}
