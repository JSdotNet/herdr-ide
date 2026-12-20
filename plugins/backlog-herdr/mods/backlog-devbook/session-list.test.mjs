// node --test session-list.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REASONS, RELATED_COLOUR, changedChapters, managerChapters, planBranches, changedHeadings, diffChanges, emptySessionFacts, entryOf, foldSessionText, kindOf, noteIdOf, postedNotesOf, relatedChapters,
  rowVerdict, sessionLine, withPostedNote, hasContent, contentReport,
} from "./session-list.js";
import { colors, state, verdictTones } from "./backlog-theme.js";
import { deliveryContext, verdictsOf } from "./delivery-state.js";
import { chapterOf } from "./devbook-source.js";

test("a row's verdict dot is the reading header's verdict, in its tone", () => {
  const PATH = ".devbook/arc42/06-runtime-view.md";
  const row = (anchor, verdict) => ({ repository: "JSdotNet/Backlog", chapterPath: PATH, anchor, verdict, recordedAt: "2026-12-01T10:00:00+00:00" });
  const ctx = (...rows) => deliveryContext({ verdicts: verdictsOf(JSON.stringify(rows), "JSdotNet/Backlog") }).verdictsIn;
  const model = chapterOf(PATH, "# Runtime view\n\n## Queue a plan\n");
  // The file's own verdict wins over a section's, and its title's anchor counts as the file.
  assert.equal(rowVerdict(ctx(row("", "aligned"), row("queue-a-plan", "conflict")), PATH, model).key, "aligned");
  assert.equal(rowVerdict(ctx(row("runtime-view", "spec-ahead"), row("queue-a-plan", "conflict")), PATH, model).key, "spec-ahead");
  // With none of its own, the most serious section's; the dot takes the badge's ink.
  const v = rowVerdict(ctx(row("queue-a-plan", "code-ahead"), row("other", "aligned")), PATH, null);
  assert.equal(v.key, "code-ahead");
  assert.equal(v.ink, verdictTones["code-ahead"].ink);
  // Unresolved, no verdict, or no verdicts read draw no dot.
  assert.equal(rowVerdict(ctx(row("", "unresolved")), PATH, model), null);
  assert.equal(rowVerdict(ctx(), PATH, model), null);
  assert.equal(rowVerdict(null, PATH, model), null);
});

const ENTRY = "c0096ccf-0bb5-4388-8421-c71df51daaff";
const OTHER = "82902eb3-3736-45f3-a13e-7c5e827f91ac";
const lines = (...objects) => objects.map((o) => JSON.stringify(o)).join("\n") + "\n";
const use = (id, name, input) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
const result = (id, text, isError = false) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }], is_error: isError }] } });

test("the entry: a pasted entry marker, until a link_session call names it", () => {
  const facts = foldSessionText(emptySessionFacts(), lines({ type: "user", message: { content: `/backlog-tools:run-plan-item entry \`${OTHER}\`:` } }));
  assert.equal(facts.entryId, OTHER);
  foldSessionText(facts, lines(use("u1", "mcp__backlog__link_session", { id: ENTRY.toUpperCase(), repository: "JSdotNet/Backlog", sessionId: "s" })));
  assert.equal(facts.entryId, ENTRY);
  foldSessionText(facts, lines({ type: "user", message: { content: `entry \`${OTHER}\`` } }));
  assert.equal(facts.entryId, ENTRY, "a later marker does not replace a linked entry");
});

test("the entry's title and references: read_item's answer, its status as transition last moved it", () => {
  const facts = foldSessionText(emptySessionFacts(), lines(
    { type: "user", message: { content: `/backlog-tools:run-plan-item entry \`${ENTRY}\`:\n# 3 - Read chapters from git\n\`prompt\` \`!ready\`` } },
  ));
  assert.deepEqual(entryOf(facts), { id: ENTRY, title: "3 - Read chapters from git", status: null, devbookReferences: [] });
  foldSessionText(facts, lines(
    use("r1", "mcp__backlog__read_item", { id: ENTRY }),
    result("r1", JSON.stringify({ id: ENTRY.toUpperCase(), title: "Read chapters from git", status: "ready", devbookReferences: [".devbook/arc42/05.md#x", 7], markdown: "# x" })),
    use("t1", "mcp__backlog__transition", { id: ENTRY, status: "in_progress" }),
    result("t1", JSON.stringify({ id: ENTRY, status: "in_progress", changed: true })),
    use("r2", "mcp__backlog__read_item", { id: OTHER }),
    result("r2", JSON.stringify({ id: OTHER, title: "Another", status: "done", devbookReferences: [] })),
    use("t2", "mcp__backlog__transition", { id: ENTRY, status: "done" }),
    result("t2", "Backlog is not running", true),
  ));
  assert.deepEqual(entryOf(facts), { id: ENTRY, title: "Read chapters from git", status: "in_progress", devbookReferences: [".devbook/arc42/05.md#x"] });
  // A refused move answers the status the entry stays in.
  foldSessionText(facts, lines(use("t3", "transition", { id: ENTRY, status: "done" }), result("t3", JSON.stringify({ id: ENTRY, status: "in_progress", changed: false, refusal: "no" }))));
  assert.equal(entryOf(facts).status, "in_progress");
});

test("a pasted entry's title: the line under the marker, with or without its heading mark", () => {
  const titled = (text) => entryOf(foldSessionText(emptySessionFacts(), lines({ type: "user", message: { content: text } })))?.title ?? null;
  assert.equal(titled(`entry \`${ENTRY}\`:\n\n12 - Give prose check a mode\n\nBacklog plan item`), "12 - Give prose check a mode");
  assert.equal(titled(`entry \`${ENTRY}\`:`), null);
  assert.equal(entryOf(emptySessionFacts()), null);
  // A linked entry other than the pasted one does not take the pasted title.
  const facts = foldSessionText(emptySessionFacts(), lines({ type: "user", message: { content: `entry \`${OTHER}\`:\n# Pasted` } }, use("l", "link_session", { id: ENTRY })));
  assert.equal(entryOf(facts).title, null);
});

test("a sub-agent's lines and lines that are not JSON count for nothing", () => {
  const facts = foldSessionText(emptySessionFacts(), `not json\n${lines({ ...use("u1", "link_session", { id: ENTRY }), isSidechain: true })}`);
  assert.equal(facts.entryId, null);
});

test("the notes the session posted: the address from the call, the id from its answer", () => {
  const facts = foldSessionText(emptySessionFacts(), lines(
    use("n1", "mcp__backlog__devbook_post_note", { repository: "JSdotNet/Backlog", address: ".devbook/arc42/05.md#x", body: "b" }),
    result("n1", JSON.stringify({ id: "note-1", status: "open" })),
    use("n2", "devbook_post_note", { repository: "r", address: ".devbook/arc42/06.md", body: "b" }),
    result("n2", JSON.stringify({ refused: "unknown-note" })),
    use("n3", "devbook_post_note", { repository: "r", address: ".devbook/arc42/07.md", body: "b", replyTo: "note-0" }),
    result("n3", JSON.stringify({ id: "note-0" })),
    use("n4", "devbook_post_note", { repository: "r", address: ".devbook/arc42/08.md", body: "b" }),
    result("n4", "boom", true),
  ));
  assert.deepEqual(facts.notes, [{ id: "note-1", address: ".devbook/arc42/05.md#x" }]);
});

test("a note's id from devbook_post_note's answer", () => {
  assert.equal(noteIdOf('{"id":"a1","status":"open"}'), "a1");
  assert.equal(noteIdOf({ id: "a2" }), "a2");
  assert.equal(noteIdOf('{"refused":"unknown-note","message":"m"}'), null);
  assert.equal(noteIdOf("not json"), null);
});

test("the notes the tab posted, kept per session", () => {
  let text = withPostedNote(null, "s1", { id: "a", address: ".devbook/arc42/05.md" });
  text = withPostedNote(text, "s1", { id: "b", address: ".devbook/arc42/06.md#y" });
  text = withPostedNote(text, "s2", { id: "c", address: ".devbook/tech/x.md" });
  text = withPostedNote(text, "s1", { id: "a", address: ".devbook/arc42/05.md" });
  const all = postedNotesOf(text);
  assert.deepEqual(all.s1.map((n) => n.id), ["b", "a"]);
  assert.deepEqual(all.s2, [{ id: "c", address: ".devbook/tech/x.md" }]);
  assert.deepEqual(postedNotesOf("garbage"), {});
});

test("the changed chapters: the diff and the untracked files under a devbook folder", () => {
  const diff = ".devbook/arc42/05-building-block-view.md\n.devbook/_tools/x.md\nsrc/a.cs\n";
  const others = ".devbook/domain/work/new.md\r\n.devbook/arc42/05-building-block-view.md\n";
  assert.deepEqual(changedChapters(diff, others), [".devbook/arc42/05-building-block-view.md", ".devbook/domain/work/new.md"]);
});

test("the diff's paths, a deleted one left out, a renamed one with the path it had", () => {
  const { paths, renamed } = diffChanges("M\t.devbook/arc42/a.md\nR087\t.devbook/arc42/old.md\t.devbook/arc42/new.md\nD\t.devbook/arc42/gone.md\nA\t.devbook/tech/x.md\n");
  assert.deepEqual(paths, [".devbook/arc42/a.md", ".devbook/arc42/new.md", ".devbook/tech/x.md"]);
  assert.deepEqual([...renamed], [[".devbook/arc42/new.md", ".devbook/arc42/old.md"]]);
  assert.deepEqual(diffChanges(""), { paths: [], renamed: new Map() });
});

test("changed here: the headings the base does not have, every one in a new chapter", () => {
  const base = "# Title\n\n## Kept\n\ntext\n\n## Old name\n";
  const now = "# Title\n\n## Kept\n\nmore text\n\n## New name\n\n### Added\n";
  assert.deepEqual(changedHeadings(base, now).map((h) => h.slug), ["new-name", "added"]);
  assert.deepEqual(changedHeadings(null, "# A\n## B\n").map((h) => h.text), ["A", "B"]);
  assert.deepEqual(changedHeadings(now, now), []);
});

test("related chapters: each reason a chip, in the tree's order; a read alone and a #brain note are not", () => {
  const paths = [".devbook/arc42/05-building-block-view.md", ".devbook/arc42/adr/0038-x.md", ".devbook/domain/work/plan.md", ".devbook/tech/read-only.md"];
  const rows = relatedChapters({
    references: ["arc42/adr/0038-x.md#decision", "#brain:notes/x.md", ".devbook/domain/work/plan.md"],
    changed: [".devbook/domain/work/plan.md", ".devbook/arc42/05-building-block-view.md"],
    noted: [".devbook/domain/work/plan.md#rules"],
    paths,
  });
  assert.deepEqual(rows.map((r) => [r.path, r.reasons.map((x) => x.label)]), [
    [".devbook/arc42/05-building-block-view.md", ["Changed"]],
    [".devbook/arc42/adr/0038-x.md", ["Referenced"]],
    [".devbook/domain/work/plan.md", ["Referenced", "Changed", "Noted"]],
  ]);
  assert.equal(REASONS.referenced.colour, "#F2C14E");
  assert.equal(REASONS.changed.colour, "#7FD1C1");
  assert.equal(REASONS.noted.colour, "#F0A868");
});

test("a row's kind and the header's line", () => {
  assert.equal(kindOf({ meta: { type: "requirements" }, folder: "domain" }), "REQU");
  assert.equal(kindOf({ meta: null, folder: "arc42" }), "ARC4");
  assert.equal(sessionLine("goofy-newton", "Plans view rail"), "goofy-newton · entry “Plans view rail”");
  assert.equal(sessionLine("goofy-newton", null), "goofy-newton");
  assert.equal(sessionLine(null, null), "");
});

test("the reason chips and the related mark take their colours from the theme", () => {
  assert.equal(REASONS.referenced.colour, colors.primary);
  assert.equal(REASONS.changed.colour, state.working);
  assert.equal(REASONS.noted.colour, state.needsYou);
  assert.equal(RELATED_COLOUR, state.working);
});

test("a project manager's chapters: arc42 1, 2 and 10, read by the project manager", () => {
  const paths = [".devbook/arc42/01-introduction-and-goals.md", ".devbook/arc42/02-constraints.md", ".devbook/arc42/05-building-block-view.md",
    ".devbook/arc42/10-quality-requirements.md", ".devbook/arc42/adr/0010-x.md", ".devbook/domain/01-x.md"];
  const rows = managerChapters(paths);
  assert.deepEqual(rows.map((r) => r.path), [".devbook/arc42/01-introduction-and-goals.md", ".devbook/arc42/02-constraints.md", ".devbook/arc42/10-quality-requirements.md"]);
  assert.deepEqual(rows[0].reasons.map((r) => r.label), ["read by the project manager"]);
  assert.equal(REASONS.read.colour, state.idle);
});

test("a plan's branches on the remote: its integration branch and each open entry branch", () => {
  const refs = ["origin", "origin/HEAD", "origin/main", "origin/plan/pm-roles", "origin/pm-roles/3f2a", "origin/pm-roles/b7", "origin/pm-roles-old/1", "origin/plan/other", "origin/other/1"].join("\n");
  assert.deepEqual(planBranches(refs, null, "pm-roles"), { plan: "origin/plan/pm-roles", entries: ["origin/pm-roles/3f2a", "origin/pm-roles/b7"] });
  assert.deepEqual(planBranches("origin/main", null, "pm-roles"), { plan: null, entries: [] });
});

test("a plan's branches follow .devbook/backlog-tools.json; an unreadable one keeps the defaults", () => {
  const refs = "origin/integration/pm-roles-T-1\norigin/feature/T-9/pm-roles-42\norigin/plan/pm-roles\norigin/pm-roles/1";
  const conventions = JSON.stringify({ integrationBranch: "integration/{slug}-{ticket}", entryBranch: "feature/{ticket}/{slug}-{id}" });
  assert.deepEqual(planBranches(refs, conventions, "pm-roles"), { plan: "origin/integration/pm-roles-T-1", entries: ["origin/feature/T-9/pm-roles-42"] });
  assert.deepEqual(planBranches(refs, "{not json", "pm-roles"), { plan: "origin/plan/pm-roles", entries: ["origin/pm-roles/1"] });
});

test("Devbook has content when This session lists a chapter", () => {
  assert.equal(hasContent({ rows: [{ path: ".devbook/arc42/01.md", reasons: ["referenced"] }] }), true);
  assert.equal(hasContent({ rows: [] }), false);
  assert.equal(hasContent(null), null, "unknown before the list is read");
});

test("Devbook reports the list under the session it was read for", () => {
  assert.deepEqual(contentReport("t1", "t1", { rows: [{ path: "a.md" }] }, false), { key: "t1", has: true });
  assert.deepEqual(contentReport("t1", "t1", { rows: [] }, false), { key: "t1", has: false });
  assert.deepEqual(contentReport("t1", "t1", null, true), { key: "t1", has: false }, "no devbook in its folder");
  assert.deepEqual(contentReport("t1", "t1", null, false), { key: "t1", has: null }, "not read yet");
});

test("Devbook reports nothing when its session changed while the list was read", () => {
  assert.equal(contentReport("t1", "t2", { rows: [{ path: "a.md" }] }, false), null);
  assert.equal(contentReport(null, null, null, false), null, "no session");
});

test("the entry's references as set_devbook_references and list_devbook_references answer them", () => {
  const answer = (refs) => JSON.stringify({ id: ENTRY, repository: "o/r", references: refs.map((reference) => ({ reference, path: reference.split("#")[0] })) });
  const facts = foldSessionText(emptySessionFacts(), lines(use("l", "link_session", { id: ENTRY }), use("s1", "set_devbook_references", { id: ENTRY }), result("s1", answer([".devbook/a.md#x"]))));
  assert.deepEqual(entryOf(facts).devbookReferences, [".devbook/a.md#x"]);
  foldSessionText(facts, lines(use("s2", "list_devbook_references", { id: ENTRY }), result("s2", answer([".devbook/b.md"]))));
  assert.deepEqual(entryOf(facts).devbookReferences, [".devbook/b.md"]);
});
