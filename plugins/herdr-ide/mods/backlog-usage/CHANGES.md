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
| `collect.mjs` | A project's folder folds into its repository by two more rules after the Claude Code and herdr worktree folds: a live worktree's `.git` file (`gitdir: <repo>/.git/worktrees/<name>`, read once per folder) names its repository, and a folder at a fixed place under a `worktrees` folder — `<pre>/worktrees/<host>/<Repo>/<name>[/tail]` (Claude Desktop's `D:/worktrees/claude/<Repo>/<name>`), or `<pre>/worktrees/<Repo>/<name>` — folds into the one known checkout named `<Repo>` (a known folder holding a `.git`, or a repository a `.git` file named), the tail below `<name>` kept, by its path alone, so a deleted worktree folds too. No other segment is ever a candidate, and a folder with no `.git` never matches, so a home folder, `D:/Repos` or a folder named `claude` draws nothing in; a worktree whose `<Repo>` matches no checkout stays its own row (`projectMapper`). A dev container's folder is never looked up on the host's disk. On the test machine the 7-day Projects list went from 159 rows, 153 of them Claude Desktop worktrees, to 12. The script runs only when started, not when a test imports it, and exports what the tests read. |
| `collect.mjs` | Each Claude account's latest weekly refusal of the last 28 days is read from its transcripts (`error` "rate_limit", `quotaLimits.rateLimitType` `seven_day`, or `seven_day_overage_included` for Fable's week; the five-hour limit is no week's): `limits.accounts` has an entry for every account the settings name, with or without a statusline file, carrying `refusal` and `source` (the file its reading is looked for in), and `limits.claudeAccount` is the Default account's the same way. `limits.claude` and each entry's `week` are as before; the `--limits` step carries no `refusal`. |
| `reduce.js` | Each account in `accounts` carries what its week is known by: `at`, `week`, `refusal`, `source`, this machine's over another's. |
| `limits.js` | `accountWords` says an account's week as its row does: the reading, else a weekly refusal whose reset is ahead ("Weekly limit hit …, resets …", Fable's named as such), else why there is nothing; `accountsHeadline` is the headline when Claude's own week has no reading; `pastWhen` says a moment gone. |
| `main.js` | A row per Claude account under the verdict (the chosen account's alone), from `accountWords`; without a reading of Claude's own week the headline names the accounts and points to their rows instead of "No weekly limit reading yet."; with other accounts Claude's ruler is "Claude week, Default". The snapshot is version 7. |
| `fit.js`, `main.js` | New `fit.js`: the range toolbar's line fits the dialog at any width, hovered or not (`toolbarFit`): the tabs, the tokens and the dollars always show, and what doesn't fit gives way in order — the machines away, the split, the change, then the hovered name is cut. Before, the split always showed at the dialog's 1280 px, the account tabs were not counted, and a hovered project's name pushed the dollars off the dialog. |
| `main.js` | The chart's hover reading and a ruler segment's chip are kept inside their box on every side, and a column title's hovered words are cut where the column ends. |
| `statusline.mjs` | New: a statusline command that writes Claude Code's `rate_limits` into `${CLAUDE_CONFIG_DIR:-~/.claude}/statusline/.usage-cache.json` (written to a temporary file and renamed; only when a window is there; a reading is never removed), and runs the command given after `--` with the same input, printing its output and passing its stderr through (on Windows through cmd.exe, every word quoted and its metacharacters escaped); a failed write leaves no temporary file. Nothing installs it: wire it in an account's `settings.json` as `"statusLine": { "type": "command", "command": "node <herdr app home>/mods/backlog-usage/statusline.mjs -- <the command there before>" }`. |
| `projects.test.mjs`, `refusals.test.mjs`, `accounts.test.mjs`, `fit.test.mjs`, `statusline.test.mjs` | New: prove the changes above (`node --test`). |
| `reduce.test.mjs` | The accounts tests expect each account's `at`, `week`, `refusal` and `source`. |
| `collect.test.mjs` | An empty home's document expects `limits.claudeAccount`, the Default account's entry naming the file its reading is looked for in. |

## Not changed

- A percentage of Claude's limit still comes only from an account's
  `statusline/.usage-cache.json`. Upstream, the author's own statusline wrote it; here
  `statusline.mjs` writes it once wired by hand, and nothing else does. Without it the top bar
  reads *—*, and the dialog says, per account, the weekly limit its transcripts say it hit, or why
  there is no reading.
- Codex's limit is still read with `sh`, which `install-herdr.ps1` requires on PATH.
- `collect.test.mjs` still fakes `docker` with a `#!` script, which Windows cannot run, so 10 of
  its 67 tests fail on Windows after these changes (11 on the original); they are tests of the
  fixture, not of the mod, and upstream runs them on macOS.
