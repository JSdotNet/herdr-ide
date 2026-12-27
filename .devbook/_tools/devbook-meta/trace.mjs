// trace.mjs — the trace table: every chapter's `tests` links joined with one
// run's evidence manifest, per `.devbook/architecture/adr/0098-c4-model.md`.
//
//   node .devbook/_tools/devbook-meta/build.mjs --check --results <manifest.json>
//
// One row per rule chapter, per chapter that links a test, and per chapter a
// manifest item claims: chapter, kind, expected level, linked level, result,
// proof, flag. It reads the manifest only — never a runner's own result
// format — so a repository that adopted no procedure for a column sees that
// column empty and one note saying so, never a failed check.
//
// `trace.md` and `trace.json` are written beside the manifest, which is where
// the run's evidence already sits. Every flag blocks from the testing level in
// BLOCKS_FROM and warns below it. The check already reports no test linked,
// wrong level, and name drift; the trace adds the findings only results show.
// A journey's run is the one exception to reading the manifest alone: `no run`
// and `stale run` read the `run.json` its `journey` item names, or the one
// committed beside its scenarios file, against the journey's signature today.
//
// With `--base <ref>` beside `--results`, each row also says what the change
// did to its chapter — `added`, `changed`, or `test` — per change-marks.mjs,
// the marked rows lead `trace.md` under a Change column, and `trace.json`
// lists the rule chapters the change removed. Without it both files are as before.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateManifest } from "./evidence-manifest.mjs";
import { markChanges, readBase } from "./change-marks.mjs";
import { ARCHITECTURE_FOLDER, expectedTestLevels, parseTestReference, qualityTestLevels, selectorTestTitle, testLevels, RULE_FIELD } from "./metadata.mjs";

export const TRACE_VERSION = 1;

/** The level from which each flag fails the check, per the decision record's table. */
export const BLOCKS_FROM = {
    "no test linked": 2,
    "wrong level": 2,
    "linked test missing": 2,
    skipped: 2,
    failed: 2,
    "name drift": 3,
    "no run": 3,
    "stale run": 3,
    vacuous: 4,
    miswired: 4,
    inconclusive: 4,
};

// Flags the check itself already reports from the chapter alone; the trace
// shows them in the table and does not count them a second time.
const CHECK_FLAGS = new Set(["no test linked", "wrong level", "name drift"]);

const RESULT_KINDS = ["test", "journey", "perf"];
// Weakest first: a claim's proof is the weakest verdict any item gives it.
const VERDICT_ORDER = ["VACUOUS", "MISWIRED", "INCONCLUSIVE", "PROVEN"];

const snakeCase = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
const asList = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
// Only a known level counts, as in the check's own `proofIssues`: a malformed
// entry is `testIssues`' to report.
const KNOWN_LEVELS = new Set([...testLevels(), ...qualityTestLevels()]);
const levelOf = (entry) => {
    const level = parseTestReference(entry)?.level;
    return KNOWN_LEVELS.has(level) ? level : null;
};

/**
 * Each journey's run, for the `no run` and `stale run` flags: a Map from the
 * journey's address to `{ signature, current }`, absent when no run exists.
 * The run is the `run.json` the manifest's `journey` item names, resolved in
 * `manifestFolder`, or else the one committed in the journey's run folder
 * beside its scenarios file. `signature` is what that run recorded, `current`
 * what the journey signs as today — null when `../scenarios/` is not beside
 * this tool, and then no run reads stale.
 */
export async function journeyRuns(repoRoot, graph, manifest, manifestFolder) {
    let sign = null;
    try {
        const [{ parseScenariosFile, SCENARIO_FOLDER }, { journeySignature }] = await Promise.all([import("../scenarios/parse.mjs"), import("../scenarios/signature.mjs")]);
        const files = new Map();
        sign = async (journey) => {
            if (!files.has(journey.path)) files.set(journey.path, parseScenariosFile(await readFile(path.join(repoRoot, journey.path), "utf8"), journey.path));
            const parsed = files.get(journey.path).journeys?.find((entry) => entry.slug === journey.anchor);
            return parsed ? journeySignature(parsed, repoRoot, SCENARIO_FOLDER) : null;
        };
    } catch {
        sign = null;
    }
    const readRun = async (file) => {
        try {
            return JSON.parse(await readFile(file, "utf8"));
        } catch {
            return null;
        }
    };
    const runs = new Map();
    for (const journey of graph.scenarios ?? []) {
        const item = manifest.items.find((entry) => entry.kind === "journey" && entry.claim === journey.id);
        // A manifest item wins even when its file is out of reach, a CI artifact say: it ran, at a signature unknown.
        const run = await readRun(item ? path.join(manifestFolder, item.path) : path.join(repoRoot, `${journey.path.replace(/\.md$/, "")}/${journey.anchor}/run.json`));
        if (!run && !item) continue;
        let current = null;
        try {
            current = sign ? await sign(journey) : null;
        } catch {
            current = null;
        }
        runs.set(journey.id, { signature: run?.signature ?? null, current, readable: Boolean(run) });
    }
    return runs;
}

function combine(outcomes) {
    if (!outcomes.length) return null;
    if (outcomes.includes("failed")) return "failed";
    if (outcomes.includes("skipped")) return "skipped";
    return "passed";
}

/**
 * The trace over a graph `buildGraph` returned and a parsed, valid manifest.
 * Returns `{ rows, problems }`: each row `{ chapter, kind, expected, linked,
 * result, proof, flags }`, each flag `{ flag, severity }`; each problem a
 * check problem `{ severity, path, message }`.
 */
export function buildTrace(graph, manifest, { manifestPath = "manifest.json", runs } = {}) {
    const side = graph.trace ?? {};
    const testingLevel = side.testingLevel ?? 1;
    const cases = side.cases ?? new Map();
    const journeysOf = side.journeys ?? new Map();
    const derivedOf = side.derived ?? new Map();
    const nodes = new Map(graph.nodes.filter((node) => node.type === "chapter").map((node) => [node.id, node]));
    const journeyIds = new Set((graph.scenarios ?? []).map((journey) => journey.id));
    const ruleOwner = new Map();
    for (const node of nodes.values()) if (typeof node[RULE_FIELD] === "string") ruleOwner.set(node[RULE_FIELD], node.id);

    const items = manifest.items;
    const ran = (kind) => items.some((item) => item.kind === kind);
    const byClaim = new Map();
    const problems = [];
    for (const item of items) {
        if (!item.claim) continue;
        let claim = item.claim;
        if (item.kind === "proof" && claim.startsWith("rule:")) claim = ruleOwner.get(claim.slice(5)) ?? claim;
        if (!nodes.has(claim) && !journeyIds.has(claim)) {
            problems.push({ severity: "warning", path: manifestPath, message: `${manifestPath} has a \`${item.kind}\` item claiming ${item.claim}, which names no chapter, journey, or \`rule\` in the devbook.` });
            continue;
        }
        byClaim.set(claim, [...(byClaim.get(claim) ?? []), item]);
    }
    const quality = new Set(qualityTestLevels());
    const severityOf = (flag) => (testingLevel >= BLOCKS_FROM[flag] ? "error" : "warning");

    const rows = [];
    for (const node of [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id))) {
        // A journey is no claim of its own: its run lands on the requirements its parts prove.
        if (node.level === 1 || journeyIds.has(node.id)) continue;
        const tests = asList(node.tests);
        const expected = expectedTestLevels(node.folder, node.kind);
        const linked = [...new Set(tests.map(levelOf).filter(Boolean))];
        const own = byClaim.get(node.id) ?? [];
        const isQuality = node.folder === ARCHITECTURE_FOLDER && (linked.some((level) => quality.has(level)) || own.some((item) => item.kind === "perf"));
        if (!expected && !tests.length && !own.length) continue;

        const journeys = journeysOf.get(node.id) ?? [];
        const viaJourneys = journeys.flatMap((id) => (byClaim.get(id) ?? []).filter((item) => item.kind === "journey"));
        const results = [...own.filter((item) => RESULT_KINDS.includes(item.kind)), ...viaJourneys];
        const proofs = own.filter((item) => item.kind === "proof");
        const flags = [];

        if (expected && !tests.length && !journeys.length) flags.push("no test linked");
        if (expected && linked.length) {
            const reaches = linked.some((level) => expected.includes(level));
            if (!reaches || (journeys.length && !linked.includes("e2e"))) flags.push("wrong level");
        }

        // A link is missing only where its procedure ran: no result for it then
        // means the test did not run or does not exist.
        const derived = new Set(derivedOf.get(node.id) ?? []);
        const authored = tests.filter((entry) => !derived.has(entry));
        const authoredKind = isQuality ? "perf" : "test";
        const answers = own.filter((item) => item.kind === authoredKind);
        // An item naming no `link` answers for the whole chapter: which test it was is unknown.
        const perLink = answers.every((item) => item.link);
        const unanswered = ran(authoredKind) && perLink ? authored.filter((entry) => !answers.some((item) => item.link === entry)) : [];
        const missingAuthored = unanswered.length > 0;
        const missingJourney = derived.size && ran("journey") && !viaJourneys.length;
        if (missingAuthored || missingJourney) flags.push("linked test missing");

        // Every journey a `Proved by:` names owes a run, and one that proves today's journey.
        const notes = {
            "linked test missing": ` — ${unanswered.length ? unanswered.join(", ") : "a `tests` link"} has no result in the manifest, so the test did not run or does not exist`,
        };
        for (const link of new Set(answers.map((item) => item.link).filter((link) => link && !tests.includes(link)))) {
            problems.push({ severity: "warning", path: manifestPath, message: `${manifestPath} has a \`${authoredKind}\` item for ${node.id} answering ${link}, which its \`tests\` do not list.` });
        }
        const unrun = journeys.filter((id) => !(runs ? runs.has(id) : items.some((item) => item.kind === "journey" && item.claim === id)));
        if (unrun.length && !missingJourney) {
            flags.push("no run");
            notes["no run"] = ` — ${unrun.join(", ")} has no run in the manifest or beside its scenarios file`;
        }
        const stale = journeys.flatMap((id) => {
            const run = runs?.get(id);
            return run?.readable && run.current && run.signature !== run.current ? [`${id} ran at ${run.signature ?? "no signature"} and signs as ${run.current} today`] : [];
        });
        if (stale.length) {
            flags.push("stale run");
            notes["stale run"] = ` — ${stale.join("; ")}`;
        }

        const result = combine(results.map((item) => item.outcome));
        if (result === "failed" || result === "skipped") flags.push(result);

        const titles = cases.get(node.id) ?? [];
        if (titles.length) {
            const names = new Set(titles.map(snakeCase));
            if (authored.some((entry) => { const title = selectorTestTitle(entry); return title !== null && !names.has(snakeCase(title)); })) flags.push("name drift");
        }

        let proof = null;
        if (proofs.length) {
            proof = VERDICT_ORDER.find((verdict) => proofs.some((item) => item.verdict === verdict)) ?? null;
            if (proof && proof !== "PROVEN") flags.push(proof.toLowerCase());
        } else if (ran("proof") && typeof node[RULE_FIELD] === "string") {
            proof = "not run";
        }

        rows.push({
            chapter: node.id,
            kind: isQuality ? "quality" : node.kind ?? null,
            expected: isQuality ? [...quality] : expected ?? [],
            linked,
            result,
            proof,
            flags: flags.map((flag) => ({ flag, severity: severityOf(flag) })),
        });
        for (const flag of flags) {
            if (CHECK_FLAGS.has(flag)) continue;
            problems.push({ severity: severityOf(flag), path: node.path, message: `${node.id} is flagged in the trace: ${flag}${notes[flag] ?? ""}.` });
        }
    }

    for (const [kinds, column] of [[RESULT_KINDS, "result"], [["proof"], "proof"]]) {
        if (kinds.some(ran)) continue;
        const named = kinds.map((kind) => `\`${kind}\``).join(", ");
        problems.push({ severity: "info", path: manifestPath, message: `${manifestPath} carries no ${named} item, so the trace's ${column} column is empty.` });
    }
    return { rows, problems, testingLevel };
}

const cell = (value) => (value == null || (Array.isArray(value) && !value.length) ? "—" : Array.isArray(value) ? value.join(" · ") : String(value)).replaceAll("|", "\\|");

/**
 * The trace as Markdown: one table, a blocking flag written in bold. A trace
 * marked against a base puts the marked rows first under a Change column and
 * names the rule chapters the change removed.
 */
export function traceMarkdown(trace, manifest) {
    const marked = Boolean(trace.base);
    const lines = [
        "# Trace",
        "",
        `Commit \`${manifest.commit}\` on \`${manifest.branch}\`, run ${manifest.ranAt}, depth ${manifest.depth}; testing level ${trace.testingLevel}.`,
    ];
    if (marked) {
        const count = trace.rows.filter((row) => row.change).length;
        lines.push("", `Against \`${trace.base.ref}\` at \`${trace.base.commit}\`: ${count} row(s) the change added or touched, first.`);
    }
    lines.push(
        "",
        marked ? "| Chapter | Change | Kind | Expected | Linked | Result | Proof | Flag |" : "| Chapter | Kind | Expected | Linked | Result | Proof | Flag |",
        marked ? "| --- | --- | --- | --- | --- | --- | --- | --- |" : "| --- | --- | --- | --- | --- | --- | --- |"
    );
    const rows = marked ? [...trace.rows.filter((row) => row.change), ...trace.rows.filter((row) => !row.change)] : trace.rows;
    for (const row of rows) {
        const flags = row.flags.map(({ flag, severity }) => (severity === "error" ? `**${flag}**` : flag));
        const change = marked ? ` ${cell(row.change)} |` : "";
        lines.push(`| \`${row.chapter}\` |${change} ${cell(row.kind)} | ${cell(row.expected)} | ${cell(row.linked)} | ${cell(row.result)} | ${cell(row.proof)} | ${flags.length ? flags.join(", ") : "—"} |`);
    }
    if (marked && trace.removed.length) {
        lines.push("", "Removed by the change, no proof owed:", "", ...trace.removed.map((entry) => `- \`${entry.chapter}\` (${entry.kind})`));
    }
    return `${lines.join("\n")}\n`;
}

/** The trace as the JSON document written beside the manifest. */
export function traceDocument(trace, manifest) {
    return {
        version: TRACE_VERSION,
        branch: manifest.branch,
        commit: manifest.commit,
        ranAt: manifest.ranAt,
        depth: manifest.depth,
        testingLevel: trace.testingLevel,
        ...(trace.base ? { base: trace.base } : {}),
        rows: trace.rows,
        ...(trace.base ? { removed: trace.removed } : {}),
    };
}

/**
 * Mark `trace`'s rows against a base `readBase` returned: each row gains a
 * `change` — `added`, `changed`, `test`, or null — and the trace gains
 * `base` `{ ref, commit }` and `removed` `[{ chapter, kind }]`.
 */
export async function markTrace(trace, graph, base) {
    const { marks, removed } = await markChanges(graph, trace.rows, base);
    return {
        ...trace,
        base: { ref: base.ref, commit: base.commit },
        rows: trace.rows.map((row) => ({ ...row, change: marks.get(row.chapter) ?? null })),
        removed,
    };
}

/**
 * Read the manifest at `manifestFile`, join it with `graph`, and write
 * `trace.md` and `trace.json` beside it, marked against `base` when one is
 * given. Returns `{ problems, written }`; an
 * unreadable or invalid manifest is one error each and writes nothing.
 */
export async function writeTrace(repoRoot, graph, manifestFile, { base = null } = {}) {
    const absolute = path.resolve(repoRoot, manifestFile);
    const shown = path.relative(repoRoot, absolute).split(path.sep).join("/") || manifestFile;
    let manifest;
    try {
        manifest = JSON.parse(await readFile(absolute, "utf8"));
    } catch (error) {
        return { problems: [{ severity: "error", path: shown, message: `--results ${shown} could not be read as JSON: ${error.message}` }], written: [] };
    }
    const invalid = validateManifest(manifest);
    if (invalid.length) {
        return { problems: invalid.map((line) => ({ severity: "error", path: shown, message: `--results ${shown}: ${line}` })), written: [] };
    }
    let diff = null;
    if (base) {
        try {
            diff = readBase(repoRoot, base);
        } catch (error) {
            const reason = String(error.stderr || error.message).trim().split("\n")[0];
            return { problems: [{ severity: "error", path: shown, message: `--base ${base} names no merge base with HEAD: ${reason}` }], written: [] };
        }
    }
    const folder = path.dirname(absolute);
    const runs = await journeyRuns(repoRoot, graph, manifest, folder);
    let trace = buildTrace(graph, manifest, { manifestPath: shown, runs });
    if (diff) trace = await markTrace(trace, graph, diff);
    await writeFile(path.join(folder, "trace.md"), traceMarkdown(trace, manifest), "utf8");
    await writeFile(path.join(folder, "trace.json"), `${JSON.stringify(traceDocument(trace, manifest), null, 2)}\n`, "utf8");
    const dir = path.dirname(shown);
    return { problems: trace.problems, written: ["trace.md", "trace.json"].map((name) => (dir === "." ? name : `${dir}/${name}`)), rows: trace.rows.length };
}
