// Files the due errors as issues in JSdotNet/herdr-ide, for report-errors.mjs in mode "auto": the one
// place where the IDE writes to GitHub about its errors. See ADR 0002 and ADR 0005.
//
//   no issue yet             opens one, or takes the one that already carries the error's marker
//   an open issue            its text gets the new count, at most once a day, unless somebody edited it
//   closed as completed      reopened once the error is seen, after it closed, in the version `main`
//                            had by then or a later one: an older installation simply lacks the fix.
//                            A comment says so, in a later run when this one cannot post it
//   closed for another reason    left alone: a person decided
//   deleted, or moved to another repository    never filed again
//
// At most NEW_PER_DAY issues are opened or reopened a day. A create that got no answer may have
// arrived, so it is not sent again before a search for its marker found nothing. What GitHub refuses
// for one issue costs that issue a day; anything else that fails ends the run.

import { createHash } from "node:crypto";
import { doubts, isAbout, issueOf } from "./error-draft.mjs";
import { compareVersions } from "./versions.mjs";

export const REPOSITORY = "JSdotNet/herdr-ide";
export const NEW_PER_DAY = 5;
const LABEL = "herdr-error";
const MANIFEST = "plugins/herdr-ide/.claude-plugin/plugin.json";
const DAY = 24 * 60 * 60_000;
// The top bar ends the script after 60 seconds, so no new call starts late in that time.
const START_WITHIN_MS = 30_000;
// How long an issue that got no answer may take to show up in a list.
const SETTLE_MS = 10 * 60_000;

// The text of an issue ends with its own hash, so that any machine can tell whether somebody edited it.
const SEAL = /\n<!-- herdr-text:([0-9a-f]{16}) -->\s*$/;
const hashOf = (text) => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);
const sealed = (text) => `${text.trimEnd()}\n\n<!-- herdr-text:${hashOf(text)} -->\n`;
export function isUnedited(body) {
  const text = String(body ?? "").replace(/\r\n/g, "\n");
  const seal = SEAL.exec(text);
  return Boolean(seal) && hashOf(text.slice(0, seal.index)) === seal[1];
}

// A failure of GitHub, gh or the clock: expected, and tried again in a later run. `status`: GitHub's
// answer, null for none. `sent`: false when the call never started.
class Stopped extends Error {
  constructor(message, { status = null, sent = true } = {}) {
    super(message);
    Object.assign(this, { status, sent });
  }
}
const isGone = (e) => e instanceof Stopped && (e.status === 404 || e.status === 410);
// Refused for this one issue. A rate limit is a 403 as well, and holds for every call.
const isRefused = (e) => e instanceof Stopped && [403, 404, 410, 422].includes(e.status) && !/rate limit|abuse/i.test(e.message);

// `errors`: the index's errors by fingerprint. `never`: the fingerprints not to file, added to here.
// `filed`: { day, count } of today, changed here. `gh(args)` answers runGh's { ok, code, stdout,
// error }. `save()` writes the index: before each write to GitHub that counts, and after its answer,
// so a run that ends in between forgets nothing. `started`: when the run began. Answers what it did.
export async function fileIssues({ errors, never, filed, names, gh, save, now = new Date(), clock = Date.now, started = clock() }) {
  const did = { opened: [], reopened: [], updated: [], left: 0, doubtful: [], error: null };
  const call = async (...args) => {
    if (clock() - started > START_WITHIN_MS) throw new Stopped("out of time; the rest follows in the next run", { sent: false });
    const r = await gh(["api", "--hostname", "github.com", ...args]);
    if (r.ok) return r.stdout;
    const said = `${r.error ?? "gh failed"}\n${r.stderr ?? ""}`;
    throw new Stopped(r.error ?? "gh failed", { status: Number(/\bHTTP (\d{3})\b/.exec(said)?.[1]) || null });
  };
  const json = async (...args) => {
    const out = await call(...args);
    try {
      return JSON.parse(out);
    } catch {
      throw new Stopped("GitHub's answer could not be read");
    }
  };
  const issuesBy = async (query) => (await json("--paginate", "--slurp", `repos/${REPOSITORY}/issues?state=all&per_page=100&${query}`)).flat();

  // Only somebody who may label issues here can put the label on one, so a stranger's issue with a
  // copied marker is not taken for the IDE's. An account that may not label finds its own issues.
  let labelled = null;
  let own = null;
  const find = async (fingerprint) => {
    const marked = (list) => list.find((i) => !i.pull_request && isAbout(i.body, fingerprint));
    labelled ??= await issuesBy(`labels=${LABEL}`);
    const found = marked(labelled);
    if (found) return found;
    own ??= await issuesBy(`creator=${encodeURIComponent((await json("user")).login)}`);
    return marked(own) ?? null;
  };

  // The version on `main` when the issue closed: of the last pull request GitHub merged by then. Any
  // other commit of that time may have reached `main` later.
  const versionAt = async (date) => {
    const commits = await json(`repos/${REPOSITORY}/commits?sha=main&until=${encodeURIComponent(date)}&per_page=100`);
    const merge = commits.find((c) => c.committer?.login === "web-flow" && /^(?:Merge pull request #\d+ .*|.* \(#\d+\))$/m.test(c.commit.message.split("\n")[0]));
    if (!merge) return null;
    const file = await json(`repos/${REPOSITORY}/contents/${MANIFEST}?ref=${merge.sha}`);
    try {
      return JSON.parse(Buffer.from(file.content, "base64").toString("utf8")).version ?? null;
    } catch {
      return null;
    }
  };

  const open = async (fingerprint, error) => {
    const { title, body, labels } = issueOf(fingerprint, error);
    error.issue = { number: null, tried: now.toISOString() };
    filed.count += 1;
    save();
    try {
      const made = await json(`repos/${REPOSITORY}/issues`, "-X", "POST", "-f", `title=${title}`, "-f", `body=${sealed(body)}`, ...labels.flatMap((l) => ["-f", `labels[]=${l}`]));
      if (!Number.isInteger(made.number)) throw new Stopped("GitHub's answer could not be read");
      error.issue = { number: made.number };
      did.opened.push(made.number);
    } catch (e) {
      // Refused, or never sent: nothing is there to look for. After any other failure, a 502 among
      // them, the issue may exist.
      if (e.sent === false || (e.status >= 400 && e.status < 500)) {
        delete error.issue;
        filed.count -= 1;
      }
      throw e;
    }
  };

  // Whether the error came back after its fix.
  const returned = async (error, issue) => {
    if (issue.state_reason !== "completed" || error.lastSeen <= new Date(issue.closed_at).toISOString()) return false;
    const fixed = await versionAt(issue.closed_at);
    // Bare numbers only: the comment names the version, and anything can write a record.
    return [error.pluginVersion, fixed].every((v) => /^\d+\.\d+\.\d+$/.test(v ?? "")) && compareVersions(error.pluginVersion, fixed) >= 0;
  };

  // Posts the comment a reopened issue is owed. After a run that ended in between it may be there
  // already, so `again` looks first.
  const explain = async (target, error, again) => {
    const text = error.issue.owes;
    const there = again && (await json("--paginate", "--slurp", `${target}/comments?per_page=100`)).flat().some((c) => c.body === text);
    if (!there) await json(`${target}/comments`, "-X", "POST", "-f", `body=${text}`);
    delete error.issue.owes;
  };

  // Answers false when the day's limit left it for tomorrow.
  const follow = async (fingerprint, error, issue) => {
    const target = `repos/${REPOSITORY}/issues/${error.issue.number}`;
    if (issue.state === "closed") {
      if (!(await returned(error, issue))) return true;
      if (filed.count >= NEW_PER_DAY) return false;
      filed.count += 1;
      error.issue.owes = `The herdr IDE recorded this error again, on ${error.lastSeen.slice(0, 10)} in herdr-ide ${error.pluginVersion}.`;
      save();
      try {
        await json(target, "-X", "PATCH", "-f", "state=open");
      } catch (e) {
        if (e.sent === false || isRefused(e)) {
          delete error.issue.owes;
          filed.count -= 1;
        }
        throw e;
      }
      did.reopened.push(error.issue.number);
      await explain(target, error, false);
      return true;
    }
    if (error.issue.owes) await explain(target, error, true);
    if (isUnedited(issue.body)) {
      const text = sealed(issueOf(fingerprint, error).body);
      if (text.trim() !== issue.body.replace(/\r\n/g, "\n").trim()) {
        await json(target, "-X", "PATCH", "-f", `body=${text}`);
        did.updated.push(error.issue.number);
      }
    }
    return true;
  };

  // The issue this error has, or null. One that was deleted or moved away throws a 410.
  const issueFor = async (fingerprint, known) => {
    if (!known?.number) return find(fingerprint);
    const issue = await json(`repos/${REPOSITORY}/issues/${known.number}`);
    // GitHub answers a moved issue from the repository it is in now, under its number there.
    if (!String(issue.repository_url).toLowerCase().endsWith(`/repos/${REPOSITORY}`.toLowerCase())) throw new Stopped("the issue was moved", { status: 410 });
    return issue;
  };

  const handle = async (fingerprint, error) => {
    let issue;
    try {
      issue = await issueFor(fingerprint, error.issue);
    } catch (e) {
      if (!error.issue?.number || !isGone(e)) throw e;
      // A person took it away, perhaps for what it said.
      never.push(fingerprint);
      delete errors[fingerprint];
      return;
    }
    if (!issue) await open(fingerprint, error);
    else {
      error.issue ??= {};
      error.issue.number ??= issue.number;
      if (!(await follow(fingerprint, error, issue))) {
        did.left += 1;
        return;
      }
    }
    error.issue = { number: error.issue.number, count: error.count, at: now.toISOString() };
  };

  const since = (date) => now.getTime() - Date.parse(date);
  try {
    for (const [fingerprint, error] of Object.entries(errors)) {
      if (error.state !== "drafted") continue;
      const known = error.issue;
      if (known?.number && (error.count === known.count || since(known.at) < DAY)) continue;
      if (known?.tried && since(known.tried) < SETTLE_MS) continue;
      if (error.refusedAt && since(error.refusedAt) < DAY) continue;
      // The names on this machine can have changed since the draft was written.
      if (doubts(error, names).length) {
        did.doubtful.push(fingerprint);
        continue;
      }
      if (!known?.number && filed.count >= NEW_PER_DAY) {
        did.left += 1;
        continue;
      }
      try {
        await handle(fingerprint, error);
        delete error.refusedAt;
      } catch (e) {
        if (!isRefused(e)) throw e;
        error.refusedAt = now.toISOString();
        did.error = e.message;
      }
      save();
    }
  } catch (e) {
    if (!(e instanceof Stopped)) throw e;
    did.error = e.message;
    save();
  }
  return did;
}
