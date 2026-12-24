// A chapter of the session's worktree against the copy where the worktree left the default branch:
// the headings it added or renamed, which the Requirement view's session dot reads, and the merge-base
// text the change lines (./change-lines.js) compare with. No herdr import, so node --test reads it.

import { changedHeadings } from "./session-list.js";

const lf = (text) => String(text).replace(/\r\n/g, "\n");

// Judged from the worktree alone — not from what This session lists, which a plan session reads
// from its pushed branches and which is empty while it reloads. `markdown` is the worktree's text;
// `base` the commit where the worktree left the default branch, null when there is none; `shown`
// the chapter's text there (at its old path when renamed), null when it is not there. Answers
// { headings, base }: the headings the worktree added or renamed and the merge-base text — empty and
// undefined when there is no merge base or the text is unchanged.
export function defaultCopy({ markdown, base = null, shown = null } = {}) {
  if (!base || (shown !== null && shown !== undefined && lf(shown) === lf(markdown ?? ""))) return { headings: [], base: undefined };
  const copy = shown ?? null;
  return { headings: changedHeadings(copy, markdown), base: copy };
}
