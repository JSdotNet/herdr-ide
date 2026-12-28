// node --test plugins/herdr-ide/mods/backlog-projects/loop-skill.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { isSession } from "../../skills/project-manager/assets/decide.mjs";
import { changesNothing } from "../backlog-session/session.js";
import { argvWords, loopsOneOf } from "./loop-skill.js";
import { isAgentTerminal } from "./projects.js";

const ORCHESTRATOR = "/backlog-herdr:orchestrator";
const wrapped = (task) => ["pwsh.exe", "-NoExit", "-Command", `& 'pwsh' '-File' 'start-claude.ps1' '${task}'`];

test("the words of a command line come without their quotes, wrapped in a shell or not", () => {
  assert.deepEqual(argvWords(["claude", "/loop 30m `/a:b`"]), ["claude", "/loop", "30m", "/a:b"]);
  assert.deepEqual(argvWords(`claude "/loop /a:b"`), ["claude", "/loop", "/a:b"]);
  assert.deepEqual(argvWords(null), []);
});

test("the Projects menu, the Activity pane and the project manager know an unlabelled agent alike", () => {
  const known = [
    { argv: ["claude", `/loop ${ORCHESTRATOR}`] },
    { argv: ["claude", "/loop", "15m", ORCHESTRATOR] },
    { argv: wrapped(`/loop ${ORCHESTRATOR}`) },
    { argv: ["claude", `/loop \`${ORCHESTRATOR}\``] },
    { argv: ["pwsh.exe"], foreground: { argv: ["claude", `/loop ${ORCHESTRATOR}`] } },
  ];
  const others = [
    { argv: ["claude", `fix ${ORCHESTRATOR}'s tick`] },
    { argv: ["claude", `/loop ${ORCHESTRATOR}-notes`] },
    { argv: ["claude", "/loop"] },
    { argv: ["pwsh.exe"] },
  ];
  const readers = (t) => {
    const terminal = { address: "t1", state: "live", status: { state: "working" }, labels: {}, ...t };
    return [loopsOneOf(terminal, [ORCHESTRATOR]), isAgentTerminal(terminal), changesNothing(terminal), !isSession(terminal)];
  };
  for (const t of known) assert.deepEqual(readers(t), [true, true, true, true], JSON.stringify(t));
  for (const t of others) assert.deepEqual(readers(t), [false, false, false, false], JSON.stringify(t));
});
