// prose-budget.mjs — the three-level spec's prose checks, and the length of a
// decision record's standing choice.
//
// A bounded context specifies at three short levels, per the *Three-level
// spec* section of `.devbook/architecture/adr/0088-chapter-schema.md`: a feature says
// what a person can do and why, a requirement is one SHALL sentence and its
// cases, a journey walks one flow. `proseIssues` measures the first two.
//
// - A `feature` lead over `prose.feature-lead` words, a `sub-feature` over
//   `prose.sub-feature`. Fenced blocks — the flow, a `meta` block — and
//   headings do not count.
// - Feature prose naming a code span, a file name, a decision or debt record
//   path, or an endpoint: the mechanism is the context's `context.md`, and the
//   record is reached through `related`.
// - Feature prose using a promise word — SHALL, must, never, always, cannot,
//   refuse: a promise is a requirement.
// - A `requirement` of more than one sentence, or its SHALL sentence over
//   `prose.shall` words.
// - A `#### Scenario:` over `prose.scenario` words, or a Given, When, or Then
//   step joining two clauses.
//
// Each finding is a warning at `policy["prose.level"]` 1, the default, and an
// error at 2. The level is read from the committed `.devbook/config.json`
// only: no overlay may set it. A budget absent or malformed is its default.
//
// `standingChoiceIssues` holds a record under `architecture/adr/` to its own limit, per
// devbook-architecture.md. That limit is the rule's and no policy value, and a choice
// over it is a warning at every level.

import { ARCHITECTURE_RULE, decisionFileKind, parseDocument } from "./metadata.mjs";

/** The most words a decision record's standing choice runs to, per devbook-architecture.md. */
export const STANDING_CHOICE_WORDS = 100;

export const PROSE_DEFAULTS = Object.freeze({ level: 1, "feature-lead": 120, "sub-feature": 60, shall: 40, scenario: 45 });

const BUDGETS = ["feature-lead", "sub-feature", "shall", "scenario"];

/** The effective prose policy of a parsed `.devbook/config.json`, or of none. */
export function prosePolicyOf(config) {
    const policy = config?.policy ?? {};
    const level = policy["prose.level"];
    const result = { ...PROSE_DEFAULTS, level: level === 1 || level === 2 ? level : PROSE_DEFAULTS.level };
    for (const key of BUDGETS) {
        const value = policy[`prose.${key}`];
        if (Number.isInteger(value) && value >= 1) result[key] = value;
    }
    return result;
}

const PROMISE = /\b(shall|must|never|always|cannot|refus(?:e|es|ed|ing))\b/gi;
const MECHANISM = [
    ["a code span", /`[^`\n]+`/g],
    ["a decision or debt record", /\b(?:adr|tdr)\/[\w.-]+/gi],
    ["a file name", /\b[\w-]+(?:\.[\w-]+)*\.(?:md|mjs|cjs|js|jsx|ts|tsx|cs|csproj|sln|json|ya?ml|py|sql|html|css|scss|sh|ps1|dsl|xml|toml)\b/gi],
    ["an endpoint", /\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/\S*|(?:^|[\s(])\/[\w{}:-]+\/[\w{}:./-]*/g],
];
const STEP = /^\s*[-*]\s+\*\*(Given|When|Then)\*\*\s+(.*)$/i;
const TWO_CLAUSES = /;|,\s*(?:and|but|or|then|so)\b|\band then\b/i;

/**
 * The prose a reader sees in a run of lines: fenced blocks dropped, a link
 * reduced to its visible text, headings and HTML comments gone.
 */
function visibleProse(lines) {
    const kept = [];
    let fence = null;
    for (const line of lines) {
        const marker = /^\s*(`{3,}|~{3,})/.exec(line);
        if (fence) {
            if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
            continue;
        }
        if (marker) {
            fence = marker[1];
            continue;
        }
        if (/^\s*#{1,6}\s/.test(line)) continue;
        kept.push(line);
    }
    return kept
        .join("\n")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
}

const countWords = (text) => (text.match(/[^\s]*[\p{L}\p{N}][^\s]*/gu) ?? []).length;

function sentences(text) {
    const flat = text
        .split(/\n\s*\n/)
        .map((p) => p.replace(/^\s*>\s?/gm, "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
    return flat.flatMap((p) => p.split(/(?<=[.!?])\s+(?=[\p{Lu}"'(`*])/u)).filter((s) => countWords(s) > 0);
}

/**
 * The prose issues of one document. `chapters` is `parseDocument`'s list;
 * omitted, the document is parsed here. Each issue carries `code`, `severity`,
 * `anchor` (the chapter's slug) and `message`, which opens with no address so
 * the caller prefixes its own.
 */
export function proseIssues(relPath, markdown, policy = PROSE_DEFAULTS, chapters = null) {
    const lines = markdown.split(/\r?\n/);
    const list = chapters ?? parseDocument(markdown).chapters;
    const severity = policy.level >= 2 ? "error" : "warning";
    const issues = [];
    const report = (chapter, code, message) =>
        issues.push({ code, severity, anchor: chapter.slug, line: chapter.line, message: `${message} See ${code === "prose.feature-lead" || code === "prose.sub-feature" ? "devbook-domain-features.md" : "devbook-domain-behaviour.md"}.` });

    list.forEach((chapter, i) => {
        const end = i + 1 < list.length ? list[i + 1].line - 1 : lines.length;
        const own = visibleProse(lines.slice(chapter.line, end));
        const type = chapter.meta?.type;

        if (type === "feature" || type === "sub-feature") {
            const key = type === "feature" ? "feature-lead" : "sub-feature";
            const count = countWords(own);
            if (count > policy[key]) {
                report(chapter, key, `${type === "feature" ? "feature lead" : "sub-feature"} runs ${count} words, over \`prose.${key}\` ${policy[key]}: say what a person can do and why, and leave the rest to the requirements and \`context.md\`.`);
            }
            const named = MECHANISM.flatMap(([what, re]) => [...own.matchAll(re)].map((m) => `${what} (${m[0].trim()})`));
            if (named.length) {
                report(chapter, "feature-mechanism", `feature prose names ${named.slice(0, 3).join(", ")}${named.length > 3 ? `, and ${named.length - 3} more` : ""}: the mechanism belongs in \`context.md\` and a decision record in \`related\`.`);
            }
            const promises = [...new Set([...own.matchAll(PROMISE)].map((m) => m[0]))];
            if (promises.length) {
                report(chapter, "feature-promise", `feature prose uses the promise word${promises.length > 1 ? "s" : ""} ${promises.map((w) => `"${w}"`).join(", ")}: a promise is a \`### Requirement:\` in \`requirements.md\`.`);
            }
        }

        if (type === "requirement") {
            const said = sentences(own);
            if (said.length > 1) {
                report(chapter, "requirement-sentences", `requirement has ${said.length} sentences: it is one SHALL sentence, and a second promise is a requirement of its own.`);
            }
            for (const sentence of said.filter((s) => /\bshall\b/i.test(s))) {
                const count = countWords(sentence);
                if (count > policy.shall) report(chapter, "shall-sentence", `SHALL sentence runs ${count} words, over \`prose.shall\` ${policy.shall}.`);
            }
        }

        if (!chapter.meta && chapter.level === 4 && /^Scenario:/i.test(chapter.text)) {
            const count = countWords(own);
            if (count > policy.scenario) {
                report(chapter, "scenario", `scenario runs ${count} words, over \`prose.scenario\` ${policy.scenario}: a case is the name of its test, one clause per step.`);
            }
            const joined = own
                .split("\n")
                .map((line) => STEP.exec(line))
                .filter((m) => m && TWO_CLAUSES.test(m[2]))
                .map((m) => m[1]);
            if (joined.length) {
                report(chapter, "scenario-step", `${joined.map((w) => `**${w}**`).join(", ")} step${joined.length > 1 ? "s join" : " joins"} two clauses: one clause per Given, When, and Then; a second outcome is a case of its own.`);
            }
        }
    });
    return issues;
}

/**
 * A decision record's standing choice over its word limit, always a warning.
 * The choice is the `## Decision` section where the record has one, else the text
 * between the title and the first section. Tables and lists count; fenced
 * blocks — the `meta` block, a diagram — and headings do not.
 */
export function standingChoiceIssues(relPath, markdown, { fileMeta, chapters } = parseDocument(markdown)) {
    if (decisionFileKind(relPath, fileMeta) !== "record") return [];
    const decision = chapters.findIndex(({ level, text }) => level === 2 && /^decision$/i.test(text));
    const at = decision >= 0 ? decision : chapters.findIndex(({ level }) => level === 1);
    if (at < 0) return [];
    const next = chapters.slice(at + 1).find(({ level }) => level <= 2);
    const count = countWords(visibleProse(markdown.split(/\r?\n/).slice(chapters[at].line, next ? next.line - 1 : undefined)));
    if (count <= STANDING_CHOICE_WORDS) return [];
    const where = decision >= 0 ? "in its `## Decision` section" : "between its title and its first section";
    return [{
        severity: "warning",
        message: `states its choice in ${count} words ${where}, over ${STANDING_CHOICE_WORDS}: say what stands in one or two sentences, and move the detail into \`## Why\` or \`## Consequences\`. See ${ARCHITECTURE_RULE}.`,
    }];
}
