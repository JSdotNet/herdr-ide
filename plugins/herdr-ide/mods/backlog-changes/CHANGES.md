# backlog-changes

Derived from the `git-diff` mod of [Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools)
by Stefano Ginella, at commit `a611f0b01798670ec7ae0c05a61400e00b854ce9`
(`packages/git-diff/mods/git-diff/`), under the Apache License 2.0. `LICENSE` and `NOTICE`
here are that project's, unchanged. The files below are modified or new; every other file is the
original.

## Changes

| File | Change |
| --- | --- |
| `mod.json` | Titled "Changes"; the palette's wrap command is `backlog-changes.wrap`. |
| `main.js` | The pane follows the menu's selected session (`backlog.selectedSession`), else the focused tab's agent, keeping the one shown while neither names another: the git top level of the folder that session works in now — its transcript's latest main-thread `cwd` (`/d/x` read as `D:/x`), else its `~/.claude/sessions/<pid>.json` `cwd`, else its pane's or terminal row's — and its `origin`'s repository, looked at again every 15 seconds; with neither it says to pick a session or focus a Claude tab. A two-way switch under the header shows **Uncommitted · N** (upstream's `work` source) or **Branch · N** (upstream's `branch` source from the merge base), the base being `origin/<the pull request's base>` (`gh pr view`, asked at most every 5 minutes), else the plan branch it was started from, else `origin/HEAD`, else `origin/main`; the committed part shows by default when nothing is uncommitted, and is left out on the base branch or a detached HEAD. A plan session (its tab titled `<tag>:execute-plan`, or `execute-plan +<tag>` in its launch argv) adds **Plan · N**: `origin/plan/<slug>` — the `integrationBranch` pattern of the checkout's `.devbook/backlog-tools.json` when it sets one — against `origin/HEAD`, else `origin/main`, from the merge base, as upstream's `branch` source; it shows by default when nothing is uncommitted, and is left out until that branch is on origin. A project manager (`backlog.agent=project-manager`) shows no diff: the pane says *A project manager changes no files*. In the working tree, a click on a line opens the note editor (`change-note.js`); a commit or branch range keeps upstream's clipboard review notes; the session's notes, read from the mod's own file every 2 seconds, list under the diff with **Send to session** (`hc send`), *Sent* or *Resolved*, and the footer's count. Its `mods/git-diff/` name says `backlog-changes`. |
| `file-picker.js`, `review.js`, `review.test.mjs` | Every `git-diff.` shared or stored key, and the test's path, says `backlog-changes`. |
| `changes.js` | New: the selected session, and the followed one (`followedAddress`, a copy of `backlog-session`'s); the session's folder (`normalisePath`, `worktreeOf`, `latestCwd`, `sessionCwd`); the base, the branch part and the parts with their counts (`baseRefOf`, `branchSource`, `countStatus`, `partsOf`); a plan or a project manager (`isManager`, a copy of `backlog-projects`', `planSlugOf`, `roleOf`, `MANAGER_NOTE`) and a plan's part (`planBranchOf`, `planBaseOf`, `planSource`); the repository from a remote and the lines a click can note. |
| `plan-session.js` | New: which session runs a plan, and the plan's tag. A copy of `backlog-projects`'. |
| `change-note.js` | New: the note editor overlay; Save note runs `change-notes.mjs add`. |
| `change-notes.js` | New: what a note may hold — on a line here, or on a devbook chapter from `backlog-devbook`, which carries a copy — the changes its list takes, which notes of each kind a session has, and the one line Send to session types with the two commands in it. |
| `change-notes.mjs` | New: the script that adds, reads, marks sent and resolves a note in `<app home>/backlog/change-notes.json`, for this tab and the Devbook tab. |
| `remarks-store.mjs` | New: the pr-walkthrough skill's, copied unchanged (`tests/shared-copies.test.mjs`): the lock, the re-read and the rename the notes are written with. |
| `changes.test.mjs`, `change-notes.test.mjs` | New: hold `changes.js`, and `change-notes.js` with its script (`node --test`). |
| `main.js`, `change-note.js`, `notes.js`, `file-picker.js` | Restyled in Backlog's look from `backlog-theme.js` (`../../theme/`), a copy of which is new here: colours come from its `palette()` whatever herdr theme is picked; additions and deletions are Backlog's success and error inks on their tints instead of the terminal's ANSI green and red at 25 % opacity; the diff is in Fira Code instead of the terminal's font, the rest in Inter instead of the system UI font, as the design's Changes artboard draws it. Syntax colours other than green and red stay the terminal's. |
| `changes.js`, `main.js`, `tool-tabs.js`, `changes.test.mjs` | A question picked in Notifications with no live terminal (`backlog.selectedSession` `from: "notifications"`, `terminal: null`) is followed as nothing, not the focused agent (`followedAddress`). The pane tells the Tool panes header whether it has content for the session it follows — files uncommitted or on the branch (`hasContent`) — in `backlog.toolContent`, through `tool-tabs.js`, new here: `backlog-area`'s, byte for byte (`tests/shared-copies.test.mjs`). |
| `changes.js`, `main.js`, `tool-tabs.js` | On a pull request's page (`backlog.selectedSession` `from: "review"`) the pane follows no session: it shows `refs/backlog/reviews/<n>` against `refs/backlog/review-bases/<n>` in the clone `backlog-reviews` fetched them into (`backlog.reviewChanges`, `reviewOf`, `reviewShown`), as upstream's `branch` source titled `#<n>`, else says it is fetching, that the repository has to be cloned, or why the fetch failed; it reports content under the page's key `r:<owner/name>#<n>`. |
| `main.js`, `stack.js`, `stack.test.mjs`, `pull-request.svg` | The look of Claude Desktop's Changes view, in place of upstream's one file at a time: every file's diff in one list under a bar that names the file at its top, folded or not, with *N unmodified lines* for upstream's `@@` rows; the files as a tree and the branch's commits at the right; upstream's review bar and the rarer buttons behind **⋯**; no *Auto* layout. `stack.js`, new, holds what is decided about it. Code is 12 px in the first installed monospaced face, not at the terminals' size. |
| `plan-base.js`, `plan-base.test.mjs` | New: the plan's integration branch a branch was started from, from git alone. `backlog-session` carries a copy (`tests/shared-copies.test.mjs`). |
| `checkout.js`, `checkout.test.mjs`, `code.js` | Moved out of `main.js`, which may only shrink (ADR 0003): a checkout read with git, gh and Claude's files, and how a row of a diff is drawn. |
| `syntax.js` | Markdown's headings, list markers and inline code are coloured. |

## Not changed

- Commit history, stage, unstage and revert are upstream's; stage and expand still run `sh`,
  which `install-herdr.ps1` requires on PATH.
- A remote session (herdr's `on`) is not followed: the pane runs git on this computer.
- `review.test.mjs` "stage and unstage just one hunk … mode changes" fails on Windows, as it does
  on the original; 8 of its 9 tests pass.
