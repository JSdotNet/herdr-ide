// select.mjs — the decisions, chapters, and journeys a task names, small enough
// to read.
//
// `--print` emits the whole graph, which is megabytes on a real corpus. This
// answers the question a session asks of it: which decisions already bind these
// paths or terms, which chapters name them, what is each about, and what does
// each link to directly. It draws no conclusion a reader would want recorded, so
// it is written to no artifact.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { chapterLede } from "./graph.mjs";
import { HISTORY_FOLDER, decisionFileKind, parseDocument } from "./metadata.mjs";

/** Bytes of output, matches first: what one tool answer can carry comfortably. */
export const SELECT_BUDGET = 16_000;
const LEDE_LENGTH = 140;
const LINKS_SHOWN = 8;
const CHOICE_LENGTH = 200;
// The least of a list item that still says something, however many share the choice.
const ITEM_LENGTH = 40;
// A wholly bold paragraph of more words than this is a sentence, not a label.
const LABEL_WORDS = 4;
const MATCHED_LENGTH = 300;

// How near a record's element is to the one that owns an impacted path. A record
// no path leads to shares the last rank, where a link still counts for something.
const DIRECT = 0;
const TOUCHES = 1;
const NEARBY = 2;
const NEARBY_SCORE = 1;

const REFERENCE_FIELDS = ["related", "depends-on", "feature-flag", "setting"];
const asList = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);
const isPath = (term) => term.includes("/");
const isAddress = (term) => term.includes("#") || term.startsWith("scenario:");

/** Terms split on commas, trimmed, slashes normalized, duplicates dropped. */
export function parseTerms(values) {
    const terms = values
        .flatMap((value) => value.split(","))
        .map((term) => term.trim().replaceAll("\\", "/").replace(/^\.\//, "").replace(/(?<=.)\/+$/, ""))
        .filter(Boolean);
    return [...new Set(terms)];
}

/**
 * How strongly one chapter names one term: its address most, then its heading,
 * then its text, a little more for each repeat. 0 when it does not.
 */
function strength(term, { id, file, label, text }) {
    const needle = term.toLowerCase();
    if (id.toLowerCase() === needle) return 20;
    if (file.toLowerCase() === needle) return 10;
    const repeats = text.split(needle).length - 1;
    if (!repeats) return 0;
    const heading = isPath(term) ? "" : label.toLowerCase();
    const base = heading === needle ? 8 : heading.includes(needle) ? 4 : 1;
    return base + Math.log2(repeats);
}

/** A phrase no chapter holds as written: how strongly one names all of its words. */
function wordStrength(term, chapter) {
    const each = term.split(/\s+/).map((word) => strength(word, chapter));
    return each.includes(0) ? 0 : each.reduce((total, value) => total + value, 0) / each.length;
}

/** The folders above a path, nearest first, down to two segments: one alone names half a repository. */
function parentFolders(term) {
    const segments = term.split("/");
    const parents = [];
    for (let length = segments.length - 1; length >= 2; length--) parents.push(segments.slice(0, length).join("/"));
    return parents;
}

/**
 * The decision records by path: every document under `adr/`, subfolders
 * included, but the ones that introduce a set and the histories.
 */
async function decisionRecords(repoRoot, nodes) {
    const records = new Map();
    for (const node of nodes) {
        if (node.type !== "file" || !decisionFileKind(node.path)) continue;
        const raw = await readFile(path.join(repoRoot, node.path), "utf8");
        const { fileMeta, chapters } = parseDocument(raw);
        if (decisionFileKind(node.path, fileMeta) !== "record") continue;
        // The entry prints the number itself, so a title that repeats it drops it.
        const title = node.label.replace(/^ADR[\s-]*\d+\s*[:.–—-]\s*/i, "");
        records.set(node.path, { path: node.path, number: node.number, title, choice: standingChoice(raw.split(/\r?\n/), chapters) ?? title });
    }
    return records;
}

/** The lines with every table row and image blanked, so a paragraph search steps over them. */
function proseLines(lines) {
    const kept = lines.map((line) => (/^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line) ? "" : line));
    for (let i = 1; i < lines.length; i++) {
        const rule = /^[\s>|:-]+$/.test(lines[i]) && lines[i].includes("|") && lines[i].includes("-");
        if (!rule || !lines[i - 1].includes("|")) continue;
        kept[i - 1] = "";
        for (; i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|`{3,}|~{3,})/.test(lines[i]); i++) kept[i] = "";
    }
    return kept;
}

/**
 * Whether a section's first block, after its `meta` block, is prose: no fence,
 * table, image, or heading, and no line ending in a colon that introduces one.
 */
function opensWithProse(lines, prose, headingLine) {
    const nextBlock = (from) => lines.findIndex((line, index) => index >= from && line.trim());
    let at = nextBlock(headingLine);
    if (/^`{3,}meta\s*$/.test(lines[at] ?? "")) at = nextBlock(lines.findIndex((line, index) => index > at && /^`{3,}\s*$/.test(line)) + 1);
    const illustrates = (index) => prose[index] === "" || /^\s*(`{3,}|~{3,})/.test(lines[index]);
    if (at < 0 || illustrates(at) || /^#{1,6}\s/.test(lines[at])) return false;
    let end = at;
    while (end + 1 < lines.length && lines[end + 1].trim() && !illustrates(end + 1)) end++;
    const next = nextBlock(end + 1);
    return !(lines[end].trimEnd().endsWith(":") && next >= 0 && illustrates(next));
}

/** The items of the list that starts at `from`, each on one line without its marker; none when another block does. */
function listItems(lines, from) {
    const items = [];
    let afterBlank = false;
    let fence = null;
    for (const line of lines.slice(from)) {
        // An unindented line ends the item, and with it a fence nobody closed.
        if (fence && /^\S/.test(line)) fence = null;
        if (fence) {
            const mark = /^\s*(`{3,}|~{3,})\s*$/.exec(line)?.[1];
            if (mark?.startsWith(fence)) fence = null;
            continue;
        }
        const opened = items.length ? /^\s+(`{3,}(?!.*`)|~{3,})/.exec(line) : null;
        if (opened) {
            fence = opened[1];
            // What follows the fence explains the item, as after a blank line.
            afterBlank = true;
            continue;
        }
        const item = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
        if (item) items.push(item[1].trim());
        else if (line.trim()) {
            if (!items.length || /^\s*(#{1,6}\s|`{3,}|~{3,})/.test(line) || (afterBlank && !/^\s/.test(line))) break;
            // An item's later paragraphs explain it, so they are skipped to the next marker.
            if (afterBlank) continue;
            items[items.length - 1] += ` ${line.trim()}`;
        }
        afterBlank = !line.trim();
    }
    return items;
}

/**
 * A section's first paragraph, with the items of the list after it when it only
 * introduces them: it ends in a colon, or is no more than a bold label.
 */
function withItsList(first, lines, prose, headingLine) {
    const label = /^\*\*([^*]+)\*\*[.:]?$/.exec(first)?.[1];
    if (!/:(\*\*)?$/.test(first) && !(label && label.trim().split(/\s+/).length <= LABEL_WORDS)) return first;
    const opens = (line) => line.trim() && first.startsWith(line.replace(/^\s*>\s?/, "").trim().replace(/\s+/g, " "));
    let next = prose.findIndex((line, index) => index >= headingLine && opens(line));
    while (prose[next]?.trim()) next++;
    while (next < lines.length && !lines[next].trim()) next++;
    const items = listItems(lines, next).map((item) => item.replace(/[.;:,]$/, ""));
    if (!items.length) return first;
    const whole = `${first} ${items.join("; ")}`;
    if (whole.length <= CHOICE_LENGTH) return whole;
    // An equal share each, so the first items do not use up the length.
    const share = Math.floor((CHOICE_LENGTH - first.length + 1) / items.length) - 2;
    return `${first} ${items.map((item) => shorten(item, Math.max(share, ITEM_LENGTH))).join("; ")}`;
}

/**
 * What a record decided, in its own words: the prose that opens its
 * `## Decision`, else that section's direct headings, else its first prose, else
 * the text under the title. A table or diagram that opens the section only
 * illustrates the choice, and so does its caption. Prose that only introduces a
 * list brings its items along. Null when it has none of them.
 */
function standingChoice(lines, headings) {
    const prose = proseLines(lines);
    const at = headings.findIndex(({ level, text }) => level === 2 && /^decision$/i.test(text));
    if (at >= 0) {
        const lede = chapterLede(prose, headings[at].line);
        const first = lede && withItsList(lede, lines, prose, headings[at].line);
        if (first && opensWithProse(lines, prose, headings[at].line)) return first;
        const rest = headings.slice(at + 1);
        const end = rest.findIndex(({ level }) => level <= 2);
        const parts = rest.slice(0, end < 0 ? rest.length : end).filter(({ level }) => level === 3);
        if (parts.length) return parts.map(({ text }) => text.replace(/^(\d+(\.\d+)+|\d+[.)])\s+/, "")).join("; ");
        if (first) return first;
    }
    const title = headings.find(({ level }) => level === 1);
    return title ? chapterLede(prose, title.line) : null;
}

/**
 * The chapters and C4 elements whose `code` holds a path, by the longest folder
 * that does, matched on whole segments: a building block's, a context's, or an
 * element's own.
 */
function codeOwners({ nodes, elementCode }, term) {
    const target = term.toLowerCase();
    let owners = [];
    let longest = 0;
    const chapters = nodes.filter(({ type }) => type === "file").map(({ id, code }) => [id, asList(code)]);
    for (const [id, folders] of [...chapters, ...elementCode]) {
        for (const entry of folders) {
            const folder = String(entry).replaceAll("\\", "/").replace(/\/+$/, "");
            if (!`${target}/`.startsWith(`${folder.toLowerCase()}/`) || folder.length < longest) continue;
            if (folder.length > longest) owners = [];
            longest = folder.length;
            owners.push({ id, folder });
        }
    }
    return owners;
}

/**
 * The records an impacted path leads to through the C4 model, each with the term
 * and how near its element is: the one that names the path's folder, or the ones
 * the chapter naming it links. Walks the graph's edges, not the identifiers: a
 * workspace may declare flat ones, which say nothing about what holds what.
 */
function linkedRecords(graph, terms, records) {
    const { nodes, edges, elementCode } = graph;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const parents = new Map(edges.filter(({ type, source }) => type === "contains" && byId.get(source)?.type === "element").map(({ source, target }) => [target, source]));
    const holds = (outer, inner) => {
        for (let id = parents.get(inner); id; id = parents.get(id)) if (id === outer) return true;
        return false;
    };
    const name = (id) => byId.get(id).element;
    const elementsOf = (id) => (elementCode.has(id) ? [id] : edges.filter(({ type, source }) => type === "c4" && source === id).map(({ target }) => target));
    const claims = edges.filter(({ type, source }) => (type === "c4" || type === "c4-touches") && records.has(byId.get(source).path));

    const links = [];
    for (const term of terms) {
        if (!isPath(term) || isAddress(term)) continue;
        for (const { id, folder } of codeOwners(graph, term)) {
            for (const owned of elementsOf(id)) {
                for (const { type, source, target } of claims) {
                    const record = byId.get(source).path;
                    const link = (rank, how) => links.push({ record, term, rank, reason: `${type} ${name(target)}${how}, from ${folder}` });
                    if (target === owned) link(type === "c4" ? DIRECT : TOUCHES, "");
                    else if (holds(target, owned)) link(NEARBY, `, which holds ${name(owned)}`);
                    else if (holds(owned, target)) link(NEARBY, `, inside ${name(owned)}`);
                }
            }
        }
    }
    return links;
}

/**
 * Each addressable chapter's own text. A heading without a block belongs to the
 * nearest chapter above its level, else to the file, never to a sibling.
 */
async function chapterTexts(repoRoot, nodes) {
    const byFile = new Map();
    for (const node of nodes) {
        if (node.type !== "file" && node.type !== "chapter") continue;
        byFile.set(node.path, [...(byFile.get(node.path) ?? []), node]);
    }
    const chapters = [];
    for (const [file, holders] of byFile) {
        const lines = (await readFile(path.join(repoRoot, file), "utf8")).split(/\r?\n/);
        holders.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
        const texts = new Map(holders.map((node) => [node, []]));
        const byLine = new Map(holders.filter((node) => node.type === "chapter").map((node) => [node.line, node]));
        const open = [{ node: holders.find((node) => node.type === "file") ?? holders[0], level: 1 }];
        let fence = null;
        lines.forEach((line, index) => {
            const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
            if (mark && !fence) fence = mark;
            else if (mark && mark.startsWith(fence)) fence = null;
            const level = fence || mark ? 0 : (/^(#{1,6})\s/.exec(line)?.[1].length ?? 0);
            if (level) {
                while (open.length > 1 && open.at(-1).level >= level) open.pop();
                const node = byLine.get(index + 1);
                if (node) open.push({ node, level });
            }
            texts.get(open.at(-1).node).push(line);
        });
        for (const [node, own] of texts) chapters.push({ node, id: node.id, file, label: node.label, text: own.join("\n").toLowerCase() });
    }
    return chapters;
}

/**
 * What names the terms, scored: add one term at a time, and read `hits` by key.
 * A term few of them name says more about the task than one most of them do.
 */
function tally(size) {
    const hits = new Map();
    const add = (found, named) => {
        const rarity = Math.log2(1 + size / (found.length || 1));
        for (const { key, reached } of found) {
            const hit = hits.get(key) ?? { score: 0, terms: [] };
            hit.score += reached * rarity;
            hit.terms.push(named);
            hits.set(key, hit);
        }
        return found.length > 0;
    };
    return { hits, add };
}

/** Every record a term names or an impacted path leads to: nearest link first, then the text. */
function rankDecisions(records, hits, links) {
    const nearest = new Map();
    for (const link of links) if (link.rank < (nearest.get(link.record)?.rank ?? Infinity)) nearest.set(link.record, link);
    return [...records.values()]
        .filter((record) => hits.has(record.path) || nearest.has(record.path))
        .map((record) => {
            const { score, terms } = hits.get(record.path) ?? { score: 0, terms: [] };
            const link = nearest.get(record.path);
            return {
                record,
                rank: link?.rank ?? NEARBY,
                score: score + (link?.rank === NEARBY ? NEARBY_SCORE : 0),
                matched: link ? [link.reason, ...terms] : terms,
            };
        })
        .sort((a, b) => a.rank - b.rank || b.score - a.score || a.record.path.localeCompare(b.record.path));
}

/**
 * Every decision that binds the terms and every other chapter that names one,
 * best match first. `scope` limits the chapters: a decision binds whatever
 * folder the task is about. A decision's history says what no longer holds, so
 * it is left out unless `scope` names its folder.
 */
export async function selectChapters(repoRoot, graph, terms, scope = null) {
    const inScope = (file) =>
        file.startsWith(HISTORY_FOLDER) ? HISTORY_FOLDER === `${scope}/` : !scope || file.startsWith(`${scope}/`);
    const records = await decisionRecords(repoRoot, graph.nodes);
    const texts = await chapterTexts(repoRoot, graph.nodes);
    const chapters = new Map(texts.filter(({ file }) => !records.has(file) && inScope(file)).map((chapter) => [chapter.id, chapter]));
    const sections = texts.filter(({ file }) => records.has(file));
    const named = tally(chapters.size);
    const decided = tally(records.size);
    const unmatched = [];

    const collect = (term, measure, label = term) => {
        const inChapters = [...chapters].map(([key, chapter]) => ({ key, reached: measure(chapter) }));
        // A record counts by its best section, so a long one does not win on length.
        const best = new Map();
        for (const section of sections) best.set(section.file, Math.max(best.get(section.file) ?? 0, measure(section)));
        const inRecords = [...best].map(([key, reached]) => ({ key, reached }));
        const reachedOnly = (found) => found.filter(({ reached }) => reached);
        const byChapter = named.add(reachedOnly(inChapters), label);
        const byRecord = decided.add(reachedOnly(inRecords), label);
        return byChapter || byRecord;
    };
    for (const term of terms) {
        if (collect(term, (chapter) => strength(term, chapter))) continue;
        if (isPath(term) && !isAddress(term)) {
            // A chapter names a folder more often than each file in it.
            if (parentFolders(term).some((folder) => collect(term, (chapter) => strength(folder, chapter) / 2, `${folder} (above ${term})`))) continue;
        } else if (/\s/.test(term) && collect(term, (chapter) => wordStrength(term, chapter) / 2, `${term} (its words)`)) continue;
        unmatched.push(term);
    }

    const matches = [...named.hits]
        .map(([id, hit]) => ({ chapter: chapters.get(id), ...hit }))
        .sort((a, b) => b.score - a.score || a.chapter.id.localeCompare(b.chapter.id));
    const links = linkedRecords(graph, terms, records);
    const decisions = rankDecisions(records, decided.hits, links);
    const linked = new Set(links.map(({ term }) => term));

    return { terms, decisions, matches, unmatched: unmatched.filter((term) => !linked.has(term)) };
}

/**
 * The journeys a selection references: named outright by address, part, or
 * label, or proving a selected requirement. Sharing a word with a term is no
 * reference.
 */
export function journeysFor(graph, terms, selected) {
    const named = new Set(terms.map((term) => term.toLowerCase()));
    const names = (address) => named.has(address.toLowerCase());
    const journeys = [];
    for (const journey of graph.scenarios ?? []) {
        const file = journey.path.split("/").slice(2).join("/");
        const reasons = new Set();
        const parts = new Set();
        if (names(journey.id)) reasons.add("the terms");
        for (const part of journey.parts) {
            if (names(part.id)) {
                reasons.add("the terms");
                parts.add(part.anchor);
            }
            for (const { requirement } of part.provedBy) {
                if (!selected.has(requirement)) continue;
                reasons.add(requirement);
                parts.add(part.anchor);
            }
        }
        for (const { label, part } of journey.labels) {
            if (!names(`scenario:${file}#${label}`)) continue;
            reasons.add("the terms");
            parts.add(part);
        }
        if (reasons.size) journeys.push({ journey, parts: [...parts], reasons: [...reasons] });
    }
    return journeys;
}

function shorten(text, length) {
    return text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`;
}

function linkLine(field, refs) {
    const shown = refs.slice(0, LINKS_SHOWN).join(", ");
    return `  ${field}: ${shown}${refs.length > LINKS_SHOWN ? `, … ${refs.length - LINKS_SHOWN} more in its block` : ""}`;
}

function decisionEntry({ record: { number, title, choice, path: file }, matched }) {
    return [
        number === undefined ? title : `${String(number).padStart(4, "0")} ${title}`,
        `  choice: ${shorten(choice, CHOICE_LENGTH)}`,
        `  path: ${file}`,
        `  matched: ${shorten(matched.join("; "), MATCHED_LENGTH)}`,
    ].join("\n");
}

/** The answer as text: one entry per decision and per chapter, cut at the budget with the rest counted. */
export function renderSelection({ terms, decisions, matches, unmatched }, graph, budget = SELECT_BUDGET) {
    const chapterEntries = matches.map(({ chapter, terms: named }) => {
        const { node, id, label } = chapter;
        const lede = graph.ledes.get(id) ?? (node.type === "file" ? label : "");
        const lines = [`${id} [${node.kind ?? node.type}]${lede ? ` ${shorten(lede, LEDE_LENGTH)}` : ""}`];
        lines.push(`  names: ${named.join(", ")}`);
        for (const field of REFERENCE_FIELDS) {
            const refs = asList(node[field]);
            if (refs.length) lines.push(linkLine(field, refs));
        }
        return lines.join("\n");
    });

    let spent = 0;
    const take = (entries, limit) => {
        const kept = [];
        for (const entry of entries) {
            const size = Buffer.byteLength(entry) + 1;
            if (spent + size > limit) break;
            spent += size;
            kept.push(entry);
        }
        return kept;
    };
    // Decisions get the first quarter and leave what they do not use to the
    // chapters. The last quarter is kept for the journeys of the chapters shown.
    const shownDecisions = take(decisions.map(decisionEntry), budget * 0.25);
    const shownChapters = take(chapterEntries, budget * 0.75);
    const selected = new Set(matches.slice(0, shownChapters.length).map(({ chapter }) => chapter.id));
    const journeys = journeysFor(graph, terms, selected).map(({ journey, parts, reasons }) =>
        [
            `${journey.id} [journey] profile: ${journey.setup?.profile ?? "default"}`,
            `  parts referenced: ${parts.join(", ") || "none"} (of ${journey.parts.length})`,
            linkLine("brought in by", reasons),
        ].join("\n")
    );
    const shownJourneys = take(journeys, budget);

    const count = (shown, all, what, how = "narrow the terms or add --scope") =>
        `${all} ${what}${shown < all ? `, ${shown} shown: ${how} for the other ${all - shown}` : ""}`;
    const out = [`decisions: ${count(shownDecisions.length, decisions.length, "records", "narrow the terms")}`, ...shownDecisions];
    out.push("", `selected: ${count(shownChapters.length, matches.length, "chapters")}`, ...shownChapters);
    out.push("", `journeys: ${count(shownJourneys.length, journeys.length, "journeys named by the terms or the chapters shown")}`, ...shownJourneys);
    const unnamed = unmatched.filter((term) => !journeysFor(graph, [term], new Set()).length);
    if (unnamed.length) out.push("", `no chapter names: ${shorten(unnamed.join(", "), 1000)}`);
    return `${out.join("\n")}\n`;
}
