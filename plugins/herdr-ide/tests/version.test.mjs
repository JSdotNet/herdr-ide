// The plugin's version stands in three files, and an update compares the marketplace's with the
// installed one: one left behind hides a release.
//   node --test plugins/herdr-ide/tests/version.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), "utf8"));

test("both manifests and the marketplace entry carry one version", () => {
  const { version } = read("../.claude-plugin/plugin.json");
  assert.equal(read("../.github/plugin/plugin.json").version, version);
  assert.equal(read("../../../.claude-plugin/marketplace.json").plugins.find((p) => p.name === "herdr-ide").version, version);
});
