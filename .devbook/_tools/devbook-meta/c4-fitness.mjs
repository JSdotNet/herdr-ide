// c4-fitness.mjs — C4 relation fitness: the drawn model and the code agree on
// who depends on whom.
//
// The C4 model decision splits a workspace's relationships in two. One a
// procedure wrote under `c4/generated/` is a code reference: the generator read
// it from the code, so it is true by construction. One in a hand-written file is
// a drawn relation: a person's claim about the code. Fitness checks both ways:
//
// - A code reference between two different hand-written elements crosses a
//   boundary a person drew, so a drawn relation must show it: one from the
//   reference's source or an element holding it, to its destination or an
//   element holding it. A reference inside one hand-written element is that
//   element's own business and needs none.
// - A drawn relation between two elements the code covers — each generated, or
//   holding a generated element — must have a code reference at or below it.
//   A relation with an end the code never reaches, a person or a hand-written
//   database, cannot be checked and is not.
//
// `.devbook/architecture/c4/relation-exceptions.json` lists what a person accepts
// either way, each with a reason; an entry that excuses nothing is reported, so
// the list cannot outlive the code. `policy.testing.level` decides the
// severity: a finding warns below 3 and fails the check from 3.
//
// Zero dependencies beyond Node, like every file in this folder.

import { readFileSync } from "node:fs";
import path from "node:path";
import { ARCHITECTURE_PREFIX, DEVBOOK_PREFIX } from "./metadata.mjs";

export const GENERATED = `${ARCHITECTURE_PREFIX}c4/generated/`;
export const EXCEPTIONS = `${ARCHITECTURE_PREFIX}c4/relation-exceptions.json`;
export const CONFIG = `${DEVBOOK_PREFIX}config.json`;
// The testing level from which a fitness finding fails the check.
export const BLOCKING_LEVEL = 3;

const MODEL = new Set(["softwareSystem", "container", "component"]);
const isGenerated = (file) => String(file ?? "").replace(/\\/g, "/").startsWith(GENERATED);

/**
 * `policy.testing.level` from a parsed `.devbook/config.json`, 1 when unset or
 * not an integer from 1 to 4. The flat key `testing.level` is the policy
 * block's own spelling; a nested `testing: { level }` reads the same.
 */
export function testingLevel(config) {
    const policy = config?.policy ?? {};
    const value = policy["testing.level"] ?? policy.testing?.level;
    return Number.isInteger(value) && value >= 1 && value <= 4 ? value : 1;
}

/**
 * Reads the exceptions file. `{ exceptions, problems }`: a missing file is no
 * exception and no problem; an unreadable or malformed one is a problem.
 */
export function parseExceptions(text, file = EXCEPTIONS) {
    const problems = [];
    if (text == null) return { exceptions: [], problems };
    let data;
    try {
        data = JSON.parse(text);
    } catch (error) {
        problems.push(`${file} is not JSON (${error.message}).`);
        return { exceptions: [], problems };
    }
    const list = Array.isArray(data?.exceptions) ? data.exceptions : null;
    if (!list) {
        problems.push(`${file} needs an \`exceptions\` array of { source, destination, reason }.`);
        return { exceptions: [], problems };
    }
    const exceptions = [];
    list.forEach((entry, index) => {
        const ok = ["source", "destination", "reason"].every((k) => typeof entry?.[k] === "string" && entry[k].trim());
        if (!ok) problems.push(`${file} exception ${index + 1} needs a \`source\`, a \`destination\`, and a \`reason\`, each a non-empty string.`);
        else exceptions.push({ source: entry.source.trim(), destination: entry.destination.trim(), reason: entry.reason.trim(), index: index + 1 });
    });
    return { exceptions, problems };
}

/**
 * The fitness findings of a workspace read by c4.mjs. Returns
 * `{ findings, problems }`: a finding is `{ file, line, message }` whose severity
 * the level decides; a problem is an exception naming no element, always an
 * error because it is a broken reference.
 */
export function relationFitness(workspace, exceptions = []) {
    const byId = new Map(workspace.elements.filter((e) => !e.anonymous).map((e) => [e.id.toLowerCase(), e]));
    const get = (id) => byId.get(String(id).toLowerCase()) ?? null;
    const lineage = (id) => {
        const out = [];
        for (let e = get(id); e; e = e.parent ? get(e.parent) : null) out.push(e);
        return out;
    };
    const within = (id, outer) => lineage(id).some((e) => e.id.toLowerCase() === String(outer).toLowerCase());
    const handWritten = (id) => lineage(id).find((e) => !isGenerated(e.file)) ?? null;

    const covered = new Set();
    for (const e of workspace.elements) {
        if (!isGenerated(e.file) || !MODEL.has(e.kind)) continue;
        for (const a of lineage(e.id)) covered.add(a.id.toLowerCase());
    }

    const model = (r) => MODEL.has(get(r.source)?.kind) && MODEL.has(get(r.destination)?.kind);
    const references = workspace.relationships.filter((r) => isGenerated(r.file) && model(r));
    const drawn = workspace.relationships.filter((r) => !isGenerated(r.file) && model(r));

    const findings = [];
    const problems = [];
    const known = exceptions.filter((x) => {
        const missing = [x.source, x.destination].filter((id) => !get(id));
        for (const id of missing) problems.push(`${EXCEPTIONS} exception ${x.index} names \`${id}\`, which is no element in the workspace.`);
        return missing.length === 0;
    });
    const used = new Set();
    const excused = (source, destination) => {
        const hit = known.find((x) => within(source, x.source) && within(destination, x.destination));
        if (hit) used.add(hit);
        return Boolean(hit);
    };

    const where = (r) => `${r.file}:${r.line}`;
    for (const g of references) {
        const hs = handWritten(g.source);
        const hd = handWritten(g.destination);
        if (!hs || !hd || within(hs.id, hd.id) || within(hd.id, hs.id)) continue;
        if (drawn.some((r) => within(g.source, r.source) && within(g.destination, r.destination))) continue;
        if (excused(g.source, g.destination)) continue;
        findings.push({
            file: g.file,
            line: g.line,
            message: `${where(g)} C4 fitness: the code references \`${g.destination}\` from \`${g.source}\`, crossing from \`${hs.id}\` to \`${hd.id}\`, and no drawn relation shows it — draw \`${hs.id} -> ${hd.id}\` in the workspace or list the pair in ${EXCEPTIONS} with a reason.`,
        });
    }
    for (const r of drawn) {
        if (!covered.has(get(r.source).id.toLowerCase()) || !covered.has(get(r.destination).id.toLowerCase())) continue;
        if (references.some((g) => within(g.source, r.source) && within(g.destination, r.destination))) continue;
        if (excused(r.source, r.destination)) continue;
        findings.push({
            file: r.file,
            line: r.line,
            message: `${where(r)} C4 fitness: the drawn relation \`${r.source} -> ${r.destination}\` has no reference in the code — remove it, or list the pair in ${EXCEPTIONS} with the reason it holds outside the code.`,
        });
    }
    for (const x of known) {
        if (used.has(x)) continue;
        findings.push({
            file: EXCEPTIONS,
            line: 0,
            message: `${EXCEPTIONS} exception ${x.index} (\`${x.source}\` to \`${x.destination}\`) excuses nothing — remove it.`,
        });
    }
    return { findings, problems };
}

/**
 * The fitness check as the graph build runs it: reads the exceptions file and
 * the testing level under `repoRoot`, and returns graph problems — findings at
 * `warning` below the blocking level and `error` from it.
 */
export function fitnessProblems(repoRoot, workspace) {
    const read = (rel) => {
        try {
            return readFileSync(path.join(repoRoot, rel), "utf8");
        } catch {
            return null;
        }
    };
    let config = null;
    try {
        config = JSON.parse(read(CONFIG) ?? "null");
    } catch {
        config = null; // the stack config's own check reports a malformed file
    }
    const level = testingLevel(config);
    const parsed = parseExceptions(read(EXCEPTIONS));
    const { findings, problems } = relationFitness(workspace, parsed.exceptions);
    const severity = level >= BLOCKING_LEVEL ? "error" : "warning";
    return [
        ...[...parsed.problems, ...problems].map((message) => ({ severity: "error", path: EXCEPTIONS, message })),
        ...findings.map((f) => ({ severity, path: f.file, message: f.message })),
    ];
}
