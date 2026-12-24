---
name: herdr-host
description: How the orchestrator's herdr adapter launches, delivers to, routes for, resumes and mends its sessions, and what it claims at a start for the project manager to release; read when a herdr-call.mjs answer needs explaining.
---

# The herdr session host

Read when a `herdr-call.mjs` answer about a launch, an account, a delivery, a resume, a red branch,
a mend or what a start claims needs explaining. `../assets/herdr-host.mjs` and `../assets/orchestrator-logic.mjs`
do each; this says what they do.

## Start and deliver

- **Start**: `git worktree add` under `D:/worktrees/herdr`, then `herdr-app do tab.new` running
  `pwsh -NoExit -File start-claude.ps1 --backlog-unattended orchestrator`, so the session opens
  its own draft pull request. Its shell stays marked once Claude ends, so a bare `claude --resume`
  there runs unattended too. Each tab has no parent: stopping this loop stops none.
- **Brief**: the app's, verbatim, but `herdrBrief` maps a plan's
  `/backlog-desktop:execute-plan +<tag> <landing>` to `/backlog-herdr:execute-plan +<tag> <landing>`.
- **Account**: the one the Backlog settings' Agents tab chose for the request's repository, else
  the entry sessions'; `dispatch` answers it as `account` and `accountReason`.
- **Deliver**: to the tab started on the session's transcript id, or the terminal labelled
  `claude.session=<id>`; `hc send` waits for a person's unfinished draft. A dialog's answer to a tab
  still blocked on its question first sends `hc interrupt` (Esc), as the person's Esc does (ADR 0094 §9).
- **Route**: a question a project manager passed up is answered `to: "project-manager"` with
  Backlog's figure as `answer` when the budget, the capacity or a repository's standing settles it,
  else `to: "person"` with the figure as `reason`, which that project manager raises as a notification.

## Red branch and mend

- **`red`** reads the default branch's head checks. `red: true` holds every later start of that
  repository — its requests and its bot pull requests' fixers — until a read finds it green, and
  starts the branch's own fixer ahead of the queue, on a fixed brief from the repository, branch
  and commit alone.
- **`mend`** reads the project manager's merge order from Backlog's digest (`list_digest`; each
  `pm-call.mjs verdict` records it). A pull request a working session of this orchestrator has
  checked out, or recorded against a session it started until that session's tab ends, is
  `watched`. Each fixer is recorded as a fixer, so its project manager passes its gate to the person.

## Resume, claim and release

- **Resume**: a session this orchestrator started whose transcript ends on Claude Code's usage-limit
  message `wait`s until the reset it names (`resetsAt`), else five hours. Then, unless the kill
  switch, the budget or its repository's pause holds it, it is `relaunched` in a new tab on its own
  worktree through `<herdr app home>/bin/start-claude.ps1 --resume <transcript id>`, account and marker
  kept — or, while Claude still runs in its tab, `sent` one line to carry on, since a second Claude
  would fork the conversation. A session that ended any other way is not resumed.
- **Claim**: every start and resume passes its worktree to the launcher as `--backlog-worktree`,
  which sets `BACKLOG_WORKTREE` for its runs to label by, so devcontainer and Aspire `--isolated`
  containers carry `backlog.worktree=<path>`. The orchestrator releases none of it (ADR 0094 §15).
- **Release** is the repository's project manager's (ADR 0094 §16 item 9): its `pm-call.mjs release`
  runs this adapter's `cleanUp` on its own repository's finished sessions; see its SKILL.md.
