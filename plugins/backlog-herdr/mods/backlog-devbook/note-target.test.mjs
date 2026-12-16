// node --test note-target.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCopy, noteTarget } from "./note-target.js";
import { sectionAt, sectionHeadings } from "./devbook.js";

const PATH = ".devbook/arc42/08-concepts.md";
const base = "# Concepts\n\n## Sync\n\nText.\n\n### Retry\n\nMore.\n\n## Notes\n\nTail.\n";
const at = (markdown, words) => ({ start: markdown.indexOf(words), end: markdown.indexOf(words) + words.length });

test("an unchanged chapter, or one read from the app, keeps the selection's section", () => {
  const range = at(base, "More");
  assert.deepEqual(noteTarget({ path: PATH, markdown: base, range, onDefault: undefined }), { address: `${PATH}#retry`, warning: null });
  assert.deepEqual(noteTarget({ path: PATH, markdown: base, range: null, onDefault: undefined }), { address: PATH, warning: null });
});

test("a heading the default branch has keeps its address, with no warning", () => {
  const markdown = base.replace("More.", "More, changed here.");
  const target = noteTarget({ path: PATH, markdown, range: at(markdown, "changed here"), onDefault: { path: PATH, markdown: base } });
  assert.deepEqual(target, { address: `${PATH}#retry`, warning: null });
});

test("a chapter new on the branch goes to the chapter, with a warning", () => {
  const target = noteTarget({ path: PATH, markdown: base, range: at(base, "More"), onDefault: { path: PATH, markdown: null } });
  assert.equal(target.address, PATH);
  assert.match(target.warning, /new on this branch/);
});

test("a new subsection's note goes to the section holding it", () => {
  const markdown = base.replace("## Notes", "### Backoff\n\nFresh words.\n\n## Notes");
  const target = noteTarget({ path: PATH, markdown, range: at(markdown, "Fresh words"), onDefault: { path: PATH, markdown: base } });
  assert.equal(target.address, `${PATH}#sync`);
  assert.equal(target.warning, "“Backoff” is not on the default branch yet: the note goes to “Sync”.");
});

test("a preceding sibling is passed over for the enclosing heading", () => {
  const markdown = base.replace("### Retry", "### Retry\n\nx\n\n#### Deep\n\nDeep words.");
  const target = noteTarget({ path: PATH, markdown, range: at(markdown, "Deep words"), onDefault: { path: PATH, markdown: base } });
  assert.equal(target.address, `${PATH}#retry`);
});

test("a renamed heading with no known heading above it goes to the chapter", () => {
  const markdown = base.replace("# Concepts", "# Cross-cutting concepts");
  const target = noteTarget({ path: PATH, markdown, range: at(markdown, "Cross"), onDefault: { path: PATH, markdown: base } });
  assert.equal(target.address, PATH);
  assert.equal(target.warning, "“Cross-cutting concepts” is not on the default branch yet: the note goes to the chapter as a whole.");
});

test("a new top-level section goes to the chapter, never a heading before it", () => {
  const markdown = `${base}\n# Appendix\n\nLast words.\n`;
  const target = noteTarget({ path: PATH, markdown, range: at(markdown, "Last words"), onDefault: { path: PATH, markdown: base } });
  assert.equal(target.address, PATH);
});

test("a renamed chapter's note goes to its default-branch path", () => {
  const old = ".devbook/arc42/08-old.md";
  const kept = noteTarget({ path: PATH, markdown: base, range: at(base, "Tail"), onDefault: { path: old, markdown: base } });
  assert.equal(kept.address, `${old}#notes`);
  assert.match(kept.warning, /renamed on this branch: the note goes to \.devbook\/arc42\/08-old\.md/);
  const markdown = base.replace("## Notes", "## Remarks");
  const moved = noteTarget({ path: PATH, markdown, range: at(markdown, "Tail"), onDefault: { path: old, markdown: base } });
  assert.equal(moved.address, `${old}#concepts`);
  assert.match(moved.warning, /renamed on this branch.*“Remarks” is not on the default branch yet: the note goes to “Concepts”\./);
});

test("a renamed chapter whose old copy could not be read still goes to its default-branch path", () => {
  const old = ".devbook/arc42/08-old.md";
  const target = noteTarget({ path: PATH, markdown: base, range: at(base, "Tail"), onDefault: { path: old, markdown: null } });
  assert.equal(target.address, old);
  assert.doesNotMatch(target.warning, /new on this branch/);
});

test("a selection before the first heading goes to the chapter", () => {
  const markdown = `Lead.\n\n${base}`;
  assert.deepEqual(noteTarget({ path: PATH, markdown, range: at(markdown, "Lead"), onDefault: { path: PATH, markdown: base } }), { address: PATH, warning: null });
});

test("setext headings and fenced lines read as sectionAt reads them", () => {
  const md = "Title\n=====\n\nIntro.\n\nPart\n----\n\n```\n# not a heading\n```\nBody.\n";
  assert.deepEqual(sectionHeadings(md).map(({ level, text, slug }) => ({ level, text, slug })), [
    { level: 1, text: "Title", slug: "title" },
    { level: 2, text: "Part", slug: "part" },
  ]);
  assert.equal(sectionAt(md, md.indexOf("Body")), "part");
});

test("defaultCopy judges a chapter against its merge-base copy alone, whatever This session lists", () => {
  const sha = "abc123";
  // Unchanged, CRLF or not: no headings marked and no default-branch check, so no warning.
  const same = defaultCopy({ path: PATH, markdown: base.replace(/\n/g, "\r\n"), base: sha, shown: base });
  assert.deepEqual(same, { headings: [], base: undefined, onDefault: undefined });
  // No merge base (no default branch to compare with): unchecked, as before.
  assert.equal(defaultCopy({ path: PATH, markdown: base, base: null, shown: null }).onDefault, undefined);
  // A heading added locally, committed or not, pushed or not: the note warns and moves up.
  const edited = base.replace("## Notes", "### Backoff\n\nNew.\n\n## Notes");
  const copy = defaultCopy({ path: PATH, markdown: edited, base: sha, shown: base });
  assert.deepEqual(copy.headings.map((h) => h.slug), ["backoff"]);
  const target = noteTarget({ path: PATH, markdown: edited, range: at(edited, "New."), onDefault: copy.onDefault });
  assert.equal(target.address, `${PATH}#sync`);
  assert.match(target.warning, /Backoff/);
  // A chapter not on the default branch: the note goes to the chapter, with a warning.
  const fresh = defaultCopy({ path: PATH, markdown: base, base: sha, shown: null });
  assert.deepEqual(fresh.onDefault, { path: PATH, markdown: null });
  assert.match(noteTarget({ path: PATH, markdown: base, range: at(base, "More"), onDefault: fresh.onDefault }).warning, /new on this branch/);
  // A renamed chapter is checked at its old path.
  assert.equal(defaultCopy({ path: PATH, markdown: edited, was: ".devbook/arc42/old.md", base: sha, shown: base }).onDefault.path, ".devbook/arc42/old.md");
});
