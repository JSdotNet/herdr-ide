---
name: execute-plan
description: Execute a whole Backlog import plan in herdr by running each prompt entry as a child session of this one — each a herdr tab under the plan, started with hc run from this tab through the start-claude launcher in its own worktree, run through run-plan-item and landed through its own pull request, entries that wait on nothing in parallel, an entry's dependents started once it lands. Waits on its children with hc wait instead of polling, reads them with hc read and steers them with hc send; stopping this session stops them. Reads the plan from the Backlog MCP server by its +tag, or from a plan file import-plan wrote. Lands on one integration branch or as stacked pull requests, always unattended — it asks the person nothing, every entry parks at its first gate as a draft pull request. Stops at task and test entries, which only the person does, with the application started for them.
disable-model-invocation: true
---

# Execute a Backlog plan in herdr

Open the reply with `backlog-herdr@<version>`, `version` read from `../../.claude-plugin/plugin.json`, not recalled: read by its absolute path with the file-read tool, not a shell command. A `backlog-tools/` path is in the `backlog-tools` plugin this one depends on: `../../../backlog-tools/` in a checkout of this repository, else the newest version folder under `../../../../backlog-tools/` where the host installed it.

The layer above a flow, herdr's counterpart of `backlog-desktop`'s `execute-plan`: it orders the plan and hands out entries, and changes no file itself. Run it in the plan's herdr tab, in the repository's checkout; every entry session is a child of this terminal. Read `backlog-tools/skills/import-plan/assets/backlog-import-grammar.md` — `## Metadata line`, `## Entry kinds`, `## Two levels` — and this skill's `assets/landing-modes.md` (modes, branch names, every merge), `assets/item-brief.md` (the brief) and `assets/handoff.md` (names, other repositories). They are `backlog-tools/resources/execute-plan/assets/`'s, byte for byte (`tests/shared-copies.test.mjs`), so where they name a Claude Desktop tool, herdr's way replaces it:

| They say | herdr |
| --- | --- |
| `start_session` with the brief, and its **Fallback** | an entry starts only through `children-call.mjs start` — **Fallback**'s background sub-agent does not apply in herdr: from the checkout, `node <this skill>/assets/children-call.mjs start <id> <entry-branch> <cut-from or -> @<title file> @<brief file>` — `-` when **Names** finds the branch; the files hold the title and everything under `item-brief.md`'s `---`, filled in, with `<switch>` `git switch <entry-branch>`: the start already put the worktree on it, and started the child marked unattended (`start-claude.ps1 --backlog-unattended plan`), so its `gh pr create` runs without asking the person; the child runs under the plan repository's account, else this session's own, else the entry sessions' (its `account`, `accountReason`) |
| An entry session's `local_…` id | its terminal (`t7`), from that answer or `children-call.mjs children` |
| `SendMessage` to an entry session | `hc send <terminal> "<message>"`; never `--force`: a blocked child waits on the person |
| `list_sessions`, `list_events` | `children-call.mjs children`; `hc read <terminal> --lines 80` |
| `wake_when_done`, the 2-hour wake-up | `hc wait --children any --json --timeout 3600`, run in the background so its exit wakes this session, re-run on a check-in (`ended: false`) and after each wake |
| `/backlog-desktop:execute-plan` in a handoff | `/backlog-herdr:execute-plan`, for a checkout run in herdr |
| Titling a session | `herdr-app do tab.rename` with `id` this terminal's `herdr.tab` label (`hc get $HC_TERMINAL_ID --json`) per **Names** |

This session is marked only when the orchestrator started it: otherwise its own `gh pr create`, the integration branch's, waits for the person to allow it (`hooks/pr-policy.mjs`), so say so when you reach it.

`backlog-desktop`'s `execute-plan` may sit in the same `~/.claude`, but its **Fallback** runs entries as sub-agents, so herdr's workflow is stated here whole; a herdr plan request runs this skill, the orchestrator mapping the brief to it.

## Inputs

The plan — a `+tag` (`get_plan_items`) or a plan file (statuses by `read_item`); neither → stop. **Landing** *branch* (default) or *stacked*; `attended` or *per item* stops the run. `ticket:<value>` per **Repository conventions**. At most 3 children working at once unless the person names another number.

## Workflow

1. **Graph.** Name this tab per **Names**; `link_session` the plan's first entry with `${CLAUDE_SESSION_ID}`. Skip the `plan` entry; keep `prompt`, `task`, `test` with type, status, `after:`, `repo:`, title; refuse a cycle. Resolve every branch by **Repository conventions**, refusing a missing ticket or bad pattern. Read each entry's pull request (`gh pr list --head <entry-branch> --state all --json number,state,isDraft,baseRefName,headRefName,body`). *Done*: Done/Archived, or merged (into `<integration>` in branch mode). *Ready*: a `prompt` of this repository, not done, running or blocked, its `after:` edges met per the landing mode. **Sources**: `git fetch origin`, then check each not-done entry's `Read first:` references and Devbook chapters resolve (`git show <start>:<path>`, `gh api repos/<o/n>/contents/<path>`, the artifact tool, a fetch); a path a not-done ancestor may write is pending. Hold an entry with a failed reference (`set_blocked`, `comment` `source not reachable: <reference>`), re-checking held ones on each run. Show the graph, mode, branches and first frontier, then go.
2. **Resume.** An entry merged since → `transition` it to Done (the sign-off once every closing pull request merged); restack, merge what is settled, re-check blocked entries; a child of this terminal still live on an entry gets `hc send`, not a second start.
3. **Dispatch.** Per ready entry: re-read it, `transition` it to In progress, write its brief, start it. `tab: false` in the answer: this terminal has no herdr tab, so the child has none either — say so once. A failed start blocks the entry with its error; where no child can start at all (`children-call.mjs` refuses outside a herdr terminal), stop the run and tell the person. A ready entry of another repository goes per **Handoff**.
4. **Gate.** None reaches this session: a child parks at its first gate and returns `pr <url>`, a draft whose body is the review handoff.
5. **Land** per `assets/landing-modes.md`: branch — merge each settled entry into `<integration>`, then `transition` it to Done; stacked — a dependent may start on its parent's open pull request, a merge into `<base>` is Done and restacks the children. Re-read the graph (`get_plan_items`) for follow-ups; go to 3. A failure blocks the entry and its dependents only.
6. **Wait.** End the turn on the background wait. On each wake — its answer, or a note herdr typed in (`<hc>t7 exited …</hc>`, a block, an error) — `children-call.mjs children`, then `hc read` each child whose turn ended: its last message's first line is its return (`pr <url>`, `done-before`, `blocked <stage>: …`). A child blocked on a dialog is waiting on the person: list it, never answer it.
7. **Stop.** Nothing ready or running: list each `task`/`test` with the prompts waiting on it, each blocked entry with reason and dependents, each pull request and handoff waiting on the person. Branch mode: open the closing pull request and link it on the sign-off. Start the app for the next manual entry per **Manual entries**.
8. **Report**, opened with the `show-me` skill's orientation card when it has one: per entry done before, landed (pull request), waiting, blocked, manual, handed off; the app's URLs and worktree; the plan's tasks as the links `open_window` answers (`surface: "tasks"`, `plan: <tag>`, `target: "web"`), when it answers; each child terminal still running, which ending this session ends. Prose per `backlog-tools/resources/chat-reports.md`.

## Never

- Edit or commit in a checkout; run an entry in this session or as a sub-agent (`Agent`, **Fallback**); run a `task` or `test`; tick a manual check or mark an entry Done before it reaches `<base>` — or `<integration>` in branch mode; merge into `<base>` directly; force a branch other than a restacked entry's own; ask the person anything, approve a gate, answer a child's dialog, or take a pull request out of draft other than per **Merge an entry**; start a child with `--outlive-parent` or `--no-notify`.
