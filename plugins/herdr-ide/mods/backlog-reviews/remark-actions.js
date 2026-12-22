// What a press in the Remarks tab runs, apart from herdr: the post-review.mjs command of the bar,
// when a press may post, what its answer changes on the page, and the queue the decisions go
// through. main.js draws and calls these; remark-actions.test.mjs holds them and main.js's use of them.

import { keyParts } from "./review-session.js";

const SCRIPT = "mods/backlog-reviews/post-review.mjs";

// How long the bar waits for one post-review.mjs run: longer than its slowest, which is every gh
// process it can start (post-review.mjs GH_RUNS_MAX, the token reads among them) at 30 s apiece.
// This file runs in herdr and cannot import that script, so the test holds the number against it.
export const POST_TIMEOUT_MS = 390_000;

// node's arguments for one post: the script under the app home `home` (forward slashes), the pull
// request, the event and the head the page shows. The words go as typed, and only when not blank.
export function postArgv({ home, repository, number, event, head, message }) {
  const words = String(message ?? "");
  return [`${home}/${SCRIPT}`, "--repository", repository, "--number", String(number),
    "--event", event, "--head", head, "--app-home", home, ...(words.trim() ? ["--message", words] : [])];
}

// Whether a press of the bar posts: no post under way, `key` a pull request's, and a head to post at.
export function mayPost({ posting, key, head }) {
  return !posting && keyParts(key) !== null && Boolean(head);
}

// What the page does with postAnswerOf's answer: { remarks, posted }. `remarks`, the list that
// replaces the one shown, or null when the answer holds none. `posted`: the message is cleared, the
// status read again and the change published; any other outcome keeps the message.
export function afterPost(doc) {
  return { remarks: Array.isArray(doc?.remarks) ? doc.remarks : null, posted: doc?.outcome === "posted" };
}

// The presses that change a remark, run one at a time in the order pressed, so a press made while
// another is saved waits instead of being dropped. A task answers why it failed, or null; one that
// throws failed with its message, and the next still runs.
// - push(task, key): the task's answer, once it ran and is no longer counted. `key`, the pull
//   request the press was made on.
// - size: the presses running or waiting.
// - failureOf(key): the first failure of that pull request's presses since a press last found the
//   queue empty, or null. A later press that saves must not hide it, and another pull request's
//   presses in the same run neither hide it nor take it over.
export function pressQueue() {
  let tail = Promise.resolve();
  let size = 0;
  const failures = new Map();
  return {
    get size() { return size; },
    failureOf: (key) => failures.get(key) ?? null,
    push(task, key) {
      if (size === 0) failures.clear();
      size += 1;
      tail = tail.then(() => task()).then((why) => why || null, (e) => String(e?.message ?? e)).then((why) => {
        size -= 1;
        if (why && !failures.has(key)) failures.set(key, why);
        return why;
      });
      return tail;
    },
  };
}

// What a decision that is through puts back as the tab's save error, or null to leave it: the
// failure kept for its pull request `key` (pressQueue failureOf), once no press waits, and only
// while `shown`, the pull request the page shows, is still that one.
export function failureToShow({ waiting, failure, key, shown }) {
  return waiting === 0 && failure && key === shown ? failure : null;
}
