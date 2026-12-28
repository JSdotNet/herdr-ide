// devbook 1.51.0 renamed .devbook/arc42/ to .devbook/architecture/. Every reader of the Devbook tab
// answers the same for either name; each test runs once per name.
import assert from "node:assert/strict";
import { test } from "node:test";

import { recordOf, touchesOf } from "./adr-view.js";
import { arc42NumberOf, c4ChapterOf } from "./arc42-view.js";
import { documentedBy, parseWorkspace } from "./c4-model.js";
import { workspaceOf } from "./c4-source.js";
import { isC4Source } from "./change-lines.js";
import { canonicalPath } from "./delivery-state.js";
import { chapterOf, chapterPaths, devbookOf } from "./devbook-source.js";
import { hasOwnView } from "./diagram-blocks.js";
import { areaCounts, areaOf, kindTagOf, navigatorOf } from "./navigator.js";
import { boundaryOfPath, claimsOfChapter } from "./quality-proof.js";
import { managerChapters, relatedChapters } from "./session-list.js";

const DSL = 'workspace {\n  model {\n    shop = softwareSystem "Shop"\n  }\n}\n';
const sourceOf = (files) => ({ from: "worktree", label: "this worktree", read: async (path) => files[path] ?? null });

for (const name of ["architecture", "arc42"]) {
  const at = (rest) => `.devbook/${name}/${rest}`;

  test(`${name}/: its chapters are listed under Architecture, grouped by subfolder`, () => {
    const paths = chapterPaths([at("01-introduction.md"), at("adr/0001-x.md"), at("_meta/x.md"), at("workspace.dsl")].join("\n"));
    assert.deepEqual(paths, [at("01-introduction.md"), at("adr/0001-x.md")]);
    const chapters = paths.map((p) => chapterOf(p, "# T\n\n```meta\nstatus: active\n```\n"));
    assert.deepEqual(chapters.map((c) => [c.folder, c.status.tone]), [["arc42", "active"], ["arc42", "active"]]);
    const tree = devbookOf(chapters);
    assert.equal(tree.contexts[0].context.path, `.devbook/${name}`);
    const nav = navigatorOf(tree, { area: "arc42" });
    assert.equal(nav.areas.find((a) => a.key === "arc42").count, 2);
    assert.ok(nav.rows.some((r) => r.group && /^adr$/i.test(r.label)), "adr/ is a group of its own");
    assert.ok(!nav.rows.some((r) => /devbook/i.test(r.label)), "no group spells the folder's path");
    assert.equal(areaCounts(paths).arc42, 2);
  });

  test(`${name}/: a path's area, tag and kind of view`, () => {
    assert.equal(areaOf(at("05-x.md")), "arc42");
    assert.deepEqual(["adr/0001-x.md", "c4/web.md", "10-quality-requirements.md", "05-x.md"].map((p) => kindTagOf(at(p))), ["ADR", "C4", "QS", "ARC"]);
    assert.equal(arc42NumberOf(at("05-building-block-view.md")), 5);
    assert.equal(arc42NumberOf(at("adr/0001-x.md")), null);
    assert.ok(hasOwnView(at("tdr/0002-x.md")) && hasOwnView(at("10-quality-requirements.md")) && !hasOwnView(at("05-x.md")));
    assert.equal(recordOf(at("adr/0012-x.md")).tag, "ADR");
    assert.equal(recordOf(at("tdr/0002-x.md")).tag, "TDR");
  });

  test(`${name}/: a reference finds its chapter whichever name it is written with`, () => {
    const paths = [at("adr/0001-x.md")];
    for (const written of [".devbook/architecture/adr/0001-x.md", ".devbook/arc42/adr/0001-x.md#why", "architecture/adr/0001-x.md", "arc42/adr/0001-x.md"]) {
      assert.equal(canonicalPath(written), ".arc42/adr/0001-x.md");
      assert.deepEqual(relatedChapters({ references: [written], paths }).map((r) => r.path), paths, written);
    }
    assert.deepEqual(managerChapters([at("01-a.md"), at("05-a.md"), at("10-a.md")]).map((r) => r.path), [at("01-a.md"), at("10-a.md")]);
  });

  test(`${name}/: a record it builds on that is not in the tree keeps its written path`, () => {
    const model = { path: at("adr/0002-y.md"), meta: { related: [`${at("adr/0001-x.md")}#why`] } };
    const [chip] = touchesOf(model).buildsOn;
    assert.deepEqual({ number: chip.number, path: chip.path, title: chip.title }, { number: "0001", path: null, title: at("adr/0001-x.md") });
  });

  test(`${name}/: the C4 view reads its workspace, and what documents an element`, async () => {
    const workspace = at("workspace.dsl");
    assert.deepEqual(await workspaceOf(sourceOf({ [workspace]: DSL })), { workspace, text: DSL });
    assert.ok(parseWorkspace({ [workspace]: DSL }).elements.has("shop"));
    assert.ok(isC4Source(at("c4/generated/code.dsl")) && !isC4Source(at("05-x.md")));
    const chapter = (p) => ({ path: p, meta: { c4: ["shop"] }, headings: [] });
    const order = [at("c4/web.md"), at("05-x.md"), ".devbook/domain/a/context.md", at("adr/0001-x.md")];
    assert.deepEqual(documentedBy("shop", [...order].reverse().map(chapter)), order);
    assert.equal(c4ChapterOf("web", [{ path: at("c4/web.md") }]), at("c4/web.md"));
  });

  test(`${name}/: the quality chapter's claims belong to Architecture`, () => {
    const path = at("10-quality-requirements.md");
    assert.equal(boundaryOfPath(path).folder, "arc42");
    const [claim] = claimsOfChapter(path, "# Q\n\n## Fast\n\n```meta\ntests: [\"bench:node:x.mjs#fast\"]\n```\n");
    assert.equal(claim.kind, "quality");
  });
}

test("a repository that holds both names reads the C4 workspace of architecture/", async () => {
  const files = { ".devbook/arc42/workspace.dsl": "old", ".devbook/architecture/workspace.dsl": DSL };
  assert.equal((await workspaceOf(sourceOf(files))).workspace, ".devbook/architecture/workspace.dsl");
});

test("a source with no workspace says which file it looked for", async () => {
  await assert.rejects(workspaceOf(sourceOf({})), /This worktree has no \.devbook\/architecture\/workspace\.dsl\./);
});
