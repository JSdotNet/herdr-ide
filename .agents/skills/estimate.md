---
name: estimate
description: "Estimate units of work in story points off the 1/2/3/5/8/13/21 scale, sized against this repository's own reference examples. Use when: estimating, story points, sizing work, 'how big is this', giving a plan entry, an issue, or a change proposal's tasks their effort, or a caller needs points it can divide by a measured pace."
goal: "Return a story-point estimate off the 1/2/3/5/8/13/21 scale for each unit of work, sized against this repository's reference examples rather than in isolation, and name the reference each estimate was compared with."
---

# Estimate Work

Size each unit against finished work, never on its own.

Points size work — the amount, the uncertainty, the number of places touched — never time. A
caller divides them by a pace it measures, which only works while a 3 means the same thing in
every plan.

## Reference

The rows are merged JSdotNet/Backlog pull requests that changed only the herdr plugins, from before
those moved here. Calibrating replaces them with work landed in this repository.

| Points | Reference | Why it is this size |
| --- | --- | --- |
| 1 | [#2698](https://github.com/JSdotNet/Backlog/pull/2698) Only the picked plan card looks selected | One rule in one mod file, no test changed |
| 2 | [#2411](https://github.com/JSdotNet/Backlog/pull/2411) Label New session terminals that herdr wraps in pwsh | One module and its test, one known fix |
| 3 | [#2645](https://github.com/JSdotNet/Backlog/pull/2645) Collapse an empty Shaping section to its header | One behaviour across a mod, its test, the layout and the README |
| 5 | [#2428](https://github.com/JSdotNet/Backlog/pull/2428) Show and switch the permission mode in the chat bar | A new control that both reads the terminal screen and drives it |
| 8 | [#2256](https://github.com/JSdotNet/Backlog/pull/2256) Add the Projects menu mod | A new mod with its manifest, layout entry, lock entry and tests |
| 13 | [#2496](https://github.com/JSdotNet/Backlog/pull/2496) Draw the C4 views in the Devbook tab | A new model reader and drawing surface at three levels |
| 21 | [#2255](https://github.com/JSdotNet/Backlog/pull/2255) Add Backlog's header and question card to the chat mod | A whole third-party mod taken in and extended, about 3,800 lines |

## Compare

1. Read the unit as it is written — its instructions, its scope, its criteria. Do not size
   what it might grow into.
2. Find the one reference closest in kind and reach. Size up when the unit touches more places
   or carries an unknown the reference did not; down when it touches fewer.
3. Stay on the scale. Never 4, never 40. Past 21, say the unit should be split and name the
   seams rather than returning a number.
4. When two units in one call look alike, give them the same value; when one clearly exceeds
   the other, they differ. The table decides, not the order they were asked in.

## Calibrate

When a finished unit's actual size clearly differs from its estimate — reviewers call a 3 an
8 — replace the row it was compared with by finished work that really is that size. Keep one
row per value, all of it landed work. Drift in the table is drift in every pace computed
from it.

## Return

Per unit: the points, the reference row it was compared with, and a one-line reason naming
what made it larger or smaller. A unit too vague to size is returned unsized with what is
missing, never guessed.
