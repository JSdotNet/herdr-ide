// The C4 view's Code level (design artboard C4), the way the desktop's C4 zoom draws it since its
// lenses landed (local ADR 0090 §3): the types a component's code declares and the uses between
// them, grouped into the tabs a lens offers, each drawn at a detail every lens shares. Pure
// functions, no herdr import, so node --test reads it; ./c4-artboard.js reads the files and draws.
//
//   codeFilesOf(listed, paths)            the C# files of `listed` under `paths`, bin/ and obj/ left out
//   readCSharp(files)                     the level read from C# sources: [{ path, text }]
//   codeFromMermaid(source, path)         the level read from a generated Mermaid classDiagram
//   defaultLens(level)                    domain when a type plays a domain part, else application
//   codeTabs(level, lens, detail)         [{ id, title, fullTitle, types: [{ type, stub, referenced }], uses }]
//   codeDiagram(tab, detail)              the tab laid out for the diagram surface
//   tabOwning(tabs, id), membersAt(type, detail)  the tab drawing a type in full, its member lines
//
// stripCSharp, typeHeader, memberOf, roleOf, partRoleOf, splitTop and sharedNamespace are the
// reader's and the lenses' parts, exported for the tests.
//
// A level is { types, uses }. A type is { id, name, namespace, kind, stereotype, role, isPublic,
// isNested, isEnum, files, publicMembers, allMembers }, `role` root, entity, valueObject or none;
// a use is { from, to, kind }, `kind` inherits (the base list), holds (the declared type of a
// field, a property or a record's positional parameter) or references (anywhere else).
//
// The C# read is syntax alone, like the desktop's reader: comments and literals are taken out, the
// braces walked, and a name resolved to the type of that name in the reading namespace first.

import { layoutInside } from "./c4-model.js";
import { parseClassDiagram } from "./model-view.js";

export const LENSES = Object.freeze([
  Object.freeze({ key: "domain", label: "Domain" }),
  Object.freeze({ key: "application", label: "Application" }),
  Object.freeze({ key: "everything", label: "Everything" }),
]);
export const DETAILS = Object.freeze([
  Object.freeze({ key: "names", label: "Names" }),
  Object.freeze({ key: "public", label: "Public" }),
  Object.freeze({ key: "all", label: "All" }),
]);
export const DEFAULT_DETAIL = "public";
// More tabs than this become a picker.
export const TAB_LIMIT = 8;
// The member lines a box shows before "+ n more".
export const MEMBER_LINES = 12;
export const GLOBAL_NAMESPACE = "global namespace";

const USE_RANK = { inherits: 0, holds: 1, references: 2 };
const ROLE_WORDS = { root: "aggregate root", entity: "entity", valueObject: "value object" };
const ROLE_BORDERS = { root: "accent", valueObject: "teal" };
const ACCESS_MARKS = { public: "+", private: "-", protected: "#", internal: "~" };

// ── Reading C# ──────────────────────────────────────────────────────────────────────────────────

// The source with comments, preprocessor lines, strings and characters taken out — a literal
// becomes "" or '' — so a brace or a name inside one is not read.
export function stripCSharp(text) {
  const s = String(text ?? "");
  const n = s.length;
  let out = "";
  let i = 0;
  let lineStart = true;
  // A regular or verbatim string from its opening quote; an interpolated one skips each hole.
  const skipString = (at, verbatim, interpolated) => {
    let j = at + 1;
    while (j < n) {
      const c = s[j];
      if (!verbatim && c === "\\") { j += 2; continue; }
      if (c === '"') {
        if (verbatim && s[j + 1] === '"') { j += 2; continue; }
        return j + 1;
      }
      if (interpolated && c === "{") {
        if (s[j + 1] === "{") { j += 2; continue; }
        let depth = 1;
        j++;
        while (j < n && depth) {
          if (s[j] === '"') { j = skipString(j, false, false); continue; }
          if (s[j] === "{") depth++;
          else if (s[j] === "}") depth--;
          j++;
        }
        continue;
      }
      if (!verbatim && c === "\n") return j;
      j++;
    }
    return n;
  };
  while (i < n) {
    const c = s[i];
    const d = s[i + 1];
    if (c === "\n") { out += c; i++; lineStart = true; continue; }
    if (c === " " || c === "\t" || c === "\r") { out += c; i++; continue; }
    if (c === "#" && lineStart) { while (i < n && s[i] !== "\n") i++; continue; }
    lineStart = false;
    if (c === "/" && d === "/") { while (i < n && s[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") {
      const e = s.indexOf("*/", i + 2);
      const end = e === -1 ? n : e + 2;
      out += s.slice(i, end).replace(/[^\n]/g, " ");
      i = end;
      continue;
    }
    // A string's prefix: $, @, $@, @$, and a raw string's run of three or more quotes.
    const prefix = /^(\$+@?|@\$*)?"/.exec(s.slice(i, i + 4));
    if (prefix && (c === '"' || c === "$" || c === "@")) {
      const at = i + prefix[0].length - 1;
      const quotes = /^"{3,}/.exec(s.slice(at))?.[0];
      if (quotes) {
        const e = s.indexOf(quotes, at + quotes.length);
        i = e === -1 ? n : e + quotes.length;
      } else {
        const p = prefix[1] ?? "";
        i = skipString(at, p.includes("@"), p.includes("$"));
      }
      out += '""';
      continue;
    }
    if (c === "'") {
      let j = i + 1;
      while (j < n && j < i + 12 && s[j] !== "'" && s[j] !== "\n") j += s[j] === "\\" ? 2 : 1;
      if (s[j] === "'") { out += "''"; i = j + 1; continue; }
    }
    out += c;
    i++;
  }
  return out;
}

// The index of the bracket closing the one at `at`, counting <> () [] {} alike; the end when none.
function closing(s, at) {
  let depth = 0;
  for (let j = at; j < s.length; j++) {
    const c = s[j];
    if (c === "<" || c === "(" || c === "[" || c === "{") depth++;
    else if (c === ">" || c === ")" || c === "]" || c === "}") {
      depth--;
      if (depth === 0) return j;
    }
  }
  return s.length;
}

// A list split at its top-level commas.
export function splitTop(s) {
  const out = [];
  let depth = 0;
  let from = 0;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (c === "<" || c === "(" || c === "[" || c === "{") depth++;
    else if (c === ">" || c === ")" || c === "]" || c === "}") depth--;
    else if (c === "," && depth === 0) {
      out.push(s.slice(from, j).trim());
      from = j + 1;
    }
  }
  out.push(s.slice(from).trim());
  return out.filter(Boolean);
}

// Where a declaration's initializer or expression body starts: the first `=` or `=>` outside
// every bracket; -1 when it has none.
function initializerAt(s) {
  let depth = 0;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === "<" && /[\w>\]?]\s*$/.test(s.slice(0, j)) && s[j + 1] !== "=") depth++;
    else if (c === ">" && depth > 0 && s[j - 1] !== "=") depth--;
    else if (c === "=" && depth === 0 && (j === 0 || !"=!<>".includes(s[j - 1])) && s[j + 1] !== "=") return j;
  }
  return -1;
}

// A header with its attributes taken off and its whitespace collapsed.
function normalize(s) {
  let t = String(s).replace(/\s+/g, " ").trim();
  while (t.startsWith("[")) t = t.slice(closing(t, 0) + 1).trim();
  return t;
}

const TYPE_HEAD = /^((?:(?:public|private|protected|internal|static|sealed|abstract|partial|readonly|ref|unsafe|new|file)\s+)*)(record\s+class|record\s+struct|class|struct|interface|enum|record)\s+@?([A-Za-z_]\w*)\s*/;

// A type declaration's header read: { mods, kind, name, typeParams, params, bases }; null when the
// header declares no type.
export function typeHeader(header) {
  const h = normalize(header);
  const m = TYPE_HEAD.exec(h);
  if (!m) return null;
  let rest = h.slice(m[0].length);
  let typeParams = [];
  if (rest.startsWith("<")) {
    const end = closing(rest, 0);
    typeParams = splitTop(rest.slice(1, end));
    rest = rest.slice(end + 1).trim();
  }
  let params = null;
  if (rest.startsWith("(")) {
    const end = closing(rest, 0);
    params = rest.slice(1, end);
    rest = rest.slice(end + 1).trim();
  }
  let bases = [];
  if (rest.startsWith(":")) {
    const list = rest.slice(1).split(/\s+where\s+/)[0];
    bases = splitTop(list).map((b) => b.replace(/\s*\([\s\S]*\)$/, "").trim()).filter(Boolean);
  }
  return { mods: m[1].trim().split(/\s+/).filter(Boolean), kind: m[2].replace(/\s+/, " "), name: m[3], typeParams, params, bases };
}

const MEMBER_MODS = /^(public|private|protected|internal|static|sealed|abstract|readonly|virtual|override|new|async|extern|unsafe|const|volatile|required|partial|event|fixed|ref|file)\s+/;

// A member declaration read from its header: { kind, access, name, type, params, line }, `kind`
// method, constructor, property, field or event; null for anything else. `body` says how it
// ended: "block" at a `{`, "statement" at a `;`.
export function memberOf(header, { typeName, inInterface = false, body = "statement" } = {}) {
  const h = normalize(header);
  if (!h || /\boperator\b|\bthis\s*\[|\bdelegate\b|^~/.test(h)) return null;
  const at = initializerAt(h);
  const arrow = at >= 0 && h[at + 1] === ">";
  let rest = (at >= 0 ? h.slice(0, at) : h).trim();
  const mods = [];
  for (let m; (m = MEMBER_MODS.exec(rest));) {
    mods.push(m[1]);
    rest = rest.slice(m[0].length);
  }
  const access = ["public", "protected", "internal", "private"].find((a) => mods.includes(a)) ?? (inInterface ? "public" : "private");
  const mark = ACCESS_MARKS[access];
  // A constraint after the parameters, and a constructor's `: base(…)` or `: this(…)`, are not its own.
  rest = rest.replace(/\)\s+where\s+[\s\S]*$/, ")").replace(/\)\s*:\s*(base|this)\s*\([\s\S]*\)$/, ")");
  if (rest.endsWith(")")) {
    let depth = 0;
    let open = -1;
    for (let j = rest.length - 1; j >= 0; j--) {
      if (rest[j] === ")") depth++;
      else if (rest[j] === "(" && --depth === 0) { open = j; break; }
    }
    if (open < 0) return null;
    const params = rest.slice(open + 1, -1).trim();
    const hm = /^(?:(.+?)\s+)?@?([A-Za-z_]\w*)\s*(<.*>)?$/.exec(rest.slice(0, open).trim());
    if (!hm) return null;
    const [, type = null, name, generic = ""] = hm;
    if (!type && name !== typeName) return null;
    if (type && /^(return|new|await|throw|yield|var|if|while|for|foreach|switch|using|lock)$/.test(type)) return null;
    const kind = type ? "method" : "constructor";
    return { kind, access, isStatic: mods.includes("static"), name, type, params, line: `${mark}${name}${generic}(${params})${type ? ` ${type}` : ""}` };
  }
  // An explicit implementation names its interface before the member: `int IAuditable.Version`.
  const pm = /^(.+?)\s+@?((?:[A-Za-z_][\w<>, ]*\.)?[A-Za-z_]\w*)$/.exec(rest);
  if (!pm || /;|,$/.test(pm[1]) || (pm[1].includes("(") && !pm[1].startsWith("(")) || /^(return|new|await|throw|yield|using|goto|case|else)$/.test(pm[1])) return null;
  const kind = mods.includes("event") ? "event" : body === "block" || arrow ? "property" : "field";
  return { kind, access, name: pm[2], type: pm[1], params: null, line: `${mark}${pm[1]} ${pm[2]}` };
}

const nameOfWritten = (written) => {
  const w = String(written).replace(/^global::/, "");
  const lt = w.indexOf("<");
  const name = (lt < 0 ? w : w.slice(0, lt)).trim().replace(/\?$/, "");
  return name.slice(Math.max(name.lastIndexOf("."), name.lastIndexOf(":")) + 1);
};

// The part a base list names a type for, the root marker winning over the others. A value object
// carries no marker, so no base name reads as one; partRoleOf infers it from the type.
export function roleOf(bases = []) {
  let role = "none";
  for (const b of bases) {
    const name = nameOfWritten(b);
    const named = name === "IAggregateRoot" || name === "AggregateRoot" || name === "ImmutableAggregateRoot" ? "root"
      : name === "IEntity" || name === "Entity" ? "entity" : "none";
    if (named === "root" || (named !== "none" && role === "none")) role = named;
  }
  return role;
}

// `static Create(…) : Result<Self>`, the return type read as written, a namespace and a trailing
// `?` taken off.
function isFactoryOf(member, self) {
  if (member.kind !== "method" || member.name !== "Create" || !member.isStatic) return false;
  const returned = String(member.type ?? "").trim().replace(/\?$/, "");
  const open = returned.indexOf("<");
  if (open < 0 || !returned.endsWith(">") || nameOfWritten(returned) !== "Result") return false;
  const inner = returned.slice(open + 1, -1).trim();
  return !inner.endsWith("?") && nameOfWritten(inner) === self;
}

// The part a type plays: the one its base list names, else a value object by the record
// convention of local ADR 0079 §11, which carries no marker — a record or record struct with a
// static Create that returns Result<T> of itself. The desktop's C4DevbookCode.RoleOf reads the same.
export function partRoleOf(part) {
  const named = roleOf(part.bases);
  if (named !== "none") return named;
  return String(part.kind).startsWith("record") && part.members.some((m) => isFactoryOf(m, part.ident)) ? "valueObject" : "none";
}

const IDENT = /[A-Za-z_]\w*/g;
const identifiers = (text) => String(text ?? "").match(IDENT) ?? [];

// The namespace a plain `using` imports — an alias or a `using static` imports none — and
// whether it is global.
function importOf(statement) {
  const m = /^(global\s+)?using\s+(?!static\b)(?:global::)?([\w.]+)$/.exec(statement);
  return m ? { global: Boolean(m[1]), ns: m[2] } : null;
}

// One file's type declarations, each a part: a partial type has one per declaration. A part
// carries the namespaces its file imports where it sits; a global using goes to `globals`.
function partsOf(path, source, globals = new Set()) {
  const t = stripCSharp(source);
  const n = t.length;
  const parts = [];
  let i = 0;
  const skipBlock = () => {
    const from = i;
    let depth = 1;
    while (i < n && depth) {
      if (t[i] === "{") depth++;
      else if (t[i] === "}") depth--;
      i++;
    }
    return t.slice(from, i - 1);
  };
  const addType = (ctx, head) => {
    const ident = head.name;
    const containing = ctx.type;
    const prefix = containing ? `${containing.id}.` : ctx.ns.value ? `${ctx.ns.value}.` : "";
    const id = `${prefix}${ident}${head.typeParams.length ? `\`${head.typeParams.length}` : ""}`;
    const part = {
      id, ident, name: head.typeParams.length ? `${ident}<${head.typeParams.join(", ")}>` : ident,
      namespace: ctx.ns.value, usings: ctx.usings, containing: containing?.id ?? null, kind: head.kind, mods: head.mods, bases: head.bases,
      file: path, members: [], held: [], text: head.bases.join(" "), isEnum: head.kind === "enum", isInterface: head.kind === "interface",
    };
    if (head.params !== null && head.kind.startsWith("record")) {
      for (const p of splitTop(head.params)) {
        const pm = /^(?:\[[^\]]*\]\s*)*(.+?)\s+@?([A-Za-z_]\w*)(?:\s*=.*)?$/.exec(p.trim());
        if (!pm) continue;
        part.members.push({ kind: "property", access: "public", name: pm[2], type: pm[1], line: `+${pm[1]} ${pm[2]}` });
        part.held.push(pm[1]);
      }
    }
    if (head.params !== null) part.text += ` ${head.params}`;
    parts.push(part);
    return part;
  };
  const member = (type, header, body) => {
    if (!type) return;
    type.text += ` ${header}`;
    if (type.isEnum) return;
    const m = memberOf(header, { typeName: type.ident, inInterface: type.isInterface, body });
    if (!m) return;
    type.members.push(m);
    if (m.kind === "property" || m.kind === "field") type.held.push(m.type);
  };
  const scope = (ctx) => {
    let buf = "";
    while (i < n) {
      const c = t[i];
      if (c === "}") {
        i++;
        if (buf.trim()) statement(ctx, buf);
        return;
      }
      if (c === ";") {
        i++;
        statement(ctx, buf);
        buf = "";
        continue;
      }
      if (c === "{") {
        i++;
        const header = normalize(buf);
        // A brace after an initializer or an arrow belongs to the expression: read on to its `;`.
        if (ctx.type && initializerAt(header) >= 0 && !/\boperator\b/.test(header)) {
          const inner = skipBlock();
          ctx.type.text += ` ${inner}`;
          buf += " {} ";
          continue;
        }
        buf = "";
        const ns = /^namespace\s+([\w.]+)$/.exec(header);
        if (ns) {
          scope({ ns: { value: ctx.ns.value ? `${ctx.ns.value}.${ns[1]}` : ns[1] }, usings: [...ctx.usings], type: null });
          continue;
        }
        const head = typeHeader(header);
        if (head) {
          const part = addType(ctx, head);
          if (part.isEnum) skipBlock();
          else scope({ ns: ctx.ns, usings: ctx.usings, type: part });
          continue;
        }
        member(ctx.type, header, "block");
        const inner = skipBlock();
        if (ctx.type) ctx.type.text += ` ${inner}`;
        continue;
      }
      buf += c;
      i++;
    }
    if (buf.trim()) statement(ctx, buf);
  };
  const statement = (ctx, raw) => {
    const s = normalize(raw);
    if (!s) return;
    if (s.startsWith("=")) {
      if (ctx.type) ctx.type.text += ` ${s}`;
      return;
    }
    const ns = /^namespace\s+([\w.]+)$/.exec(s);
    if (ns && !ctx.type) {
      ctx.ns.value = ns[1];
      return;
    }
    if (/^(global\s+)?using\s/.test(s) && !ctx.type) {
      const imported = importOf(s);
      if (imported?.global) globals.add(imported.ns);
      else if (imported) {
        // Inside `namespace Shop`, `using Shared;` may mean Shop.Shared as well.
        ctx.usings.push(imported.ns);
        for (let scope = ctx.ns.value; scope; scope = scope.includes(".") ? scope.slice(0, scope.lastIndexOf(".")) : "") ctx.usings.push(`${scope}.${imported.ns}`);
      }
      return;
    }
    const head = typeHeader(s);
    if (head) {
      addType(ctx, head);
      return;
    }
    member(ctx.type, s, "statement");
  };
  scope({ ns: { value: "" }, usings: [], type: null });
  return parts;
}

// The C# files of `listed` — the worktree's files the C4 view listed once for every element's
// code paths — that lie under one of `paths`, bin/ and obj/ left out, in listed order.
export function codeFilesOf(listed = [], paths = []) {
  const roots = (paths ?? []).map((p) => String(p).replace(/\\/g, "/").replace(/\/+$/, ""));
  return (listed ?? [])
    .map((f) => String(f).replace(/\\/g, "/"))
    .filter((f) => f.endsWith(".cs") && !/(^|\/)(bin|obj)\//.test(f) && roots.some((r) => f === r || f.startsWith(`${r}/`)));
}

// The level read from C# sources: `files` is [{ path, text }], repository-relative paths. Each
// type once — a partial type's parts merged, its first file first — in id order.
export function readCSharp(files = []) {
  return levelOfParts((files ?? []).map(csharpPartsOf));
}

// The two halves of readCSharp, for a caller that hands its turn back between files: one file's
// types and global usings, then the level of all of them.
export function csharpPartsOf(file) {
  const globals = new Set();
  return { parts: partsOf(String(file.path ?? "").replace(/\\/g, "/"), file.text, globals), globals };
}

export function levelOfParts(read = []) {
  const globals = new Set(read.flatMap((r) => [...r.globals]));
  const parts = read.flatMap((r) => r.parts);
  const byId = new Map();
  for (const p of parts) {
    const known = byId.get(p.id);
    if (!known) {
      byId.set(p.id, { ...p, files: [p.file], members: [...p.members], held: [...p.held], bases: [...p.bases], mods: [...p.mods], usings: [...p.usings] });
      continue;
    }
    for (const u of p.usings) if (!known.usings.includes(u)) known.usings.push(u);
    if (!known.files.includes(p.file)) known.files.push(p.file);
    known.members.push(...p.members);
    known.held.push(...p.held);
    known.text += ` ${p.text}`;
    for (const b of p.bases) if (!known.bases.includes(b)) known.bases.push(b);
    for (const m of p.mods) if (!known.mods.includes(m)) known.mods.push(m);
  }
  const merged = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // A name resolves the way the desktop's reader looks it up: the type of that name nested in the
  // reading type or one of its containers, then in its namespace or one enclosing it, then the one
  // type of that name in a namespace its file imports, global usings included. A name still
  // ambiguous is left unresolved rather than guessed.
  const byIdent = new Map();
  for (const p of merged) {
    if (!byIdent.has(p.ident)) byIdent.set(p.ident, []);
    byIdent.get(p.ident).push(p);
  }
  const resolve = (name, from) => {
    const candidates = byIdent.get(name);
    if (!candidates) return null;
    if (candidates.length === 1) return candidates[0];
    for (let container = from; container; container = byId.get(container.containing)) {
      const nested = candidates.find((c) => c.containing === container.id);
      if (nested) return nested;
    }
    for (let ns = from.namespace; ; ns = ns.includes(".") ? ns.slice(0, ns.lastIndexOf(".")) : "") {
      const local = candidates.find((c) => !c.containing && c.namespace === ns);
      if (local) return local;
      if (!ns) break;
    }
    const imported = candidates.filter((c) => !c.containing && (from.usings.includes(c.namespace) || globals.has(c.namespace)));
    return imported.length === 1 ? imported[0] : null;
  };

  const uses = new Map();
  const add = (from, to, kind) => {
    if (!to || to.id === from.id) return;
    const key = `${from.id}\u0000${to.id}`;
    const known = uses.get(key);
    if (!known || USE_RANK[kind] < USE_RANK[known.kind]) uses.set(key, { from: from.id, to: to.id, kind });
  };
  for (const p of merged) {
    for (const b of p.bases) add(p, resolve(nameOfWritten(b), p), "inherits");
    for (const h of p.held) for (const name of identifiers(h)) add(p, resolve(name, p), "holds");
    for (const name of new Set(identifiers(p.text))) add(p, resolve(name, p), "references");
  }

  const types = merged.map((p) => {
    const role = partRoleOf(p);
    const isPublic = p.mods.includes("public");
    const kindWords = [...p.mods.filter((m) => m === "static" || m === "abstract" || m === "sealed"), p.kind].join(" ");
    const stereotype = `«${ROLE_WORDS[role] ?? kindWords}»${p.bases.length ? ` : ${p.bases.join(", ")}` : ""}`;
    const shown = p.members.filter((m) => p.isInterface || m.access === "public");
    return {
      id: p.id, name: p.name, namespace: p.namespace, kind: p.kind, stereotype, role, isPublic,
      isNested: Boolean(p.containing), isEnum: p.isEnum, files: p.files,
      publicMembers: shown.map((m) => m.line), allMembers: p.members.map((m) => m.line),
    };
  });
  const order = new Map(types.map((t, i) => [t.id, i]));
  return {
    types,
    uses: [...uses.values()].sort((a, b) => order.get(a.from) - order.get(b.from) || USE_RANK[a.kind] - USE_RANK[b.kind] || order.get(a.to) - order.get(b.to)),
  };
}

// ── Reading a generated Mermaid classDiagram ────────────────────────────────────────────────────

const MERMAID_USES = { inheritance: "inherits", realization: "inherits", composition: "holds", aggregation: "holds", association: "holds", link: "holds" };
const MERMAID_ROLES = { root: "root", entity: "entity", value: "valueObject" };

// The level read from a classDiagram the code model generates (`c4/generated/code/*.mmd`): each
// class a public type in no namespace, its stereotype its role, `+` members its public ones; an
// inheritance an inherits use, a composition, aggregation or association a holds use, anything
// else a references use.
export function codeFromMermaid(source, path = null) {
  const { classes, relations } = parseClassDiagram(source);
  const generic = (s) => String(s).replace(/~([^~]*)~/g, "<$1>");
  const types = classes.map((c) => ({
    id: c.id, name: c.id, namespace: "", kind: c.kind === "enum" ? "enum" : "class",
    stereotype: `«${c.stereotype ?? "class"}»`, role: MERMAID_ROLES[c.kind] ?? "none", isPublic: true, isNested: false,
    isEnum: c.kind === "enum", files: path ? [path] : [],
    publicMembers: c.members.filter((m) => !/^[-#~]/.test(m.trim())).map(generic),
    allMembers: c.members.map(generic),
  }));
  const uses = new Map();
  for (const r of relations) {
    const kind = MERMAID_USES[r.kind] ?? "references";
    // The relation's `from` is an inheritance's parent; the use runs from the child.
    const [from, to] = kind === "inherits" ? [r.to, r.from] : [r.from, r.to];
    if (from === to) continue;
    const key = `${from}\u0000${to}`;
    const known = uses.get(key);
    if (!known || USE_RANK[kind] < USE_RANK[known.kind]) uses.set(key, { from, to, kind });
  }
  return { types, uses: [...uses.values()] };
}

// ── Lenses ──────────────────────────────────────────────────────────────────────────────────────

// The lens the level opens on: domain when any type is marked as part of a domain model, else
// application. Never everything, which is asked for.
export const defaultLens = (level) => ((level?.types ?? []).some((t) => t.role && t.role !== "none") ? "domain" : "application");

// The level's types by id (the first of a repeated id kept), its uses between two of them, and
// what the detail shows.
function modelOf(level, detail) {
  const types = new Map();
  const order = [];
  for (const t of level?.types ?? []) {
    if (types.has(t.id)) continue;
    types.set(t.id, t);
    order.push(t.id);
  }
  const uses = (level?.uses ?? []).filter((u) => u.from !== u.to && types.has(u.from) && types.has(u.to));
  const targets = new Map();
  const holds = new Map();
  for (const u of uses) {
    if (!targets.has(u.from)) targets.set(u.from, []);
    targets.get(u.from).push(u.to);
    if (u.kind === "holds") {
      if (!holds.has(u.from)) holds.set(u.from, []);
      holds.get(u.from).push(u.to);
    }
  }
  const shown = (id) => detail === "all" || (types.get(id).isPublic && !types.get(id).isNested);
  const held = (id) => holds.get(id) ?? [];
  // What the drawn types of `from` hold outside it.
  const heldFrom = (from) => [...new Set([...from].filter(shown).flatMap(held).filter((to) => !from.has(to)))];
  // What `start` holds, directly or through what it holds, never entering a root nor `stop`.
  const reach = (start, roots, stop) => {
    const reached = new Set();
    const pending = [...start];
    while (pending.length) {
      for (const h of held(pending.shift())) {
        if (roots.has(h) || stop.has(h) || reached.has(h)) continue;
        reached.add(h);
        pending.push(h);
      }
    }
    return reached;
  };
  const domain = () => {
    const roots = order.filter((id) => types.get(id).role === "root");
    const rootSet = new Set(roots);
    const reachOf = new Map(roots.map((r) => [r, reach([r], rootSet, new Set())]));
    const owned = new Set([...reachOf.values()].flatMap((s) => [...s]));
    const shared = new Set([...owned].filter((id) => [...reachOf.values()].filter((s) => s.has(id)).length > 1));
    const seeds = order.filter((id) => (types.get(id).role === "entity" || types.get(id).role === "valueObject") && !owned.has(id));
    const unowned = reach(seeds, rootSet, owned);
    for (const s of seeds) unowned.add(s);
    const all = new Set([...roots, ...owned, ...unowned]);
    return { roots, rootSet, reachOf, owned, shared, unowned, all };
  };
  return { types, order, uses, targets, shown, heldFrom, domain };
}

// A tab drawing `full` in full and `stubs` by name, as far as the detail shows each; null when it
// draws nothing. Only inherits and holds are arrows, never into an enum; what else a type uses
// is counted on its badge, by the names of the drawn types it uses without an arrow.
function tabOf(m, id, title, full, stubs) {
  const drawnFull = new Set([...full].filter(m.shown));
  if (drawnFull.size === 0) return null;
  const drawnStubs = new Set([...stubs].filter((s) => m.shown(s) && !drawnFull.has(s)));
  const uses = m.uses.filter((u) => (u.kind === "inherits" || u.kind === "holds")
    && drawnFull.has(u.from) && (drawnFull.has(u.to) || drawnStubs.has(u.to)) && !m.types.get(u.to).isEnum);
  const arrows = new Set(uses.map((u) => `${u.from}\u0000${u.to}`));
  const types = [];
  for (const typeId of m.order) {
    const type = m.types.get(typeId);
    if (drawnFull.has(typeId)) {
      const targets = new Set(m.targets.get(typeId) ?? []);
      const referenced = m.order.filter((to) => targets.has(to) && m.shown(to) && !arrows.has(`${typeId}\u0000${to}`)).map((to) => m.types.get(to).name);
      types.push({ type, stub: false, referenced });
    } else if (drawnStubs.has(typeId)) types.push({ type, stub: true, referenced: [] });
  }
  return { id, title, fullTitle: title, types, uses };
}

// The leading namespace every one of `namespaces` sits under, whole segments, never one of them
// itself; "" when they share none.
export function sharedNamespace(namespaces) {
  if (namespaces.length === 0 || namespaces.some((n) => !n)) return "";
  const segments = namespaces.map((n) => n.split("."));
  const length = Math.min(...segments.map((s) => s.length));
  let common = 0;
  while (common < length && segments.every((s) => s[common] === segments[0][common])) common++;
  if (segments.some((s) => s.length === common)) common--;
  return common <= 0 ? "" : segments[0].slice(0, common).join(".");
}

// The tabs `lens` offers at `detail`; none for a level with no types, and no tab with nothing to
// draw. Domain: a tab per aggregate root — the root and what it holds without crossing into
// another root, other roots and shared types held from it as stubs — then Shared, what two
// aggregates hold, then Unowned, the marked types no root reaches. Application: the types the
// domain lens does not draw, a tab per namespace, titled less the part every one shares.
// Everything: every type the detail shows and every use between them.
export function codeTabs(level, lens, detail = DEFAULT_DETAIL) {
  const m = modelOf(level, detail);
  if (m.order.length === 0) return [];
  const tabs = [];
  const push = (tab) => { if (tab) tabs.push(tab); };
  if (lens === "domain") {
    const d = m.domain();
    const names = new Map();
    for (const r of d.roots) names.set(m.types.get(r).name, (names.get(m.types.get(r).name) ?? 0) + 1);
    for (const root of d.roots) {
      const type = m.types.get(root);
      const owned = new Set([root, ...[...d.reachOf.get(root)].filter((id) => !d.shared.has(id))]);
      const stubs = m.heldFrom(owned).filter((id) => d.rootSet.has(id) || d.shared.has(id));
      const title = names.get(type.name) > 1 && type.namespace ? `${type.namespace}.${type.name}` : type.name;
      push(tabOf(m, `root:${root}`, title, owned, stubs));
    }
    push(tabOf(m, "shared", "Shared", d.shared, m.heldFrom(d.shared).filter((id) => d.rootSet.has(id))));
    push(tabOf(m, "unowned", "Unowned", d.unowned, m.heldFrom(d.unowned).filter((id) => d.rootSet.has(id) || d.owned.has(id))));
    return tabs;
  }
  if (lens === "application") {
    const domain = m.domain().all;
    const groups = new Map();
    for (const id of m.order) {
      if (domain.has(id) || !m.shown(id)) continue;
      const ns = m.types.get(id).namespace ?? "";
      if (!groups.has(ns)) groups.set(ns, new Set());
      groups.get(ns).add(id);
    }
    const keys = [...groups.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const shared = sharedNamespace(keys);
    for (const ns of keys) {
      const full = ns || GLOBAL_NAMESPACE;
      const tab = tabOf(m, `ns:${ns}`, shared ? ns.slice(shared.length + 1) : full, groups.get(ns), []);
      if (tab) tabs.push({ ...tab, fullTitle: full });
    }
    return tabs;
  }
  const drawn = new Set(m.order.filter(m.shown));
  if (drawn.size === 0) return [];
  return [{
    id: "everything", title: "Everything", fullTitle: "Everything",
    types: m.order.filter((id) => drawn.has(id)).map((id) => ({ type: m.types.get(id), stub: false, referenced: [] })),
    uses: m.uses.filter((u) => drawn.has(u.from) && drawn.has(u.to)),
  }];
}

// The tab a type is drawn in full in, the tab's id; null when none draws it.
export const tabOwning = (tabs, typeId) => tabs.find((t) => t.types.some((x) => !x.stub && x.type.id === typeId))?.id ?? null;

// A type's member lines at a detail: none at names, its public members at public, every one at all.
export function membersAt(type, detail) {
  if (detail === "names") return [];
  return (detail === "all" ? type.allMembers : type.publicMembers) ?? [];
}

// The label a connector carries per use: a holding one bare.
const USE_LABELS = { inherits: "inherits", references: "uses" };

// The largest tab laid out, as for a flowchart (./flowchart.js): the layout runs while the pane
// renders, and past this it would hold the window for seconds.
const MAX_TYPES = 200;
const MAX_USES = 300;
// Why a tab is not drawn and what to pick instead; null when it is drawn.
export function tooLarge(tab, lens) {
  if (tab.types.length <= MAX_TYPES && tab.uses.length <= MAX_USES) return null;
  const other = lens === "everything" ? "Pick Domain or Application, or an element with less code." : "Pick another tab, or an element with less code.";
  return `Not drawn: too large, with ${tab.types.length} types and ${tab.uses.length} uses. ${other}`;
}

// A tab laid out for the diagram surface: each type a box — the stereotype over its name, its
// members at the detail, "+ n more" past MEMBER_LINES, the edge its role's (a root in the accent,
// a value object in teal, a stub dashed), the badge the count of its other uses — and each use a
// connector from the user to the used: a holding one bare, an inheriting one labelled "inherits",
// and, in the Everything lens alone, any other one labelled "uses".
export function codeDiagram(tab, detail = DEFAULT_DETAIL, { memberLines = MEMBER_LINES } = {}) {
  const nodes = tab.types.map(({ type, stub, referenced }) => {
    const members = stub ? [] : membersAt(type, detail);
    const lines = members.length > memberLines
      ? [...members.slice(0, memberLines - 1), { text: `+ ${members.length - memberLines + 1} more`, muted: true }]
      : members;
    return {
      id: type.id, title: type.name, stereotype: type.stereotype, lines,
      border: stub ? "dashed" : ROLE_BORDERS[type.role] ?? "solid",
      ...(referenced.length ? { badge: String(referenced.length) } : {}),
    };
  });
  const edges = tab.uses.map((u) => ({ id: `${u.from}->${u.to}`, from: u.from, to: u.to, ...(USE_LABELS[u.kind] ? { label: USE_LABELS[u.kind] } : {}) }));
  return layoutInside(nodes, edges);
}
