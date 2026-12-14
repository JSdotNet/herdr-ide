// The C4 reading view (design artboard C4) in the Devbook tab's reading pane: the workspace path
// and the focused element, C4 and the scope's title, the level switch Context / Containers /
// Components / Code, the diagram on the diagram surface (./diagram-view.js) — the focused
// element's boundary dashed around its children — a legend of the delivery states, and DOCUMENTED
// BY: the chapters whose `c4` names the focused element. ./c4-model.js reads the DSL and lays each
// level out; this file reads the worktree and draws. ./c4-open.js opens it; main.js shows it in
// place of a chapter while `tab.c4` is set, and opening a chapter closes it.
//
// A press on a box focuses its element (the boundary its scope); on a connector it lists the
// relationships the connector stands for. The model and the states are read when the view opens.

import { exec, readTextFile } from "herdr";
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { colors, fontWeight, fonts } from "./backlog-theme.js";
import { STATE_BOXES } from "./diagram.js";
import { DiagramSurface } from "./diagram-view.js";
import { chapterLabel } from "./reading-header.js";
import {
  LEVELS, WORKSPACE, allCodePaths, c4Diagram, codePathsOf, containersWithComponents, documentedBy, elementOfBox, elementStates,
  includesOf, levelOf, parseWorkspace, scopeOf, stereotypeOf, systemOf, viewTarget,
} from "./c4-model.js";

const failure = (e) => String(e?.message ?? e);
const HEIGHT = 520;
// The legend, the artboard's words.
const LEGEND = [["built", "built · code maps"], ["building", "building · this branch"], ["planned", "planned · no code yet"]];

// The workspace and its includes, the elements' states against the worktree and the branch.
async function readC4(tab, root) {
  const files = {};
  const want = [WORKSPACE];
  while (want.length) {
    const path = want.shift();
    if (path in files) continue;
    const text = await readTextFile(`${root}/${path}`).catch(() => null);
    if (text === null) {
      if (path === WORKSPACE) throw new Error(`This worktree has no ${WORKSPACE}.`);
      continue;
    }
    files[path] = text;
    want.push(...includesOf(text, path));
  }
  const model = parseWorkspace(files);
  const chapters = tab.local ?? [];
  const codePaths = codePathsOf(model, chapters);
  const paths = allCodePaths(codePaths);
  const [listed, changed] = await Promise.all([
    paths.length
      ? exec("git", ["-C", root, "-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard", "--", ...paths], { timeout: 20_000 }).catch(() => null)
      : null,
    tab.changedFiles(root).catch(() => []),
  ]);
  const existing = listed?.code === 0 ? listed.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
  return { model, chapters, states: elementStates(model, { codePaths, existing, changed }) };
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
// The level and focus last shown are kept for the area chip, even after a chapter closed the view.
export function openC4(tab, request, cx, otherwise = null) {
  const root = tab.source === "worktree" ? tab.root : null;
  const prev = tab.c4 ?? tab.c4Last ?? null;
  const held = prev?.root === root ? prev : null;
  const c4 = {
    root, model: held?.model ?? null, chapters: held?.chapters ?? [], states: held?.states ?? new Map(),
    level: held?.level ?? "context", focus: held?.focus ?? null, picked: null, notice: null,
    surfaces: held?.surfaces ?? new Map(), diagrams: new Map(), error: null, loading: true,
  };
  tab.c4 = c4;
  tab.c4Last = c4;
  tab.selection = null;
  tab.said = null;
  cx.notify();
  if (!root) {
    if (otherwise) {
      otherwise(cx);
      return;
    }
    Object.assign(c4, { loading: false, error: "The C4 view reads the workspace from the session's worktree, and this session has none with a devbook." });
    return;
  }
  cx.spawn(async (cx) => {
    try {
      const read = await readC4(tab, root);
      if (tab.c4 !== c4) return;
      const target = targetOf(read.model, request, held);
      if (!target && otherwise) {
        otherwise(cx);
        return;
      }
      // The diagrams drawn from the held model while this read ran are laid out again.
      Object.assign(c4, read, { loading: false, diagrams: new Map() }, target ? { level: target.level, focus: target.focus, notice: target.notice ?? null } : {});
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

function levelSwitch(c4) {
  const row = h_flex().id("c4-levels").flex_none().rounded(6).border(1).border_color(colors.border).overflow_hidden();
  for (const l of LEVELS) {
    const on = l.key === c4.level;
    row.child(div().id(`c4-level-${l.key}`).px(12).py(5).text_size(12).cursor_pointer()
      .when(on, (el) => el.bg(colors.primary).text_color(colors.textInverse).font_weight(fontWeight.semibold))
      .when(!on, (el) => el.text_color(colors.textSecondary).hover((s) => s.bg(colors.backgroundRaised)))
      .on_click((_e, cx) => { c4.level = l.key; c4.picked = null; cx.notify(); })
      .child(l.label));
  }
  return h_flex().child(row);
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
  if (c4.level === "code") {
    return div().id("c4-code").px(14).py(18).rounded(8).border(1).border_color(colors.backgroundRaised).bg(colors.backgroundAlt)
      .text_size(12).text_color(t.muted).child("Code level comes in the next step.");
  }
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
    .child(div().font_family(fonts.mono).text_size(11).text_color(t.muted).truncate().child(`${WORKSPACE} › ${c4.focus ?? ""}`))
    .child(h_flex().gap(10).items_center()
      .child(div().flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(t.dim).child("C4"))
      .child(div().flex_1().min_w(0).text_size(22).font_weight(fontWeight.medium).truncate().child(`${scope?.name ?? "C4"} — ${noun}`)))
    .child(levelSwitch(c4))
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
