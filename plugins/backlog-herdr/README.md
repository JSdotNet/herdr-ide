# backlog-herdr

Backlog's own skills for herdr. Install it under herdr only; Claude Desktop installs
[`backlog-desktop`](../backlog-desktop/README.md). It holds four skills:
[`orchestrator`](#the-orchestrator), [`project-manager`](#the-project-manager),
[`execute-plan`](#execute-plan) and [`sequencer`](#the-sequencer).

| It depends on | For |
| --- | --- |
| [`herdr-ide`](../herdr-ide/README.md) | the launcher its sessions start through, the agent settings they start with, and the menu that starts the orchestrator and the project managers |
| [`backlog-tools`](../backlog-tools/README.md) | the resources each skill reads as it runs; a skill that finds it missing says to install it and stops |

It is the home of the parts of Backlog that only work in herdr — the herdr side of the session-host
port local ADR 0094 §4 names — so a herdr counterpart of `backlog-desktop`'s `execute-plan` or
`dispatch-sessions` lands here, never in `backlog-tools` or `herdr-ide`. What it shares with the two
is copied and held byte for byte by `tests/shared-copies.test.mjs`. How herdr behaves when it drives a
session is measured in [herdr-ide's `docs/rehearsal.md`](../herdr-ide/docs/rehearsal.md).

The plugin ships both manifests: `.claude-plugin/plugin.json` for Claude Code, which declares the two
dependencies, and `.github/plugin/plugin.json` for GitHub Copilot, which lists the skills only.

## Install

Under herdr, inside a session started at the repository root:

```
/plugin marketplace add .
/plugin install backlog-herdr@jsdotnet-backlog
```

Claude Code installs `herdr-ide` and `backlog-tools` with it, and does the same on an update from
0.60.1 or older, whose IDE half is now `herdr-ide`:
[herdr-ide's Install](../herdr-ide/README.md#install) has the steps for a machine that has it, and which
plugins to leave off at user scope.

## The orchestrator

`skills/orchestrator` is the dispatcher of local ADR 0094 §4 for herdr, the counterpart of
`backlog-desktop`'s `dispatch-sessions`: started by hand as `/loop /backlog-herdr:orchestrator` in a
pinned herdr tab, it turns each session request the app queues into a herdr tab and hands each
answer the app accepted back to the tab waiting on it (local ADR 0094 §9). It runs the host-neutral
dispatch assets of `backlog-tools/resources/dispatch/assets/` from its own copies, which
`tests/shared-copies.test.mjs` holds byte for byte, with `hooks/backlog-grant.mjs` beside them.
`assets/herdr-host.mjs` is its adapter for the session-host port; `assets/herdr-call.mjs` runs each
of the skill's steps, so a brief and an answer go from Backlog to herdr without passing through a
model turn.

| Port operation | herdr |
| --- | --- |
| Start | `git worktree add -b herdr/<name> D:/worktrees/herdr/<repo>/<name>` in the clone folder, then `git config branch.herdr/<name>.gh-merge-base <default branch>`, the branch `origin/HEAD` names, which Backlog reads as the run's target (local ADR 0094 §22) and `gh pr create` as the base (a failed read or write is answered as `mergeBaseUnset`, and the start goes on), then `herdr-app do tab.new` with that folder, `argv` running `pwsh -NoExit -File start-claude.ps1 --backlog-unattended orchestrator --backlog-worktree <folder> --session-id <new id>` with the entry-session profile's flags ([Launch settings](../herdr-ide/README.md#launch-settings); `--permission-mode auto` when none is set) and the `--config-dir` of the account chosen for the clone's `origin` repository ([Accounts](../herdr-ide/README.md#accounts); none for Default), and the brief as `task` — a plan's brief, which the app writes for `/backlog-desktop:execute-plan`, as `/backlog-herdr:execute-plan` with the same tag and landing (`herdrBrief`), every other brief unchanged; the marker lets the session open its own pull request ([Pull requests](../herdr-ide/README.md#pull-requests)), and `-NoExit` keeps the launcher's own shell, marked and on the same account, once Claude ends |
| Report id | that new id — Claude's transcript id, the one its `link_session` carries |
| List | `hc ls --json --all`: the sessions started here by transcript id, and the person's own Claude terminals by address |
| Read state | the terminal's status: `working` working, `blocked` waiting, `idle` or `done` idle; a live terminal that has not reported yet working |
| Deliver | `hc send`, which waits for a person's unfinished draft and refuses a blocked program |
| Clean Up (optional; the project manager's [Release](#release) runs it) | once the session's tab ended and its worktree holds no uncommitted change: the Docker resources labelled `backlog.worktree=<worktree>` — `docker compose -p <project> down -v` for a compose project all of whose containers carry the label, then `docker rm -f -v` (a container's anonymous volumes with it), `docker volume rm` and `docker network rm` for what still carries it, and the Aspire networks those containers used, by name, once no container uses them; never `docker system prune` — then `git worktree remove` (never forced) and `herdr-app do tab.close` on the terminal's `herdr.tab` (`terminal.kill` where it has none). It names, and leaves, each unlabelled container whose compose or devcontainer folder lies inside the worktree |

A `tab.new` terminal has no parent, so stopping the orchestrator never stops a session it
started — the `--outlive-parent` semantics, without the flag only `hc run` takes. Each start is
recorded against its request and transcript id in `~/.config/herdr-app/backlog/orchestrator-sessions.json`,
and its terminal is labelled `claude.session=<id>` and `backlog.request=<id>`, so an answer for
the transcript id the session linked reaches its tab. Once the Agents tab lists an account, a start
also records the account it runs under and why, with its config folder, a Default chosen on purpose
and its plugin-cache file, so a resume runs under the same account; `dispatch` and `mend` answer both as `account` and
`accountReason`, and the tick report adds an `Accounts:` line. With none, all three read as before. `BACKLOG_HERDR_WORKTREES` moves the
worktree root. Run it or `dispatch-sessions` on a machine, never both: they claim under one
dispatcher name.

### Claim

The orchestrator claims a session's resources at its start and releases none of them (local ADR
0094 §15): releasing them is the repository's project manager's ([Release](#release)). Ownership is
by label. Every start passes the worktree to the launcher as `--backlog-worktree
<folder>` ([Claude after a reboot](../herdr-ide/README.md#claude-after-a-reboot)), which sets `BACKLOG_WORKTREE` in the session's
environment; whatever the session's runs create carries `backlog.worktree=<folder>`, and Release
removes that and nothing else:

| Run | How it carries the label |
| --- | --- |
| This repository's AppHost (`aspire start --isolated` included) | `WithWorktreeLabel()` adds `--label backlog.worktree=<folder>` to the Cosmos DB and Azurite emulator containers when `BACKLOG_WORKTREE` is set |
| A compose file | `labels: { backlog.worktree: "${BACKLOG_WORKTREE}" }` on each service, volume and network |
| A devcontainer | `"runArgs": ["--label", "backlog.worktree=${localEnv:BACKLOG_WORKTREE}"]` in `devcontainer.json` |

An older launcher, without the `# accepts: --backlog-worktree` line, is passed no worktree: its
sessions' resources carry no label and stay.

### Inside Backlog's limits

The orchestrator also follows local ADR 0094 §15 and §18 to §20; `assets/orchestrator-logic.mjs` holds the rules,
herdr's own beside the shared copies, and `tests/orchestrator-limits.test.mjs` drives each
against the fake session host. The skill writes its `check_in` answer to a file and hands it to
every `herdr-call.mjs` step as `--limits <file>`; each step also reads the kill switch and the
paused repositories again from `list_session_requests`, and the herdr IDE's quotas from
`<herdr app home>/backlog/quotas.json` (`$HERDR_APP_HOME`, else `~/.config/herdr-app`; local ADR
0094 §18, §20). The stricter of Backlog's limit and the IDE's holds, and each hold line names whose
held. The IDE's budget and cap are held against Backlog's count of the spend, so the IDE's own
meter, counted from its sessions' transcripts, may show another figure. A missing file limits
nothing more than Backlog does; an unreadable one, an unknown `version` or a field of the wrong
type is read as absent there, and `report` says so each tick until it reads.

| Rule | What the orchestrator does |
| --- | --- |
| Kill switch on | `check_in` answers `stop`: the loop ends. A step that finds it on since starts, delivers and routes nothing |
| The IDE's Stop all on | As the kill switch: every start answers `held` with `hold: "stop-all"`, `all: true`, and `deliver` and `route` answer `stopped` |
| The IDE's budget spent | Backlog's `spentTodayTokens` reached the IDE's `dailyTokens`: `held` with `hold: "ide-budget"`, `all: true`, as Backlog's budget. With no spend read from Backlog it holds nothing |
| The IDE's cap stricter than Backlog's | An entry request first answers `needs-spend`, unclaimed; the skill reads the entry's spend from `list_run_usage` and runs `dispatch` again with `--entry-spent <n>` (`none` when unreadable, which holds nothing): at or past the cap it answers `held`, `hold: "ide-cap"`, `all: false` |
| The IDE's `sessions` and `plans` | Lower `--sessions` and `--plans` when smaller; a plan hold says whose limit it was |
| Day's budget spent | `dispatch` answers `held` with `all: true`: the rest of the queue waits; no fixer starts |
| An entry past its cap | That request answers `held`, `all: false`; the next is looked at. A plan request or a fixer has no cap |
| Repository paused | Its requests and fixers answer `held`; other repositories' start |
| A session dispatched | Reported against its request with the transcript id — what Backlog's count of failed sessions in a row reads — and recorded with the request's repository |
| Sessions at once | `sessions`, 10 by default, passed as `--sessions <n>`, counts entries, plans, fixers and the working child sessions of the plans it started — the `hc ls` rows whose `parent` is a plan's terminal, or one it was resumed away from (`herdr-call.mjs count`'s `children`) — so a wide plan holds single entries back. `herdr-call.mjs room` answers the room left (`roomLeft`: `sessions` less the working sessions — the check-in's `capacity` figure plus this tick's starts, else the host's — the working fixers and the children; none on `hasRoom: false`); `dispatch` answers `no-room` without it, and `red`, `resume` and `mend` start no more than it, a given `[max]` only lowering it |
| Plans at once | `plans`, 2 by default, passed as `--plans <n>`: a plan request answers `held` with `hold: "plans"`, `all: false`, while that many plan sessions it started run; an entry request still starts |
| A red default branch | `herdr-call.mjs red <folder> [max]`, per mend folder before the queue, reads the head of the default branch's check runs and statuses. Red — one settled red, none running — is kept in `orchestrator-red.json` (two hours at most), and every later start of that repository answers `held` with `hold: "red-branch"`, its bot pull requests' fixers too, until a read finds it green. The branch's own fixer, `CI fix <owner/name>@<branch> <commit>`, starts ahead of the queue on a fixed brief from the repository, the branch and the commit alone; at most two per commit, held only by Backlog's kill switch, budget and pause |
| A merge leaves pull requests behind | `herdr-call.mjs mend <folder> [max]`, after the red bot pull requests and with the room they left, lists the open pull requests on the default branch, the repository's own (never a fork's), drafts included, that are behind the default branch's head by GitHub's compare (`gh api repos/<owner>/<name>/compare/<base head>...<head> --jq .behind_by`, whatever the merge state says; a failed compare reads not behind until the next mend), that GitHub reads `BEHIND`, or that are in conflict. Each gets an update fixer, `Update <owner/name>#<number>`, on a fixed brief from the repository, the number and the head commit alone that runs `delivery:update-pr-branch` on its branch, pushes there and stops at Personal Validation for the person: taken in the merge order the project manager last reported (each `pm-call.mjs verdict` records it in Backlog's digest; `mend` reads the newest of the last week's with `list_digest`), the rest oldest first. One with its update fixer or a red pull request's fixer still open is `fixing`; one whose branch a working session of the orchestrator has checked out, or that is recorded against a session it started in the same repository — its worktree had it checked out at a mend, working or parked at Personal Validation — until that session's tab ends, is `watched`; a row that names no repository still watches; and two at one head of the default branch `gave-up` until the next merge. Held by the fixers' limits, a red default branch included; counted among `count`'s `fixers`; recorded as a fixer, so its gate goes to the person |
| A usage limit | `herdr-call.mjs resume [max]` reads the transcript of each session it started (`<config dir>/projects/<folder>/<id>.jsonl`). One that ends on Claude Code's usage-limit message waits until the reset it names — a unix time, or an hour in a named zone — else five hours; then it is relaunched in a new tab on its worktree through `start-claude.ps1 --resume <id>`, its marker kept and under the account recorded at its start, not the clone's current one (a record from before accounts were kept resumes as before), or, while Claude still runs in its tab, sent one fixed line to carry on. A resume is a start under Backlog's kill switch, budget and pause, and the session counts as no failed one. A plan's child sessions are not in these records: the plan session stops on the same limit, and its own Resume reaches each live child (local ADR 0094 §15) |
| Liveness | `herdr-call.mjs idle [minutes]` lists the running sessions with no transcript activity for 30 minutes that wait on no question, in a repository whose project manager has not ticked within its declared pace plus 10 minutes (its heartbeat in `~/.config/herdr-app/backlog/project-manager/checked-in/`, carrying the `--every` it checks in with, 30 when absent); each row carries its notification's title, `notifyTitle`, within Backlog's 80-character limit; the skill `notify`s the person once per idle spell, recording it with `herdr-call.mjs flagged <transcriptId>` only once the notify answered, and never stops one |
| A question passed up | Answered in its inbox file (below) |
| Each tick | `herdr-call.mjs report`: a few lines, the turn's last message in the orchestrator's own tab — the limits with a budget forecast from the day's spend rate (when it runs out at this pace, or how much of it the day spends), a red branch, the queue and its holds, answers, resumes and the next reset, fixers, questions, idle sessions and sessions ended in a row |

**Passing a question up.** A project manager writes one file per question to
`~/.config/herdr-app/backlog/orchestrator-inbox/<id>.json`:
`{ id, repository, question, about?, entryId?, sessionId?, passedAt }`, `about` one of
`kill-switch`, `budget`, `cap`, `paused`, `capacity` (else the question's words decide). The
orchestrator adds `routed` to the same file: `{ to: "project-manager", answer, about, routedAt }`
when Backlog's own figure settles it, so the project manager answers its session with it, or
`{ to: "person", reason, about, routedAt }`, so the project manager raises it to the person. The
project manager deletes the file once it has acted; the orchestrator never sends to a session
itself.

## The project manager

`skills/project-manager` is local ADR 0094 §16's project manager: one per repository, started as
`/loop /backlog-herdr:project-manager <owner/name> [stall=30] [gateProvider=…] [gateModel=…]` from that repository's head row in
the [Projects](../herdr-ide/README.md#projects) menu, in a pinned tab in its clone folder. It queues nothing — only the
person queues, and the orchestrator starts — and reads the repository's goals and arc42 chapters
1, 2 and 10 only to answer. Each tick:

| Step | Through |
| --- | --- |
| Checks in as the `project-manager` loop kind with its repository, so Backlog shows a stalled project manager; `stop` (the person's, the kill switch, or the herdr IDE's Stop all in `quotas.json`, read even when the check-in fails) ends the turn and the loop, `pause` skips the tick. A paused repository holds its sessions' starts, never this tick | `check_in` |
| Answers a waiting question of one of its sessions that the entry, its plan and the chapters settle; Backlog hands the answer to the session (local ADR 0094 §9) | `list_needs_you`, `answer_question` |
| Passes a question that crosses projects — the budget, a cap, capacity, a paused repository, another repository its machine works in — up to the orchestrator as one file in its inbox, in the shape above; next tick it answers the session with the orchestrator's answer, or notifies the person with its reason, and removes the file | `orchestrator-inbox/<id>.json`, `answer_question`, `notify` |
| Leaves a question it cannot settle to the person, on the top bar's bell (`backlog-topbar`) and in Notifications (`backlog-notify`) where it already waits | — |
| Decides each Personal Validation gate Backlog holds for it for one tick (local ADR 0094 §17); Backlog holds no other gate for it, since the delivery engine takes a delegated answer there alone. A gate with no queue approval — every fixer's, any run the person did not queue — goes to the person unjudged. Any other passes the scripted checks first: no protected path (the always-protected list, first copied from the app stand-in's and the `protected` argument's globs) and no decision record or devbook chapter touched — a requirement or invariant chapter excepted, which is proof — against the branch the run targets, no run on the spec lane, its pull request's checks green or else the run's Review, Build & Test and Verify done, today's budget not spent and the entry's spend under its cap — Backlog's and the herdr IDE's, both on Backlog's count, and no Stop all; its head commit is read again before the approval goes out. Then a judge in a fresh context — a sub-agent on `gateModel`, or `gateProvider`'s own command line, by `assets/gate-judge.md` — reads the entry, its plan, the diff and its evidence. `facts` and `decide` take `--gate-provider` and `--gate-model`; with neither the judge runs on this session's, and `decide` passes `decide_gate` the provider and model that judged it — the settings, else the judge's own report. It approves through `decide_gate` only when every check passed and the judge found it in scope, with its evidence, and approved; anything else, or a refusal from Backlog, it passes to the person with every reason. It never revises or declines a gate | `list_held_gates`, `get_run`, `git`, `gh pr list`, `decide_gate`, `notify` |
| Watches the sessions the orchestrator started for its repository, fixers included, and the herdr children of a plan session it started there — the entry sessions `execute-plan` runs under the plan's tab, or under one the plan was resumed away from, each whose worktree is in that repository — never a person's own: one with no transcript activity for `stall` minutes (30), or whose run passed one stage three times, is stuck. It reads the run, the entry and the plan and sends one message — a nudge, a fact from the entry or plan, a review finding to look at — to the terminal labelled `claude.session=<id>`, never `--force`, once per stuck spell. A steer never answers a gate, stops a session, changes its brief or runs a command | `list_sessions`, `list_runs`, `get_run`, `hc ls`, `hc get`, `git remote`, `hc send` |
| Follows up a run of one of those sessions, a plan's children included, that ended `blocked`: notifies the person once with why and a proposal to retry, split or drop; the person decides | `get_run`, `notify` |
| Reviews, read only, each open pull request of its repository at a new head commit: its fit to its entry and plan, its readiness — checks, behind its base, conflicts, open review threads — and the open pull requests whose files it overlaps. One verdict per head commit — `ready`, `fix` or `hold`, a `ready` refused for a draft, while GitHub disagrees or while the review threads are unread — recorded against the entry `find_item` names for it as a note — held and handed back until `noted` — and the order to merge in: a stacked parent and an earlier overlapping pull request first, then ready before fix before hold. It never posts to GitHub, approves, marks ready or merges | `gh pr list`, `gh api graphql` (review threads), `gh pr view`, `gh pr diff`, `find_item`, `comment` |
| Moves each entry whose pull request merged into the default branch or a `plan/` branch to Done, as `backlog-tools`' `close-merged` does | `list_entries`, `gh pr list`, `find_item`, `transition` |
| Handles a chapter or line note the person left on its own session in herdr, when Send to session types its line: reads it, then answers it in its report and resolves it, or leaves it open and reports it as needing a change, naming the chapter and section; never adds a note or makes the change (`assets/notes.md`) | `change-notes.mjs read`, `resolve` |
| Releases what its repository's finished sessions used ([Release](#release)) | `pm-call.mjs release`: `hc ls`, `gh pr list`, `git worktree`, `docker`, `herdr-app do tab.close` |
| Records every answer, gate decision, steer, verdict, gate passed to the person and follow-up in the app's digest, the one the project manager's loop card shows for the person's local day: an answer, with the line of the entry, plan or chapter that settled it (`settledBy`), and a gate it approves the app records from the call itself; the rest it records through `record_digest` — a steer with its settling line, a verdict with its pull request, head commit and the merge order then. On this machine it keeps only its own state file, `~/.config/herdr-app/backlog/project-manager/<owner__name>.json` (below) | `answer_question`, `decide_gate`, `record_digest`, `list_digest` |

`assets/pm-logic.mjs` decides — the check-in, each question's route, which session is stuck and
whether to steer it, which words a steer may not carry, which run wants a follow-up, a pull
request's readiness, which verdict GitHub allows and the merge order, a gate's scripted checks and
whether it may be approved, which merge closes an entry and each digest line — and
`tests/project-manager.test.mjs` holds those rules and runs `pm-call.mjs` over a stand-in grant,
`gh` and `git`. Its `DECISION_RECORDS` and `SPECS` are held to `StandIn.DecisionRecords` and `StandIn.Specs` in
Backlog's source by `tests/stand-in-contract.test.mjs`, so it and the app send the same devbook
paths to the person. `assets/pm-call.mjs` runs each step and keeps, per
repository in `~/.config/herdr-app/backlog/project-manager/<owner__name>.json`, the questions it
routed, the sessions it steered, the runs it followed up, the head commit each verdict was for,
the gates it decided, the limits its last check-in read and the sessions it released
(`released`, by transcript id), so none is acted on twice; a heartbeat on every
tick (`checked-in/<owner__name>.json`), so the orchestrator leaves watching its sessions to it. The
digest is the app's alone, read back with `pm-call.mjs digest <owner/name>`. It changes no file in a
repository and never merges.

### Release

Each tick `pm-call.mjs release <owner/name>` looks at every session started for its repository
that it has not released yet: a request's or a fixer's, read from `orchestrator-sessions.json`, and
an `execute-plan` child, read from `plan-children.json`. It never writes either file. A
`plan-children.json` that does not parse is said on stderr, and the orchestrator's sessions are still
released. A child is released under the same rules below, through `git -C` on the clone it belongs
to, so it outlives the plan session's own worktree (local ADR 0094 §16 item 9). One whose tab ended (its
terminal gone, finished or back to a bare shell) and whose pull request merged or closed — the
newest `gh pr list --head` finds on the branch its worktree has checked out, else on its `herdr/`
branch — goes through the herdr adapter's Clean Up above; a session still running, or whose pull
request is open or missing, is passed over. Its state file keeps the session under `released` once
all of it went; anything that failed is said and tried again next tick. Another repository's
session is never looked at: with no project manager checked in for a repository, nothing of it is
released.

It skips, and its `line` names, a worktree with uncommitted changes (`git status --porcelain`):
nothing of it is removed until the person commits or discards them. While Docker's engine is down
it skips every worktree, since its resources cannot be read; with no `docker` on the machine there
is nothing to remove. The kill switch and the herdr IDE's Stop all hold it, and so do limits its check-in could not read. It
warns, naming each, of unlabelled containers whose `com.docker.compose.project.working_dir` or
`devcontainer.local_folder` lies inside the worktree, and removes none of them.

It runs under its repository's account, else the long-running agents' ([Accounts](../herdr-ide/README.md#accounts)), so a
repository's project manager and its sessions use the same Claude account.

It calls Backlog under its repository's own **project manager** grant (`assets/pm-grant.mjs`): the
app makes one per registered repository and records its id in `settings.json` under
`mcpServer.grants.projectManagers["owner/name"]`; a token, asked for through the app's headers
helper, reaches the read tools, `list_needs_you`, `list_sessions`, `answer_question`,
`list_held_gates`, `decide_gate`, `transition`, its own `check_in`, `list_runs` and `get_run` on a
worktree whose runs and sessions name its repository alone, `comment` on an entry of its
repository (the verdict note), `notify` with a title that opens with its repository, and
`record_digest` and `list_digest` — each refused for any other repository — and nothing that
starts, stops or edits: never `start_session`. `pm-call.mjs call <owner/name> <tool> @<args>` makes a
read or a `notify` under it; only `list_run_usage`, which it does not reach, goes through the
`backlog` MCP server. GitHub it only reads. An app that records no grant for the repository fails the tick with why.

## execute-plan

`skills/execute-plan` is `backlog-desktop`'s `execute-plan` for herdr, started by the person as
`/backlog-herdr:execute-plan +<tag> [branch|stacked]` in the plan's herdr tab. Each prompt entry runs
as a **child** of that tab's terminal, so the plan session owns its entry sessions. It never runs an entry
in the plan session or as a sub-agent (Claude Desktop's **Fallback**): a failed start blocks that entry,
and where no child can start at all the run stops and tells the person. A plan request the orchestrator
starts runs this skill, not `backlog-desktop`'s, both installed in one `~/.claude`:

| | herdr |
| --- | --- |
| Start | `assets/children-call.mjs start`: the entry branch's worktree under `D:/worktrees/herdr/<repo>/` (`BACKLOG_HERDR_WORKTREES` moves it), then `hc run --bg --keep` from the plan's terminal running `start-claude.ps1 --backlog-unattended plan --session-id <new id>`, the entry-session profile's flags ([Launch settings](../herdr-ide/README.md#launch-settings); `--permission-mode auto` when none is set), `--backlog-worktree <folder>` when the launcher takes it ([Claim](#claim)), the `--config-dir` of the plan repository's account, else of the account the plan session runs under, else the entry sessions' ([Accounts](../herdr-ide/README.md#accounts)), and `<brief>`; its answer names the `account` and `accountReason`. A newly cut branch gets `gh-merge-base` set to the branch it was cut from, `plan/<slug>` or a stacked parent, without `origin/`; an existing branch keeps its own. Each child started is recorded in `~/.config/herdr-app/backlog/plan-children.json`, with its clone, worktree, branch, entry, terminal and account, for the project manager's [Release](#release); the marker lets the child open its own pull request ([Pull requests](../herdr-ide/README.md#pull-requests)) |
| Tab | labels `herdr.space` (the plan tab's own) and `herdr.tab` (a new one), so the child shows as its own tab under the plan, then `herdr-app do tab.rename` names that tab `<n> - <Title>`, cut to 60 characters, so the sidebar shows the plan's numbering rather than herdr's tab counter (herdr-app refuses a tab it has not seen yet, so the rename is tried up to five times a second apart, each try bounded to 10 seconds; a failed rename leaves the number, answered as `tabNamed: false`, and the start goes on); `backlog.entry` and `claude.session` say which entry and conversation |
| Wait | `hc wait --children any`, which answers on a child's news — a turn ended, it blocked, failed or exited — instead of polling; herdr also types a note into the plan session when a child blocks, fails or exits. A plan session resumed in a new tab still lists the children it started before (`children-call.mjs children`, through the orchestrator's record), and waits on those with `hc wait <parent> --children any`, the terminal they were started under |
| Read, steer | `hc read`, `hc send` (never `--force`: a blocked child waits on the person) |
| Stop | no `--outlive-parent`: ending the plan session ends every child still running |
| Gates | `assets/children-call.mjs manager <owner/name>` at each dispatch reads the repository's project manager heartbeat; ticked within its declared pace plus 10 minutes, the child's brief has it wait on each gate through `wait_gate` — Personal Validation the project manager approves inside the queued work or passes to the person, any other gate is the person's — and carry on to its pull request, which leaves draft by its own run when the project manager approved it and it targets the plan's base (local ADR 0094 §17); otherwise it parks at its first gate and lands a draft, as Claude Desktop's `execute-plan` always does |
| Plan file | after each plan read — `get_plan_items`, or a plan file with its statuses by `read_item` — `assets/write-plan-file.mjs @<answer>` writes `<herdr app home>/backlog/plans/<tag>.json`, version 1 of local ADR 0094 §29: `source` `backlog`, the tag without `+`, the title `--title` gives — the plan file's `plan` entry's, else the `get_planned_work` item's with the tag — `writtenAt` and every other entry as `{ id, title, type, status, effort, after, repo }`, `status` kebab-case (`unknown` when none was read) and `after` the ids it waits on, the plan's entry ids where they resolve. A temp file, then a rename, so herdr's Plan view and Projects never read half a file; the app home is `$HERDR_APP_HOME`, else `~/.config/herdr-app`. `assets/plan-file.mjs` maps, without herdr or the file system. Claude Desktop's `execute-plan` writes no plan file |

The brief, the landing modes, the handoff and the plan checks are
`backlog-tools/resources/execute-plan/assets/`'s,
byte for byte, held by `tests/shared-copies.test.mjs`; `tests/plan-children.test.mjs` drives the
child start against hc's recorded answers, and `tests/plan-file.test.mjs` the plan file.

## The sequencer

`skills/sequencer` is a `delivery.sequencer@1` provider of the `<plugin>:<skill>` form: a
repository whose `.devbook/config.json` binds `bindings["delivery.sequencer"]` to
`{ "provider": "backlog-herdr:sequencer" }` has delivery's flow-runner invoke it once per
operation — `get_configuration`, `start_run`, `next_step`, `complete_step`, `wait_gate`,
`decide_gate` — and read its answer as the MCP tool's. It decides nothing and writes nothing: it
answers inside a flow already past the delivery gate, so it is no flow.

herdr has no request/response transport into a session (`hc send` only types), so the provider is
Backlog itself. Starting a run needs the repository's [project manager](#the-project-manager) to hold
the gates; an operation on a run Backlog already holds is relayed whatever its heartbeat (local
ADR 0094 §28). `assets/sequencer-call.mjs <operation> @<args.json>` sends the operation as a `tools/call`
of the same name and arguments to the app's loopback listener under its "Backlog delivery" grant
(`mcpServer.grants.delivery`, which holds `factory:sequence`), its token through
`hooks/backlog-grant.mjs`, and prints Backlog's answer verbatim, plain JSON or server-sent events.
`wait_gate` long-polls (Backlog waits up to 50 seconds), so it gets 90 seconds, the rest 30.
`repository` is the argument when given, else the checkout's `origin`.

| Case | Answer |
| --- | --- |
| `get_configuration` or `start_run` with no project manager heartbeat for the repository within its declared pace plus 10 minutes (`managerOf`, read through `skills/execute-plan/assets/manager-heartbeats.mjs`) | `{ "unavailable": true, "reason" }`, exit 0 |
| `next_step`, `complete_step`, `wait_gate` or `decide_gate`, whatever the heartbeat | Backlog's answer |
| No delivery grant in `settings.json` (`BACKLOG_MCP_TOKEN` is not a fallback here), or no headers helper | unavailable |
| Backlog not listening, dropping the answer, timed out, answering 401, 403 or any other non-2xx status, or a listener that answers no JSON-RPC | unavailable |
| A JSON-RPC error or a tool result marked `isError` | the tool's error on stderr, exit 1 — never unavailable |

On unavailable the runner walks `.devbook/factory.json` with its local sequencer and holds every
gate in the session. `tests/sequencer.test.mjs` drives the relay against a stand-in listener,
settings file and headers helper.
