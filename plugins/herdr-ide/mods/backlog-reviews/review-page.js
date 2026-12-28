// A pull request's page, the Session area's `review` view: what it draws from review.mjs's document
// and the row the Menu's Reviews mode listed it with. Pure, so the tests load it without herdr.
//
// - The header line: the title, and why the pull request is listed ("Sanne asked for your review 2
//   days ago"), from the row's place (reviews.mjs).
// - Overview: the description's first paragraph, the checks, the other reviewers, what changed since
//   the person's review, the GitHub account reviews are posted as, and Open on GitHub.
// Every word from GitHub is drawn as text: nothing here is rendered as Markdown, run or followed, and
// Open on GitHub goes to the address built from the repository and the number, never one GitHub
// gave.
//
// What the Changes tab shows for it is published as REVIEW_CHANGES (changesOf), which backlog-changes
// reads while the page shows.

// The pull request picked in the Menu's Reviews mode: { repository, alias, number, at }.
export const PICKED_REVIEW = "backlog.selectedReview";
// What the Changes tab shows for the page: { review, state, root, head, base, baseName, files, error }.
export const REVIEW_CHANGES = "backlog.reviewChanges";
export const SELECTED = "backlog.selectedSession";
// backlog-area's command that shows the page (its buttons.js REVIEW_COMMAND).
export const OPEN_PAGE = "backlog-area.review";
// The tabs the page draws: Overview, Walkthrough (./walkthrough-tab.js) and Remarks (./remarks-tab.js).
export const TABS = Object.freeze([Object.freeze({ id: "overview", text: "Overview" }), Object.freeze({ id: "walk", text: "Walkthrough" }), Object.freeze({ id: "remarks", text: "Remarks" })]);

export const READING = "Reading the pull request from GitHub…";
export const NOTHING_PICKED = "Pick a pull request in Reviews to see it here.";
export const NO_CHECKS = "No checks";
export const NONE_YET = "None yet";
export const NOT_REVIEWED = "You have not reviewed this yet";
export const NOTHING_NEW = "Nothing new";
export const REWRITTEN = "The branch was pushed again since your review";
export const NO_CLONE = "This repository has to be cloned to see the diff here. Set its clone folder in Backlog settings, Repositories.";
export const FETCHING = "Fetching the pull request…";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The key a pick is followed under: `owner/name#412`.
export const reviewKey = (pick) => (pick && pick.repository && Number.isInteger(pick.number) ? `${pick.repository}#${pick.number}` : null);

// What a row's click writes: the pick, and the session the tool panes follow — none, with the
// Changes tab supported as a question's evidence is (backlog-area's tool-tabs.js).
export function pickOf(project, row, now = Date.now()) {
  const pick = { repository: project.repository, alias: project.alias, number: row.number, at: now };
  return { pick, selected: { terminal: null, tab: null, from: "review", review: reviewKey(pick), evidence: ["changes"], at: now } };
}

// "2 days ago", "1 hour ago", "just now".
export function agoOf(since, now) {
  const span = Math.max(0, now - (Number.isFinite(since) ? since : now));
  const say = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (span >= DAY) return say(Math.floor(span / DAY), "day");
  if (span >= HOUR) return say(Math.floor(span / HOUR), "hour");
  if (span >= MINUTE) return say(Math.floor(span / MINUTE), "minute");
  return "just now";
}

// Why the pull request is listed, from its row's place (reviews.mjs PLACES).
export function askOf(row, now) {
  if (!row) return null;
  const who = row.author ?? "Someone";
  const ago = agoOf(row.since, now);
  switch (row.place) {
    case 1: return `${who} asked for your review ${ago}`;
    case 2: return `${who} pushed changes after your review, ${ago}`;
    case 3: return `${who} opened it ${ago}; nobody asked you yet`;
    case 4: return `Waiting on ${who} since your review ${ago}`;
    case 5: return `You approved this ${ago}`;
    default: return null;
  }
}

export function checksText(checks) {
  const total = checks?.total ?? 0;
  if (total === 0) return { text: NO_CHECKS, failing: false };
  if (checks.failing > 0) return { text: `${checks.failing} of ${total} failing`, failing: true };
  if (checks.pending > 0) return { text: `${checks.pending} of ${total} running`, failing: false };
  return { text: `${total} of ${total} passed`, failing: false };
}

const SAID = { APPROVED: "approved", CHANGES_REQUESTED: "asked for changes", COMMENTED: "commented", DISMISSED: "was dismissed", REQUESTED: "is asked" };

export function reviewersText(reviewers) {
  const list = (reviewers ?? []).filter((r) => r?.login).map((r) => `${r.team ? `team ${r.login}` : r.login} ${SAID[r.state] ?? "reviewed"}`);
  return list.length ? list.join(", ") : NONE_YET;
}

export function sinceText(since) {
  if (!since?.reviewed) return NOT_REVIEWED;
  if (since.rewritten) return REWRITTEN;
  if (!since.commits) return NOTHING_NEW;
  if (since.more) return `More than ${since.commits - 1} commits since your review`;
  return `${since.commits} commit${since.commits === 1 ? "" : "s"} since your review`;
}

// The GitHub account reviews are posted as: the one chosen for the repository, else gh's active one.
export function postedAsText(pr) {
  if (pr?.account) return `${pr.account}, chosen for this repository`;
  return pr?.viewer ? `${pr.viewer}, gh's active account` : "gh's active account";
}

// The address Open on GitHub opens: built, never taken from GitHub's answer.
export function githubUrl(repository, number) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repository ?? "")) && Number.isInteger(number)
    ? `https://github.com/${repository}/pull/${number}` : null;
}

// The row the Reviews mode lists for the pick, from backlog.reviews.
export function rowOf(reviews, pick) {
  const project = (reviews?.projects ?? []).find((p) => String(p.repository).toLowerCase() === String(pick?.repository ?? "").toLowerCase());
  return project?.rows?.find((r) => r.number === pick?.number) ?? null;
}

// What the page draws: { title, ask, message, error, overview: { about, rows: [{ label, text, tone }],
// url } | null, tabs }. `doc` is review.mjs's document for the pick, or null while it is read.
export function pageOf(pick, doc, row, now = Date.now()) {
  const base = { title: null, ask: null, message: null, error: null, overview: null, tabs: TABS };
  if (!pick || !reviewKey(pick)) return { ...base, message: NOTHING_PICKED };
  const ours = doc && doc.repository === pick.repository && doc.number === pick.number ? doc : null;
  const pr = ours?.pr ?? null;
  const title = pr?.title || row?.title || `#${pick.number}`;
  const ask = askOf(row, now) ?? (pr?.author ? `${pr.author} opened it ${agoOf(pr.createdAt, now)}` : null);
  const url = githubUrl(pick.repository, pick.number);
  if (!ours) return { ...base, title, ask, message: READING, overview: url ? { about: null, rows: [], url } : null };
  if (!pr) return { ...base, title, ask, error: ours.error ?? "The pull request could not be read from GitHub.", overview: url ? { about: null, rows: [], url } : null };
  const checks = checksText(pr.checks);
  return {
    ...base, title, ask,
    overview: {
      about: pr.about || null,
      rows: [
        { label: "Checks", text: checks.text, tone: checks.failing ? "error" : null },
        { label: "Other reviewers", text: reviewersText(pr.reviewers), tone: null },
        { label: "Since your review", text: sinceText(pr.since), tone: null },
        { label: "Reviews posted as", text: postedAsText(pr), tone: null },
      ],
      url,
    },
  };
}

// The doc review.mjs answered for the pick (`run` its { code, stdout }, null when it did not run),
// else one that says why there is none.
export function docOf(run, pick) {
  let doc = null;
  try { doc = run?.code === 0 ? JSON.parse(String(run.stdout).trim()) : null; } catch { doc = null; }
  if (doc?.v === 1) return doc;
  return { v: 1, repository: pick.repository, number: pick.number, error: run?.code === 0 ? "review.mjs answered something this page cannot read." : "review.mjs gave no answer: is Node on PATH, and the mods up to date?", pr: null, changes: { state: "failed", error: "The pull request could not be fetched." } };
}

// What the page publishes for the Changes tab (REVIEW_CHANGES): the doc's fetch for the pick, or
// "fetching" while it is read.
export function changesOf(pick, doc) {
  const review = reviewKey(pick);
  if (!review) return null;
  const ours = doc && doc.repository === pick.repository && doc.number === pick.number ? doc.changes : null;
  if (!ours) return { review, state: "fetching" };
  return { review, ...ours };
}

// What the Changes tab says instead of a diff for a page's changes, or null when it has a diff to
// show.
export function changesNote(changes) {
  if (!changes || changes.state === "fetching") return FETCHING;
  if (changes.state === "no-clone") return NO_CLONE;
  if (changes.state === "failed") return changes.error ?? "The pull request could not be fetched.";
  return null;
}
