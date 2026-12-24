// select.mjs — the chapters and journeys a task names, small enough to read.
//
// `--print` emits the whole graph, which is megabytes on a real corpus. This
// answers the question a session asks of it: which chapters name these paths or
// terms, what is each about, and what does each link to directly. It draws no
// conclusion a reader would want recorded, so it is written to no artifact.

import { readFile } from "node:fs/promises";
import path from "node:path";

/** Bytes of output, matches first: what one tool answer can carry comfortably. */
export const SELECT_BUDGET = 16_000;
const LEDE_LENGTH = 140;
const LINKS_SHOWN = 8;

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

/** Every chapter that names a term, best match first. */
export async function selectChapters(repoRoot, graph, terms, scope = null) {
    const inScope = (file) => !scope || file.startsWith(`${scope}/`);
    const chapters = (await chapterTexts(repoRoot, graph.nodes)).filter((chapter) => inScope(chapter.file));
    const hits = new Map();
    const unmatched = [];

    // A term few chapters name says more about the task than one most of them do.
    const collect = (term, measure, named = term) => {
        const found = chapters.map((chapter) => ({ chapter, reached: measure(chapter) })).filter(({ reached }) => reached);
        const rarity = Math.log2(1 + chapters.length / (found.length || 1));
        for (const { chapter, reached } of found) {
            const hit = hits.get(chapter.id) ?? { chapter, score: 0, terms: [] };
            hit.score += reached * rarity;
            hit.terms.push(named);
            hits.set(chapter.id, hit);
        }
        return found.length > 0;
    };
    for (const term of terms) {
        if (collect(term, (chapter) => strength(term, chapter))) continue;
        if (isPath(term) && !isAddress(term)) {
            // A chapter names a folder more often than each file in it.
            if (parentFolders(term).some((folder) => collect(term, (chapter) => strength(folder, chapter) / 2, `${folder} (above ${term})`))) continue;
        } else if (/\s/.test(term) && collect(term, (chapter) => wordStrength(term, chapter) / 2, `${term} (its words)`)) continue;
        unmatched.push(term);
    }

    const matches = [...hits.values()].sort(
        (a, b) => b.score - a.score || a.chapter.id.localeCompare(b.chapter.id)
    );

    return { terms, matches, unmatched };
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

/** The answer as text: one entry per chapter, cut at the budget with the rest counted. */
export function renderSelection({ terms, matches, unmatched }, graph, budget = SELECT_BUDGET) {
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
    // The last quarter is kept for the journeys of the chapters shown.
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

    const count = (shown, all, what) =>
        `${all} ${what}${shown < all ? `, ${shown} shown: narrow the terms or add --scope for the other ${all - shown}` : ""}`;
    const out = [`selected: ${count(shownChapters.length, matches.length, "chapters")}`, ...shownChapters];
    out.push("", `journeys: ${count(shownJourneys.length, journeys.length, "journeys named by the terms or the chapters shown")}`, ...shownJourneys);
    const unnamed = unmatched.filter((term) => !journeysFor(graph, [term], new Set()).length);
    if (unnamed.length) out.push("", `no chapter names: ${shorten(unnamed.join(", "), 1000)}`);
    return `${out.join("\n")}\n`;
}
