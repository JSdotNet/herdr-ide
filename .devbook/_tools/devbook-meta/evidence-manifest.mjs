// evidence-manifest.mjs — validates a run's `manifest.json`, version 1: the one
// index every evidence consumer reads, per `.devbook/architecture/adr/0098-c4-model.md`.
// `evidence-manifest.schema.json` beside this file states the same rules as a
// JSON Schema for any other tool; this file is the check, dependency-free, and
// its test holds the two to the same value sets.
//
//   node evidence-manifest.mjs <manifest.json>     exit 0 valid, 1 invalid, 2 unreadable
//
// An item's `path` resolves against the manifest's own folder and never leaves
// it: an absolute path or one that climbs out with `..` is rejected, because
// the manifest is published with the files it lists. Where `publish-evidence`
// put those files in a CI artifact rather than on an evidence branch, the
// optional top-level `artifact` is that artifact's https URL, and each `path`
// resolves inside it.
//
// Two kinds carry fields of their own. A `proof` item names the `verdict` its
// rule-off run reached, and only PROVEN passes. A `perf` item names the
// `value` measured, the `budget` it is held to, and the `unit` both are in,
// and passes only within the budget; a skipped one carries no value.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MANIFEST_VERSION = 1;
export const KINDS = ["test", "red-run", "journey", "screenshot", "sequence", "video", "log", "proof", "perf"];
export const ROLES = ["before", "after"];
export const OUTCOMES = ["passed", "failed", "skipped", "captured"];
export const DEPTHS = ["full", "targeted", "startup-only", "skipped"];
export const VERDICTS = ["PROVEN", "VACUOUS", "MISWIRED", "INCONCLUSIVE"];

const TOP_KEYS = ["version", "branch", "commit", "ranAt", "depth", "artifact", "items"];
const REQUIRED = ["version", "branch", "commit", "ranAt", "depth", "items"];
const HTTPS_URL = /^https:\/\/\S+$/;
const ITEM_KEYS = ["claim", "link", "kind", "role", "path", "outcome", "verdict", "value", "budget", "unit"];
const PERF_KEYS = ["value", "budget", "unit"];
const LINK_KINDS = ["test", "perf"];
const COMMIT = /^[0-9a-f]{7,40}$/;
// RFC 3339 date-time, the JSON Schema `date-time` format.
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v) => typeof v === "string" && v.length > 0;

function unknownKeys(obj, allowed, at, errors) {
    for (const key of Object.keys(obj)) {
        if (!allowed.includes(key)) errors.push(`${at}: unknown field \`${key}\``);
    }
}

function oneOf(value, set, at, errors) {
    if (!set.includes(value)) errors.push(`${at}: ${JSON.stringify(value)} is not one of ${set.join(", ")}`);
}

function checkPath(value, at, errors) {
    if (!nonEmpty(value)) {
        errors.push(`${at}: must be a non-empty string`);
        return;
    }
    const posix = value.replaceAll("\\", "/");
    if (posix.startsWith("/") || /^[A-Za-z]:/.test(posix)) {
        errors.push(`${at}: must be relative to the manifest's folder, not absolute`);
    } else if (posix.split("/").includes("..")) {
        errors.push(`${at}: must not leave the manifest's folder`);
    }
}

function checkItem(item, i, errors) {
    const at = `items[${i}]`;
    if (!isObject(item)) {
        errors.push(`${at}: must be an object`);
        return;
    }
    unknownKeys(item, ITEM_KEYS, at, errors);
    for (const key of ["kind", "path", "outcome"]) {
        if (!(key in item)) errors.push(`${at}: missing \`${key}\``);
    }
    if ("claim" in item && !nonEmpty(item.claim)) errors.push(`${at}.claim: must be a non-empty string`);
    if ("link" in item) {
        if (!nonEmpty(item.link)) errors.push(`${at}.link: must be a non-empty string`);
        if (!LINK_KINDS.includes(item.kind)) errors.push(`${at}.link: only a test or perf item carries one`);
        if (!("claim" in item)) errors.push(`${at}.link: needs the \`claim\` whose \`tests\` list it`);
    }
    if ("kind" in item) oneOf(item.kind, KINDS, `${at}.kind`, errors);
    if ("role" in item) oneOf(item.role, ROLES, `${at}.role`, errors);
    if ("path" in item) checkPath(item.path, `${at}.path`, errors);
    if ("outcome" in item) oneOf(item.outcome, OUTCOMES, `${at}.outcome`, errors);
    if (item.kind === "proof") checkProof(item, at, errors);
    else if ("verdict" in item) errors.push(`${at}.verdict: only a proof item carries one`);
    if (item.kind === "perf") checkPerf(item, at, errors);
    else for (const key of PERF_KEYS) if (key in item) errors.push(`${at}.${key}: only a perf item carries one`);
}

function expectOutcome(item, expected, why, at, errors) {
    if (OUTCOMES.includes(item.outcome) && item.outcome !== expected) errors.push(`${at}.outcome: ${why} is ${expected}`);
}

function checkProof(item, at, errors) {
    if (!("verdict" in item)) errors.push(`${at}: missing \`verdict\``);
    else if (!VERDICTS.includes(item.verdict)) oneOf(item.verdict, VERDICTS, `${at}.verdict`, errors);
    else expectOutcome(item, item.verdict === "PROVEN" ? "passed" : "failed", `a ${item.verdict} proof`, at, errors);
}

const measure = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

function checkPerf(item, at, errors) {
    const skipped = item.outcome === "skipped";
    for (const key of PERF_KEYS) {
        if (!(key in item) && !(key === "value" && skipped)) errors.push(`${at}: missing \`${key}\``);
    }
    for (const key of ["value", "budget"]) {
        if (key in item && !measure(item[key])) errors.push(`${at}.${key}: must be a number of zero or more`);
    }
    if ("unit" in item && !nonEmpty(item.unit)) errors.push(`${at}.unit: must be a non-empty string`);
    if (skipped || !measure(item.value) || !measure(item.budget)) return;
    expectOutcome(item, item.value <= item.budget ? "passed" : "failed", `${item.value} against a budget of ${item.budget}`, at, errors);
}

/** Every rule a version 1 manifest breaks, one line each; empty when it is valid. */
export function validateManifest(manifest) {
    const errors = [];
    if (!isObject(manifest)) return ["manifest: must be a JSON object"];
    unknownKeys(manifest, TOP_KEYS, "manifest", errors);
    for (const key of REQUIRED) {
        if (!(key in manifest)) errors.push(`manifest: missing \`${key}\``);
    }
    if ("version" in manifest && manifest.version !== MANIFEST_VERSION) {
        errors.push(`version: must be ${MANIFEST_VERSION}, found ${JSON.stringify(manifest.version)}`);
    }
    if ("branch" in manifest && !nonEmpty(manifest.branch)) errors.push("branch: must be a non-empty string");
    if ("commit" in manifest && !(typeof manifest.commit === "string" && COMMIT.test(manifest.commit))) {
        errors.push("commit: must be a 7 to 40 character lowercase hex commit id");
    }
    if ("ranAt" in manifest && !(typeof manifest.ranAt === "string" && DATE_TIME.test(manifest.ranAt) && !Number.isNaN(Date.parse(manifest.ranAt)))) {
        errors.push("ranAt: must be an RFC 3339 date-time");
    }
    if ("artifact" in manifest && !(typeof manifest.artifact === "string" && HTTPS_URL.test(manifest.artifact))) {
        errors.push("artifact: must be the https URL of the CI artifact that holds the files");
    }
    if ("depth" in manifest) oneOf(manifest.depth, DEPTHS, "depth", errors);
    if ("items" in manifest) {
        if (!Array.isArray(manifest.items)) errors.push("items: must be an array");
        else manifest.items.forEach((item, i) => checkItem(item, i, errors));
    }
    return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const file = process.argv[2];
    if (!file) {
        console.error("usage: node evidence-manifest.mjs <manifest.json>");
        process.exit(2);
    }
    let manifest;
    try {
        manifest = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
        console.error(`${file}: ${error.message}`);
        process.exit(2);
    }
    const errors = validateManifest(manifest);
    for (const line of errors) console.error(`${file}: ${line}`);
    if (errors.length === 0) console.log(`${file}: valid evidence manifest, ${manifest.items.length} item(s)`);
    process.exit(errors.length === 0 ? 0 : 1);
}
