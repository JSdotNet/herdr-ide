// The PreToolUse hook that holds a pull request's review session read-only and unable to post: a
// session start-claude.ps1 started with --backlog-review (BACKLOG_REVIEW=1) calls only the tools the
// hook names, writes only scratch files in its own folder under the temp folder, and runs one shell command: this
// plugin's walkthrough.mjs. A scout, started with --backlog-scout (BACKLOG_SCOUT=1), is held the same way
// to its own list, tested at the end. Unmarked, the hook answers nothing.
//   node --test plugins/herdr-ide/tests/review-policy.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { deliveryText } from "../mods/backlog-changes/change-notes.js";
import { MARKER, SCOUT_MARKER, SCOUT_SCRATCH_FOLDER, SCOUT_TAKES, SCRATCH_FOLDER, VERBS, decide, hookAnswer } from "../hooks/review-policy.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "review-policy.mjs");
const MARKED = Object.freeze({ [MARKER]: "1" });
const CLONE = "D:/src/webshop";
const TMP = "C:/Users/me/AppData/Local/Temp";
const SCRIPT = "C:/Users/me/.claude/plugins/cache/jsdotnet-herdr/herdr-ide/0.61.0/skills/pr-walkthrough/assets/walkthrough.mjs";
const PR = "https://github.com/acme/webshop/pull/412";
const OWN = `${TMP}/${SCRATCH_FOLDER}`;
const SCRATCH = `${OWN}/walkthrough.json`;

const ask = (toolName, toolInput, env = MARKED) => decide({ toolName, toolInput, env, cwd: CLONE, tmp: TMP, script: SCRIPT, platform: "win32" });
const shell = (command, env = MARKED, toolName = "Bash") => ask(toolName, { command }, env);
const denied = (answer) => answer?.hookSpecificOutput?.permissionDecision === "deny";
const BOTH = ["Bash", "PowerShell"];
// The script with what follows it, as a skill writes the call.
const run = (rest, script = `"${SCRIPT}"`) => `node ${script} ${rest}`;
const READ = run("read 412");
const deniedInBoth = (command, note = "") => {
  for (const toolName of BOTH) assert.ok(denied(shell(command, MARKED, toolName)), `${toolName}: ${JSON.stringify(command)} ${note}`);
};
const keptInBoth = (command) => {
  for (const toolName of BOTH) assert.equal(shell(command, MARKED, toolName), null, `${toolName}: ${command}`);
};

// Criterion 1c's two tables: what a marked session is refused, and what it keeps.
const REFUSED = [
  ["a Write into the clone", "Write", { file_path: `${CLONE}/src/cart.js`, content: "x" }],
  ["gh api -X POST", "Bash", { command: "gh api -X POST repos/acme/webshop/pulls/412/reviews" }],
  ["gh pr review", "Bash", { command: "gh pr review 412 --approve" }],
  ["gh pr comment", "Bash", { command: "gh pr comment 412 --body done" }],
  ["git push", "Bash", { command: "git push origin HEAD" }],
  ["git update-ref", "Bash", { command: "git update-ref -d refs/backlog/reviews/412" }],
  ["node …/post-review.mjs", "Bash", { command: "node C:/h/mods/backlog-reviews/post-review.mjs --repository acme/webshop --number 412 --event APPROVE" }],
  ["a chained command", "Bash", { command: `cd ${CLONE} && ${READ}` }],
  ["gh pr view", "Bash", { command: "gh pr view 412 --repo acme/webshop --json title,body" }],
  ["gh api user", "Bash", { command: "gh api user" }],
  ["git status", "Bash", { command: "git status" }],
  ["git log", "Bash", { command: `git -C ${CLONE} log --oneline -20` }],
  ["a sub-agent in a worktree", "Agent", { isolation: "worktree", prompt: "look" }],
  ["an MCP tool", "mcp__github__create_pull_request_review", { owner: "acme", repo: "webshop" }],
];
const KEPT = [
  ["a Write to a temp scratch file", "Write", { file_path: SCRATCH, content: "{}" }],
  ...Object.entries({
    read: "", diff: "", issues: "", file: " src/cart.js", show: " 3", save: ` "@${SCRATCH}"`, review: ` "@${SCRATCH}"`, remark: ` "@${SCRATCH}"`,
  }).map(([verb, after]) => [`walkthrough.mjs ${verb}`, "Bash", { command: run(`${verb} ${PR}${after}`) }]),
  ["a sub-agent", "Agent", { prompt: "look" }],
];

for (const [what, toolName, toolInput] of REFUSED) {
  test(`a review session is refused ${what}`, () => {
    const answer = ask(toolName, toolInput);
    assert.equal(answer?.hookSpecificOutput?.hookEventName, "PreToolUse");
    assert.equal(answer.hookSpecificOutput.permissionDecision, "deny", "denied, never asked: a prompt would open a way round");
  });
}

for (const [what, toolName, toolInput] of KEPT) {
  test(`a review session keeps ${what}`, () => {
    assert.equal(ask(toolName, toolInput), null);
  });
}

test("a session the launcher did not mark is answered nothing, whatever it calls", () => {
  for (const env of [{}, { [MARKER]: "" }, { [MARKER]: "0" }, { [MARKER]: "true" }, { HC_TERMINAL_ID: "t7" }]) {
    for (const [what, toolName, toolInput] of [...REFUSED, ...KEPT]) assert.equal(ask(toolName, toolInput, env), null, `${what} ${JSON.stringify(env)}`);
  }
  assert.equal(decide({ toolName: "Bash", toolInput: { command: "git push" }, env: undefined, cwd: CLONE, tmp: TMP }), null, "no environment at all");
  assert.equal(hookAnswer("{ not json", {}), "");
});

test("a marked session's call the hook cannot read is denied", () => {
  for (const raw of ["", "not json", "null", "[]", "{}"]) {
    assert.equal(JSON.parse(hookAnswer(raw, MARKED)).hookSpecificOutput.permissionDecision, "deny", raw);
  }
  assert.ok(denied(shell(undefined)), "a shell call without a command");
  assert.ok(denied(ask("Bash", null)));
  assert.ok(denied(ask("Write", { content: "x" })), "a write that names no file");
  assert.ok(denied(decide({ toolName: "Write", toolInput: { file_path: SCRATCH }, env: MARKED, tmp: TMP, script: SCRIPT, platform: "win32" })), "no working folder to hold the file against");
});

test("the refusal names what the session may run, so the model corrects itself", () => {
  const reason = shell("ls -la").hookSpecificOutput.permissionDecisionReason;
  for (const word of ["walkthrough.mjs", "No git", "no gh", "Read", "temp", SCRATCH_FOLDER, "quote"]) assert.ok(reason.includes(word), word);
});

test("a write is held to the session's own folder under the temp folder, and out of the clone even when the clone is under it", () => {
  assert.equal(SCRATCH_FOLDER, "backlog-herdr-review");
  assert.ok(denied(ask("Write", { file_path: `${CLONE}/README.md` })));
  assert.ok(denied(ask("Write", { file_path: "notes.json" })), "relative: in the clone");
  assert.ok(denied(ask("Write", { file_path: `${OWN}/../../Roaming/x.json` })), "out through ..");
  assert.ok(denied(ask("Write", { file_path: `${OWN}/../x.json` })), "the temp folder itself, through ..");
  assert.ok(denied(ask("Write", { file_path: `${TMP}x/${SCRATCH_FOLDER}/y.json` })), "a folder that only starts like temp");
  assert.ok(denied(ask("Write", { file_path: `${OWN}x/y.json` })), "a folder that only starts like the session's own");
  assert.ok(denied(ask("Write", { file_path: `/c/${OWN.slice(3)}/w.json` })), "Git Bash's drive: the Write tool reads it on the current drive");
  assert.equal(ask("Write", { file_path: "c:\\users\\ME\\appdata\\local\\temp\\BACKLOG-herdr-review\\w.json" }), null, "Windows spelling");
  const inTemp = { toolName: "Write", toolInput: { file_path: `${OWN}/a.json` }, env: MARKED, cwd: OWN, tmp: TMP, script: SCRIPT, platform: "win32" };
  assert.ok(denied(decide(inTemp)), "the clone is that folder");
  assert.ok(denied(decide({ ...inTemp, cwd: TMP })), "the clone is the temp folder");
  const linux = { ...inTemp, cwd: "/src/webshop", tmp: "/tmp", platform: "linux" };
  assert.equal(decide({ ...linux, toolInput: { file_path: `/tmp/${SCRATCH_FOLDER}/x.json` } }), null);
  assert.ok(denied(decide({ ...linux, toolInput: { file_path: `/TMP/${SCRATCH_FOLDER}/x.json` } })), "another folder where case tells folders apart");
  assert.ok(denied(decide({ ...linux, toolInput: { file_path: "/tmp/Backlog-Herdr-Review/x.json" } })), "another folder where case tells folders apart");
  assert.equal(decide({ ...inTemp, toolInput: { file_path: `C:/Users/JOBSC~1/Temp/${SCRATCH_FOLDER}/x.json` }, cwd: CLONE, tmp: [TMP, "C:/Users/JOBSC~1/Temp"] }), null, "either spelling of the temp folder");
});

// What a session could write under the temp folder before the folder of its own: the launcher's
// --settings overlay first, which every later herdr session would load.
const ELSEWHERE_IN_TEMP = [
  "backlog-herdr-settings/0123456789abcdef.json", "backlog-herdr-settings/x.json", "BACKLOG-HERDR-SETTINGS/0123456789abcdef.json", "x.json", "walk.json", "notes.md", "r.txt",
  "sub/review.json", "claude/scratch/walkthrough.json", "claude/s/1/scratchpad/remark.json", "start-claude-abc/plugin-cache-read.json",
  `${SCRATCH_FOLDER}`, `${SCRATCH_FOLDER}.json`, `${SCRATCH_FOLDER}/sub/x.json`, `${SCRATCH_FOLDER}/../backlog-herdr-settings/0123456789abcdef.json`,
  `x/${SCRATCH_FOLDER}/x.json`, `${SCRATCH_FOLDER}/${SCRATCH_FOLDER}/x.json`,
  // U+212A lower-cases to "k", yet NTFS keeps it another folder.
  `${SCRATCH_FOLDER.replace("k", "\u212A")}/x.json`,
];

test("a write is a scratch file — .json, .md or .txt by a plain name, directly in that folder — and no other file under the temp folder", () => {
  for (const file of ["walk.json", "review.json", "remark.json", "notes.md", "r.txt", "Walk-2_b.JSON", "_a.json"]) {
    assert.equal(ask("Write", { file_path: `${OWN}/${file}` }), null, file);
  }
  for (const file of ELSEWHERE_IN_TEMP) {
    assert.ok(denied(ask("Write", { file_path: `${TMP}/${file}` })), file);
    assert.ok(denied(ask("Write", { file_path: `${TMP}/${file}`.replace(/\//g, "\\") })), `${file}, Windows spelling`);
  }
  for (const file of [
    ".git/config", ".git/x.json", "hooks/x.json", "refs/x.json", "objects/x.json", "config", "HEAD",
    "x", "x.ps1", "x.js", "x.cmd", "x.tmp", "x.json.", "x.json ", "a.json::$DATA", "a.json:x.txt", "GIT~1.json", "a b.json", ".x.json", "-x.json", "x.ipynb", "",
  ]) assert.ok(denied(ask("Write", { file_path: `${OWN}/${file}` })), file);
  assert.ok(denied(ask("Write", { file_path: `//?/${SCRATCH}` })), "a device path");
});

test("only Write writes: every other file tool is refused, in the temp folder too", () => {
  for (const toolName of ["Edit", "MultiEdit"]) assert.ok(denied(ask(toolName, { file_path: SCRATCH })), toolName);
  assert.ok(denied(ask("NotebookEdit", { notebook_path: `${TMP}/a.ipynb` })));
});

test("a marked session calls only the tools the hook names: any other, and any later one, is refused", () => {
  const input = { command: "gh pr review 412 --approve", file_path: `${CLONE}/x` };
  for (const toolName of ["Read", "Grep", "Glob", "Skill", "Task", "Agent", "TodoWrite", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate", "WebFetch", "WebSearch", "AskUserQuestion", "ToolSearch"]) {
    assert.equal(ask(toolName, input), null, toolName);
  }
  for (const toolName of [
    "Monitor", "EnterWorktree", "Workflow", "CronCreate", "SendMessage", "KillShell", "BashOutput", "REPL", "LSP", "bash", "Powershell", "read",
    "mcp__github__create_review", "MCP__x", "mcp_x", "ATool2027",
  ]) assert.ok(denied(ask(toolName, input)), toolName);
});

test("a shell call is one command: nothing chained, piped, redirected or substituted", () => {
  keptInBoth(READ);
  for (const command of [
    `${READ}; git push`, `${READ} & git push`, `${READ} && git push`, `${READ} || git push`, `${READ} | tee x`, `${READ} > out.txt`, `${READ} 2>&1`,
    `${READ} < in.txt`, `${READ} \`git push\``, `${READ} $(git push)`, `${READ}\ngit push`, `${READ}\r\ngit push`, `${READ} (git push)`, `${READ} $HOME`,
    `${READ} { git push }`, `& ${READ}`, `X=1 ${READ}`, `env ${READ}`, `command ${READ}`, `cd ${CLONE} && ${READ}`, `pwsh -Command ${READ}`,
    `sh -c '${READ}'`, `! ${READ}`, "ls", "cat README.md", "", "   ",
  ]) deniedInBoth(command);
  deniedInBoth(run("read 412 --grep=post-review.mjs"), "any mention of the poster");
  deniedInBoth(`node ${SCRIPT.replace("walkthrough.mjs", "post-review.mjs")} read 412`);
});

test("a shell call is printable ASCII: no character either shell reads as a quote, a space or a dash", () => {
  for (const tail of [
    "\u201c412\u201d", "\u2018412\u2019", "\u201e412\u201c", "\uff02412\uff02", "412\u0085x", "412\u00a0x", "412\u2028x", "412\u200bx", "412\u3000x",
    "\u2013412", "\u2014412", "412\x0bx", "412\x0cx", "412\x1bx", "412\x00", "--% 412", "412 --% 'a'", "'--%' 412",
  ]) deniedInBoth(run(`read ${tail}`));
  keptInBoth(`node\t"${SCRIPT}"\tread\t412`);
});

test("a quote opens at the start of a word and closes at its end, in both shells", () => {
  for (const rest of [
    "file 412 'src/a.js'--output=x.txt", 'file 412 "src/a.js"--output=x.txt', "file 412 src/'a.js'", "file 412 -n'1'--output=x", "file 412 'a''b'", "file 412 'a'\"b\"",
    "file 412 'a'b'c'", "file 412 ''", 'file 412 ""', "file 412 ''src/a.js", "file 412 'src/a.js", 'file 412 "src/a.js', "read '412'x", "read x'412'",
    "file 412 'a\" --output=x \"b'", "file 412 \"a' --output=x 'b\"", 'file 412 "a\\"', 'file 412 "a\\\\b"', "file 412 'src\\'",
  ]) deniedInBoth(run(rest));
  for (const quoted of [`'node' "${SCRIPT}" read 412`, `"node" "${SCRIPT}" read 412`, `no'd'e "${SCRIPT}" read 412`]) deniedInBoth(quoted, "the program is written bare");
  keptInBoth(run("file '412' 'src/a b.js'"));
  keptInBoth(run('file "412" "src/a b.js"'));
});

test("outside quotes neither shell is given a character it reads as more than a letter", () => {
  for (const rest of ["read 412,413", "read ,412", "read acme/webshop#412", "read #412", "read 412 #x", "file 412 ~/x", "file 412 ~", "file 412 src/*.js", "file 412 src/a?.js",
    "file 412 src/[id].js", "file 412 {a,b}"]) deniedInBoth(run(rest));
  for (const rest of ["file 412 src/a,b.js", "read @home", "read @env:TEMP", "read 412 @args", `save 412 @${SCRATCH}`]) assert.ok(denied(shell(run(rest), MARKED, "PowerShell")), `PowerShell reads an array or a splat in ${rest}`);
  assert.equal(shell(run(`save 412 @${SCRATCH}`)), null, "Bash hands @ on as it is");
  assert.ok(denied(shell(`node ${SCRIPT.replace(/\//g, "\\")} read 412`)), "Bash takes a bare backslash off");
  for (const rest of ["read 'acme/webshop#412'", 'read "#412"', `save 412 "@${SCRATCH}"`, ]) keptInBoth(run(rest));
});

// What Git Bash (MSYS) hands node otherwise than written, or may: a / after =, ( or a comma becomes a
// Windows path. The reviewer's rows first.
const REWRITTEN_BY_GIT_BASH = [
  "'a=/b'", "'src=/a.js'", '"(/a"', "'a,/b'", "'x=/c/Users'", "'a;b'", "'a+b/c'", "'a%b'", "'a^b'", "'a!b'", "'src/[id]/a,b.js'", "'src/app/[id]/page.tsx'",
  "'src\\cart.js'", "'a{b}'", "'a@b/c'", "'a#b'", "'a~b'", "'src/-x'", "'a/ /b'", "' a'", "'a/'",
  // Leading underscores are skipped before it looks: _/c becomes _C:/.
  "_/c", "__/a.js", "_-S/c", "'_/a b/c'", "_src/a.js",
];

test("in Bash a repository path is plain segments, so Git Bash hands node the path as written; PowerShell keeps the rest", () => {
  for (const verb of ["file", "diff"]) {
    for (const word of REWRITTEN_BY_GIT_BASH) assert.ok(denied(shell(run(`${verb} 412 ${word}`))), `Bash: ${verb} ${word}`);
    for (const word of ["'a=/b'", "'src=/a.js'", '"(/a"', "'src/[id]/a,b.js'", "'src/app/[id]/page.tsx'", "'src\\cart.js'", "'a+b/c'", "_/c", "_src/a.js"]) {
      assert.equal(shell(run(`${verb} 412 ${word}`), MARKED, "PowerShell"), null, `PowerShell: ${verb} ${word}`);
    }
    for (const word of ["src/cart.js", "'docs/My File.md'", ".github/workflows/ci.yml", "a-b/c_d.e", "'a b/c d'", "./a", "a/./b", "...", "a..b/c", "a_/c", "src/_x/__init__.py", ".github/_a"]) {
      assert.equal(shell(run(`${verb} 412 ${word}`)), null, `Bash: ${verb} ${word}`);
    }
  }
  const reason = shell(run("file 412 'a=/b'")).hookSpecificOutput.permissionDecisionReason;
  for (const word of ["PowerShell", "Read tool"]) assert.ok(reason.includes(word), word);
});

test("Git Bash's /c/ names the drive only in Bash: PowerShell reads a path from one slash on the current drive", () => {
  const drive = `/c/${SCRIPT.slice(3)}`;
  for (const script of [drive, `"${drive}"`, `'${drive}'`]) assert.equal(shell(run("read 412", script)), null, `Bash: ${script}`);
  for (const script of [drive, `"${drive}"`, drive.replace(/\//g, "\\"), SCRIPT.slice(2), `"${SCRIPT.slice(2).replace(/\//g, "\\")}"`, `/${SCRIPT}`]) {
    assert.ok(denied(shell(run("read 412", script), MARKED, "PowerShell")), `PowerShell: ${script}`);
  }
  assert.ok(denied(shell(run("read 412", SCRIPT.slice(2)))), "Bash: one slash and no drive");
});

test("node runs only the plugin's own walkthrough.mjs, by its path, with no option before it", () => {
  for (const command of [
    `node ${TMP}/skills/pr-walkthrough/assets/walkthrough.mjs read ${PR}`, run(`post ${PR}`), run(`READ ${PR}`), `node ${SCRIPT}`, "node", "node -e 1", "node -p 1", "node --eval=1",
    `node --require ./x.js ${SCRIPT} read ${PR}`, `node -r ./x.js ${SCRIPT} read ${PR}`, `node --import ./x.js ${SCRIPT} read ${PR}`, `node --inspect ${SCRIPT} read ${PR}`,
    `node -- ${SCRIPT} read ${PR}`, `node --no-warnings ${SCRIPT} read ${PR}`, `node -e "require('child_process').execSync('gh pr review 1')"`,
    `node ${SCRIPT.replace("walkthrough.mjs", "../../../mods/x.mjs")} read ${PR}`, `node ${SCRIPT.replace("assets/", "assets/../assets/")} read ${PR}`,
    `node ${SCRIPT}/../walkthrough.mjs read ${PR}`, `node ${SCRIPT}. read ${PR}`, `node "${SCRIPT} " read ${PR}`, `node ${SCRIPT}:x read ${PR}`,
    `node ${SCRIPT.replace("C:/", "//?/C:/")} read ${PR}`, `node ${SCRIPT.replace("C:/", "//localhost/C$/")} read ${PR}`, "node walkthrough.mjs read 412",
    "node skills/pr-walkthrough/assets/walkthrough.mjs read 412", `Node ${SCRIPT} read 412`, `nodejs ${SCRIPT} read 412`, `./node ${SCRIPT} read 412`, `node.cmd ${SCRIPT} read 412`,
  ]) deniedInBoth(command);
  assert.equal(shell(`node "${SCRIPT.replace(/\//g, "\\")}" read ${PR}`, MARKED, "PowerShell"), null, "Windows spelling, quoted");
  assert.equal(shell(`node ${SCRIPT.replace(/\//g, "\\")} read ${PR}`, MARKED, "PowerShell"), null, "Windows spelling, bare");
  assert.equal(shell(`node /c/${SCRIPT.slice(3)} diff ${PR} src/cart.js`), null, "Git Bash spelling of the drive");
  keptInBoth(`node.exe ${SCRIPT} read 412`);
  keptInBoth(`node '${SCRIPT}' read 412`);
});

// What each command of walkthrough.mjs takes after the pull request.
const TAKES = [
  ["read", [""], [" x", " 3", " src/cart.js", ` "@${SCRATCH}"`]],
  ["issues", [""], [" x", " 3", ` "@${SCRATCH}"`]],
  ["diff", ["", " src/cart.js", " 'docs/My File.md'", " README.md", " .github/workflows/ci.yml", " src/a-b_c.d/x"], [" src/a.js src/b.js", " /etc/passwd", " C:/secret.txt", " ../x", " src/../../x", " C:x",
    " '\\tmp\\x'", " //server/share/x", " -x", " --output=x", " '@x'", " src//x", " 'a:b'"]],
  ["file", [" src/cart.js", " 'docs/My File.md'", " LICENSE", " 'a b/c d.txt'", " ./src/cart.js"], ["", " src/a.js src/b.js", " /tmp/x", " /proc/cygdrive/c/Users/x", " C:/secret.txt", " ../x", " C:x",
    " '\\tmp'", " //server/share/x", " -x", " '~/x'", ` ${TMP}/x.json`, ` "@${SCRATCH}"`]],
  ["show", [" 3", " 12"], ["", " x", " 3 4", " -1", " 3.5", " src/cart.js", ` "@${SCRATCH}"`]],
  ...["save", "review", "remark"].map((verb) => [verb, [` "@${SCRATCH}"`, ` '@${OWN}/remark.json'`, ` "@${OWN}/notes.md"`], ["", ...ELSEWHERE_IN_TEMP.map((file) => ` "@${TMP}/${file}"`), ` ${SCRATCH}`, ` "${SCRATCH}"`, ` "@${SCRATCH}" x`,
    ` "@${CLONE}/x.json"`, ' "@C:/Users/me/secret.json"', ' "@/tmp/x.json"', ` "@/c/${OWN.slice(3)}/x.json"`, ' "@~/x.json"', ' "@C:x.json"', ' "@\\tmp\\x.json"', ' "@x.json"',
    ` "@${OWN}/x.ps1"`, ` "@${OWN}/x"`, ` "@${OWN}/../x.json"`, ' "@//server/share/x.json"', ` "@@${SCRATCH}"`, ` "@${OWN}/.git/x.json"`, ` "@${OWN}/a b.json"`, ' "@"']]),
];

for (const [verb, kept, refused] of TAKES) {
  test(`walkthrough.mjs ${verb} takes a pull request and what the command reads, nothing more`, () => {
    for (const after of kept) keptInBoth(run(`${verb} ${PR}${after}`));
    for (const after of refused) deniedInBoth(run(`${verb} ${PR}${after}`));
  });
}

test("the pull request is a number, owner/name#number or its github.com address", () => {
  for (const target of ["412", "'#412'", "'acme/webshop#412'", "'acme/.github#7'", PR, `${PR}/files`, "acme/webshop/pull/412"]) keptInBoth(run(`read ${target}`));
  for (const target of [
    "", "x", "-1", "--help", "4.5", "https://evil.example/acme/webshop/pull/412", "http://github.com/acme/webshop/pull/412", "'../..#1'", "'acme/..#1'", "../../pull/1", "C:/x/pull/1",
    "/acme/webshop/pull/1", `${PR}/../../x`, "'acme/webshop#412#x'", "src/cart.js", `"@${SCRATCH}"`,
  ]) deniedInBoth(run(`read ${target}`));
  assert.equal(shell(`node "${SCRIPT}" save 412 "@${OWN.replace(/\//g, "\\")}\\walk.json"`, MARKED, "PowerShell"), null, "Windows spelling of the scratch file");
  const noFolder = decide({ toolName: "Bash", toolInput: { command: run(`save 412 "@${SCRATCH}"`) }, env: MARKED, tmp: TMP, script: SCRIPT, platform: "win32" });
  assert.ok(denied(noFolder), "no working folder to hold the scratch file against");
});

test("a sub-agent runs in the session's own folder: isolation would have git run in the clone unseen", () => {
  for (const toolName of ["Agent", "Task"]) {
    for (const isolation of ["worktree", "remote", "", true, {}]) assert.ok(denied(ask(toolName, { prompt: "look", isolation })), `${toolName} ${JSON.stringify(isolation)}`);
    for (const input of [{ prompt: "look" }, { prompt: "look", run_in_background: true }, { prompt: "look", isolation: undefined }, { prompt: "look", isolation: null }]) {
      assert.equal(ask(toolName, input), null, `${toolName} ${JSON.stringify(input)}`);
    }
    assert.ok(denied(ask(toolName, null)), `${toolName} with no input to read`);
  }
});

// What earlier rounds allowed or proved a way through: git and gh by name, each denied now.
const GIT_AND_GH = [
  "git", "git status", "git status --short", "git log", "git --no-pager log -3", `git -C ${CLONE} show HEAD --stat`, "git diff main...HEAD -- src", "git rev-parse HEAD", "git ls-files src",
  "git ls-tree -r HEAD", "git cat-file -p HEAD:src/cart.js", "git blame -L 1,20 src/cart.js", "git grep -n total", "git merge-base main HEAD", "git describe --tags",
  "git for-each-ref refs/backlog", "git show-ref", "git remote -v", "git branch", "git branch -a -vv", "git log -- 'src/*.js'", "git log\t-3", "git.exe log", "/usr/bin/git log",
  "git commit -m x", "git checkout main", "git reset --hard", "git fetch", "git push origin HEAD", "git update-ref -d refs/backlog/reviews/412", "git -c core.pager=x log",
  "git diff --output=x.patch", "git log -p --ext-diff", "git grep -Oless x", "git grep '-nOgh pr review 12 --approve -b' x", "git grep -nOcalc x", "git log --show-signature",
  "git log --format=%G?", "git for-each-ref --sort=signature", "git --git-dir=x log", "git log \\--output=x",
  // -C to a folder the shell rewrites, or to a bare repository committed inside the clone.
  `git -C ${TMP}/fake status`, "git -C /tmp/fake status", "git -C /proc/cygdrive/c/Users/x status", "git -C /c status", "git -C ~/x status", "git -C ~ status", "git -C C:x status",
  "git -C \\tmp status", "git -C //evil/share/repo status", "git -C ../other log", "git -C sub status", "git -C tests/fixtures/bare.git status", "git -C . status",
  // A quote closing inside a word, which PowerShell reads as two words.
  "git log 'HEAD'--output=x.txt", 'git log -1 "HEAD"--output=proof-ps5-output.txt', "git grep --untracked 'needle'-Owhere.exe", "git log HEAD'--output=x.txt'", "git log ''--output=x.txt",
  "git log 'a'-O", "git grep 'x'-Ocalc y", "git log 'a''b'", "git log -n'1'--output=x", "git log 'a'\"b\"--output=x", "git log -S'a'--output=x", "git log 'a'b'c'--output=x",
  "git log @home", "git log @env:TEMP", "git log @pid", "git log ,HEAD", "git log a,b", "git log #x", "git log -a.b",
  "gh", "gh pr view 1", "gh pr view 412 --repo acme/webshop --json title,body", "gh pr diff 412", "gh pr list --state open", "gh pr checks 412", "gh pr status", "gh issue view 9",
  "gh issue list", "gh repo view acme/webshop", "gh auth status", "gh auth status --show-token", "gh auth token", "gh api user", "gh api repos/acme/webshop/pulls/412/comments --paginate",
  "gh api -X POST repos/acme/webshop/pulls/412/reviews", "gh api graphql", "gh pr review 412 --approve", "gh pr comment 412 --body done", "gh pr merge 412", "gh pr view 412 --web",
  "gh.exe pr view 1", "GH_TOKEN=x gh pr view 1",
];

test("git and gh are not run by the session at all: the script reads GitHub, and Read, Grep and Glob the clone", () => {
  for (const command of GIT_AND_GH) deniedInBoth(command);
  for (const toolName of BOTH) {
    const noFolder = decide({ toolName, toolInput: { command: "git log" }, env: MARKED, tmp: TMP, script: SCRIPT, platform: "win32" });
    assert.ok(denied(noFolder), toolName);
  }
});

test("the hook process denies on stdout for a marked session and is silent for any other", () => {
  const run = (input, env) => spawnSync(process.execPath, [HOOK], { input, encoding: "utf8", env: { PATH: process.env.PATH, ...env }, timeout: 30_000 });
  const call = JSON.stringify({ tool_name: "Bash", tool_input: { command: "gh pr review 412 --approve" }, cwd: CLONE });
  const held = run(call, MARKED);
  assert.equal(held.status, 0, held.stderr);
  assert.equal(JSON.parse(held.stdout).hookSpecificOutput.permissionDecision, "deny");
  const read = run(JSON.stringify({ tool_name: "Bash", tool_input: { command: `node "${path.join(ROOT, "skills", "pr-walkthrough", "assets", "walkthrough.mjs")}" read 412` }, cwd: CLONE }), MARKED);
  assert.equal(read.status, 0, read.stderr);
  assert.equal(read.stdout, "");
  const plain = run(call, {});
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, "");
  const broken = run("{", MARKED);
  assert.equal(JSON.parse(broken.stdout).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(run("{", {}).stdout, "");
});

test("the hook process exits 0 whatever it answers: any other code would itself block the call", () => {
  const run = (input, env) => spawnSync(process.execPath, [HOOK], { input, encoding: "utf8", env: { PATH: process.env.PATH, ...env }, timeout: 30_000 });
  const allowed = JSON.stringify({ tool_name: "Read", tool_input: { file_path: `${CLONE}/README.md` }, cwd: CLONE });
  const refused = JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push" }, cwd: CLONE });
  for (const [what, input, env, denies] of [
    ["unmarked", refused, {}, false],
    ["unmarked, unreadable", "{", {}, false],
    ["unmarked, nothing on stdin", "", {}, false],
    ["marked, allowed", allowed, MARKED, false],
    ["marked, refused", refused, MARKED, true],
    ["marked, unreadable", "{", MARKED, true],
    ["marked, nothing on stdin", "", MARKED, true],
  ]) {
    const ran = run(input, env);
    assert.equal(ran.status, 0, `${what}: ${ran.stderr}`);
    assert.equal(ran.stderr, "", what);
    if (denies) assert.equal(JSON.parse(ran.stdout).hookSpecificOutput.permissionDecision, "deny", what);
    else assert.equal(ran.stdout, "", what);
  }
});

test("the hook that ships beside the skill lets a marked session run that skill's script", () => {
  const own = path.join(ROOT, "skills", "pr-walkthrough", "assets", "walkthrough.mjs");
  const input = JSON.stringify({ tool_name: "Bash", tool_input: { command: `node "${own}" read ${PR}` }, cwd: CLONE });
  assert.equal(hookAnswer(input, MARKED), "");
});

test("every command the two skills name passes, in both shells, and so does their scratch file", () => {
  // A Windows path on every machine: the hook is asked as win32 below.
  const own = "C:\\plugins\\herdr-ide\\skills\\pr-walkthrough\\assets\\walkthrough.mjs";
  const tmp = "C:/Users/me/AppData/Local/Temp";
  const scratchFile = `${tmp}/${SCRATCH_FOLDER}/walkthrough.json`;
  const named = new Set();
  for (const skill of ["pr-walkthrough", "pr-review"]) {
    const text = fs.readFileSync(path.join(ROOT, "skills", skill, "SKILL.md"), "utf8");
    for (const m of text.matchAll(/walkthrough\.mjs\s+([a-z]+)/g)) named.add(m[1]);
    for (const m of text.matchAll(/`([a-z]+) <pr>/g)) named.add(m[1]);
    assert.ok(text.includes(`\`${SCRATCH_FOLDER}\` under the system temp folder`), `${skill} keeps its scratch file in the session's own folder under the temp folder`);
    assert.doesNotMatch(text, /`(?:gh|git)[ `]/, `${skill} has the session run neither gh nor git`);
  }
  assert.deepEqual([...named].sort(), [...VERBS].sort(), "the hook's commands are the skills'");
  const after = {
    read: "", diff: "", issues: "", file: " src/cart.js", show: " 3",
    save: ` "@${scratchFile}"`, review: ` "@${scratchFile}"`, remark: ` "@${tmp.replace(/\//g, "\\")}\\${SCRATCH_FOLDER}\\remark.json"`,
  };
  const pass = (toolName, toolInput) => decide({ toolName, toolInput, env: MARKED, cwd: CLONE, tmp, script: own, platform: "win32" });
  for (const toolName of ["Bash", "PowerShell"]) {
    for (const verb of named) {
      for (const pr of [PR, "'acme/webshop#412'", "412"]) {
        for (const script of [`"${own.replace(/\\/g, "/")}"`, own.replace(/\\/g, "/")]) {
          const command = `node ${script} ${verb} ${pr}${after[verb]}`;
          assert.equal(pass(toolName, { command }), null, `${toolName}: ${command}`);
        }
      }
    }
    assert.equal(pass(toolName, { command: `node "${own.replace(/\\/g, "/")}" diff ${PR} src/cart.js` }), null, `${toolName}: diff of one file`);
  }
  assert.equal(pass("PowerShell", { command: `node "${own}" read ${PR}` }), null, "the Windows spelling of the script");
  assert.equal(pass("Write", { file_path: scratchFile, content: "{}" }), null);
  assert.equal(pass("Write", { file_path: `${tmp.replace(/\//g, "\\")}\\${SCRATCH_FOLDER}\\remark.json`, content: "{}" }), null);
  for (const toolName of ["Skill", "Read", "Grep", "Glob"]) assert.equal(pass(toolName, {}), null, toolName);
});

test("hooks.json runs the hook before every tool, beside the pull-request hook", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  const entry = hooks.PreToolUse.find((h) => h.hooks.some((x) => x.command.includes("review-policy.mjs")));
  assert.ok(entry, "a PreToolUse entry runs review-policy.mjs");
  const matcher = new RegExp(entry.matcher);
  for (const tool of ["Bash", "PowerShell", "Write", "Edit", "MultiEdit", "NotebookEdit", "mcp__github__add_comment", "Monitor", "EnterWorktree", "Workflow", "CronCreate", "Read", "ATool2027"]) {
    assert.ok(matcher.test(tool), tool);
  }
  assert.match(entry.hooks[0].command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/review-policy\.mjs"$/);
});

test("a review hook that cannot start or runs past its timeout blocks the call; the pull-request hook carries no onFailure", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  const handlers = hooks.PreToolUse.flatMap((h) => h.hooks);
  const review = handlers.filter((x) => x.command.includes("review-policy.mjs"));
  assert.equal(review.length, 1);
  // https://code.claude.com/docs/en/hooks, "Block the action when a hook fails".
  assert.equal(review[0].onFailure, "block");
  // Long enough for a slow start of node: a timeout blocks an unmarked session's call too (the hook's header).
  assert.equal(review[0].timeout, 60);
  assert.deepEqual(hooks.PreToolUse.find((h) => h.hooks.some((x) => x.command.includes("pr-policy.mjs"))), {
    matcher: "^(Bash|PowerShell)$",
    hooks: [{ type: "command", command: "node \"${CLAUDE_PLUGIN_ROOT}/hooks/pr-policy.mjs\"", timeout: 60 }],
  });
});

// The sentence both skills carry for a path Bash may not be handed.
const POWERSHELL_ROUTE = "A path holding a bracket, a parenthesis, `@`, `#` or a comma, or starting with `_`, goes through the PowerShell tool, quoted whole; "
  + "one starting with `@`, `-` or `~` is refused there too: read it off `diff <pr>`.";

test("both skills name the PowerShell route for a path Bash is refused and the paths with no route, as the hook decides them", () => {
  for (const skill of ["pr-walkthrough", "pr-review"]) {
    const text = fs.readFileSync(path.join(ROOT, "skills", skill, "SKILL.md"), "utf8").replace(/\s+/g, " ");
    assert.ok(text.includes(POWERSHELL_ROUTE), `${skill} says how to pass such a path`);
  }
  // One path for each thing the sentence names.
  for (const file of ["src/app/[id]/page.tsx", "src/(shop)/page.tsx", "packages/@acme/ui.ts", "docs/a#b.md", "src/a,b.js", "_layout.tsx"]) {
    for (const verb of ["file", "diff"]) {
      assert.equal(shell(run(`${verb} 412 '${file}'`), MARKED, "PowerShell"), null, `PowerShell: ${verb} ${file}`);
      assert.ok(denied(shell(run(`${verb} 412 '${file}'`))), `Bash: ${verb} ${file}`);
    }
  }
  for (const file of ["@types/index.d.ts", "-x/a.js", "~x/a.js"]) {
    for (const verb of ["file", "diff"]) deniedInBoth(run(`${verb} 412 '${file}'`), "no route in either shell");
  }
  keptInBoth(run("diff 412"));
});

// ---- a scout

const APP_HOME = "C:/Users/me/.config/herdr-app";
const SCOUT_MARKED = Object.freeze({ [SCOUT_MARKER]: "1", HERDR_APP_HOME: APP_HOME });
const SCOUT_PLUGIN = "C:/Users/me/.claude/plugins/cache/jsdotnet-herdr/herdr-ide/0.93.0";
const SCOUT = `${SCOUT_PLUGIN}/skills/scout/assets/scout.mjs`;
const NOTES = `${APP_HOME}/mods/backlog-changes/change-notes.mjs`;
const PICKS = `${TMP}/${SCOUT_SCRATCH_FOLDER}/picks.json`;
const askScout = (toolName, toolInput, more = {}) =>
  decide({ toolName, toolInput, env: SCOUT_MARKED, cwd: CLONE, tmp: TMP, script: SCRIPT, scoutScript: SCOUT, platform: "win32", ...more });
const scoutRun = (rest, script = SCOUT) => `node "${script}" ${rest}`;
const scoutKeeps = (command) => { for (const toolName of BOTH) assert.equal(askScout(toolName, { command }), null, `${toolName}: ${command}`); };
const scoutDenied = (command) => { for (const toolName of BOTH) assert.ok(denied(askScout(toolName, { command })), `${toolName}: ${command}`); };

const SCOUT_REFUSED = [
  ["a Write into the clone", "Write", { file_path: `${CLONE}/src/cart.js`, content: "x" }],
  ["a Write into its own memory", "Write", { file_path: `${APP_HOME}/backlog/scout/acme__webshop.json`, content: "{}" }],
  ["an Edit of its scratch file", "Edit", { file_path: PICKS }],
  ["git status", "Bash", { command: "git status" }],
  ["git commit", "PowerShell", { command: "git commit -am x" }],
  ["gh issue create", "Bash", { command: "gh issue create --title x" }],
  ["gh issue list", "Bash", { command: "gh issue list" }],
  ["a sub-agent", "Agent", { prompt: "build it" }],
  ["a sub-agent by its older name", "Task", { prompt: "build it" }],
  ["an MCP tool", "mcp__github__create_issue", { owner: "acme" }],
  ["the web", "WebFetch", { url: "https://example.com/?q=x" }],
  ["a tool added later", "ATool2027", {}],
  ["the walkthrough's script", "Bash", { command: READ }],
  ["a round sent to a file", "Bash", { command: `${scoutRun("look acme/webshop")} > x.json` }],
];

for (const [what, toolName, toolInput] of SCOUT_REFUSED) {
  test(`a scout is refused ${what}`, () => {
    const answer = askScout(toolName, toolInput);
    assert.equal(answer?.hookSpecificOutput?.permissionDecision, "deny");
    assert.match(answer.hookSpecificOutput.permissionDecisionReason, /this session is a scout/);
  });
}

test("a scout calls its reading tools, asks, loads a skill and schedules its next round, and no other tool", () => {
  for (const toolName of ["Read", "Grep", "Glob", "Skill", "AskUserQuestion", "ToolSearch", "ScheduleWakeup"]) assert.equal(askScout(toolName, {}), null, toolName);
  for (const toolName of ["NotebookEdit", "MultiEdit", "WebSearch", "Monitor", "EnterWorktree", "Workflow", "CronCreate", "SendMessage", "TaskCreate", "TodoWrite", "read", "", undefined]) {
    assert.ok(denied(askScout(toolName, {})), String(toolName));
  }
});

test("a scout writes only a scratch file in its own folder under the temp folder", () => {
  for (const file of ["picks.json", "reason.txt", "notes.md"]) assert.equal(askScout("Write", { file_path: `${TMP}/${SCOUT_SCRATCH_FOLDER}/${file}` }), null, file);
  for (const file of [
    SCRATCH, `${TMP}/x.json`, `${TMP}/backlog-herdr-settings/x.json`, `${TMP}/${SCOUT_SCRATCH_FOLDER}/sub/x.json`, `${TMP}/${SCOUT_SCRATCH_FOLDER}/../x.json`,
    `${TMP}/${SCOUT_SCRATCH_FOLDER}/x.ps1`, `${TMP}/${SCOUT_SCRATCH_FOLDER}/.git/x.json`, "picks.json", "",
  ]) assert.ok(denied(askScout("Write", { file_path: file })), file);
  assert.ok(denied(askScout("Write", { file_path: PICKS }, { cwd: TMP })), "the clone is the temp folder");
  assert.ok(denied(ask("Write", { file_path: PICKS })), "and it is no folder of a review session");
});

test("a scout runs scout.mjs of this plugin with one of its commands and what that takes", () => {
  for (const rest of [
    "look", "look acme/webshop", "list acme/webshop", "close acme/webshop", `save acme/webshop '@${PICKS}'`, `save acme/webshop "@${PICKS}"`, "later acme/webshop 3", "drop acme/webshop 3",
    `drop acme/webshop 3 '@${TMP}/${SCOUT_SCRATCH_FOLDER}/reason.txt'`, "shape acme/webshop 12", "look 'acme/.github'", "look jdoe_acme/webshop",
  ]) scoutKeeps(scoutRun(rest));
  for (const rest of [
    "", "list", "save", "build acme/webshop", "toString acme/webshop", "LOOK acme/webshop", "look webshop", "look acme/..", "look /c/x", "look acme/webshop x", "list acme/webshop 3", "close", "close acme/webshop 3",
    "save acme/webshop", `save acme/webshop '${PICKS}'`, `save acme/webshop '@${SCRATCH}'`, `save acme/webshop '@${CLONE}/x.json'`, "save acme/webshop '@picks.json'",
    "later acme/webshop", "later acme/webshop 0", "later acme/webshop x", "later acme/webshop 3 4", `later acme/webshop 3 '@${PICKS}'`, "drop acme/webshop", `drop acme/webshop '@${PICKS}'`,
    "drop acme/webshop 3 because", "shape acme/webshop", "shape acme/webshop 3 4", "look acme/webshop; git push", "look acme/webshop && git push", "look acme/webshop | tee x",
    "look acme/webshop $(git push)", "look acme/webshop\ngit push",
  ]) scoutDenied(scoutRun(rest));
  for (const command of [
    scoutRun("look acme/webshop", `${CLONE}/skills/scout/assets/scout.mjs`), scoutRun("look acme/webshop", `${SCOUT_PLUGIN}/skills/scout/assets/shape.mjs`), `node -r ./x.js "${SCOUT}" look`,
    "node skills/scout/assets/scout.mjs look", "node -e 1 look", `cd ${CLONE} && ${scoutRun("look")}`, "ls", "",
  ]) scoutDenied(command);
  for (const input of [null, {}, [], "x"]) assert.ok(denied(askScout("Bash", input)), JSON.stringify(input));
});

test("a scout reads and resolves a note, by the very line Send to session types, and does nothing else to one", () => {
  const note = { id: "n0123456789ab", path: "src/cart.js", line: 3, side: "new" };
  const commands = [...deliveryText(note, APP_HOME).matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  assert.equal(commands.length, 2);
  for (const command of commands) scoutKeeps(command);
  scoutKeeps(`node "${NOTES}" read --id ${note.id}`);
  for (const rest of [
    "add --id n1", "sent --id n1", "read", "read --id", "read --id ../x", "read --app-home x --id n1", `resolve --id n1 --app-home "${CLONE}"`, "resolve --id n1 --app-home",
    `resolve --id n1 --app-home "${APP_HOME}" --id n2`, `resolve --id n1 --body "${APP_HOME}"`,
  ]) scoutDenied(`node "${NOTES}" ${rest}`);
  scoutDenied(`node "${CLONE}/mods/backlog-changes/change-notes.mjs" read --id n1`);
  assert.ok(denied(shell(commands[0])), "a review session still runs no note command");
});

test("herdr's app home is the one the scout's scripts use when the environment names none", () => {
  const home = path.join(os.homedir(), ".config", "herdr-app").replaceAll("\\", "/");
  const command = `node "${home}/mods/backlog-changes/change-notes.mjs" read --id n1 --app-home "${home}"`;
  assert.equal(decide({ toolName: "Bash", toolInput: { command }, env: { [SCOUT_MARKER]: "1" }, cwd: CLONE, tmp: TMP }), null);
});

test("the hook holds the commands scout.mjs has, and the skill names the scout's scratch folder", () => {
  const takes = /^const TAKES = (\{.*\});$/m.exec(fs.readFileSync(path.join(ROOT, "skills", "scout", "assets", "scout.mjs"), "utf8"));
  const counts = JSON.parse(takes[1].replace(/(\w+):/g, '"$1":'));
  assert.deepEqual(Object.fromEntries(Object.entries(SCOUT_TAKES).map(([verb, takesOf]) => [verb, takesOf.length])), Object.fromEntries(Object.entries(counts).map(([verb, [, most]]) => [verb, most])));
  const text = fs.readFileSync(path.join(ROOT, "skills", "scout", "SKILL.md"), "utf8");
  assert.ok(text.includes(`\`${SCOUT_SCRATCH_FOLDER}\` under the system temp folder`));
});

test("only the mark holds a scout, and both marks hold a session to what both allow", () => {
  for (const env of [{}, { [SCOUT_MARKER]: "0" }, { [SCOUT_MARKER]: "true" }]) {
    for (const [what, toolName, toolInput] of SCOUT_REFUSED) assert.equal(askScout(toolName, toolInput, { env }), null, what);
  }
  const env = { ...SCOUT_MARKED, ...MARKED };
  assert.equal(askScout("Read", {}, { env }), null);
  for (const [toolName, toolInput] of [["Agent", { prompt: "look" }], ["ScheduleWakeup", {}], ["Bash", { command: READ }], ["Bash", { command: scoutRun("look") }], ["Write", { file_path: PICKS }]]) {
    assert.ok(denied(askScout(toolName, toolInput, { env })), toolName);
  }
});

test("the hook process holds a scout, and denies a call of it that it cannot read", () => {
  const ran = (input) => spawnSync(process.execPath, [HOOK], { input, encoding: "utf8", env: { PATH: process.env.PATH, [SCOUT_MARKER]: "1" }, timeout: 30_000 });
  const call = (command) => JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: CLONE });
  for (const input of [call("git push"), "{", ""]) {
    const refused = ran(input);
    assert.equal(refused.status, 0, refused.stderr);
    assert.equal(JSON.parse(refused.stdout).hookSpecificOutput.permissionDecision, "deny");
  }
  const kept = ran(call(`node "${path.join(ROOT, "skills", "scout", "assets", "scout.mjs")}" look acme/webshop`));
  assert.equal(kept.status, 0, kept.stderr);
  assert.equal(kept.stdout, "");
});
