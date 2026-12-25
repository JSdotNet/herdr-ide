// What the `⋯` menu of a pull request in the Changes section can switch on, free of herdr.
//
// Dismiss, Auto-fix and Auto-archive are the IDE's own and kept per session and pull request, under
// the shared key OPTIONS, which herdr persists:
//   { "<session id>": { at, prs: { "<url, lower case>": { url, address, dismissed?, fix?, fixed?, archive? } } } }
// `address` is the terminal the session ran in, `fixed` the keys of the problems the session was told about.
// Merge when ready is GitHub's auto-merge, so its state is read from GitHub and never kept here.

export const OPTIONS = "backlog.pullRequestOptions";
// A session whose options were not touched for this long is forgotten at the next change.
export const KEEP_MS = 30 * 24 * 60 * 60_000;

const keyOf = (url) => String(url ?? "").toLowerCase();
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

// One pull request's options in a session, {} when none are set.
export function optionsFor(all, sessionId, url) {
  const found = isObject(all) ? all[sessionId]?.prs?.[keyOf(url)] : null;
  return isObject(found) ? found : {};
}

// `all` with `change` laid over one pull request's options; an option set to a falsy value goes, and
// so does a pull request with none left.
export function withOptions(all, { sessionId, url, address = null, now }, change) {
  const out = {};
  for (const [id, held] of Object.entries(isObject(all) ? all : {})) {
    if (isObject(held?.prs) && (id === sessionId || now - held.at < KEEP_MS)) out[id] = held;
  }
  const merged = { ...optionsFor(out, sessionId, url), ...change };
  const set = Object.fromEntries(["dismissed", "fix", "fixed", "archive"].filter((k) => merged[k]).map((k) => [k, merged[k]]));
  const prs = { ...out[sessionId]?.prs };
  if (set.dismissed || set.fix || set.archive) prs[keyOf(url)] = { url, address: address ?? merged.address ?? null, ...set };
  else delete prs[keyOf(url)];
  if (Object.keys(prs).length) out[sessionId] = { at: now, prs };
  else delete out[sessionId];
  return out;
}

// The pull requests with Auto-fix or Auto-archive on, in every session: [{ sessionId, url, address, … }].
export function watchedPullRequests(all) {
  return Object.entries(isObject(all) ? all : {}).flatMap(([sessionId, held]) =>
    Object.values(isObject(held?.prs) ? held.prs : {}).filter((o) => o?.url && (o.fix || o.archive)).map((o) => ({ ...o, sessionId })));
}

// What stops an open pull request that its session can fix and was not told about (`told`,
// keys): { keys, text }, else null. A key names
// one problem on one head commit, so a push makes it a new one. Failed checks wait for the running ones, so the
// session hears of them all at once.
export function pullRequestProblem(pr, told = []) {
  if (pr?.state !== "open" || !pr.headOid) return null;
  const failing = pr.checks?.failing && !pr.checks.pending ? pr.checks.failing : 0;
  const found = [
    failing && ["checks", `${failing} of ${pr.checks.total} checks failed`],
    pr.conflicts && ["conflicts", "it conflicts with its base branch"],
  ].filter((one) => one && !told.includes(`${pr.headOid}:${one[0]}`));
  if (!found.length) return null;
  return { keys: found.map(([id]) => `${pr.headOid}:${id}`), text: found.map(([, text]) => text).join(" and ") };
}

// What a watched pull request needs now, or null: { act: "archive" } once it merged or closed,
// { act: "fix", problem } for a problem its session was not told about. Neither while the session
// works or waits on the person, and no archive while a sub-agent of it does (`helping`): closing the
// tab would end that one too.
export function watchStep(option, pr, status, helping = false) {
  if (status !== "idle" && status !== "done") return null;
  if (option.archive && (pr?.state === "merged" || pr?.state === "closed")) return helping ? null : { act: "archive" };
  const problem = option.fix ? pullRequestProblem(pr, option.fixed) : null;
  return problem && { act: "fix", problem };
}

// Every key the session was told about once it is told of `problem`; an earlier commit's go.
export function toldOf(fixed, problem) {
  const commit = problem.keys[0].split(":", 1)[0];
  return [...new Set([...(fixed ?? []).filter((key) => key.startsWith(`${commit}:`)), ...problem.keys])];
}

// Whether a terminal the one at `address` started, at any depth, works or waits on the person.
export function hasBusyChild(address, terminals) {
  const seen = new Set([address]);
  const queue = [address];
  while (queue.length) {
    const parent = queue.shift();
    for (const child of terminals) {
      if (child.parent !== parent || seen.has(child.address)) continue;
      if (child.status === "working" || child.status === "blocked") return true;
      seen.add(child.address);
      queue.push(child.address);
    }
  }
  return false;
}

// What Auto-fix asks the session for.
export function fixText(url, problem) {
  return `Pull request ${url} needs a fix: ${problem.text}. Find the cause, fix it on the pull request's branch, then commit and push, following this repository's own rules. Do not merge the pull request.`;
}

// How a session is archived: its tab closed, or its terminal alone when the tab also holds others or
// is not known. `confirmed`: only an idle session gets here, and nobody may be there to answer.
export function archiveCommand(address, panes) {
  const tab = panes.find((p) => p.terminal === address)?.tab ?? null;
  const alone = tab !== null && panes.filter((p) => p.tab === tab).length === 1;
  return alone ? { command: "tab.close", args: { id: tab, confirmed: true } } : { command: "terminal.kill", args: { terminal: address } };
}

// Merge when ready in the menu: { on, disabled, tip }. GitHub takes auto-merge only while something
// still blocks the merge, and refuses it for a draft.
const NOTHING_BLOCKS = new Set(["clean", "has_hooks", "unstable"]);
export function mergeWhenReady(pr) {
  if (pr?.state !== "open" || !pr.id) return { on: false, disabled: true, tip: pr?.state && pr.state !== "open" ? "Only an open pull request can merge" : "GitHub has not said its state yet" };
  if (pr.autoMerge) return { on: true, disabled: false, tip: "GitHub merges it once nothing blocks it; click to stop that" };
  if (pr.draft) return { on: false, disabled: true, tip: "A draft cannot merge" };
  if (NOTHING_BLOCKS.has(pr.mergeState)) return { on: false, disabled: true, tip: "Nothing blocks the merge, so there is nothing to wait for" };
  return { on: false, disabled: false, tip: "Let GitHub merge it once its required checks and reviews pass" };
}

// The gh calls behind it. The mutation and not `gh pr merge --auto`, which merges at once when no
// required check or review is left, failed optional checks included; GitHub refuses the mutation then.
export function mergeMethodArguments(id) {
  return ["api", "graphql", "-f", "query=query($id:ID!){node(id:$id){... on PullRequest{repository{viewerDefaultMergeMethod}}}}", "-f", `id=${id}`,
    "--jq", ".data.node.repository.viewerDefaultMergeMethod"];
}
export function autoMergeArguments(id, on, method = "MERGE") {
  return on
    ? ["api", "graphql", "-f", "query=mutation($id:ID!,$method:PullRequestMergeMethod!){enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:$method}){clientMutationId}}", "-f", `id=${id}`, "-f", `method=${method}`]
    : ["api", "graphql", "-f", "query=mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}", "-f", `id=${id}`];
}
