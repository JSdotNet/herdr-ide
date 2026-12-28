// The C4 reading view (design artboard C4) in the Devbook tab's reading pane: the workspace path
// and the focused element, C4 and the scope's title, the level switch Context / Containers /
// Components / Code, the diagram on the diagram surface (./diagram-view.js) — the focused
// element's boundary dashed around its children — a legend of the delivery states, and DOCUMENTED
// BY: the chapters whose `c4` names the focused element. ./c4-model.js reads the DSL and lays each
// level out; ./c4-source.js picks where the inputs are read — the session's worktree, else the
// checkout's remote default branch, named in the level bar — and this file reads them and draws. ./c4-open.js opens it; main.js shows it in
// place of a chapter while `tab.c4` is set, and opening a chapter closes it.
//
// A press on a box focuses its element (the boundary its scope); on a connector it lists the
// relationships the connector stands for. The model and the states are read when the view opens.
//
// Code draws the focused element's code the way the desktop's C4 zoom does (./c4-code.js): the C#
// under the `code` of the chapters whose `c4` names it, else the Mermaid of its generated code view,
// in the tabs of a lens — Domain, Application or Everything, more than TAB_LIMIT tabs a picker — at
// the Names / Public / All detail every lens shares. The code is read when Code is first shown
// for an element.

import { exec, readTextFile } from "herdr";
import { NO_SOURCE, c4SourceOf, workspaceOf } from "./c4-source.js";
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { colors, fontWeight, fonts } from "./backlog-theme.js";
import { STATE_BOXES } from "./diagram.js";
import { DiagramSurface } from "./diagram-view.js";
import { chapterLabel } from "./reading-header.js";
import {
  LEVELS, allCodePaths, c4Diagram, codePathsOf, codeViewOf, containersWithComponents, documentedBy, elementOfBox, elementStates,
  includesOf, levelOf, parseWorkspace, scopeOf, stereotypeOf, systemOf, viewTarget,
} from "./c4-model.js";
import {
  DEFAULT_DETAIL, DETAILS, LENSES, TAB_LIMIT, codeDiagram, codeFilesOf, codeFromMermaid, codeTabs, defaultLens, csharpPartsOf, levelOfParts, membersAt, tabOwning, tooLarge,
} from "./c4-code.js";

import { STUCK_MS, inSlices } from "./slices.js";

const failure = (e) => String(e?.message ?? e);
const HEIGHT = 520;
// The legend, the artboard's words.
const LEGEND = [["built", "built · code maps"], ["building", "building · this branch"], ["planned", "planned · no code yet"]];

// The workspace and its includes, the elements' states against the worktree and the branch, read
// through `source` (./c4-source.js). Read from a ref, nothing counts as changed on a branch.
async function readC4(tab, source) {
  const { workspace, text: entry } = await workspaceOf(source);
  const files = { [workspace]: entry };
  const want = [...includesOf(entry, workspace)];
  while (want.length) {
    const path = want.shift();
    if (path in files) continue;
    const text = await source.read(path);
    if (text === null) continue;
    files[path] = text;
    want.push(...includesOf(text, path));
  }
  const model = parseWorkspace(files, workspace);
  const chapters = tab.everything ?? tab.local ?? [];
  const codePaths = codePathsOf(model, chapters);
  const paths = allCodePaths(codePaths);
  const [listed, changed] = await Promise.all([
    paths.length ? source.list(paths) : null,
    source.from === "worktree" ? tab.changedFiles(source.root).catch(() => []) : [],
  ]);
  const existing = listed ?? [];
  // The listing is kept for Code, which reads the focused element's C# out of it.
  const listing = listed || !paths.length ? existing : null;
  return { workspace, model, chapters, codePaths, listing, states: elementStates(model, { codePaths, existing, changed }) };
}

// The most C# files one element's Code level reads, and how many are read at once.
const CODE_FILES = 1500;
const READ_BATCH = 24;

// Whether the focused element's code is read, or being read: a read still loading after STUCK_MS was
// stopped mid-way and is started again.
const codeHeld = ({ code, focus }) => code?.focus === focus && !code.error && !(code.loading && Date.now() - code.at > STUCK_MS);

// Reads the focused element's code into `c4.code` once per element: the C# under its code paths
// in the listing readC4 made (bin/ and obj/ left out), else its generated code view's Mermaid; `level` stays null
// when it has neither. The lens opens on the level's default, the detail is kept.
async function readCode(c4, cx) {
  const focus = c4.focus;
  if (codeHeld(c4)) return;
  const code = {
    focus, loading: true, at: Date.now(), error: null, level: null, source: null, folders: [], files: 0, truncated: false,
    lens: null, tab: null, picker: false, picked: null, tabs: new Map(), diagrams: new Map(),
  };
  c4.code = code;
  try {
    const paths = c4.codePaths?.get(focus) ?? [];
    const source = c4.reader;
    if (paths.length && source) {
      if (!c4.listing) throw new Error(`git could not list the code paths of ${source.label}.`);
      const all = codeFilesOf(c4.listing, paths);
      const files = all.slice(0, CODE_FILES);
      const texts = [];
      for (let i = 0; i < files.length; i += READ_BATCH) {
        texts.push(...await Promise.all(files.slice(i, i + READ_BATCH).map(async (path) => ({ path, text: (await source.read(path)) ?? "" }))));
      }
      const level = levelOfParts(await inSlices(texts, csharpPartsOf, cx));
      if (level.types.length) Object.assign(code, { source: "csharp", level, folders: paths, files: files.length, truncated: all.length > files.length });
    }
    const view = code.level ? null : codeViewOf(c4.model, focus);
    if (view && source) {
      const text = await source.read(view.source);
      if (text === null) throw new Error(`The code view's ${view.source} is not in ${source.label}.`);
      const level = codeFromMermaid(text, view.source);
      if (level.types.length) Object.assign(code, { source: "mermaid", level, folders: [view.source], files: 1 });
    }
    if (code.level) code.lens = defaultLens(code.level);
  } catch (e) {
    code.error = failure(e);
  }
  code.loading = false;
}

// Shows Code for the focused element, reading its code when it is not read yet.
function showCode(c4, cx) {
  cx.notify();
  if (codeHeld(c4)) return;
  cx.spawn(async (cx) => {
    await readCode(c4, cx);
    cx.notify();
  });
}

// Where a request lands once the model is read: { level, focus, notice? }, null for a view that
// draws no level here.
function targetOf(model, request, held) {
  if (request.view) return viewTarget(model, request.view);
  if (request.element) {
    if (model.elements.has(request.element)) return { level: levelOf(model, request.element), focus: request.element };
    return { level: "context", focus: systemOf(model, null), notice: `The workspace defines no element ${request.element}.` };
  }
  return { level: held?.level ?? "context", focus: held?.focus ?? systemOf(model, null) };
}

// Opens the view for a request — { view }, { element } or { area } — reading the workspace again.
// `otherwise(cx)` runs when a view's key opens no level here, or the workspace cannot be read.
// The level and focus last shown are kept for the C4 row, even after a chapter closed the view.
export function openC4(tab, request, cx, otherwise = null) {
  const root = tab.root ?? null;
  const worktree = tab.source === "worktree";
  const prev = tab.c4 ?? tab.c4Last ?? null;
  const held = prev?.root === root && (prev.from === "worktree") === worktree ? prev : null;
  const c4 = {
    // `reader` is where the inputs are read (./c4-source.js), `from` "worktree" or the ref read.
    root, reader: held?.reader ?? null, from: held?.from ?? (worktree ? "worktree" : null), model: held?.model ?? null, chapters: held?.chapters ?? [], states: held?.states ?? new Map(), codePaths: held?.codePaths ?? new Map(), listing: held?.listing ?? null,
    code: null, codeDetail: held?.codeDetail ?? DEFAULT_DETAIL,
    level: held?.level ?? "context", focus: held?.focus ?? null, picked: null, notice: null,
    surfaces: held?.surfaces ?? new Map(), diagrams: new Map(), error: null, loading: true,
  };
  tab.c4 = c4;
  tab.c4Last = c4;
  // The state filter is not drawn over the view; left open it would take the next press.
  tab.filterOpen = false;
  tab.selection = null;
  tab.said = null;
  cx.notify();
  if (!root) {
    if (otherwise) {
      otherwise(cx);
      return;
    }
    Object.assign(c4, { loading: false, error: NO_SOURCE });
    return;
  }
  cx.spawn(async (cx) => {
    try {
      const source = await c4SourceOf(tab, { exec, readTextFile });
      if (tab.c4 !== c4) return;
      if (!source) throw new Error(NO_SOURCE);
      Object.assign(c4, { reader: source, from: source.from });
      // DOCUMENTED BY and the element states name chapters of every area, not the picked one's.
      if (typeof tab.allModels === "function") await tab.allModels(cx);
      if (tab.c4 !== c4) return;
      const read = await readC4(tab, source);
      if (tab.c4 !== c4) return;
      const target = targetOf(read.model, request, held);
      if (!target && otherwise) {
        otherwise(cx);
        return;
      }
      // The diagrams drawn from the held model while this read ran are laid out again.
      Object.assign(c4, read, { loading: false, diagrams: new Map() }, target ? { level: target.level, focus: target.focus, notice: target.notice ?? null } : {});
      if (c4.level === "code") await readCode(c4, cx);
    } catch (e) {
      if (tab.c4 !== c4) return;
      // A view's card still reads as Markdown when the workspace cannot be read.
      if (otherwise) {
        otherwise(cx);
        return;
      }
      Object.assign(c4, { loading: false, error: failure(e) });
    }
    cx.notify();
  });
}

// The level's diagram, laid out once per level, scope and focus.
function diagramOf(c4) {
  const key = `${c4.level}|${scopeOf(c4.model, c4.level, c4.focus)}|${c4.focus}`;
  if (!c4.diagrams.has(key)) {
    if (c4.diagrams.size > 12) c4.diagrams.clear();
    c4.diagrams.set(key, c4Diagram(c4.model, c4.level, c4.focus, { states: c4.states }));
  }
  return c4.diagrams.get(key);
}

function surfaceOf(c4, level, scope) {
  const key = `${level}|${scope}`;
  if (!c4.surfaces.has(key)) c4.surfaces.set(key, new DiagramSurface(`c4-${level}-${scope}`));
  return c4.surfaces.get(key);
}

const quiet = (t, text) => div().text_size(12).text_color(t.muted).child(text);

// A segmented switch: one cell per item, the current one filled in the accent.
function segmented(id, items, current, onPick) {
  const row = h_flex().id(id).flex_none().rounded(6).border(1).border_color(colors.border).overflow_hidden();
  for (const item of items) {
    const on = item.key === current;
    row.child(div().id(`${id}-${item.key}`).px(12).py(5).text_size(12).cursor_pointer()
      .when(on, (el) => el.bg(colors.primary).text_color(colors.textInverse).font_weight(fontWeight.semibold))
      .when(!on, (el) => el.text_color(colors.textSecondary).hover((s) => s.bg(colors.backgroundRaised)))
      .on_click((_e, cx) => onPick(item.key, cx))
      .child(item.label));
  }
  return row;
}

// The level switch and, read off a ref rather than the worktree, where the workspace came from.
function levelSwitch(t, c4) {
  return h_flex().gap(10).items_center().child(segmented("c4-levels", LEVELS, c4.level, (key, cx) => {
    c4.level = key;
    c4.picked = null;
    if (key === "code") showCode(c4, cx);
    else cx.notify();
  }))
    .when(Boolean(c4.from) && c4.from !== "worktree", (el) => el.child(div().id("c4-from").text_size(11).text_color(t.muted)
      .tooltip("This session has no worktree: the view reads the repository's remote default branch.")
      .child(`workspace from ${c4.from}`)));
}

function legend(t) {
  const row = h_flex().id("c4-legend").flex_wrap().gap(14).text_size(11).text_color(t.muted);
  for (const [key, label] of LEGEND) {
    const s = STATE_BOXES[key];
    row.child(h_flex().gap(5).items_center()
      .child(div().w(14).h(10).rounded(2).border(1).border_color(s.line).when(Boolean(s.bg), (el) => el.bg(s.bg)).when(s.dashed, (el) => el.border_dashed()))
      .child(label));
  }
  return row;
}

// The relationships a picked connector stands for, one line each.
function picked(t, c4, d) {
  const rels = c4.picked ? d.edges.get(c4.picked) : null;
  if (!rels?.length) return null;
  const name = (id) => c4.model.elements.get(id)?.name ?? id;
  return v_flex().id("c4-picked").gap(4).px(10).py(8).rounded(6).bg(colors.backgroundAlt).text_size(12)
    .children(rels.map((r, i) => div().id(`c4-rel-${i}`).text_color(t.muted)
      .child(`${name(r.from)} → ${name(r.to)}: ${r.description || "uses"}${r.technology ? ` [${r.technology}]` : ""}`)));
}

// What the level draws: the surface, or why it draws nothing.
function stage(t, c4) {
  if (c4.level === "code") return codeStage(t, c4);
  const d = diagramOf(c4);
  if (d.empty) {
    const scope = c4.model.elements.get(d.scope);
    const system = systemOf(c4.model, c4.focus);
    const choices = c4.level === "components" ? containersWithComponents(c4.model, system) : [];
    return v_flex().id("c4-empty").gap(8).px(14).py(14).rounded(8).border(1).border_color(colors.backgroundRaised).bg(colors.backgroundAlt)
      .child(quiet(t, scope ? `${scope.name} has no ${c4.level === "components" ? "components" : "containers"} in the model.` : "The workspace has no software system to draw."))
      .when(choices.length > 0, (el) => el.child(h_flex().flex_wrap().gap(6).children(choices.map((id) => chipFor(t, `c4-pick-${id}`, c4.model.elements.get(id).name, id, (cx) => {
        c4.focus = id;
        cx.notify();
      })))));
  }
  const surface = surfaceOf(c4, c4.level, d.scope);
  return v_flex().gap(8)
    .child(surface.render(t, d.diagram, {
      height: HEIGHT,
      onSelect: (hit, cx) => {
        if (hit.kind === "box") {
          c4.focus = elementOfBox(hit.id);
          c4.picked = null;
        } else if (hit.kind === "connector") c4.picked = hit.id;
        cx.notify();
      },
    }))
    .when(Boolean(c4.picked), (el) => { const p = picked(t, c4, d); return p ? el.child(p) : el; });
}

// ── Code ───────────────────────────────────────────────────────────────────────────────────────

const LENS_EMPTY = {
  domain: "No type here is marked as part of a domain model at this detail.",
  application: "Every type drawn at this detail is the domain model's: see Domain.",
  everything: "Nothing is drawn at this detail: switch to All.",
};

const card = (id) => v_flex().id(id).gap(8).px(14).py(14).rounded(8).border(1).border_color(colors.backgroundRaised).bg(colors.backgroundAlt);

// The tabs a lens offers at a detail, once per lens and detail.
function tabsOf(code, detail) {
  const key = `${code.lens}|${detail}`;
  if (!code.tabs.has(key)) code.tabs.set(key, codeTabs(code.level, code.lens, detail));
  return code.tabs.get(key);
}

function codeDiagramOf(code, tab, detail) {
  const key = `${code.lens}|${detail}|${tab.id}`;
  if (!code.diagrams.has(key)) {
    if (code.diagrams.size > 12) code.diagrams.clear();
    code.diagrams.set(key, codeDiagram(tab, detail));
  }
  return code.diagrams.get(key);
}

// The elements whose code the level can draw — code paths or a generated code view — the
// focused one's own descendants first, else every one.
function elementsWithCode(c4) {
  const has = (id) => (c4.codePaths?.get(id)?.length ?? 0) > 0 || Boolean(codeViewOf(c4.model, id));
  const all = [...c4.model.elements.values()].filter((e) => has(e.id)).sort((a, b) => a.order - b.order);
  const under = (e) => { for (let at = e.parent; at; at = c4.model.elements.get(at)?.parent) if (at === c4.focus) return true; return false; };
  const own = all.filter(under);
  return (own.length ? own : all).map((e) => e.id).slice(0, 24);
}

// Tabs as chips up to TAB_LIMIT; past it a picker, the tab shown and a list that opens under it.
function tabRow(t, code, tabs, current) {
  const pick = (id, cx) => {
    code.tab = id;
    code.picker = false;
    code.picked = null;
    cx.notify();
  };
  if (tabs.length <= TAB_LIMIT) {
    return h_flex().id("c4-code-tabs").flex_wrap().gap(6).children(tabs.map((tab) => {
      const on = tab.id === current?.id;
      return div().id(`c4-code-tab-${tab.id}`).px(8).py(2).rounded(4).border(1).text_size(12).cursor_pointer().tooltip(tab.fullTitle)
        .when(on, (el) => el.border_color(colors.primary).bg(colors.primary).text_color(colors.textInverse).font_weight(fontWeight.semibold))
        .when(!on, (el) => el.border_color(colors.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => pick(tab.id, cx))
        .child(tab.title);
    }));
  }
  const col = v_flex().id("c4-code-picker").gap(4)
    .child(h_flex().child(h_flex().id("c4-code-picker-head").gap(8).items_center().px(10).py(4).rounded(6).border(1).border_color(colors.border)
      .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(current?.fullTitle ?? "Pick a tab")
      .on_click((_e, cx) => { code.picker = !code.picker; cx.notify(); })
      .child(div().text_size(12).font_weight(fontWeight.semibold).child(current?.title ?? "Pick a tab"))
      .child(div().text_size(11).text_color(t.muted).child(`${tabs.length} tabs ${code.picker ? "▴" : "▾"}`))));
  if (!code.picker) return col;
  return col.child(v_flex().id("c4-code-picker-list").max_h(280).overflow_y_scrollbar().rounded(6).border(1).border_color(colors.border).bg(colors.backgroundAlt)
    .children(tabs.map((tab) => h_flex().id(`c4-code-pick-${tab.id}`).gap(8).px(10).py(4).cursor_pointer().hover((s) => s.bg(t.hover))
      .when(tab.id === current?.id, (el) => el.bg(colors.backgroundRaised))
      .on_click((_e, cx) => pick(tab.id, cx))
      .child(div().flex_1().min_w(0).text_size(12).truncate().child(tab.fullTitle))
      .child(div().flex_none().text_size(11).text_color(t.muted).child(`${tab.types.length}`)))));
}

// The type a press picked: its stereotype, files, members and the uses its badge counts.
function pickedType(t, code, tab) {
  const entry = tab?.types.find((x) => x.type.id === code.picked);
  if (!entry) return null;
  const { type, referenced } = entry;
  const members = membersAt(type, "all");
  return v_flex().id("c4-code-picked").gap(4).px(10).py(8).rounded(6).bg(colors.backgroundAlt).text_size(12)
    .child(h_flex().gap(8).items_center()
      .child(div().font_weight(fontWeight.semibold).child(type.name))
      .child(div().text_size(11).text_color(t.muted).truncate().child(type.stereotype)))
    .when(type.files.length > 0, (el) => el.child(div().font_family(fonts.mono).text_size(11).text_color(t.muted).child(type.files.join(" · "))))
    .child(div().text_color(t.muted).child(referenced.length
      ? `Also uses, drawn without an arrow: ${referenced.join(", ")}`
      : entry.stub ? "Drawn by name: another tab owns it." : "Every use it makes here is an arrow."))
    .when(members.length > 0, (el) => el.child(v_flex().id("c4-code-members").font_family(fonts.mono).text_size(11).text_color(t.muted)
      .children(members.slice(0, 40).map((m, i) => div().id(`c4-code-member-${i}`).truncate().child(m)))
      .when(members.length > 40, (e) => e.child(div().child(`+ ${members.length - 40} more`)))));
}

// What Code draws: the lens and detail switches, the tabs, the tab on the diagram surface, and
// what a press on a type picked; else why it draws nothing.
function codeStage(t, c4) {
  const code = c4.code;
  const name = c4.model.elements.get(c4.focus)?.name ?? c4.focus ?? "This element";
  if (!code || code.focus !== c4.focus || code.loading) return card("c4-code").child(quiet(t, `Reading ${name}'s code…`));
  if (code.error) return card("c4-code").child(quiet(t, code.error));
  if (!code.level) {
    const choices = elementsWithCode(c4);
    return card("c4-code")
      .child(quiet(t, `${name} maps to no code: no chapter whose c4 names it has a code path, and the workspace has no code view of it.`))
      .when(choices.length > 0, (el) => el.child(h_flex().flex_wrap().gap(6).children(choices.map((id) => chipFor(t, `c4-code-pick-${id}`, c4.model.elements.get(id).name, id, (cx) => {
        c4.focus = id;
        showCode(c4, cx);
      })))));
  }
  const detail = c4.codeDetail;
  const tabs = tabsOf(code, detail);
  const current = tabs.find((x) => x.id === code.tab) ?? tabs[0] ?? null;
  const controls = h_flex().id("c4-code-controls").flex_wrap().gap(10).items_center()
    .child(segmented("c4-code-lens", LENSES, code.lens, (key, cx) => {
      Object.assign(code, { lens: key, tab: null, picker: false, picked: null });
      cx.notify();
    }))
    .child(segmented("c4-code-detail", DETAILS, detail, (key, cx) => {
      c4.codeDetail = key;
      cx.notify();
    }));
  const from = code.source === "mermaid"
    ? `${code.level.types.length} types from the generated ${code.folders[0]}`
    : `${code.level.types.length} types from ${code.files} files in ${code.folders.join(", ")}${code.truncated ? ` (the first ${code.files})` : ""}`;
  const stage = v_flex().gap(8).child(controls);
  if (!current) return stage.child(card("c4-code-empty").child(quiet(t, LENS_EMPTY[code.lens]))).child(quiet(t, from));
  const large = tooLarge(current, code.lens);
  if (large) return stage.child(tabRow(t, code, tabs, current)).child(card("c4-code-large").child(quiet(t, large))).child(quiet(t, from));
  const d = codeDiagramOf(code, current, detail);
  // One surface per tab, so a change of detail keeps its zoom; a long stay in Code starts afresh.
  if (c4.surfaces.size > 40) c4.surfaces.clear();
  const surface = surfaceOf(c4, "code", `${c4.focus}|${code.lens}|${current.id}`);
  return stage
    .child(tabRow(t, code, tabs, current))
    .child(surface.render(t, d, {
      height: HEIGHT,
      onSelect: (hit, cx) => {
        if (hit.kind !== "box") return;
        // A stub opens the tab that draws it in full.
        const stub = current.types.find((x) => x.type.id === hit.id)?.stub;
        const owner = stub ? tabOwning(tabs, hit.id) : null;
        if (owner) code.tab = owner;
        code.picked = hit.id;
        cx.notify();
      },
    }))
    .when(Boolean(code.picked), (el) => {
      const shown = tabs.find((x) => x.id === code.tab) ?? current;
      const p = pickedType(t, code, shown);
      return p ? el.child(p) : el;
    })
    .child(quiet(t, `${from}. A solid arrow holds the type, a labelled one inherits it; a count on a type is how many others it uses without an arrow.`));
}

function chipFor(t, id, label, tooltip, onClick) {
  return div().id(id).px(8).py(2).rounded(4).border(1).border_color(colors.border).text_size(12).text_color(t.foreground)
    .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(tooltip).on_click((_e, cx) => onClick(cx)).child(label);
}

function documented(tab, t, c4) {
  const paths = c4.focus ? documentedBy(c4.focus, c4.chapters) : [];
  const section = v_flex().id("c4-documented").gap(6).pt(10).border_t(1).border_color(t.border)
    .child(div().text_size(11).font_weight(fontWeight.semibold).text_color(t.muted).child("DOCUMENTED BY"));
  if (paths.length === 0) return section.child(quiet(t, c4.focus ? `No chapter's c4 names ${c4.focus}.` : "No element is focused."));
  return section.child(h_flex().id("c4-documented-row").flex_wrap().gap(6)
    .children(paths.map((p) => chipFor(t, `c4-doc-${p}`, chapterLabel(p), p, (cx) => tab.openChapter(p, cx)))));
}

// The reading pane while the C4 view is open.
export function c4Pane(tab, t) {
  const c4 = tab.c4;
  const pane = v_flex().id("devbook-chapter").flex_1().min_h(0).p(16).gap(12).overflow_y_scrollbar();
  if (c4.error) return pane.child(quiet(t, c4.error));
  if (!c4.model) return pane.child(quiet(t, "Reading the C4 model…"));
  const scopeId = scopeOf(c4.model, c4.level, c4.focus);
  const scope = c4.model.elements.get(scopeId);
  const focus = c4.model.elements.get(c4.focus);
  const noun = LEVELS.find((l) => l.key === c4.level)?.noun ?? c4.level;
  return pane
    .child(div().font_family(fonts.mono).text_size(11).text_color(t.muted).truncate().child(`${c4.workspace} › ${c4.focus ?? ""}`))
    .child(h_flex().gap(10).items_center()
      .child(div().flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(t.dim).child("C4"))
      .child(div().flex_1().min_w(0).text_size(22).font_weight(fontWeight.medium).truncate().child(`${scope?.name ?? "C4"} — ${noun}`)))
    .child(levelSwitch(t, c4))
    .when(Boolean(c4.notice), (el) => el.child(quiet(t, c4.notice)))
    .when(Boolean(focus), (el) => el.child(v_flex().id("c4-focus").gap(2)
      .child(h_flex().gap(8).items_center()
        .child(div().font_weight(fontWeight.semibold).child(focus.name))
        .child(div().text_size(11).text_color(t.muted).child(stereotypeOf(focus)))
        .when(Boolean(c4.states.get(focus.id)), (e) => e.child(div().text_size(11).text_color(STATE_BOXES[c4.states.get(focus.id)].ink).child(c4.states.get(focus.id)))))
      .when(Boolean(focus.description), (e) => e.child(div().text_size(12).text_color(t.muted).child(focus.description)))))
    .when(c4.loading, (el) => el.child(quiet(t, "Reading the states…")))
    .child(stage(t, c4))
    .when(c4.level !== "code", (el) => el.child(legend(t)))
    .child(documented(tab, t, c4));
}
