// demo.mjs — the click demos: the HTML contract each `*.demo.html` keeps, and
// the `demo` addresses chapters point into them with.
//
// A demo is not a chapter. It carries no `meta` block and names no page, so
// everything the checker knows about it comes from two places: its name, which
// says which page it belongs to, and its `demo-model` script, which lists every
// screen, anchor, walkthrough, and panel key an address may name. The rules are
// devbook-demos.md's; the address is the contract `resources/demo-address.md`.
//
// Dependency-free ESM against node built-ins. The HTML is scanned with regular
// expressions rather than parsed: a demo is generated from one template, and
// what is checked here is markup that template writes the same way every time.

import { readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import {
    CHANGES_ROOT,
    DELTA_FOLDER,
    DEVBOOK_PREFIX,
    changePathParts,
    demoPagePath,
    isDemoPath,
    isPageNamedDemo,
    parseDocument,
    provedByCases,
    resolveType,
    folderKindForPath,
    slugify,
} from "./metadata.mjs";

/** The size a demo aims under. Past it is a warning and never an error. */
export const DEMO_SIZE_TARGET = 500 * 1024;

/** The one script outside the template's managed region, and the file's own metadata. */
export const DEMO_MODEL_ID = "demo-model";
export const DEMO_META_ID = "demo-meta";

const REGION_BEGIN = /<!--\s*template:begin\b[^>]*?-->/gi;
const REGION_END = /<!--\s*template:end\b[^>]*?-->/gi;

/**
 * A sync reader for demo files under `repoRoot`: `(relPath) => text | null`,
 * cached. Sync so a fingerprint can be taken inside the per-document lint.
 */
export function demoReader(repoRoot) {
    const cache = new Map();
    return (relPath) => {
        if (!cache.has(relPath)) {
            let text = null;
            try {
                text = readFileSync(path.join(repoRoot, relPath), "utf8");
            } catch {
                text = null;
            }
            cache.set(relPath, text);
        }
        return cache.get(relPath);
    };
}

// ── Scanning the file ───────────────────────────────────────────────────────

function attribute(attrs, name) {
    const match = new RegExp(`(?:^|\\s)${name}(?:\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+)))?(?=\\s|/|$)`, "i").exec(attrs);
    if (!match) return null;
    return match[1] === undefined ? "" : match[2] ?? match[3] ?? match[4] ?? "";
}

/** Blank `from`–`to` in `text`, keeping every offset. */
const blank = (text, from, to) => text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, " ") + text.slice(to);

/** The template's managed regions, as `[start, end]` offsets. */
function managedRegions(html) {
    const begins = [...html.matchAll(REGION_BEGIN)].map((m) => m.index);
    const ends = [...html.matchAll(REGION_END)].map((m) => m.index);
    const regions = [];
    for (const start of begins) {
        const end = ends.find((offset) => offset > start);
        regions.push([start, end ?? html.length]);
    }
    return regions;
}

/**
 * What the checker reads from one demo. `markup` is the file with comments
 * and script bodies blanked, so markup quoted in either is never scanned as
 * an element.
 */
export function parseDemo(html) {
    const regions = managedRegions(html);
    const inRegion = (offset) => regions.some(([start, end]) => offset >= start && offset < end);

    let markup = html;
    for (const m of html.matchAll(/<!--[\s\S]*?-->/g)) markup = blank(markup, m.index, m.index + m[0].length);

    const scripts = [];
    for (const m of markup.matchAll(/<script\b([^>]*)>/gi)) {
        const open = m.index + m[0].length;
        const close = markup.slice(open).search(/<\/script\s*>/i);
        const end = close === -1 ? html.length : open + close;
        scripts.push({
            offset: m.index,
            id: attribute(m[1], "id"),
            type: attribute(m[1], "type"),
            src: attribute(m[1], "src"),
            body: html.slice(open, end),
            managed: inRegion(m.index),
        });
    }
    for (const script of scripts) {
        const open = markup.indexOf(">", script.offset) + 1;
        markup = blank(markup, open, open + script.body.length);
    }

    // Screens are the `section[data-screen]` elements, each spanning to its
    // matching `</section>`; an anchor belongs to the innermost one around it.
    const screens = [];
    const stack = [];
    const tags = [...markup.matchAll(/<(\/?)section\b([^>]*)>/gi)];
    for (const tag of tags) {
        if (tag[1]) {
            const open = stack.pop();
            if (open) open.end = tag.index;
            continue;
        }
        const entry = { attrs: tag[2], start: tag.index, end: markup.length };
        stack.push(entry);
        if (attribute(tag[2], "data-screen") !== null) {
            entry.screen = { id: attribute(tag[2], "id"), start: tag.index, entry };
            screens.push(entry.screen);
        }
    }
    for (const screen of screens) screen.end = screen.entry.end;

    const anchors = [];
    for (const m of markup.matchAll(/<[a-z][\w-]*\b([^>]*\sdata-anchor\b[^>]*)>/gi)) {
        const value = attribute(m[1], "data-anchor");
        if (value === null) continue;
        const around = screens.filter((s) => m.index >= s.start && m.index < s.end);
        const innermost = around.sort((a, b) => b.start - a.start)[0] ?? null;
        anchors.push({ value, screen: innermost?.id ?? null });
    }

    const variants = new Set();
    for (const m of markup.matchAll(/<[a-z][\w-]*\b([^>]*\sdata-variant\b[^>]*)>/gi)) {
        const value = attribute(m[1], "data-variant");
        if (value) variants.add(value);
    }

    const modelScripts = scripts.filter((s) => s.id === DEMO_MODEL_ID);
    let model = null;
    let modelError = null;
    if (!modelScripts.length) modelError = `has no \`<script type="application/json" id="${DEMO_MODEL_ID}">\``;
    else if (modelScripts.length > 1) modelError = `has ${modelScripts.length} \`${DEMO_MODEL_ID}\` scripts — a demo has one`;
    else {
        try {
            model = normalizeModel(JSON.parse(modelScripts[0].body));
        } catch (error) {
            modelError = `has a \`${DEMO_MODEL_ID}\` that is not valid JSON: ${error.message}`;
        }
    }

    return {
        bytes: Buffer.byteLength(html, "utf8"),
        regions,
        scripts,
        screens: screens.map(({ id }) => id),
        anchors,
        variants,
        model,
        modelError,
        fetches: networkFetches(html),
    };
}

// What a demo may not do: load anything over the network. Every style,
// script, and image is inline, so a URL in a resource attribute, a CSS
// `url()` or `@import`, or a script API that reaches out is a file that does
// not open with the network off.
const REMOTE = /^\s*(?:https?:)?\/\//i;
const RESOURCE_ATTRIBUTES = /<(script|link|img|iframe|source|video|audio|embed|object|track|input|image|use)\b([^>]*)>/gi;

function networkFetches(html) {
    const found = new Set();
    for (const m of html.matchAll(RESOURCE_ATTRIBUTES)) {
        for (const name of ["src", "href", "data", "poster", "xlink:href"]) {
            const value = attribute(m[2], name);
            if (value && REMOTE.test(value)) found.add(`<${m[1].toLowerCase()} ${name}="${value}">`);
        }
        const srcset = attribute(m[2], "srcset");
        if (srcset && srcset.split(",").some((part) => REMOTE.test(part))) found.add(`<${m[1].toLowerCase()} srcset="${srcset}">`);
    }
    for (const m of html.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) {
        if (REMOTE.test(m[2])) found.add(`url(${m[2]})`);
    }
    for (const m of html.matchAll(/@import\s+(['"])([^'"]*)\1/gi)) {
        if (REMOTE.test(m[2])) found.add(`@import "${m[2]}"`);
    }
    for (const m of html.matchAll(/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\s*\(/g)) {
        found.add(`${m[1]}()`);
    }
    for (const m of html.matchAll(/\bimport\s*\(\s*(['"`])([^'"`]*)\1/g)) {
        if (REMOTE.test(m[2])) found.add(`import("${m[2]}")`);
    }
    return [...found];
}

// ── demo-model ──────────────────────────────────────────────────────────────

/** The keys the template reads from `demo-model`, per its authoring reference. */
const MODEL_KEYS = ["app", "screens", "roles", "flags", "settings", "viewports", "variants", "walkthroughs"];

/** A linked walkthrough's `part`, `<scenarios file>.md#<part>`, and the signature it was copied at. */
export const LINKED_PART = /^[^#\s]+\.md#[^#\s]+$/;
const SIGNATURE = /^[0-9a-f]{8}$/;

/**
 * `demo-model`, read in the one shape the template reads — the authoring
 * reference in the comment opening its managed region — into the sets an
 * address resolves against. `screens` is `[{ id, anchors? }]`, each panel
 * switch `[{ key }]`, `walkthroughs` `[{ id, part? | journey?, signature?,
 * steps: [{ screen, anchor?, part?, step?, text }] }]`; `linked` maps each
 * linked walkthrough's id to its `{ part, signature }`, `playthroughs` each
 * playthrough's id to its `{ journey, signature }`. `shape` collects every
 * place the model departs from that; `repeated` every id it lists twice in one
 * place.
 */
export function normalizeModel(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("the model is not a JSON object");
    const shape = [];
    const repeated = [];
    const isText = (value) => typeof value === "string" && value !== "";
    const entries = (name, of) => {
        if (raw[name] === undefined) return [];
        if (Array.isArray(raw[name])) return raw[name];
        shape.push(`\`${name}\` is not a list of ${of}`);
        return [];
    };

    for (const name of Object.keys(raw)) {
        if (!MODEL_KEYS.includes(name)) shape.push(`\`${name}\` is not a key the template reads — it reads ${MODEL_KEYS.map((k) => `\`${k}\``).join(", ")}`);
    }

    const screens = new Map();
    entries("screens", "`{ id, anchors? }` objects").forEach((entry, index) => {
        if (!entry || typeof entry !== "object" || !isText(entry.id)) {
            shape.push(`\`screens\` entry ${index + 1} has no \`id\` — a screen is \`{ id, anchors? }\``);
            return;
        }
        if (screens.has(entry.id)) repeated.push(`screen "${entry.id}"`);
        const own = new Set();
        if (entry.anchors !== undefined && !Array.isArray(entry.anchors)) {
            shape.push(`screen "${entry.id}" has \`anchors\` that is not a list of ids`);
        }
        for (const anchor of Array.isArray(entry.anchors) ? entry.anchors : []) {
            if (!isText(anchor)) {
                shape.push(`screen "${entry.id}" lists an anchor that is not an id`);
                continue;
            }
            if (own.has(anchor)) repeated.push(`anchor "${anchor}" in screen "${entry.id}"`);
            own.add(anchor);
        }
        screens.set(entry.id, own);
    });

    const keyed = (name) => {
        const into = new Set();
        entries(name, "`{ key }` objects").forEach((entry, index) => {
            if (!entry || typeof entry !== "object" || !isText(entry.key)) {
                shape.push(`\`${name}\` entry ${index + 1} has no \`key\``);
                return;
            }
            if (into.has(entry.key)) repeated.push(`${name.replace(/s$/, "")} "${entry.key}"`);
            into.add(entry.key);
        });
        return into;
    };

    // A walkthrough is free, with its own `text` per step; linked: `part`
    // names the journey part it shows, `signature` the journey signature its
    // text was copied at, and each step's `step` the part step it shows; or a
    // playthrough: `journey` names the whole journey it plays end to end, and
    // each step's `part` and `step` the part step it shows. The order of a
    // playthrough's steps is the journey's, checked against it by
    // `linkedWalkthroughs`.
    const walkthroughs = new Map();
    const linked = new Map();
    const playthroughs = new Map();
    entries("walkthroughs", "`{ id, steps }` objects").forEach((entry, index) => {
        if (!entry || typeof entry !== "object" || !isText(entry.id) || !Array.isArray(entry.steps)) {
            shape.push(`\`walkthroughs\` entry ${index + 1} is not \`{ id, steps: [...] }\``);
            return;
        }
        if (walkthroughs.has(entry.id)) repeated.push(`walkthrough "${entry.id}"`);
        const name = `walkthrough "${entry.id}"`;
        const isLinked = entry.part !== undefined;
        const isPlaythrough = entry.journey !== undefined;
        if (isLinked && isPlaythrough) {
            shape.push(`${name} has both \`part\` and \`journey\` — a linked walkthrough shows one part, a playthrough plays the whole journey`);
        }
        if (isLinked && !(isText(entry.part) && LINKED_PART.test(entry.part))) {
            shape.push(`${name} has \`part\` ${JSON.stringify(entry.part)} — a linked walkthrough's \`part\` is \`<scenarios file>.md#<part>\``);
        }
        if (isPlaythrough && !(isText(entry.journey) && LINKED_PART.test(entry.journey))) {
            shape.push(`${name} has \`journey\` ${JSON.stringify(entry.journey)} — a playthrough's \`journey\` is \`<scenarios file>.md#<journey>\``);
        }
        if (entry.signature !== undefined && !(typeof entry.signature === "string" && SIGNATURE.test(entry.signature))) {
            shape.push(`${name} has \`signature\` ${JSON.stringify(entry.signature)} — a journey signature is 8 lowercase hex`);
        }
        if ((isLinked || isPlaythrough) && entry.signature === undefined) {
            shape.push(`${name} is linked by its \`${isLinked ? "part" : "journey"}\` but has no \`signature\` — the journey signature its text was copied at`);
        }
        if (!isLinked && !isPlaythrough && entry.signature !== undefined) {
            shape.push(`${name} has a \`signature\` but no \`part\` or \`journey\` — only a linked walkthrough or a playthrough carries one`);
        }
        const steps = [];
        let previous = 0;
        entry.steps.forEach((step, at) => {
            const where = `${name} step ${at + 1}`;
            if (!step || typeof step !== "object" || !isText(step.screen)) {
                shape.push(`${where} is not \`{ screen, anchor?, text }\``);
            } else if (!isText(step.text)) {
                shape.push(`${where} has no \`text\` — the line the walkthrough shows at that step`);
            }
            if (step?.flags !== undefined && !Array.isArray(step.flags)) {
                shape.push(`${where} has \`flags\` that is not a list of keys`);
            }
            const index = step && typeof step === "object" ? step.step : undefined;
            const part = step && typeof step === "object" ? step.part : undefined;
            if (isLinked) {
                if (!Number.isInteger(index) || index < 1) {
                    shape.push(`${where} has no \`step\` — a linked walkthrough's step names the 1-based index of the part step it shows`);
                } else if (index <= previous) {
                    shape.push(`${where} has \`step\` ${index} after \`step\` ${previous} — a linked walkthrough's \`step\` indexes ascend`);
                } else previous = index;
            } else if (isPlaythrough) {
                if (!isText(part) || part.includes("#")) {
                    shape.push(`${where} has no \`part\` — a playthrough's step names the anchor of the journey part it shows`);
                }
                if (!Number.isInteger(index) || index < 1) {
                    shape.push(`${where} has no \`step\` — a playthrough's step names the 1-based index of the part step it shows`);
                }
            } else if (index !== undefined) {
                shape.push(`${where} has \`step\` but its walkthrough has no \`part\` or \`journey\` — only a linked walkthrough's or a playthrough's steps index a part`);
            }
            if (!isPlaythrough && part !== undefined) {
                shape.push(`${where} has \`part\` but its walkthrough is no playthrough — only a playthrough's steps name a part`);
            }
            steps.push({
                screen: step?.screen ?? null,
                anchor: step?.anchor ?? null,
                role: step?.role ?? null,
                flags: Array.isArray(step?.flags) ? step.flags : [],
                part: isPlaythrough && isText(part) ? part : null,
                step: Number.isInteger(index) ? index : null,
                text: isText(step?.text) ? step.text : null,
            });
        });
        walkthroughs.set(entry.id, steps);
        const signature = typeof entry.signature === "string" ? entry.signature : null;
        if (isLinked && !isPlaythrough && isText(entry.part)) linked.set(entry.id, { part: entry.part, signature });
        if (isPlaythrough && !isLinked && isText(entry.journey)) playthroughs.set(entry.id, { journey: entry.journey, signature });
    });

    if (raw.app !== undefined && (!raw.app || typeof raw.app !== "object" || Array.isArray(raw.app))) {
        shape.push("`app` is not `{ name, home }`");
    }
    const home = raw.app && typeof raw.app === "object" && isText(raw.app.home) ? raw.app.home : null;

    return {
        screens,
        walkthroughs,
        linked,
        playthroughs,
        home,
        variants: keyed("variants"),
        roles: keyed("roles"),
        flags: keyed("flags"),
        settings: keyed("settings"),
        viewports: keyed("viewports"),
        shape,
        repeated,
    };
}

/** Whether `anchor` is one the model lists for `screen`. */
function modelHasAnchor(model, screen, anchor) {
    return Boolean(model.screens.get(screen)?.has(anchor));
}

/**
 * Why the part of an address after `#` does not resolve in `model`, or null
 * when it does — per `resources/demo-address.md`. An empty fragment is the demo
 * as a whole.
 */
export function addressProblem(fragment, model) {
    if (!fragment) return null;
    const [location, query = ""] = fragment.split("?");
    const parts = location.split("/");
    if (parts[0] === "walkthrough") {
        const [, id, step, ...rest] = parts;
        if (!id || rest.length) return `is not a walkthrough address — write \`#walkthrough/<id>[/<step>]\``;
        if (!model.walkthroughs.has(id)) return `names walkthrough "${id}", which \`demo-model\` does not list`;
        if (step !== undefined) {
            const count = model.walkthroughs.get(id).length;
            if (!/^[1-9]\d*$/.test(step) || Number(step) > count) {
                return `names step ${step} of walkthrough "${id}", which has ${count} step(s) counted from 1`;
            }
        }
    } else {
        const [screen, anchor, ...rest] = parts;
        if (rest.length) return `has more than \`<screen>/<anchor>\` before its query`;
        if (!model.screens.has(screen)) return `names screen "${screen}", which \`demo-model\` does not list`;
        if (anchor !== undefined && !modelHasAnchor(model, screen, anchor)) {
            return `names anchor "${anchor}" on screen "${screen}", which \`demo-model\` does not list`;
        }
    }
    for (const pair of query ? query.split("&") : []) {
        const [name, value = ""] = pair.split("=");
        const lists = { role: ["role", model.roles], flags: ["flag", model.flags], vp: ["viewport", model.viewports] }[name];
        if (!lists) return `has query parameter "${name}" — only \`role\`, \`flags\`, and \`vp\` are part of an address`;
        const keys = name === "flags" ? value.split(",").filter(Boolean) : [value];
        for (const key of keys) {
            if (!lists[1].has(key)) return `names ${lists[0]} "${key}", which \`demo-model\` does not list`;
        }
    }
    return null;
}

// ── One file ────────────────────────────────────────────────────────────────

/** Whether a demo's landing place is under `domain/`, the change folder's copy included. */
function landsInDomain(relPath) {
    const target = changePathParts(relPath)?.target ?? relPath;
    return target.startsWith(`${DEVBOOK_PREFIX}domain/`);
}

/** Every rule one demo keeps on its own, as `{ severity, message }` with the path first. */
export function demoFileIssues(relPath, html) {
    const demo = parseDemo(html);
    const issues = [];
    const error = (message) => issues.push({ severity: "error", message: `${relPath} ${message}` });

    // A JSON part is exempt only when it is the one script with its id and is
    // typed as JSON, so a second script reusing the id cannot run code.
    const jsonPart = (script) =>
        (script.id === DEMO_MODEL_ID || script.id === DEMO_META_ID) &&
        script.type?.trim().toLowerCase() === "application/json" &&
        !script.src &&
        demo.scripts.filter((s) => !s.managed && s.id === script.id).length === 1;
    for (const script of demo.scripts) {
        if (script.managed || jsonPart(script)) continue;
        error(
            `has a \`<script${script.id ? ` id="${script.id}"` : ""}>\` outside the template's managed region — ` +
                `the only scripts a demo adds are \`${DEMO_MODEL_ID}\` and its \`${DEMO_META_ID}\`; behaviour comes from the template.`
        );
    }
    for (const fetch of demo.fetches) {
        error(`fetches from the network: ${fetch} — a demo is one file that opens with the network off, every style, script, and image inline.`);
    }
    // The file knows its question and nothing about its lifecycle: `demo-meta`
    // holds `question` alone, per devbook-demos.md.
    const metaScript = demo.scripts.find((s) => s.id === DEMO_META_ID);
    if (metaScript) {
        let meta;
        try {
            meta = JSON.parse(metaScript.body);
        } catch (e) {
            error(`has a \`${DEMO_META_ID}\` that is not valid JSON: ${e.message}`);
        }
        if (meta !== undefined) {
            const extra = meta && typeof meta === "object" && !Array.isArray(meta) ? Object.keys(meta).filter((key) => key !== "question") : [];
            if (typeof meta?.question !== "string" || !meta.question.trim()) {
                error(`has a \`${DEMO_META_ID}\` with no \`question\` — the one question the demo was prototyped to answer.`);
            }
            if (extra.length) {
                error(`has \`${extra.join("`, `")}\` in its \`${DEMO_META_ID}\`, which holds \`question\` and nothing else — the file names no stage, status, verdict, or page; where it sits says which it is.`);
            }
        }
    }
    if (demo.bytes > DEMO_SIZE_TARGET) {
        issues.push({
            severity: "warning",
            message: `${relPath} is ${Math.round(demo.bytes / 1024)} KB, past the ${DEMO_SIZE_TARGET / 1024} KB target — inline SVG, shared markup, or a split into page demos brings it down. A demo may exceed it.`,
        });
    }

    if (demo.modelError) {
        error(`${demo.modelError} — every screen, anchor, and walkthrough an address names is listed there.`);
        return issues;
    }
    const { model } = demo;

    if (landsInDomain(relPath)) {
        const variants = new Set([...demo.variants, ...model.variants]);
        if (variants.size > 1) {
            error(`carries ${variants.size} variants (${[...variants].join(", ")}) — a demo under domain/ carries exactly one, the agreed one; trim the rest before it lands.`);
        }
    }

    for (const entry of model.shape) error(`has a \`${DEMO_MODEL_ID}\` the template cannot read: ${entry}.`);
    for (const entry of model.repeated) error(`lists ${entry} twice in \`${DEMO_MODEL_ID}\`.`);

    const seenScreens = new Set();
    for (const id of demo.screens) {
        if (!id) {
            error(`has a \`section[data-screen]\` with no \`id\` — a screen is addressed by its id.`);
            continue;
        }
        if (seenScreens.has(id)) error(`repeats screen id "${id}" — an address must name one screen.`);
        seenScreens.add(id);
        if (!model.screens.has(id)) error(`has screen "${id}", which \`${DEMO_MODEL_ID}\` does not list.`);
    }

    const seenAnchors = new Set();
    for (const { value, screen } of demo.anchors) {
        const key = `${screen ?? ""}/${value}`;
        if (seenAnchors.has(key)) {
            error(`repeats \`data-anchor\` "${value}"${screen ? ` on screen "${screen}"` : " outside every screen"} — an address must name one element.`);
        }
        seenAnchors.add(key);
        if (!modelHasAnchor(model, screen, value)) {
            error(`has \`data-anchor\` "${value}"${screen ? ` on screen "${screen}"` : ""}, which \`${DEMO_MODEL_ID}\` does not list.`);
        }
    }

    if (model.home !== null && !model.screens.has(model.home)) {
        error(`has \`app.home\` "${model.home}", which \`${DEMO_MODEL_ID}\` does not list as a screen.`);
    }
    // The template keeps a walkthrough only when every step resolves — its
    // screen, anchor, role, and flags — and drops the whole of it otherwise.
    for (const [id, steps] of model.walkthroughs) {
        steps.forEach((step, index) => {
            const { screen, anchor, role, flags } = step;
            if (!screen) return;
            const at = `walkthrough "${id}" step ${index + 1}`;
            if (!model.screens.has(screen)) {
                error(`has ${at} on screen "${screen}", which \`${DEMO_MODEL_ID}\` does not list.`);
            } else if (anchor && !modelHasAnchor(model, screen, anchor)) {
                error(`has ${at} on anchor "${anchor}" of screen "${screen}", which \`${DEMO_MODEL_ID}\` does not list.`);
            }
            if (role != null && !model.roles.has(role)) {
                error(`has ${at} playing role "${role}", which \`${DEMO_MODEL_ID}\` does not list — the template drops the walkthrough.`);
            }
            for (const flag of flags.filter((key) => !model.flags.has(key))) {
                error(`has ${at} switching flag "${flag}", which \`${DEMO_MODEL_ID}\` does not list — the template drops the walkthrough.`);
            }
        });
    }
    return issues;
}

// ── The corpus ──────────────────────────────────────────────────────────────

async function demosUnder(repoRoot, rel) {
    const out = [];
    let entries;
    try {
        entries = await readdir(path.join(repoRoot, rel), { withFileTypes: true });
    } catch {
        return out;
    }
    for (const entry of entries) {
        const child = `${rel}/${entry.name}`;
        if (entry.isDirectory()) {
            if (entry.name !== "_meta") out.push(...(await demosUnder(repoRoot, child)));
        } else if (entry.isFile() && isDemoPath(entry.name)) out.push(child);
    }
    return out;
}

async function changeNames(repoRoot) {
    try {
        const entries = await readdir(path.join(repoRoot, CHANGES_ROOT), { withFileTypes: true });
        return entries.filter((e) => e.isDirectory() && e.name !== "archive").map((e) => e.name).sort();
    } catch {
        return [];
    }
}

/** Every demo in the adopted folders and in each open change's `devbook-delta/`. */
export async function collectDemos(repoRoot, folders) {
    const found = [];
    for (const folder of folders) found.push(...(await demosUnder(repoRoot, folder)));
    for (const name of await changeNames(repoRoot)) {
        found.push(...(await demosUnder(repoRoot, `${CHANGES_ROOT}/${name}/${DELTA_FOLDER}`)));
    }
    return found.sort();
}

/**
 * The `#### Scenario:` slugs one level under each requirement chapter, keyed
 * by `<path>#<slug>`, as `{ inline, proved }`: `inline` the cases spelling out
 * their own Given/When/Then, `proved` the ones a `Proved by:` line points at a
 * journey part.
 */
export function requirementScenarios(relPath, markdown) {
    const folder = folderKindForPath(relPath);
    const { chapters } = parseDocument(markdown);
    const provedLines = new Set(provedByCases(relPath, markdown).filter((c) => c.pointers.length).map((c) => c.line));
    const result = new Map();
    chapters.forEach((chapter, index) => {
        if (!chapter.meta || resolveType(folder, chapter.meta) !== "requirement") return;
        const inline = new Set();
        const proved = new Set();
        for (let i = index + 1; i < chapters.length && chapters[i].level > chapter.level; i++) {
            if (chapters[i].level !== chapter.level + 1 || !/^Scenario:/i.test(chapters[i].text)) continue;
            const into = provedLines.has(chapters[i].line) ? proved : inline;
            into.add(chapters[i].slug);
            into.add(slugify(chapters[i].text.replace(/^Scenario:\s*/i, "")));
        }
        result.set(`${relPath}#${chapter.slug}`, { inline, proved });
    });
    return result;
}

/**
 * Every demo problem across the corpus: each file's own rules, a page-named
 * demo without its page, a demo nothing names, and every `demo` address — on
 * a chapter, a proposal, or a change's `solution.md` — that does not resolve.
 *
 * `holders` is every block that carries a `demo` or a `playthrough` field, as
 * `{ id, path, field?, refs, scenarios, provedBy }`: `field` is `playthrough`
 * for that field's entries, each of which must name a playthrough whole, and
 * `demo` when absent; `scenarios` is the set of inline
 * `#### Scenario:` slugs under it when it is a requirement, and null
 * otherwise; `provedBy` the slugs of its `Proved by:` cases. A holder
 * inside a change resolves a path to the change's own copy of the demo first,
 * since that is the demo the change lands.
 */
export async function demoProblems(repoRoot, folders, holders) {
    const problems = [];
    const read = demoReader(repoRoot);
    const demos = await collectDemos(repoRoot, folders);

    // A change's `solution.md` is no chapter and is not indexed, but its file
    // block may name the demo the approach is shown in.
    for (const name of await changeNames(repoRoot)) {
        const relPath = `${CHANGES_ROOT}/${name}/solution.md`;
        let markdown;
        try {
            markdown = await readFile(path.join(repoRoot, relPath), "utf8");
        } catch {
            continue;
        }
        const file = parseDocument(markdown).chapters.find((c) => c.level === 1);
        const refs = file?.meta?.demo;
        if (refs != null) holders.push({ id: relPath, path: relPath, refs: Array.isArray(refs) ? refs : [refs], scenarios: null });
    }

    for (const relPath of demos) {
        for (const issue of demoFileIssues(relPath, read(relPath) ?? "")) problems.push({ ...issue, path: relPath });
    }

    // Where a reference made from `holderPath` lands: the change's own copy of
    // the demo when the holder is in a change that carries one, else the file.
    const resolveFile = (holderPath, target) => {
        const change = changePathParts(holderPath);
        if (change && target.startsWith(DEVBOOK_PREFIX)) {
            const copy = `${CHANGES_ROOT}/${change.name}/${DELTA_FOLDER}/${target.slice(DEVBOOK_PREFIX.length)}`;
            if (read(copy) != null) return copy;
        }
        return read(target) != null ? target : null;
    };

    const named = new Set();
    for (const holder of holders) {
        const field = holder.field ?? "demo";
        for (const ref of holder.refs) {
            const raw = String(ref);
            const hash = raw.indexOf("#");
            const target = hash === -1 ? raw : raw.slice(0, hash);
            const fragment = hash === -1 ? "" : raw.slice(hash + 1);
            const at = `${holder.id} has \`${field}\` "${raw}"`;
            if (!isDemoPath(target)) {
                problems.push({ severity: "error", path: holder.path, message: `${at}, which does not name a demo — the path ends in \`.demo.html\`, or is a context's \`demo.html\`.` });
                continue;
            }
            const file = resolveFile(holder.path, target);
            if (!file) {
                problems.push({ severity: "error", path: holder.path, message: `${at}, but ${target} does not exist.` });
                continue;
            }
            named.add(file);
            if (file !== target) named.add(target);
            const demo = parseDemo(read(file));
            if (!demo.model) continue; // the file's own lint reports the missing model
            // A `playthrough` entry names one whole playthrough, from its
            // first step and in the panel's default state: the host that shows
            // it on the page starts it there.
            if (field === "playthrough") {
                const id = /^walkthrough\/([^/?]+)$/.exec(fragment)?.[1];
                if (!id) {
                    problems.push({ severity: "error", path: holder.path, message: `${at}, which is no playthrough address — write \`<demo>#walkthrough/<id>\`, with no step and no query.` });
                } else if (!demo.model.playthroughs.has(id)) {
                    problems.push({
                        severity: "error",
                        path: holder.path,
                        message: demo.model.walkthroughs.has(id)
                            ? `${at}, whose walkthrough "${id}" in ${file} plays no journey — a playthrough names its journey with \`journey\`; a single screen or part belongs in \`demo\`.`
                            : `${at}, which does not resolve in ${file}: \`demo-model\` lists no walkthrough "${id}".`,
                    });
                }
                continue;
            }
            const why = addressProblem(fragment, demo.model);
            if (why) {
                problems.push({ severity: "error", path: holder.path, message: `${at}, which does not resolve in ${file}: the address ${why}.` });
                continue;
            }
            // A requirement writes a walkthrough by hand only for an inline
            // case: one linked to a part, or one beside a `Proved by:` case,
            // is derived from the part and redundant here.
            if (holder.scenarios && fragment.startsWith("walkthrough/")) {
                const id = fragment.split("?")[0].split("/")[1];
                const proved = holder.provedBy?.size > 0;
                if (demo.model.linked.has(id)) {
                    problems.push({
                        severity: "warning",
                        path: holder.path,
                        message: `${at}, a linked walkthrough written by hand — a requirement's linked walkthroughs are derived from its \`Proved by:\` lines; remove the entry.`,
                    });
                } else if (!holder.scenarios.has(id)) {
                    problems.push({
                        severity: proved ? "warning" : "error",
                        path: holder.path,
                        message: proved
                            ? `${at}, whose walkthrough "${id}" matches no inline \`#### Scenario:\` under the requirement — a \`Proved by:\` case's walkthroughs are derived from the walkthroughs linked to its part, so only an inline case's is written by hand; remove the entry.`
                            : `${at}, whose walkthrough "${id}" matches no \`#### Scenario:\` under the requirement — a requirement's free walkthrough plays one of its own scenarios and carries that scenario's slug.`,
                    });
                }
            }
        }
    }

    // A demo in a change has its page when the change carries it or the
    // devbook already holds it at the path the demo lands beside.
    const pageExists = (candidate) => {
        if (read(candidate) != null) return true;
        const target = changePathParts(candidate)?.target;
        return Boolean(target && read(target) != null);
    };
    for (const relPath of demos) {
        const page = demoPagePath(relPath);
        if (pageExists(page)) continue;
        const shown = changePathParts(page)?.target ?? page;
        if (isPageNamedDemo(relPath)) {
            problems.push({
                severity: "error",
                path: relPath,
                message: `${relPath} is named for ${shown}, which does not exist — a page-named demo sits beside its page and moves with it on a split.`,
            });
        } else if (!named.has(relPath) && !named.has(changePathParts(relPath)?.target)) {
            problems.push({
                severity: "error",
                path: relPath,
                message: `${relPath} has no page beside it and no chapter's \`demo\` field names it — a demo not named for a page belongs to the chapters that name it, so name it from one or remove it.`,
            });
        }
    }
    return problems;
}

// ── Linked walkthroughs ─────────────────────────────────────────────────────

/**
 * The scenario tools beside this folder — `.devbook/_tools/scenarios/` in an
 * installed repository, `tools/scenarios/` in the plugin — or null where they
 * are not installed. Loaded only when a demo links a walkthrough to a part.
 */
let scenarioTools;
async function loadScenarioTools() {
    if (scenarioTools === undefined) {
        try {
            const [parse, signature] = await Promise.all([
                import(new URL("../scenarios/parse.mjs", import.meta.url).href),
                import(new URL("../scenarios/signature.mjs", import.meta.url).href),
            ]);
            scenarioTools = { parse, signature };
        } catch {
            scenarioTools = null;
        }
    }
    return scenarioTools;
}

/**
 * The journey a linked walkthrough's `part` names. `filePart` is the scenarios
 * file — a repository path, or a path from the demo's folder, its landing
 * place when the demo sits in a change — and `anchor` the part's own. `files`
 * maps a scenarios file's path to its journeys, each `{ id, parts: [{ anchor
 * }] }`. Returns `{ path, journey }`, or `{ error }`.
 */
export function resolveLinkedPart(demoPath, filePart, anchor, files) {
    let target = filePart;
    if (!filePart.startsWith(DEVBOOK_PREFIX)) {
        const from = changePathParts(demoPath)?.target ?? demoPath;
        target = path.posix.join(path.posix.dirname(from), filePart);
    }
    const journeys = files.get(target);
    if (!journeys) return { error: `${target} is not a scenarios file` };
    const journey = journeys.find((candidate) => candidate.parts.some((part) => part.anchor === anchor));
    if (!journey) {
        const anchors = journeys.flatMap((candidate) => candidate.parts.map((part) => part.anchor)).join(", ") || "none";
        return { error: `${target} has no part "#${anchor}" — parts: ${anchors}` };
    }
    return { path: target, journey };
}

/**
 * The journey a playthrough's `journey` names, resolved as `resolveLinkedPart`
 * resolves a part: `filePart` the scenarios file, `anchor` the journey's own.
 * Returns `{ path, journey }`, or `{ error }`.
 */
export function resolveLinkedJourney(demoPath, filePart, anchor, files) {
    let target = filePart;
    if (!filePart.startsWith(DEVBOOK_PREFIX)) {
        const from = changePathParts(demoPath)?.target ?? demoPath;
        target = path.posix.join(path.posix.dirname(from), filePart);
    }
    const journeys = files.get(target);
    if (!journeys) return { error: `${target} is not a scenarios file` };
    const journey = journeys.find((candidate) => candidate.id === `${target}#${anchor}`);
    if (!journey) {
        const anchors = journeys.map((candidate) => candidate.id.slice(candidate.id.indexOf("#") + 1)).join(", ") || "none";
        return { error: `${target} has no journey "#${anchor}" — journeys: ${anchors}` };
    }
    return { path: target, journey };
}

/**
 * Where each step of a playthrough departs from the journey it plays, given
 * `parts`, the parsed journey's parts in order, each `{ anchor, steps }`:
 * a step naming no part of the journey or no step of its part, a step out of
 * the journey's order, or text that is not its part step's. Returns
 * `[{ at, step, kind, message, target? }]` — `kind` `shape`, `order`, or
 * `text` — and `unplayed`, the anchors of the parts no step shows.
 */
export function playthroughDepartures(steps, parts, collapse) {
    const departures = [];
    const played = new Set();
    let previous = [-1, 0];
    steps.forEach((step, index) => {
        if (step.part === null || step.step === null) return; // the model's shape check reports it
        const at = index + 1;
        const partIndex = parts.findIndex((p) => p.anchor === step.part);
        if (partIndex === -1) {
            departures.push({ at, kind: "shape", message: `names part "#${step.part}", which the journey does not have — parts: ${parts.map((p) => p.anchor).join(", ") || "none"}` });
            return;
        }
        const target = parts[partIndex].steps[step.step - 1];
        if (!target) {
            departures.push({ at, kind: "shape", message: `names step ${step.step} of part "#${step.part}", which has ${parts[partIndex].steps.length} step(s) counted from 1` });
            return;
        }
        played.add(step.part);
        const [lastPart, lastStep] = previous;
        if (partIndex < lastPart || (partIndex === lastPart && step.step <= lastStep)) {
            departures.push({ at, kind: "order", message: `plays part "#${step.part}" step ${step.step} after part "#${parts[lastPart].anchor}" step ${lastStep} — a playthrough plays the journey in its own order` });
        } else previous = [partIndex, step.step];
        if (step.text !== null && !stepTextMatches(step.text, target, collapse)) {
            departures.push({ at, kind: "text", target, message: "" });
        }
    });
    return { departures, unplayed: parts.map((p) => p.anchor).filter((anchor) => !played.has(anchor)) };
}

/** Whether a linked step's embedded text is its part step's, with or without the keyword. */
export function stepTextMatches(text, target, collapse) {
    const shown = collapse(text).replace(/^\*\*(Given|When|Then|And)\*\*/, "$1");
    return shown === target.text || (target.keyword !== null && shown === `${target.keyword} ${target.text}`);
}

/**
 * Every linked walkthrough across the corpus, checked against the journey
 * part its `part` names, per devbook-demos.md: the part resolves,
 * each step's `step` lies within the part's steps, the `signature` is the
 * journey's current one — else the walkthrough is stale — and each step's
 * embedded `text` is the text of the part step it names — else it drifted.
 *
 * `register` is the journey register the graph build writes `scenarios.json`
 * from, `[{ id, path, anchor, parts: [{ anchor }] }]`. Returns `{ problems,
 * links, plays }`, `links` every linked walkthrough of a demo under `domain/`
 * outside a change as `{ demo, id, part }`, `part` the resolved `<file
 * path>#<anchor>` — what a `Proved by:` requirement's `demo` entries are
 * derived from — and `plays` every playthrough there as `{ demo, id, journey
 * }`, `journey` the resolved journey address a feature's `playthrough` is
 * held to.
 *
 * A playthrough is checked the same way against its whole journey: it
 * resolves, each step names a part and a step of it, the steps follow the
 * journey's order, the text is the part step's, the signature is current, and
 * a part no step shows is warned, since a playthrough plays end to end.
 */
export async function linkedWalkthroughs(repoRoot, folders, register = []) {
    const problems = [];
    const links = [];
    const plays = [];
    const read = demoReader(repoRoot);
    const files = new Map();
    for (const journey of register) files.set(journey.path, [...(files.get(journey.path) ?? []), journey]);
    const parsed = new Map();
    const parseJourney = async (tools, resolved) => {
        if (!parsed.has(resolved.journey.id)) {
            let found = null;
            try {
                const file = tools.parse.parseScenariosFile(await readFile(path.join(repoRoot, resolved.path), "utf8"), resolved.path);
                const journey = file.journeys.find((candidate) => candidate.id === resolved.journey.id);
                found = journey ? { journey, signature: await tools.signature.journeySignature(journey, repoRoot, tools.parse.SCENARIO_FOLDER) } : null;
            } catch {
                found = null;
            }
            parsed.set(resolved.journey.id, found);
        }
        return parsed.get(resolved.journey.id);
    };

    for (const relPath of await collectDemos(repoRoot, folders)) {
        const demo = parseDemo(read(relPath) ?? "");
        if (!demo.model?.linked.size && !demo.model?.playthroughs.size) continue;
        const derivable = !changePathParts(relPath) && landsInDomain(relPath);
        let unchecked = false;

        for (const [id, { journey: address, signature }] of demo.model.playthroughs) {
            if (!LINKED_PART.test(address)) continue; // the model's shape check reports it
            const at = `${relPath} has playthrough "${id}" with \`journey\` "${address}"`;
            const hash = address.indexOf("#");
            const resolved = resolveLinkedJourney(relPath, address.slice(0, hash), address.slice(hash + 1), files);
            if (resolved.error) {
                problems.push({ severity: "error", path: relPath, message: `${at}, which names no journey: ${resolved.error}.` });
                continue;
            }
            if (derivable) plays.push({ demo: relPath, id, journey: resolved.journey.id });
            const tools = await loadScenarioTools();
            if (!tools) {
                unchecked = true;
                continue;
            }
            const found = await parseJourney(tools, resolved);
            if (!found) continue;
            const stale = signature !== null && signature !== found.signature;
            if (stale) {
                problems.push({
                    severity: "warning",
                    path: relPath,
                    message: `${relPath} has playthrough "${id}" at signature ${signature}, but ${resolved.journey.id} is at ${found.signature} — it is stale until \`/prototype\` re-copies its text from the journey.`,
                });
            }
            const { departures, unplayed } = playthroughDepartures(demo.model.walkthroughs.get(id), found.journey.parts, tools.parse.collapse);
            for (const departure of departures) {
                const where = `${relPath} has playthrough "${id}" step ${departure.at}`;
                if (departure.kind !== "text") {
                    problems.push({ severity: "error", path: relPath, message: `${where}, which ${departure.message}.` });
                    continue;
                }
                const step = demo.model.walkthroughs.get(id)[departure.at - 1];
                const says = departure.target.keyword ? `${departure.target.keyword} ${departure.target.text}` : departure.target.text;
                problems.push({
                    severity: stale ? "warning" : "error",
                    path: relPath,
                    message:
                        `${where} drifted from part "#${step.part}" step ${step.step}: it shows ${JSON.stringify(step.text)}, the part says ${JSON.stringify(says)} — ` +
                        (stale ? "re-copy the text with the signature." : "the embedded text is a copy of the part step and is never edited in the demo."),
                });
            }
            if (unplayed.length) {
                problems.push({
                    severity: "warning",
                    path: relPath,
                    message: `${relPath} has playthrough "${id}", which shows no step of part(s) ${unplayed.map((a) => `"#${a}"`).join(", ")} of ${resolved.journey.id} — a playthrough plays its journey end to end.`,
                });
            }
        }

        for (const [id, { part, signature }] of demo.model.linked) {
            if (!LINKED_PART.test(part)) continue; // the model's shape check reports it
            const at = `${relPath} has walkthrough "${id}" with \`part\` "${part}"`;
            const hash = part.indexOf("#");
            const anchor = part.slice(hash + 1);
            const resolved = resolveLinkedPart(relPath, part.slice(0, hash), anchor, files);
            if (resolved.error) {
                problems.push({ severity: "error", path: relPath, message: `${at}, which names no journey part: ${resolved.error}.` });
                continue;
            }
            if (derivable) links.push({ demo: relPath, id, part: `${resolved.path}#${anchor}` });

            const tools = await loadScenarioTools();
            if (!tools) {
                unchecked = true;
                continue;
            }
            const found = await parseJourney(tools, resolved);
            const partSteps = found?.journey.parts.find((p) => p.anchor === anchor)?.steps;
            if (!partSteps) continue;

            const stale = signature !== null && signature !== found.signature;
            if (stale) {
                problems.push({
                    severity: "warning",
                    path: relPath,
                    message: `${relPath} has linked walkthrough "${id}" at signature ${signature}, but ${resolved.journey.id} is at ${found.signature} — it is stale until \`/prototype\` re-copies its text from the part.`,
                });
            }
            demo.model.walkthroughs.get(id).forEach((step, index) => {
                if (step.step === null) return; // the model's shape check reports it
                const where = `${relPath} has walkthrough "${id}" step ${index + 1}`;
                const target = partSteps[step.step - 1];
                if (!target) {
                    problems.push({ severity: "error", path: relPath, message: `${where} on part step ${step.step}, but "${part}" has ${partSteps.length} step(s) counted from 1.` });
                    return;
                }
                if (step.text === null || stepTextMatches(step.text, target, tools.parse.collapse)) return;
                // Under the journey's current signature the copy cannot have
                // moved with the journey, so the text was edited in the demo.
                const says = target.keyword ? `${target.keyword} ${target.text}` : target.text;
                problems.push({
                    severity: stale ? "warning" : "error",
                    path: relPath,
                    message:
                        `${where} drifted from part step ${step.step}: it shows ${JSON.stringify(step.text)}, the part says ${JSON.stringify(says)} — ` +
                        (stale ? "re-copy the text with the signature." : "the embedded text is a copy of the part step and is never edited in the demo."),
                });
            });
        }
        if (unchecked) {
            problems.push({
                severity: "warning",
                path: relPath,
                message: `${relPath} links walkthroughs to journeys, but the scenario tools are not installed beside devbook-meta, so their steps, signatures, and text go unchecked — run devbook:init.`,
            });
        }
    }
    return { problems, links, plays };
}
