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
| `main.js` | The pane follows the menu's selected session (`backlog.selectedSession`): its folder's git top level and its `origin`'s repository, retried while herdr has no folder for it yet; nothing selected says to pick a session. In the working tree, a click on a line opens the note editor (`change-note.js`); a commit range keeps upstream's clipboard review notes; the notes saved for the session list under the diff with **Send to session** (`hc send`) and the footer's count. Its `mods/git-diff/` name says `backlog-changes`. |
| `file-picker.js`, `review.js`, `review.test.mjs` | Every `git-diff.` shared or stored key, and the test's path, says `backlog-changes`. |
| `changes.js` | New: the selected session, the repository from a remote, the lines a click can note, the route's request, the pane's note list and the one line Send to session types. |
| `change-note.js` | New: the note editor overlay; Save note posts to `/change-notes`. |
| `notes-client.js` | New: `postNote`, over `backlog.js`'s token and 401 retry. |
| `backlog.js` | New: `mods/backlog-queue/backlog.js`, copied unchanged (`tests/shared-copies.test.mjs`). |
| `changes.test.mjs` | New: holds `changes.js` (`node --test changes.test.mjs`). |

## Not changed

- Commit history, stage, unstage and revert are upstream's; stage and expand still run `sh`,
  which `install-herdr.ps1` requires on PATH.
- A remote session (herdr's `on`) is not followed: the pane runs git on this computer.
- `review.test.mjs` "stage and unstage just one hunk … mode changes" fails on Windows, as it does
  on the original; 8 of its 9 tests pass.
