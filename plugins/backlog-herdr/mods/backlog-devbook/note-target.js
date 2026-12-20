// Where a note on a selection lands on the default branch. The tab reads a chapter from the
// session's worktree, but devbook_post_note files the note against the default branch: a chapter
// new on the branch, renamed on it, or a section whose heading the default branch does not have,
// would get an address there that does not exist. noteTarget moves such a note to the nearest
// heading the default branch has, else to the chapter, and says so in the note box before Post
// note. No herdr import, so node --test reads it.

import { noteAddress, sectionHeadings, sectionIndexAt } from "./devbook.js";
import { changedHeadings } from "./session-list.js";

const lf = (text) => String(text).replace(/\r\n/g, "\n");

// A chapter of the worktree against the default branch, judged from the worktree alone — not from
// what This session lists, which a plan session reads from its pushed branches and which is empty
// while it reloads. `markdown` is the worktree's text at `path`; `base` the commit where the
// worktree left the default branch, null when there is none; `shown` the chapter's text there at
// `was` (its old path when renamed), null when it is not there. Answers { headings, base,
// onDefault }: the headings the worktree added or renamed, the merge-base text, and noteTarget's
// `onDefault` — all empty or undefined when there is no merge base or the text is unchanged.
export function defaultCopy({ path, markdown, was = path, base = null, shown = null } = {}) {
  const unchecked = { headings: [], base: undefined, onDefault: undefined };
  if (!base || (shown !== null && shown !== undefined && lf(shown) === lf(markdown ?? ""))) return unchecked;
  const copy = shown ?? null;
  return { headings: changedHeadings(copy, markdown), base: copy, onDefault: { path: was || path, markdown: copy } };
}

// `path` and `markdown` are the worktree's; `range` the selection's range in the whole file, or
// null. `onDefault` is the chapter as the default branch has it, from where the branch left it:
// undefined when that was not checked (the chapter unchanged, or read from the default branch), else
// { path, markdown } — its path there (a renamed chapter's old one) and its text, null when the
// chapter is not there. Answers { address, warning }: warning null when the note lands where the
// selection is.
export function noteTarget({ path, markdown, range, onDefault }) {
  if (onDefault === undefined || onDefault === null) return { address: noteAddress(path, markdown, range), warning: null };
  const chapter = onDefault.path || path;
  if (onDefault.markdown === null || onDefault.markdown === undefined) {
    // A renamed chapter is on the default branch at its old path, though its copy there was not read.
    const warning = chapter !== path
      ? `This chapter is renamed on this branch and its default-branch copy could not be read: the note goes to ${chapter} as a whole.`
      : "This chapter is new on this branch and not on the default branch yet: the note goes to the chapter as a whole.";
    return { address: chapter, warning };
  }
  const renamed = chapter !== path ? `This chapter is renamed on this branch: the note goes to ${chapter}, its path on the default branch.` : null;
  const headings = sectionHeadings(markdown);
  const index = range ? sectionIndexAt(headings, range.start) : -1;
  if (index < 0) return { address: chapter, warning: renamed };
  const section = headings[index];
  const known = new Set(sectionHeadings(onDefault.markdown).map((h) => h.slug));
  if (known.has(section.slug)) return { address: `${chapter}#${section.slug}`, warning: renamed };
  // The enclosing headings, nearest first: a new subsection's note goes to the section holding it.
  let level = section.level;
  let target = null;
  for (let i = index - 1; i >= 0 && level > 1 && !target; i--) {
    if (headings[i].level >= level) continue;
    level = headings[i].level;
    if (known.has(headings[i].slug)) target = headings[i];
  }
  const missing = `“${section.text}” is not on the default branch yet`;
  const warning = target ? `${missing}: the note goes to “${target.text}”.` : `${missing}: the note goes to the chapter as a whole.`;
  return {
    address: target ? `${chapter}#${target.slug}` : chapter,
    warning: renamed ? `${renamed} ${warning}` : warning,
  };
}
