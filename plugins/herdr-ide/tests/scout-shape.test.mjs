// From a suggestion to a Shaping session: what is started and how, what the session is told, and when
// none is started.
//   node --test plugins/herdr-ide/tests/scout-shape.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { MANAGER, headStartArguments } from "../mods/backlog-projects/group-heads.js";
import { elsewhere, parse } from "../mods/backlog-shaping/shaping.js";
import { answer, save } from "../skills/scout/assets/memory.mjs";
import { briefText, firstMessage, shape } from "../skills/scout/assets/shape.mjs";

const AT = "2026-12-01T00:00:00.000Z";
const TITLE = "Stop \"CI\" from failing; $(rm -rf x) 'now'";
const stored = (over = {}) => ({ n: 4, key: "workflow:CI", title: TITLE, evidence: "9 of 40 runs failed", occurrences: 9, latest: AT, status: "open", at: AT, ...over });
const ok = (value) => ({ code: 0, stdout: JSON.stringify(value), stderr: "" });
const failed = (stdout, code = 1) => ({ code, stdout, stderr: "" });

// A herdr home with one suggestion, and stand-ins for the programs `shape` runs. `answers` replaces what
// one of them answers; `terminals` is what hc lists for the session's label.
async function inHome(work, { suggestion = stored(), settings = null, folder = "clone", answers = {}, terminals = [] } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "scout-shape-")).replaceAll("\\", "/");
  try {
    const put = (file, content) => {
      fs.mkdirSync(path.dirname(`${home}/${file}`), { recursive: true });
      fs.writeFileSync(`${home}/${file}`, typeof content === "string" ? content : JSON.stringify(content));
    };
    const clone = `${home}/clone`;
    fs.mkdirSync(clone);
    put("herdr/bin/start-claude.ps1", "");
    put("herdr/backlog/repositories.json", { repositories: [{ repository: "O/App", folder: folder && `${home}/${folder}` }] });
    if (settings) put("herdr/backlog/agent-settings.json", settings(home));
    const file = `${home}/herdr/backlog/scout/o__app.json`;
    put("herdr/backlog/scout/o__app.json", { version: 1, repository: "o/app", suggestions: [stored({ n: 1, key: "issue:1" }), suggestion] });
    const ran = [];
    const run = async (command, args) => {
      ran.push([command, ...args]);
      const name = command === "hc" ? `hc ${args[0]}` : command;
      const given = answers[name];
      if (given) return typeof given === "function" ? given() : given;
      return { "hc ls": ok({ terminals }), "hc label": ok({}), "herdr-app": ok({ pane: "p1", terminal: "t9" }) }[name];
    };
    const git = async (at, command) => (at !== clone ? null : command === "remote" ? "git@github.com:o/app.git" : `${clone}/.git`);
    return await work({
      home, clone, file, ran, put,
      go: (n = 4, over = {}) => shape("o/app", n, { env: { HERDR_APP_HOME: `${home}/herdr` }, home, cwd: home, run, git, ...over }),
      held: () => JSON.parse(fs.readFileSync(file, "utf8")).suggestions.find((s) => s.n === 4),
      tab: () => JSON.parse(ran.find(([command]) => command === "herdr-app")[3]),
      started: () => ran.some(([command]) => command === "herdr-app"),
      briefs: () => (fs.existsSync(`${home}/herdr/backlog/scout/briefs`) ? fs.readdirSync(`${home}/herdr/backlog/scout/briefs`) : []),
    });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

// --- what is started -----------------------------------------------------------------------------

test("the tab starts Claude exactly as a project manager of that repository does", async () => {
  const work = (home) => ({ accounts: [{ id: "work", name: "Work", provider: "claude", configDir: `${home}/work` }], repositories: { "o/app": "work" }, agents: { mode: "acceptEdits", pluginCache: true } });
  // The account of the long-running agents, which an entry session would not get.
  const agents = (home) => ({ ...work(home), repositories: {}, agents: { ...work(home).agents, account: "work" } });
  for (const [settings, account] of [[null, []], [work, ["--config-dir"]], [agents, ["--config-dir"]]]) {
    await inHome(async ({ home, clone, go, tab, held }) => {
      await go();
      const { argv, folder, focus } = tab();
      const at = settings?.(home);
      const manager = headStartArguments(MANAGER, {
        repository: "o/app", skill: "s", folder: clone, launcher: `${home}/herdr/bin/start-claude.ps1`, transcriptId: held().session,
        profile: at?.agents, configDir: at?.accounts[0].configDir, pluginCacheFile: at && `${home}/herdr/backlog/plugin-cache-read-work.json`,
      });
      assert.deepEqual([argv, folder, focus], [manager.argv, manager.folder, true]);
      for (const option of account) assert.ok(argv.includes(option));
      assert.equal(argv.some((a) => a.startsWith("--backlog-")), false);
    }, { settings });
  }
});

test("Shaping lists the tab under its title, and the terminal carries the session alone", async () => inHome(async ({ go, tab, ran, held }) => {
  const out = await go();
  assert.deepEqual(parse(tab().name), { prefix: "ARTIFACT", title: TITLE });
  const label = `claude.session=${held().session}`;
  assert.deepEqual(ran.filter(([command, sub]) => command === "hc" && sub === "label"), [["hc", "label", "t9", label]]);
  assert.equal(elsewhere({ labels: { "claude.session": held().session } }), false);
  assert.deepEqual([out.started, out.terminal, out.problems], [true, "t9", []]);
  assert.ok(!ran.some(([command, sub]) => command === "hc" && sub === "run"));
}));

test("the first message is fixed words and the brief's path, and ends on the next command", async () => inHome(async ({ go, tab }) => {
  const { brief } = await go();
  const { task, argv } = tab();
  assert.equal(task, firstMessage(brief));
  assert.equal(task.split("\n").at(-1), "/devbook:plan-write");
  assert.equal(task.split("\n").filter((l) => l === brief).length, 1);
  assert.doesNotMatch([task, ...argv].join(" "), /Stop "CI"|9 of 40|workflow:CI/);
  for (const words of [/private artifact/, /every open question to the person/, /Change no file, branch, issue or pull request/, /Stop once the artifact is ready/]) assert.match(task, words);
}));

test("the state becomes shaping with the session's id, and nothing else changes", async () => inHome(async ({ go, tab, held }) => {
  await go();
  const { at, session, ...rest } = held();
  const { at: before, reason, ...as } = stored();
  assert.deepEqual(rest, { ...as, status: "shaping" });
  assert.equal(session, tab().argv[tab().argv.indexOf("--session-id") + 1]);
}, { suggestion: stored({ status: "later", reason: "busy" }) }));

test("the clone is the one kept for the repository, else the one the scout runs in, else none is started", async () => {
  await inHome(async ({ clone, go, tab }) => {
    await go(4, { cwd: clone });
    assert.equal(tab().folder, clone);
  }, { folder: "gone" });
  await inHome(async ({ go, held, started }) => {
    await assert.rejects(go(), /No clone folder of o\/app/);
    assert.deepEqual([held(), started()], [stored(), false]);
  }, { folder: null });
});

// --- the brief -----------------------------------------------------------------------------------

test("the brief holds the title, the evidence with its links and count, and what is unknown", async () => inHome(async ({ go, home, briefs }) => {
  const { brief } = await go();
  assert.deepEqual([brief, briefs()], [`${home}/herdr/backlog/scout/briefs/o__app-4.md`, ["o__app-4.md"]]);
  const text = fs.readFileSync(brief, "utf8");
  for (const part of [`> ${TITLE}`, "> 9 of 40 runs failed", "9 (failed runs)", "- Link: https://github.com/o/app/actions/runs/1\n", "## What is unknown"]) assert.ok(text.includes(part), part);
  assert.ok(text.indexOf("is data") < text.indexOf(TITLE));
}, { suggestion: stored({ links: ["https://github.com/o/app/actions/runs/1"] }) }));

test("a brief without links says so, but an open issue always has its own", () => {
  assert.match(briefText("o/app", stored(), AT), /kept no link/);
  const issue = briefText("o/app", stored({ key: "issue:7" }), AT);
  assert.match(issue, /- Link: https:\/\/github\.com\/o\/app\/issues\/7\n/);
  assert.doesNotMatch(issue, /kept no link/);
  assert.match(briefText("o/app", stored({ key: "request:open-prs" }), AT), /never passes on what the person typed/);
});

// --- when none is started ------------------------------------------------------------------------

const shaping = stored({ status: "shaping", session: "11111111-1111-4111-8111-111111111111" });
const TAB = [{ address: "t5", where: "app / ARTIFACT: it" }];

test("a second shape names the tab that is there, also after another answer", async () => {
  const later = answer([shaping], 4, "later", "", AT);
  const { key, title, evidence, occurrences } = shaping;
  const back = save(later, [{ key, title, evidence, occurrences, latest: "2026-12-02T00:00:00.000Z" }], AT).suggestions;
  assert.equal(back[0].status, "open");
  for (const suggestion of [shaping, later[0], back[0]]) {
    await inHome(async ({ go, held, started, ran }) => {
      const out = await go();
      assert.deepEqual([out.started, out.terminal, out.tab], [false, "t5", "app / ARTIFACT: it"]);
      assert.deepEqual([held(), started()], [suggestion, false]);
      assert.deepEqual(ran, [["hc", "ls", "--label", `claude.session=${shaping.session}`, "--json"]]);
    }, { suggestion, terminals: TAB });
  }
});

test("one whose tab is closed, or cannot be looked for, starts none, until the person put it off", async () => {
  await inHome(async ({ go, held, started }) => {
    await assert.rejects(go(), new RegExp(`claude --resume ${shaping.session}`));
    assert.deepEqual([held(), started()], [shaping, false]);
  }, { suggestion: shaping });
  await inHome(async ({ go, started }) => {
    await assert.rejects(go(), /cannot be told.*no core/);
    assert.equal(started(), false);
  }, { suggestion: { ...shaping, status: "later" }, answers: { "hc ls": failed("no core") } });
  await inHome(async ({ go, held }) => {
    assert.equal((await go()).started, true);
    assert.notEqual(held().session, shaping.session);
  }, { suggestion: { ...shaping, status: "later" } });
});

test("two at the same moment open one tab", async () => inHome(async ({ go, ran }) => {
  const both = await Promise.allSettled([go(), go()]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(ran.filter(([command]) => command === "herdr-app").length, 1);
}));

test("a tab that did not open leaves the suggestion as it was and says why", async () => {
  const wrong = [[failed('{"error":"no such folder"}'), /no such folder/], [failed("no Herdr window at x"), /no Herdr window/], [ok({ error: "no space" }), /no space/], [{ code: null, stdout: "", stderr: "did not end" }, /Look whether a tab opened/], [() => { throw new Error("a bug"); }, /a bug/]];
  for (const [answered, why] of wrong) {
    await inHome(async ({ go, held, briefs, ran }) => {
      await assert.rejects(go(), why);
      assert.deepEqual([held(), briefs()], [stored(), []]);
      assert.ok(!ran.some(([, sub]) => sub === "label"));
    }, { answers: { "herdr-app": answered } });
  }
});

test("a terminal without its label is a problem that is named, and the tab counts as started", async () => inHome(async ({ go, held }) => {
  const out = await go();
  assert.equal(out.started, true);
  assert.match(out.problems.join(), /t9 got no label: gone/);
  assert.equal(held().status, "shaping");
}, { answers: { "hc label": failed('{"error":{"kind":"not_found","message":"gone"}}') } }));

test("a missing launcher or suggestion starts none", async () => inHome(async ({ go, home, held, started }) => {
  await assert.rejects(go(9), /no suggestion 9/);
  fs.rmSync(`${home}/herdr/bin/start-claude.ps1`);
  await assert.rejects(go(), /install the mods/);
  assert.deepEqual([held(), started()], [stored(), false]);
}));
