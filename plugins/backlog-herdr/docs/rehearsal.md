# herdr rehearsal

What herdr and the mods Backlog pins do on this Windows machine, measured against herdr-app
0.1.18 and hc (herdr-core) 0.1.23 on Windows 11.

## Gallery mods on Windows

Measured on 2026-12-03 with the gallery mods `mods.lock.json` pinned before this change, each
copied into `~/.config/herdr-app/mods/` the way `install-herdr.ps1` steps 2 and 3 copy them,
checked with `herdr-app check`, and opened in the Backlog layout (`layout.switch backlog`).

| Mod | Pinned at | `herdr-app check` | On Windows | Outcome |
| --- | --- | --- | --- | --- |
| Herdr Zoo `claude-chat` | `b5f79d4` | passed | Opens in the Session area's Chat view and shows *Starting Claude…* for a `claude` tab; nothing further could be exercised (below) | Kept as pinned |
| Power Tools `git-diff` | `a611f0b` | passed | Works once `sh` is on PATH: shows a working tree's diff, file list and hunks | Kept as pinned |
| Power Tools `agent-usage` | `a611f0b` | passed | Misbehaves: every project lands in "Other folders", every worktree is a project of its own | Copied and fixed as `backlog-usage` |

### Agent Usage: every project in "Other folders"

The dialog (`mod.open agent-usage`) collected 14 GB of transcripts in 62 s the first time and
25 s after, and drew the week's tokens and costs correctly, but:

- **Projects showed one row, "Other folders", at 100 %.** `reduce.js` calls a folder the home
  folder when it has two parts or fewer (`/Users/you`), split on `/`. A Windows path has
  backslashes, so `D:\Repos\Backlog` is one part, and every project joined "Other folders".
- **Worktrees were not folded into their project.** `collect.mjs` folds
  `<repo>/.claude/worktrees/<name>` and herdr's worktree folder with patterns on `/`. Of 1,178
  projects in the collector's answer, 1,116 were Claude Code worktrees under `\.claude\worktrees\`.
- **The machine was called "This Mac".**
- **Windows' Temp folders were projects**, where `/tmp` and `/var/folders` join "Other folders".

`backlog-usage` (in [`../mods/backlog-usage/`](../mods/backlog-usage/), its `CHANGES.md` the
list) writes project folders with forward slashes, knows the Windows home and Temp folders, and
says "This computer". With it the same transcripts give 65 projects, none a worktree, Backlog
first at 43 % of the week. The top bar still reads *No reading yet*: Claude's limit comes only
from `~/.claude/statusline/.usage-cache.json`, a file the upstream author's own statusline
writes and this machine does not have. That is no Windows fault and is left as it is.

### Git Diff: needs `sh`, and needs the Git panel to ask

- Every read goes through `sh -c` (with `awk`, `printf` and `pwd -P`), as does the probe that
  finds the checkout. With Git for Windows' `usr\bin` on PATH, which `install-herdr.ps1`
  requires and this machine still lacks, the diff, the file list and the hunks showed for this
  worktree, with *Stage hunk* offered (not clicked: no action was driven, the pane takes no
  command from outside); without it the pane stays empty. herdr-app takes PATH when it
  starts, so it must be started after PATH is fixed.
- **In the Backlog layout the pane never shows a diff, on any platform.** It shows what the
  Power Tools Git panel asks for in shared state `git-diff.open`, for the tab the pane was given
  as props `{ tab }`. The layout places it as a block with no props, and no Git panel, so it
  keeps saying *Click a file in the Git panel*. Driven the Git panel's way, split beside the
  terminal with `{ tab }`, it worked. This is the layout's gap, not Windows': plan entry 16
  (the Changes mod) replaces this pane.

### Chat: not exercised past its start

The `claude` CLI on this machine is not logged in (`claude auth status`: `loggedIn: false`), the
blocker plan entry 2's session rehearsal met too. A `claude` tab stopped at the project's MCP server
prompt, and the Chat view showed *Starting Claude…* and its *Show terminal* button. The mod's
own code has Windows branches for everything it shells out for — the process list through
`Get-CimInstance Win32_Process`, a fork through PowerShell, an image paste through .NET — so it
is kept as pinned. Whether its transcript view, question card and fork work here is still to be
seen once the CLI is logged in.
