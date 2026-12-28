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
        const interpolated = match(/(\$+)("{3,})|\$@?"|@\$"/y);
        if (interpolated) return { end: interpolatedEnd(text, at, interpolated) };
        const raw = match(/"{3,}/y);
        if (raw) return { end: until(raw[0], at + raw[0].length) };
        const verbatim = match(/@"(?:[^"]|"")*"?/y);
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
 * The end of the C# interpolated string that opens at `at` with `opening`, the
 * literals inside its holes included. `dollars` and `quotes` are set for a raw string
 * alone. One that never closes, or whose hole does not pair up, ends with its
 * opening line, so it cannot take the members after it along.
 */
function interpolatedEnd(text, at, [opening, dollars, quotes]) {
    const from = at + opening.length;
    const quote = quotes ?? '"';
    const braces = dollars?.length ?? 1;
    const verbatim = opening.includes("@");
    const oneLine = quotes ? !/[^\S\n]*\n/y.test(text.slice(from)) : !verbatim;
    const isBroken = (n) => n >= text.length || (oneLine && text[n] === "\n");
    /** The length of the escape at `n`, or 0. A raw string has none. */
    const escapeAt = (n) => {
        if (quotes) return 0;
        if (verbatim) return text.startsWith('""', n) ? 2 : 0;
        return text[n] === "\\" && text[n + 1] !== "\n" ? 2 : 0;
    };
    /** Where the hole whose content starts at `n` ends, or -1 when it does not pair up. */
    const holeEnd = (n) => {
        const open = [];
        let isFormat = false;
        while (n < text.length) {
            if (!open.length && text.startsWith("}".repeat(braces), n)) return n + braces;
            if (isFormat) {
                const escaped = escapeAt(n);
                if (isBroken(n) || (!escaped && text.startsWith(quote, n))) return -1;
                n += escaped || 1;
                continue;
            }
            const skip = skipFrom(text, n, "cs");
            if (skip) {
                n = skip.end;
                continue;
            }
            const char = text[n];
            if ("([{".includes(char)) open.push(char);
            else if (char in CLOSES && open.pop() !== CLOSES[char]) return -1;
            else if (char === ":" && !open.length) isFormat = true;
            // A statement, or a part of a `for` header, ends only inside a lambda's body.
            else if (char === ";" && !open.includes("{")) return -1;
            n++;
        }
        return -1;
    };
    for (let n = from; !isBroken(n); ) {
        const escaped = escapeAt(n);
        if (!escaped && text.startsWith(quote, n)) return n + quote.length;
        let run = 0;
        while (text[n + run] === "{") run++;
        // Doubled braces are text, but in a raw string only a run shorter than its dollars is.
        if (quotes ? run >= braces : run % 2) {
            n = holeEnd(n + run);
            if (n === -1) break;
        } else n += escaped || run || 1;
    }
    const line = text.indexOf("\n", at);
    return line === -1 ? text.length : line;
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

/** The first character at or after `at` that is no whitespace. */
function skipSpace({ code }, at) {
    let n = at;
    while (/\s/.test(code[n] ?? "")) n++;
    return n;
}

/** The list between angle brackets that opens at `at`: how many entries it has, 0 when none opens there, and where it ends. */
function angleList({ code, match }, at) {
    if (code[at] !== "<") return { count: 0, end: at };
    let count = 1;
    let depth = 0;
    for (let n = at; n < code.length; n++) {
        if ("([{".includes(code[n])) n = match.get(n) ?? code.length;
        else if (code[n] === "<") depth++;
        else if (code[n] === "," && depth === 1) count++;
        else if (code[n] === ">" && --depth === 0) return { count, end: n + 1 };
    }
    return { count, end: code.length };
}

/**
 * The type name written at `at`, as `{ names, arity, isRooted, end }`: its
 * segments without type arguments, how many of those the last one takes, and
 * whether `global::` opens it. Null when no name stands there.
 */
function readTypeName(scanned, at) {
    let end = at;
    const step = (pattern) => {
        pattern.lastIndex = end;
        const found = pattern.exec(scanned.code);
        if (found) end = pattern.lastIndex;
        return found;
    };
    const isRooted = step(/\s*global\s*::/y) !== null;
    const names = [];
    let arity = 0;
    do {
        const name = step(/\s*@?([\p{L}\p{N}_]+)\s*/uy);
        if (!name) return null;
        names.push(name[1]);
        const list = angleList(scanned, end);
        arity = list.count;
        end = list.end;
    } while (step(/\s*(?:::|\.)/y));
    return { names, arity, isRooted, end };
}

/** What follows a type's name at `at`: how many type parameters it has, and the first entry of its base list, the only one that can be a class. */
function readHeader(scanned, at) {
    const parameters = angleList(scanned, skipSpace(scanned, at));
    let n = skipSpace(scanned, parameters.end);
    if (scanned.code[n] === "(") n = skipSpace(scanned, (scanned.match.get(n) ?? scanned.code.length) + 1);
    return { arity: parameters.count, base: scanned.code[n] === ":" ? readTypeName(scanned, n + 1) : null };
}

/** The types of the parameters listed in the bracket at `open`, as written but for qualifiers; of their modifiers only `ref`, `out`, and `in` stay. */
function parameterTypes({ code, match }, open) {
    const close = match.get(open) ?? code.length;
    const types = [];
    let depth = 0;
    let from = open + 1;
    for (let n = from; n <= close; n++) {
        if (n === close || (code[n] === "," && !depth)) {
            const written = code.slice(from, n).replace(/=[^]*$/, "").replace(/\b(?:this|params|scoped|readonly)\s/g, "");
            types.push(written.replace(/@?[\p{L}\p{N}_]+\s*$/u, "").replace(/[\p{L}\p{N}_]+\s*(?:::|\.)|[\s@]/gu, ""));
            from = n + 1;
        } else if ("([{".includes(code[n])) {
            const isAttribute = code.slice(from, n).trim() === "";
            const end = match.get(n) ?? n;
            if (code[n] === "[" && isAttribute) from = end + 1;
            n = end;
        } else if (code[n] === "<") depth++;
        else if (code[n] === ">") depth--;
    }
    return types.filter(Boolean);
}

/**
 * A C# file's types, each with its name as segments, the namespaces and outer
 * types included, its methods by name, each with its span and what tells it from
 * an overload, its base, and its file's `usings`, each with the namespace it
 * stands in.
 */
function readCSharp(text) {
    const scanned = scan(text, "cs");
    const { code, inside } = scanned;
    const scopes = new Map([[-1, { names: [] }]]);
    const types = [];
    const usings = [];
    let spaced = false;
    // In `where T : class where U : new()` no type is declared.
    for (const found of code.matchAll(/\b(?:namespace\s+([\p{L}\p{N}_.]+)\s*([;{])|(partial\s+)?(record\s+(?:class|struct)|class|record|struct|interface)\s+(?!where\b)([\p{L}\p{N}_]+)|using\s+(?:static\s+)?(?:([\p{L}\p{N}_]+)\s*=)?)/gu)) {
        const outer = scopes.get(inside[found.index]);
        if (!outer) continue;
        if (found[1]) {
            spaced = true;
            scopes.set(found[2] === ";" ? -1 : found.index + found[0].length - 1, { names: [...outer.names, ...found[1].split(".")] });
            continue;
        }
        const after = found.index + found[0].length;
        if (!found[4]) {
            const used = readTypeName(scanned, after);
            if (used && code[skipSpace(scanned, used.end)] === ";") usings.push({ ...used, alias: found[6] ?? null, space: outer.names });
            continue;
        }
        const { end, body } = memberEnd(scanned, after);
        const isClass = !/struct|interface/.test(found[4]);
        const type = { names: [...outer.names, found[5]], ...readHeader(scanned, after), isClass, isPartial: Boolean(found[3]), usings, methods: new Map(), span: [memberStart(scanned, found.index), end] };
        types.push(type);
        if (body !== -1) scopes.set(body, { names: type.names, type });
    }
    for (const found of code.matchAll(/([\p{L}\p{N}_]+)\s*(?:<[^<>()]*>\s*)?\(/gu)) {
        const type = scopes.get(inside[found.index])?.type;
        if (!type) continue;
        const start = memberStart(scanned, found.index);
        if (assigns(scanned, start, found.index)) continue;
        if (!type.methods.has(found[1])) type.methods.set(found[1], []);
        const lead = code.slice(start, found.index);
        type.methods.get(found[1]).push({
            span: [start, memberEnd(scanned, found.index).end],
            arity: angleList(scanned, skipSpace(scanned, found.index + found[1].length)).count,
            parameters: parameterTypes(scanned, found.index + found[0].length - 1),
            isOverride: /\boverride\s/.test(lead),
            isExplicit: /\.\s*$/.test(lead),
        });
    }
    return { types, spaced };
}

const endsWith = (names, tail) => tail.length <= names.length && tail.every((name, n) => name === names[names.length - tail.length + n]);

/** Whether a type of a file is the one `wanted` names. A file that declares no namespace answers to any: its project may set one. */
const isNamed = (type, spaced, wanted) => endsWith(type.names, wanted) || (!spaced && endsWith(wanted, type.names));

function csharpSpans({ types, spaced }, names) {
    const spans = types.filter((type) => isNamed(type, spaced, names)).map((type) => type.span);
    for (const type of types) if (names.length === 1 || isNamed(type, spaced, names.slice(0, -1))) spans.push(...(type.methods.get(names.at(-1)) ?? []).map((one) => one.span));
    return spans;
}

/**
 * The types the C# file `rel` declares, one entry per partial part. Beside what
 * `resolveBase` reads, each has `id`, equal for the parts of one type;
 * `isNamed(names)`, whether a selector's segments name it; and
 * `declares(method)`, the methods it declares by that name, each with its
 * `[first, last]` `lines` and what `hides` reads. A constructor is left out, for
 * no class inherits one, and so is an explicit interface implementation, which
 * no class inherits or hides by that name.
 */
export function readTypes(rel, text) {
    const { types, spaced } = readCSharp(text);
    const lineOf = lineReader(text);
    return types.map(({ methods, span, ...type }) => ({
        ...type,
        file: rel,
        id: `${type.names.join(".")}\`${type.arity}${type.isPartial ? "" : ` ${rel}`}`,
        isNamed: (names) => isNamed(type, spaced, names),
        declares: (method) =>
            (method === type.names.at(-1) ? [] : (methods.get(method) ?? []))
                .filter((one) => !one.isExplicit)
                .map(({ span: [from, end], ...one }) => ({ ...one, lines: [lineOf(from), lineOf(end)] })),
    }));
}

/**
 * Whether the method `near` takes the place of `far`, one of the methods
 * `inherited` that all ancestors of `near`'s class declare by the same name. An
 * overload does not. An override with other types than all of them has a type
 * parameter filled in, so there the number of parameters decides.
 */
export function hides(near, far, inherited) {
    const isSame = (one) => near.arity === one.arity && near.parameters.join() === one.parameters.join();
    if (isSame(far)) return true;
    return near.isOverride && near.arity === far.arity && near.parameters.length === far.parameters.length && !inherited.some(isSame);
}

/** The names the declaration of `type`'s base may have: as written, and what an alias stands for. */
export function baseNames({ base, usings }) {
    if (!base) return [];
    const aliased = base.names.length === 1 ? usings.filter((one) => one.alias === base.names[0]).map((one) => one.names.at(-1)) : [];
    return [...new Set([base.names.at(-1), ...aliased])];
}

/**
 * The parts among `known` of the type that `type` names as its base. Of types
 * with one full name, as two projects may have, the one whose file is nearest
 * counts. Empty when none is found, or more than one is left.
 */
export function resolveBase(type, known) {
    const found = declarationsOfBase(type, known);
    if (new Set(found.map((one) => one.names.join("."))).size !== 1) return [];
    const from = type.file.split("/");
    // The more folders shared the nearer, then the fewer folders down from there.
    const nearness = ({ file }) => {
        const to = file.split("/");
        const apart = from.findIndex((name, n) => name !== to[n]);
        return (apart === -1 ? from.length : apart) - to.length / 1000;
    };
    const nearest = Math.max(...found.map(nearness));
    const ids = new Set(found.filter((one) => nearness(one) === nearest).map((one) => one.id));
    return ids.size === 1 ? found.filter((one) => ids.has(one.id)) : [];
}

/**
 * Every declaration a base name may mean, found as C# does: outwards through
 * the scopes around the type, and at each through the usings that stand there.
 * When none settles it, a global using in another file may, so any type of that
 * name counts.
 */
function declarationsOfBase({ names, base, usings }, known) {
    if (!base) return [];
    const typed = (wanted, arity) => known.filter((one) => one.arity === arity && one.names.length === wanted.length && endsWith(one.names, wanted));
    const outwards = ({ space, isRooted }, wanted, arity) => {
        for (let depth = isRooted ? 0 : space.length; depth >= 0; depth--) {
            const found = typed([...space.slice(0, depth), ...wanted], arity);
            if (found.length) return found;
        }
        return [];
    };
    if (base.isRooted) return typed(base.names, base.arity);
    for (let depth = names.length - 1; depth >= 0; depth--) {
        const scope = names.slice(0, depth);
        const found = typed([...scope, ...base.names], base.arity);
        if (found.length) return found;
        const here = usings.filter(({ space }) => space.length === depth && endsWith(scope, space));
        const alias = here.find((one) => one.alias === base.names[0]);
        if (alias) return outwards(alias, [...alias.names, ...base.names.slice(1)], base.names.length === 1 ? alias.arity : base.arity);
        const imported = here.filter((one) => !one.alias).flatMap((one) => outwards(one, [...one.names, ...base.names], base.arity));
        if (imported.length) return imported;
    }
    return known.filter((one) => one.arity === base.arity && endsWith(one.names, base.names));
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

/** The line number, from 1, of an offset in `text`. */
function lineReader(text) {
    let starts = null;
    return (offset) => {
        starts ??= [0, ...[...text.matchAll(/\n/g)].map((found) => found.index + 1)];
        const after = starts.findIndex((start) => start > offset);
        return after === -1 ? starts.length : after;
    };
}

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
    const lineOf = lineReader(text);
    return (target) => spansOf(target).map(([from, end]) => [lineOf(from), lineOf(end)]);
}
