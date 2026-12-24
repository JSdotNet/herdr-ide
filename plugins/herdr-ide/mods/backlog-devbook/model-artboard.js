// The reading pane's body for a domain model chapter (design artboard Model), drawn from what
// model-view.js answers, under four tabs: Diagram — the classDiagram laid out by
// ./diagram-layout.js on ./diagram-view.js's surface, a picked box's members under it; Fields —
// the `## Fields` groups with their field count and how many of their invariants are enforced,
// each opening to its fields; Invariants — the matching invariants page's invariants, enforced
// or open, each opening that page; Source — the chapter as Markdown, where a selection still
// takes a note. main.js frames it with the chapter header and LINKS row, and asks readModelFacts
// for the invariants pages the Markdown alone does not hold.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { colors, fontWeight, fonts, state as stateInk } from "./backlog-theme.js";
import { withLine } from "./change-line-view.js";
import { chapterOf } from "./devbook-source.js";
import { layoutGraph } from "./diagram-layout.js";
import { DiagramSurface } from "./diagram-view.js";
import { isModelChapter, memberText, modelViewOf, pagesToRead, tallyLabel } from "./model-view.js";

export const TABS = Object.freeze(["Diagram", "Fields", "Invariants", "Source"]);
const DIAGRAM_HEIGHT = 470;

// What the Model artboard needs beyond the chapter's Markdown: { pages: [{ path, markdown }] },
// the matching invariants page and those its Fields groups link to, each read with `read(path)`,
// where the tab reads its chapters; a page that cannot be read has markdown null. Null for any
// other chapter.
export async function readModelFacts({ read, path, markdown }) {
  if (!isModelChapter(chapterOf(path, markdown))) return null;
  const pages = await Promise.all(pagesToRead(path, markdown).map(async (p) => ({ path: p, markdown: await read(p).catch(() => null) })));
  return { pages };
}

// The view's own state for the chapter shown — the tab, the box picked, the groups open — kept
// per path until the tab follows another repository (main.js drops it then). The model is worked
// out again only when the Markdown or the invariants pages' text changed, and the diagram only
// when the Markdown did, so the surface keeps its cached paths across the 30-second re-reads; a
// new diagram is fitted afresh.
function stateOf(view, path, markdown, facts) {
  view.modelState ??= new Map();
  let s = view.modelState.get(path);
  if (!s) {
    s = { tab: "Diagram", picked: null, open: new Set(), surface: new DiagramSurface(`model-${view.modelState.size}`) };
    view.modelState.set(path, s);
  }
  const pages = facts?.pages ?? [];
  const pagesKey = pages.map((p) => `${p.path}\u0000${p.markdown ?? ""}`).join("\u0001");
  if (s.markdown !== markdown || s.pagesKey !== pagesKey) {
    s.model = modelViewOf(path, markdown, { pages });
    s.pagesKey = pagesKey;
    s.facts = facts;
  }
  if (s.markdown !== markdown) {
    s.markdown = markdown;
    s.diagram = s.model.graph ? layoutGraph(s.model.graph) : null;
    s.surface.view = null;
    s.surface.fitted = true;
    if (s.picked && !s.model.diagram?.classes.some((c) => c.id === s.picked)) s.picked = null;
  }
  return s;
}

const label = (text) => div().text_size(11).font_weight(fontWeight.semibold).text_color(colors.textSecondary).child(text);
const dim = (text) => div().text_size(12).text_color(colors.textDisabled).child(text);

// The tab strip: the picked tab underlined in the accent; Fields carries its field count and
// Invariants its enforced/total.
function tabs(view, t, path, s) {
  const counts = {
    Fields: s.model.groups.length ? ` · ${s.model.fieldCount}` : "",
    Invariants: s.model.invariants.path ? ` · ${s.model.invariants.enforced}/${s.model.invariants.total}` : "",
  };
  // What the session's worktree changed, on the tab that shows it.
  const at = s.markdown.search(/^[ \t]*classDiagram\b/m);
  const changes = { Diagram: at < 0 ? null : view.changeAt(at, at + 1), Fields: view.sectionChange("fields"), Source: view.changeAt(0, Infinity) };
  const strip = h_flex().id("devbook-model-tabs").gap(4).border_b(1).border_color(colors.backgroundRaised);
  for (const name of TABS) {
    const on = s.tab === name;
    strip.child(withLine(div().id(`devbook-model-tab-${name}`), `model-tab-${name}`, changes[name]).px(10).py(6).border_b(2).text_size(13)
      .border_color(on ? colors.primary : "#00000000")
      .when(on, (el) => el.font_weight(fontWeight.medium).text_color(t.foreground))
      .when(!on, (el) => el.cursor_pointer().text_color(colors.textSecondary).hover((x) => x.text_color(t.foreground))
        .on_click((_e, cx) => {
          s.tab = name;
          // A selection in the hidden Source would keep a note box open on words no longer shown.
          if (name !== "Source" && view.selection?.path === path) view.selection = null;
          cx.notify();
        }))
      .child(`${name}${counts[name] ?? ""}`));
  }
  return strip;
}

// A picked box's or tag's card: its stereotype, name and every member.
function pickedCard(s) {
  const cls = s.model.diagram?.classes.find((c) => c.id === s.picked);
  if (!cls) return null;
  return v_flex().id("devbook-model-picked").gap(4).px(10).py(8).rounded(6).border(1).border_color(colors.border)
    .child(h_flex().gap(8).items_center()
      .when(Boolean(cls.stereotype), (el) => el.child(div().text_size(10).text_color(colors.textSecondary).child(`«${cls.stereotype}»`)))
      .child(div().font_weight(fontWeight.semibold).child(cls.id)))
    .child(v_flex().font_family(fonts.mono).text_size(11).text_color(colors.textSecondary)
      .children(cls.members.length ? cls.members.map((m) => div().child(memberText(m))) : [div().text_color(colors.textDisabled).child("no members")]));
}

function diagramTab(_view, t, s) {
  if (!s.diagram) return dim("This chapter has no Mermaid classDiagram to draw.");
  const pane = v_flex().gap(8).child(s.surface.render(t, s.diagram, {
    height: DIAGRAM_HEIGHT,
    onSelect: (hit, cx) => {
      const id = hit.kind === "box" ? hit.id : hit.kind === "tag" ? (hit.item?.text ?? null) : null;
      if (!id) return;
      s.picked = s.picked === id ? null : id;
      cx.notify();
    },
  }));
  const card = s.picked ? pickedCard(s) : null;
  pane.child(card ?? dim("The root is drawn in the accent, entities and value objects below it, enums as dashed tags. Pick a box or a tag to read all its members."));
  return pane;
}

function fieldsTab(view, t, s) {
  if (!s.model.groups.length) return dim("This model has no ## Fields section.");
  const list = v_flex().id("devbook-model-groups").gap(2).child(label("FIELD GROUPS"));
  if (!s.facts?.pages?.some((p) => p.markdown !== null)) list.child(dim("The invariants pages could not be read: no invariant is counted."));
  for (const g of s.model.groups) {
    const open = s.open.has(g.anchor);
    const tally = tallyLabel(g.tally);
    const count = g.fields.reduce((n, f) => n + f.names.length, 0);
    list.child(withLine(h_flex().id(`devbook-model-group-${g.anchor}`), `model-group-${g.anchor}`, view.sectionChange(g.anchor)).gap(8).h(26).px(6).items_center().rounded(4).cursor_pointer()
      .hover((x) => x.bg(t.hover)).tooltip(g.question || g.name)
      .on_click((_e, cx) => { if (open) s.open.delete(g.anchor); else s.open.add(g.anchor); cx.notify(); })
      .child(div().w(10).text_size(10).text_color(colors.textSecondary).child(open ? "▾" : "▸"))
      .child(div().flex_1().min_w(0).truncate().child(g.name))
      .child(div().text_size(11).text_color(colors.textDisabled).child(`${count} field${count === 1 ? "" : "s"}`))
      .child(div().text_size(11).text_color(tally.ink).child(tally.text)));
    if (!open) continue;
    const body = v_flex().gap(4).pl(24).pb(6);
    if (g.question) body.child(div().text_size(12).text_color(colors.textSecondary).child(g.question));
    for (const f of g.fields) {
      body.child(h_flex().gap(8).items_start()
        .child(div().flex_none().font_family(fonts.mono).text_size(11).text_color(t.foreground).child(f.names.join(" · ")))
        .child(div().flex_1().min_w(0).text_size(12).text_color(colors.textSecondary).child(f.meaning)));
    }
    list.child(body);
  }
  return list;
}

function invariantsTab(view, t, s) {
  const inv = s.model.invariants;
  if (!inv.path) return dim("No invariants page beside this model could be read.");
  const pane = v_flex().id("devbook-model-invariants").gap(2)
    .child(h_flex().gap(8).items_center()
      .child(label("INVARIANTS"))
      .child(div().text_size(11).text_color(colors.textDisabled).child(`${inv.enforced} of ${inv.total} enforced`))
      .child(div().flex_1())
      .child(div().id("devbook-model-invariants-open").text_size(12).text_color(colors.textSecondary).cursor_pointer()
        .hover((x) => x.text_color(t.foreground)).tooltip(inv.path)
        .on_click((_e, cx) => view.openChapter(inv.path, cx)).child("Open the invariants page")));
  let section = null;
  inv.rules.forEach((r, i) => {
    if (r.section && r.section !== section) {
      section = r.section;
      pane.child(div().pt(6).text_size(11).text_color(colors.textDisabled).child(section));
    }
    const ink = r.built ? stateInk.done : stateInk.needsYou;
    pane.child(h_flex().id(`devbook-model-invariant-${i}`).gap(8).px(6).py(3).items_center().rounded(4).cursor_pointer()
      .hover((x) => x.bg(t.hover)).tooltip(r.enforcedAt ? `Enforced at: ${r.enforcedAt}` : "Enforced at: open")
      .on_click((_e, cx) => view.openChapter(inv.path, cx))
      .child(div().size(8).rounded(2).flex_none().bg(ink))
      .child(div().flex_1().min_w(0).truncate().child(r.title))
      .child(div().text_size(11).text_color(ink).child(r.built ? "enforced" : "open")));
  });
  return pane;
}

// The chapter's body: `view` is the tab (openChapter, the selection), `facts` readModelFacts'
// answer, `text` the selectable Markdown of the whole chapter the Source tab shows.
export function modelArtboard(view, t, { path, markdown, facts, text }) {
  const s = stateOf(view, path, markdown, facts);
  const body = s.tab === "Fields" ? fieldsTab(view, t, s)
    : s.tab === "Invariants" ? invariantsTab(view, t, s)
      : s.tab === "Source" ? text
        : diagramTab(view, t, s);
  return v_flex().id("devbook-model").gap(12).child(tabs(view, t, path, s)).child(body);
}
