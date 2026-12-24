---
name: execute-plan
description: Execute a whole Backlog import plan in herdr, always unattended — each prompt entry runs as a child session of this one, a herdr tab started with hc run through the start-claude launcher in its own worktree, run through run-plan-item and landed through its own pull request; entries that wait on nothing run in parallel, dependents once their parents land, on one integration branch or as stacked pull requests. Waits with hc wait, reads with hc read, steers with hc send; a gate waits on a checked-in project manager through wait_gate, else parks as a draft. Takes the plan by +tag from the Backlog MCP server or from a plan file import-plan wrote; stops at task and test entries with the app started for the person.
disable-model-invocation: true
---

# Execute a Backlog plan in herdr

Open and shape the reply per `backlog-tools/resources/skill-reply.md`; `backlog-tools/` is `../../../backlog-tools/` in a checkout of this repository, else the newest version folder under `../../../../backlog-tools/`. This skill needs `backlog-tools@jsdotnet-backlog`, a dependency of this plugin: when neither folder holds `backlog-tools`, say to install it and stop.

herdr's `execute-plan`: run in the plan's herdr tab, in the repository's checkout, it orders the plan, hands each entry to a child of this terminal and changes no file in a checkout itself.
Read `backlog-tools/skills/import-plan/assets/backlog-import-grammar.md` (`## Metadata line`, `## Entry kinds`, `## Two levels`), `assets/landing-modes.md` (modes, branch names, every merge), `assets/item-brief.md` (the brief) and `assets/handoff.md` (names, other repositories).
Those assets are shared with Claude Desktop's `execute-plan`; where they name a Claude Desktop tool, use herdr's:

- `start_session` and its **Fallback**: an entry starts only through `children-call.mjs start` — **Fallback**'s background sub-agent does not apply in herdr.
  From the checkout: `node <this skill>/assets/children-call.mjs start <id> <entry-branch> <cut-from or -> @<title file> @<brief file>`, `-` when **Names** finds the branch.
  The files hold the title and everything under `item-brief.md`'s `---`, filled in, with `<switch>` `git switch <entry-branch>`: the start already put the worktree on it.
  The child starts unattended (`start-claude.ps1 --backlog-unattended plan`), so its `gh pr create` asks nobody, under the plan repository's account, else this session's own, else the entry sessions' (its `account`, `accountReason`).
- An entry session's `local_…` id: its terminal (`t7`), from that answer or `children-call.mjs children`; `SendMessage`: `hc send <terminal> "<message>"`, never `--force`: a blocked child waits on the person.
- `list_sessions`, `list_events`: `children-call.mjs children`; `hc read <terminal> --lines 80`.
- `wake_when_done`, the 2-hour wake-up: `hc wait --children any --json --timeout 3600` in the background, so its exit wakes this session; re-run it on a check-in (`ended: false`) and after each wake.
  After this session was resumed in a new tab it covers only children started since: for each other `parent` `children-call.mjs children` names with a live child, run `hc wait <parent> --children any --json --timeout 3600` beside it.
- Titling a session: `herdr-app do tab.rename` with `id` this terminal's `herdr.tab` label (`hc get $HC_TERMINAL_ID --json`), per **Names**; `/backlog-desktop:execute-plan` in a handoff: `/backlog-herdr:execute-plan`.
- A project manager checked in: `children-call.mjs manager <owner/name>` answers `checkedIn: true` when it ticked within the pace its heartbeat declares plus 10 minutes.

## Inputs

- The plan: a `+tag` (`get_plan_items`, `includeBody: true` on this first read) or a plan file (statuses by `read_item`); neither → stop. `ticket:<value>` per **Repository conventions**.
  After each read, save the answer outside the checkout — for a plan file, `{ planId, entries }` with their statuses — and run `node <this skill>/assets/write-plan-file.mjs @<that file> --title <title>` (herdr's plan file), the title the plan file's `plan` entry's, else the `get_planned_work` item's with the plan's tag.
- **Landing** *branch* (default) or *stacked*; `attended` or *per item* stops the run. At most 3 children working at once unless the person names another number.

## Workflow

1. **Graph.** Name this tab per **Names**; `link_session` the plan's first entry with `${CLAUDE_SESSION_ID}`.
   - Skip the `plan` entry; keep `prompt`, `task`, `test` with type, status, `after:`, `repo:`, title; refuse a cycle. Resolve every branch by **Repository conventions**, refusing a missing ticket or bad pattern.
   - Read each entry's pull request (`gh pr list --head <entry-branch> --state all --json number,url,state,isDraft,baseRefName,headRefName,body`).
   - *Done*: Done/Archived, or merged (into `<integration>` in branch mode). *Ready*: a `prompt` of this repository, not done, running or blocked, its `after:` edges met per the landing mode.
   - Check every entry's sources per **Sources** in `assets/plan-checks.md`. Show the graph, mode, branches and first frontier, then go.
2. **Resume.** When an earlier run left pull requests, held or In progress entries, act on them first per **Resume** in `assets/plan-checks.md`; a child `children-call.mjs children` lists still live on an entry gets `hc send`, not a second start.
3. **Dispatch.** Per ready entry: re-read it, `transition` it to In progress, run `children-call.mjs manager <its repository>`, write its brief — step 3 replaced by **Gates with a project manager** when `checkedIn` is true, as written otherwise — and start it.
   - `tab: false` in the answer: this terminal has no herdr tab, so the child has none either; say so once. `tabNamed: false`: the child started, its tab still on herdr's number. A ready entry of another repository goes per **Handoff**.
   - A failed start blocks the entry with its error; where no child can start at all (`children-call.mjs` refuses outside a herdr terminal), stop the run and tell the person.
4. **Gate.** None reaches this session (`landing-modes.md` **Gates**); each child returns `pr <url>`.
   - A child started with a project manager checked in waits on each gate through `wait_gate`, working, never blocked, and is never sent a gate's answer; any other child parks at its first gate, its pull request a draft whose body is the review handoff.
5. **Land** per `assets/landing-modes.md`: branch — merge each settled entry into `<integration>`, then `transition` it to Done; stacked — a dependent may start on its parent's open pull request, a merge into `<base>` is Done and restacks the children.
   - Re-read the graph (`get_plan_items`, then `write-plan-file.mjs` as in **Inputs**) for follow-ups, a new entry's text by `read_item`; go to 3. A failure blocks the entry and its dependents only.
6. **Wait.** End the turn on the background wait. On each wake — its answer, or a note herdr typed in (`<hc>t7 exited …</hc>`, a block, an error) — run `children-call.mjs children`, then `hc read` each child whose turn ended.
   - Its last message's first line is its return: `pr <url>`, `done-before` or `blocked <stage>: …`. A child blocked on a dialog is waiting on the person: list it.
7. **Stop.** Nothing ready or running: list each `task`/`test` with the prompts waiting on it, each blocked entry with reason and dependents, each pull request and handoff waiting on the person.
   - Branch mode: open the closing pull request and link it on the sign-off; unless the orchestrator started this session, its `gh pr create` waits for the person to allow it (herdr-ide's `hooks/pr-policy.mjs`): say so. Start the app for the next manual entry per **Manual entries**.
8. **Report** per entry: done before, landed (pull request), waiting, blocked, manual, handed off; the app's URLs and worktree; each child terminal still running, which ending this session ends.
   - Every pull request named is a link: `[#<n>](<url>)`, another repository's `[<owner/name>#<n>](<url>)`.
   - The plan's tasks as the links `open_window` answers (`surface: "tasks"`, `plan: <tag>`, `target: "web"`), when it answers.

## Never

- Edit or commit in a checkout; run an entry in this session or as a sub-agent (`Agent`, **Fallback**); run a `task` or `test`; tick a manual check; mark an entry Done before it reaches `<base>`, or `<integration>` in branch mode.
- Merge into `<base>` directly; force a branch other than a restacked entry's own; start a child with `--outlive-parent` or `--no-notify`; ask the person anything, approve a gate, answer a child's dialog, or take a pull request out of draft other than per **Merge an entry**.
