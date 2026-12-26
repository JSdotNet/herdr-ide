# Pane check of the herdr simulation

One look at the herdr window on 2026-12-26, for step 5 of the plan `+herdr-simulation`.

`backlog-desktop:execute-plan` ran this plan in Claude Desktop, not herdr's orchestrator. Steps 1 to
4 were Claude Desktop sessions and ran no delivery flow. herdr had no row or tab for the plan or any
of its steps, so the views that follow a picked row could not be opened.

The clip is `Videos/herdr-simulation/5-plan.mp4` in the user's folder; it is not committed.

The last five rows are step 6, on the same day: a session started in herdr as a person would, in its
own worktree. Nobody answered the request for computer use, so nothing was clicked or typed in the
window. Its clip is `6-own-session.mp4` in the same folder.

| Check | Result | What it showed | Clip |
| --- | --- | --- | --- |
| Queue: the plan's request reads started | fail | Session requests 0, "Nothing queued." No request for this plan | `5-plan.mp4` 0:30 |
| Projects: the plan's row, its done count and bar, the step sessions under it | fail | No group for herdr-ide, no row for the plan and none for a step | `5-plan.mp4` 0:10 |
| Plan's row, Changes: the Plan part lists the files merged so far | not checked | No plan row to pick | `5-plan.mp4` 0:10, no row |
| Plan's row, Devbook: "This session" lists the herdr-board requirements | not checked | No plan row to pick | `5-plan.mp4` 0:10, no row |
| Plan's row, Artifacts: the `herdr simulation` page under step 3, with a still preview | not checked | No plan row to pick | `5-plan.mp4` 0:10, no row |
| Plan's row, Plan: the done count and the entries in waves, steps 1, 2 and 3 in the first | not checked | No plan row to pick, and herdr holds no plan file for this plan | `5-plan.mp4` 0:10, no row |
| Step 4's row: its tasks in the Activity pane, its pull request under Changes, `card-count.png` under Evidence | not checked | No row for step 4 to pick | `5-plan.mp4` 0:10, no row |
| Step 3's row: the status page under Outputs in the Activity pane | not checked | No row for step 3 to pick | `5-plan.mp4` 0:10, no row |
| Step 2's row, Delivery: the stepper shows Personal Validation done | not checked | No row for step 2 to pick, and the step ran no delivery flow | `5-plan.mp4` 0:10, no row |
| The project manager's chat: it reports the gates it approved | not checked | No project manager for herdr-ide in Projects, so no chat to read | `5-plan.mp4` 0:10, no row |
| Release: step 1's tab closed, its worktree reported released and gone from `git worktree list` | not checked | herdr has no tab for step 1, so none was closed. No project manager for herdr-ide runs to release it, and `git worktree list` still shows step 1's worktree | none |
| Rehearsal, New session: the screen shows with herdr-ide in its project list | fail | The screen showed, but its list held Backlog, devbook and "Browse for a folder", not herdr-ide. Back to the chat, nothing started | `6-own-session.mp4` 0:10 |
| Rehearsal, chat: the question shows as a card; a clicked choice lets the session go on and end its turn | not checked | The card showed with both choices. No choice was clicked: computer use was not approved | `6-own-session.mp4` 0:20, the card only |
| Rehearsal, chat: `/` in the box opens the menu with the plugins' skills | not checked | Nothing was typed: computer use was not approved | none |
| Rehearsal, Changes: a note on the changed line goes to the session, which reads it and ends its turn | not checked | The added footer line showed under Uncommitted. No note was made: computer use was not approved | `6-own-session.mp4` 0:30, the line only |
| Rehearsal, pull request hook: `gh pr new --draft --fill` asks for permission first, and is declined | not checked | The command never reached Claude, so the hook did not run. `hc send` refused it, "t4z is blocked (question)": the card above was still open | none |
