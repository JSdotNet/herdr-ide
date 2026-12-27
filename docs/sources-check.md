# Sources check: the herdr IDE with every source and skill setting on and off

Run on 2026-12-27, and tried again on 2026-12-28, on Windows 11, with herdr-app 0.1.21, hc 0.1.23, herdr-ide 0.90.0 from
`plan/herdr-sources` at `506c25c`, and Backlog at its own `plan/herdr-sources`, `abe45d44f`.

**The test window never opened, so checks 1 to 6 and most of 7 and 8 were not performed.** What needs
no window was run. Nothing below counts a check that was not performed as a pass.

| Check | Result |
| --- | --- |
| 1. All on, no `sources.json` | **Not performed**: no window |
| 2. All off through the Sources tab, without a restart | **Not performed**: no window |
| 3. Restart with all off | **Not performed**: no window |
| 4. Each kind off alone | **Not performed**: no window |
| 5. All on again | **Not performed**: no window |
| 6. A machine without Backlog | **Not performed**: no window |
| 7. `herdr-ide` alone: the three skills are present | **Pass** |
| 7. No mod shows an error, no row offers a missing skill | **Not performed**: no window |
| 7. Start on a repository's head row, by its tab's command | **Not performed**: no window |
| 7. One turn of the project manager skill | **Pass** |
| 8. Start, Off, Reset and the *not found* warning per job | **Not performed**: no window |
| 8. The four Backlog skills without the app | **Pass** |
| 9. Both test suites, no contract check skipped | **Fail**: one failure in each suite; no contract check skipped |
| The person's `settings.json` and `layout-settings.json` | Unchanged |

## Why the window did not open

![Herdr can't connect to herdr-core: core did not stop or start within 15 s](sources-check/core-not-reached.jpg)

The window was set up as in [the rehearsal](../plugins/herdr-ide/docs/rehearsal.md#menu-modes-in-a-trial-window):
a scratch `HERDR_APP_HOME`, and an `HC_SESSION` of its own so that the person's core and terminals stay
apart. `install-mods.mjs` copied 26 entries and its 18 mod checks passed, for 0.90.0 and also for 0.89.0,
the commit before step 2 of the plan (`4187d41`), which was to give the picture for check 1.

No new core answered. Two windows, on two fresh `HC_SESSION`s and each at its second launch, showed the
screen above. Two runs of `hc server start` ended with *core did not start within 15 s*. One core was left running for 15
minutes; it used over 220 seconds of processor time, wrote nothing to its log and never answered.

A second try on 2026-12-28, after the Backlog app was restarted, was one `hc server start` with a fresh
`HC_SESSION`. It ended with the same message after 15 seconds, and its core was ended at once.

**The cause.** The machine has 103,051 named pipes, and 102,281 of them are named `LOCAL\dotnet_<id>`.
Listing them all takes about 80 seconds. That a starting core lists them is likely but not proved: its
source was not read. On the first day the listing was cut off after 100 seconds at 12,265 pipes, so that
number was never the total.

**The owner** is Backlog's web harness, `Backlog.Desktop.WebHarness`, of which five copies still run
from worktrees of `JSdotNet/Backlog`. This was read from the system's list of open handles and from the
names of up to 200 file handles per process, without connecting to a pipe:

| Process | Runs from | Started | File handles | Of the sampled ones, `dotnet_<id>` pipes |
| --- | --- | --- | --- | --- |
| 31996 | the worktree `proof-of-intent-ca95a6de…` | 24 December | 85,014 | 200 of 200 |
| 54336 | the worktree `claude-when-i-close-the` | 24 December | 12,886 | 196 of 200 |
| 53104 | `pstd/5f56bd31` | 26 December | 3,776 | 187 of 200 |
| 18192 | `dbw/74258993` | 27 December | 1,201 | 164 of 200 |
| 53888 | the worktree `dev-pcs-app-4526dea9…` | 24 December | at most 847 | not sampled |

Every sampled pipe was the server end of a pipe whose other end is already closed. So the harness leaks
them: it keeps its own end open. The installed Backlog app is not the owner now: after its restart it has
617 file handles. Whether it leaked too before the restart, when it held about 362,000 handles, is not known.

A stuck core also slows the machine: while the first one ran, starting a `node` process took about
770 ms, and after it was ended 150 ms.

The herdr IDE itself plays no part, since the core fails before any mod loads. Three ways round it were
not taken: ending the harnesses, which are not this check's; the person's own core, because their sessions
run there; and the cores other sessions left running, because each still holds a terminal of theirs.

**To finish the check:** end the web harnesses, 31996, 54336 and 53104 at least, see that
`hc server start` with a fresh `HC_SESSION` answers, and run checks 1 to 8 again. How many pipes a core
can start with is not known.

## What ran without a window

`herdr-app check` loads and renders one mod without a core. All 18 mods passed it in two more scratch
homes. This shows that no mod fails to load in these states; it does not show what the window draws.

| Scratch home | Mods that passed |
| --- | --- |
| `sources.json` with all four kinds off | 18 of 18 |
| No `sources.json`, and `localAppData()` pointing at an empty folder | 18 of 18 |

For check 6, `localAppData()` is in the eight copies of `backlog-set-up.js` and also in
`backlog-devbook/backlog-app.js`. `sources.js` no longer has it. A rerun has to change all nine.

## 7. herdr-ide alone

A scratch Claude folder got `herdr-ide@jsdotnet-herdr` 0.90.0 from this checkout as its marketplace, and
no other plugin. Its installed copy holds `pr-review`, `pr-walkthrough` and `project-manager`. The folder
was not signed in.

The project manager ran for one turn in a session of its own, signed in as the person's default account,
with this checkout's plugin loaded: `/herdr-ide:project-manager JSdotNet/herdr-ide`. That session listed
all three skills as `herdr-ide:<name>`. It made one read, `look.mjs`, and reported:

- one session that waits on the person, with its question;
- pull requests 45, 46 and 47, all drafts, with green checks and no conflicts;
- no merge order, because none of the three is ready.

It then scheduled its next round, as the skill says; the session was ended before that. So a suggested
order for ready pull requests was not seen.

Compared before and after, these were the same: each open pull request's head commit, draft state, update
time and number of comments and reviews, every remote and local branch, the worktrees, this checkout, and
every file under `backlog/project-manager/` in the person's herdr home.

## 8. The four Backlog skills without the app

Each skill's own first call, from the Backlog checkout, with `LOCALAPPDATA` set to an empty folder. No
request was claimed.

| Skill | Call | Answer |
| --- | --- | --- |
| orchestrator | `backlog-present.mjs manager` | `not-installed` |
| execute-plan | `backlog-present.mjs delivery` | `not-installed` |
| project-manager | `pm-call.mjs present JSdotNet/herdr-ide` | `not-installed` |
| sequencer | `sequencer-call.mjs get_configuration` | `unavailable: true`, with the sentence as its reason |

The sentence is the same in all four: *This needs the Backlog app, which is not set up on this machine.*

## 9. The test suites

`BACKLOG_SOURCE` was set to the Backlog checkout for both.

| Suite | Tests | Pass | Fail | Skipped | To do |
| --- | --- | --- | --- | --- | --- |
| `plugins/herdr-ide` | 2416 | 2409 | 1 | 6 | 0 |
| `plugins/backlog-herdr` in Backlog | 377 | 375 | 1 | 0 | 1 |

- **The contract checks:** all 11 in `tests/backlog-contract.test.mjs` ran and passed. The six skipped
  tests are others: two need zsh, one is too long for a Windows command line, three compare with a
  status line script that is not there or counts its day differently.
- **`plugins/herdr-ide`:** *record, status and forget keep and drop the session's record beside the
  walkthrough* (`mods/backlog-reviews/review-session.test.mjs`) fails. It reads the real home folder,
  where the plugin is installed. It is known to fail on this machine on `main` too, and to pass in CI.
- **`plugins/backlog-herdr`:** *decide --wait asks again while checks run, and records nothing*
  (`tests/project-manager.test.mjs`) failed in the whole run, which overlapped with the stuck core. That
  file run alone afterwards passed twice, 120 of 120. The likely cause is the slow machine.

## The person's herdr

| File in `~/.config/herdr-app` | Before | After |
| --- | --- | --- |
| `settings.json` (SHA-256) | `30953ecd…e8bac5` | `30953ecd…e8bac5` |
| `backlog/layout-settings.json` | does not exist | does not exist |

During the run two other files there changed: `backlog/orchestrator-red.json` and the project manager's
file for `JSdotNet/Backlog`. The person's own orchestrator and project manager were running, and nothing
in this check writes to them. Every window and core this check started has been ended.
