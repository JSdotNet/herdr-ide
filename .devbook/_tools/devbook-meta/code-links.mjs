#!/usr/bin/env node
// code-links.mjs — resolve the devbook links a code comment carries.
//
//   node .devbook/_tools/devbook-meta/code-links.mjs [--root <repo>]
//
// build.mjs --check runs the same pass, so CI needs no step of its own; the CLI is
// for running it alone. It writes nothing.
//
// The devbook-code-comments rule has a comment link a concept instead of retelling it,
// by a devbook path with its anchor or a decision record by number, after "See". This
// pass reads the comments of every tracked code file outside .devbook/ and fails on a
// link whose file is gone, whose anchor no heading renders, or whose decision record
// does not exist. Only comments are read: a string literal holding a devbook path is
// data, not a link. Markdown is not code and is not read. An ADR's section name is not
// checked, and an ADR number is checked only where `.devbook/architecture/adr/` exists — a
// repository without it keeps its decisions somewhere this tool cannot know.

import { readFile, readdir, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ARCHITECTURE_PREFIX, parseDocument } from "./metadata.mjs";
import { fileAnchors } from "./graph.mjs";

const ADR_FOLDER = `${ARCHITECTURE_PREFIX}adr`;
const MAX_BYTES = 1024 * 1024;

// Comment syntax per extension. `line` starts a comment to the end of the line;
// `block` pairs open and close; `strings` are the quotes whose contents are skipped,
// so a `//` inside a URL string never opens a comment. `docstrings` are Python's
// triple-quoted strings, which carry its doc comments.
const C_LIKE = { line: ["//"], block: [["/*", "*/"]], strings: ['"', "'", "`"] };
const HASH = { line: ["#"], block: [], strings: ['"', "'"], hashNeedsSpace: true };
const SYNTAX = new Map([
    ...["cs", "ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "java", "kt", "kts", "go", "rs", "swift", "c", "h", "cc", "cpp", "hpp", "scala", "dart", "php", "fs", "fsx", "groovy", "scss", "less"].map((ext) => [ext, C_LIKE]),
    ["css", { line: [], block: [["/*", "*/"]], strings: ['"', "'"] }],
    ...["sh", "bash", "zsh", "rb", "yml", "yaml", "toml", "r", "pl", "tf", "dockerfile"].map((ext) => [ext, HASH]),
    ["ps1", { ...HASH, block: [["<#", "#>"]] }],
    ["psm1", { ...HASH, block: [["<#", "#>"]] }],
    ["py", { ...HASH, docstrings: true }],
    ["sql", { line: ["--"], block: [["/*", "*/"]], strings: ["'"] }],
    ...["html", "htm", "xml", "xaml", "csproj", "props", "targets", "svg", "vue", "svelte"].map((ext) => [ext, { line: [], block: [["<!--", "-->"]], strings: [] }]),
    ...["razor", "cshtml"].map((ext) => [ext, { line: [], block: [["@*", "*@"], ["<!--", "-->"]], strings: [] }]),
]);

/** The comment syntax for a path, or null when the file is not code this pass reads. */
export function syntaxFor(relPath) {
    const base = path.posix.basename(relPath).toLowerCase();
    if (base === "dockerfile") return SYNTAX.get("dockerfile");
    const ext = base.includes(".") ? base.slice(base.lastIndexOf(".") + 1) : "";
    return SYNTAX.get(ext) ?? null;
}

/**
 * Every comment in `source`, as `{ line, text }` with `line` the 1-based line the
 * comment opens on. A scanner, not a parser: it skips string literals so a quote
 * never opens a comment, and that is all the language it knows.
 */
export function extractComments(source, syntax) {
    const comments = [];
    let i = 0;
    let line = 1;
    const at = (token) => source.startsWith(token, i);
    const advance = (to) => {
        for (; i < to; i++) if (source[i] === "\n") line++;
    };
    while (i < source.length) {
        if (syntax.docstrings && (at('"""') || at("'''"))) {
            const quote = source.slice(i, i + 3);
            const end = source.indexOf(quote, i + 3);
            const stop = end === -1 ? source.length : end + 3;
            comments.push({ line, text: source.slice(i + 3, end === -1 ? source.length : end) });
            advance(stop);
            continue;
        }
        const block = syntax.block.find(([open]) => at(open));
        if (block) {
            const end = source.indexOf(block[1], i + block[0].length);
            const stop = end === -1 ? source.length : end + block[1].length;
            comments.push({ line, text: source.slice(i + block[0].length, end === -1 ? source.length : end) });
            advance(stop);
            continue;
        }
        const lineToken = syntax.line.find((token) => at(token));
        if (lineToken && (!syntax.hashNeedsSpace || i === 0 || /\s/.test(source[i - 1]))) {
            const end = source.indexOf("\n", i);
            const stop = end === -1 ? source.length : end;
            const text = source.slice(i + lineToken.length, stop);
            // A run of line comments on consecutive lines is one comment, so a "See"
            // wrapped onto the next line still reaches its link.
            const previous = comments.at(-1);
            if (previous?.lineRun && previous.endLine === line - 1) {
                previous.text += `\n${text}`;
                previous.endLine = line;
            } else comments.push({ line, text, lineRun: true, endLine: line });
            i = stop;
            continue;
        }
        const quote = syntax.strings.find((q) => source[i] === q);
        if (quote) {
            let j = i + 1;
            while (j < source.length && source[j] !== quote) {
                if (source[j] === "\\") j++;
                else if (source[j] === "\n" && quote !== "`") break;
                j++;
            }
            advance(Math.min(j + 1, source.length));
            continue;
        }
        advance(i + 1);
    }
    return comments;
}

const PATH_LINK = /(?<![\p{L}\p{N}_-])(\.devbook\/[\p{L}\p{N}_./-]+?\.md)(?:#([\p{L}\p{N}_-]+))?(?![\p{L}\p{N}_/-])/gu;
const ADR_LINK = /\bADR[ -]?(\d{1,4})\b/g;
// A link is what the rule prescribes: introduced by "See" — `See`, `see also`, JSDoc's
// `@see`, an XML doc's `<see href=…>` or `<seealso href=…>` — and running to the end of
// its sentence or a blank line. A path mentioned anywhere else is data the code handles,
// as in a migration describing the file it moves, and is not read.
const SEE = /(?:@|<|\b)see(?:also)?\b/gi;
const CLAUSE_END = /\.(?=\s|$)|\n[\s*#/-]*\n/;

/** The devbook links in one comment's text: `{ kind: "path", target, file, anchor }` or `{ kind: "adr", target, number }`. */
export function commentLinks(text) {
    const links = [];
    for (const see of text.matchAll(SEE)) {
        const start = see.index + see[0].length;
        const rest = text.slice(start);
        const end = CLAUSE_END.exec(rest);
        const clause = end ? rest.slice(0, end.index) : rest;
        for (const match of clause.matchAll(PATH_LINK)) {
            links.push({ kind: "path", target: match[0], file: match[1], anchor: match[2] ?? null, offset: start + match.index });
        }
        for (const match of clause.matchAll(ADR_LINK)) {
            links.push({ kind: "adr", target: match[0], number: Number(match[1]), offset: start + match.index });
        }
    }
    const seen = new Set();
    return links
        .sort((a, b) => a.offset - b.offset)
        .filter((link) => !seen.has(link.offset) && seen.add(link.offset));
}

const execFileAsync = promisify(execFile);
const SKIP_DIRS = new Set([".git", "node_modules", "bin", "obj", "dist", "build", "out", "coverage", ".devbook"]);

/** Tracked files when the root is a git checkout, else a walk that skips build output. */
async function listFiles(repoRoot) {
    try {
        const { stdout } = await execFileAsync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
            cwd: repoRoot,
            maxBuffer: 64 * 1024 * 1024,
        });
        const top = (await execFileAsync("git", ["rev-parse", "--show-toplevel"], { cwd: repoRoot })).stdout.trim();
        if (path.resolve(top) === path.resolve(repoRoot)) return stdout.split("\0").filter(Boolean);
    } catch {
        // Not a git checkout, or no git: walk the tree.
    }
    const files = [];
    async function walk(dir) {
        for (const entry of await readdir(path.join(repoRoot, dir), { withFileTypes: true })) {
            const rel = dir ? `${dir}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (!SKIP_DIRS.has(entry.name)) await walk(rel);
            } else if (entry.isFile()) files.push(rel);
        }
    }
    await walk("");
    return files;
}

async function readText(absolutePath) {
    try {
        if ((await stat(absolutePath)).size > MAX_BYTES) return null;
        return await readFile(absolutePath, "utf8");
    } catch {
        return null;
    }
}

/**
 * Every dead devbook link in a code comment, as `{ links, problems }`: how many links
 * were read, and each dead one as `{ severity, path, message }`. Every one is an
 * error: unlike a chapter, which may link ahead to one not written yet, a comment
 * links a concept the devbook already holds.
 */
export async function checkCodeLinks(repoRoot) {
    const problems = [];
    let links = 0;
    const anchorsOf = new Map();
    const anchors = async (relPath) => {
        if (!anchorsOf.has(relPath)) {
            const markdown = await readText(path.join(repoRoot, relPath));
            anchorsOf.set(relPath, markdown == null ? null : fileAnchors(parseDocument(markdown).chapters));
        }
        return anchorsOf.get(relPath);
    };
    let adrNumbers = null;
    try {
        adrNumbers = new Set(
            (await readdir(path.join(repoRoot, ADR_FOLDER)))
                .map((name) => /^(\d+)-.*\.md$/.exec(name))
                .filter(Boolean)
                .map((match) => Number(match[1]))
        );
    } catch {
        // No decision records under .devbook/: ADR numbers are not this tool's to resolve.
    }

    const files = (await listFiles(repoRoot))
        .map((f) => f.replace(/\\/g, "/"))
        .filter((f) => !f.startsWith(".devbook/") && syntaxFor(f))
        .sort();
    for (const relPath of files) {
        const source = await readText(path.join(repoRoot, relPath));
        if (source == null || source.includes("\0")) continue;
        for (const comment of extractComments(source, syntaxFor(relPath))) {
            for (const link of commentLinks(comment.text)) {
                links++;
                const line = comment.line + (comment.text.slice(0, link.offset).match(/\n/g)?.length ?? 0);
                const at = `${relPath}:${line}`;
                if (link.kind === "adr") {
                    if (adrNumbers && !adrNumbers.has(link.number)) {
                        problems.push({
                            severity: "error",
                            path: relPath,
                            message: `${at} cites "${link.target}", but no decision record numbered ${link.number} exists under ${ADR_FOLDER}/.`,
                        });
                    }
                    continue;
                }
                const rendered = await anchors(link.file);
                if (!rendered) {
                    problems.push({
                        severity: "error",
                        path: relPath,
                        message: `${at} links to "${link.target}", but ${link.file} does not exist — link the chapter's current path.`,
                    });
                } else if (link.anchor && !rendered.has(link.anchor) && !rendered.has(link.anchor.toLowerCase())) {
                    problems.push({
                        severity: "error",
                        path: relPath,
                        message: `${at} links to "${link.target}", but no heading in ${link.file} renders the anchor "#${link.anchor}".`,
                    });
                }
            }
        }
    }
    return { links, problems };
}

export async function main(argv = process.argv.slice(2)) {
    const index = argv.indexOf("--root");
    const root = path.resolve(index !== -1 ? argv[index + 1] : process.cwd());
    const { links, problems } = await checkCodeLinks(root);
    for (const problem of problems) console.log(`  [${problem.severity}] ${problem.message}`);
    const errors = problems.filter((p) => p.severity === "error").length;
    console.log(`checked ${links} devbook link(s) in code comments, ${errors} dead.`);
    return errors ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = await main();
