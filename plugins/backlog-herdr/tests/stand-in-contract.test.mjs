// Holds the project manager to the app's stand-in: both must send the same devbook paths to the
// person (local ADR 0094 §17), so DECISION_RECORDS and SPECS are StandIn.DecisionRecords and
// StandIn.Specs.
//   node --test plugins/backlog-herdr/tests/stand-in-contract.test.mjs
//
// Backlog's source is read from BACKLOG_SOURCE, else from the checkout this plugin sits in; with
// neither, the check skips with its reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DECISION_RECORDS, SPECS } from "../skills/project-manager/assets/pm-logic.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAND_IN = "src/Modules/Factory/Backlog.Modules.Factory/Sequencing/StandIn.cs";

const backlog = [process.env.BACKLOG_SOURCE, path.join(PLUGIN, "..", "..")]
  .find((root) => root && fs.existsSync(path.join(root, STAND_IN)));
const skip = backlog ? false : "no Backlog source: set BACKLOG_SOURCE to a Backlog checkout";

test("the project manager's devbook paths are the app stand-in's", { skip }, () => {
  const source = fs.readFileSync(path.join(backlog, STAND_IN), "utf8");
  const listed = (name) => {
    const list = source.match(new RegExp(`IReadOnlyList<string> ${name} \\{ get; \\} =\\s*\\[([^\\]]*)\\]`));
    assert.ok(list, `${name} is not in ${STAND_IN}`);
    return [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  };
  assert.deepEqual(DECISION_RECORDS, listed("DecisionRecords"));
  assert.deepEqual(SPECS, listed("Specs"));
});
