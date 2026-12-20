// The GitHub account per repository: the stored choices, gh's accounts, what the dialog shows, and
// running gh for a repository as its account without a token reaching any output.
//   node --test plugins/backlog-herdr/tests/github-accounts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  accountToken, accountsFromStatus, activeRepositories, choiceFor, choiceState, choicesFrom, choicesText, githubAccountsPath, runGh, withChoice, withoutTokens,
} from "../scripts/github-accounts.mjs";

const TOKEN = "gho_abcdefghijklmnopqrstuvwxyz0123456789";
const HOME = "C:/Users/me/.config/herdr-app";
const FILE = githubAccountsPath(HOME);

const STATUS_JSON = JSON.stringify({
  hosts: {
    "github.com": [
      { state: "success", active: true, host: "github.com", login: "JSdotNet", tokenSource: "keyring", scopes: "repo", gitProtocol: "https" },
      { state: "success", active: false, host: "github.com", login: "j-schepers_innobv", tokenSource: "keyring", scopes: "repo", gitProtocol: "https" },
      { state: "error", active: false, host: "github.com", login: "old-me", tokenSource: "keyring" },
    ],
    "ghe.example.com": [{ state: "success", active: true, host: "ghe.example.com", login: "enterprise-me" }],
  },
});

const STATUS_TEXT = [
  "github.com",
  "  ✓ Logged in to github.com account JSdotNet (keyring)",
  "  - Active account: true",
  "  - Git operations protocol: https",
  `  - Token: ${TOKEN.slice(0, 4)}************************************`,
  "",
  "  X Failed to log in to github.com account old-me (keyring)",
  "  - Active account: false",
  "  - The token in keyring is invalid.",
].join("\n");

// The key of `tokens` for gh's active account: a token read that names no --user.
const ACTIVE = "(active)";

// A gh that answers from a table and records every call, its environment's GH_TOKEN included.
function fakeGh({ choices = {}, tokens = {}, answer = () => ({ code: 0, stdout: "[]", stderr: "" }) } = {}) {
  const calls = [];
  const files = { [FILE]: choicesText(choices) };
  return {
    calls,
    deps: {
      appHome: HOME,
      env: { PATH: "/bin", GITHUB_TOKEN: "from-the-environment" },
      readText: async (p) => files[p] ?? null,
      run: async (command, args, { env } = {}) => {
        calls.push({ command, args, ghToken: env?.GH_TOKEN ?? null, githubToken: env?.GITHUB_TOKEN ?? null });
        if (args[0] === "auth" && args[1] === "token") {
          const login = args.includes("--user") ? args[args.indexOf("--user") + 1] : ACTIVE;
          if (tokens[login]) return { code: 0, stdout: `${tokens[login]}\n`, stderr: "" };
          return { code: 1, stdout: "", stderr: `no oauth token found for github.com${login === ACTIVE ? "" : ` account ${login}`}\n` };
        }
        return answer(args, env);
      },
    },
  };
}

test("the choices keep owner/name to login and drop anything else", () => {
  const text = JSON.stringify({ "JSdotNet/Backlog": "JSdotNet", "not a repo": "x", "a/b": "bad login!", "c/d": 7 });
  assert.deepEqual(choicesFrom(text), { "JSdotNet/Backlog": "JSdotNet" });
  assert.deepEqual(choicesFrom("{not json"), {});
  assert.deepEqual(choicesFrom(null), {});
  assert.deepEqual(choicesFrom("[]"), {});
});

test("the file is <app home>/backlog/github-accounts.json and holds no token", () => {
  assert.equal(githubAccountsPath("C:\\Users\\me\\.config\\herdr-app\\"), "C:/Users/me/.config/herdr-app/backlog/github-accounts.json");
  const text = choicesText(withChoice({}, "innovadis-dev/Fincent", "j-schepers_innobv"));
  assert.deepEqual(JSON.parse(text), { "innovadis-dev/Fincent": "j-schepers_innobv" });
  assert.doesNotMatch(text, /token|gho_/i);
});

test("the lookup matches a repository without regard to case, and a cleared one is the active account", () => {
  let choices = withChoice({}, "JSdotnet/my-site", "JSdotNet");
  assert.equal(choiceFor(choices, "jsdotnet/MY-SITE"), "JSdotNet");
  assert.equal(choiceFor(choices, "JSdotNet/Backlog"), null);
  choices = withChoice(choices, "jsdotnet/my-site", "other");
  assert.deepEqual(choices, { "jsdotnet/my-site": "other" });
  assert.deepEqual(withChoice(choices, "JSdotnet/my-site", null), {});
  assert.throws(() => withChoice({}, "nope", "x"), /owner\/name/);
  assert.throws(() => withChoice({}, "a/b", "--user"), /no GitHub login/);
});

test("gh's accounts come from --json hosts, github.com only, a failing token as not signed in", () => {
  assert.deepEqual(accountsFromStatus(STATUS_JSON), [
    { login: "JSdotNet", active: true, signedIn: true },
    { login: "j-schepers_innobv", active: false, signedIn: true },
    { login: "old-me", active: false, signedIn: false },
  ]);
});

test("an older gh's text answers the same accounts, its token line ignored", () => {
  const accounts = accountsFromStatus(STATUS_TEXT);
  assert.deepEqual(accounts, [
    { login: "JSdotNet", active: true, signedIn: true },
    { login: "old-me", active: false, signedIn: false },
  ]);
  assert.doesNotMatch(JSON.stringify(accounts), /gho_|\*\*\*/);
  assert.deepEqual(accountsFromStatus(""), []);
});

test("the dialog shows Active account by default and a signed-out choice as such, never another", () => {
  const accounts = accountsFromStatus(STATUS_JSON);
  assert.deepEqual(choiceState(null, accounts), { login: null, signedIn: true, label: "Active account (JSdotNet)" });
  assert.deepEqual(choiceState(null, []), { login: null, signedIn: true, label: "Active account" });
  assert.deepEqual(choiceState("j-schepers_innobv", accounts), { login: "j-schepers_innobv", signedIn: true, label: "j-schepers_innobv" });
  assert.deepEqual(choiceState("gone-away", accounts), { login: "gone-away", signedIn: false, label: "gone-away, no longer signed in" });
  assert.deepEqual(choiceState("old-me", accounts), { login: "old-me", signedIn: false, label: "old-me, no longer signed in" });
});

test("when gh's accounts could not be read a choice reads unchecked, not signed out", () => {
  assert.deepEqual(choiceState("JSdotNet", null), { login: "JSdotNet", signedIn: null, label: "JSdotNet, not checked" });
  assert.deepEqual(choiceState(null, null), { login: null, signedIn: true, label: "Active account" });
});

test("the dialog lists Backlog's repositories that are not archived, in its order", () => {
  const answer = {
    repositories: [
      { fullName: "JSdotNet/Backlog", alias: "backlog", archived: false },
      { fullName: "innovadis-dev/Budgetbeheer", alias: "budgetbeheer", archived: true },
      { fullName: "innovadis-dev/Fincent", alias: "fincent", archived: false },
      { fullName: "jsdotnet/backlog", alias: "dup", archived: false },
      { alias: "no-name", archived: false },
    ],
  };
  assert.deepEqual(activeRepositories(answer), ["JSdotNet/Backlog", "innovadis-dev/Fincent"]);
  assert.deepEqual(activeRepositories(null), []);
});

test("without a choice gh runs as it is, with no token read", async () => {
  const gh = fakeGh();
  const r = await runGh("JSdotNet/Backlog", ["pr", "list"], gh.deps);
  assert.equal(r.ok, true);
  assert.equal(r.account, null);
  assert.deepEqual(gh.calls, [{ command: "gh", args: ["pr", "list"], ghToken: null, githubToken: "from-the-environment" }]);
});

test("with a choice the account's token goes to that child alone as GH_TOKEN, and gh auth switch never runs", async () => {
  const gh = fakeGh({ choices: { "innovadis-dev/Fincent": "j-schepers_innobv" }, tokens: { "j-schepers_innobv": TOKEN } });
  const r = await runGh("innovadis-dev/fincent", ["pr", "view", "12", "--json", "title"], gh.deps);
  assert.equal(r.ok, true);
  assert.equal(r.account, "j-schepers_innobv");
  assert.deepEqual(gh.calls[0], { command: "gh", args: ["auth", "token", "--hostname", "github.com", "--user", "j-schepers_innobv"], ghToken: null, githubToken: "from-the-environment" });
  assert.deepEqual(gh.calls[1], { command: "gh", args: ["pr", "view", "12", "--json", "title"], ghToken: TOKEN, githubToken: null });
  assert.equal(gh.calls.length, 2);
  assert.ok(gh.calls.every((c) => !(c.args[0] === "auth" && c.args[1] === "switch")));
  assert.equal(gh.deps.env.GH_TOKEN, undefined, "the caller's environment is left as it was");
});

test("a signed-out account fails naming the account and the repository, and runs nothing else", async () => {
  const gh = fakeGh({ choices: { "JSdotNet/Backlog": "gone-away" } });
  const r = await runGh("JSdotNet/Backlog", ["pr", "list"], gh.deps);
  assert.equal(r.ok, false);
  assert.equal(r.account, "gone-away");
  assert.match(r.error, /GitHub account gone-away, chosen for JSdotNet\/Backlog, is not signed in to gh/);
  assert.match(r.error, /gh auth login/);
  assert.equal(gh.calls.length, 1, "no gh call runs as another account instead");
});

test("a gh too old to read one account's token says to update gh", async () => {
  const gh = fakeGh({ choices: { "JSdotNet/Backlog": "JSdotNet" } });
  gh.deps.run = async () => ({ code: 1, stdout: "", stderr: "unknown flag: --user\n" });
  const r = await runGh("JSdotNet/Backlog", ["pr", "list"], gh.deps);
  assert.match(r.error, /JSdotNet, chosen for JSdotNet\/Backlog, cannot be used: this gh is too old .* Update gh\./);
});

test("with an account chosen, a gh that cannot be started says so, never that the account is not signed in", async () => {
  const gh = fakeGh({ choices: { "JSdotNet/Backlog": "JSdotNet" } });
  gh.deps.run = async () => ({ code: null, stdout: "", stderr: "spawn gh ENOENT" });
  const r = await runGh("JSdotNet/Backlog", ["pr", "list"], gh.deps);
  assert.equal(r.ok, false);
  assert.equal(r.code, null);
  assert.equal(r.account, "JSdotNet");
  assert.equal(r.error, "gh could not be started for JSdotNet/Backlog as GitHub account JSdotNet (spawn gh ENOENT). Check that gh is installed and on the PATH.");
  assert.doesNotMatch(r.error, /not signed in|gh auth login/);
});

test("a gh failure names the account and the repository it ran for", async () => {
  const gh = fakeGh({
    choices: { "JSdotNet/Backlog": "JSdotNet" },
    tokens: { JSdotNet: TOKEN },
    answer: () => ({ code: 1, stdout: "", stderr: "GraphQL: Could not resolve to a Repository\n" }),
  });
  const r = await runGh("JSdotNet/Backlog", ["pr", "list"], gh.deps);
  assert.equal(r.ok, false);
  assert.equal(r.error, "gh pr list failed for JSdotNet/Backlog as GitHub account JSdotNet: GraphQL: Could not resolve to a Repository");
  const active = await runGh("innovadis-dev/Fincent", ["pr", "list"], fakeGh({ answer: () => ({ code: 4, stdout: "", stderr: "" }) }).deps);
  assert.equal(active.error, "gh pr list failed for innovadis-dev/Fincent as gh's active account: exit 4");
});

test("no output holds the token, even when gh echoes it", async () => {
  const echo = (args, env) => ({ code: 1, stdout: `token was ${env.GH_TOKEN}`, stderr: `bad credentials ${env.GH_TOKEN}\n` });
  const gh = fakeGh({ choices: { "JSdotNet/Backlog": "JSdotNet" }, tokens: { JSdotNet: TOKEN }, answer: echo });
  const r = await runGh("JSdotNet/Backlog", ["api", "user"], gh.deps);
  assert.doesNotMatch(JSON.stringify(r), new RegExp(TOKEN));
  assert.match(r.stdout, /\[token hidden\]/);
  const shaped = withoutTokens("a github_pat_11ABCDEFG0123456789_abcdefghijklmnop and ghs_0123456789abcdefghijABCDEFGHIJ");
  assert.doesNotMatch(shaped, /github_pat_|ghs_/);
});

test("a failing token read never shows what gh printed beside it", async () => {
  const gh = fakeGh({ choices: { "JSdotNet/Backlog": "JSdotNet" } });
  gh.deps.run = async () => ({ code: 1, stdout: "", stderr: `could not use ${TOKEN}\n` });
  const r = await runGh("JSdotNet/Backlog", ["pr", "list"], gh.deps);
  assert.doesNotMatch(JSON.stringify(r), new RegExp(TOKEN));
});

test("the chosen account's token is read for the caller's one child process, with no gh auth switch", async () => {
  const gh = fakeGh({ choices: { "innovadis-dev/Fincent": "j-schepers_innobv" }, tokens: { "j-schepers_innobv": TOKEN } });
  assert.deepEqual(await accountToken("innovadis-dev/fincent", gh.deps), { account: "j-schepers_innobv", token: TOKEN, error: null, code: 0 });
  assert.deepEqual(gh.calls.map((c) => c.args), [["auth", "token", "--hostname", "github.com", "--user", "j-schepers_innobv"]]);
});

test("with no account chosen the token is gh's active account's, or none with the reason", async () => {
  const signedIn = fakeGh({ tokens: { [ACTIVE]: TOKEN } });
  assert.deepEqual(await accountToken("JSdotNet/Backlog", signedIn.deps), { account: null, token: TOKEN, error: null, code: 0 });
  assert.deepEqual(signedIn.calls.map((c) => c.args), [["auth", "token", "--hostname", "github.com"]]);
  const none = await accountToken("JSdotNet/Backlog", fakeGh().deps);
  assert.equal(none.token, null);
  assert.equal(none.account, null);
  assert.equal(none.error, 'gh\'s active account has no token for JSdotNet/Backlog (no oauth token found for github.com). Sign in with "gh auth login", or choose an account for JSdotNet/Backlog in Backlog settings, Agents tab.');
});

test("a token that cannot be read says what running gh for that repository says", async () => {
  const signedOut = fakeGh({ choices: { "JSdotNet/Backlog": "gone-away" } });
  const read = await accountToken("JSdotNet/Backlog", signedOut.deps);
  const ran = await runGh("JSdotNet/Backlog", ["pr", "list"], signedOut.deps);
  assert.equal(read.token, null);
  assert.equal(read.account, "gone-away");
  assert.match(read.error, /GitHub account gone-away, chosen for JSdotNet\/Backlog, is not signed in to gh/);
  assert.equal(read.error, ran.error, "one path, one message");
  const old = fakeGh({ choices: { "JSdotNet/Backlog": "JSdotNet" } });
  old.deps.run = async () => ({ code: 1, stdout: "", stderr: "unknown flag: --user\n" });
  assert.match((await accountToken("JSdotNet/Backlog", old.deps)).error, /this gh is too old .* Update gh\./);
});

test("a gh that cannot be started for the token read is said so, a thrown runner included", async () => {
  const gone = fakeGh();
  gone.deps.run = async () => ({ code: null, stdout: "", stderr: "spawn gh ENOENT" });
  const read = await accountToken("JSdotNet/Backlog", gone.deps);
  assert.deepEqual(read, { account: null, token: null, code: null, error: "gh could not be started for JSdotNet/Backlog as gh's active account (spawn gh ENOENT). Check that gh is installed and on the PATH." });
  gone.deps.run = async () => { throw new Error("spawn gh EACCES"); };
  assert.match((await accountToken("JSdotNet/Backlog", gone.deps)).error, /could not be started .* \(spawn gh EACCES\)/);
});

test("a failed token read's reason never holds what gh printed of a token", async () => {
  const gh = fakeGh({ choices: { "JSdotNet/Backlog": "JSdotNet" } });
  gh.deps.run = async () => ({ code: 1, stdout: "", stderr: `could not use ${TOKEN}\n` });
  const read = await accountToken("JSdotNet/Backlog", gh.deps);
  assert.equal(read.token, null);
  assert.doesNotMatch(JSON.stringify(read), new RegExp(TOKEN));
});

test("Node's own file reader is used when none is passed", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "gh-accounts-"));
  try {
    fs.mkdirSync(path.join(home, "backlog"));
    fs.writeFileSync(path.join(home, "backlog", "github-accounts.json"), choicesText({ "a/b": "someone-not-signed-in-zz9" }));
    const calls = [];
    const r = await runGh("a/b", ["--version"], { appHome: home, run: async (c, a) => { calls.push(a); return { code: 1, stdout: "", stderr: "" }; } });
    assert.equal(r.account, "someone-not-signed-in-zz9");
    assert.deepEqual(calls[0].slice(0, 2), ["auth", "token"]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Node's own runner runs the real gh when none is passed", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "gh-accounts-"));
  try {
    const r = await runGh("a/b", ["--version"], { appHome: home });
    if (r.code === null) return t.skip("gh is not on PATH");
    assert.equal(r.ok, true);
    assert.equal(r.account, null);
    assert.match(r.stdout, /^gh version /);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
