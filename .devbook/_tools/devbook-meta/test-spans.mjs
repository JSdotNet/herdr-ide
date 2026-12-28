// test-spans.mjs — the lines of a file the test a `tests` entry names takes up,
// so a changed line can be told to be inside that test or outside it.
// See `.devbook/architecture/adr/0098-c4-model.md`.
//
// No parser and no test runner is involved. A scan blanks out comments, masks
// literals, and pairs the brackets, and a test is found by its declaration in
// what is left.

import { parseTestReference } from "./metadata.mjs";

/** Runners whose selector starts with a file path, by the separator of what follows it. */
const PATH_RUNNERS = { playwright: "#", vitest: "#", jest: "#", k6: "#", node: "#", pytest: "::" };
const DOTNET_FILE = /\.(cs|fs|vb)$/i;

/**
 * What one `tests` entry names, as `{ runner, file, names, title }`: `file`
 * the path its selector starts with, or null for a runner that addresses no
 * file; `names` the dotted or `::` segments, outermost first; `title` the test
 * title of a spec runner, or null. Null for a malformed entry.
 */
export function testTarget(entry) {
    const parsed = parseTestReference(entry);
    if (!parsed) return null;
    const { runner, selector } = parsed;
    const target = { runner, file: null, names: [], title: null };
    const head = selector.split(/#|::/)[0].trim();
    const separator = PATH_RUNNERS[runner] ?? (runner !== "dotnet" && /[\\/]/.test(head) ? "#" : null);
    if (separator) {
        const at = selector.indexOf(separator);
        const rest = at === -1 ? "" : selector.slice(at + separator.length).trim();
        target.file = (at === -1 ? selector : selector.slice(0, at)).trim().replace(/\\/g, "/").replace(/^\.\//, "");
        if (separator === "::") target.names = rest.replace(/\[.*\]$/, "").split("::").map((name) => name.trim()).filter(Boolean);
        else target.title = rest || null;
    } else {
        target.names = selector.replace(/\(.*$/, "").split(/[.+#]|::/).map((name) => name.trim()).filter(Boolean);
    }
    return target;
}

/** Whether `target`'s runner could hold its test in the file `rel`, judged by the path alone. */
export function mayHold(target, rel) {
    if (target.file) return rel === target.file || rel.endsWith(`/${target.file}`);
    return target.names.length > 0 && (target.runner !== "dotnet" || DOTNET_FILE.test(rel));
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WORD = "[\\p{L}\\p{N}_]";
const holdsWord = (text, name) => new RegExp(`(?<!${WORD})${escape(name)}(?!${WORD})`, "u").test(text);

/** What stands for each character of a literal in a scanned text. */
const LITERAL = "\x01";
const CLOSES = { ")": "(", "]": "[", "}": "{" };

/**
 * Where the literal or comment that opens at `at` ends, as `{ end, comment }`
 * with `end` exclusive, or null when none opens there.
 */
function skipFrom(text, at, language) {
    const char = text[at];
    if (!"\"'`/#$@".includes(char)) return null;
    const match = (pattern) => {
        pattern.lastIndex = at;
        return pattern.exec(text);
    };
    const until = (mark, from) => {
        const found = text.indexOf(mark, from);
        return found === -1 ? text.length : found + mark.length;
    };
    const line = () => ({ end: at + match(/[^\n]*/y)[0].length, comment: true });
    if (language === "py") {
        if (char === "#") return line();
        const quote = match(/"""|'''/y)?.[0];
        if (quote) return { end: until(quote, at + 3) };
    } else if (char === "/") {
        // JSX text is not told apart, so an address in it is no comment.
        if (text[at + 1] === "/") return language === "js" && text[at - 1] === ":" ? null : line();
        if (text[at + 1] === "*") return { end: until("*/", at + 2), comment: true };
    }
    if (language === "cs") {
        if (char === "#" && text.slice(text.lastIndexOf("\n", at) + 1, at).trim() === "") return line();
        const raw = match(/\$*("{3,})/y);
        if (raw) return { end: until(raw[1], at + raw[0].length) };
        const verbatim = match(/(?:\$@|@\$?)"(?:[^"]|"")*"?/y);
        if (verbatim) return { end: at + verbatim[0].length };
    }
    if (language === "js") {
        if (char === "`") return { end: templateEnd(text, at) };
        // In JSX, `/>` closes a tag, and a quote inside a word is an apostrophe.
        if (char === "'" && /[\p{L}\p{N}]/u.test(text[at - 1] ?? "")) return null;
        if (char === "/" && text[at + 1] !== ">" && /(^|[(,=:[!&|?{};>]|\breturn)\s*$/.test(text.slice(Math.max(0, at - 80), at))) {
            const regex = match(/\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/[a-z]*/y);
            if (regex) return { end: at + regex[0].length };
        }
    }
    if (char === '"') return { end: at + match(/"(?:\\[^]|[^"\\\n])*"?/y)[0].length };
    if (char === "'") return { end: at + match(/'(?:\\[^]|[^'\\\n])*'?/y)[0].length };
    return null;
}

/** The end of the template literal at `at`, the literals inside its substitutions included. */
function templateEnd(text, at) {
    let n = at + 1;
    while (n < text.length) {
        if (text[n] === "\\") n += 2;
        else if (text[n] === "`") return n + 1;
        else if (text[n] === "$" && text[n + 1] === "{") {
            let depth = 1;
            n += 2;
            while (n < text.length && depth) {
                const skip = skipFrom(text, n, "js");
                if (skip) {
                    n = skip.end;
                    continue;
                }
                if (text[n] === "{") depth++;
                if (text[n] === "}") depth--;
                n++;
            }
        } else n++;
    }
    return text.length;
}

/**
 * `text` as `code`, of the same length, with its comments blanked, its literals
 * masked, and its newlines kept; `match` from each bracket to its partner;
 * `inside`, the innermost bracket open at each offset, -1 for none; and
 * `literals`, the `[from, end]` of each.
 */
function scan(text, language) {
    const parts = [];
    const literals = [];
    let plain = 0;
    for (let n = 0; n < text.length; ) {
        const skip = skipFrom(text, n, language);
        if (!skip) {
            n++;
            continue;
        }
        parts.push(text.slice(plain, n), text.slice(n, skip.end).replace(/[^\n]/g, skip.comment ? " " : LITERAL));
        if (!skip.comment) literals.push([n, skip.end]);
        n = plain = skip.end;
    }
    const code = parts.join("") + text.slice(plain);
    const match = new Map();
    const inside = new Int32Array(code.length + 1).fill(-1);
    const open = [];
    for (let n = 0; n < code.length; n++) {
        if (code[n] in CLOSES && open.length && code[open.at(-1)] === CLOSES[code[n]]) {
            const from = open.pop();
            match.set(from, n);
            match.set(n, from);
        }
        inside[n] = open.at(-1) ?? -1;
        if ("([{".includes(code[n])) open.push(n);
    }
    return { code, literals, match, inside };
}

// ── C# ─────────────────────────────────────────────────────────────────────

/** The first character of the member declared at `at`, its attributes included. */
function memberStart({ code, match }, at) {
    let n = at - 1;
    while (n >= 0 && !";{}".includes(code[n])) n = (")]".includes(code[n]) ? (match.get(n) ?? n) : n) - 1;
    return n + 1 + code.slice(n + 1).search(/\S/);
}

/** The last character of the member declared at `at`, and the brace its body opens with, or -1. */
function memberEnd({ code, match }, at) {
    let expression = false;
    for (let n = at; n < code.length; n++) {
        if (code[n] === ";") return { end: n, body: -1 };
        if (code[n] === "}") return { end: n - 1, body: -1 };
        if (code[n] === "=" && code[n + 1] === ">") expression = true;
        if (code[n] === "{" && !expression) return { end: match.get(n) ?? code.length - 1, body: n };
        if ("([{".includes(code[n])) n = match.get(n) ?? code.length;
    }
    return { end: code.length - 1, body: -1 };
}

/** Whether an `=` stands between `from` and `to` outside brackets, so a name after it is a call, not a declaration. */
function assigns({ code, match }, from, to) {
    for (let n = from; n < to; n++) {
        if (code[n] === "=") return true;
        if ("([{".includes(code[n])) n = match.get(n) ?? n;
    }
    return false;
}

/**
 * A C# file's types, each with its name as segments, the namespaces and outer
 * types included, and the spans of its methods by name.
 */
function readCSharp(text) {
    const scanned = scan(text, "cs");
    const { code, inside } = scanned;
    const scopes = new Map([[-1, { names: [] }]]);
    const types = [];
    let spaced = false;
    for (const found of code.matchAll(/\b(?:namespace\s+([\p{L}\p{N}_.]+)\s*([;{])|(?:record\s+(?:class|struct)|class|record|struct|interface)\s+([\p{L}\p{N}_]+))/gu)) {
        const outer = scopes.get(inside[found.index]);
        if (!outer) continue;
        if (found[1]) {
            spaced = true;
            scopes.set(found[2] === ";" ? -1 : found.index + found[0].length - 1, { names: [...outer.names, ...found[1].split(".")] });
            continue;
        }
        const { end, body } = memberEnd(scanned, found.index + found[0].length);
        const type = { names: [...outer.names, found[3]], methods: new Map(), span: [memberStart(scanned, found.index), end] };
        types.push(type);
        if (body !== -1) scopes.set(body, { names: type.names, type });
    }
    for (const found of code.matchAll(/([\p{L}\p{N}_]+)\s*(?:<[^<>()]*>\s*)?\(/gu)) {
        const type = scopes.get(inside[found.index])?.type;
        if (!type) continue;
        const start = memberStart(scanned, found.index);
        if (assigns(scanned, start, found.index)) continue;
        if (!type.methods.has(found[1])) type.methods.set(found[1], []);
        type.methods.get(found[1]).push([start, memberEnd(scanned, found.index).end]);
    }
    return { types, spaced };
}

const endsWith = (names, tail) => tail.length <= names.length && tail.every((name, n) => name === names[names.length - tail.length + n]);

function csharpSpans({ types, spaced }, names) {
    // A file that declares no namespace answers to any: its project may set one.
    const isNamed = (type, wanted) => endsWith(type.names, wanted) || (!spaced && endsWith(wanted, type.names));
    const spans = types.filter((type) => isNamed(type, names)).map((type) => type.span);
    for (const type of types) if (names.length === 1 || isNamed(type, names.slice(0, -1))) spans.push(...(type.methods.get(names.at(-1)) ?? []));
    return spans;
}

// ── Languages read by indentation ──────────────────────────────────────────

/** The lines of a scanned text; `indent` is null on one that is blank or continues a bracket or a literal. */
function readLines({ code, inside, literals }) {
    const continued = new Set();
    for (const [from, end] of literals) for (let n = code.indexOf("\n", from); n !== -1 && n < end; n = code.indexOf("\n", n + 1)) continued.add(n + 1);
    let next = 0;
    return code.split("\n").map((text) => {
        const from = next;
        next += text.length + 1;
        const indent = text.trim() === "" || inside[from] !== -1 || continued.has(from) ? null : text.search(/\S/);
        return { from, end: from + text.length, text, indent };
    });
}

/** The span of the block declared on line `at`: its decorators, and every line indented under it. */
function blockSpan(lines, at) {
    const { indent } = lines[at];
    let start = at;
    for (let n = at - 1; n >= 0; n--) {
        if (lines[n].indent === null) continue;
        if (lines[n].indent !== indent || !/^\s*[@[<]/.test(lines[n].text)) break;
        start = n;
    }
    let end = lines.findIndex((line, n) => n > at && line.indent !== null && line.indent <= indent);
    end = (end === -1 ? lines.length : end) - 1;
    while (end > at && lines[end].text.trim() === "") end--;
    return [lines[start].from, lines[end].end];
}

/** The numbers of the lines inside a span that match `pattern`. */
const declaredIn = (lines, [from, end], pattern) => lines.flatMap((line, n) => (line.indent !== null && line.from >= from && line.from <= end && pattern.test(line.text) ? [n] : []));

/** The line of the class or function that line `at` stands directly in, or -1 for none. */
function pythonParent(lines, at) {
    let { indent } = lines[at];
    for (let n = at - 1; n >= 0 && indent > 0; n--) {
        if (lines[n].indent === null || lines[n].indent >= indent) continue;
        indent = lines[n].indent;
        if (/^\s*(class|(async\s+)?def)\s/.test(lines[n].text)) return n;
    }
    return -1;
}

function pythonSpans(lines, names) {
    let within = [-1];
    for (const name of names) {
        const declares = new RegExp(`^\\s*(class|(async\\s+)?def)\\s+${escape(name)}(?!${WORD})`, "u");
        within = declaredIn(lines, [0, Infinity], declares).filter((n) => within.includes(pythonParent(lines, n)));
    }
    return within.map((n) => blockSpan(lines, n));
}

/** F# and Visual Basic. A type is read to the end of the file: a module's members need not be indented under it. */
function dotnetLineSpans(lines, names) {
    const type = (name) => new RegExp(`\\b(class|module|type|structure)\\s+(${WORD}+\\.)*${escape(name)}(?!${WORD})`, "iu");
    const method = (name) => new RegExp(`\\b(let|member|sub|function)\\s+(${WORD}+\\.)?(\`\`)?${escape(name)}(?!${WORD})`, "iu");
    const spaces = lines.map((line) => line.text.match(/^\s*namespace\s+([\p{L}\p{N}_.]+)/iu)?.[1].split(".")).filter(Boolean);
    const isInSpace = (wanted) => !wanted.length || !spaces.length || spaces.some((space) => endsWith(space, wanted) || endsWith(wanted, space));
    const typeSpans = (name) => declaredIn(lines, [0, Infinity], type(name)).map((n) => [lines[n].from, lines.at(-1).end]);
    const spans = isInSpace(names.slice(0, -1)) ? typeSpans(names.at(-1)) : [];
    const within = names.length === 1 ? [[0, Infinity]] : isInSpace(names.slice(0, -2)) ? typeSpans(names.at(-2)) : [];
    return [...spans, ...within.flatMap((span) => declaredIn(lines, span, method(names.at(-1))).map((n) => blockSpan(lines, n)))];
}

// ── Titled tests ───────────────────────────────────────────────────────────

const TEST_CALL = /(?:^|\.)[xf]?(?:test|it|describe|suite|step|spec|bench|scenario|context)(?![\p{L}\p{N}_])/iu;

/**
 * The calls that declare a titled test: the title first, then a function, or
 * any argument where the callee is named as a test's. An assertion on the same
 * words takes neither.
 */
function readTitles(text) {
    const { code, literals, match, inside } = scan(text, "js");
    const titles = [];
    for (const [from, end] of literals) {
        const open = inside[from];
        if (open === -1 || code[open] !== "(" || code.slice(open + 1, from).trim() !== "") continue;
        const close = match.get(open) ?? code.length - 1;
        const rest = code.slice(end, close);
        if (!/^\s*,/.test(rest)) continue;
        // Back over the callee: names, dots, and the arguments of an earlier call, as in `it.each(rows)`.
        let start = open;
        while (start > 0) {
            const before = code[start - 1];
            if (/[\p{L}\p{N}_$.\x01]/u.test(before)) start--;
            else if (")]".includes(before) && match.has(start - 1)) start = match.get(start - 1);
            else if (/\s/.test(before) && code[start] === ".") while (start > 0 && /\s/.test(code[start - 1])) start--;
            else break;
        }
        start += code.slice(start).search(/\S/);
        if (!/=>|\bfunction\b/.test(rest) && !TEST_CALL.test(code.slice(start, open))) continue;
        titles.push({ title: text.slice(from + 1, end - 1).replace(/\\(.)/g, "$1"), span: [start, close] });
    }
    return titles;
}

/** The runners match part of a title too, so a shorter one stands for those that hold it, unless a test has exactly it. */
function titleSpans(titles, title) {
    const exact = titles.filter((one) => one.title === title);
    return (exact.length ? exact : titles.filter((one) => holdsWord(one.title, title))).map((one) => one.span);
}

// ── One file ───────────────────────────────────────────────────────────────

/**
 * A reader of the file `rel` with the content `text`. Given a target `mayHold`
 * accepted for the file, it answers with the spans the target's test takes up,
 * as `[first, last]` line numbers from 1, and with none when the file does not
 * hold the test. A selector that names a file and nothing in it takes the whole
 * file. So does a runner whose language is not known here, where the file holds
 * the selector's last two names.
 */
export function readTests(rel, text) {
    const kept = new Map();
    const once = (key, read) => {
        if (!kept.has(key)) kept.set(key, read());
        return kept.get(key);
    };
    const unscanned = () => ({ code: text, literals: [], inside: new Int32Array(text.length + 1).fill(-1) });
    const spansOf = ({ runner, file, names, title }) => {
        if (runner === "dotnet") {
            if (!text.includes(names.at(-1))) return [];
            if (/\.cs$/i.test(rel)) return csharpSpans(once("cs", () => readCSharp(text)), names);
            return dotnetLineSpans(once("lines", () => readLines(unscanned())), names);
        }
        if (file && title) return titleSpans(once("titles", () => readTitles(text)), title);
        if (file && names.length) return pythonSpans(once("py", () => readLines(scan(text, "py"))), names);
        return file || names.slice(-2).every((name) => holdsWord(text, name)) ? [[0, text.length]] : [];
    };
    const starts = () => [0, ...[...text.matchAll(/\n/g)].map((found) => found.index + 1)];
    const lineOf = (offset) => {
        const after = once("starts", starts).findIndex((start) => start > offset);
        return after === -1 ? once("starts", starts).length : after;
    };
    return (target) => spansOf(target).map(([from, end]) => [lineOf(from), lineOf(end)]);
}
