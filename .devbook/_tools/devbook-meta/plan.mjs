#!/usr/bin/env node
// plan.mjs — read a plan of work and report what breaks the plan format,
// `devbook.plan@1` per `resources/plan.md` in the devbook plugin.
//
//   node plan.mjs <file>          one line per problem; exit 1 when there is any
//   node plan.mjs <file> --json   the reading, { entries, problems }, as JSON
//
// The reading is tolerant and the report is strict: a token the format does not
// know is skipped without a word, a value it cannot read leaves that field
// unstated and is reported, and the rest of the line is always read.
// `plan.vector.json` pins both, and every reader outside devbook runs it.
//
// Dependency-free ESM against node built-ins, like everything else here.

import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const TYPES = ["plan", "prompt", "task", "test"];
const STATUSES = ["draft", "ready", "in-progress", "done", "archived"];
const PRIORITIES = ["low", "medium", "high", "critical"];
const NAMES = ["id", "after", "repo", "effort", "devbook"];

/** The largest effort every reader can hold: a signed 32-bit whole number. */
const MAX_EFFORT = 2147483647;

const META_LINE = /^(?:\s*`[^`\n]+`)+\s*$/;
const HEADING = /^(#{1,6})[ \t]+(.*)$/;
const CHECK_LINE = /^[ \t]*[-*][ \t]+\[( |x|X)\][ \t]+(.*\S)[ \t]*$/;
const SLUG = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
const TITLE_TAG = /(?<!\S)\+([A-Za-z][\p{L}\p{Mn}\p{Nd}\p{Pc}-]*)/gu;
const READ_FIRST = "Read first:";
const REFERENCE = /`([^`]+)`|(https?:\/\/(?:(?!,https?:\/\/)[^\s`])+)/g;
const BARE_PATH = /^(?:[^\s/]+\/)+[^\s/]+\.\w+(?:#\S*)?\.?$|\.md(?:#\S*)?\.?$/;

const isBlank = (line) => line.trim() === "";
const isFence = (line) => line.trimStart().startsWith("```");
const fold = (word) => word.trim().toLowerCase().replace(/[-_ ]/g, "");
const lookup = (words) => {
    const byFold = new Map(words.map((word) => [fold(word), word]));
    return (word) => byFold.get(fold(word)) ?? null;
};
const typeOf = lookup(TYPES);
const statusOf = lookup(STATUSES);
const priorityOf = lookup(PRIORITIES);
const nameOf = lookup(NAMES);

/** A `name:value` pair, or null. A sigil decides first, so `+a:b` is a tag. */
function named(token) {
    const colon = token.indexOf(":");
    if (colon < 1 || "!*@#+".includes(token[0])) return null;
    return { name: nameOf(token.slice(0, colon)), value: token.slice(colon + 1).trim() };
}

/** Whether a word on its own is a token of this format. */
function isKnown(word) {
    const value = word.slice(1);
    if (word[0] === "!") return statusOf(value) !== null;
    if (word[0] === "*") return priorityOf(value) !== null;
    if (word[0] === "+") return value !== "";
    return Boolean(named(word)?.name ?? typeOf(word) ?? statusOf(word) ?? priorityOf(word));
}

/**
 * Whether one pair of backticks holds several tokens of this format, which no
 * reader can pull apart. What follows an application's own token is its value.
 */
function holdsSeveral(token) {
    const words = token.split(/\s+/);
    if (words.length < 2 || typeOf(token) || statusOf(token.replace(/^!/, "")) || priorityOf(token.replace(/^\*/, "")) || !isKnown(words[0])) return false;
    // A bare word may be part of a name: `repo:The test bench`.
    return words.slice(1).some((word) => isKnown(word) && (!named(words[0]) || /^[!*+]/.test(word) || named(word)));
}

/** A `devbook:` value names a repository path: a folder in it, or a `.md` ending. */
function isDevbookPath(value) {
    const path = value.split("#")[0].trim().replaceAll("\\", "/").replace(/^(?:\.?\/)+/, "");
    return path !== "" && (path.includes("/") || path.toLowerCase().endsWith(".md"));
}

function readMetadata(line, report) {
    const meta = { type: null, status: null, priority: null, tags: [], id: null, after: [], repo: [], effort: null, devbook: [] };
    const stated = new Set();
    const setOnce = (field, value, token, counts = "the last one counts") => {
        if (stated.has(field)) report("token-repeated", `\`${token}\` states ${field} a second time; ${counts}`);
        stated.add(field);
        meta[field] = value;
    };
    const add = (field, value) => {
        if (!meta[field].includes(value)) meta[field].push(value);
    };
    const invalid = (token) => report("value-invalid", `\`${token}\` has no value this format reads`);

    for (const [, quoted] of line.matchAll(/`([^`]+)`/g)) {
        const token = quoted.trim();
        if (token === "") continue;
        const several = holdsSeveral(token);
        if (several) report("tokens-share-backticks", `\`${token}\` holds several tokens; give each its own pair of backticks`);
        const checkSlug = (slug) => {
            if (!several && !SLUG.test(slug)) report("slug-invalid", `\`${token}\` is read as written, but a slug holds letters, digits, ".", "-" and "_" only`);
        };

        const pair = named(token);
        if (pair) {
            const { name, value } = pair;
            if (name === null) continue;
            if (value === "") invalid(token);
            else if (name === "effort") {
                if (/^[0-9]+$/.test(value) && Number(value) <= MAX_EFFORT) setOnce("effort", Number(value), token);
                else invalid(token);
            } else if (name === "id") {
                setOnce("id", value, token);
                checkSlug(value);
            }
            else if (name !== "devbook") add(name, value);
            // A value opening with `#` is no repository path but an application's own address.
            else if (value.startsWith("#")) continue;
            else if (isDevbookPath(value)) add("devbook", value);
            else invalid(token);
            continue;
        }

        const rest = token.slice(1).trim();
        if (token[0] === "!") {
            if (statusOf(rest)) setOnce("status", statusOf(rest), token);
            else invalid(token);
        } else if (token[0] === "*") {
            if (priorityOf(rest)) setOnce("priority", priorityOf(rest), token);
            else invalid(token);
        } else if (token[0] === "+") {
            if (rest === "") invalid(token);
            else {
                add("tags", `+${rest.toLowerCase()}`);
                checkSlug(rest);
            }
        } else if (typeOf(token)) {
            // `plan` names the level, so another type word never takes it away.
            const type = typeOf(token);
            if (type !== meta.type && [type, meta.type].includes("plan")) setOnce("type", "plan", token, "`plan` wins over another type");
            else setOnce("type", type, token);
        } else if (priorityOf(token)) setOnce("priority", priorityOf(token), token);
        else if (statusOf(token)) setOnce("status", statusOf(token), token);
    }
    return meta;
}

/** The line indexes each entry spans: a `# ` heading outside a fence opens the next one. */
function splitEntries(lines, report) {
    const starts = [];
    let fence = null;
    lines.forEach((line, index) => {
        if (isBlank(line)) return;
        const opensFence = isFence(line);
        if (starts.length === 0) starts.push(index);
        else if (!opensFence && fence === null && line.trimStart().startsWith("# ")) starts.push(index);
        if (opensFence) fence = fence === null ? index : null;
    });
    if (fence !== null) report(fence, "fence-open", "a code fence never closes, so everything after it reads as code");
    return starts.map((start, i) => ({ start, end: starts[i + 1] ?? lines.length }));
}

/** The lines from `start` that stand in a code fence, its opening and closing lines included. */
function codeLines(lines, start, end) {
    const code = new Set();
    let inFence = false;
    for (let i = start; i < end; i++) {
        if (inFence || isFence(lines[i])) code.add(i);
        if (isFence(lines[i])) inFence = !inFence;
    }
    return code;
}

/** A heading of up to three `#`, with its `[ ]` or `[x]` taken off the title, or null. */
function headingOf(line) {
    const heading = HEADING.exec(line.trimStart());
    if (!heading || heading[1].length > 3) return null;
    const text = heading[2].trim();
    const box = /^\[( |x|X)\][ \t]+/.exec(text);
    return { level: heading[1].length, title: text.slice(box?.[0].length ?? 0).trim(), ticked: box !== null && box[1] !== " " };
}

/** The `##` and `###` headings and `- [ ]` lines of a body, in document order. */
function readItems(lines, start, end, code, report) {
    const items = [];
    let open = null;
    const close = () => {
        if (!open) return;
        open.item.notes = open.notes.join("\n").replace(/^[\n \t]+|[\n \t]+$/g, "");
        items.push(open.item);
        open = null;
    };

    for (let i = start; i < end; i++) {
        const line = lines[i];
        if (!code.has(i)) {
            const check = CHECK_LINE.exec(line);
            if (check) {
                close();
                items.push({ kind: "check", title: check[2].trim(), done: check[1] !== " " });
                continue;
            }
            const heading = headingOf(line);
            if (heading) {
                close();
                const { level, title, ticked } = heading;
                if (level === 1 || title === "") continue;
                const hasMeta = i + 1 < end && META_LINE.test(lines[i + 1].trim());
                const meta = hasMeta ? readMetadata(lines[i + 1], (code, message) => report(i + 1, code, message)) : null;
                const status = meta?.status ?? (ticked ? "done" : null);
                open = { notes: [], item: { kind: "heading", level, title, done: ticked || status === "done", status, notes: "" } };
                if (hasMeta) i++;
                continue;
            }
        }
        open?.notes.push(line);
    }
    close();
    return items;
}

/** A bare URL as written, without the punctuation of the sentence around it. */
function trimUrl(url) {
    const trimmed = url.replace(/[.,;"'>]+$/, "");
    const closesMore = trimmed.split(")").length > trimmed.split("(").length;
    return trimmed.endsWith(")") && closesMore ? trimUrl(trimmed.slice(0, -1)) : trimmed;
}

/** What the `Read first:` line names, as written and in order. */
function readFirst(lines, start, end, code, isPlan, repos, report) {
    const found = [];
    let seen = false;
    let inItems = false;
    for (let i = start; i < end; i++) {
        if (code.has(i)) continue;
        const line = lines[i].trimStart();
        const heading = headingOf(line);
        if (!isPlan && (CHECK_LINE.test(line) || (heading?.level > 1 && heading.title !== ""))) inItems = true;
        if (!line.startsWith(READ_FIRST)) continue;
        if (seen || inItems) {
            report(i, "read-first", "an entry has one `Read first:` line, before its first sub-item; this one is not read");
            continue;
        }
        seen = true;
        let references = 0;
        const named = line.slice(READ_FIRST.length);
        for (const word of named.replace(REFERENCE, " ").split(/[\s,;()]+/)) {
            if (BARE_PATH.test(word)) report(i, "read-first", `${word} is not read; put a path in backticks`);
        }
        for (const [, quoted, bare] of named.matchAll(REFERENCE)) {
            references++;
            const reference = quoted === undefined ? trimUrl(bare) : quoted.trim();
            if (reference.startsWith("#")) continue;
            const isUrl = /^https?:\/\//.test(reference);
            if (!isUrl && /\s/.test(reference) && !/[/.]/.test(reference)) {
                report(i, "read-first", `\`${reference}\` is neither a path nor a URL`);
                continue;
            }
            if (!isUrl && repos.length > 1 && !/^[^/\s:]+\/[^/\s:]+:/.test(reference)) {
                report(i, "read-first", `\`${reference}\` needs its repository, as owner/name:path, on an entry with several`);
            }
            found.push(reference);
        }
        if (references === 0) report(i, "read-first", "a `Read first:` line names at least one path or URL");
    }
    return found;
}

function readEntry(lines, { start, end }, report) {
    const at = (index) => (code, message) => report(index, code, message);
    const first = lines[start].trim();
    const title = first.startsWith("# ") ? first.slice(2).trim() : first === "#" ? "" : first;
    if (title === "") {
        report(start, "title-missing", "an entry opens with `# ` and its title; one without a title is left out");
        return null;
    }
    if (!first.startsWith("# ")) report(start, "title-unmarked", "the first line of a plan is a `# ` title");

    const skipBlank = (index) => {
        while (index < end && isBlank(lines[index])) index++;
        return index;
    };
    let next = skipBlank(start + 1);
    const hasMeta = next < end && META_LINE.test(lines[next].trim());
    const meta = readMetadata(hasMeta ? lines[next] : "", at(next));
    if (hasMeta) next = skipBlank(next + 1);
    else report(start, "metadata-missing", "the first line under the title is a line of backticked tokens and nothing else");

    const isPlan = meta.type === "plan";
    for (const [, slug] of title.matchAll(TITLE_TAG)) {
        const tag = `+${slug.toLowerCase()}`;
        if (!meta.tags.includes(tag)) meta.tags.push(tag);
    }
    if (hasMeta) {
        if (meta.type === null) report(start, "type-missing", "an entry states its type: plan, prompt, task or test");
        if (meta.tags.length !== 1) report(start, "tag-count", `an entry carries exactly one + plan tag; this one has ${meta.tags.length}`);
        if (!isPlan && meta.id === null) report(start, "id-missing", "a step states an `id:`, which with the tag identifies it across versions");
        for (const field of isPlan ? ["status", "effort"] : []) {
            if (meta[field] !== null) report(start, "plan-entry-field", `a plan entry has no ${field} of its own; it is ignored`);
            meta[field] = null;
        }
    }

    const { type, status, priority, tags, id, after, repo, effort, devbook } = meta;
    const number = /^([0-9]+) - \S/.exec(title);
    if (isPlan && number) report(start, "title-number", "the title of a plan entry carries no number");
    // A fence in the title or the metadata line opens nothing: the body starts outside one.
    const code = codeLines(lines, next, end);
    return {
        line: start + 1,
        level: isPlan ? "plan" : "step",
        title,
        number: number && !isPlan ? Number(number[1]) : null,
        type, status, priority, tags,
        plan: tags.length === 1 ? tags[0] : null,
        id: id ?? (isPlan && tags.length === 1 ? tags[0].slice(1) : null),
        after, waitsOn: [], repo, effort, devbook,
        readFirst: readFirst(lines, next, end, code, isPlan, repo, report),
        body: lines.slice(next, end).join("\n").replace(/\n+$/, ""),
        items: isPlan ? [] : readItems(lines, next, end, code, report),
    };
}

/** Fills `plan` and `waitsOn`, which only the whole document can answer. */
function resolveDocument(entries, report) {
    const steps = entries.filter((entry) => entry.level === "step");
    const plans = entries.filter((entry) => entry.level === "plan");
    const line = (entry) => entry.line - 1;

    const shared = steps[0]?.tags.find((tag) => steps.every((step) => step.tags.includes(tag)));
    for (const step of steps) step.plan = shared ?? step.plan;

    steps.forEach((step, index) => {
        if (step.number !== index + 1) report(line(step), "title-number", `the title of this step opens with \`${index + 1} - \``);
    });

    const claimed = new Set();
    for (const entry of entries) {
        // A set: a plan entry may name its own tag as its id.
        const names = [...new Set([entry.id, entry.level === "plan" && entry.plan?.slice(1)].filter(Boolean))];
        const taken = names.find((name) => claimed.has(`${entry.level} ${name}`));
        if (taken) report(line(entry), "id-duplicate", `another entry already goes by \`${taken}\``);
        for (const name of names) claimed.add(`${entry.level} ${name}`);
    }

    // A plan entry answers to its id, then to its tag, with or without the sigil. One
    // without exactly one tag is no plan, so nothing can wait on it.
    const findStep = (value) => steps.find((step) => step.id === value);
    const tagOf = (value) => `+${value.replace(/^\+/, "").toLowerCase()}`;
    const findPlan = (value) => plans.find((plan) => plan.plan && plan.id === value)
        ?? plans.find((plan) => plan.plan && plan.plan === tagOf(value));
    // A step that names one of those still names the other level.
    const namesPlan = (value) => plans.some((plan) => plan.id === value || plan.tags.includes(tagOf(value)));
    for (const entry of entries) {
        const isStep = entry.level === "step";
        for (const value of entry.after) {
            const target = isStep ? findStep(value) : findPlan(value);
            if (target) {
                const position = entries.indexOf(target);
                if (!entry.waitsOn.includes(position)) entry.waitsOn.push(position);
            } else if (isStep ? namesPlan(value) : findStep(value)) {
                report(line(entry), "after-other-level", `\`after:${value}\` names ${isStep ? "a plan entry" : "a step"}; an entry waits on its own level only`);
            }
        }
    }

    const waitsOnItself = (index) => {
        const reached = new Set(entries[index].waitsOn);
        // A Set takes in what is added while it is walked, so this follows every link once.
        for (const next of reached) entries[next].waitsOn.forEach((further) => reached.add(further));
        return reached.has(index);
    };
    entries.forEach((entry, index) => {
        if (waitsOnItself(index)) report(line(entry), "after-cycle", "this entry waits on itself, directly or through others");
    });
}

/**
 * Reads a plan: `entries` in document order and `problems` by line. An entry's
 * unstated field is null or empty; `waitsOn` holds positions in `entries`.
 */
export function readPlan(text) {
    const lines = text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").split("\n");
    const problems = [];
    const report = (index, code, message) => problems.push({ line: index + 1, code, message });

    const spans = splitEntries(lines, report);
    if (spans.length === 0) report(0, "title-missing", "the document holds no entry");
    const entries = spans.map((span) => readEntry(lines, span, report)).filter(Boolean);
    resolveDocument(entries, report);
    problems.sort((a, b) => a.line - b.line);
    return { entries, problems };
}

const USAGE = `plan.mjs — read a plan of work and report what breaks devbook.plan@1

  node plan.mjs <file>          one line per problem
  node plan.mjs <file> --json   the entries and the problems as JSON

Exits 0 when the plan holds to the format, 1 when it does not or cannot be read.`;

export async function main(argv) {
    const file = argv.find((arg) => !arg.startsWith("-"));
    if (!file || argv.includes("--help")) {
        console.log(USAGE);
        return file || argv.includes("--help") ? 0 : 1;
    }

    let text;
    try {
        text = await readFile(file, "utf8");
    } catch (error) {
        console.error(`Cannot read ${file}: ${error.message}`);
        return 1;
    }

    const reading = readPlan(text);
    if (argv.includes("--json")) console.log(JSON.stringify(reading, null, 2));
    else {
        for (const { line, code, message } of reading.problems) console.log(`${file}:${line} ${code}: ${message}`);
        console.log(`${reading.entries.length} entries, ${reading.problems.length} problem(s)`);
    }
    return reading.problems.length > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = await main(process.argv.slice(2));
}
