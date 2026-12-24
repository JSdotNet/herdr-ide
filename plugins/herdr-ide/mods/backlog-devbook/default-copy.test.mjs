// node --test default-copy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCopy } from "./default-copy.js";
import { noteSection, sectionHeadings } from "./devbook.js";

const base = "# Concepts\n\n## Sync\n\nText.\n\n### Retry\n\nMore.\n\n## Notes\n\nTail.\n";

test("setext headings and fenced lines read as noteSection reads them", () => {
  const md = "Title\n=====\n\nIntro.\n\nPart\n----\n\n```\n# not a heading\n```\nBody.\n";
  assert.deepEqual(sectionHeadings(md).map(({ level, text, slug }) => ({ level, text, slug })), [
    { level: 1, text: "Title", slug: "title" },
    { level: 2, text: "Part", slug: "part" },
  ]);
  assert.equal(noteSection(md, { start: md.indexOf("Body") }).section, "part");
});

test("defaultCopy judges a chapter against its merge-base copy alone, whatever This session lists", () => {
  const sha = "abc123";
  // Unchanged, CRLF or not: no headings marked.
  assert.deepEqual(defaultCopy({ markdown: base.replace(/\n/g, "\r\n"), base: sha, shown: base }), { headings: [], base: undefined });
  // No merge base (no default branch to compare with): unchecked.
  assert.deepEqual(defaultCopy({ markdown: base, base: null, shown: null }), { headings: [], base: undefined });
  // A heading added locally, committed or not, pushed or not.
  const edited = base.replace("## Notes", "### Backoff\n\nNew.\n\n## Notes");
  const copy = defaultCopy({ markdown: edited, base: sha, shown: base });
  assert.deepEqual(copy.headings.map((h) => h.slug), ["backoff"]);
  assert.equal(copy.base, base);
  // A chapter not on the default branch: every heading is new, and there is no merge-base text.
  const fresh = defaultCopy({ markdown: base, base: sha, shown: null });
  assert.equal(fresh.base, null);
  assert.ok(fresh.headings.length > 0);
});
