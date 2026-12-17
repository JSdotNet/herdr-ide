// The reading pane's body for a decision or debt record (design artboard Adr), drawn from what
// adr-view.js answers: the status track and the line under it, the amendment callout, the
// Decision rows, the Context's first paragraph, TOUCHES, and the whole record behind a toggle so a
// note can still be left on its words. main.js frames it with the chapter header and LINKS row,
// and asks readRecordFacts for what the Markdown alone does not say.

import { exec } from "herdr";
import { div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { colors, delivery as tones, fontWeight, state as stateInk } from "./backlog-theme.js";
import { bareTitle, contextLeadOf, decisionRowsOf, recordOf, statusFacts, touchesOf, trackLineOf, trackOf } from "./adr-view.js";

// How long a record's workflow state is kept before Backlog is asked again.
const STATE_MS = 60_000;
// At most this many pull requests are asked about for one decision record.
const ASKED = 3;
const held = new Map(); // repository|path → { at, state }

// The session branch's own pull request, when it has one: a decision is decided in it.
async function branchPullRequest(root) {
  const out = await exec("gh", ["pr", "view", "--json", "number", "-q", ".number"], { cwd: root, timeout: 15_000 }).catch(() => null);
  const n = out?.code === 0 ? Number.parseInt(String(out.stdout).trim(), 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

// The workflow state Backlog keeps for a record (devbook_get_state). A debt record is keyed by its
// path; a decision by its path and the pull request it is decided in, so the session branch's own
// pull request is asked first when the branch changes the record, then the ones its Status names,
// newest first. null when none answers a state, or Backlog cannot be asked.
async function readState({ backlog, repository, root, changed, path, record, markdown }) {
  const key = `${repository}|${path}`;
  const kept = held.get(key);
  if (kept && Date.now() - kept.at < STATE_MS) return kept.state;
  const ask = async (subject) => {
    const answer = await backlog.call("devbook_get_state", { repository, subject });
    return typeof answer?.state === "string" ? answer.state : null;
  };
  let state = null;
  try {
    if (record.subject === "debt") {
      state = await ask({ kind: "debt", path });
    } else {
      const named = statusFacts(markdown).pullRequests.map(Number).reverse();
      const own = changed && root ? await branchPullRequest(root) : null;
      const candidates = [...new Set([own, ...named].filter((n) => n > 0))].slice(0, ASKED);
      for (const pullRequest of candidates) {
        state = await ask({ kind: "decision", path, pullRequest });
        if (state) break;
      }
    }
  } catch {
    // Backlog away: the track falls back to the Status section's word, and asks again next time.
    return null;
  }
  held.set(key, { at: Date.now(), state });
  return state;
}

// What a record's view needs beyond its Markdown: { state, changed, base }.
// - state: readState's answer; null with no GitHub remote;
// - changed: whether this session's branch changes the file;
// - base: the file at the branch's merge base — null when the branch adds it, undefined when it is
//   unchanged or the merge base is unknown.
export async function readRecordFacts({ backlog, repository, root, related, path, markdown }) {
  const record = recordOf(path);
  if (!record) return null;
  const changed = Boolean(root && related?.changed?.has(path));
  const state = repository ? await readState({ backlog, repository, root, changed, path, record, markdown }) : null;
  let base;
  if (changed && related?.base) {
    const was = related.renamed?.get(path) ?? path;
    const shown = await exec("git", ["-C", root, "show", `${related.base}:${was}`], { timeout: 10_000 }).catch(() => null);
    if (shown) base = shown.code === 0 ? shown.stdout : null;
  }
  return { state, changed, base };
}

// Opens a link with the system; a failure says so under the chapter.
function openLink(view, link, cx) {
  try {
    cx.open_url(link);
  } catch (e) {
    view.said = { ok: false, text: `Not opened: ${String(e?.message ?? e)}` };
    cx.notify();
  }
}

// The 52 px number tile the header draws in place of the kind tag.
export function recordTile(record) {
  return v_flex().id("devbook-record-tile").size(52).flex_none().items_center().justify_center().rounded(8)
    .bg(colors.backgroundAlt).border(1).border_color(colors.border)
    .child(div().text_size(9).font_weight(fontWeight.semibold).text_color(colors.textDisabled).child(record.tag))
    .child(div().text_size(17).font_weight(fontWeight.semibold).child(record.number));
}

// The title the header draws beside the tile, without its "ADR nnnn:" prefix.
export const recordTitle = (title) => bareTitle(title);

const STEP_TONE = {
  now: { bg: colors.success, ink: colors.successText, weight: fontWeight.semibold },
  done: { bg: colors.backgroundAlt, ink: colors.textSecondary, weight: fontWeight.normal },
  off: { bg: null, ink: colors.textDisabled, weight: fontWeight.normal },
};
const MARK_INK = { built: tones.built, amending: stateInk.working, planned: tones.planned };

const label = (text) => div().text_size(11).font_weight(fontWeight.semibold).text_color(colors.textSecondary).child(text);
const outlined = (id, text, { accent = false, faint = false } = {}) => div().id(id).px(8).py(2).rounded(4).border(1).text_size(12)
  .border_color(accent ? colors.primary : faint ? colors.backgroundRaised : colors.border)
  .text_color(accent ? colors.primary : faint ? colors.textSecondary : colors.textPrimary)
  .child(text);

// The record's body: `view` is the tab (openChapter, the tree's models and delivery, the full
// text's selection), `facts` readRecordFacts' answer, `text` the selectable Markdown of the whole
// record the toggle shows.
export function adrArtboard(view, t, { path, markdown, model, facts, text }) {
  const record = recordOf(path);
  const status = statusFacts(markdown);
  const track = trackOf(record, status, facts?.state ?? null);
  const rows = decisionRowsOf(markdown, { base: facts?.base, changed: facts?.changed === true, current: track.current });
  const lead = contextLeadOf(markdown);
  const touches = touchesOf(model, { models: view.everything ?? view.local ?? [], delivery: view.delivery ?? new Map() });
  const open = (target) => (target ? (_e, cx) => view.openChapter(target, cx) : null);

  const steps = h_flex().id("devbook-record-track").items_center().text_size(11);
  track.steps.forEach((s, i) => {
    const tone = STEP_TONE[s.phase];
    steps.child(div().px(10).py(4).rounded(12).text_color(tone.ink).font_weight(tone.weight)
      .when(Boolean(tone.bg), (el) => el.bg(tone.bg)).child(s.label));
    if (i < track.steps.length - 1) steps.child(div().w(16).h(1).bg(colors.border));
  });

  const line = h_flex().id("devbook-record-line").flex_wrap().gap(6).items_center().text_size(11).text_color(colors.textSecondary);
  trackLineOf(record, model, status, track).forEach((p, i) => {
    if (i > 0) line.child(div().text_color(colors.border).child("·"));
    if (p.kind === "pr" && view.repository) {
      line.child(div().id(`record-pr-${p.number}`).cursor_pointer().text_color(colors.textLink).tooltip(`Open pull request #${p.number} on GitHub`)
        .on_click((_e, cx) => openLink(view, `https://github.com/${view.repository}/pull/${p.number}`, cx)).child(p.text));
    } else {
      line.child(div().when(p.kind === "plan", (el) => el.font_weight(fontWeight.semibold).text_color(colors.textPrimary))
        .when(p.kind === "declined", (el) => el.text_color(stateInk.needsYou)).child(p.text));
    }
  });

  const pane = v_flex().id("devbook-record").gap(12).child(steps).child(line);

  if (status.amendment) {
    const here = facts?.changed ? " — open on this session's branch." : "";
    pane.child(div().id("devbook-record-amendment").px(10).py(8).rounded(6).bg(colors.info).text_size(12).text_color(stateInk.working)
      .child(`${status.amendment}${here}`));
  }

  if (rows.length) {
    const list = v_flex().id("devbook-record-decision").gap(6).child(label("DECISION"));
    for (const r of rows) {
      list.child(h_flex().id(`record-decision-${r.anchor}`).gap(10).items_center().px(8).py(6).rounded(4)
        .when(r.mark === "amending", (el) => el.bg(colors.backgroundAlt))
        .child(div().w(22).flex_none().text_size(12).text_color(colors.textDisabled).child(`§${r.n}`))
        .child(div().flex_1().min_w(0).child(r.title))
        .child(div().flex_none().text_size(11).text_color(MARK_INK[r.mark]).child(r.mark)));
    }
    pane.child(list);
  }

  if (lead) {
    pane.child(v_flex().id("devbook-record-context").gap(6).pt(10).border_t(1).border_color(colors.backgroundRaised)
      .child(label("CONTEXT"))
      .child(TextView.markdown(`devbook-record-context-${path}`, lead)));
  }

  const has = touches.c4.length + touches.c4Touches.length + touches.chapters.length + touches.buildsOn.length + touches.citedBy.length > 0;
  if (has) {
    const block = v_flex().id("devbook-record-touches").gap(8).pt(10).border_t(1).border_color(colors.backgroundRaised).child(label("TOUCHES"));
    if (touches.c4.length + touches.c4Touches.length) {
      block.child(h_flex().flex_wrap().gap(6)
        .children(touches.c4.map((e) => outlined(`touch-c4-${e}`, `C4 · ${e}`, { accent: true })))
        .children(touches.c4Touches.map((e) => outlined(`touch-c4t-${e}`, `C4 · ${e}`))));
    }
    if (touches.chapters.length) {
      block.child(h_flex().flex_wrap().gap(6).children(touches.chapters.map((c) => {
        const counted = c.counts ? ` · ${c.counts.built}/${c.counts.total} built` : "";
        const chip = outlined(`touch-${c.key}`, `${c.label}${counted}`).tooltip(c.path ? `${c.path}${c.anchor ? `#${c.anchor}` : ""}` : "Not in this worktree's devbook");
        return c.path ? chip.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(open(c.path)) : chip.opacity(0.6);
      })));
    }
    const numbers = (id, word, list) => {
      const row = h_flex().id(id).gap(4).items_center().px(8).py(2).rounded(4).border(1).border_color(colors.backgroundRaised)
        .text_size(12).text_color(colors.textSecondary).child(word);
      list.forEach((n, i) => {
        if (i > 0) row.child(div().child("·"));
        row.child(div().id(`${id}-${n.label}`).tooltip(n.title)
          .when(Boolean(n.path), (el) => el.cursor_pointer().text_color(colors.textPrimary).on_click(open(n.path)))
          .child(n.label));
      });
      return row;
    };
    if (touches.buildsOn.length || touches.citedBy.length) {
      block.child(h_flex().flex_wrap().gap(6)
        .when(touches.buildsOn.length > 0, (el) => el.child(numbers("touch-builds-on", "builds on", touches.buildsOn)))
        .when(touches.citedBy.length > 0, (el) => el.child(numbers("touch-cited-by", "cited by", touches.citedBy))));
    }
    pane.child(block);
  }

  const full = view.recordsOpen?.has(path) === true;
  pane.child(v_flex().gap(8).pt(10).border_t(1).border_color(colors.backgroundRaised)
    .child(div().id("devbook-record-full").cursor_pointer().text_size(12).text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .tooltip("The record as written; select words in it to leave a note")
      .on_click((_e, cx) => {
        view.recordsOpen ??= new Set();
        if (full) {
          view.recordsOpen.delete(path);
          // A selection in the hidden text would keep a note box open on words no longer shown.
          if (view.selection?.path === path) view.selection = null;
        } else view.recordsOpen.add(path);
        cx.notify();
      })
      .child(full ? "Hide the whole record" : "Read the whole record"))
    .when(full, (el) => el.child(text)));
  return pane;
}
