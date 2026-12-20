// The GitHub account gh runs as for each repository, and the one way to run gh as it. gh can be
// signed in with several accounts; a review must be read and posted as the account the person chose
// for that repository, without `gh auth switch`, which would change the active account under every
// other session.
//
// Stored in <herdr app home>/backlog/github-accounts.json, which the Agents tab of the Backlog
// settings dialog (backlog-area) writes:
//   { "<owner/name>": "<login>" }    no entry: gh runs as its active account
// Never a token: a token is read from gh's own store for one child process and is never stored,
// logged or shown. runGh never answers it; accountToken hands it to a caller that runs that one child
// itself (git, for a fetch).
//
// Free of herdr: the dialog uses the choices and accounts half with herdr's exec and file reads.
// runGh and accountToken are for Node: a skill's script, or the Node script a mod runs, since
// herdr's exec is not known to pass a child an environment and GH_TOKEN must reach gh or nothing
// runs. Its default file reader and process runner are Node's, imported only when no other is
// passed. The canonical copy lives in mods/backlog-area; every mod and skill that runs gh for a
// repository holds a byte for byte copy, held by tests/shared-copies.test.mjs.

export const GITHUB_ACCOUNTS_FILE = "backlog/github-accounts.json";
// The host the accounts are read for: Backlog's repositories are github.com repositories.
export const GITHUB_HOST = "github.com";
export const ACTIVE_ACCOUNT_LABEL = "Active account";

const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
// GitHub logins, and the enterprise-managed ones with their _shortcode suffix.
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
// gh's token prefixes (classic, OAuth, user-to-server, server-to-server, refresh) and fine-grained ones.
const TOKEN_SHAPES = /\b(?:gh[opusr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g;
const HIDDEN = "[token hidden]";

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const keyOf = (repository) => String(repository ?? "").trim().toLowerCase();

export const githubAccountsPath = (appHome) => `${slashed(appHome)}/${GITHUB_ACCOUNTS_FILE}`;

export const isRepository = (value) => typeof value === "string" && REPOSITORY.test(value.trim());
export const isLogin = (value) => typeof value === "string" && LOGIN.test(value);

// The stored choices, keeping only an owner/name to a login; unreadable text is no choice at all.
export function choicesFrom(text) {
  let raw = null;
  try {
    raw = JSON.parse(String(text ?? ""));
  } catch {
    return {};
  }
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [repository, login] of Object.entries(raw)) {
    if (isRepository(repository) && isLogin(login)) out[repository.trim()] = login;
  }
  return out;
}

export function choicesText(choices) {
  const sorted = {};
  for (const key of Object.keys(choices ?? {}).sort((a, b) => keyOf(a).localeCompare(keyOf(b)))) sorted[key] = choices[key];
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

// The login chosen for a repository, matched without regard to case as GitHub does; null for none.
export function choiceFor(choices, repository) {
  const key = keyOf(repository);
  for (const [name, login] of Object.entries(choices ?? {})) if (keyOf(name) === key) return login;
  return null;
}

// Choices with one repository's account set, or cleared with null (back to the active account).
export function withChoice(choices, repository, login) {
  if (!isRepository(repository)) throw new Error(`"${repository}" is no owner/name repository.`);
  if (login !== null && !isLogin(login)) throw new Error(`"${login}" is no GitHub login.`);
  const out = {};
  for (const [name, chosen] of Object.entries(choices ?? {})) if (keyOf(name) !== keyOf(repository)) out[name] = chosen;
  if (login !== null) out[repository.trim()] = login;
  return out;
}

// The accounts gh is signed in with on github.com, from `gh auth status --json hosts` or, from a gh
// before that flag, its text: [{ login, active, signedIn }]. signedIn is false for an account whose
// stored token gh reports as failing. Nothing else of the answer is kept, its token lines least.
export function accountsFromStatus(output) {
  const text = String(output ?? "");
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  const out = [];
  const add = (login, active, signedIn) => {
    if (!isLogin(login) || out.some((a) => a.login.toLowerCase() === login.toLowerCase())) return;
    out.push({ login, active: active === true, signedIn: signedIn === true });
  };
  if (json && typeof json === "object" && json.hosts && typeof json.hosts === "object") {
    for (const a of Array.isArray(json.hosts[GITHUB_HOST]) ? json.hosts[GITHUB_HOST] : []) {
      add(a?.login, a?.active, a?.state === "success");
    }
    return out;
  }
  let host = null;
  let last = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^[A-Za-z0-9.-]+$/.test(trimmed) && !line.startsWith(" ")) {
      host = trimmed;
      continue;
    }
    const account = /(Logged in|Failed to log in) to (\S+) account (\S+)/.exec(trimmed);
    if (account) {
      last = account[2] === GITHUB_HOST || (host === GITHUB_HOST && account[2] === host)
        ? { login: account[3], signedIn: account[1] === "Logged in", active: false }
        : null;
      if (last) add(last.login, false, last.signedIn);
      continue;
    }
    const active = /^- Active account: (true|false)$/.exec(trimmed);
    if (active && last) {
      const found = out.find((a) => a.login === last.login);
      if (found) found.active = active[1] === "true";
    }
  }
  return out;
}

// How the dialog shows one repository's choice against the accounts gh reports: the active account
// when none is chosen, else the login, said to be no longer signed in when gh does not have it, or
// has it with a failing token. A chosen account is never swapped for another. `accounts` null: gh's
// accounts could not be read, so a choice is shown unchecked rather than signed out.
export function choiceState(login, accounts) {
  const list = accounts ?? [];
  if (accounts === null && login !== null && login !== undefined) return { login, signedIn: null, label: `${login}, not checked` };
  if (login === null || login === undefined) {
    const active = list.find((a) => a.active) ?? null;
    return { login: null, signedIn: true, label: active ? `${ACTIVE_ACCOUNT_LABEL} (${active.login})` : ACTIVE_ACCOUNT_LABEL };
  }
  const found = list.find((a) => a.login.toLowerCase() === String(login).toLowerCase()) ?? null;
  const signedIn = found?.signedIn === true;
  return { login, signedIn, label: signedIn ? login : `${login}, no longer signed in` };
}

// The repositories the dialog lists, from list_repositories' answer (the answer or its
// `repositories`): owner/name of each that is not archived, in Backlog's order.
export function activeRepositories(answer) {
  const list = Array.isArray(answer) ? answer : Array.isArray(answer?.repositories) ? answer.repositories : [];
  const out = [];
  for (const r of list) {
    const name = r?.fullName ?? r?.repository ?? r?.name ?? null;
    if (!r || r.archived || !isRepository(name) || out.some((n) => keyOf(n) === keyOf(name))) continue;
    out.push(name.trim());
  }
  return out;
}

// Text with every token in `secrets` and anything shaped like a GitHub token taken out.
export function withoutTokens(text, secrets = []) {
  let out = String(text ?? "");
  for (const secret of secrets) if (secret) out = out.split(secret).join(HIDDEN);
  return out.replace(TOKEN_SHAPES, HIDDEN);
}

const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";

// The default file reader and runner, Node's, loaded only when a caller passes none.
async function nodeReadText(path) {
  const { readFile } = await import("node:fs/promises");
  return readFile(path, "utf8").catch(() => null);
}

async function nodeRun(command, args, { env } = {}) {
  const { execFile } = await import("node:child_process");
  return new Promise((resolve) => {
    execFile(command, args, { env, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === "number" ? error.code : null) : 0;
      resolve({ code, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") || (code === null ? String(error?.message ?? "") : "") });
    });
  });
}

async function nodeAppHome() {
  const env = globalThis.process?.env ?? {};
  if (env.HERDR_APP_HOME) return slashed(env.HERDR_APP_HOME);
  const os = await import("node:os");
  return `${slashed(os.homedir())}/.config/herdr-app`;
}

// The login chosen for `repository` in the stored choices, null for gh's active account.
async function chosenLogin(repository, readText, appHome) {
  return choiceFor(choicesFrom(await Promise.resolve(readText(githubAccountsPath(appHome))).catch(() => null)), repository);
}

// The one read of a token: `gh auth token` for `login`, or for gh's active account when it is null.
// Answers { account, token, error, code }; see accountToken.
async function readToken(repository, login, run, env) {
  const as = login ? `GitHub account ${login}` : "gh's active account";
  const tokenRun = await run("gh", ["auth", "token", "--hostname", GITHUB_HOST, ...(login ? ["--user", login] : [])], { env });
  const token = tokenRun.code === 0 ? firstLine(tokenRun.stdout) : "";
  if (token) return { account: login, token, error: null, code: 0 };
  const failed = (code, error) => ({ account: login, token: null, error, code });
  // gh did not run at all, so it said nothing about the account: not a sign-in to repair.
  if (tokenRun.code === null) {
    const detail = withoutTokens(firstLine(tokenRun.stderr));
    return failed(null, `gh could not be started for ${repository} as ${as}${detail ? ` (${detail})` : ""}. Check that gh is installed and on the PATH.`);
  }
  const code = tokenRun.code ?? 1;
  if (!login) {
    const why = withoutTokens(firstLine(tokenRun.stderr)) || "gh is not signed in";
    return failed(code, `gh's active account has no token for ${repository} (${why}). Sign in with "gh auth login", or choose an account for ${repository} in Backlog settings, Agents tab.`);
  }
  const why = withoutTokens(firstLine(tokenRun.stderr)) || "gh has no token for it";
  if (/unknown flag/i.test(why)) {
    return failed(code, `GitHub account ${login}, chosen for ${repository}, cannot be used: this gh is too old to read one account's token (${why}). Update gh.`);
  }
  return failed(code, `GitHub account ${login}, chosen for ${repository}, is not signed in to gh (${why}). Sign it in with "gh auth login", or choose another account for ${repository} in Backlog settings, Agents tab.`);
}

// The token of the account chosen for `repository`, else of gh's active account, for a caller that
// hands it to one child process of its own. Answers { account, token, error, code }: account is the
// login, or null for the active account; token is null when gh has none, and error then says which
// account and repository it was for and what to do, in runGh's words; code is that gh run's exit
// code, null when gh could not be started. The error never holds a token; the caller keeps `token`
// out of every argument, file and message. `deps` as runGh's.
export async function accountToken(repository, deps = {}) {
  if (!isRepository(repository)) throw new Error(`"${repository}" is no owner/name repository.`);
  const run = deps.run ?? nodeRun;
  const started = (command, args, options) => Promise.resolve().then(() => run(command, args, options))
    .catch((e) => ({ code: null, stdout: "", stderr: String(e?.message ?? e) }));
  const login = await chosenLogin(repository, deps.readText ?? nodeReadText, deps.appHome ?? (await nodeAppHome()));
  return readToken(repository, login, started, { ...(deps.env ?? globalThis.process?.env ?? {}) });
}

// Runs `gh <args>` for one repository, as the account chosen for it. With a choice it reads that
// account's token with `gh auth token --user <login>` and hands it to that one child process as
// GH_TOKEN; without one gh runs as it is, as its active account. It never runs `gh auth switch`, so
// no other session's gh changes account.
//
// Answers { ok, code, stdout, stderr, repository, account, error }: account is the login, or null for
// the active account; error, on a failure, says which account and repository it was for and what
// to do. No answer, error or thrown message holds the token. `deps`: appHome, readText(path) →
// text | null, run(command, args, { env }) → { code, stdout, stderr }, env (the base environment).
export async function runGh(repository, args, deps = {}) {
  if (!isRepository(repository)) throw new Error(`"${repository}" is no owner/name repository.`);
  const run = deps.run ?? nodeRun;
  const baseEnv = { ...(deps.env ?? globalThis.process?.env ?? {}) };
  const login = await chosenLogin(repository, deps.readText ?? nodeReadText, deps.appHome ?? (await nodeAppHome()));
  const as = login ? `GitHub account ${login}` : "gh's active account";
  const answer = (r, secrets) => {
    const ok = r.code === 0;
    const stdout = withoutTokens(r.stdout, secrets);
    const stderr = withoutTokens(r.stderr, secrets);
    const why = firstLine(stderr) || (r.code === null ? "gh could not be started" : `exit ${r.code}`);
    return {
      ok, code: r.code, stdout, stderr, repository, account: login,
      error: ok ? null : `gh ${args.slice(0, 2).join(" ")} failed for ${repository} as ${as}: ${why}`,
    };
  };
  if (!login) return answer(await run("gh", args, { env: baseEnv }), []);

  const read = await readToken(repository, login, run, baseEnv);
  if (!read.token) return { ok: false, code: read.code, stdout: "", stderr: "", repository, account: login, error: read.error };
  const env = { ...baseEnv, GH_TOKEN: read.token };
  delete env.GITHUB_TOKEN;
  return answer(await run("gh", args, { env }), [read.token]);
}
