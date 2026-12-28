#!/usr/bin/env node
// build.mjs — devbook's checker; --write is for a reader outside the marketplace.
//
//   node .devbook/_tools/devbook-meta/build.mjs           # check every adopted scope, write nothing
//   node .devbook/_tools/devbook-meta/build.mjs --check   # the same, spelled out; CI runs this,
//                                                         # demo-template.mjs --check,
//                                                         # code-links.mjs, and delivered.mjs included
//   node .devbook/_tools/devbook-meta/build.mjs --print   # check, and emit the documents as JSON on stdout
//   node .devbook/_tools/devbook-meta/build.mjs --select "src/Orders, confirm an order"
//                                                         # check nothing: list the decisions,
//                                                         # chapters, and journeys that name these
//                                                         # paths or terms
//   node .devbook/_tools/devbook-meta/build.mjs --write   # check, and write the derived _meta/ artifacts
//   node .devbook/_tools/devbook-meta/build.mjs --scope tech     # .tech and .devbook/tech spell the same scope
//   node .devbook/_tools/devbook-meta/build.mjs --select "storage" --scope architecture/adr/history
//                                                         # the decisions' histories, which --select
//                                                         # leaves out otherwise
//   node .devbook/_tools/devbook-meta/build.mjs --root ../other-repo
//   node .devbook/_tools/devbook-meta/build.mjs --check --results <manifest.json>
//                                                         # also join the chapters' tests with one
//                                                         # run's evidence manifest; writes trace.md
//                                                         # and trace.json beside the manifest
//   node .devbook/_tools/devbook-meta/build.mjs --check --results <manifest.json> --base <ref>
//                                                         # also mark each trace row the working
//                                                         # tree added or touched against the
//                                                         # merge base of HEAD and <ref>
//
// Checking is this tool's own job and the default. Writing is opt-in, for a
// reader outside the marketplace that wants the documents on disk; nothing in
// this marketplace passes --write (the checks-and-indexes decision in the
// repository's devbook). With --write it writes four artifacts per scope:
//
//   .devbook/_meta/graph.json          the reference graph (repository-wide rollup)
//   .devbook/_meta/index.json          the ordered reading outline
//   .devbook/_meta/naming.json         the term register, from domain/'s terms and aliases
//   .devbook/_meta/scenarios.json      the journey register, from domain/'s scenarios files
//   .devbook/tech/_meta/graph.json     the same set, scoped to .tech
//   ...one set per devbook folder the repository actually has
//
// Only folders present under .devbook/ produce a scope, so a repository that
// adopts just domain/ and architecture/ never grows _meta folders for the rest. A
// dot-folder at the repository root is reported as an error and not indexed.
//
// Graph construction lives in graph.mjs, so the check and the written indexes
// are always the same graph.
// `--print` is for a viewer that can spawn Node but not import these modules:
// it writes nothing and emits `{ folders, scopes: { "<scope>": { graph, outline,
// naming, scenarios } } }` on stdout, with the usual diagnostics on stderr.
//
// `annotations.json`, the open-note index, went with the `annotation` fence in
// contract 38: a review note is a comment thread in the host now. `--write`
// deletes a copy an earlier release left in a scope's `_meta/`.

import { existsSync } from "node:fs";
import { writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import {
    buildGraph,
    buildGraphDocument,
    outputPathFor,
    discoverLayout,
    retiredFolderMessage,
    resolveScope,
    DEVBOOK_FOLDERS,
    REPO_SCOPE,
    DEVBOOK_ROOT,
} from "./graph.mjs";
import { HISTORY_FOLDER, RETIRED_ARCHITECTURE_FOLDER } from "./metadata.mjs";
import { buildOutlineDocument, outlinePathFor } from "./outline.mjs";
import { buildNamingDocument, namingPathFor } from "./naming.mjs";
import { buildScenariosDocument, scenariosPathFor } from "./scenarios-index.mjs";
import { templateProblems } from "./demo-template.mjs";
import { writeTrace } from "./trace.mjs";
import { checkCodeLinks } from "./code-links.mjs";
import { checkDelivered } from "./delivered.mjs";
import { parseTerms, renderSelection, selectChapters } from "./select.mjs";

const args = process.argv.slice(2);
const printMode = args.includes("--print");
const writeMode = args.includes("--write") && !printMode;
const checkOnly = !writeMode;
const selectMode = args.includes("--select");
// Diagnostics go to stderr in print mode so stdout stays one parseable document.
const log = printMode || selectMode ? console.error : console.log;

function valuesAfter(name) {
    const rest = args.slice(args.indexOf(name) + 1);
    const end = rest.findIndex((value) => value.startsWith("--"));
    return end === -1 ? rest : rest.slice(0, end);
}

function optionValue(name) {
    const index = args.indexOf(name);
    return index !== -1 ? args[index + 1] : null;
}

// Every value up to the next option, so a shell that split the terms still works.
const terms = selectMode ? parseTerms(valuesAfter("--select")) : [];
if (selectMode && !terms.length) {
    console.error("--select needs at least one path or term, separated by commas.");
    process.exit(2);
}

// Defaults to the working directory, which is the repository root in CI and in
// the documented usage above. `--root` keeps the generator usable from anywhere.
const REPO_ROOT = path.resolve(optionValue("--root") ?? process.cwd());
// A scope of --select alone: no artifact is written for it.
const historyFolder = HISTORY_FOLDER.slice(0, -1);
const requestedScope = optionValue("--scope") ? resolveScope(optionValue("--scope"), selectMode ? [historyFolder] : []) ?? optionValue("--scope") : null;

const layout = await discoverLayout(REPO_ROOT);
const availableScopes = layout.folders.length ? [REPO_SCOPE, ...layout.folders] : [];
const selectableScopes = selectMode && existsSync(path.join(REPO_ROOT, historyFolder)) ? [...availableScopes, historyFolder] : availableScopes;

if (!availableScopes.length) {
    console.error(
        `No devbook folders found under ${REPO_ROOT}. ` +
            `Expected at least one of: ${DEVBOOK_FOLDERS.join(", ")}.` +
            (layout.stray.length
                ? ` Found ${layout.stray.join(", ")} at the repository root: only the .devbook/ layout is supported, so move them under it.`
                : "") +
            (existsSync(path.join(REPO_ROOT, RETIRED_ARCHITECTURE_FOLDER)) ? ` ${retiredFolderMessage()}` : "")
    );
    process.exit(2);
}

if (requestedScope && !selectableScopes.includes(requestedScope)) {
    console.error(
        `Unknown or unadopted scope "${requestedScope}". ` +
            `Available scopes: ${selectableScopes.join(", ")}.`
    );
    process.exit(2);
}

const scopes = requestedScope ? [requestedScope] : availableScopes;
const folders = availableScopes.filter((scope) => scope !== REPO_SCOPE);

log(`folders: ${folders.join(", ")}`);

// Parse the corpus once and project it per scope.
const graph = await buildGraph(REPO_ROOT, folders);

// A query over the graph, not a check: a broken reference elsewhere is no reason
// to withhold the chapters a task asked for.
if (selectMode) {
    const scope = requestedScope === REPO_SCOPE ? null : requestedScope;
    process.stdout.write(renderSelection(await selectChapters(REPO_ROOT, graph, terms, scope), graph));
    process.exit(0);
}

let errorCount = 0;
const printed = { folders, scopes: {} };

// A repository-wide problem projects into every scope's document and the rollup; it is
// printed and counted once.
const reported = new Set();

async function emit(outPath, document, summary) {
    if (!checkOnly) {
        const absoluteOut = path.resolve(REPO_ROOT, outPath);
        await mkdir(path.dirname(absoluteOut), { recursive: true });
        await writeFile(absoluteOut, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    }
    log(`${checkOnly ? "checked" : "wrote  "} ${outPath.padEnd(26)} ${summary}`);
    for (const problem of document.problems) {
        if (reported.has(problem.message)) continue;
        reported.add(problem.message);
        log(`  [${problem.severity}] ${problem.message}`);
        if (problem.severity === "error") errorCount++;
    }
}

function countFiles(entries) {
    return entries.reduce(
        (acc, entry) => acc + (entry.type === "file" ? 1 : countFiles(entry.children ?? [])),
        0
    );
}

for (const scope of scopes) {
    const graphDocument = await buildGraphDocument(REPO_ROOT, scope, graph, folders);
    const { stats } = graphDocument;
    await emit(
        outputPathFor(scope),
        graphDocument,
        `${String(stats.nodes).padStart(4)} nodes, ${String(stats.edges).padStart(4)} edges`
    );

    const outlineDocument = await buildOutlineDocument(REPO_ROOT, scope, folders);
    await emit(
        outlinePathFor(scope),
        outlineDocument,
        `${String(countFiles(outlineDocument.entries)).padStart(4)} files ordered`
    );

    // The retired open-note index: removed where an earlier release wrote it.
    if (!checkOnly) {
        const retired = scope === REPO_SCOPE ? `${DEVBOOK_ROOT}/_meta/annotations.json` : `${scope}/_meta/annotations.json`;
        await rm(path.resolve(REPO_ROOT, retired), { force: true });
    }

    const namingDocument = buildNamingDocument(REPO_ROOT, scope, graph, folders);
    await emit(
        namingPathFor(scope),
        namingDocument,
        `${String(namingDocument.stats.terms).padStart(4)} terms, ` +
            `${String(namingDocument.stats.aliases).padStart(4)} aliases`
    );

    const scenariosDocument = buildScenariosDocument(REPO_ROOT, scope, graph, folders);
    await emit(
        scenariosPathFor(scope),
        scenariosDocument,
        `${String(scenariosDocument.stats.journeys).padStart(4)} journeys, ` +
            `${String(scenariosDocument.stats.parts).padStart(4)} parts`
    );

    printed.scopes[scope] = {
        graph: graphDocument,
        outline: outlineDocument,
        naming: namingDocument,
        scenarios: scenariosDocument,
    };
}

// Every demo's managed region against the repository's template: written to no
// artifact, since it is a property of the HTML files and not of the graph.
for (const problem of await templateProblems(REPO_ROOT, folders)) {
    log(`  [${problem.severity}] ${problem.message}`);
    if (problem.severity === "error") errorCount++;
}

// Every devbook link a code comment carries, after "See": the one pass that reads
// outside .devbook/, so a comment's link to a moved or deleted chapter fails here
// and not in review. Written to no artifact: it is a property of the code.
const codeLinks = await checkCodeLinks(REPO_ROOT);
log(`checked code comments              ${String(codeLinks.links).padStart(4)} devbook links`);
for (const problem of codeLinks.problems) {
    log(`  [${problem.severity}] ${problem.message}`);
    if (problem.severity === "error") errorCount++;
}

// Every rule, wrapper, and tool a plugin installed, against the hash its stamp
// recorded: a copy edited here would stop receiving its plugin's releases.
const delivered = await checkDelivered(REPO_ROOT);
log(`checked delivered copies           ${String(delivered.copies).padStart(4)} against their stamp`);
for (const problem of delivered.problems) {
    log(`  [${problem.severity}] ${problem.message}`);
    if (problem.severity === "error") errorCount++;
}

// The trace table: the chapters' `tests` joined with one run's evidence
// manifest. It reads the whole graph whatever --scope says, since a run's
// claims cross folders.
const resultsFile = optionValue("--results");
if (args.includes("--results") && !resultsFile) {
    console.error("--results needs the path of an evidence manifest.");
    process.exit(2);
}
// `--base` marks the trace's rows, so it means nothing without `--results`.
const baseRef = optionValue("--base");
if (args.includes("--base") && (!baseRef || baseRef.startsWith("--"))) {
    console.error("--base needs a git ref to compare the working tree with.");
    process.exit(2);
}
if (baseRef && !resultsFile) {
    console.error("--base is valid only beside --results: it marks the trace's rows.");
    process.exit(2);
}
if (resultsFile) {
    const trace = await writeTrace(REPO_ROOT, graph, resultsFile, { base: baseRef });
    if (trace.written.length) log(`wrote   ${trace.written.join(", ")}  ${String(trace.rows).padStart(4)} rows`);
    for (const problem of trace.problems) {
        log(`  [${problem.severity}] ${problem.message}`);
        if (problem.severity === "error") errorCount++;
    }
}

if (printMode) process.stdout.write(`${JSON.stringify(printed, null, 2)}\n`);

if (errorCount) {
    console.error(`\n${errorCount} problem(s) at error severity.`);
    process.exit(1);
}
