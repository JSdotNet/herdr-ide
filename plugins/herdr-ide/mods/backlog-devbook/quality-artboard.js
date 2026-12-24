// The reading pane's body for arc42's quality chapter (design artboard Quality), drawn from what
// quality-view.js answers: the opening caveat as a banner, the proved and unproved counts, one card
// per quality scenario, the section's other words, and the whole chapter behind a toggle so a note
// can still be left on its words. main.js frames it with the chapter header and LINKS row, and asks
// readQualityFacts for the journeys and test references the Markdown alone does not hold.

import { exec, readTextFile } from "herdr";
import { div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { colors, fontWeight } from "./backlog-theme.js";
import { itemChange } from "./change-lines.js";
import { withGutterLine, withLine } from "./change-line-view.js";
import { chapterOf } from "./devbook-source.js";
import { bodyStart } from "./reading-header.js";
import { STATES, isQualityChapter, journeyPointsAt, journeysOf, qualityViewOf, testReferencesOf } from "./quality-view.js";

// How long a worktree's test references are kept before they are searched again.
const REFS_MS = 60_000;
const held = new Map(); // root|stem → { at, output }

// Where a test lives: a tests folder, or a file named as a test in any stack — the devbook's own
// installed tooling left out, whose tests check the checker, not the product.
const TEST_FILES = [":(glob)tests/**", ":(glob)**/test/**", ":(glob)**/*Tests/**", ":(glob)**/*.test.*", ":(glob)**/*.spec.*", ":(glob)**/*Tests.cs", ":(glob)**/*_test.*", ":(exclude,glob).devbook/_tools/**"];

// The test lines that name the chapter's file, as `git grep -n` prints them; "" when none or git
// could not be asked.
async function grepTests(root, stem) {
  const key = `${root}|${stem}`;
  const kept = held.get(key);
  if (kept && Date.now() - kept.at < REFS_MS) return kept.output;
  const out = await exec("git", ["-C", root, "grep", "-n", "-I", "-i", "-F", stem, "--", ...TEST_FILES], { timeout: 15_000 }).catch(() => null);
  // git grep answers 1 when nothing matched.
  const output = out?.code === 0 ? String(out.stdout ?? "") : "";
  held.set(key, { at: Date.now(), output });
  return output;
}

// What the Quality artboard needs beyond the chapter's Markdown: { worktree, journeys, testRefs },
// worktree false and both [] without one; null for any other chapter. `models` are the tree's chapter models, read for
// the scenarios files whose journeys point at this chapter.
export async function readQualityFacts({ root, models = [], path, markdown }) {
  const model = chapterOf(path, markdown);
  if (!isQualityChapter(model, markdown)) return null;
  if (!root) return { worktree: false, journeys: [], testRefs: [] };
  const pointing = (models ?? []).filter((m) => (m.headings ?? []).some((h) => journeyPointsAt(h, path)));
  const files = await Promise.all(pointing.map(async (m) => ({ path: m.path, markdown: await readTextFile(`${root}/${m.path}`).catch(() => "") })));
  const stem = path.split("/").at(-1).replace(/\.md$/i, "");
  const testRefs = testReferencesOf(await grepTests(root, stem), path);
  return { worktree: true, journeys: journeysOf(files, path), testRefs };
}

const label = (text) => div().text_size(11).font_weight(fontWeight.semibold).text_color(colors.textSecondary).child(text);

// One scenario's card: its id in the accent, the attribute and its state, the target, the evidence
// as a dim line, and the bullets that open with its id.
function card(view, t, c, change) {
  const evidence = c.evidence.length ? h_flex().id(`quality-evidence-${c.anchor}`).flex_wrap().gap(4).text_size(11).text_color(colors.textDisabled)
    .child(div().child("Proved by")) : null;
  c.evidence.forEach((e, i) => {
    const word = e.kind === "journey" ? `journey ${e.text}` : e.kind === "tests" ? `tests ${e.text}` : `test ${e.text}`;
    const item = div().id(`quality-evidence-${c.anchor}-${i}`).child(`${i > 0 ? "· " : ""}${word}`);
    evidence.child(e.kind === "journey" && e.path
      ? item.cursor_pointer().hover((s) => s.text_color(t.foreground)).tooltip(`Open ${e.path}, journey ${e.text}`).on_click((_e, cx) => view.openChapter(e.path, cx))
      : item);
  });
  const body = v_flex().flex_1().min_w(0).gap(3)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).font_weight(fontWeight.medium).child(c.attribute))
      .child(div().flex_none().text_size(11).text_color(c.colour).child(`● ${c.label}`)))
    .child(div().text_size(12).text_color(colors.textSecondary).child(c.target))
    .when(Boolean(evidence), (el) => el.child(evidence));
  for (const note of c.notes) {
    body.child(div().pt(5).border_t(1).border_color(colors.backgroundRaised).text_size(12).text_color(t.muted).child(note));
  }
  return withLine(h_flex().id(`quality-card-${c.anchor}`), `quality-${c.anchor}`, change).gap(10).px(10).py(8).rounded(6).border(1).border_color(colors.border)
    .tooltip(c.scenario ? `Scenario: ${c.scenario}` : c.id)
    .child(div().w(26).flex_none().text_size(12).font_weight(fontWeight.semibold).text_color(colors.primary).child(c.id))
    .child(body);
}

// The chapter's body: `view` is the tab (openChapter, the whole text's selection), `facts`
// readQualityFacts' answer, `text` the selectable Markdown of the whole chapter the toggle shows.
export function qualityArtboard(view, t, { path, markdown, model, facts, text }) {
  const q = qualityViewOf(model, markdown, { journeys: facts?.journeys ?? [], testRefs: facts?.testRefs ?? [] });
  const pane = v_flex().id("devbook-quality").gap(12);
  if (q.caveat) {
    pane.child(withGutterLine(div().id("devbook-quality-caveat"), "quality-caveat", view.changeAt(bodyStart(markdown), markdown.search(/^##\s/m))).px(10).py(8).rounded(6).bg(colors.backgroundAlt)
      .text_size(12).text_color(colors.textSecondary).child(q.caveat));
  }
  const legend = h_flex().id("devbook-quality-legend").flex_wrap().gap(14).items_center().text_size(12).text_color(t.muted)
    .child(div().child(`${q.cards.length} scenario${q.cards.length === 1 ? "" : "s"}`));
  for (const [key, s] of Object.entries(STATES)) {
    legend.child(h_flex().gap(5).items_center()
      .child(div().size(8).rounded(2).bg(s.colour))
      .child(div().font_weight(fontWeight.semibold).text_color(s.colour).child(String(q.counts[key])))
      .child(`${s.label} · ${s.meaning}`));
  }
  pane.child(legend);
  const { base } = view.open;
  const changes = view.kept("quality-changes", [q.cards.map((c) => c.id).join("|"), markdown, base], () => new Map(q.cards.map((c) => [c.id, itemChange(markdown, base, c.id)])));
  const words = (id, text) => withGutterLine(div().w_full().child(TextView.markdown(`devbook-quality-${id}-${path}`, text)), `quality-${id}`, view.changeOf(text));
  if (q.before) pane.child(words("before", q.before));
  pane.child(v_flex().id("devbook-quality-cards").gap(6).children(q.cards.map((c) => card(view, t, c, changes.get(c.id)))));
  if (q.after) pane.child(words("after", q.after));
  if (facts?.worktree === false) {
    pane.child(div().text_size(11).text_color(colors.textDisabled)
      .child("No worktree to search for journeys and tests: only the chapter's tests: meta proves a scenario here."));
  }

  const full = view.qualityOpen?.has(path) === true;
  pane.child(v_flex().gap(8).pt(10).border_t(1).border_color(colors.backgroundRaised)
    .child(label("PROOF"))
    .child(div().text_size(11).text_color(colors.textDisabled)
      .child("Proved = a tests: meta entry, a journey related to this chapter, or a test line naming this chapter's file names the scenario's id."))
    .child(withGutterLine(div().id("devbook-quality-full"), "quality-full", full ? null : view.changeAt(0, Infinity)).cursor_pointer().text_size(12).text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .tooltip("The chapter as written; select words in it to leave a note")
      .on_click((_e, cx) => {
        view.qualityOpen ??= new Set();
        if (full) {
          view.qualityOpen.delete(path);
          // A selection in the hidden text would keep a note box open on words no longer shown.
          if (view.selection?.path === path) view.selection = null;
        } else view.qualityOpen.add(path);
        cx.notify();
      })
      .child(full ? "Hide the whole chapter" : "Read the whole chapter"))
    .when(full, (el) => el.child(text)));
  return pane;
}
