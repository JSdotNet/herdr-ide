# Sources check: the herdr IDE with every source and skill setting on and off

Run on 2026-12-27 on Windows 11, with herdr-app 0.1.21, hc 0.1.23, herdr-ide 0.90.0 from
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

What was measured on the machine:

- It has 12,265 named pipes, of which 11,971 are named `LOCAL\dotnet_<id>`. Listing them all takes about
  100 seconds.
- The installed Backlog app holds about 362,000 handles, and a Backlog web harness from another worktree
  74,000. A second web harness holds 12,000.
- While the stuck core ran, starting a `node` process took about 770 ms; after it was ended, 150 ms.

The likely cause is that a starting core lists all named pipes, and that Backlog leaks them. Neither was
proved: the core's source was not read, and the owner of the pipes was not looked up. The herdr IDE
itself plays no part, since the core fails before any mod loads.

Three ways round it were not taken:

- Restarting the Backlog app, because this check must not close it.
- The person's own core, because their sessions run there.
- The cores other sessions left running, because each still holds a terminal of theirs.

**To finish the check:** restart the Backlog app and end the leftover web harnesses, see that
`hc server start` with a fresh `HC_SESSION` answers, and run checks 1 to 8 again.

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
