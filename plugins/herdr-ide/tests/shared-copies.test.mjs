// A mod imports only from its own folder once herdr loads it, so what mods, scripts and skills of this
// plugin share is copied. The copies must not drift: each is its original, byte for byte.
//   node --test plugins/herdr-ide/tests/shared-copies.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// Each mod that calls Backlog carries backlog-queue's client; the Delivery tab only finds with it
// whether the app is set up.
for (const mod of ["backlog-notify", "backlog-chat", "backlog-delivery", "backlog-topbar"]) {
  test(`mods/${mod}/backlog.js is mods/backlog-queue/backlog.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "backlog.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-queue"), `edit mods/backlog-queue/backlog.js and copy it to mods/${mod}/backlog.js`);
  });
}

// Every launch site reads the person's agent settings by the same rules: the Agents mod's
// agent-settings.js, copied into the Projects mod, into backlog-area for the settings dialog's Agents
// tab, into New session for its account chip, into Reviews for a review session's start, into the chat, Activity, artifacts and Devbook mods for the
// accounts' Claude folders a transcript may be under. backlog-herdr's orchestrator and execute-plan
// carry it too, in JSdotNet/Backlog; backlog-contract.test.mjs holds those.
for (const copy of [
  "mods/backlog-projects/agent-settings.js",
  "mods/backlog-area/agent-settings.js",
  "mods/backlog-sessions/agent-settings.js",
  "mods/backlog-chat/agent-settings.js",
  "mods/backlog-session/agent-settings.js",
  "mods/backlog-artifacts/agent-settings.js",
  "mods/backlog-devbook/agent-settings.js",
  "mods/backlog-reviews/agent-settings.js",
]) {
  test(`${copy} is mods/backlog-agents/agent-settings.js, unchanged`, () => {
    const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(copy), read("mods/backlog-agents/agent-settings.js"), `edit mods/backlog-agents/agent-settings.js and copy it to ${copy}`);
  });
}

// The models' names with their versions: the chat's dropdown and New session's.
test("mods/backlog-sessions/models.js is mods/backlog-chat/models.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "models.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-sessions"), read("backlog-chat"), "edit mods/backlog-chat/models.js and copy it to mods/backlog-sessions/models.js");
});

// Showing one tab of the tool panes: the chat's delivery card and the Activity pane's change counts.
test("mods/backlog-session/tab-commands.js is mods/backlog-chat/tab-commands.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "tab-commands.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-session"), read("backlog-chat"), "edit mods/backlog-chat/tab-commands.js and copy it to mods/backlog-session/tab-commands.js");
});

// Which plan a branch was started from: the Changes tab's base and the Activity pane's counts.
test("mods/backlog-session/plan-base.js is mods/backlog-changes/plan-base.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "plan-base.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-session"), read("backlog-changes"), "edit mods/backlog-changes/plan-base.js and copy it to mods/backlog-session/plan-base.js");
});

// The IDE's pickup quotas: backlog-area's quotas.js, which the settings dialog's Agents tab writes,
// copied into the top bar for its budget meter and Stop all.
test("mods/backlog-topbar/quotas.js is mods/backlog-area/quotas.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "quotas.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-topbar"), read("backlog-area"), "edit mods/backlog-area/quotas.js and copy it to mods/backlog-topbar/quotas.js");
});

// Which plugins a Claude folder has installed: the Agents mod's installed-plugins.js, copied into
// backlog-area for the settings dialog's Agents tab and into Projects for a project manager's Start.
for (const mod of ["backlog-area", "backlog-projects"]) {
  test(`mods/${mod}/installed-plugins.js is mods/backlog-agents/installed-plugins.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "installed-plugins.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-agents"), `edit mods/backlog-agents/installed-plugins.js and copy it to mods/${mod}/installed-plugins.js`);
  });
}

// Every mod that reads a Claude folder reads it through the Agents mod's claude-files.js, so an
// account's folder outside home is read and an unreadable one degrades only itself: the Agents row's
// resume, the settings dialog's Agents tab, New session's skills, the chat, Activity, artifacts and
// Devbook, and the delivery run files the Delivery and Plan tabs, Projects and Notifications read, and the plan files the Plan tab and Projects read.
for (const mod of ["backlog-area", "backlog-sessions", "backlog-chat", "backlog-session", "backlog-artifacts", "backlog-devbook", "backlog-delivery", "backlog-projects", "backlog-notify"]) {
  test(`mods/${mod}/claude-files.js is mods/backlog-agents/claude-files.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "claude-files.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-agents"), `edit mods/backlog-agents/claude-files.js and copy it to mods/${mod}/claude-files.js`);
  });
}

// Every gh call for a repository runs as the account the settings dialog chose for it, through one
// module: backlog-area's github-accounts.js, copied as .mjs beside the Node scripts, and into every
// other mod and skill that runs gh for a repository (each copy below mods/ or skills/ is found here).
const GITHUB_ACCOUNTS = "mods/backlog-area/github-accounts.js";
const githubCopies = (folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true })
  .map((f) => `${folder}/${String(f).replace(/\\/g, "/")}`)
  .filter((f) => /(^|\/)github-accounts\.m?js$/.test(f) && f !== GITHUB_ACCOUNTS);
for (const copy of ["scripts/github-accounts.mjs", ...githubCopies("mods"), ...githubCopies("skills")]) {
  test(`${copy} is ${GITHUB_ACCOUNTS}, unchanged`, () => {
    const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(copy), read(GITHUB_ACCOUNTS), `edit ${GITHUB_ACCOUNTS} and copy it to ${copy}`);
  });
}

// The repository list the settings dialog keeps, read by every mod that names a repository.
for (const mod of ["backlog-reviews", "backlog-topbar", "backlog-sessions"]) {
  test(`mods/${mod}/repositories.js is mods/backlog-area/repositories.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "repositories.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-area"), `edit mods/backlog-area/repositories.js and copy it to mods/${mod}/repositories.js`);
  });
}

// The Queue draws a plan request's progress as the Projects menu draws a plan's.
test("mods/backlog-queue/progress.js is mods/backlog-projects/progress.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "progress.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-queue"), read("backlog-projects"), "edit mods/backlog-projects/progress.js and copy it to mods/backlog-queue/progress.js");
});

// The Projects menu and the chat read a session's delivery run as the Delivery tab does: which run is
// the session's, and whether its Personal Validation waits on the person.
for (const mod of ["backlog-projects", "backlog-chat"]) {
  test(`mods/${mod}/run-state.js is mods/backlog-delivery/run-state.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "run-state.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-delivery"), `edit mods/backlog-delivery/run-state.js and copy it to mods/${mod}/run-state.js`);
  });
}

// The chat's gate bar offers and answers Personal Validation by the Delivery tab's rules.
test("mods/backlog-chat/gate.js is mods/backlog-delivery/gate.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "gate.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-chat"), read("backlog-delivery"), "edit mods/backlog-delivery/gate.js and copy it to mods/backlog-chat/gate.js");
});

// The chat's question card answers as the Notifications page does, and the top bar runs the bell's
// poll and opens the page, each from its own copy of the needs-you logic.
for (const mod of ["backlog-chat", "backlog-topbar"]) {
  test(`mods/${mod}/needs-you.js is mods/backlog-notify/needs-you.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "needs-you.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-notify"), `edit mods/backlog-notify/needs-you.js and copy it to mods/${mod}/needs-you.js`);
  });
}

// The top bar runs the Reviews poll as the Reviews mode does, from its own copy.
test("mods/backlog-topbar/reviews-poll.js is mods/backlog-reviews/reviews-poll.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "reviews-poll.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-topbar"), read("backlog-reviews"), "edit mods/backlog-reviews/reviews-poll.js and copy it to mods/backlog-topbar/reviews-poll.js");
});

// The chat's composer attaches files as New session does, from its own copy of the logic
// (held by mods/backlog-sessions/attachments.test.mjs).
test("mods/backlog-chat/attachments.js is mods/backlog-sessions/attachments.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "attachments.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-chat"), read("backlog-sessions"), "edit mods/backlog-sessions/attachments.js and copy it to mods/backlog-chat/attachments.js");
});

// The New session box offers the chat's / and "+" menus from its own copies of the chat's
// composer helpers, skill discovery, Claude's command list and the talk button, and so carries Herdr Zoo's licence
// and notice as the chat does.
for (const file of ["composer.js", "skills.js", "commands.js", "voice.js", "mic.svg", "LICENSE", "NOTICE"]) {
  test(`mods/backlog-sessions/${file} is mods/backlog-chat/${file}, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, file), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read("backlog-sessions"), read("backlog-chat"), `edit mods/backlog-chat/${file} and copy it to mods/backlog-sessions/${file}`);
  });
}

// Every mod imports the Backlog theme as ./backlog-theme.js, so each local mod in mods.lock.json
// carries theme/backlog-theme.js, which theme/generate.mjs writes and copies.
const localMods = JSON.parse(fs.readFileSync(path.join(ROOT, "mods.lock.json"), "utf8"))
  .filter((entry) => entry.kind === "mod" && entry.source.startsWith("local:"))
  .map((entry) => entry.source.slice("local:".length));
for (const mod of localMods) {
  test(`${mod}/backlog-theme.js is theme/backlog-theme.js, unchanged`, () => {
    const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(`${mod}/backlog-theme.js`), read("theme/backlog-theme.js"), "run node plugins/herdr-ide/theme/generate.mjs");
  });
}

// Each mod that reports its own bugs (Shaping and Factory do not) carries the top bar's unexpected.js, and reports under its own name.
for (const mod of localMods.filter((m) => !["mods/backlog-topbar", "mods/backlog-shaping", "mods/backlog-factory"].includes(m))) {
  test(`${mod}/unexpected.js is mods/backlog-topbar/unexpected.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, m, "unexpected.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("mods/backlog-topbar"), `edit mods/backlog-topbar/unexpected.js and copy it to ${mod}/unexpected.js`);
  });
}

// The Tool panes header decides which tabs show (tool-tabs.js, held by its own tests); each pane
// reports its content, and the Notifications page offers its review buttons, by the same rules from
// its own copy.
for (const mod of ["backlog-notify", "backlog-changes", "backlog-delivery", "backlog-artifacts", "backlog-devbook", "backlog-evidence", "backlog-factory"]) {
  test(`mods/${mod}/tool-tabs.js is mods/backlog-area/tool-tabs.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "tool-tabs.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-area"), `edit mods/backlog-area/tool-tabs.js and copy it to mods/${mod}/tool-tabs.js`);
  });
}

// The one module that changes a pull request's remarks.json: pr-walkthrough's walkthrough.mjs writes
// through it, and the Reviews mod's remarks.mjs through its copy, so neither loses the other's change.
// The Changes mod keeps its line notes, a JSON list too, through its own copy.
for (const mod of ["backlog-reviews", "backlog-changes"]) {
  test(`mods/${mod}/remarks-store.mjs is skills/pr-walkthrough/assets/remarks-store.mjs, unchanged`, () => {
    const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(`mods/${mod}/remarks-store.mjs`), read("skills/pr-walkthrough/assets/remarks-store.mjs"),
      `edit skills/pr-walkthrough/assets/remarks-store.mjs and copy it to mods/${mod}/remarks-store.mjs`);
  });
}

// The delivery run files are read by one reader: backlog-delivery's runs.js, copied into the
// Projects menu, Notifications and the chat.
for (const mod of ["backlog-projects", "backlog-notify", "backlog-chat"]) {
  test(`mods/${mod}/runs.js is mods/backlog-delivery/runs.js, unchanged`, () => {
    const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "runs.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(read(mod), read("backlog-delivery"), `edit mods/backlog-delivery/runs.js and copy it to mods/${mod}/runs.js`);
  });
}

// The Delivery tab and the Devbook open a backlog:// link the same way.
test("mods/backlog-devbook/open-link.js is mods/backlog-delivery/open-link.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "open-link.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-devbook"), read("backlog-delivery"), "edit mods/backlog-delivery/open-link.js and copy it to mods/backlog-devbook/open-link.js");
});

// The Evidence tab and the chat hand a file to the desktop by the same rules.
test("mods/backlog-chat/open-file.js is mods/backlog-evidence/open-file.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "open-file.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-chat"), read("backlog-evidence"), "edit mods/backlog-evidence/open-file.js and copy it to mods/backlog-chat/open-file.js");
});

// A plan's file is read by one reader: backlog-delivery's plan-file.js, copied into the Projects menu.
test("mods/backlog-projects/plan-file.js is mods/backlog-delivery/plan-file.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "plan-file.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-projects"), read("backlog-delivery"), "edit mods/backlog-delivery/plan-file.js and copy it to mods/backlog-projects/plan-file.js");
});

// The Devbook tab keeps its chapter notes in the list the Changes tab keeps its line notes in, and
// runs that mod's change-notes.mjs: it reads and writes them through the same change-notes.js.
test("mods/backlog-devbook/change-notes.js is mods/backlog-changes/change-notes.js, unchanged", () => {
  const read = (m) => fs.readFileSync(path.join(ROOT, "mods", m, "change-notes.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("backlog-devbook"), read("backlog-changes"), "edit mods/backlog-changes/change-notes.js and copy it to mods/backlog-devbook/change-notes.js");
});
