# Review of the herdr simulation

What to watch in `Videos/herdr-simulation/run.mp4`, in the user's folder. It is `5-plan.mp4` followed by
`6-own-session.mp4`, eight minutes in all, and is not committed. No check passed: 3 fail and 13 are not
checked, so every row of [`pane-check.md`](pane-check.md) is here, the fails first.

| Check | In `run.mp4` | Clip and time | Verdict |
| --- | --- | --- | --- |
| Queue: the plan's request reads started | 0:30 | `5-plan.mp4` 0:30 | fail: no request for this plan |
| Projects: the plan's row, its done count and bar, its step sessions | 0:10 | `5-plan.mp4` 0:10 | fail: no row for the plan or a step |
| Rehearsal, New session: herdr-ide in the project list | 4:10 | `6-own-session.mp4` 0:10 | fail: not in the list. This computer's setting, not a fault |
| Plan's row, Changes: the files merged so far | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Plan's row, Devbook: the herdr-board requirements | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Plan's row, Artifacts: the status page with a still preview | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Plan's row, Plan: the done count and the waves | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Step 4's row: tasks, pull request, `card-count.png` | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Step 3's row: the status page under Outputs | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Step 2's row, Delivery: Personal Validation done | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| The project manager's chat: the gates it approved | 0:10, no row | `5-plan.mp4` 0:10 | not checked |
| Release: step 1's tab and worktree gone | nothing to watch | none | not checked |
| Rehearsal, chat: a clicked choice lets the session go on | 4:20, the card only | `6-own-session.mp4` 0:20 | not checked: nothing was clicked |
| Rehearsal, chat: `/` opens the menu of skills | nothing to watch | none | not checked: nothing was typed |
| Rehearsal, Changes: a note reaches the session | 4:31, the line only | `6-own-session.mp4` 0:31 | not checked: no note was made |
| Rehearsal, pull request hook: asks before `gh pr new` | nothing to watch | none | not checked: the command never reached Claude |

`pane-check.md` gives 0:30 for the note's row. The Changes view opens just after that, so the time here
is 0:31.

## Why so little was checked

- **Claude Desktop ran the plan.** `backlog-desktop:execute-plan` ran it, not herdr's orchestrator, so
  herdr had no request, row or tab for it. The first two fails and the nine unchecked plan rows follow
  from that and are not herdr faults.
- **Nobody approved computer use.** Step 6 could start and record the rehearsal, but not click or type
  in it.
- **New session lists what the person chose.** It shows the IDE's own repository list, and on this
  computer that list holds two repositories, neither of them herdr-ide. Leaving herdr-ide out is what
  the README describes.

The window ran the mods of herdr-ide 0.77.0. The plan branch holds 0.88.0, so the clips do not show the
newest mods.

## What landed

All six entries before this one are Done, and each merged into `plan/herdr-simulation` with its CI
checks green.

| Step | On the branch | Pull request | Left undone |
| --- | --- | --- | --- |
| 1. Change the heading | `Herd board · simulation` in `samples/herdr-board/index.html` | [30](https://github.com/JSdotNet/herdr-ide/pull/30) | nothing |
| 2. Require the card count | the Card count requirement, with its scenario | [31](https://github.com/JSdotNet/herdr-ide/pull/31) | nothing; its note is resolved |
| 3. Publish the status page | [`status.html`](status.html), also a private artifact | [32](https://github.com/JSdotNet/herdr-ide/pull/32) | herdr does not list the page |
| 4. Show the card count | `cardCount`, the `card-count` paragraph, the tests and the requirement's `tests:` field | [33](https://github.com/JSdotNet/herdr-ide/pull/33) | nothing |
| 5. Record the plan | eleven rows of `pane-check.md` | [35](https://github.com/JSdotNet/herdr-ide/pull/35) | nine checks |
| 6. Record a rehearsal | five rows of `pane-check.md` | [39](https://github.com/JSdotNet/herdr-ide/pull/39) | four checks |

Every step made its change without a delivery flow, because `AGENTS.md` turned those off after the plan
was written. So no step had a Personal Validation. Each pull request says `pending`, and they are the
person's to accept.

## Filed in Backlog

| Entry | Kind | Why |
| --- | --- | --- |
| List a page published with publish_files in the Artifacts tab and Outputs | herdr-ide fault | Both recognise only the `Artifact` tool. Reading step 3's transcript with their own code lists nothing |
| Draw the Tool panes tabs when the picked session has ended | herdr-ide fault | The header says "Nothing to show for this session" above a filled pane, at 0:34 to 0:58 and from 4:31 to the end |
| Keep the review session's record test off this computer's installed plugins | herdr-ide fault, in a test | It fails where the plugin is installed. It was installed between steps 5 and 6, which is why only step 6 saw it |
| 9 - Click through the rehearsal session in herdr | the person's test, `+herdr-simulation` | The four rehearsal checks, and herdr-ide in New session's list |
| 10 - Check herdr's plan views on a plan its own orchestrator runs | the person's test, `+herdr-simulation` | The eleven checks of step 5 |

No fault was found in the orchestrator, the project manager, execute-plan or the sequencer. This run
did not use them, so that says nothing about whether they work.

## Before the clean-up

Do entry 9 before step 8's clean-up. The clean-up closes the rehearsal session that entry 9 needs, and
it starts from New session on herdr-ide, which is not listed until entry 9's first line is done.
