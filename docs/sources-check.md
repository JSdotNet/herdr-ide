# Sources check: the herdr IDE with every source and skill setting on and off

Run on 2026-12-28 on Windows 11, with herdr-app 0.1.21, hc 0.1.23, herdr-ide from `plan/herdr-sources` at
`506c25c` with the two fixes below, and Backlog at its own `plan/herdr-sources`, `abe45d44f`.

**Every check was performed. Two of them failed first and pass after a small fix in this change.** What
was seen only in part is said with the check.

| Check | Result |
| --- | --- |
| 1. All on, no `sources.json` | **Pass** |
| 2. All off through the Sources tab, without a restart | **Pass** |
| 3. Restart with all off | **Pass after a fix**: the menu's bell showed for a moment |
| 4. Each kind off alone | **Pass** for the panes; the texts of Entries and Sessions had nothing to show |
| 5. All on again | **Pass** |
| 6. A machine without Backlog | **Pass after a fix**: Backlog was found after 82 seconds, not within a minute |
| 7. `herdr-ide` alone | **Pass** |
| 8. The skill settings, and the four Backlog skills without the app | **Pass**, the running manager by a stand-in |
| 9. Both test suites, no contract check skipped | **One known failure** in `plugins/herdr-ide`; no contract check skipped |
| The person's `settings.json` and `layout-settings.json` | Unchanged |

The window ran on a scratch `HERDR_APP_HOME` with an `HC_SESSION` of its own. Its sessions ran in this
worktree. Notifications, the Dispatch switch and the requests of the person's Backlog were not touched.

## The two fixes

- **The menu's bell at the start** (`backlog-area`). Until `sources.json` was read, every kind counted as
  on, so the menu drew its bell in the first frame and then took it away. It now draws the bell only once
  the file is read (`SourceChoices.shows`).
- **Backlog found late** (`backlog-area`). The window looked once a minute, but left a look out when the
  Sources tab had just looked. Finding Backlog could so take almost two minutes. It now looks every 20
  seconds, which makes it 40 at most.

Each has a test in `tests/source-choices.test.mjs` that failed before its fix. herdr-ide is now 0.90.1.

## 1. All on

![The window with every source on](sources-check/1-all-on.png)

The picture of the merged code and that of 0.89.0 (`4187d41`, the commit before step 2 of the plan) were
taken at the same size. **They are the same in every pixel.** This was before the two fixes; after them the
window with all on has the same parts ([check 5](#5-all-on-again)).

## 2. All off, without a restart

![All off, with a plan session](sources-check/2-all-off-plan.png)

The bell in the top bar and in the menu, and the Queue with its rail, went as each kind was set to Off. No
pane showed an error or an empty frame.

| Part | Seen with all off |
| --- | --- |
| New session, Chat | two sessions started; a second message was answered in the chat |
| Projects | the session under its repository with its pull request mark; a plan with 1 of 2 done |
| Plan tab | two waves, one entry done and one queued |
| Quotas, Stop all | a budget showed its use; Stop all was kept in the scratch home and released |
| Changes | the worktree's files and a diff |
| Devbook | chapters, a record, and a note that was saved, sent, answered and resolved |
| Delivery, Artifacts, Evidence | each showed its content |
| Reviews | read without an error, but empty: no team member's pull request waits, so no page was opened |

![Devbook, Artifacts, Delivery and Evidence with all off](sources-check/2-tool-tabs.png)

The run, the plan file, the artifact and the test result shown here are made-up ones placed for this
check. The artifact was never published.

## 3. Restart with all off

![The first frame before the fix, and after it](sources-check/3-first-frame.png)

The window was shot about nine times a second from its first frame. Above is the first frame before the
fix, with the bell in the menu; below it the first frame after the fix. In no later frame did a hidden
part show.

## 4. Each kind off alone

| Off | What went away | As the README's table |
| --- | --- | --- |
| [Questions](sources-check/4-questions-off.jpg) | the bell in the top bar and in the menu | yes |
| [Entries](sources-check/4-entries-off.jpg) | no pane | yes |
| [Queue](sources-check/4-queue-off.jpg) | the Queue and its rail | yes |
| [Sessions](sources-check/4-sessions-off.jpg) | no pane | yes |

Not seen: the question card in a chat, entry titles in the Queue and Backlog's session titles. The queue
was empty and no session of the window was known to Backlog.

## 5. All on again

![All on again, Shaping still off](sources-check/5-all-on-again.jpg)

Before check 2, Shaping was turned off in the Layout tab. After all four kinds were set to Backlog again,
the bell and the Queue were back where they were and Shaping was still off.

## 6. A machine without Backlog

`localAppData()` in the scratch home's nine copies pointed at an empty folder, and the window ran with
`LOCALAPPDATA` set to the same one.

![No Backlog: every kind off and not chosen](sources-check/6-no-backlog.jpg)

- **First picture:** every kind off, no Orchestrator, tend-brain or Goal tracker row, the project manager on
  `herdr-ide:project-manager`, and no word about a grant. The Sources tab says Backlog was not found.
- **Queue set to Backlog:** only the Queue came, with its own message about the grant, and `queue` stood
  alone in `sources.json` ([picture](sources-check/6-queue-chosen.jpg)).
- **Backlog set up later:** Entries was set to Off, and then `Backlog/settings.json` with `{}` was put in the
  folder. After the fix the top bar's bell came within 2 seconds, and the menu's bell with the tend-brain and
  Goal tracker rows within 27. Entries stayed off
  ([picture](sources-check/6-backlog-found.png)).

## 7. herdr-ide alone

![The head row of a repository, with only herdr-ide installed](sources-check/7-herdr-ide-alone.png)

The window had the account of a scratch Claude folder and no Backlog, `settings.json` or `sources.json`.
The Agents show Assistant alone, and the head row offers the project manager. herdr reported no mod error.
Start on the head row opened a tab whose command ends with
`'/loop /herdr-ide:project-manager JSdotNet/herdr-ide'`. The scratch folder is not signed in, so Claude
stopped at its first screen and the command is the evidence.

The scratch Claude folder got `herdr-ide@jsdotnet-herdr` 0.90.0 from this checkout as its marketplace, and
no other plugin. Its installed copy holds `pr-review`, `pr-walkthrough` and `project-manager`.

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

## 8. The skill settings

![Three jobs set to the test skill](sources-check/8-skills-set.jpg)

The test skill `harmless-check` was in the scratch Claude folder, and the window saw the person's Backlog.

| Step | Seen |
| --- | --- |
| Project manager set to `nowhere:missing` | *The skill nowhere:missing was not found under the account Scratch, or its plugin is turned off there.* ([picture](sources-check/8-not-installed.jpg)) |
| Reset | `backlog-herdr:project-manager` again, and the choice left the file |
| Start with the test skill: Orchestrator | the tab runs `/loop /harmless-check` |
| Start: Tidy the inbox | the tab runs `/loop /harmless-check` |
| Start: Project manager | the tab runs `/loop /harmless-check JSdotNet/herdr-ide` |
| Off, or another name, while one runs | the Orchestrator and Project manager rows stay, with Stop ([picture](sources-check/8-off-while-running.png)) |
| Stop with the job Off | the Orchestrator's row is gone. The project manager's Stop asked to close the space, because its tab was the last one; that was not confirmed |

For the two steps with a running agent, two signed-in test sessions of this check were given the labels
herdr puts on a started agent. A Claude that is not signed in never reports, and herdr then rightly reads
the project manager as stopped. So a manager started by the row itself and then set to Off was not seen.

### The four Backlog skills without the app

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

`BACKLOG_SOURCE` was set to the Backlog checkout. Run again after the fixes.

| Suite | Tests | Pass | Fail | Skipped | To do |
| --- | --- | --- | --- | --- | --- |
| This repository | 2430 | 2421 | 1 | 8 | 0 |
| `plugins/backlog-herdr` in Backlog | 377 | 376 | 0 | 0 | 1 |

- **The contract checks:** all 11 in `tests/backlog-contract.test.mjs` ran and passed. The eight skipped tests
  are others: two need zsh, two need TypeScript, one is too long for a Windows command line, and three compare
  with a status line script that is not there or counts its day differently.
- **The failure:** *record, status and forget keep and drop the session's record beside the walkthrough*
  (`mods/backlog-reviews/review-session.test.mjs`). It reads the real home folder, where the plugin is
  installed. It is known to fail on this machine on `main` too, and to pass in CI.

## Found beside the checks

- **A tool tab can stay away after a restart.** What each tool pane last reported outlives the window. When the
  same session is still there after a restart, the header trusts that old report and does not start the pane.
  Content that came meanwhile, such as new evidence, then shows no tab until another session is picked. The
  code (`warmTab` in `mods/backlog-area/tool-tabs.js`) is the same as before this plan, so it is left for
  a change of its own. Fixed since, in herdr-ide 0.90.2.
- **Leftover Backlog web harnesses can stop herdr.** The first tries, on 27 and 28 December, got no window: no
  new herdr core started within its 15 seconds. The machine had 103,051 named pipes, nearly all left open by
  copies of `Backlog.Desktop.WebHarness`. After three of them were ended, on the person's word, 2,192 pipes
  were left and a core started in 0.11 seconds. The leak is in `JSdotNet/Backlog`.

## The person's herdr

| File in `~/.config/herdr-app` | Before | After |
| --- | --- | --- |
| `settings.json` (SHA-256) | `30953ecd…e8bac5` | `30953ecd…e8bac5` |
| `backlog/layout-settings.json` | does not exist | does not exist |

Every window, core and terminal this check started has been ended.
