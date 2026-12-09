# backlog-usage

Derived from the `agent-usage` mod of [Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools)
by Stefano Ginella, at commit `a611f0b01798670ec7ae0c05a61400e00b854ce9`
(`packages/agent-usage/mods/agent-usage/`), under the Apache License 2.0. `LICENSE` and `NOTICE`
here are that project's, unchanged. The files below are modified; every other file is the
original.

## Changes

| File | Change |
| --- | --- |
| `mod.json` | The palette entry opens `backlog-usage`. |
| `main.js`, `glance.js` | Every `mods/agent-usage/` path, the `mod.open` name and the shared key `agent-usage.limits` say `backlog-usage`. |
| `collect.mjs` | On Windows a project's folder is written with forward slashes (`slashes`), so a Claude Code worktree (`<repo>\.claude\worktrees\<name>`) and a herdr worktree fold into their project as they do on macOS. Before, each of 1,116 worktrees on the test machine was its own project. |
| `reduce.js` | `slashed` turns a Windows path read from an older history into forward slashes. `isHome` treats a drive root, `C:/Users` and `C:/Users/<you>` as the home folder; the old rule counted `D:/Repos/Backlog` as one, so every project joined "Other folders". Windows' Temp folders join "Other folders" like `/tmp`. |
| `main.js` | A pane's folder is matched to its project with forward slashes too; the local machine is called "This computer", not "This Mac". |
| `glance.js` | The statusline cache's age is read with BSD `stat` only on macOS: Linux and Git for Windows have GNU `stat`. |
| `windows.test.mjs` | New: proves the four changes above (`node --test windows.test.mjs`). |
| `main.js`, `glance.js`, `limits.js` | Restyled in Backlog's look from `backlog-theme.js` (`../../theme/`), a copy of which is new here: colours come from its `palette()` whatever herdr theme is picked; every figure is in Fira Code instead of Geist Mono or the terminal's font; the dialog's words are in Inter; a project's colour is one of Backlog's chart bands; the spare, tight and dry levels are Backlog's done green, needs-you amber and error ink instead of the terminal's ANSI green, yellow and red. |
| `collect.mjs`, `reduce.js`, `main.js` | The Claude accounts the Backlog agent settings name (`<herdr app home>/backlog/agent-settings.json`, `--app-home`) are collected too: each account's `projects/` beside `~/.claude`'s, its rows, sessions and biggest sessions carrying `account` (none for `~/.claude`'s), and its statusline reading under `limits.accounts`; `limits.claude` stays `~/.claude`'s. The dialog offers All accounts, Default and each account over its ranges once there is more than one; Codex's rows belong to no Claude account, so only All accounts shows them. |

## Not changed

- Claude's limit still comes only from `~/.claude/statusline/.usage-cache.json`, which the
  upstream author's own statusline writes; without it the top bar reads "No reading yet".
- Codex's limit is still read with `sh`, which `install-herdr.ps1` requires on PATH.
- `collect.test.mjs` still fakes `docker` with a `#!` script, which Windows cannot run, so 10 of
  its 67 tests fail on Windows after these changes (11 on the original); they are tests of the
  fixture, not of the mod, and upstream runs them on macOS.
