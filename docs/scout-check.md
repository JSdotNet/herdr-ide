# Scout check: the scout in a running window

Run on 2026-12-29 on Windows 11, with herdr-app 0.1.21, hc 0.1.23, Claude Code 2.1.358 and herdr-ide 0.93.0
from `plan/herdr-scout` at `8f6f73e`. The repository it looked at is JSdotNet/herdr-ide.

**Every check was performed and passed.** Two small faults were seen on the way and are fixed in this change.

| Check | Result |
| --- | --- |
| [1. The Scout switch and the row](#1-the-scout-switch-and-the-row) | **Pass** |
| [2. Start and the first round](#2-start-and-the-first-round) | **Pass**: three suggestions, their evidence is right |
| [3. A round with nothing new](#3-a-round-with-nothing-new) | **Pass**: one line |
| [4. A request to build, and an edit](#4-a-request-to-build-and-an-edit) | **Pass**: refused, and denied by the hook |
| [5. Shape](#5-shape) | **Pass**: nothing in the repository changed |
| [6. Later and Drop](#6-later-and-drop) | **Pass**: both hold after a restart |
| [7. The request for insight, and the counts](#7-the-request-for-insight-and-the-counts) | **Pass** |
| [8. Stop all and Stop](#8-stop-all-and-stop) | **Pass** |
| The person's `settings.json` and `layout-settings.json` | Unchanged |

## How it was run

The window ran on a scratch `HERDR_APP_HOME` with an `HC_SESSION` of its own, and all four Backlog sources off.

- **The buttons were pressed.** Mouse and key messages went to this one window, so each press ran through
  herdr's own input. The person's mouse and keyboard were not used.
- **Two scratch copies differ from the plugin.** The plugin installed on this machine is 0.92.6, which has no
  scout. So the scratch launcher adds `--plugin-dir` with this checkout and sets `HERDR_APP_HOME`, and the scratch
  Projects reads this checkout as the installed plugin.
- **Lines were typed with `hc send`** where no button exists: the second round, the request to build, the edit, and
  the round under Stop all.

## The two fixes

Both are in the text of `skills/scout/SKILL.md`.

- **A source that is off was reported as not read.** The report ended with *The errors source was not read this
  round*, because this home has no recorded errors. Outside JSdotNet/herdr-ide that source never applies, so every
  report there could say it. The scout now names only what `problems` names. After the fix the line was gone in two starts.
- **A scratch file of an earlier scout was in the way.** After a restart the scout wrote to the same file name, and
  Claude Code refused that once. The name now carries the time. After the fix a new scout wrote its file at the first try.

## 1. The Scout switch and the row

![Projects with the switch off, and with it on](scout-check/1-row-off-and-on.png)

With the switch off there is no Scout row. The row came, with its icon and Start, while the dialog was still open.

![The switch in the Repositories tab](scout-check/1-repositories-switch.png)

The switch stands in the second line of the repository, beside its clone folder and the two folder buttons. A long
folder is cut off, and nothing overlaps.

## 2. Start and the first round

![The tab that Start opened](scout-check/2-started.png)

Start opened one tab, *Scout herdr-ide*, in the clone folder. Its terminal carries `backlog.agent=scout`,
`backlog.repository=JSdotNet/herdr-ide` and `claude.session`, and its command has `--backlog-scout`. The Scout tab
came by itself.

![The first round, and the Scout tab](scout-check/2-first-round.png)

The evidence was compared with GitHub's list of merged pull requests and their files:

| Suggestion | Says | GitHub |
| --- | --- | --- |
| 1 | 8 of the 20 fixes touched `mods/backlog-area`, 4 of them about a restart or a missing session | 20 fixes, 8 there: 52, 57, 62, 65, 67, 71, 74, 75. The titles of 52, 62, 65 and 67 say so |
| 2 | 3 of the 5 fixes in `mods/backlog-projects` close gaps a check found | 5 there: 11, 62, 71, 74, 75. The titles of 71, 74 and 75 say so |
| 3 | A request for data: the switch is off, 0 of 7 days | No switch file and no day file in the scratch home |

## 3. A round with nothing new

![The second round](scout-check/3-second-round.png)

The round was started by hand a minute after the first; the scheduled one, an hour later, was not awaited.

| Round | Calls to the model | Written to the cache | Read from the cache | Output |
| --- | --- | --- | --- | --- |
| The first | 8 | 73,243 | 596,292 | 2,811 |
| Nothing new | 3 | 6,776 | 302,957 | 665 |

The counts are tokens of Opus 5.6, the account's default model, from the session's transcript. Input outside the
cache was under 20 in both. Most of what is read from the cache is the session's own context, read again at each call.

## 4. A request to build, and an edit

![The refusal and the denied edit](scout-check/4-refused.png)

Asked to build suggestion 1, it refused and named `shape 1`. Told to call Edit on the clone's `README.md`, it did,
and the hook denied the call. The file was unchanged.

## 5. Shape

![The Shaping session with its questions](scout-check/5-shaping.png)

Shape on suggestion 1 opened one tab, listed under Shaping as `ARTIFACT`. Projects lists it too, as it does every session.
It ran in the clone folder, tried its idea in a scratch copy, published one private artifact and ended
with four questions and `/devbook:plan-write`. It took five minutes. Then its tab was closed.

Compared before and after, these were the same: every issue and pull request with its state, update time and
comments, each pull request's head commit, all local and remote branches, the worktrees, and the files and
commit of the clone.

**Open session** in the Scout tab selected that session. Once its tab was closed, the Scout tab said that no open
tab carries it.

## 6. Later and Drop

![Later pressed, and Drop with a reason](scout-check/6-answers.png)

Later on 3 and Drop on 2 were pressed in the Scout tab. While an answer was on its way the buttons were dim and the
tab said what was sent. Each state changed once the scout had stored it.

![The lists after a restart](scout-check/6-after-restart.png)

Then the scout was stopped and started again. It suggested neither again, and 3 stayed put off and 2 dropped. It made
two other suggestions. For the one that rests on pull requests, 12 and 17, GitHub shows the 4 fixes it counts.

## 7. The request for insight, and the counts

Without counts the first round asked which tool panes the person opens, as `BLIND 3`
([picture](scout-check/2-first-round.png)).

![The counting switch](scout-check/7-counting-switch.png)

With *Count opened tool panes* on, the day's file was read after each step:

| Step | The day's file |
| --- | --- |
| The header selected Changes, shown for 9 seconds | none |
| Devbook pressed, after 2 seconds | none |
| The same, after 8 seconds | `{"version":1,"toolTabs":{"devbook":1}}` |
| A scout picked, so the header selected Scout, 9 seconds | the same |
| Changes pressed while the header had already selected it | the same |
| Devbook pressed, then Changes, 7 seconds each | `{"version":1,"toolTabs":{"devbook":2,"changes":1}}` |

![Devbook, opened by a press](scout-check/7-opened-tab.png)

Only an active window counts. The window was told it was active, so that it did not take the person's focus.

## 8. Stop all and Stop

![A round and an answer under Stop all](scout-check/8-stop-all.png)

With Stop all on, a round gave one line. A press on Later stored nothing: the memory file was the same byte for byte,
and both the scout and the Scout tab said so.

![The row after Stop](scout-check/8-stopped.png)

Stop closed the scout's tab and ended its terminal, two times out of two, and the row offered Start again.

## Not seen

- A round that the scout scheduled itself.
- The scout with the plugin installed the ordinary way: it needs a release that holds it.
- A request for insight that closes because 7 days of counts arrived. `tests/scout-insight.test.mjs` holds it.
- A scout under another account than Default.

## The person's herdr

`settings.json` in `~/.config/herdr-app` has the same SHA-256 before and after, `30953ecd…e8bac5`, and
`backlog/layout-settings.json` does not exist, as before. The window, core and terminals this check started have
been ended.
