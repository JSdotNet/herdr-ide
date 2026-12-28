// The head commit a pull request's page shows, and when it is no longer GitHub's. The page reads a
// pull request once per pick, so after a push it would hold the old head for as long as it shows, and
// a review of the new one would read as out of date for ever. Without `herdr`, so the tests load it.

// The head of the pull request read, or null before.
export const headOf = (doc) => doc?.pr?.head ?? doc?.changes?.headSha ?? null;

// Whether the pull request has to be read again: a review or a walkthrough ran at a head other than the
// page's, or GitHub's head had moved when a post was tried (`last`, postAnswerOf's answer). `seen` is
// the answer's own `seen` of the look before: a reason is worth one read, so a review that is simply
// older than the page does not repeat it.
export function readAgainFor({ head = null, reviewed = null, walked = null, last = null, seen = null } = {}) {
  if (!head) return { again: false, seen };
  const other = (ran) => (ran && ran !== head ? ran : null);
  const now = { moved: last?.outcome === "moved" ? last : null, reviewed: other(reviewed), walked: other(walked) };
  return { again: Object.keys(now).some((k) => now[k] && now[k] !== seen?.[k]), seen: now };
}

// Has the page (`view`, the pull request `key` shown) read its pick again when it has to: followPick
// reads a pick whose key is not the one it read last.
export function followHead(view, key) {
  if (view.reading) return;
  const status = view.status?.key === key ? view.status.doc : null;
  const last = view.postLast?.key === key ? view.postLast.doc : null;
  const now = readAgainFor({ head: headOf(view.doc), reviewed: status?.reviewed, walked: status?.walkthrough?.doc?.head, last, seen: view.headSeen });
  view.headSeen = now.seen;
  if (now.again) view.key = null;
}

// The last post's answer ({ key, doc, head }) as the bar still shows it for `key`: "the pull request
// moved on" is over once a review of a newer head is in (`state`, the Remarks tab's).
export function answerShown(kept, { key, head, state }) {
  if (kept?.key !== key) return null;
  return kept.doc.outcome === "moved" && kept.head !== head && state === "done" ? null : kept.doc;
}
