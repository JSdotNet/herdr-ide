# backlog-herdr

The herdr half of the Backlog tooling. Install it under herdr beside
[`backlog-tools`](../backlog-tools/README.md), the shared plugin, which its four Backlog skills need;
Claude Desktop installs [`backlog-desktop`](../backlog-desktop/README.md); both may share one `~/.claude`.

It holds six skills, [`orchestrator`](#the-orchestrator), [`project-manager`](#the-project-manager), [`execute-plan`](#execute-plan), [`sequencer`](#the-sequencer), [`pr-walkthrough`](#pr-walkthrough) and [`pr-review`](#pr-review), beside the herdr layout and mods below,
the `start-claude.ps1` launcher and the [pull-request hook](#pull-requests). It is the home of
the parts that only work in herdr — the herdr side of the session-host port local ADR 0038 names —
so a herdr counterpart of `backlog-desktop`'s `execute-plan` or `dispatch-sessions` lands here,
never in `backlog-tools`.

`docs/rehearsal.md` records how herdr behaves on Windows when it drives a Claude Code session,
and `docs/herdr-reference/` the command list and API schema of the herdr versions it was
measured against.

The plugin ships both manifests: `.claude-plugin/plugin.json` for Claude Code and
`.github/plugin/plugin.json` for GitHub Copilot, which lists the skills only — the hook is Claude
Code's. Neither declares a dependency on `backlog-tools`: Claude Code refuses to load a plugin whose
dependency is not installed, and the herdr IDE needs none of it. The mods, the layout, the launcher,
the hooks, `pr-walkthrough` and `pr-review` work with `backlog-tools` not installed: the two review
skills shape their reply per this plugin's own `resources/review-reply.md`, and the
[Agents](#agents) rows of tend-brain and the Goal tracker, whose skills are `backlog-tools`', show
only while it is installed. The four skills that stay with Backlog — `orchestrator`,
`project-manager`, `execute-plan` and `sequencer` — read `backlog-tools`' resources as they run, so
each says to install it and stops when it is missing. A mod still reads a repository's
`.devbook/backlog-tools.json`, a file and not the plugin.

## A mod's grant on Backlog's listener

A herdr mod reaches the Backlog app's MCP listener with `fetch`, under one grant of its own:
**Herdr mods**, scope `herdr:mods` (local ADR 0058 §4). The app makes it on its first start, the
way it makes its Backlog delivery, Question hook, Telemetry and Manager grants, so the person
allows nothing and `install-herdr.ps1` has no grant step. Revoking it on the Agents card cuts
every mod off at once; the app never makes it again. Only the app gives `herdr:mods`: the Agents
card draws it locked, and no agent can ask for it or be granted it.

| The grant may | Through |
| --- | --- |
| Read entries | `find_item`, `read_item`, `list_entries` |
| Read plans and their progress | `get_plan_items`, `get_planned_work` and its alias `get_roadmap` |
| Read goals | `list_goals` |
| Read the session queue and the answers waiting delivery | `list_session_requests`, `list_deliveries` |
| Read session states | `list_sessions` |
| Read delivery runs and their stages. No mod calls them: they read [the run files](#the-run-files); mods installed before 0.58.0 still do | `list_runs`, `get_run` |
| Read devbook chapters, their notes and a record's workflow state. No mod calls them: the Devbook tab reads git and [its own notes](#chapter-notes); mods installed before 0.59.0 still do | `devbook_list_contexts`, `devbook_list_chapters`, `devbook_read_chapter`, `devbook_list_notes`, `list_annotations`, `devbook_get_state` |
| Read the needs-you list | `list_needs_you`: the open questions |
| Read Backlog's repositories: owner/name, alias, clone folder, archived — never a token. No mod calls it: they read [the IDE's own list](#repositories); mods installed before 0.55.0 still do | `list_repositories` |
| Answer a question | `answer_question`, as this desktop |
| Start a session for a prompt entry | `start_session` |
| Post a Devbook note. No mod calls it since 0.59.0 | `devbook_post_note` |
| Pause or resume dispatching | `set_dispatch_paused` |
| Read Backlog's limits on the agents: today's budget, the kill switch, the paused repositories | `get_agent_limits` |
| Stop or release every orchestrating agent | `set_kill_switch` |
| Resume a repository paused after failed sessions | `resume_repository` |
| Note a changed line for a session | `POST /change-notes`, for a Changes mod older than 0.54.0; no mod here calls it |

`devbook_list_contexts`, `devbook_list_chapters` and `devbook_read_chapter` need a Backlog app newer
than v0.1.172: an older one refuses them as `served under no scope`, so the `project-manager` skill
reads no arc42 chapter until the app updates. The Devbook tab calls Backlog for nothing.

Every other tool, every route but `/mcp` and `/change-notes`, and `request_access` answer 403.
`/change-notes` admits `herdr:mods` alone.

This list is one of the three things the plugin still holds to Backlog's source, all in
`tests/backlog-contract.test.mjs`: every tool a mod calls must be on the grant's list in
`src/App/Backlog.Desktop.UI/Mcp/McpModAccess.cs`, and the `run-stages` fence language and its
no-evidence words in `mods/backlog-notify/stages.js` must be the ones `RunStagesFence.cs` and
`ValidationQuestions.cs` write. Both can break a mod when Backlog changes. And the project
manager's `DECISION_RECORDS` and `SPECS` must be `StandIn.DecisionRecords` and `StandIn.Specs`, so
it and the app send the same devbook paths to the person. The test reads Backlog
from `BACKLOG_SOURCE`, else from the checkout the plugin sits in, and skips with neither.
Everything else the plugin once copied from Backlog — its theme, its texts, the always-protected
paths, its devbook test corpus — it owns and follows no Backlog file.

**Obtaining a token.** The grant's id is a label, not a secret, recorded in the app's
`settings.json` — `%LOCALAPPDATA%\Backlog\settings.json`, `Backlog.Debug` for a Debug build —
as `mcpServer.grants.herdrMods`, beside the listener's `mcpServer.port` (5757 when unset). A mod
reads both with `fs/promises` and asks the token broker through the headers helper the app
installs beside that file. A sketch, in herdr's `fs/promises` and `exec` as its `herdr.d.ts`
types them; check the exact shapes there:

```js
import * as fs from "fs/promises";

const home = localAppData + "/Backlog"; // Backlog.Debug, and "--debug" below, for a Debug build
const settings = JSON.parse(await fs.readFile(`${home}/settings.json`, "utf8"));
const grant = settings.mcpServer.grants.herdrMods;
const port = settings.mcpServer.port ?? 5757;

const out = await exec("node", [`${home}/hooks/backlog-mcp-headers.mjs`, "--grant", grant]);
const headers = JSON.parse(out.stdout); // { "Authorization": "Bearer …" }, valid 15 minutes
```

**Storing it.** Keep the token in the mod's memory only, never in `localStorage`, shared state
or a file. Fetch a new one before 15 minutes are up and after any 401. Nothing else needs
storing: the grant id stays in `settings.json`, where the app keeps it.

**Calling.** The listener is stateless MCP over HTTP on loopback; a mod's `fetch` sends no
browser `Origin`, which the listener accepts. One call is one JSON-RPC request:

```js
const reply = await fetch(`http://127.0.0.1:${port}/mcp`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "list_session_requests", arguments: {} } }),
});
```

## The orchestrator

`skills/orchestrator` is the dispatcher of local ADR 0038 for herdr, the counterpart of
`backlog-desktop`'s `dispatch-sessions`: started by hand as `/loop /backlog-herdr:orchestrator` in a
pinned herdr tab, it turns each session request the app queues into a herdr tab and hands each
answer the app accepted back to the tab waiting on it (local ADR 0041). It runs the host-neutral
dispatch assets of `backlog-tools/resources/dispatch/assets/` from its own copies, which
`tests/shared-copies.test.mjs` holds byte for byte, with `hooks/backlog-grant.mjs` beside them.
`assets/herdr-host.mjs` is its adapter for the session-host port; `assets/herdr-call.mjs` runs each
of the skill's steps, so a brief and an answer go from Backlog to herdr without passing through a
model turn.

| Port operation | herdr |
| --- | --- |
| Start | `git worktree add -b herdr/<name> D:/worktrees/herdr/<repo>/<name>` in the clone folder, then `git config branch.herdr/<name>.gh-merge-base <default branch>`, the branch `origin/HEAD` names, which Backlog reads as the run's target (local ADR 0081 §1) and `gh pr create` as the base (a failed read or write is answered as `mergeBaseUnset`, and the start goes on), then `herdr-app do tab.new` with that folder, `argv` running `pwsh -NoExit -File start-claude.ps1 --backlog-unattended orchestrator --backlog-worktree <folder> --session-id <new id>` with the entry-session profile's flags ([Launch settings](#launch-settings); `--permission-mode auto` when none is set) and the `--config-dir` of the account chosen for the clone's `origin` repository ([Accounts](#accounts); none for Default), and the brief as `task` — a plan's brief, which the app writes for `/backlog-desktop:execute-plan`, as `/backlog-herdr:execute-plan` with the same tag and landing (`herdrBrief`), every other brief unchanged; the marker lets the session open its own pull request ([Pull requests](#pull-requests)), and `-NoExit` keeps the launcher's own shell, marked and on the same account, once Claude ends |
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
0080 §1): releasing them is the repository's project manager's ([Release](#release)). Ownership is
by label. Every start passes the worktree to the launcher as `--backlog-worktree
<folder>` ([Claude after a reboot](#claude-after-a-reboot)), which sets `BACKLOG_WORKTREE` in the session's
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

The orchestrator also follows local ADR 0080; `assets/orchestrator-logic.mjs` holds the rules,
herdr's own beside the shared copies, and `tests/orchestrator-limits.test.mjs` drives each
against the fake session host. The skill writes its `check_in` answer to a file and hands it to
every `herdr-call.mjs` step as `--limits <file>`; each step also reads the kill switch and the
paused repositories again from `list_session_requests`.

| Rule | What the orchestrator does |
| --- | --- |
| Kill switch on | `check_in` answers `stop`: the loop ends. A step that finds it on since starts, delivers and routes nothing |
| Day's budget spent | `dispatch` answers `held` with `all: true`: the rest of the queue waits; no fixer starts |
| An entry past its cap | That request answers `held`, `all: false`; the next is looked at. A plan request or a fixer has no cap |
| Repository paused | Its requests and fixers answer `held`; other repositories' start |
| A session dispatched | Reported against its request with the transcript id — what Backlog's count of failed sessions in a row reads — and recorded with the request's repository |
| Sessions at once | `sessions`, 10 by default, passed as `--sessions <n>`, counts entries, plans, fixers and the working child sessions of the plans it started — the `hc ls` rows whose `parent` is a plan's terminal, or one it was resumed away from (`herdr-call.mjs count`'s `children`) — so a wide plan holds single entries back. `herdr-call.mjs room` answers the room left (`roomLeft`: `sessions` less the working sessions — the check-in's `capacity` figure plus this tick's starts, else the host's — the working fixers and the children; none on `hasRoom: false`); `dispatch` answers `no-room` without it, and `red`, `resume` and `mend` start no more than it, a given `[max]` only lowering it |
| Plans at once | `plans`, 2 by default, passed as `--plans <n>`: a plan request answers `held` with `hold: "plans"`, `all: false`, while that many plan sessions it started run; an entry request still starts |
| A red default branch | `herdr-call.mjs red <folder> [max]`, per mend folder before the queue, reads the head of the default branch's check runs and statuses. Red — one settled red, none running — is kept in `orchestrator-red.json` (two hours at most), and every later start of that repository answers `held` with `hold: "red-branch"`, its bot pull requests' fixers too, until a read finds it green. The branch's own fixer, `CI fix <owner/name>@<branch> <commit>`, starts ahead of the queue on a fixed brief from the repository, the branch and the commit alone; at most two per commit, held only by Backlog's kill switch, budget and pause |
| A merge leaves pull requests behind | `herdr-call.mjs mend <folder> [max]`, after the red bot pull requests and with the room they left, lists the open pull requests on the default branch, the repository's own (never a fork's), drafts included, that are behind the default branch's head by GitHub's compare (`gh api repos/<owner>/<name>/compare/<base head>...<head> --jq .behind_by`, whatever the merge state says; a failed compare reads not behind until the next mend), that GitHub reads `BEHIND`, or that are in conflict. Each gets an update fixer, `Update <owner/name>#<number>`, on a fixed brief from the repository, the number and the head commit alone that runs `delivery:update-pr-branch` on its branch, pushes there and stops at Personal Validation for the person: taken in the merge order the project manager last reported (each `pm-call.mjs verdict` records it in Backlog's digest; `mend` reads the newest of the last week's with `list_digest`), the rest oldest first. One with its update fixer or a red pull request's fixer still open is `fixing`; one whose branch a working session of the orchestrator has checked out, or that is recorded against a session it started in the same repository — its worktree had it checked out at a mend, working or parked at Personal Validation — until that session's tab ends, is `watched`; a row that names no repository still watches; and two at one head of the default branch `gave-up` until the next merge. Held by the fixers' limits, a red default branch included; counted among `count`'s `fixers`; recorded as a fixer, so its gate goes to the person |
| A usage limit | `herdr-call.mjs resume [max]` reads the transcript of each session it started (`<config dir>/projects/<folder>/<id>.jsonl`). One that ends on Claude Code's usage-limit message waits until the reset it names — a unix time, or an hour in a named zone — else five hours; then it is relaunched in a new tab on its worktree through `start-claude.ps1 --resume <id>`, its marker kept and under the account recorded at its start, not the clone's current one (a record from before accounts were kept resumes as before), or, while Claude still runs in its tab, sent one fixed line to carry on. A resume is a start under Backlog's kill switch, budget and pause, and the session counts as no failed one. A plan's child sessions are not in these records: the plan session stops on the same limit, and its own Resume reaches each live child (local ADR 0080 §1) |
| Liveness | `herdr-call.mjs idle [minutes]` lists the running sessions with no transcript activity for 30 minutes that wait on no question, in a repository whose project manager has not ticked in 40 minutes (its heartbeat in `~/.config/herdr-app/backlog/project-manager/checked-in/`); the skill `notify`s the person once per idle spell and never stops one |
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

`skills/project-manager` is local ADR 0080 §2's project manager: one per repository, started as
`/loop /backlog-herdr:project-manager <owner/name> [stall=30] [gateProvider=…] [gateModel=…]` from that repository's head row in
the [Projects](#projects) menu, in a pinned tab in its clone folder. It queues nothing — only the
person queues, and the orchestrator starts — and reads the repository's goals and arc42 chapters
1, 2 and 10 only to answer. Each tick:

| Step | Through |
| --- | --- |
| Checks in as the `project-manager` loop kind with its repository, so Backlog shows a stalled project manager; `stop` (the person's, or the kill switch) ends the turn and the loop, `pause` skips the tick. A paused repository holds its sessions' starts, never this tick | `check_in` |
| Answers a waiting question of one of its sessions that the entry, its plan and the chapters settle; Backlog hands the answer to the session (local ADR 0041 §3) | `list_needs_you`, `answer_question` |
| Passes a question that crosses projects — the budget, a cap, capacity, a paused repository, another repository its machine works in — up to the orchestrator as one file in its inbox, in the shape above; next tick it answers the session with the orchestrator's answer, or notifies the person with its reason, and removes the file | `orchestrator-inbox/<id>.json`, `answer_question`, `notify` |
| Leaves a question it cannot settle to the person, on the top bar's bell (`backlog-topbar`) and in Notifications (`backlog-notify`) where it already waits | — |
| Decides each Personal Validation gate Backlog holds for it for one tick (local ADR 0080 §3); Backlog holds no other gate for it, since the delivery engine takes a delegated answer there alone. A gate with no queue approval — every fixer's, any run the person did not queue — goes to the person unjudged. Any other passes the scripted checks first: no protected path (the always-protected list, first copied from the app stand-in's and the `protected` argument's globs) and no decision record or devbook chapter touched — a requirement or invariant chapter excepted, which is proof — against the branch the run targets, no run on the spec lane, its pull request's checks green or else the run's Review, Build & Test and Verify done, today's budget not spent and the entry's spend under its cap; its head commit is read again before the approval goes out. Then a judge in a fresh context — a sub-agent on `gateModel`, or `gateProvider`'s own command line, by `assets/gate-judge.md` — reads the entry, its plan, the diff and its evidence. `facts` and `decide` take `--gate-provider` and `--gate-model`; with neither the judge runs on this session's, and `decide` passes `decide_gate` the provider and model that judged it — the settings, else the judge's own report. It approves through `decide_gate` only when every check passed and the judge found it in scope, with its evidence, and approved; anything else, or a refusal from Backlog, it passes to the person with every reason. It never revises or declines a gate | `list_held_gates`, `get_run`, `git`, `gh pr list`, `decide_gate`, `notify` |
| Watches the sessions the orchestrator started for its repository, fixers included, and the herdr children of a plan session it started there — the entry sessions `execute-plan` runs under the plan's tab, or under one the plan was resumed away from, each whose worktree is in that repository — never a person's own: one with no transcript activity for `stall` minutes (30), or whose run passed one stage three times, is stuck. It reads the run, the entry and the plan and sends one message — a nudge, a fact from the entry or plan, a review finding to look at — to the terminal labelled `claude.session=<id>`, never `--force`, once per stuck spell. A steer never answers a gate, stops a session, changes its brief or runs a command | `list_sessions`, `list_runs`, `get_run`, `hc ls`, `hc get`, `git remote`, `hc send` |
| Follows up a run of one of those sessions, a plan's children included, that ended `blocked`: notifies the person once with why and a proposal to retry, split or drop; the person decides | `get_run`, `notify` |
| Reviews, read only, each open pull request of its repository at a new head commit: its fit to its entry and plan, its readiness — checks, behind its base, conflicts, open review threads — and the open pull requests whose files it overlaps. One verdict per head commit — `ready`, `fix` or `hold`, a `ready` refused for a draft, while GitHub disagrees or while the review threads are unread — recorded against the entry `find_item` names for it as a note — held and handed back until `noted` — and the order to merge in: a stacked parent and an earlier overlapping pull request first, then ready before fix before hold. It never posts to GitHub, approves, marks ready or merges | `gh pr list`, `gh api graphql` (review threads), `gh pr view`, `gh pr diff`, `find_item`, `comment` |
| Moves each entry whose pull request merged into the default branch or a `plan/` branch to Done, as `backlog-tools`' `close-merged` does | `list_entries`, `gh pr list`, `find_item`, `transition` |
| Releases what its repository's finished sessions used ([Release](#release)) | `pm-call.mjs release`: `hc ls`, `gh pr list`, `git worktree`, `docker`, `herdr-app do tab.close` |
| Records every answer, gate decision, steer, verdict, gate passed to the person and follow-up in the app's digest, the one the project manager's loop card shows for the person's local day: an answer, with the line of the entry, plan or chapter that settled it (`settledBy`), and a gate it approves the app records from the call itself; the rest it records through `record_digest` — a steer with its settling line, a verdict with its pull request, head commit and the merge order then. On this machine it keeps only its own state file, `~/.config/herdr-app/backlog/project-manager/<owner__name>.json` (below) | `answer_question`, `decide_gate`, `record_digest`, `list_digest` |

`assets/pm-logic.mjs` decides — the check-in, each question's route, which session is stuck and
whether to steer it, which words a steer may not carry, which run wants a follow-up, a pull
request's readiness, which verdict GitHub allows and the merge order, a gate's scripted checks and
whether it may be approved, which merge closes an entry and each digest line — and
`tests/project-manager.test.mjs` holds those rules and runs `pm-call.mjs` over a stand-in grant,
`gh` and `git`. `assets/pm-call.mjs` runs each step and keeps, per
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
to, so it outlives the plan session's own worktree (local ADR 0080 §2 item 9). One whose tab ended (its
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
is nothing to remove. The kill switch holds it, and so do limits its check-in could not read. It
warns, naming each, of unlabelled containers whose `com.docker.compose.project.working_dir` or
`devcontainer.local_folder` lies inside the worktree, and removes none of them.

It runs under its repository's account, else the long-running agents' ([Accounts](#accounts)), so a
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
| Start | `assets/children-call.mjs start`: the entry branch's worktree under `D:/worktrees/herdr/<repo>/` (`BACKLOG_HERDR_WORKTREES` moves it), then `hc run --bg --keep` from the plan's terminal running `start-claude.ps1 --backlog-unattended plan --session-id <new id>`, the entry-session profile's flags ([Launch settings](#launch-settings); `--permission-mode auto` when none is set), `--backlog-worktree <folder>` when the launcher takes it ([Claim](#claim)), the `--config-dir` of the plan repository's account, else of the account the plan session runs under, else the entry sessions' ([Accounts](#accounts)), and `<brief>`; its answer names the `account` and `accountReason`. A newly cut branch gets `gh-merge-base` set to the branch it was cut from, `plan/<slug>` or a stacked parent, without `origin/`; an existing branch keeps its own. Each child started is recorded in `~/.config/herdr-app/backlog/plan-children.json`, with its clone, worktree, branch, entry, terminal and account, for the project manager's [Release](#release); the marker lets the child open its own pull request ([Pull requests](#pull-requests)) |
| Tab | labels `herdr.space` (the plan tab's own) and `herdr.tab` (a new one), so the child shows as its own tab under the plan, then `herdr-app do tab.rename` names that tab `<n> - <Title>`, cut to 60 characters, so the sidebar shows the plan's numbering rather than herdr's tab counter (herdr-app refuses a tab it has not seen yet, so the rename is tried up to five times a second apart, each try bounded to 10 seconds; a failed rename leaves the number, answered as `tabNamed: false`, and the start goes on); `backlog.entry` and `claude.session` say which entry and conversation |
| Wait | `hc wait --children any`, which answers on a child's news — a turn ended, it blocked, failed or exited — instead of polling; herdr also types a note into the plan session when a child blocks, fails or exits. A plan session resumed in a new tab still lists the children it started before (`children-call.mjs children`, through the orchestrator's record), and waits on those with `hc wait <parent> --children any`, the terminal they were started under |
| Read, steer | `hc read`, `hc send` (never `--force`: a blocked child waits on the person) |
| Stop | no `--outlive-parent`: ending the plan session ends every child still running |
| Gates | `assets/children-call.mjs manager <owner/name>` at each dispatch reads the repository's project manager heartbeat; ticked in the last 40 minutes, the child's brief has it wait on each gate through `wait_gate` — Personal Validation the project manager approves inside the queued work or passes to the person, any other gate is the person's — and carry on to its pull request, which leaves draft by its own run when the project manager approved it and it targets the plan's base (local ADR 0080 §3); otherwise it parks at its first gate and lands a draft, as Claude Desktop's `execute-plan` always does |

The brief, the landing modes, the handoff and the plan checks are
`backlog-tools/resources/execute-plan/assets/`'s,
byte for byte, held by `tests/shared-copies.test.mjs`; `tests/plan-children.test.mjs` drives the
child start against hc's recorded answers.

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
ADR 0081 §8). `assets/sequencer-call.mjs <operation> @<args.json>` sends the operation as a `tools/call`
of the same name and arguments to the app's loopback listener under its "Backlog delivery" grant
(`mcpServer.grants.delivery`, which holds `factory:sequence`), its token through
`hooks/backlog-grant.mjs`, and prints Backlog's answer verbatim, plain JSON or server-sent events.
`wait_gate` long-polls (Backlog waits up to 50 seconds), so it gets 90 seconds, the rest 30.
`repository` is the argument when given, else the checkout's `origin`.

| Case | Answer |
| --- | --- |
| `get_configuration` or `start_run` with no project manager heartbeat for the repository in the last 40 minutes (`managerOf`, read through `skills/execute-plan/assets/manager-heartbeats.mjs`) | `{ "unavailable": true, "reason" }`, exit 0 |
| `next_step`, `complete_step`, `wait_gate` or `decide_gate`, whatever the heartbeat | Backlog's answer |
| No delivery grant in `settings.json` (`BACKLOG_MCP_TOKEN` is not a fallback here), or no headers helper | unavailable |
| Backlog not listening, dropping the answer, timed out, answering 401, 403 or any other non-2xx status, or a listener that answers no JSON-RPC | unavailable |
| A JSON-RPC error or a tool result marked `isError` | the tool's error on stderr, exit 1 — never unavailable |

On unavailable the runner walks `.devbook/factory.json` with its local sequencer and holds every
gate in the session. `tests/sequencer.test.mjs` drives the relay against a stand-in listener,
settings file and headers helper.

## pr-walkthrough

`skills/pr-walkthrough` walks the person through a teammate's pull request before they review it:
what changed and why, as three to seven ordered steps tied to files and lines, talked through in
chat one step at a time. It is user-invoked (`/backlog-herdr:pr-walkthrough <pull request>`),
explains and never judges, posts nothing to GitHub, and never checks out, edits or runs the branch,
so it is no flow and never meets the delivery gate.

`assets/walkthrough.mjs <command> <pull request>` does every read and write; the skill names only
its commands, and a bare number means the checkout's `origin`, read with git, not gh:

| Command | Does |
| --- | --- |
| `read` | the title, description, commits, closed issues, `head`, each changed file's hunks, and whether a walkthrough is saved for `head` |
| `diff [path]` | the diff, put together from the pull request's file list, so it also works past the 300 files GitHub's diff endpoint refuses; a binary or too large file says it has no patch |
| `issues` | the closed issues with their comments, the conversation, the reviews with a body and each line thread with `resolved`, `outdated` and its comments |
| `file <path>` | one file at `head`, its lines numbered, from the contents API |
| `save @<file>` | checks every step's lines lie in one hunk and every hunk is in a step or `rest`, then stores the walkthrough |
| `show <step>` | one saved step with its diff lines |
| `remark @<file>` | checks and appends a remark, `from` `"person"` (the default) or `"review"`, for the `pr-review` skill's own |
| `review @<file>` | checks a [`pr-review`](#pr-review) run's remarks, each on a line of the diff, replaces that skill's undecided remarks with them, keeps every decided one, every one the person edited and every remark of the person, records the run at `head`, and answers how many undecided remarks of each kind wait |

Every gh call goes through `runGh` in its copy of `github-accounts.mjs`, as the
[account chosen for the repository](#github-account-per-repository), and only reads: `pr view`,
`issue view`, `api` GETs and one GraphQL query for the line threads, since only GraphQL says whether
a thread is resolved. The skill writes its own files, the scratch file `save`, `remark` or `review`
reads, in `backlog-herdr-review` under the system temp folder. The script stores, outside every repository, where the herdr
tabs read them:

```text
<herdr app home>/backlog/reviews/<owner>__<name>/<number>/   lower case; the app home is $HERDR_APP_HOME, else ~/.config/herdr-app
  walkthrough.json   { repository, number, head, writtenAt, gist, steps, rest }
  remarks.json       [{ id, head, from, decision: null | "approved" | "rejected", kind, file, line, side, text, drafted?, editedAt?, posted?: { id, url, at } }]
  review.json        { repository, number, head, ranAt, remarks }   the last pr-review run, written also when it found nothing
```

Each file is written beside and renamed, so a tab that polls never reads half of one.
`remarks.json` is changed only through `assets/remarks-store.mjs`, which takes the file's lock
(`remarks.json.lock`, created only when none is there), reads the file again, applies the change to
what it read, writes and lets go. A lock older than 15 seconds is taken over by one writer at a
time, under the guard `remarks.json.lock.takeover`. A guard left behind blocks every takeover, and
with it every change, until it is ten times that old; it may be deleted by hand. The
[Remarks tab](#the-remarks-tab) changes it through a byte-for-byte copy of that module, so a remark
the session saves while the person decides one is kept. A change can be lost in two cases only: a
writer that holds the lock longer than 15 seconds is taken for dead, and three writers meeting at
the instant a left takeover guard is cleared beside a left lock. The walk
and its primer idea are adapted from two MIT-licensed skills; `NOTICE` names them, and no code was
taken from either. `tests/pr-walkthrough.test.mjs` holds the checks, the commands against a stand-in
gh and the storage folder.

## pr-review

`skills/pr-review` reviews a teammate's pull request and drafts the remarks for the person to
decide in the Remarks tab. It is user-invoked (`/backlog-herdr:pr-review <pull request>`), posts
nothing to GitHub, and never checks out, edits or runs the branch, so it is no flow and never meets
the delivery gate. It reads through [`pr-walkthrough`](#pr-walkthrough)'s `walkthrough.mjs`, as the
same account, and saves with its `review` command.

It reads the changed files whole at the head commit with their callers and the repository's own
`AGENTS.md`, `CLAUDE.md` and decision records, and looks, in order, for wrong behaviour and missed
edge cases, broken contracts, security problems, broken repository rules, and tests that no longer
prove what they should; style only under a repository rule the remark names. It skips only what a
comment or an unresolved line thread already says, checks each remark once more against the code, and drops one that cannot
name what goes wrong. Each remark is a Problem, Question or Suggestion on a line of the diff, in one
to three sentences, saved `from: "review"` and undecided, most serious first. A rerun replaces the
skill's own undecided remarks; decided ones and the person's stay. A rerun drafts nothing on the
file, line and side of an undecided remark the person edited: their words stand for it. The match
is on the file, line and side alone, whatever the head: another finding that lands on the same
place after the head moved is dropped as well, and one edited whole-file remark holds back every
later whole-file draft on that file (`mergeReview` in `assets/remarks-store.mjs`, held by
`mods/backlog-reviews/remarks.test.mjs`). `review.json` records each run
and its head commit, an empty one too, and `read` answers `reviewed`: `none`, `current` or
`outdated`.

## Install

Under herdr, inside a session started at the repository root, after `backlog-tools`:

```
/plugin marketplace add .
/plugin install backlog-herdr@jsdotnet-backlog
```

Not in Claude Desktop: there, install `backlog-desktop`.

Claude Desktop and herdr share `~/.claude/settings.json`, so leave `backlog-herdr` off at user
scope — enable only `backlog-tools` and `backlog-desktop` there. Every herdr start goes through
`start-claude.ps1` ([Claude after a reboot](#claude-after-a-reboot)), which hands Claude a
`--settings` overlay whose `enabledPlugins` turns `backlog-herdr@jsdotnet-backlog` on and
`backlog-desktop@jsdotnet-backlog` off, so each host loads only its own plugin. A `claude` started in
a herdr tab without the launcher loads what the user scope enables.

## Pinned mods and layouts

`mods.lock.json` lists every herdr mod and layout the Backlog IDE window uses, and the files beside
them, each pinned so an upstream change never lands unseen. herdr has no mod installer:
`scripts/install-mods.mjs` reads this file, copies each entry into the herdr app home
(`$HERDR_APP_HOME`, else `~/.config/herdr-app`), replacing only what the file names, runs
`herdr-app check` on every mod, and stamps the version it installed in
`<herdr app home>/backlog/mods-version.json`. The person's `install-herdr.ps1` copies the same way;
the [Backlog settings dialog's Mods tab](#mods-update) runs the script when the installed plugin is newer.
Adding or moving a pin is a change to this file.

```
node <plugin folder>/scripts/install-mods.mjs [--plugin <folder>] [--home <herdr app home>] [--herdr-app <path>|none] [--json]
```

A mod's folder is made to match its source: every file written, then the files its source no
longer has removed, inside that folder only; `backlog-area` goes last, since it hosts the dialog.
A `github:` entry is fetched at its pinned commit with `git`. The stamp is written only when every
copy and check passed, so a failed run leaves the update on offer; the script exits 1 then. A mod
that fails its check is already copied and live by then — herdr keeps its old build running while
a new one fails to load — so read the check's output before running the update again.

The file is a JSON list. Each entry:

| Field | Holds |
| --- | --- |
| `kind` | `mod` (a folder, installed as `mods/<name>/`), `layout` (a `.json` file, installed as `layouts/<name>.json`) or `file` (one file, installed as `bin/<name>`) |
| `name` | the folder or file name it is installed under — a plain name, unique per kind |
| `source` | `github:<owner>/<repo>` for a gallery mod, or `local:<path>` for one of ours, relative to this folder |
| `path` | `github` only: the mod's folder or the layout's file inside that repository |
| `commit` | `github` only: the full 40-character commit it is fetched at |

```json
[
  { "kind": "mod", "name": "git-diff", "source": "github:<owner>/<repo>", "path": "mods/git-diff", "commit": "<40-character sha>" },
  { "kind": "mod", "name": "backlog-queue", "source": "local:mods/backlog-queue" },
  { "kind": "layout", "name": "backlog", "source": "local:layouts/backlog.json" },
  { "kind": "file", "name": "start-claude.ps1", "source": "local:scripts/start-claude.ps1" }
]
```

A layout's mods are entries of their own. Every `mods/` folder is a `local:mods/<name>` entry with a
`mod.json` that parses, held by `tests/install-mods.test.mjs`. The `herdr` job of
`.github/workflows/pull-request.yml` runs it on every pull request touching this plugin, beside a
module parse of every `.js` and `.mjs` here and every `*.test.mjs`.

A gallery mod that fails on Windows is copied here at its pinned commit under a `backlog-*` name,
fixed, and pinned as `local:`; its folder keeps the original `LICENSE` (and `NOTICE`, for an
Apache-2.0 project) and says in `CHANGES.md` where it came from and what changed.
[`docs/rehearsal.md`](docs/rehearsal.md) records how each pinned gallery mod behaves on Windows.

| Copy | Derived from | Why |
| --- | --- | --- |
| `mods/backlog-usage` | Power Tools `agent-usage` at `a611f0b` | Windows paths put every project in "Other folders" and left each worktree a project of its own; Backlog adds the Claude accounts, each account's week as far as it is known, and `statusline.mjs`, the statusline reading's writer |
| `mods/backlog-chat` | Herdr Zoo `claude-chat` at `b5f79d4` | Backlog's header and question card ([The chat](#the-chat)); it worked on Windows as it was |
| `mods/backlog-changes` | Power Tools `git-diff` at `a611f0b` | The selected session's diff, and notes on its lines the session reads with a command ([The Changes tab](#the-changes-tab)) |
| `mods/backlog-artifacts` | Power Tools `file-editor` at `a611f0b`, its HTML preview alone | The Artifacts tab ([Artifacts](#artifacts)); its `html-preview.py` found no Chrome on Windows, which keeps it off `PATH` |
| `mods/backlog-sessions`, its `commands.js`, `composer.js` and the / menu in `view.js` alone | Herdr Zoo `claude-chat` at `b5f79d4`, by way of `mods/backlog-chat` | The New session box's / menu ([New session](#new-session)); the rest of the mod is Backlog's own |

## The Changes tab

`backlog-changes` is the first tab of the tool panes: Power Tools Git Diff, following the menu's
selected session (`backlog.selectedSession`), else the focused tab's agent, instead of the focused
pane; while neither names another, the session shown stays. Its tab is drawn while the checkout has
uncommitted files or files on its branch against the base (`changes.js` `hasContent`); see
[the Backlog layout](#the-backlog-layout). It runs git at the top level of the
folder the session works in now, so a session that moved into a flow's worktree is followed there:

| Folder | From |
| --- | --- |
| 1 | the latest main-thread `cwd` in its transcript (the terminal's `claude.session` label), Git Bash's `/d/x` read as `D:/x` |
| 2 | the `cwd` its `~/.claude/sessions/<pid>.json` records |
| 3 | its pane's folder, else its terminal row's |

It names the repository from that checkout's `origin` and looks again every 15 seconds. A switch
in the header shows one of two parts, each with its file count:

| Part | Shows |
| --- | --- |
| **Uncommitted · N** | what is staged, not staged and untracked, as upstream's working tree |
| **Branch vs <base> · N** | what the branch committed since its merge base with `<base>`, as upstream's branch review: `origin/<base>` of the branch's pull request (`gh pr view`, asked at most every 5 minutes), else `origin/HEAD`, else `origin/main` |

The committed part shows by default when nothing is uncommitted, and is left out on the base
branch itself and on a detached HEAD; a part the person picked stays picked while the same session
is followed. Nothing followed leaves the pane empty. Commits, stage and revert are upstream's.

A [pull request's page](#a-pull-requests-page) is followed instead of any session: the pane shows
`refs/backlog/reviews/<number>` against `refs/backlog/review-bases/<number>` from their merge base,
the branch source above, titled `#<number>` and *Pull request vs <base>*, once the page has fetched
it into the clone (`backlog.reviewChanges`). Until then it says *Fetching the pull request…*; without
a clone folder *This repository has to be cloned to see the diff here. Set its clone folder in
Backlog settings, Repositories.*; a failed fetch says why (`changes.js`
`reviewShown`). A fetch that fails when the account's token could not be read also says which
account to sign in, and its message never holds the token nor the header value git was handed for
it (`mods/backlog-reviews/review.test.mjs`). The words *Fetching the pull request…* and a remark's
kinds are written once per mod and held equal by that test; the Menu's stack id by
`reviews.test.mjs`. A re-pick fetches again and a new head is shown again; **Edit file** is not offered,
since the clone's working tree holds another branch. A step clicked in the page's
[Walkthrough tab](#the-walkthrough-tab) (`backlog.reviewJump`) shows its file scrolled to its lines,
marked in the accent colour, on the old side for removed code (`changes.js` `jumpRows`); a remark
picked in the [Remarks tab](#the-remarks-tab) does the same for its line and draws the remark under
it — its kind, line and decision, then its words (`withRemark`). A click on a line of the pull
request's diff opens *Your remark*: the line, its side when a split row has two, a kind (Problem,
Question or Suggestion) and the words; **Add remark** saves it already approved into `remarks.json`
through `backlog-reviews`' `remarks.mjs` (`own-remark.js`). It never becomes a note for a session.

A plan session — its tab titled `<tag>:execute-plan`, or its command running `execute-plan +<tag>`
— does its work in its entries, so its own checkout is no guide. It gets a third part, preferred
while nothing is uncommitted: **Plan · N**, what `origin/plan/<slug>` (the `integrationBranch` in
`.devbook/backlog-tools.json` when it sets one) committed since its merge base with `origin/HEAD`,
else `origin/main`; it appears once that branch exists on `origin`. A project manager
(`backlog.agent=project-manager`) changes no files, and the pane says so instead of showing the
clone's diff.

A click on a line of a session's uncommitted diff opens a note editor: the line, the side when a split
row has two, and the note. The mod keeps its notes itself: it needs neither the Backlog app nor a
GitHub remote, only `node`. **Save note** adds it to one file, outside every repository, which also
holds the notes the [Devbook tab](#chapter-notes) leaves on a chapter:

```text
<herdr app home>/backlog/change-notes.json
  [{ id, kind?, repository, worktree, branch, head, path, side, line, section?, heading?, quote,
     body, terminal, session, entry, createdAt, sentAt, state: "open" | "resolved", resolvedAt }]
```

A note on a line has no `kind`, as every note kept before 0.59.0, `side` `"old"` or `"new"` and a
`line`; `head` is the commit the diff was read at and `quote` the line's text. A note on a chapter
has `kind: "chapter"`, `side` and `line` null, `section` its heading's slug and `heading` its text
(both null for the chapter as a whole), and `quote` the words it was left on. Each tab lists its own
kind. The file is changed only through the mod's `change-notes.mjs`, with the lock and rename of
[pr-walkthrough](#pr-walkthrough)'s `remarks-store.mjs`, copied byte for byte. Every open note is
kept, and the last 200 resolved ones.

| `node change-notes.mjs` | Does |
| --- | --- |
| `add` | keeps a note; refuses a path outside the repository, a line under 1, a side not `new` or `old`, and an empty note or one over 8000 characters |
| `add --kind chapter` | keeps a note on a chapter, at `--section <slug>` (with `--heading`) or the chapter as a whole; refuses a section that is no heading's slug |
| `read --id <id>` | prints the note as JSON |
| `sent --id <id>` | marks it sent |
| `resolve --id <id>` | marks it resolved |

The session's notes list under the diff, also after a herdr restart: those left on its transcript,
or on its terminal in the same worktree. **Send to session** types one line into the session's
terminal (`hc send`). It names the file, the line and the note id, and gives the `read` and
`resolve` commands in full. Any session on this computer can run them from any folder. The note's
words never go through the terminal or a clipboard. Once the session resolves a note, the list says
*Resolved*, within 2 seconds while the tab shows.

In the branch part a click on a changed line keeps upstream's review notes, copied to the
clipboard, instead.

The model is `changes.js` and `change-notes.js`, each held by its test file; `CHANGES.md` lists
what differs from upstream. `backlog-devbook` carries a copy of `change-notes.js`, byte for byte,
held by `tests/shared-copies.test.mjs`.

## The chat

`backlog-chat` is the Session area's Chat view: Herdr Zoo's `claude-chat` with the design's Chat
artboard on top. It shows the session picked in the menu (`backlog.selected`) until focus moves to
another tab, then the focused tab's Claude, as the original does.

| Part | Shows | From |
| --- | --- | --- |
| Header | the session's title with its prefix (`RESEARCH`, `PLAN`, `+PLAN`, …) in the accent colour, then `Claude Code · <repository> · <state>` | for a session the orchestrator or execute-plan started (labelled `backlog.request` or `backlog.entry`), herdr's tab name, else its terminal's or pane's name; for any other, Backlog's `list_sessions` title, else herdr's title; the repository is `list_sessions`' resolved, else recorded, else herdr's space name; herdr's terminal state, `needs you` while a question waits |
| Chat / Terminal | the switch between the chat and the tab's terminals | the layout's `views` stack, unchanged |
| Question for you | the first open question Backlog holds for the session, with its choices and, when it takes them, words | `list_needs_you`, subject `sessions/session/<transcript id>` |

The card answers through `answer_question`, as the Notifications page does, so Backlog hands the answer
to the session's waiting hook (local ADR 0041) and a question answered on the phone or in the
Backlog app drops off the card on the next read. The chat reads Backlog about every 5 seconds while it
shows, and not at all while the bell's `backlog.needsYou` lists nothing for the session.

Files go with a message as attachments, shown as chips over the box, each with its **×**, and a
**Remove** that drops them all:

| You | Attaches |
| --- | --- |
| drop files on the chat (not on a sub-agent's view) | each file, where it is |
| Ctrl+V with files copied in Explorer | each copied file, where it is |
| Ctrl+V with an image on the clipboard | the image, saved as `%TEMP%\backlog-herdr\<tab id>\paste-<n>.png` |

Each goes to Claude as a line after the text, `[Image: <path>]` or `[File: <path>]`, and stays with
the text when the message waits in Claude's queue. A dev container's Claude gets each file
`docker cp`-ed into its `/tmp` and that path instead. Claude may ask to read a file outside its
working folder. Removing a saved image before it is sent deletes it; the rest of a tab's folder goes
once the tab is closed (New session's sweep, below). The clipboard is read with .NET through
PowerShell, so pasting needs Windows; elsewhere a local Claude still takes an image on its own paste
key, and dropping works everywhere. herdr tells a mod nothing while a file is dragged over it, so
the chat does not light up until the drop. The logic is `attachments.js`, a byte copy of
`backlog-sessions`' (`tests/shared-copies.test.mjs`), held by `attachments.test.mjs` there.

Clicking an image's chip, here or in New session, opens the image viewer (`image-viewer.js`, a
dialog of `backlog-chat`) on it, fitted to the dialog and never past 100 %, ready to draw: freehand
strokes in red, yellow, green or blue, with **Undo** and **Clear**. **Save** burns the strokes into a
new `%TEMP%\backlog-herdr\<folder>\<name>-annotated[-n].png` at the image's own pixel size, which takes
the chip's place; a saved paste it replaces is deleted, a file of the person's own is never written.
**Cancel** or Esc changes nothing. Every image path the conversation names — the `[Image: …]` lines
of your messages, and an image a tool call read, wrote or printed — shows as a link under its row
that opens the same viewer, view-only; its **Annotate** draws on a copy that Save attaches to the
next message. A path that is gone shows a message in the viewer. Drawing needs Windows (the save is
System.Drawing through PowerShell); viewing works everywhere. `image-view.js` holds the path
finding, the fit and the strokes (`image-view.test.mjs`).

A `/` at the start of the box or after a space opens the / menu: Claude's commands, then every
skill the transcript's skill listing names, a plugin's as `plugin:skill` (`backlog-tools:catch-up`)
and those listed without a description too. The skills on disk for the session's folder give a
listed skill with no description its own and stand in until the transcript has a listing; the
listing's names win. The menu ranks an exact name or the part after the colon first, so
`/catch-up` finds `backlog-tools:catch-up`, then names starting with what's typed, then the part
after the colon starting with it, then names containing it. It shows 8 rows and ↑ ↓ scroll
through every match; Tab or a click fills the name in with a space after it, and so does Enter
further into the message, but Enter on a `/` that starts the box runs the highlighted entry at
once, as Claude's own menu does. Esc closes it.

The **+** left of the box opens a menu:

| Item | Does |
| --- | --- |
| Add files or photos | herdr's file picker; each file goes in at the caret as an `@` reference, quoted when its path has a space |
| Add folder | herdr's folder picker, then sends `/add-dir <folder>`, which Claude confirms in its terminal |
| Slash commands | puts a `/` at the caret and opens the / menu |
| Plugins | each enabled plugin with its skill count; one picked lists its skills, each list with a back row, and a skill picked puts `/plugin:skill ` in the box |

In a dev container session Add files and Add folder are off, their tooltip saying why: the
container cannot see this machine's files, and the skills on disk are not read. Whenever no
plugin was found on disk, a dev container always, Plugins groups the listing's namespaced skills
instead; it is off while neither has one. The composer's model is
`composer.js` and the disk discovery `skills.js`, held by `composer.test.mjs` and
`skills.test.mjs`; `backlog-sessions` holds a byte-for-byte copy of each.
A sub-agent's card opens its conversation, but a delivery run's (`delivery:flow-runner`) opens
[the Delivery tab](#the-delivery-tab), which shows the run of the session the chat shows. It reads
**Delivery ›**, works while the run does, and expands a collapsed tools column first. Where the
tab cannot be shown, the tools column or the tab turned off in Layout settings or another area full
screen, it opens the conversation as any other card does; the running sub-agent chips over the box
always do. `delivery-card.js` decides, held by `delivery-card.test.mjs`.

Left of the model / effort dropdown at the right of the box, a chip names the session's permission
mode in New session's words, `Auto ▾`, and switches it for this session only:

| Mode shown | From, first found |
| --- | --- |
| the live mode | Claude's footer under its prompt box (`⏵⏵ accept edits on`, `⏸ plan mode on`, `⏵⏵ auto mode on`; no mode line is Manual), read every tick while Claude waits; a quoted mode line in the history above the box never counts |
| the last mode sent in | the transcript's last user line's `permissionMode` |
| the launch mode | `--permission-mode` on Claude's command line |

A pick presses Claude's own **shift+tab** through `hc keys`, one press at a time, reading the footer
after each, until it shows the mode picked; after a full round without it the chip stops and says
"Couldn't switch to …: look at the Terminal". While it switches the chip reads `Plan…`. It offers
the modes the cycle reaches: Manual, Accept edits, Plan and Auto, always — on an account without
Auto the pick stops with that note. Don't
ask is set at launch only: it shows while it is the mode, switching away is allowed, and the cycle
cannot come back to it. Bypass permissions is never offered. The chip is off while a box of
Claude's is open ("Close the box in Claude's terminal first") and while a model / effort pick or a
read of the model list runs: one run of keys per terminal. A dev container's Claude switches the
same way.

While Claude works or asks, the chip and the model / effort dropdown queue a pick instead of
sending keys: the list's footer says "A pick now applies when Claude stops", the control reads the
queued value, `Plan · after this turn` or `Sonnet 5.5 · high · after this turn`, with the live one
in its tooltip, and the queued row carries a dot beside the live row's ✓. A later pick of the same
kind replaces it; picking the live value, or the Cancel row the kind's list shows while one is
queued, takes it back. Picks are kept per agent and survive a switch to another session and back.
Claude counts as stopped when herdr says so, or when herdr still says working but Claude's screen
shows its turn over — the `✻ Worked for 50s · done 9:24 PM` line under its last spinner, as a
Monitor or another background task leaves it (`screen.js` `turnOver`); the orchestrator's Monitor
runs between all its ticks. Once Claude has stayed stopped for two ticks, with no box of its own open and no other pick
running, they apply one at a time through the same pick as a click, model first, then effort,
then mode; a pick already equal to the live value is dropped without keys, and a failed one shows
its note and is not retried. They apply only while their session is the one the chat shows, and
are dropped when its agent closes or moves to another address. With no Claude found in the tab
nothing is queued or applied: its shell would get the keys. `deferred-picks.js` holds the
rules, held by `deferred-picks.test.mjs`. Leaving Don't ask changes what
[`hooks/pr-policy.mjs`](hooks/pr-policy.mjs) does for a session no plan or orchestrator started: a
`gh pr create` it denied there now asks the person. `screen.js` reads the footer and the command
line and lists the choices, held by `screen.test.mjs`.

The chips at the right of the chat header's subtitle line, before search and ⚙, set per group of
tool calls whether its rows show (the chip lit in the accent) or collapse (dim); a click flips one,
its tooltip names the group's tools, and nothing is hidden. Every chat follows them (`chat.look`'s
`groups`). In a pane too narrow for them beside the title, they move to a line of their own
under the header, wrapping right-aligned onto more lines rather than cutting a chip. A fork note
in the header truncates instead of moving them.

| Chip | Calls | By default |
| --- | --- | --- |
| (none) | messages: yours, Claude's, notes and its questions | always shown |
| Failed | any call whose result is an error, whatever its tool | Show |
| Changes | Edit, Write, MultiEdit, NotebookEdit | Show |
| Agents | Agent (Task) | Show |
| Commands | Bash, PowerShell, BashOutput, KillShell | Collapse |
| MCP | every `mcp__` tool, Backlog's included | Collapse |
| Reading | Read, Grep, Glob, WebFetch, WebSearch, LSP, NotebookRead, the MCP resource tools | Collapse |
| Other | the rest: Skill, ToolSearch, Monitor, the Task list tools, … | Collapse |

Consecutive collapsed calls fold into one row, `▸ 7 steps · 3 commands · 4 reading`, that a
click opens in place, in the last turn, each earlier turn's reply, an earlier turn once opened, and
a sub-agent's conversation. A search hit inside one opens it, and a folded one says how many hits
it holds. The Reset at the chips' end, there while a group differs from its default, takes the
defaults for the groups alone; the ⚙ Reset leaves them. A look saved with the old Tool calls: Hide
collapses every group. `filter.js` holds the groups, the chips' words and placement, and the runs,
held by `filter.test.mjs`.

Claude's text keeps its line breaks, as the terminal shows them: a multi-line report, such as the
orchestrator's end-of-tick report, reads a line each. Code blocks (in a list item too), code spans,
HTML blocks, tables, lists and headings are left as written (`markdown.js`, held by
`markdown.test.mjs`).

`mods/backlog-chat/CHANGES.md` lists every change to the original.

## The Activity pane

`backlog-session` is the Activity pane, the design's SessionSidebar artboard, named as
Claude Desktop names its side panel: what the session
shown in the chat is working on. It is pinned on the right of the Session area, inside its column
under the Session header: the `activity` block beside the `views` stack in the `session-body` row,
232 px wide to start and dragged between 200 and 420 px by the divider on its left. It has no header,
rail or card of its own: its sections lie flat on the session's canvas, and that 1 px divider is its
edge and its drag handle. It shows the session the Session header names: the session picked in the
menu (`backlog.selectedSession`) while focus stays on its tab, else the focused tab's agent
(`mods/backlog-session/session.js` `followedSessionAddress`, the rule of
`mods/backlog-area/scope.js`). The Session area's pages, the Notifications page and a pull
request's, are about a question or a pull request, not a session, so the pane is hidden there: the
Session header hides it as a page opens and shows it again once the pages are left, only when a
page hid it (`backlog.activityHeld`, `PAGES` and `activityOnPage` in
`mods/backlog-area/buttons.js`), so a pane the person hid stays hidden.

The Activity button at the right of the Session header (`backlog-area`'s `activity` header button,
`props.activity` on `session-head`) shows and hides the pane with `layout.toggle` on its node, as
Collapse does an area, and reads as selected while the pane shows (`activityButton`,
`mods/backlog-area/buttons.js`); the Notifications page draws no such button. herdr keeps the pane shown or hidden, and its width, across
restarts as it keeps every click on the layout. The pane is part of the Session column, so the
Session area's full screen keeps it, and the button, there; another area's full screen hides it
with its column and leaves its own state for the way back. `tests/layout.test.mjs` holds the node,
the button and both.

| Section | Shows | From |
| --- | --- | --- |
| Backlog entry | the entry's title and type (the metadata line's first token: `prompt`, `task`, …), and under them its status with the time the session last read it, "In progress · as of 20 Dec 14:32" | the transcript alone, never Backlog: see below |
| Environment | the worktree the session started in and its branch, each with a copy button | herdr's pane, else the transcript's `gitBranch` and first `cwd` |
| Tasks | the task list, done, now and to do | the transcript's `update_plan` (the Code tab's plan), `TodoWrite` and `TaskCreate`/`TaskUpdate` calls |
| Context | as Claude Desktop's Context view: "N% used", used / window and the auto-compact point, a stacked bar, a row per category — System tools, MCP tools, Messages, Memory files, System prompt, Skills, MCP server instructions, Custom agents — then the autocompact buffer and free space; MCP tools, Memory files, Skills and Custom agents open in place to their names; the deferred tools' counts on a "Not in context" line; the compactions so far. Clicking the heading folds the section to it, "N% used" kept; it opens expanded | see below |
| Outputs | the artifacts the session published, each a link | the transcript's `Artifact` publishes and the url each answered |
| Changes | the lines added and removed, and the files touched, against the base; then the pull request: `#N` as a link, a Draft, Open, Merged or Closed chip, and the repository; a pull request that appears while the pane watches reads "Pull request #N opened" on a tinted row for ten minutes | `git diff --shortstat` from the merge base with `origin/<pull request base>`, else `origin/HEAD`, uncommitted edits included, every 10 s, nothing fetched; once the checkout matches its base, the pull request's own counts from GitHub. The pull request a `link_change` or `gh pr create` named, in the main thread or a sub-agent's, else the one GitHub has for the branch, else the first one the entry's text links; its state from GitHub |

The session is the terminal's `claude.session` label, else the Claude found in its process tree
(`~/.claude/sessions/<pid>.json`), looked up again each minute so a `/clear` moves it to the new
transcript. Its transcript under `~/.claude/projects/` is read every 2 seconds while the window
shows, a new part at a time. `mods/backlog-session/session.js`
folds the transcript, held by `session.test.mjs`. A dev container's Claude is not followed.

The entry section works with the Backlog app closed. Which entry: the one the transcript names, by its
`link_session` call or else a pasted `entry \`<id>\`` marker; with neither, the terminal's
`backlog.entry` label. What it says: the newest answer the main thread got about that entry from
`read_item`, `find_item`, `transition`, `comment` or `set_blocked`; an entry only pasted shows the
title and type under its marker, and no status, since the pasted one is as old as the copy. With no
title known the row reads `Entry` and the start of its id. A change made outside the session shows
once the session reads the entry again.

The pull request is also read off the session's sub-agent transcripts, `<session>/subagents/*.jsonl` beside
its own, each a new part at a time and skipped while its size holds, until the transcripts name one;
their lines count for the pull request only, never for the entry, Tasks, Context or Outputs. Its state comes from `gh` in the
session's checkout (`git rev-parse --show-toplevel` of its folder): `gh pr view <n>` for the one the
transcripts name, else `gh pr list --head <branch> --state all --limit 1`, else `gh pr view <n>` for
the one the entry links, kept only when it is that same pull request. GitHub is
asked at most once a minute per checkout and branch, and at once after either thread runs
`git push` or `gh pr create`; a missing or signed-out `gh`, or a failure, leaves the row as the
transcripts have it, "No pull request yet" when they name none.

The Context section reads the main thread only; a sub-agent's request and reply never count.

- **Used** is exact: the input, cache-read and cache-creation tokens of the last main-thread reply,
  without its output, or what the last compaction kept.
- **The window** is the auto-compact window, as Desktop shows it; the model's own window and where the
  figure came from are in its tooltip. The first of these answers: props `{ "contextWindow" }`; the
  settings — `modelSettings["<model>"].autoCompactWindow`, then `autoCompactWindow`, capped at the
  model window, and `env.CLAUDE_CODE_DISABLE_1M_CONTEXT` for 200K — in the session folder's
  `.claude/settings.local.json` and `.claude/settings.json`, then `~/.claude/settings.json`, read
  once a minute; the last auto compaction made under the current model, its `preTokens` plus the
  33K buffer snapped to 200K, 400K or 1M (one with no recorded model never past the model window,
  one under this very model raising it, as a `[1m]` session whose id lacks the suffix does); else auto, 400K for a model
  with a native 1M window or a `[1m]` id and 200K for the rest. A context already past the auto
  window moves it a tier up. Only the layout and settings read "Set"; the rest read "Auto". A
  `--autocompact` flag, a launch environment variable or managed settings are never read: a
  compaction only lets the mod infer the nearest of those three tiers, not the exact value set.
- **The categories** (≈) are counted from characters — the latest main-thread `api-request-shape`'s
  system prompt and loaded tools, and the `instructions`, `skill_listing`, `mcp_instructions_delta`
  and `agent_listing_delta` attachments — and scaled down so they never exceed the first request's
  measured tokens; Messages is the rest. The counts are exact. A line the transcript lacks drops its
  row; without a request shape the section shows the total alone.
- **Deferred tools** are counts only, from `deferred_tools_delta`: the transcript names them, never
  their size.

## The Devbook tab

`backlog-devbook` is the Devbook tab of the tool panes, the design's Devbook artboard. The tab
follows the session Changes follows: the one picked in the menu or in Notifications
(`backlog.selectedSession`) while its terminal lives, nothing for a question with no live terminal,
else the focused agent, else the session it shows while its terminal lives (`devbook.js` `tabAddress`);
another session's *This session* list is read afresh. It reads that session's devbook the way the
desktop app does, from the Markdown in the session's worktree (its pane's folder, else its
terminal's), and draws it as soon as it opens. Its tab is drawn while *This session* lists a
chapter for any reason — Referenced, Changed or Noted, or, for a project manager, read by it
(`session-list.js` `hasContent`) — and, for a question,
when its evidence names the devbook. With no folder known it says so rather than waiting. It calls
the Backlog app for nothing; where the app is installed, its links open it. Parsing the chapters and their delivery states runs
in slices of 10 ms: herdr stops a script turn that runs too long, and a whole devbook in one turn
is more than that; a read still busy after two minutes was stopped, and the next tick starts again.

For a plan session, "This session" lists the `.devbook` files `origin/plan/<slug>` changed since its
merge base with the default branch, and those each entry branch on `origin` (`<slug>/<id>`) changed
against the plan branch. For a project manager, the tree is the default branch's and "This session"
lists arc42 chapters 1, 2 and 10, the ones it reads.

| Part | Shows | Through |
| --- | --- | --- |
| Bar | one 40 px row, the design's Compact artboard: the area menu's button (the picked area's glyph, name and count), the search, and the delivery-state filter's button, badged with how many states are off; the filter is not drawn for a view area | — |
| Area menu | Domain, arc42, ADR, C4, Quality, Tech, Design, AI, each with its chapter count — C4 and Quality marked as views. One area is always picked, and there is none of everything: the tab opens on the area of the session's first related chapter, else Domain, until the reader picks one. Only the picked area's chapters are read; the others are counted from the file list, and while a search is typed only the picked area is counted. Domain, arc42, Tech, Design and AI lead with the desktop's `DevbookAreaIcon` glyph — Lucide's boxes, landmark, cpu, palette and sparkles — drawn at 14 px as a stroke SVG | `area-<key>.svg` beside the mod |
| Search | filters the picked area's list to the chapters whose name or path holds every word | — |
| States | the filter's popover: Built, Building, Planned and Drift toggles with their counts; a state toggled off is struck through and its chapters, requirements and invariants leave the list | the delivery states below |
| This session | a 30 px strip under the bar: a teal dot, "This session", the session's name and its entry's title and how many chapters relate, and an "Only these" toggle that narrows the list to them. Pressed, it unfolds into each chapter related to the session with an 8 px dot in its sync verdict's ink — the header badge's verdict, none when it has none — and a chip per reason | see below |
| Body | one region under the strip, its scrollbar always drawn: the picked area's list; an open chapter, under a back bar that returns to the area; the C4 view; or Quality's proof per boundary | — |
| List | the picked area's subfolders and chapters, the domain by context, then by aggregate (Task: Domain, Model, Invariants, Features, Requirements); arc42 holds its C4 chapters and its quality chapter, ADR its decision records; each row with its kind tag, its status in the desktop's word and tone, a 64 px built/building bar with `built/total` on a requirement or invariant row and on a closed group, its open notes, and a 7 px teal dot on a chapter related to the session and on each group holding one | `git -C <worktree> ls-files .devbook` (tracked and untracked, ignored files left out), the picked area's chapters read with `readTextFile`; read again every 30 seconds and when another area is picked |
| Quality | the desktop's Quality tab: a boundary picker — Architecture, then each bounded context, each with how many of its claims block the next testing level — over the boundary's proof: the trace's commit, run and testing level, the blocking count, the testing-level ladder, a bar per kind of claim by highest linked level, its shape, then its claims grouped by the first flag that blocks them, each row with its level chips, proof mark and level-tagged flags. A claim opens its chapter's Requirement view at that rule, its card shown | the latest `trace.json` on `origin/evidence/main` (else `evidence/main`), `git show` from the session's checkout; the domain requirements and invariants files and arc42 10 with `readTextFile`; `mods/backlog-devbook/quality-proof.js` ports `Backlog.Modules.Devbook/Quality`, held by `quality-proof.test.mjs`; an untraced claim carries no `no run` or `stale run` flag, since herdr has no scenario catalog to check runs against |
| Notes | each chapter's open notes, left from any worktree of the repository; in the reading pane, each section's too — see [Chapter notes](#chapter-notes) | `<herdr app home>/backlog/change-notes.json`, read every 2 seconds and at once after a note is saved or sent |
| Chapter header | the chapter's path in mono 11 px, its kind tag and title, then a chip row: its status, its sync verdict, the session's reasons and its open notes — see below | the chapter's own `meta`, the verdicts, "This session" and the note counts |
| Chapter | the chosen chapter's body as Markdown, selectable, below the title and `meta` block the header draws; above it, a "changed here" mark for each heading the session's worktree added or renamed | `readTextFile` from the worktree, else `git cat-file blob` from the default branch, into `TextView.markdown`; the headings against `git show <merge-base>:<path>`, a renamed chapter's at its old path |
| Links | LINKS at the chapter's foot: a chip per C4 element, citing decision, related and depends-on chapter and referencing entry, then Open in Backlog — see below | the tree's chapter models, the open entries of the sessions in herdr and the session's; an entry chip and Open in Backlog only where the Backlog app is installed: its `settings.json` is in `%LOCALAPPDATA%\Backlog` or `Backlog.Debug` (`backlog-app.js`) |
| Note box | opens on a selection while the tab follows a session in a worktree; it names the section the selection starts in, and Save note keeps the note for that session — see [Chapter notes](#chapter-notes) | `change-notes.mjs add --kind chapter` |
| Notes bar | over the footer, while the session followed has chapter notes: each note's words and place, with Send to session, then *Sent* or *Resolved*; a click on the place opens its chapter | the same file |
| Footer | the repository and where the list was read — `worktree <folder>`, or `Default branch · origin/main as of <date time>`, when the remote's branch last moved here | the reflog of `refs/remotes/origin/<branch>` |

What reaches across areas — a decision record's touches, the quality chapter's journeys, the C4
view's DOCUMENTED BY and the LINKS row's reverse scan — reads every chapter of the worktree on its
first need (opening a record or the quality chapter, picking C4) and holds them five minutes; until
then the LINKS row scans the picked area alone.

A project manager, and a worktree with no chapter under `.devbook/`, read the default branch with
git instead: `git ls-tree -r <origin/HEAD, else origin/main> -- .devbook` for the tree and
`git cat-file blob` for each chapter, held per commit and per blob, so the list is what was last
fetched, never newer. The footer says `Default branch` and when that ref last moved; neither has a
`.devbook/` folder there, and the tab says so in place of the list. Only `.devbook/` is read,
not a root-level legacy folder. `mods/backlog-devbook/default-branch.js` holds it, held by
`default-branch.test.mjs`. The repository is the worktree's GitHub `origin`; a worktree without
one still draws its devbook and takes notes, counted for that worktree alone.

A chapter is related to the session for any of three reasons, each a chip in its own colour; one
the session only read is not:

| Reason | When | Colour |
| --- | --- | --- |
| Referenced | the session's Backlog entry names it in its Devbook references, a `#brain:` one never | `#F2C14E` |
| Changed | the worktree changes it against where it left the default branch: `git diff --name-status -M <merge-base> -- .devbook` (committed or not) and `git ls-files --others --exclude-standard -- .devbook`, the merge base taken with `origin/HEAD`, else `origin/main`; with no merge base, the untracked files alone | `#7FD1C1` |
| Noted | an open note on it was left for this session | `#F0A868` |

The entry is the one the session's transcript names, by its `link_session` call, else a pasted
`entry` marker with the title on the line under it; its title, status and Devbook references are
those its `read_item`, `transition` and `set_devbook_references` calls last answered, so the tab
never asks Backlog for it. `mods/backlog-devbook/session-facts.js` folds each transcript, held by
`session-facts.test.mjs`. The session is the
terminal's `claude.session` label, else the Claude in its process tree. The list is read just after
the tree, then every 30 seconds and after a note is saved, sent or resolved — each tick while a
long transcript is still being read, 4 MB at a time — and the open chapter and its marks are read
again with it. Entry and chapter text is drawn as text, never run.
`mods/backlog-devbook/session-list.js` holds the
reasons and each row's verdict dot (`rowVerdict`, the header's `chapterVerdict` in `verdictTones`'
ink), held by `session-list.test.mjs`; `claude-session.js` finds the session and its transcript.

Every chapter the reading pane opens has the same frame, the design's Adr and Arc42 artboards; a
requirements or invariants chapter (the Requirement view), a decision or debt record (the Adr
artboard), the quality chapter (the Quality artboard), a model chapter (the Model artboard) and
every other numbered arc42 chapter (the arc42 view) each have a body of their own, below, and every
other kind reads as Markdown. In the arc42 view and in Markdown, Mermaid sequence and state diagrams
draw in place of their source, and class diagrams outside a model chapter (the Diagram artboard,
below).

A section with open notes carries their count in the orange badge the tree row carries for the
whole chapter: in Markdown, the body is drawn a section at a time from each such heading, the
heading as a row at its level's size with the badge beside it and the words under it still
selectable Markdown; in the arc42 view, on its row of IN THIS CHAPTER. The counts are a section's
open notes, a note on the chapter as a whole counting for none. A note stays on the path it was
left at: a chapter renamed afterwards starts with none. `mods/backlog-devbook/section-notes.js`
counts them and splits the body as pure functions, held by `section-notes.test.mjs`.

### Chapter notes

A note on a chapter is for a session: the one the tab follows, which handles it as it handles a
note on a line in [the Changes tab](#the-changes-tab). It never reaches the Backlog app, and
Backlog's own Devbook notes do not show here. Selecting words opens the note box; it names the
section the selection starts in (`devbook.js` `noteSection`: the last heading at or before it, else
the chapter as a whole). **Save note** runs `backlog-changes`' `change-notes.mjs add --kind chapter`
with the session's terminal, transcript, entry, worktree, repository, branch and HEAD commit and the
selected words as its quote, into the Changes tab's file, so both tabs keep one list through one
script. With no session followed, or none in a worktree, the box says so instead.

The session's chapter notes list in the notes bar over the footer: open ones first, then the
resolved. **Send to session** types one line into its terminal (`hc send`), naming the chapter and
its section (`<path>#<slug>`) and the note id, with the `read` and `resolve` commands in full, then
marks the note sent; the note's words never go through the terminal, and a send that fails says
why under the notes. Once the session resolves it, the bar says *Resolved* within 2 seconds. A project manager follows the same rule for the notes left
on its own session. Counts in the tree, the header and on each section are the open chapter notes
of the repository, left from any of its worktrees; *Noted* marks the chapters an open note left for
this session is on.

The header's
verdict badge is the chapter's latest sync verdict — its file's own, else the most serious of its
sections' — and `unresolved` draws none:

| Verdict | Ink on surface |
| --- | --- |
| aligned | `#72C086` on `#1A3A22` |
| code-ahead | `#F0A868` on `#3D2E00` |
| spec-ahead | `#7FD1C1` on `#0A2C31` |
| conflict | `#EC8E97` on `#3D0A0D` |

The LINKS row lists, in this order:

| Chip | From | Opens |
| --- | --- | --- |
| C4 · element | the chapter's `c4` and `c4-touches` | the C4 view at that element |
| ADR nnnn | each decision record whose `related` names this chapter, the reverse scan; an org record under `adr/guidelines/` reads Guideline nnnn | that record |
| related, depends-on | the chapter's own `related` and `depends-on`, a citing decision not twice | that chapter |
| Entry · title | each open entry of a session in herdr, and the session's own, whose Devbook references name it; a `#brain:` one never | the entry in Backlog's Tasks |
| Open in Backlog | — | this chapter in Backlog's Devbook |

A chip whose target the tree does not hold is drawn faded and opens nothing. An entry chip opens,
and Open in Backlog is drawn, only where the Backlog app is set up — its `settings.json` carries
the Herdr mods grant, read from disk without a call. A chip opens a
chapter in the tab; an entry and Open in Backlog go to the app through its `backlog://window/…`
link (local ADR 0043 §7), handed to the system with `open_url`, since the Herdr mods grant may not
call `open_window`. A selection in the body still posts its note to the section it starts in: its
range is the body's, and the title and `meta` block it starts after are added back.
`mods/backlog-devbook/reading-header.js` holds the header, the body's start and the links as pure
functions, held by `reading-header.test.mjs`; the verdict tones are `verdictTones` of
`backlog-theme.js`.

A decision record under `.devbook/arc42/adr/` (org ones under `adr/guidelines/`) or a debt record
under `.devbook/arc42/tdr/` reads as the design's Adr artboard instead of its Markdown. The header
draws a 52 px tile with ADR or TDR and the number in place of the kind tag, beside the title
without its `ADR nnnn:` prefix. The body, top to bottom:

| Part | Shows | From |
| --- | --- | --- |
| Track | Proposed → Decided → Built → Superseded, the current step filled in `#72C086` on `#1A3A22`, the ones before it in `#202023` | Superseded when the Status section, its dated amendment blockquotes included, says the record is superseded by another (a part superseded is not); Built when its own words, the blockquotes left out, say built or merged, not negated or still to come; else the Status section's first word (Accepted is Decided), and an org record's lead (Inherited is Decided) |
| Line | the date (`meta` `date`), Local or Org, Declined when it was, each plan the Status section names (`+tag` or `plan/<tag>`) and each pull request (`PR #n`, which opens on GitHub) | the Status section |
| Amendment | the sentence that says an amendment lands with its code, in `#7FD1C1` on `#0A2C31`, "open on this session's branch" when the branch changes the record | the Status section |
| DECISION | each `### n.` subsection of `## Decision` as a numbered row, marked amending (`#7FD1C1`) when the session's branch changes its text against the merge base, else built (`#72C086`) once the record is Built or Superseded, else planned (`#8595AD`) | `git show <merge-base>:<path>` |
| CONTEXT | the Context section's first paragraph; a debt record's "The debt" | the record |
| TOUCHES | `c4` elements in the accent, `c4-touches` plain, each domain chapter `related` names with the built/total of the section or rule it points at, then "builds on" the records `related` names and "cited by" the records whose `related` names this one; a chip opens its chapter in the tab | the tree's chapter models and their delivery |
| Whole record | a toggle that shows the record's Markdown, where a selection still opens the note box | — |

The track is the record's own Status section; the tab asks Backlog for no workflow state.
`mods/backlog-devbook/adr-view.js` holds the record's facts, track, rows, context and touches as
pure functions, held by `adr-view.test.mjs`; `adr-artboard.js` draws them.

A chapter whose own `meta` says `type: requirements` — Backlog's `requirements.<aggregate>.md` —
or `type: invariants` — its `domain.<aggregate>.invariants.md` — opens as the Requirement view,
the design's Requirement artboard; a Requirements (or Invariants) / Markdown switch under the
header reads it as Markdown again, where a selection still takes a note:

| Part | Shows |
| --- | --- |
| Count and bar | how many requirements (invariants) it lists, a 10 px bar stacked built, building and planned (and drift when one drifts), and each count in its state's colour with its meaning: tests linked (enforced), open entry or branch change, no tests yet (not enforced yet) |
| Sections | one row per `##` heading that holds rules: its name, the 7 px teal dot when the session's entry names it, a heading or a rule in it, or the session's worktree changes a heading in it, a 90 px built/building bar and `built/total`; rules above every `##` go under the title. The section picked, else the session's, else the first, is open |
| Rules | the open section's requirements (invariants), each with its 8 px state square and state word |
| Card | the rule picked: `Requirement: <title>` (`Invariant: …`) and its state chip, the SHALL sentence (the invariant's statement and its `Enforced at:` line), each `#### Scenario:` with **Given**, **When**, **Then**, **And** in the accent, and chips for each open entry of a session in herdr, or the session's own, whose Devbook references name the rule, a heading over it or its file; its tests (`Tests · n linked`, or "none linked yet"); and its feature — the first `related` of the rule or the nearest heading over it that lists one, a features chapter first |

The states are the tab's delivery states below, from the same tree read; an entry chip opens the
entry in Backlog's Tasks and the feature chip its chapter in the tab.
`mods/backlog-devbook/requirement-view.js` reads the chapter as pure functions, held by
`requirement-view.test.mjs`;
`requirement-pane.js` draws it.

A numbered arc42 chapter, `.devbook/arc42/NN-*.md` with NN from 01 to 12 — the quality chapter
only when it does not open as the Quality artboard below — opens as the arc42 view,
the design's Arc42 artboard; an arc42 / Markdown switch under the header reads it as Markdown
again. A selection takes a note in either, left on the section it starts in:

| Part | Shows |
| --- | --- |
| Strip | above the header, twelve 28 px cells 01–12: the open chapter filled in the accent, one in "This session" outlined teal (`#7FD1C1`), one the devbook lacks dimmed; a cell opens its chapter |
| Breadcrumb | the chapter as `05 Building Block View`, then `›` and the picked section; the chapter's name shows the whole chapter again |
| In this chapter | each `##` and `###` (indented), `C4` beside one whose own lines hold a C4 image; a row shows only that section, its subsections included, and picked again the whole chapter |
| Body | the chapter's Markdown, split at each `![title](c4:<view>)` line outside a fence, which becomes a dashed card — C4, the title, "· embedded view" and Open view → |
| Modules | after the own lines of a `##` or `###` — a deeper heading's lines counted with it — that names two or more of the repository's own contexts — a `Backlog.Modules.<Name>` (in a diagram fence too) or a link into `domain/<context>/` — "MODULES · DESCRIBED IN THEIR CONTEXT" and a chip per context opening its `domain/<context>/context.md`, teal when "This session" holds it; a heading's `meta` `related` is no listing, and a module with no context draws no chip |

Open view opens the C4 view below at the view's level and scope. A dynamic or deployment view,
a key the workspace does not define, or a session with no worktree still reads as Markdown: the
chapter under `arc42/c4/` named for the view, or whose `c4` lists it, else this chapter switched
to its Markdown.
`mods/backlog-devbook/arc42-view.js` reads the strip, sections, breadcrumb, blocks and modules as
pure functions, held by `arc42-view.test.mjs`;
`arc42-pane.js` draws them.

arc42's quality chapter (`10-quality…`) opens as the design's Quality artboard when its Quality
Scenarios section holds a table. The chapter's opening caveat is a banner, then a count of the
scenarios, proved and unproved, then one card per table row: the id in the accent, the quality
attribute, its state, and the target, with the scenario as the card's tooltip. A bullet under the
table that opens with a scenario's id in bold (`- **Q9:** …`) shows inside that card; the
section's other words follow the cards, and a toggle shows the whole chapter, where a selection
still opens the note box.

| State | When | Colour |
| --- | --- | --- |
| proved | a `tests:` entry of the chapter or its Quality Scenarios section, or the `tests:` of a heading of its own, names the id; a journey (`type: scenario`) whose `related` names the chapter carries it; or a line of a test file that names the chapter's file carries it — each shown in a dim "Proved by" line under the target, a journey opening in the tab | `#72C086` |
| unproved | nothing names it | `#8595AD` |

An id is matched as a whole word, so Q1 is not named by Q10. There is no partly state: the chapter
holds nothing that would set one. The test lines are `git grep -n -i -F <chapter file name>` over
the worktree's test files (`tests/`, `test/`, `*Tests/`, `*.test.*`, `*.spec.*`, `*Tests.cs`, `*_test.*`,
`.devbook/_tools/` left out), kept a minute; the default branch read with git has no worktree to
grep, so there only the chapter's own `tests:` and journeys prove a scenario. `mods/backlog-devbook/quality-view.js` reads the
chapter, the journeys and the test lines as pure functions, held by `quality-view.test.mjs`; `quality-artboard.js` reads the worktree and draws it.

A chapter whose own `meta` says `type: model` — Backlog's `model.md` and `model.<aggregate>.md` —
opens as the design's Model artboard, four tabs under the header:

| Tab | Shows | From |
| --- | --- | --- |
| Diagram | the chapter's Mermaid `classDiagram` on the diagram surface below, laid out from a graph: each aggregate root in the accent with its first four members (`name : Type`) and "+ N fields" (and "+ N methods"), the first root in the top rank; entities on a solid edge and value objects in teal in the ranks under it, any other stereotype solid and a class with none (another context's type) dashed; each relation between two of them a connector labelled with its far end's cardinality and its words ("0..*  contains"), an arrow on `-->` and `..>` only; each enumeration a dashed tag. Picking a box or a tag shows all its members under the surface | the `mermaid` block under `## Model diagram`, else the first `classDiagram` |
| Fields · n | one row per `###` group of `## Fields` — its name, its field count and how many of the invariants its `Rules:` links name are enforced: "n enforced" in `#72C086`, "e/n enforced · k open" in `#F0A868`, "—" when it links none; a row opens to the group's question and each field with its meaning | the invariants pages the links point at, a link to a heading naming every invariant under it |
| Invariants · e/n | the matching invariants page's invariants under their headings, each enforced (`#72C086`) or open (`#F0A868`) by its `Enforced at:`; a row, or "Open the invariants page", opens that page in the tab | `domain.invariants.md` beside `model.md`, `domain.<aggregate>.invariants.md` beside `model.<aggregate>.md` |
| Source | the chapter as Markdown, where a selection still opens the note box | — |

The arrows read are `*--`, `o--`, `-->`, `..>`, `<|--` and `<|..`, each also written the other way
round (`--*`, `--o`, `<--`, `<..`, `--|>`, `..|>`), and the plain `--` and `..`, each with its
cardinalities and label; the whole of a composition, the source of an association and the parent
of an inheritance is its top end. A two-way arrow is not drawn. The invariants pages are read from the
worktree, else from the default branch with git. `mods/backlog-devbook/model-view.js` reads the
diagram, the graph, the groups and the tallies as pure functions, held by `model-view.test.mjs`,
which also reads Backlog's Task model as frozen in `tests/fixtures/frozen-devbook/`; `model-artboard.js` reads the pages and draws it.

A note saved here is the session's to handle ([Chapter notes](#chapter-notes)), never a Backlog
Devbook note, so `handle-remarks` does not see it. The Instructions folder, whose root is the whole
clone, is not listed.

`mods/backlog-devbook/devbook-source.js` holds the chapter model — the folder, the display name,
the fenced `meta` block under each heading (`type`, `status`, `tests`, `related`, `depends-on`,
`c4`, `c4-touches`, `code`, `date`), the heading tree with its slugs — and the status words and
tones ported from `DevbookStatus.cs`, held by `devbook-source.test.mjs` over the fixture devbook in
`tests/fixtures/devbook/`. `mods/backlog-devbook/devbook.js` holds the tree and the sections a
note is left on, held by `devbook.test.mjs`.

Every requirement, invariant and chapter has one delivery state, on one scale every view of the tab
draws; Drift outranks Built, and Built outranks Building:

| State | When | Colour |
| --- | --- | --- |
| Built | a requirement's `meta` lists `tests:`; an invariant's `Enforced at:` names a place, not `open` | `#72C086` |
| Building | an open entry of a session in herdr — its status as `read_item` or `transition` last answered it, anything but done or archived, not only in progress — names it in its Devbook references, a heading over it or its file, or the session's branch changes its file | `#7FD1C1` |
| Planned | neither | `#8595AD` |
| Drift | its latest sync verdict is `code-ahead`, `spec-ahead` or `conflict` | `#F0A868` |

The verdicts are the local runs', not the Markdown's: `<home>/backlog/sync-verdicts.json`, the file
`DevbookSyncVerdictStore` writes when a run's `finish_run` carries verdicts, its rows for this
repository, each chapter path keyed the way `DevbookChapterKey` keys it (`.devbook/domain/…` as
`.domain/…`). A missing file means no verdicts. A chapter, and each heading over requirements or
invariants, rolls them up as built / building / total: built is the requirements whose `meta` lists
`tests:`, out of every requirement.
`mods/backlog-devbook/delivery-state.js` derives the states as pure functions, held by
`delivery-state.test.mjs`. The tab reads them from the Markdown it shows, the worktree's or the
default branch's. The verdicts file is `~/.claude/backlog/sync-verdicts.json`, the branch's files
are its diff against `origin/HEAD` (else its upstream), uncommitted and untracked files included,
for a worktree only, and the open entries are those of the agents herdr runs on the same
repository, each read off its transcript at most every five minutes, no new one begun once a tick has spent a second. An
entry in progress that no session open in herdr works on marks nothing.

`mods/backlog-devbook/navigator.js` turns the tree, the delivery and the reader's choices into the
area menu, the toggles and the rows, held by `navigator.test.mjs`. An area is a chapter's folder,
with arc42 split into `adr/` (ADR) and the rest; C4 and Quality are views and hold no chapter. A
toggle counts
each requirement and invariant, and a chapter as one in its own state when it has none or when no
rule of it carries that state (a verdict on the file). The kind tags are
CTX (`context.md`, `dependencies.md`), DOM, MOD, INV, FEAT and REQ in the domain, and ADR, C4, QS
and ARC in arc42. Every colour is a token of `backlog-theme.js`: `delivery` for the scale, the
track and a hidden state's dot, and `statusTones` for the pills.

The diagram views draw on one surface, the design's Model and C4 artboards, in gpui-kit with no
browser and no image: a `#18181B` panel with a 1 px `#353539` edge holding boxes (a stereotype
line, a title, body lines; a solid, accent, teal or dashed edge), orthogonal connectors with an
arrow head and an optional label, and dashed tags. A box that carries a delivery state is drawn on
the scale above instead: built a `#72C086` edge, building `#7FD1C1` on `#0A2C31`, planned a dashed
`#8595AD` edge with no fill, drift `#F0A868`, its word under the body. Boxes are placed by
coordinates, or laid out from a graph — nodes, directed edges, an optional root and tags — by a
layered layout the model, C4 and state views share:

| Step | What it does |
| --- | --- |
| Ranks | top to bottom along the edges, each node at its longest path from a source; the root, when one is named, in the top rank, every edge into it turned round; a cycle broken by turning each back edge a depth-first walk finds round, its arrow still at its own target |
| Order | barycentre sweeps, down then up, keep the order of each rank with the fewest crossings |
| Boxes | as wide as their widest text (112 to 280 px), as tall as their parts; each pulled toward its neighbours' centre, 24 px apart, ranks at least 48 px apart |
| Connectors | out of a box's bottom, into the other's top, ports spread along the side; each sideways jog on its own track in the gap between ranks, and an edge across several ranks through a slot of its own in each, so no connector crosses a box |
| Labels | beside the longest segment where the label overlaps no box and no other label, else beside the next |
| Tags | in rows under the graph, as wide as it is |

The surface opens fitted, never past 100%; − and + walk the zoom steps (10% to 300%),
the percentage goes back to 100%, Fit shows the whole diagram, never past 100% either, a
different diagram handed to the surface is fitted afresh until the reader zooms or pans, and
Open full size runs `backlog-area.tools-full`, which shows the Tool panes full screen exactly as their strip's own
button does and reads Exit full size while it is. Dragging pans, Ctrl (⌘) with the wheel or a pinch
zooms about the pointer, and a press that does not drag is hit-tested. `mods/backlog-devbook/diagram.js`
holds the geometry — box sizes and styles, routes, heads, labels, bounds, fit, zoom and hit-testing —
as pure functions, held by `diagram.test.mjs`; `diagram-layout.js` lays a graph out into it, held
by `diagram-layout.test.mjs`; `diagram-view.js` draws it.

In any chapter but a decision or debt record and the quality chapter, a `mermaid` fenced block that
opens with `sequenceDiagram`, `stateDiagram-v2` (or `stateDiagram`) or `classDiagram` draws in place of its source, the design's Diagram artboard; the words around it stay Markdown a note can be left on,
and a flowchart or other block stays its source. A `classDiagram` in a `type: model` chapter stays
source there too, since the Model artboard draws it. In the arc42 view the blocks draw inside its
Markdown blocks, and its Markdown switch shows every one as source. Each block is a card with three
tabs:

| Tab | Shows |
| --- | --- |
| Diagram | a sequence: a header per participant across the top, a dashed lifeline under each, each message on its own row numbered from 1 with its label above its line and a head at its receiver (`->>` filled, `->` none, `-x` and `-)` filled too; `-->` dashed), a self-message as a hook on its lane's right with its label beside it, a label over 44 characters cut with an ellipsis; fragments, notes and activations are left out. Step through ▸ lights one message at a time in `#F2C14E`, ◂ and ▸ walk them and Done shows them all again. A state diagram: its states as rounded boxes laid out by the layered layout above from `[*]` (Start, at the top) to End, each transition a connector labelled with its number and words, on the diagram surface. A class diagram: read by the Model artboard's parser (`model-view.js`) and laid out by the layered layout as the Model artboard lays its own out — each aggregate root in the accent with its first four members, entities on a solid edge, value objects in teal, another context's types dashed, each relation a connector labelled with its far end's cardinality and words, enumerations as dashed tags |
| Steps · n | the messages or transitions as a numbered list, `from → to` over the whole label; a message opens lit in the Diagram tab. A class diagram's tab is Relations · n: each relation `whole → part` (`source → target`, `parent → child`) with its cardinality and words, else its kind |
| Mermaid source | the block as written, in mono |

A step the session's branch changes is drawn in `#7FD1C1`: a message or transition whose line no
block of the same kind holds in the chapter's merge-base copy (`git show <merge-base>:<path>`, every
step when the chapter is new on the branch), and in a state diagram the state it enters — the one it
leaves when it enters End; the Steps
tab adds "changed here". A class relation is changed when no class block of the merge-base copy has
one with the same ends, kind, cardinalities and words; only its Relations row shows it, the drawing
none. Under the body, DIAGRAMS IN THIS CONTEXT lists every Mermaid block in the
chapters of the same context — the bounded context under `domain/`, else the devbook folder — with
its kind (SEQ, STATE, CLASS, FLOW, ER, MMD), the heading it sits under and its chapter, read from the
worktree and kept 30 seconds, and only for a chapter that draws a diagram. A sequence, state or
class row opens that block's view, the card alone with Whole chapter to go back, until another
chapter opens; any other row, one in a record or the quality chapter, and a class row in a model
chapter open its chapter. `mods/backlog-devbook/diagram-blocks.js`
finds and parses the blocks, lays a sequence out and finds the changed steps as pure functions,
held by `diagram-blocks.test.mjs`; `diagram-block-view.js` draws them.

The C4 view, the design's C4 artboard, takes the reading pane in place of a chapter; opening a
chapter closes it, and that chapter's back bar opens it again. The C4 area opens it where it was last left, at Context the first time; a
C4 card's Open view at its view; a C4 link chip at its element — a component at Components, a
container at Containers, anything else at Context. Top to bottom:

| Part | Shows |
| --- | --- |
| Header | `.devbook/arc42/workspace.dsl › <focused element>` in mono, then C4 and the scope's name with its level: `Desktop App — components` |
| Level switch | Context / Containers / Components / Code, the level shown filled in the accent |
| Focus | the focused element's name, `[Container: ASP.NET Core]`-style kind and technology, its state, and its description |
| Diagram | the level on the diagram surface above: Context the software system with the people and systems it relates to; Containers its containers inside its dashed boundary, the people and systems around it; Components the focused container's components inside its dashed boundary, the containers, people and systems around them; Code the focused element's types, below |
| Relationships | a press on a connector lists the relationships it stands for: from → to, the description and the technology |
| Legend | built · code maps, building · this branch, planned · no code yet, drawn on the scale above; not at Code |
| DOCUMENTED BY | a chip per chapter whose `c4` — its own or a section's — names the focused element, a C4 chapter first, then arc42, the domain and the decision records; a chip opens its chapter |

A press on a box focuses its element, the boundary its scope, so a container picked at Containers
is the one Components draws; a level that has nothing inside its boundary says so and offers the
containers that hold components. The model is the Structurizr DSL the repository keeps:
`.devbook/arc42/workspace.dsl` and every `!include` it names, the generated
`c4/generated/containers.dsl`, `components.dsl` and `code.dsl` among them, read from the worktree —
or, for a session without one, such as a project manager's, from the remote's default branch in its
checkout (`git show origin/HEAD:<path>`, else `origin/main`), the level switch saying
`workspace from <ref>` (`c4-source.js`, held by `c4-source.test.mjs`) —
with `!identifiers hierarchical` — each element's id, kind, name, description, technology, tags and
parent, the relationships and the views; deployment environments are skipped. A relationship is
lifted to the box each end is drawn as at that level, and the ones between the same two boxes are
one connector, its label the first description cut to 34 characters with `(+n)` after it. The
children inside a boundary are laid out with the layered layout, its connectors on tracks 5 px
apart, the ones no relationship inside joins in rows under it — at least four to a row, about
√(2n) for many, as wide as the graph above — and the boundary is then laid out as one box among the
elements around it, a connector to a child ending at its edge. The workspace's view of the level at
its scope (`component backlog.desktop …` for the desktop container's Components) applies its
`exclude` list: an excluded element, what lies inside it, and every relationship touching either
are left out, and `exclude a -> b` drops that relationship. A block comment may follow a string
on its line, and `-> b` inside an element's block takes the element as its source.

| State | When |
| --- | --- |
| building | the element's code paths — the `code` of every chapter, or chapter section, whose `c4` names it — hold a file the session's branch changes, the tab's delivery read of the branch |
| built | one of them exists in the worktree: `git ls-files --cached --others --exclude-standard -- <paths>` |
| planned, dashed | it has code paths and none exists; one with none takes its children's state, building or built when one child is, planned when every child that has one is; one with neither is planned when its description says "not built" |

A person and an external system take no code paths, and an element with no state is drawn plain,
the focused one in the accent. The model and the states are read each time the view opens.

Code draws the focused element's code the way the desktop's C4 zoom does since its lenses landed
(local ADR 0046 §3). It reads the C# that `git ls-files` lists under the element's code paths,
`bin/` and `obj/` left out and at most 1,500 files, and falls back to the Mermaid `classDiagram` of
the element's generated code view: the `image` view in `c4/generated/code.dsl` scoped to it, whose
`mermaid` line names a file under `c4/generated/code/`. An element with neither says so and offers
the elements that have code, its own descendants first. The code is read when Code is first shown
for an element, and again each time the view opens.

| Part | Shows |
| --- | --- |
| Lens | Domain / Application / Everything. Domain is the default when a base list names `IAggregateRoot`, `AggregateRoot`, `ImmutableAggregateRoot`, `IEntity` or `Entity`, or a record or record struct has a `static Create` returning `Result<Self>` — a value object, which carries no marker (in the Mermaid, an `aggregate root`, `entity` or `value object` stereotype); Application otherwise. Everything is never the default |
| Detail | Names / Public / All, shared by every lens and kept while the view is open: Names draws the stereotype and the name, Public adds the public members, All every member. Below All, a type that is not public or is nested is not drawn |
| Tabs | Domain: one tab per aggregate root, holding the root and the types it reaches over holds uses without entering another root, with other roots and shared types it holds drawn dashed by name as stubs; then Shared, the types two aggregates reach; then Unowned, the marked types no root reaches. Application: the types Domain does not draw, one tab per namespace, titled without the leading part every namespace shares. Everything: one tab with every type and every use. A tab with nothing to draw at the detail is left out; more than eight tabs become a picker, the tab shown and a list that opens under it |
| Diagram | the tab on the diagram surface, laid out as a boundary's children are: a root in the accent, a value object in teal, any other type solid, a stub dashed, each box's members cut at twelve lines with "+ n more". Only inherits (labelled "inherits") and holds draw as arrows, never into an enum; every other use is a count badge at the end of the type's title. Everything draws every use, a reference labelled "uses" |
| Picked type | a press on a type shows its stereotype, files, every member, and the types its badge counts; a press on a stub opens the tab that draws it in full |
| Footer | how many types were read from how many files in which folders, and how to read an arrow and a badge |

A use is read from syntax alone, like the desktop's reader: inherits when the base list names the
type, holds when the declared type of a field, a property or a record's positional parameter names
it (type arguments included), references anywhere else, the strongest kept per pair; a name resolves
to the type of that name nested in the reading type, then in its namespace, then in one over it.
Partial types merge. In the Mermaid an inheritance is inherits, a composition, aggregation or
association holds, anything else references.

`mods/backlog-devbook/c4-model.js` parses the DSL, lays each level out and derives the states and
DOCUMENTED BY as pure functions, held by `c4-model.test.mjs`, which also reads Backlog's
workspace as frozen in `tests/fixtures/frozen-devbook/`; `c4-code.js` reads the C# and the generated Mermaid, groups the lenses' tabs and lays a
tab out, held by `c4-code.test.mjs`, which also reads Backlog's generated Work code view, frozen
there too; `c4-artboard.js` reads
the worktree and draws it, and `c4-open.js` holds the three ways in.

## Artifacts

`backlog-artifacts` is the tool panes' Artifacts tab, the design's Artifacts artboard: the artifacts
the session published, each a claude.ai artifact link with its title and type, and a preview of the
one picked. herdr shows no web page, so the preview is what Power Tools File Editor's HTML preview
gives a mod instead. It follows the session picked in the menu (`backlog.selectedSession`), else
the focused tab's agent, and reads its transcript as `backlog-session` does. Its tab is drawn while
the transcript lists an artifact (`artifacts.js` `hasContent`), judged once the transcript is read to
its end.

| Artifact | Found in the transcript as | Preview |
| --- | --- | --- |
| A page published from a local HTML file | an `Artifact` publish with a `.html` `file_path` | a still picture of its first viewport, taken with the desktop's headless Chrome by `html-preview.py` (Python 3.9+, Chrome, Chromium, Brave or Edge); Refresh takes it again |
| An artifact made from a type | an `Artifact` publish with `type_url`, its type named by the session's quickstart | none: Open in browser |
| A Claude Doc | a publish from the Docs type, or a Claude Docs connector result naming the doc's `frame` | its Markdown, once the session exported it with `format: "markdown"` |

A plan session lists its own artifacts and each entry's, grouped by entry with the plan's first:
a `backlog-desktop` entry's sub-agent transcript (`subagents/agent-<id>.jsonl`, named by its
`.meta.json` description; a nested helper or one with no worktree is no entry) and a
`backlog-herdr` entry's child terminal — `parent` the plan, labelled `backlog.entry` — by its
`claude.session`, at most
three entry transcripts read a tick; a link an earlier group lists is not repeated. A project
manager's tab says it publishes nothing itself.

Open in browser opens the claude.ai page of every artifact. The last one published comes first.
A still lives in its own folder under the app's `data/backlog-artifacts/` until the tab leaves the
session or the conversation; the next start removes any an earlier run left. One still is taken at
a time. `mods/backlog-artifacts/artifacts.js` folds the transcript, held by `artifacts.test.mjs`;
`CHANGES.md` says what was taken from File Editor.

## The Delivery tab

`backlog-delivery` is the Delivery tab of the tool panes, the design's Delivery artboard: the one
delivery run of the task session picked in the menu (`backlog.selectedSession`), else of the
focused tab's agent, read from [the run files](#the-run-files), so it works with the Backlog app
closed. Its tab is drawn while the worktree has a run naming the session — not merely the newest run
there — or the pick is a run question (`delivery.js` `hasContent`), and its title carries a working
dot while that run is in progress.

| Shows | From |
| --- | --- |
| A header: the run's title, flow · kind · branch → base, time elapsed and a status chip (Running, Needs you, Landing — Personal Validation parked on a draft into a `plan/` branch, which execute-plan merges itself —, Blocked, Parked, Done) | the run files of the terminal's worktree (`git rev-parse --show-toplevel` of its folder): the newest run naming the terminal's `claude.session`, else the newest still open, else the newest; the kind from the run context, else the change kind; the branch from `git branch --show-current` and its base from the branch's pull request (`gh pr list --head`), every minute |
| A phase stepper in the run's engine order — Update Base, Scope, Plan, Implement ⇄ Review (Implement and Review folded into one loop step with its slice and round), Build & Test, Verify, Spec Check, Ready, Personal Validation (a dashed gate in the needs-you colour), Create Pull Request, Report Back, Summary — each done, skipped, under way or to do, with the time a finished step took | the shown run's files, read again every 3 seconds while the window shows, so a stage that moves redraws the tab; the worktree's runs are listed again every 15 seconds |
| The detail of the step the run stands at: who ran it, model, effort, round and mode as chips; the slices its executions name; the run's latest moves; and **Open in Backlog** (`backlog://window/sessions`), only where the Backlog app is set up: its `settings.json` holds the Herdr mods grant | each stage's recorded `execution` (`agent` or `skill`, `model`, `effort`, `round`, `mode`, `slice`, `runs`); nothing the run did not record is drawn |
| A callout while Personal Validation waits on the person; its **Approve** types `Approved: open the pull request.` into the session's chat (`hc send`) while the session is idle with no question box open, else says why in the callout, and its **Open session** selects the session in the menu (`backlog.selectedSession`) and focuses its terminal | its stage under way or blocked, or a pending decision recorded, with no approval or rejection yet and the run not done or cancelled |

Below 560 px the stepper stacks above the detail, so the tab reads at the tool column's 280 px
minimum. A plan session runs no flow itself, so this tab has no content for it — its entries are
[the Plan tab](#the-plan-tab)'s — and a project manager runs none either. A session whose pane has
no folder is read at its terminal's. Token counts and a pull request's checks are not drawn.

A delivery run's sub-agent card in the chat opens this tab ([The chat](#the-chat)).
`mods/backlog-delivery/delivery.js` picks the run, folds its stages into the stepper and reads the
header and detail, held by `delivery.test.mjs`.

### The run files

`mods/backlog-delivery/runs.js` answers a worktree's delivery runs, and one run by id, from the
files the delivery surfaces write on this computer. The Delivery and Plan tabs, Projects and
Notifications read through it, the last two through byte for byte copies
(`tests/shared-copies.test.mjs`). It only reads: no file is written, moved or deleted.

| Written by | File |
| --- | --- |
| The Backlog app | `~/.claude/backlog/<key>/runs/<runId>.json` |
| The dashboard plugin | `~/.claude/delivery-surface-dashboard/<key>/runs/<runId>.json`, or `runs/<runId>.json` in the folder `DELIVERY_SURFACE_DASHBOARD_STATE_DIR` names |

`<key>` is the worktree's folder name and eight hex digits of its path's SHA-1. The dashboard files a
run under the folder it was started in, so the clone's folder is read beside the worktree's: a run
there counts when it names a session of this worktree. In the clone itself, a run only the dashboard
wrote counts when it names one of the clone's own sessions, or none. A run both surfaces wrote is
shown once: the two files hold the same skill, start within five minutes of each other and share a
session, or lie in the same folder and name none. An unknown field is ignored, and a file that cannot
be read is skipped alone. Not read: the dashboard's folder under another Claude account's
`CLAUDE_CONFIG_DIR`, and the older `orch-dashboard` folder.
`runs.test.mjs` holds it against recorded files.

## The Plan tab

The same mod with `props.view: "plan"` is the Plan tab, the design's Plan artboard: the plan a plan
session runs, drawn only for a plan session (its title or launch names `execute-plan`, or herdr
entry sessions hang under it). Its title carries done/total, e.g. *4/9*.

| Shows | From |
| --- | --- |
| A header: the plan's name, its `plan/` branch → base when the entries' pull requests target one, the current wave of all, and a status chip (Running, Needs you, Waiting, Done) | `get_plan_items` for the plan's `+tag` under the Herdr mods grant, every minute; the base from the plan checkout's `origin/HEAD` |
| A segmented progress bar and its counts — done or merged, working, needs you, waiting — in the state colours | each entry's Backlog status, its run ([the run files](#the-run-files) of its session's worktree) and its pull request |
| A callout per entry whose Personal Validation waits on the person, naming its draft pull request; **Approve**, for an entry that is a herdr session, answers the gate the same way, and **Open session** selects that entry's session in the menu (`backlog.selectedSession`) and focuses it. A run parked on an open draft into a `plan/` branch is no such wait unless execute-plan blocked the entry: branch landing marks it ready and merges it itself once its checks pass, so the entry counts as working and the closing pull request stays the person's gate | the entry's run and its pull request (`run-state.js` `landsOnPlanBranch`) |
| The entries in waves — an entry waits for the latest wave it depends on, plus one — each with its state dot, title, flow · stage (with slice and round) · what it needs, points while nothing runs it, and its pull request (`draft #n`, `#n open`, `#n merged`) or *queued* | `dependsOn` resolved against the plan's own entries by id or plan item id (an edge outside the plan does not count); the session from the herdr terminal whose `backlog.entry` label is the entry's id, else the plan transcript's sub-agent named `<n> - <Title>` for it — an exact title first, a name cut to 60 characters only as a prefix, each session given to one entry — and a session that matches no entry listed under *Other sessions*, counted in no total; the pull request from `gh pr list --head <branch>` in that worktree, every minute until merged |

A plan's sessions are the plan transcript's sub-agents that worked in a worktree
(`subagents/agent-<id>.meta.json`, `backlog-desktop`'s `execute-plan`) and the herdr terminals
whose `parent` is the plan and that carry `backlog.entry` (`backlog-herdr`'s). While Backlog has no
entries for the tag, or does not answer, the tab lists those sessions, with their runs, in one group. Rows are display only: a click on one
moves to no session, so the menu's pick and the focused tab stay together. Token counts and pull request checks are not drawn. `mods/backlog-delivery/plan.js` builds the waves and rows, held by `plan.test.mjs`.

## The Evidence tab

`backlog-evidence` is the tool panes' Evidence tab: the files the followed session's runs left under
its worktree's `.evidence/`, the layout the repository's evidence procedures write
(`.agents/skills/test-evidence.md`, `publish-evidence.md`), with a preview of the one picked. It
follows the session picked in the menu (`backlog.selectedSession`), else the focused tab's agent,
in the checkout that session works in now, found as [the Changes tab](#the-changes-tab) finds it:
the transcript's latest main-thread cwd, then its `sessions/<pid>.json` cwd, then the pane's, then
`git rev-parse --show-toplevel`. Its tab is drawn while it lists a file, or while the session
branch's evidence branch is on origin and not fetched yet (`evidence.js` `hasContent`).

| Group, in this order | Holds | Preview |
| --- | --- | --- |
| `verify` | QA's stills, logs and TRX files | an image drawn at the pane's width; a TRX file's outcome, counts and failed tests; text, logs and JSON up to 256 KiB as text; Markdown rendered |
| `red` | a new test's failing run, per area | the same |
| `tests` | the suites' TRX files | the same, a TRX file up to 64 MiB, digested beside the file |
| `publish/<sha>`, newest run first | a publish run's `manifest.json` and its copies | the manifest's branch, commit, time and depth, with each item's outcome and claim; every file of the run shows the claims its manifest makes for it |
| any other folder, then the files at the top | — | the same by kind |

Every file offers **Open**, with the desktop's own opener (`cmd /c start`, or Explorer for a path of
anything but plain characters, on Windows; `open` on a Mac; `xdg-open` elsewhere), since herdr's
`open_url` takes only web links, and **Copy path**. Open hands only evidence kinds to the desktop —
images, video, `.trx`, `.xml`, `.json`, `.txt`, `.md`, `.log`, `.html`, `.zip` — and refuses a
script, an executable, a shortcut or any other kind with a toast, as the desktop would run it rather
than show it; Copy path stays. Dot-files and the dot-folders a tool leaves are not listed, but a
dot-folder inside a run, where a journey's files mirror the repository's paths, is. The listing
stops at 2,000 files, six folders deep.

With no `.evidence/` files the tab falls back to `evidence/<branch-slug>` on origin, the branch
publish-evidence pushes when `policy["evidence.featureBranch"]` is on — never `evidence/main`, the
nightly's. It reads the local `refs/remotes/origin/evidence/<slug>` with git alone: the run folder
for HEAD's short commit, else the newest, listed with `ls-tree` and read with `cat-file`. It never
switches or writes the checkout. A branch on origin but not here is found by `ls-remote` every five
minutes, run so Git Credential Manager and askpass never prompt (one that wants a credential reads as none; an SSH key's passphrase is the person's own configuration), and
brought in only by a click on **Fetch**, the one write the tab makes: `git fetch` with an explicit
refspec into the remote-tracking ref. The tab says which source it shows, *Local .evidence/* or
*evidence/<slug> @ <commit>*. A project manager's tab says it keeps no evidence itself.

Everything it reads in the worktree goes through `exec` of one `node -e` helper, since herdr limits
`fs/promises` to its read roots and a worktree is often outside home. It looks every 2 seconds while
the session works and every 15 when idle, never while the window is hidden, and lists again only
when the folders moved or every 30 seconds. An image, and an evidence branch's file opened, is
copied into a folder of its own under the app's `data/backlog-evidence/` until the tab leaves the
session, its checkout or its source; the next start removes any an earlier run left.
`mods/backlog-evidence/evidence.js` groups, sizes and summarises, held by `evidence.test.mjs`.

## Claude after a reboot

herdr-core brings a kept terminal (`hc run --keep`, `hc keep`; every `tab.new` terminal is kept)
back after a reboot, a crash or `hc server stop` with the resume command its program announced
through OSC 7577, or as a shell when it announced none. Claude Code announces none, so start it
through `scripts/start-claude.ps1`, which `install-herdr.ps1` copies to
`~/.config/herdr-app/bin/`:

```
hc run --keep --bg pwsh -NoProfile -ExecutionPolicy Bypass -File $HOME\.config\herdr-app\bin\start-claude.ps1 --permission-mode acceptEdits "<task>"
```

| The launcher | So that |
| --- | --- |
| Starts Claude with `--session-id <new GUID>`, unless the arguments already name or continue a conversation | the conversation has a name to come back to |
| Announces, before it starts Claude, a resume command that reruns itself in the same folder with `--resume <that id>` and the arguments it was given, minus the prompt | the terminal comes back running Claude on the same conversation, without being handed its first task again; `--continue` would take the folder's most recent conversation, another session's when two share a folder |
| Drops `--fork-session` from the resume command | a restore does not fork again |
| Waits for Claude, then withdraws the announcement when Claude ends on its own, a crash included | a session that ended comes back as a shell |
| Announces nothing outside a herdr-core terminal, or for `--print`, `--no-session-persistence` or `-w`/`--worktree` | it starts Claude and nothing else |
| Refuses, with exit code 2, `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions`, a `--permission-mode` of `bypassPermissions` (either spelling, any case), and a `--settings` value, inline JSON or a file, whose `permissions.defaultMode` is `bypassPermissions` once parsed as JSON (a `\u`-escaped spelling included); a `--settings` value it cannot check (unreadable, not JSON, or a `--settings=<path>` PowerShell splits at the drive colon) is refused too. A prompt or any other argument may name `bypassPermissions` | no launch it is handed asks Claude Code for `bypassPermissions`; settings Claude Code loads from elsewhere (the person's own settings files) are outside what it checks |
| Keeps `--permission-mode`, `--settings` and `--add-dir` with their values in the resume command | a restored session runs under the profile it was started with |
| Takes its own `--config-dir <folder>` out of Claude's arguments, sets `CLAUDE_CONFIG_DIR` to it for Claude, and puts it first in the resume command; refuses, with exit code 2, a folder that does not exist or the option without one. Its own `--default-account` (Default chosen on purpose while accounts exist) is taken out the same way, removes an inherited `CLAUDE_CONFIG_DIR`, and is kept in the resume command | herdr passes a tab no environment, so the account travels as an argument, and a restored terminal comes back under the same account, never silently under `~/.claude`. That folder's own `settings.json` is outside what the launcher checks for `bypassPermissions` |
| Takes its own `--backlog-worktree <folder>` out of Claude's arguments, sets `BACKLOG_WORKTREE` to it in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_WORKTREE`; refuses the option without a folder with exit code 2 | the orchestrator's sessions label their Docker resources with their worktree, so their project manager's [Release](#release) removes only those, after a restore too |
| Takes its own `--backlog-unattended <plan\|orchestrator>` out of Claude's arguments, sets `BACKLOG_UNATTENDED` to it in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_UNATTENDED`; refuses any other value, or none, with exit code 2 | a session execute-plan or the orchestrator started, and only such a session, opens its pull request unattended ([Pull requests](#pull-requests)), after a restore too |
| Takes its own `--backlog-review` out of Claude's arguments, sets `BACKLOG_REVIEW` to `1` in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_REVIEW` | a pull request's review session, and only such a session, is [held read-only](#held-read-only), after a restore too |
| Hands Claude one `--settings` whose `enabledPlugins` sets `backlog-herdr@jsdotnet-backlog` `true` and `backlog-desktop@jsdotnet-backlog` `false`, merged over the `--settings` values the start carries (Claude Code keeps only the last `--settings`) and written to `backlog-herdr-settings/<hash of the content>.json` under the temp folder, again whenever that file is missing or holds anything else; the resume command keeps the arguments as given, so a restore merges again | Claude Desktop and herdr share `~/.claude/settings.json`: herdr loads its own plugin and never `backlog-desktop`, whatever the user scope enables ([Install](#install)) |
| Keeps `-NoExit` in the resume command, before `-File`, when its own PowerShell was started with it there (the orchestrator's starts) | a restored orchestrator tab keeps the launcher's shell, with the marker and the account, once Claude ends, as the first start did |

Telling the prompt from an option's value takes a list of Claude's value-less options: an option
that takes several values keeps only its first in the resume command, and a prompt after a
value-less option the list lacks is kept as its value.

The report is the one `crates/herdr-core/src/resume/protocol.rs` reads (herdr-core 0.1.23): the
launcher's own pid, the time, the base64 argv and folder, and a SHA-256 over them and the
terminal's `OSC7577_TOKEN`. `docs/rehearsal.md` records the run that proved it.

The launcher answers no dialog Claude Code shows and records no workspace trust for it.
`tests/start-claude.test.mjs` runs it in PowerShell 7 to hold the refusal, the resume
command's flags and the host-plugin overlay. Its three `--backlog-review` tests run wherever
PowerShell 7 is, off Windows too, against a shell-script stand-in for `claude`.

## Pull requests

Only a session that `execute-plan` or the orchestrator started opens a pull request on its own —
the project manager's go through the orchestrator. Any other herdr session's `gh pr create` waits
for the person, so its flow stops at Personal Validation until they allow it. The policy holds herdr
terminals only: a Claude Desktop session — `backlog-desktop`'s `execute-plan` and `dispatch-sessions`
start their entry sessions unattended there — is left to Desktop's own permission flow, with this
plugin enabled in both hosts too.

| Part | Does |
| --- | --- |
| The marker | `start-claude.ps1 --backlog-unattended plan` (execute-plan's children) or `orchestrator` (every orchestrator start: an entry or a plan the app queued, a red pull request's fixer) sets `BACKLOG_UNATTENDED` on the `claude` process. A tool call sets the environment only for its own child, never for Claude or its hooks, so a session cannot mark itself. The menu's Agents, Projects and New session starts pass none |
| The hook | `hooks/pr-policy.mjs`, a Claude Code `PreToolUse` hook on `Bash` and `PowerShell` (`hooks/hooks.json`), in sub-agents too, acting only where herdr set `HC_TERMINAL_ID`, which it does in every terminal it runs: a command that runs `gh pr create` or its alias `gh pr new` — `gh` or `gh.exe`, bare, by path or quoted, after `cd … &&`, `;`, `\|`, `&` or an env assignment — in an unmarked session gets `permissionDecision: "ask"`, so Claude Code's own prompt, tagged with the plugin and the policy, asks the person. A marked session, and every other command, gets no answer: the normal permission flow decides |
| The person | allows it in the prompt, or declines and the session holds at Personal Validation. A sub-agent's call, in the foreground or the background, asks the same way. In `bypassPermissions`, where no prompt shows, and `dontAsk`, where one is denied without a word, the hook reads the hook input's `permission_mode` and denies the call instead, its reason telling the session to stop at Personal Validation and ask; the person opens it with `!gh pr create …`, which is no tool call |

A bare `claude --resume <id>` the person types in an orchestrator tab once Claude has ended stays
marked: the orchestrator starts the launcher as `pwsh -NoExit -File start-claude.ps1 …`, so the
launcher's own shell stays, with the `BACKLOG_UNATTENDED` and `CLAUDE_CONFIG_DIR` it set, and the
resume inherits both. herdr's own `-NoExit` wrapper shell around it is not ours to mark. Three
edges follow, all accepted:

- **The leftover shell is marked.** A brand-new `claude` the person types in that shell is marked
  too. Only the person types there, so no session gains the marker. It is the launcher's shell, so
  it runs without the person's `$PROFILE` and with `-ExecutionPolicy Bypass`; `claude` must be on
  `PATH` for a bare resume there.
- **A hand resume is not restored marked.** Claude ending clears the launcher's resume
  announcement, so once the person has resumed by hand in the leftover shell, herdr restores that
  tab after a reboot as its own unmarked shell. That fails safe.
- **A plan child's terminal after a restore asks.** `execute-plan`'s children run under `hc run`,
  with no shell, and take no `-NoExit`: their terminal ends with Claude, and herdr tells the plan
  session it exited. From the second core restore on, herdr runs the restore inside its own
  `pwsh -NoExit`, so a bare `claude --resume` typed there after Claude has gone is unmarked and its
  `gh pr create` asks the person. That fails safe.

The hook denies only in those two modes and offers no override a session could type; its own error answers nothing and
exits 0. It needs Node. It sees `gh pr create` only: `gh api …/pulls`, a GitHub MCP server's
`create_pull_request` and a pull request opened in the browser are not held. `execute-plan`'s own
integration pull request waits for the person unless the orchestrator started the plan session.

`execute-plan` and the orchestrator pass the marker only to a launcher that declares it (its
`# accepts: --backlog-unattended` line): an older copy in `~/.config/herdr-app/bin/` would hand the
option to Claude, which refuses it, so until the [mods update](#mods-update) copies the new
launcher their sessions start unmarked and their `gh pr create` asks. `tests/pr-policy.test.mjs`
holds the hook, `tests/start-claude.test.mjs` the launcher, `tests/plan-children.test.mjs` and
`tests/herdr-host.test.mjs` the starts.

`hooks/hooks.json` holds a second `PreToolUse` entry beside this one: `hooks/review-policy.mjs`, on
every tool, which holds a pull request's [review session](#the-review-session) read-only and answers
nothing in any other session.

## Launch settings

The Agents tab of the [Backlog settings dialog](#layout-settings) (the gear on the Agents header,
or the palette's **Backlog agents settings**) holds what each start launches with, in `<herdr app home>/backlog/agent-settings.json`. Every launch site
reads it through its own copy of `mods/backlog-agents/agent-settings.js`, held byte for byte by
`tests/shared-copies.test.mjs`. A change applies to the next start. tend-brain's and the Goal
tracker's rows show while `backlog-tools` is installed in `~/.claude` or any account's folder, so an
agent can still be moved to the account that has it.

| Setting | For | Launches with |
| --- | --- | --- |
| Folder, chosen with the folder picker | each of the four long-running agents | its tab's folder. Never the home folder, where Claude Code asks for workspace trust on every start: a chosen folder asks once at most |
| Permission mode: Accept edits, Auto or Don't ask | the long-running agents and project managers; separately, the entry sessions the orchestrator and execute-plan start in their worktrees, and a pull request's [review session](#the-review-session) | `--permission-mode acceptEdits`, `auto` or `dontAsk`; `auto` when nothing is set. `bypassPermissions` is never offered, a stored one reads as `auto`, and the launcher refuses it. A review session always adds `--backlog-review --disallowedTools Edit,NotebookEdit,mcp__*` beside the profile's flags, whatever the profile says |
| Read installed plugin files without asking, off by default | the same two profiles | `--settings <herdr app home>/backlog/plugin-cache-read.json`, a file allowing `Read(~/.claude/plugins/cache/**)` and nothing else, so a skill reads its plugin's files with the file-read tool without a prompt; under another account `plugin-cache-read-<id>.json`, allowing that account's `plugins/cache/**` |
| Model and effort: Claude's, or an alias (Opus, Fable, Sonnet, Haiku) and a level (Low to Max) | each of the four long-running agents | `--model <alias>` and `--effort <level>` after the profile's flags, so a Start, a resume and a restored terminal keep them; none for Claude's, which is the account's own default. A pick in the chat's dropdown lasts for that session alone |
| GitHub account per repository | the review features' gh calls, see [GitHub account per repository](#github-account-per-repository) | `GH_TOKEN` for that gh child process alone; nothing for any other start |
| Accounts, and who runs under which | see [Accounts](#accounts) | `--config-dir <the account's folder>`, before the mode; `--default-account` for Default chosen on purpose while accounts exist; nothing with no account |

The switch is a settings file rather than `--add-dir`: an added folder the workspace trust does not
cover raises a trust dialog of its own, and under `acceptEdits` or `auto` it would let edits into the cache.
Every skill of this repository's plugins reads its own version from `plugin.json` by its absolute
path with the file-read tool, never a shell command. The cache is outside the working folder, so
without the switch that read may still ask, once per session; with the switch on it does not.

The herdr app home is `$HERDR_APP_HOME` when set, else `~/.config/herdr-app`, for the dialog and
the orchestrator's and execute-plan's starts alike. A start whose plugin-cache file cannot be
written launches without the switch and says so, in the Agents or Projects part or on the step's
stderr; it never fails the step.

### Accounts

An account is a Claude config folder, the `CLAUDE_CONFIG_DIR` Claude Code reads its login,
settings, transcripts, plugins and `.claude.json` from. **Default** is `~/.claude` and is no
account to set up: with none added, every start launches as before. The Agents tab adds one with a
name and the folder picker, renames it (Enter in its name box) and removes it; whatever chose a
removed account falls back to its default, and the tab says which. An account is kept only with
a kebab id, a name, the `claude` provider (the only one a launcher exists for) and an absolute
folder other than `~/.claude`, anywhere on disk.

| Start | Runs under, the first that is set |
| --- | --- |
| A long-running agent | its own account (Who runs under which account); the long-running agents' account (that profile's Account row); Default |
| A project manager | its repository's account; the long-running agents' account; Default |
| A dispatched session or fixer | the account of its clone's `origin` repository; the entry sessions' account; Default |
| A plan entry (execute-plan) | the plan repository's account; the account whose folder the plan session runs under (its `CLAUDE_CONFIG_DIR`); the entry sessions' account; Default |
| New session | the account picked on its Account chip, shown once an account exists; else as a dispatched session, for the chosen repository |
| A pull request's [review session](#the-review-session) | as a dispatched session, for the pull request's repository |

The choice is configuration: no start picks an account by its remaining limit. A second account's
folder needs, before a start uses it:

- a login there: `claude` once with `CLAUDE_CONFIG_DIR` set to the folder, then `/login`;
- the plugins every start loads — `backlog-tools`, `backlog-herdr`, `delivery` and the rest — installed
  in it;
- the `backlog` MCP server in its `.claude.json`;
- the telemetry `env` block of local ADR 0024 in its `settings.json`, or its sessions report no
  usage to Backlog's daily budget.

The Agents tab warns about a folder with no login — neither a `.credentials.json` nor an
`oauthAccount` in its `.claude.json`; on macOS, whose keychain it does not read, it says the login
is not checked instead — or no `backlog-herdr` in its `plugins/installed_plugins.json`; it copies
nothing into it. The chat, the Activity pane, the
artifacts and the Agents row's resume look for a session's transcript under every account's
folder as well as `~/.claude`, and Agent Usage counts each account's sessions. herdr lets a mod's
file reads into home alone, so those mods, Devbook and New session's skills read a Claude folder
through their copy of `mods/backlog-agents/claude-files.js`, held byte for byte by
`tests/shared-copies.test.mjs`: inside home with the file system, outside it through `node` and
herdr's `readTextFile`. An account folder anywhere on disk is read, and one that cannot be read
leaves the others as they were.

### GitHub account per repository

gh can be signed in with several GitHub accounts, and a review must read and post as the right one.
The Agents tab lists each repository shown in [the IDE's own list](#repositories), or a button to
that tab while none is, with a dropdown of **Active
account** — whichever account gh has active, the default — and each github.com account
`gh auth status --json hosts` reports. The choice is kept in
`<herdr app home>/backlog/github-accounts.json` as `{ "<owner/name>": "<login>" }`; Active account is
no entry. A chosen account gh no longer has, or has with a failing token, stays chosen and reads
*no longer signed in*: it is never replaced by another.

Only the review features use the choice; every other gh call runs as gh's active account, as
before. They run gh through `runGh(repository, args)` in `mods/backlog-area/github-accounts.js`,
copied into each mod or skill that needs it and as `scripts/github-accounts.mjs`, which no script
imports at run time: only `tests/github-accounts.test.mjs` loads it. All copies are held
byte for byte by `tests/shared-copies.test.mjs`:

| Step | Does |
| --- | --- |
| Look up | the repository's login in `github-accounts.json`, without regard to case; none runs gh as it is |
| Token | `gh auth token --hostname github.com --user <login>`, passed to that one child process as `GH_TOKEN` (and `GITHUB_TOKEN` dropped from it). Never `gh auth switch`, so no other session's gh changes account. The fetch of a pull request's head reads the token the same way, through `accountToken(repository)`, which answers `{ account, token, error, code }` to `review.mjs` for its one git process; with no account chosen it is gh's active account's token, or none |
| Answer | `{ ok, code, stdout, stderr, repository, account, error }`; `error` names the account and the repository and what to do — sign the account in with `gh auth login`, or choose another here. With an account chosen and gh not startable, it says *gh could not be started* and to check that gh is installed and on the PATH, never to sign in |

No token is stored, logged or shown, and `runGh` never answers one; `accountToken` hands it only to
the caller that runs that one child: output that holds one, or anything shaped like a
GitHub token, reads `[token hidden]`. `tests/github-accounts.test.mjs` holds the lookup, a
signed-out account, a gh that cannot be started, the token read (`accountToken`) and the output.

## The Backlog layout

`layouts/backlog.json` is the whole window: the top bar above, then left to right the menu, the
running session with its Activity pane on the right ([The Activity pane](#the-activity-pane)), the
tool panes and the Queue. `layout.switch {"name":"backlog"}` shows it;
`ctrl-shift-l` cycles back.

| Area | Node id | Shows | Mod |
| --- | --- | --- | --- |
| Top bar | `topbar` | the window's title bar: the Backlog mark, Claude's weekly limit, today's token budget, the notifications bell — the [needs-you](#needs-you) poll — Stop all agents and, on Windows and Linux, the window buttons | `backlog-topbar` |
| Menu | `sidebar` | the mode switcher under the header, then one mode at a time in the `menu-modes` stack: Work — shaping sessions, the long-running agents, the sessions by repository — or the bell, the open questions; New session and the session menu, over a one-row footer: Add machine with the layout settings and Settings buttons beside it | `backlog-area` (`props.modes`, the switcher), `backlog-shaping`, `backlog-agents`, `backlog-projects`, `backlog-notify` (`props.role: "menu"`), `backlog-sessions` (the session menu popup), `backlog-area` (`props.footer`) |
| Session | `session` | the selected or focused agent's chat, or the tab's terminals, or New session, or one of its two pages: the Notifications page or a [pull request's page](#a-pull-requests-page) | `backlog-chat`, the tab, `backlog-sessions` (New session), `backlog-notify` (`props.view: "question"`) and `backlog-reviews` (`props.view: "review"`) in a `views` stack: `chat`, `main`, `new`, `question`, `review` |
| Activity, inside Session | `activity` | that session's entry, branch, pull request, tasks, context and artifacts, on the right of the `views` stack; shown and hidden by the Session header's Activity button, and hidden on both pages | `backlog-session` |
| Tool panes | `tools` | a `tool-tabs` stack, a tab each — drawn only while it has content: Changes, the selected session's diff; Devbook, the followed session's repository devbook; Artifacts, what the session published; Plan, a plan session's entries in waves; Delivery, a task session's delivery run; Evidence, the files its runs left in `.evidence/` | `backlog-changes`; `backlog-devbook`; `backlog-artifacts`; `backlog-delivery` (`props.view: "plan"`); `backlog-delivery`; `backlog-evidence` |
| Queue | `queue` | Backlog's queue across every session and repository, and the Dispatch switch | `backlog-queue` |

Each area column has a `backlog-area` header and a hidden 36 px sibling `<id>-rail`, pinned at that
width by `min` and `max` since herdr's `resizable` covers the whole body row, not one boundary.
The header names no area — its content already does — so `props.label` is the rail's text and the buttons'
tooltips; the Menu's rail draws its modes' icons in place of the text ([The menu column](#the-menu-column)). Collapse toggles both (`layout.toggle`); the session and tool columns are weights, so they take the width.
Full screen hides every other area and rail (`layout.hide`) and shows them again on the way out
(`layout.show`); the Menu and the Queue have none (`props.full: false`); the Menu's header draws New session and Collapse (`newSession`, `mods/backlog-area/buttons.js`), New session showing the Session area's `new` view; the Session header draws Chat, Terminal and Activity before Full screen and Collapse (`activity`), and on either page — the Notifications page, a pull request's — only the last two (`onPage`, `sessionTabs` and `headerButtons` in `mods/backlog-area/buttons.js`). Each page hides the Activity pane and shows it again once the pages are left, only when a page hid it (`activityOnPage`): a pane the person hid stays hidden, also while moving from one page to the other. The session's full screen also zooms the focused pane of a split tab
(`pane.zoom`); a fixed-width area is given a weight while full screen
(`layout.resize`) and its width back after. The Queue starts open, unlike the design, so its mod
starts polling at once and keeps the rail's count current once collapsed.

The tool panes' header draws the `tool-tabs` tabs itself (`backlog-area` with `props.stack`, one tab
per child `title`, `layout.select` on click): herdr-app 0.1.20 takes a stack's `header` only as an
object naming a mod, and refuses the whole layout on the `"tabs"` shorthand. `tests/layout.test.mjs`
holds every `header` in the layout to the fields that version accepts.

It draws only the tabs that have content for what the panes follow, for a session picked in the menu,
a question picked in Notifications and a pull request picked in Reviews alike. Each pane says whether it has content for the
terminal it follows in herdr shared state `backlog.toolContent` (`{ [tab]: { key, has, at, mark } }`), and
the header draws a tab when Layout settings has it on and its pane said yes for the current key: the
picked terminal, `q:<question id>` for a question with no live terminal, `r:<owner/name>#<number>` for
a pull request's page, else the focused agent. A
tab whose pane has not said yet for that key is pending and is not drawn, so no tab shows only to
vanish once clicked. A herdr mod copy starts only the first time its block shows, so a pane never
selected would never say: the header warms it instead. Once a tab has been pending for three
seconds (`WARM_MS`), and only while the Tool panes are open, not under another area's full screen
and in a visible window, the header selects it for one frame (`WARM_DWELL_MS`) and then selects the
person's tab back, unless the person picked another meanwhile — one tab per tick, each at most once
per session followed. The copy then keeps running hidden and reports for every later session; the
person sees a brief flicker per warmed tab once per window or layout start. A pending active tab
keeps its place until its pane says. For a question with no live terminal the panes follow nothing,
and only the tabs its own evidence supports are drawn — Delivery for a run question, Devbook when it
names the devbook; for a pull request's page the panes follow nothing too, and Changes alone is drawn. A tab the evidence supports is drawn whatever its pane said. A tab is hidden by
not drawing it, never by `layout.hide`, so it never fights Layout settings; when the active tab is
not drawn, the first drawn one is selected. With no tab to draw the header says *Nothing to show for
this session* (or *… for this question*), and the Tool panes collapse to their rail on their own,
coming back once a tab has content. Pending tabs hold the area open for up to ten seconds after the
session or question changes (`PENDING_MAX_MS`); past that a pending tab counts as having no content,
so a pane that never knows does not keep the area open. The rule reopens only a collapse it made: a
collapse the person made stays, and an area the person opens with nothing to show stays open until
content comes and goes, or another session or question is picked. It leaves the area alone while an
area is full screen or the Tool panes are off. A pane may also report a `mark` for its tab's title —
`{ count }` a count chip (the Plan tab's done/total), `{ live: true }` a working dot (the Delivery
tab's run in progress) — which the header draws beside the title while the report is for the current
key (`tabMark`). `mods/backlog-area/tool-tabs.js` holds the rules —
byte copies in each pane and in `backlog-notify` (`tests/shared-copies.test.mjs`) — and
`tool-tabs.test.mjs` their tests.

`props.scope` on a header says what the area covers (`mods/backlog-area/scope.js`). The Session
header is `"session"`: it carries an accent underline and names the session it shows, the menu's
pick while focus stays on its tab or else the focused tab's agent, and its Activity pane follows
the same session. The
Queue's header carries the Dispatch switch: `backlog-area` draws it from what `backlog-queue`
publishes (`backlog.queue`) and hands a click back as `backlog.queue.dispatch`, which
`backlog-queue` carries out, since only it talks to Backlog. The tool panes' tabs sit on the left.

`backlog-queue` reads `list_session_requests` and `list_deliveries` under the Herdr mods grant
every 5 seconds while the window is visible, and redraws only when they changed: the listener has
no change feed a mod may reach. It lists the requests still on their way to a session
(`requested`, `claimed`, `started`) by their entry's title, with the dispatcher holding each claim;
a plan request also carries its plan's progress — *done / total* and the bar the Projects menu
draws, done, in a session and ready — from `get_plan_items` for its tag on every read, through
`progress.js`, a byte copy of `backlog-projects`' (`tests/shared-copies.test.mjs` holds it); and
the answers not yet delivered with the session each goes to, named from `list_sessions`. Its
Dispatch switch pauses and resumes the orchestrator's dispatching through `set_dispatch_paused`;
while paused it lists the repositories the pause holds back, each with Resume. Backlog pauses the
queue as a whole, so Resume resumes every repository.

Apart from that switch, a repository Backlog paused after three failed sessions in a row (local
ADR 0080 §5) is listed under *Paused after failures* with its own Resume, through
`resume_repository`, and its waiting requests read as held; while the kill switch is on (§6) a
banner says every agent is stopped. Both come in the `list_session_requests` answer
(`pausedRepositories`, `killSwitch`).

### Layout settings

The **Backlog settings** dialog is one window in four tabs — Layout, Agents
([Launch settings](#launch-settings)), Repositories ([Repositories](#repositories)) and Mods ([Mods update](#mods-update)) — hosted by
`backlog-area`. It opens on Layout from the layout button in the Menu's footer, beside Settings, or
the palette's **Backlog layout settings**, and on Agents from the Agents header's gear or the
palette's **Backlog agents settings** (`backlog-area.agent-settings`), and on Repositories from the
**Choose repositories…** button in Reviews and New session; an opener names the tab in
the shared `backlog.settingsTab` just before `mod.open`. Its body scrolls between the tabs and a
footer holding Close.

The Layout tab lists the parts in one column, each part of a column indented under it, and turns
them on or off, kept per person in
`<herdr app home>/backlog/layout-settings.json` — the app home as [Launch settings](#launch-settings)
resolves it, never the repository. Settings beside it still opens herdr's own settings.

| Part | Node ids |
| --- | --- |
| Top bar | `topbar` |
| Menu, and each of its Work mode's parts: Shaping, Agents, Projects (the bell mode goes with the Menu) | `sidebar`; `backlog-shaping`, `backlog-agents`, `backlog-projects` |
| Tool panes, and each tab: Changes, Devbook, Artifacts, Plan, Delivery, Evidence | `tools`; `changes`, `devbook`, `artifacts`, `plan`, `delivery`, `evidence` |
| Queue | `queue` |

The Session area is always on, and its Activity pane is no part: the Session header's Activity button shows and hides it. A switch applies at once: off hides the part and its rail
(`layout.hide`), on shows it again with its rail hidden (`layout.show`); a full screen is left
first. Each start hides the parts that are off once, from the Session header, and leaves the rest
as they are, so a collapsed area stays collapsed. The last tool tab and the last Work list cannot
be turned off: the switch says *The last Work list shown: turn the Menu off instead.*, or the same
of the tool tab and the Tool panes. Hiding the shown tab selects the first tab left.
A part inside a column that is off keeps its own switch for when the column comes back. With the
Menu off, the palette's **Backlog layout settings** is the way back. With the top bar off the
window has no title bar to drag and, on Windows and Linux, no window buttons; the switch says that
it also stops notifications, the menu's needs-you badges and the Reviews poll, since the top bar's
bell is the [needs-you](#needs-you) poll and the bar runs the [Reviews](#reviews) poll. The palette's **Answer what Backlog is waiting on** still opens the
Notifications page. The Menu's bell mode has no switch of its own: it goes with the Menu. The
[menu's modes](#the-menu-column) are no parts either: switching one selects a child of the
`menu-modes` stack and never hides or shows a part, so a part turned off stays off in every mode.
`mods/backlog-area/layout-settings.js`
holds the rules, held by `tests/layout-settings.test.mjs` against the layout's own ids.

#### Repositories

The dialog's **Repositories** tab holds the repositories the IDE works with, its own list: no mod
asks the Backlog app for one. [Reviews](#reviews), [New session](#new-session), the
[GitHub account rows](#github-account-per-repository) and the [bell's](#needs-you) group names read
it from `<herdr app home>/backlog/repositories.json`:

```json
{ "repositories": [{ "repository": "acme/webshop", "alias": "webshop", "folder": "D:/Repos/webshop", "shown": true }] }
```

| In the tab | Does |
| --- | --- |
| **Choose folder…** | adds the repository a picked folder is a clone of: `owner/name` from git's `origin`, the folder the clone itself when a worktree or subfolder was picked. A folder that is no clone, or has no GitHub origin, is refused and says so |
| An `owner/name` and **Add** | adds one without a clone folder: Reviews and a pull request's Overview work; New session, its changes and its review sessions need the folder |
| Short name | what the lists call it; Enter keeps it, empty is the repository's own name. Reviews names two that share one by owner/name |
| **Choose…**, **Clear** | its clone folder. A clone of another repository is kept, as a fork's is, and the row says in red whose it is; so does a folder that is gone or that git cannot check |
| **Shown** / **Hidden** | a hidden one stays in the list and is left out of Reviews, whose poll never reads it, of New session and of the account rows |
| **Remove** | takes it off the list; nothing on disk or GitHub changes |

While the list is empty the tab offers the repositories the IDE already knows, each ticked, and
**Add** keeps the ticked ones. They come from the folders of herdr's terminals and spaces, New
session's recent folders, `reviews.json`, `agent-settings.json` and `github-accounts.json`
(`find-repositories.js`), never from Backlog. Nothing is added without that click. Until then
Reviews keeps reading the repositories it last read, and New session lists the folders of live and
recent sessions; both show **Choose repositories…**.

A file that cannot be read whole counts for the part that can, and is never written over: the tab
says what is wrong, and only **Replace the file** writes it, with the old text kept as
`repositories.json.bak`; a file that cannot be opened at all has no such button. Each kept change sets the shared `backlog.repositories`, on which the other
mods read the file again, so no restart is needed. `mods/backlog-area/repositories.js` holds the
rules, copied byte for byte into the mods that read the list; `tests/repositories.test.mjs` holds them.

#### Mods update

The dialog's **Mods** tab compares the newest backlog-herdr version Claude Code has installed, in
`~/.claude` or any [account](#accounts)'s folder (`plugins/installed_plugins.json` in each), with
the version stamped in `<herdr app home>/backlog/mods-version.json`. When the plugin is newer, or
nothing is stamped yet,
its one status line reads `Mods <plugin version> available — installed <stamp>` (or `installed
version unknown`) and the tab carries a dot; **Update**, shown only then, runs that plugin's
`scripts/install-mods.mjs` ([Pinned mods and layouts](#pinned-mods-and-layouts)) and herdr reloads
every mod and layout the copy changed. Nothing updates on its own, and herdr-app's own updates stay
herdr's (Settings). `mods/backlog-area/mods-update.js` holds the comparison and the lock file's
rules, held by `tests/install-mods.test.mjs`, which also runs the script end to end.

## The Backlog theme

`theme/backlog-theme.js` is the one module every Backlog mod imports for its look: the plugin's own
dark design tokens in `theme/tokens.json` — the colours, the Inter, Poppins and Fira Code families,
type sizes, weights, spacing, radii and border widths, in px — the state colours the design draws for working, needs
you, done and idle, herdr's theme colour names, `palette` (below), and five helpers that style an
element a mod built and return it: `row`, `badge`, `sectionHeader`, `button` and `message`.

`message` is every inline error, warning or info line a mod shows: a bordered strip on the tone's
surface, led by a round marker whose glyph says the tone (✕ error, ! warning, i info), so the tone
never rests on colour alone. The helpers build no element, so the mod passes its own `div()` as
`marker`, then adds the text and any action. `messageTone(tone)` returns the tone's `surface`,
`ink` and `glyph`; any other tone is an error.

```js
import { row, badge, sectionHeader, message, state } from "./backlog-theme.js";

sectionHeader(h_flex(), "2 · agents");
row(h_flex().id("agent-x"), { selected }).child(...).child(badge(div(), { tone: "needsYou" }).child("1"));
message(h_flex().mx(8), { tone: "warning", marker: div() }).child(div().flex_1().min_w(0).child(text));
```

| State | Colour | Token |
| --- | --- | --- |
| working | `#7FD1C1` | `state.working` |
| needs you (herdr's `blocked`) | `#F0A868` | `state.needsYou` |
| done | `#72C086` | `state.done` |
| idle | `#8595AD` | `state.idle` |

The module is generated: `node plugins/backlog-herdr/theme/generate.mjs` rewrites it from
`tokens.json`, appending the hand-written `theme/helpers.js`, copies it byte for byte into every
`local:` mod's folder `mods.lock.json` lists — a herdr mod imports only from its own folder, so each
imports `./backlog-theme.js` and the copy travels with the mod — and sets the root of
`layouts/backlog.json` from the same values — `theme` (herdr's dark `graphite`, for its ANSI
colours), `colors` (every herdr colour name the mods draw with), `font` Fira Code and `ui_font`
Inter. `--check` exits 1 when the module, a mod's copy or the layout is stale. Edit
`tokens.json` or `helpers.js`, never the module or a copy. The plugin owns these values: they
started as Backlog's `components.css` tokens and no longer follow that stylesheet, so a Backlog
restyle reaches herdr only by an edit here. The generator refuses a `tokens.json` group that is
missing, extra or holds a value of the wrong kind. `tests/theme.test.mjs` holds every token the
module exports to `tokens.json`, and the module and layout to what the generator writes; `tests/shared-copies.test.mjs`
fails on any mod's copy that drifted from `theme/backlog-theme.js`.

Every mod draws from it, Backlog's own and the four vendored ones alike, so each matches its
artboard in the design. A mod reads its colours as `palette(theme())`: herdr's theme names with
Backlog's value for each, whatever theme the person picked in herdr (a theme pick overrides the
layout's `colors`), plus the design's tints herdr has no name for — `strong`, `light`,
`warning`, `error`, `errorText`, `success`, `successText` and `info`. Words are in Inter, titles
in Poppins, code and figures in Fira Code. `tests/theme.test.mjs` fails on a local mod whose
`main.js` does not import the module or that reads `theme()` outside `palette()`. Each vendored
mod's `CHANGES.md` says what the restyle changed against its original. `mods.lock.json` pins no
gallery mod; the layout's `pane` and `workspace-chrome` are herdr's own built-ins, drawn in the
layout's `colors`.

[`docs/backlog-layout.png`](docs/backlog-layout.png) is a `herdr-app shot` of the whole layout,
taken on herdr-app 0.1.20 from a sandbox home with no Backlog app running.

## The top bar

`backlog-topbar` is the design's TopBar, 48 px above every area. Left to right: the Backlog mark,
as wide as the menu under it; Claude's weekly limit and today's token budget; on the right the
notifications button and Stop all agents.

The bar is also the window's title bar. The layout sets `"titlebar": "none"` on its root, so herdr
draws no system title bar, and `"window_drag": true` on `topbar`. Dragging the brand or the empty
space between the meters and the actions moves the window, and a double-click there maximises or
restores it. The meters, the bell, Stop all agents and the window buttons take their own press, so
none of them starts a drag. On Windows and Linux, where herdr's `window().buttons` is true,
minimise, maximise — restore once maximised — and close sit flush at the right end, each the bar's
full 48 px high and 46 px wide; close turns the error colour on hover. On macOS the system's traffic
lights stay, at the root's `traffic_lights`, and the brand leaves them room inside the menu's width.

The weekly meter runs Agent Usage's limits step — `collect.mjs --limits` in the installed
`backlog-usage`, the same light poll its glance makes — every minute while the window is visible,
and takes the reading the Agent Usage dialog publishes in `backlog-usage.limits` when that one is
newer. It reads *—* until a statusline has written a reading into
`<account folder>/statusline/.usage-cache.json`; nothing Backlog installs writes one, and
`backlog-usage`'s `statusline.mjs` is the writer to wire in by hand (below). A click opens the Agent
Usage dialog. The meter is the Default account's (`~/.claude`); once another
[account](#accounts)'s folder holds a statusline reading, a short line beside it names each, as
`Work 70%`. The Agent Usage dialog offers a choice of account over its ranges, and shows a row for
each account under the verdict: its reading, else the weekly limit its transcripts say it hit and
when that resets, else why there is nothing — never a percentage no reading gave.

`statusline.mjs` takes the document Claude Code pipes to an account's `statusLine` command, writes
its `rate_limits` to that account's cache file, and hands the same document on to the command given
after `--`, printing what that prints. To wire it, put it in front of the account's own command in
its `settings.json`:
`"statusLine": { "type": "command", "command": "node <herdr app home>/mods/backlog-usage/statusline.mjs -- <the command there before>" }`.
Claude Code passes `rate_limits` only to claude.ai subscribers, after a session's first reply.

The budget meter and Stop all agents read `get_agent_limits` every 30 seconds while the window is
visible (local ADR 0080 §4, §6). The meter is today's uncached spend — the figure
`list_run_usage` reports — over the daily budget set in Backlog's Settings, *Agent limits*; it
reads *—* while no budget is set, and turns blocked once the budget is reached. Stop all agents
sets the kill switch through `set_kill_switch`: the orchestrator and every project manager stop
at their next check-in, and running sessions finish their turn. While it is on the button reads
Release agents and clears it.

The notifications button is the [needs-you](#needs-you) bell: it polls Backlog, raises the toasts
and shows the count `backlog.needsYou` holds, from byte copies of `backlog-notify`'s `needs-you.js` and
`backlog-queue`'s `backlog.js` (`tests/shared-copies.test.mjs` holds them). A click opens the
Notifications page in the Session area on the oldest open question.

The bar also runs the [Reviews](#reviews) poll every 2 minutes while the window is visible, from its
copy of `backlog-reviews`' `reviews-poll.js`, and publishes `backlog.reviews`. After a herdr start
it publishes the list kept in `backlog/reviews.json` until the first read answers.

## Needs you

The top bar's bell reads `list_needs_you` every 5 seconds while the window is visible, backing off to
30 seconds after a failure: every question Backlog holds open for the person — a Claude session's
through the question relay (local ADR 0041), a delivery run's gate, a long-running agent's `ask`. It
raises a herdr notification through `notify()` for each new one and shows the count on the bell.
With the top bar off nothing polls: the chat's question card reads Backlog itself only while `backlog.needsYou` was never published; turned off mid-session, the last list stays until the next restart.

The questions are listed in the Menu's bell mode (`backlog-notify`, props `{ "role": "menu" }`), the
last child of the [menu's](#the-menu-column) `menu-modes` stack: the filters, then the groups. The
mode draws no header row; the count sits on the switcher's bell. It polls nothing itself.

- **Groups.** One foldable group per project, with its count, named by the repository's short name in
  [the IDE's list](#repositories), else its owner/name. The questions without a repository sit under *No
  project*, last; the other groups are ordered by their oldest open question, so a filter never
  reorders them, and the questions inside a group oldest first.
- **Rows.** The title, then its kind, where it came from and its age; the picked one highlighted. A
  delivery run's question (subject `sessions/run/<runId>`) is an *Approval*, every other one a
  *Question*. Where it came from: *Delivery run*, the name of the session it waits in (its herdr
  tab's, else its terminal's; *Claude session* when it runs nowhere here), else the place or system
  its origin names.
- **Filters.** A project dropdown, *All projects* first, then *All*, *Approvals* and *Questions*
  with their counts in the chosen project. They live in `backlog.notificationFilter`
  (`{ project, kind }`), so the page's pager reads them too. With nothing waiting they are hidden and
  the list says *Nothing waiting on you.*, at 13 px; with nothing let through, *Nothing matches
  these filters.*

A question is answered on the **Notifications page**, the Session area's `question` view
(`backlog-notify`, props `{ "view": "question" }`), the phone's card filling the area: on top the
pager — Previous, *n / total* with a dot per question, Next — then the meta line — the kind and
severity as glyphs, the system, then the project, the source and the age — then the whole title, the summary and
the question's Markdown body, the evidence the asker gave, scrolling above the answers. A delivery run's
stages in that body (its `run-stages` fence) are a row of steps, as on the Backlog app's cards: a press
opens what a stage reported, and a blocked stage or one without evidence starts open. Under the
choices, only where the question or one of its choices takes text, the label *Or answer in your
words* stands above a free-text field that reads *Type your answer*; a question that offers only
choices shows its choices alone. It answers
through `answer_question`, as this desktop, so the phone app and the Backlog app see the same
question answered, then moves to the next open question; with none left it says *Nothing waiting on
you.*, at 13 px as in the list, and stays. It reads `list_needs_you` for the full questions only while it shows. Previous,
Next and the move after an answer follow the list: its order, through what its filters let through. The Session
header names it *Notifications* and draws no Chat, Terminal or Activity there, and the Activity pane
is hidden; picking a session in the menu or New session leaves it.

Everything that opens the page writes the question to show to `backlog.selectedQuestion`
(`{ id, at }`) and runs `backlog-area.notifications`, which expands a collapsed Session area — leaving
full screen — selects the page, and switches the Menu to its bell mode:

| From | Question |
| --- | --- |
| A row of the Menu's bell mode | that one |
| The bell | the list's first row under its filters, else the first row unfiltered |
| A toast's click (`backlog-topbar.notification-<id>`) | the one it raised |
| The palette's **Answer what Backlog is waiting on** (`backlog-area.answer-notifications`) | the first open one, with the filters cleared; it works with the top bar off |

Previous, Next and an answer move the pick, so the highlighted row is always the question shown; a
pick no longer open settles on the question shown. A toast or the bell that opens a question the
filters hide clears the filters first, so the list shows it. The palette's Answer clears them
always, hidden question or not (`answerWrites` in `mods/backlog-area/buttons.js`, held against
`needs-you.js`'s `FILTER` and `ALL` by `tests/layout.test.mjs`). herdr delivers a `<mod>.<command>` to shown copies
only, which is why the toasts go to the top bar, always on screen while it is on.

The question shown sets the session the tool panes follow
(`backlog.selectedSession`, `from: "notifications"`, with the question's `id` and its `evidence`): a
session's question (subject `sessions/session/<transcript id>`) the terminal labelled
`claude.session=<id>`; a delivery run's (subject `sessions/run/<runId>`) the terminal found by looking
the run up in [the run files](#the-run-files) of every live terminal's worktree and matching its
`sessionIds` (the only terminal there when none matches). A question with no live terminal selects `terminal: null`, which every
pane reads as nothing to follow — never the focused agent — until the page is left. A run question
also offers **Changes**, **Delivery**, **Artifacts**, **Evidence** and, when its evidence names the devbook, **Devbook** — only those the Tool panes draw:
each expands the Tool panes and selects that tab, and the page stays. `mods/backlog-notify/` holds
the logic in `needs-you.js`, `notifications.js`, `review.js` and `stages.js`, each with its tests.

The bell publishes what waits in herdr's shared state, for the menu mods' badges, the switcher's
bell and the bell mode:

```js
shared("backlog.needsYou") // { count, sessions: [transcript id], questions: [{ id, title, session, askedAt, repository, project, kind, source }], error }
```

Each question carries its `repository` (owner/name, null without one), the `project` it is listed
under (the alias, else the owner/name), its `kind` (`approval` or `question`) and its `source`; the
bell takes the aliases from [the IDE's list](#repositories). Every copy of
`needs-you.js` — `backlog-notify`'s, `backlog-topbar`'s and `backlog-chat`'s — stays byte-equal.
`sessions` holds each Claude session with an open question once, by the transcript id its
`link_session` carries and the orchestrator labels its terminal with (`claude.session=<id>`);
`error` is true while Backlog cannot be read, so a menu keeps its badges rather than clearing
them.

## The menu column

The menu column is a mode switcher over one mode at a time. The switcher is a 42 px strip under the
Menu header (`sidebar-modes`, `backlog-area` with `props.modes`): **Work**, **Reviews**, then a bell.
Under it the `menu-modes` stack holds one child per mode — `menu-work`, a column of Shaping, Agents
and Projects, `backlog-reviews`, the team members' [pull requests](#reviews), and
`backlog-notifications`, the [Notifications](#needs-you) list. A click selects that child
(`layout.select`), as the Session header switches its `views`; it never hides or shows a part, so
[Layout settings](#layout-settings) keeps its switches, and it changes the menu alone: the Session
area and the tool panes stay as they were. The window starts in Work and keeps the chosen mode until
it closes. herdr keeps a stack's child across restarts, so the first `backlog-area` copy to start
selects Work once per app start (`backlog.menuStarted`); a window with the Session area collapsed
starts in Work too. The bell draws no word, only its icon and the count `backlog.needsYou` holds; Reviews
draws its word and the count of pull requests waiting on the person that `backlog.reviews` holds.
Every count shows in every mode; a tooltip, herdr's accessible name, reads *Notifications, 4
waiting* or *Reviews, 3 for you*. The top bar's bell, a
toast's click and the palette's **Answer what Backlog is waiting on** switch the menu to the bell
mode as they open the page. Each mode is as wide as its word, or its icon and count, with the strip's
spare width shared out, and none wraps, so at the Menu's 200 px minimum every mode stays readable. Collapsed, the Menu's rail shows Expand, then one
icon per mode with its count under it; an icon opens the Menu in that mode.
`mods/backlog-area/menu-modes.js` holds the rules, held by `menu-modes.test.mjs` and, against the
layout, `tests/layout.test.mjs`.

The lists are five mods, each installed, updated and restyled on its own: Shaping,
Agents, Projects, [Reviews](#reviews) and [Notifications](#needs-you). They replace herdr's shipped sidebar (its `spaces`
and `agents` lists) and share the session selected in the menu, as herdr shared state
`backlog.selectedSession` (`{ terminal, tab, from }`; a pick from Notifications adds `question` and
`evidence`, and may have `terminal: null`), the question picked, as `backlog.selectedQuestion`
(`{ id, at }`), and the rows marked unread, as `backlog.unread`; the tool panes report their content
as `backlog.toolContent`. Every key they share starts `backlog.`. A sixth, `backlog-sessions`, draws in none of them: it is the [New
session](#new-session) view the Menu header's + shows in the Session area, and the [session
menu](#the-session-menu) they open.

### Reviews

`backlog-reviews` is the Reviews mode: every pull request still open in the repositories shown in
[the IDE's list](#repositories), by someone else, also when nobody asked for the person's review. Drafts, bots
and anything opened by one of the accounts gh is signed in with are left out. A pull request whose
author's account is gone is listed, its author shown as *deleted account*. It reads GitHub
through gh, not Backlog's own pull request contract: `reviews.mjs`, a Node script beside the mod,
reads each repository with `gh api graphql` as the account chosen for it ([GitHub account
per repository](#github-account-per-repository)) and asks the same call which pull requests ask for
the viewer (`review-requested:@me`, by name or through a team).

Both lists, the open pull requests and those that ask for the viewer, are read to their end, 100 a
page and one gh call a page, up to 10 pages each. A repository with more than was read is marked
`cut` in the document, and its group says *This list is not complete: the repository has more open
pull requests than are read.* A page that cannot be read fails that repository's whole read.

One foldable group per project, named by its alias, with the number waiting on the person. Inside
a group, by place and then longest waiting first:

| Place | When | Row says |
| --- | --- | --- |
| 1 | the person's review is requested | *asked 2d ago* |
| 2 | new commits since the person's last review | *changed 1d ago* |
| 3 | nobody asked and the person has not reviewed it | *open 3d* |
| 4 | the person commented or asked for changes, and nothing is new | *waiting on author* |
| 5 | the person approved it, and nothing is new | *approved* |

A row also shows the author, the number and, in red, *checks failing*, else what its review stands at — *reviewing* or *3 to decide* ([the Remarks tab](#the-remarks-tab)); a click opens [its
page](#a-pull-requests-page) in the Session area, and the row stays highlighted while it shows.
The count on the switcher, the rail and each group is places 1 and 2 only. Two filters, a project
and a team member, sit above the groups, hidden while there is nothing to filter; with nothing open
the mode reads *No team member is waiting for your review.*, and with nothing left by the filters
*Nothing matches these filters.*

The read runs every 2 minutes while the window is visible, from the [top bar](#the-top-bar), so it
runs in every mode and with the Menu collapsed, as the bell's does, and once more when the mode
opens on a list older than 30 seconds. Each read covers the repositories
shown in [the IDE's list](#repositories) and publishes the script's answer as `backlog.reviews`; a
change to the list starts a read, and a hidden repository leaves the mode before that read ends. The script keeps the repositories it read and the rows in
`<herdr app home>/backlog/reviews.json`. While the list is missing or cannot be read, the kept
repositories are read again and the mode says so, with **Choose repositories…**. After a herdr start the mode shows that kept list
until the first read answers, and the top bar publishes it for the counts. A project that cannot be read keeps its last rows
and says *Could not be read from GitHub.* with **Try again**, which reads that project alone; the
others are unaffected. When GitHub answers for no project at all, the mode shows *Pull requests
could not be read from GitHub. Check your GitHub sign-in, then try again.* and **Try again**. The
mode raises no toast. `reviews.mjs` (the read), `reviews.js` (the groups, filters and words) and
`reviews-poll.js` (the poll, copied byte for byte into `backlog-topbar`) are held by
`reviews.test.mjs` on recorded gh answers in `tests/fixtures/reviews`.

### A pull request's page

A click on a row of Reviews writes the pull request to `backlog.selectedReview`
(`{ repository, alias, number, at }`), makes the tool panes follow nothing
(`backlog.selectedSession` `{ terminal: null, from: "review", review: "<owner/name>#<number>",
evidence: ["changes"] }`) and runs `backlog-area.review`, which expands a collapsed Session area —
leaving full screen — and selects the `review` view: `backlog-reviews` with `props.view: "review"`.
The Menu stays in Reviews. The Session header reads `webshop #412` — the project's alias and the
number — with *Review* beside it, and draws no Chat, Terminal or Activity; the Activity pane is
hidden as on the Notifications page ([the Backlog layout](#the-backlog-layout)). Picking a session,
a question or New session leaves the page.

The page opens with the title and why it is listed, from the row's place: *Sanne asked for your
review 2 days ago*, *… pushed changes after your review*, *… opened it …; nobody asked you yet*,
*Waiting on … since your review …*, *You approved this …*. Its tabs are **Overview** and
**Walkthrough** ([the Walkthrough tab](#the-walkthrough-tab)) and **Remarks** ([the Remarks
tab](#the-remarks-tab)). The Overview shows, above the [skill cards](#the-review-session):

| Line | From |
| --- | --- |
| the description's first paragraph | plain text: a template's `<!-- -->` and Markdown heading lines dropped, cut at 600 characters |
| Checks | the head commit's: *14 of 14 passed*, *1 of 9 failing* (red), *2 of 9 running*, *No checks* |
| Other reviewers | each one's latest review but yours, then the open requests: *Milan approved, team web is asked*; *None yet* |
| Since your review | *You have not reviewed this yet*, *Nothing new*, *2 commits since your review*, or that the branch was pushed again |
| Reviews posted as | the account chosen for the repository ([GitHub account per repository](#github-account-per-repository)), else gh's active one |
| **Open on GitHub** | `https://github.com/<owner/name>/pull/<number>`, built from the pick, never an address GitHub gave |

Every word from GitHub is drawn as text: nothing is rendered as Markdown, run or followed.

On each pick the page runs `review.mjs` once: one `gh api graphql` call as the repository's account,
then, when [the IDE's list](#repositories) holds a clone folder for the repository, one `git fetch` there of
`refs/pull/<number>/head` into `refs/backlog/reviews/<number>` and the base branch into
`refs/backlog/review-bases/<number>`, from `https://github.com/<owner/name>.git`. The account's token
reaches that one git process as an HTTP header in git's environment (`GIT_CONFIG_*`), never in an
argument, a file or the clone's config. The fetch writes those two refs and their objects only — no
tag, no `FETCH_HEAD`, never the working tree, a branch or the index. The page publishes the result
as `backlog.reviewChanges` for [the Changes tab](#the-changes-tab). Without a clone folder the
overview still shows. `review.mjs` and `review-page.js` are held by `review.test.mjs`, the fetch on a
temporary repository.

### The Walkthrough tab

The tab draws the stored `walkthrough.json` ([pr-walkthrough](#pr-walkthrough)), read again with the
session's status every 5 seconds while the page shows, so it reads finished as soon as the skill
saves the file, without a reload. While the walkthrough runs the tab title says *running*.

| State | Shows |
| --- | --- |
| Not started | what the skill does and **Walk me through it**, which starts it as the card does; off, saying why, while it cannot start |
| Running | *Claude is reading 3 files for the walkthrough.* — the files the fetch counted — and **Stop**; *Claude is waiting for your permission or an answer.* with **Show progress** while it waits on the person |
| Finished | the gist, then the numbered steps — title, text, and file with its lines — and under them the files in `rest`, folded, each with why it can be skimmed |
| Older head | the same, under *The pull request changed since this walkthrough: its lines may have moved.* with **Walk me through it again** |
| Cannot be read | that the stored walkthrough cannot be read and why — an empty file, not JSON, or no gist or steps — with **Walk me through it again** |

A step's click publishes `backlog.reviewJump` (`{ review, file, start, end, side, at }`) and opens the
Changes tab, which shows its file at its lines, on the old side for removed code, marked. The step
whose lines Changes shows is marked in the tab. Opening the tab on a finished walkthrough shows its
first step in Changes, unless a step is shown already. **Walk me
through it again** sends the skill to the session again; sent after the stored file was written and
neither stopped nor its session gone, the walkthrough reads running until the new file is saved
(`review-session.js` `skillState`, from the file times `review-session.mjs status` answers).

Under the steps, **Ask Claude about this change** sends the question typed to the pull request's
session — resuming or starting it as a card does — and shows its chat, where the answer appears;
it is no skill run, so no card changes. Beside it, while the installed `backlog-herdr` has
`pr-review`, **Review it** starts the review, **Show progress** shows it while it runs, and **See
remarks** shows the [Remarks tab](#the-remarks-tab) once the review is done. `walkthrough-tab.js`
holds the rules, held by `walkthrough-tab.test.mjs`.

### The Remarks tab

The tab draws the stored `remarks.json` ([pr-walkthrough](#pr-walkthrough)): the remarks
[`pr-review`](#pr-review) drafted, those the person made in a walkthrough, and the person's own from the
Changes tab, read again with the session's status every 5 seconds. Only a press on the bar under the
remarks posts them, as one GitHub review; no skill or session posts.

| State | Shows |
| --- | --- |
| Not started | what the skill does and **Review it**, which starts it as the card does; off, saying why, while it cannot start |
| Running | *Claude is reviewing 3 files. Its remarks appear here.* — the files the fetch counted — and **Stop**; *Claude is waiting for your permission or an answer.* with **Show progress** while it waits on the person |
| Finished, nothing found | *Claude found nothing to remark on.* |
| Finished | each remark: its kind, file and line, words, and **Approve**, **Reject** and **Edit**; a posted one says *Posted* with **Show the review on GitHub** instead |
| Older head | the same, under *The pull request changed since this review: its remarks may be on lines that moved.* with **Review it again**, when the last review ran at another head commit; a remark kept from an earlier head says *on an older commit* on its row |
| Cannot be read | that the stored remarks cannot be read and why, with **Review it again** |

| Action | Does |
| --- | --- |
| **Approve**, **Reject** | records the decision (`approved`, `rejected`); the one chosen, pressed again, takes it back. A rejected remark stays, struck through |
| **Edit** | opens a box with the words; what is typed is saved 0.4 seconds after the last key, keeping the drafted words as `drafted`, and does not approve; a rerun of the review keeps an edited remark and drafts nothing on its place ([pr-review](#pr-review)). **Done** closes it |
| a remark's click | publishes `backlog.reviewJump` with the remark and opens the Changes tab, which shows its line, marked, with the remark under it |

The bar under the remarks is drawn once a review is finished, and in any state while a remark waits
to be posted, the person's own before any review included.

The tab's title says *3 to decide* while remarks wait, *running* while the review runs, and *all
decided* only after a finished review with remarks of which none waits; the
Reviews row says *reviewing* while it runs and *3 to decide* while remarks wait — `review-session.mjs
marks`, read every 5 seconds while the mode shows and at once after a remark is saved
(`backlog.reviewRemarks`). A rerun of the review replaces only its own undecided remarks the person did not edit. Every change
runs `remarks.mjs` (`decide`, `edit`, `add`), which writes through the shared store.
`remarks-tab.js` holds the rules, held by `remarks.test.mjs` with the store, two writers at once and
the script. A decision pressed while another is saved waits its turn: the presses run one at a
time, in the order pressed (`pressQueue` and `failureToShow` in
`mods/backlog-reviews/remark-actions.js`, held by `remark-actions.test.mjs`). A save that failed
stays said after the presses behind it saved, while its pull request is still the one shown.

#### Posting the review

The bar under the remarks says what will be posted and to whose pull request — *2 approved remarks
will be posted to sanne's pull request, all marked "AI: " as Claude drafted them. 1 still to decide
and 1 rejected stay here.* — with an optional
message and **Comment only**, **Request changes** and **Approve pull request**. The clause names how
many of them Claude drafted and is left out when it drafted none. A press runs
`post-review.mjs`, which posts one review through gh as the account chosen for the repository, pinned
to the head commit the remarks were made for:

| Part | Goes to GitHub as |
| --- | --- |
| each approved remark not posted before, on a line | a review comment on that line; on a removed line the diff's old side (`LEFT`) |
| one on a whole file | the review's body, under the file's name, after the message: a review holds no comment on a whole file |
| a remark Claude drafted | its words after `AI: `, also when the person edited them |
| the person's own remarks and the message | their words, unlabelled |

Rejected and undecided remarks stay in the tab, and so does one approved at an older head commit,
since its line may have moved; the bar counts each. The bar and `post-review.mjs` count what a press
posts by one rule (`isPending` in `remarks-tab.js`): approved, not posted before, made for the head
commit, and drawable by the tab. A remark the tab cannot draw is not posted. **Comment only** and **Request changes** are off
until a remark is approved or a message typed; **Approve pull request** posts without either. While a
review posts, all three are off, so a double press posts once.

| What happens | The bar |
| --- | --- |
| GitHub takes it | marks each posted remark `posted: { id, url, at }` in `remarks.json`, clears the message, reads the list again and says *The review is posted.* with **Open on GitHub** |
| GitHub's head is not the one the remarks were made for (read again right before posting) | posts nothing, says so, and offers **Review it again** |
| GitHub refuses it (HTTP 4xx) | shows GitHub's reason and keeps every remark and the message |
| the answer is lost (a timeout, a dropped connection, a 5xx) | reads the pull request's reviews first: one by the same account with the same head, kind and body since the press is taken as posted only when its comments are the ones sent, each file and its words as often; up to three such reviews are read, the newest first. None that holds them says to post it again; reviews or comments that cannot be read, or more than three that look like it, say to look on the pull request before posting again. An approval without remarks or words is an equal bare approval |
| `post-review.mjs` exits 2, as it does under any Claude session: `BACKLOG_REVIEW` is 1 or `CLAUDECODE` is set in its environment | posts nothing and says *The review was not posted: herdr was started from a Claude session's shell. Start herdr from another shell, then post again.* |

`post-review.test.mjs` holds the request each button sends, the label, the moved head, the lost answer,
the exact match of a lost answer by its comments, the refusal under any Claude session
and a refusal against recorded gh answers, and the bar's rules; nothing is sent to GitHub.
The bar's command, when a press may post and what a posted answer clears are `postArgv`, `mayPost`
and `afterPost` in `mods/backlog-reviews/remark-actions.js`; `remark-actions.test.mjs` holds them
and `main.js`'s use of them, and holds the bar's wait (`POST_TIMEOUT_MS`, 390 seconds) above the
script's slowest run: the 12 gh processes it can start (`GH_RUNS_MAX`), a token read before each of
six calls included, 30 seconds apiece.

### The review session

The walkthrough and the review of a pull request run in one Claude session. The Overview ends on
its skill cards: **Walkthrough** (`/backlog-herdr:pr-walkthrough`) and, only while the installed
`backlog-herdr` has a `skills/pr-review/SKILL.md` (read from the
`plugins/installed_plugins.json` of the account the session runs under, under the id
`backlog-herdr@jsdotnet-backlog`, as the [hook](#held-read-only) is), **Review** (`/backlog-herdr:pr-review`).

| Card | When | Offers |
| --- | --- | --- |
| Not started | never sent, stopped since, or its session is gone | *Walk me through it* or *Review it*; off, saying why, while the other skill runs |
| Running | sent to the live session | **Show progress** and **Stop**; *Claude is waiting for your permission or an answer.* while herdr reports it blocked or `backlog.needsYou` lists its conversation |
| Done | the walkthrough is stored (`walkthrough.json`), or a review ran (`review.json`, written also when it found nothing) | **Open**, which shows the session as Show progress does, while the session is there |

| Step | Does |
| --- | --- |
| Start | `tab.new` in the repository's clone folder ([Repositories](#repositories)), in the background (`focus: false`), named `Review <alias> #<number>`, running `bin/start-claude.ps1 --session-id <new id>` under the entry sessions' permission mode and the repository's account ([Launch settings](#launch-settings), [Accounts](#accounts)), with `--backlog-review --disallowedTools Edit,NotebookEdit,mcp__*` ([read-only](#held-read-only)); its first message is the skill and `https://github.com/<owner/name>/pull/<number>`. No worktree: the session reads the clone's files and the pull request through `walkthrough.mjs`. No card starts before the session's record has been read |
| Label | the terminal whose argv names the conversation gets `backlog.review=<owner/name>#<number>` and `claude.session=<id>`. Shaping, Agents and Projects leave a terminal with `backlog.review` out, so Work does not change; the session is reached from its page alone |
| The other skill | `hc send` to the labelled terminal; an unlabelled one herdr restored on the same conversation is labelled and sent to; with none, the launcher on `--resume <id>`, under the account recorded at the start, with that skill as its first message, labelled again. A live session that is not held read-only is never sent to (below) |
| Show progress | picks the terminal (`backlog.selectedSession` from `review`), shows the chat and focuses the tab; the Session header then offers *← webshop #412*, back to the page |
| Stop | Esc to the session, as the chat's Stop: the skill is interrupted, the session kept, and the card reads not started; an Esc that did not reach it says so and leaves the card running |
| A failed start or resume | no terminal within 30 seconds, a label refused, or Claude not reporting within 90: the card says why, the tab is closed — found by its name among the tabs new since the start when its terminal never showed — and the record is dropped, so the next click starts a new conversation |

The session's record is `session.json` in the pull request's [stored review folder](#pr-walkthrough),
`{ transcriptId, configDir, sent, stopped }`, written by `review-session.mjs`. After a Reviews read,
at most every 10 minutes, the mode asks GitHub (`gh pr view --json state`, as the repository's
account) about each stored pull request the read no longer listed in a repository it did read;
merged or closed, `refs/backlog/reviews/<number>` and `refs/backlog/review-bases/<number>` are
deleted from the clone, the stored folder is removed, and its session is ended once idle (`tab.close`,
else `terminal.kill`); one still working is ended on a later tick, the keys kept across window restarts.
While the clone is not known, or a ref could not be removed, the stored folder stays and a later
pass tries again; the reason is logged to `<herdr app home>/backlog/reviews-cleanup.log`.
`review-session.js` holds the rules and `review-session.mjs` the file and git work, both held by
`review-session.test.mjs`: the state rules, the label filter and the clean-up on a temporary repository.

#### Held read-only

A review session changes no file of the clone and posts nothing to GitHub. Four parts hold it:

| Part | Does |
| --- | --- |
| The flags | `--disallowedTools Edit,NotebookEdit,mcp__*` starts the session without those tools |
| The marker | `start-claude.ps1 --backlog-review` sets `BACKLOG_REVIEW=1` on the `claude` process and keeps the option in the resume command; without the option it clears the variable |
| The hook | `hooks/review-policy.mjs`, a `PreToolUse` hook on every tool (`hooks/hooks.json`), in sub-agents too. In a marked session it allows by name and denies the rest, and never asks; unmarked it answers nothing. Its handler carries `"onFailure": "block"`: a hook that cannot start, runs past its 5-second timeout, exits with a code other than 0 or 2 or writes output Claude Code cannot read blocks the call |
| The poster | `post-review.mjs` exits 2, with nothing read or sent, where `BACKLOG_REVIEW` is 1 or `CLAUDECODE` is set: no Claude session's shell posts a review through it. It reads the environment it is handed, so a session that clears the variables, imports its `post` itself or calls `gh api` is not stopped by it |

What the hook lets a marked session do; `hooks/review-policy.mjs` holds the exact lists:

- **Tools by name.** The tools that read, search, ask the person, hand work on, or keep the
  session's own to-do and task list. Every other tool
  is denied, one added later too, and so are the tools that read a background shell's output. A
  sub-agent that asks for `isolation` is denied: its worktree would have git run in the clone.
- **Shell.** One command: `node`, this plugin's `walkthrough.mjs` by its absolute path with no
  option before it, one of the script's commands, the pull request, and what that command reads —
  a path in the repository, a step number, or `"@<scratch file>"` by its full path.
  No `git` and no `gh`: either runs what a repository's configuration or its own options name.
  The session reads the clone with Read, Grep and Glob, and GitHub through the script. A call
  that chains commands, redirects, holds a character outside printable ASCII and the tab, or
  quotes part of a word is denied; a word holding `#`, `@`, a comma, `~`, a bracket, `*` or `?`
  is quoted whole. Git Bash rewrites a word it takes for a POSIX path, so in Bash a path in the
  repository is plain segments — letters, digits, `_`, `.`, `-`, spaces, no `_` first — and any other file is
  read from PowerShell or with Read in the clone; `/c/…` names a drive in Bash alone. In Bash a
  path holding a bracket, a parenthesis, `@`, `#` or a comma, or starting with `_`, is refused even
  quoted; both skills send such a path through the PowerShell tool, quoted whole. A path starting
  with `@`, `-` or `~` is refused there too and is read off `diff <pr>`.
- **Write.** Only a scratch file: a `.json`, `.md` or `.txt` file by a plain name, directly in
  `backlog-herdr-review` under the system temp folder, which nothing else reads, and outside the
  clone. No other folder under temp: the launcher's `--settings` file is there, which the launcher
  [writes again](#claude-after-a-reboot) at each start unless it holds exactly what the start merges.
- **Anything it cannot read.** Denied.

The limits:

- The session still reads GitHub as the account chosen for the repository.
- The hook guards tool calls, not what a person types in the tab's shell.
- A hook that cannot start, or runs past its 5-second timeout, blocks the call (`"onFailure":
  "block"` in `hooks/hooks.json`), in every session that loads the plugin, a marked one or not, on
  Claude Code 2.1.295 or later; an older Claude Code lets the call through. A plugin whose
  installed `hooks/hooks.json` registers the hook without `"onFailure": "block"` starts no session
  (`blocksOnFailure` in `review-session.mjs`), so the fail-open case left is a Claude Code older
  than 2.1.295, which nothing checks.

A start, resume or send is refused, with the reason on the card, where the session could not be held:

| When | The card says |
| --- | --- |
| the account the session runs under — the recorded one for a resume — has no `backlog-herdr` installed as `backlog-herdr@jsdotnet-backlog`, the id the launcher enables, an install of it has no `hooks/review-policy.mjs`, or its `hooks/hooks.json` does not register that hook with `"onFailure": "block"` | *Install or update the backlog-herdr plugin for this session's account first: it is not installed there as backlog-herdr@jsdotnet-backlog, the installed one has no review hook, or it lets a call through when its hook fails, so the session could not be held read-only.* |
| the installed launcher has no `# accepts: --backlog-review` line | *Update the Backlog mods first, from the Mods tab: the installed launcher does not take --backlog-review, so the session could not be held read-only.* |

A terminal started marked is labelled `backlog.review.held=1`. A live review session without the label
is stopped on the next card click and its conversation resumed marked. `tests/review-policy.test.mjs` holds the hook and its `onFailure`, `tests/start-claude.test.mjs` the marker, and `mods/backlog-reviews/review-session.test.mjs` the id against the launcher, the installed `hooks/hooks.json` and the account `status` reads.

### Shaping

`backlog-shaping` is part 1, at the top of Work: one row per session a person marked as shaping work by
starting its name with `ARTIFACT`, `DESIGN`, `RESEARCH`, `PLAN` or `+PLAN` (a colon, dash or space
after it), and one per final-check run, which reads `CHECK`. The name is the first of the pane's
name, the tab's name and the terminal's title that carries a prefix, Claude's spinner left off; a
final-check run is also known by its argv naming the skill.

| Row | From |
| --- | --- |
| Prefix, title | the name, split at the prefix |
| Dot | herdr's state: needs you (`blocked`, or a question in `backlog.needsYou` for its `claude.session`), working, idle, done |
| Badge | needs you; the header counts those rows |
| Order | needs you, working, idle, done; within a state the tab's latest change first |

A click focuses the session (`agent.focus`) and writes it to `backlog.selectedSession`. Long-running
agents (`backlog.agent`) belong to Agents, and the sessions a plan starts (children of its terminal,
labelled `backlog.entry`) to Projects, under their project; the `+PLAN` session itself stays here.
A pull request's [review session](#the-review-session) (`backlog.review`) is listed nowhere in Work.

With no row the section collapses to its header (`1 · SHAPING`, 34 px, `COLLAPSED_PX`), so
Agents and Projects take Work's height, and it takes its weight of 1 back when a row
appears. A one-second tick compares the rows with the block's size in herdr's `layout()` and runs
`layout.resize` only when the section empties or fills; a height dragged open while it is empty
goes back to the header, and one dragged while it has rows stays. The layout's `min` for the block
is 34 so herdr does not hold it open. The collapsed section draws no hint: a session is marked as
shaping work by its prefix, as above.
The model is `shaping.js` (`resizeFor` for the size), held by `shaping.test.mjs`.

### Agents

`backlog-agents` is part 2: one row per long-running agent, each a pinned herdr tab. tend-brain and
the Goal tracker run `backlog-tools`' skills: each has a row only while `backlog-tools` is listed in
the `plugins/installed_plugins.json` of the Claude folder it starts under — its account's, `~/.claude`
for Default — read when the mod starts and then at most once a minute (`installed-plugins.js`). A
file missing or unreadable before any answer reads as not installed: no row, no error, and its
palette commands do nothing. A read that fails later keeps the earlier answer, and a running agent
keeps its row, so its Stop stays.

| Row | Glyph | Runs | Tick |
| --- | --- | --- | --- |
| Orchestrator | network | `/loop /backlog-herdr:orchestrator` | 30 min |
| tend-brain | brain | `/loop /backlog-tools:tend-brain` | 30 min |
| Goal tracker | target | `/loop /backlog-tools:track-goals` | 30 min |
| Assistant | chat bubble | Claude, no loop | — |

Each row carries its agent's own glyph (`icon` in `agents.js`, an SVG beside the mod) after the dot,
coloured as its title: muted while the row offers Start. Start and Stop are square icon buttons — a
play and a stop glyph (`play.svg`, `stop.svg` beside the mod) — whose label, such as `Start
tend-brain` or `Stop tend-brain: closes its tab`, is their tooltip and accessibility label.

A row reads herdr's live data, never Backlog itself: its dot is the agent's herdr state, a
needs-you badge shows while it is `blocked` on the person or `backlog.needsYou` lists its session
(the header counts them), and the tick column
says `now` while it works, else how long ago its last tick started and when the next is due — the
last working start herdr reported, kept by the mod across window restarts, plus the skill's
fallback pace (the `/loop` interval is not visible to herdr). A click opens the agent's tab
(`agent.focus`) and selects it in the menu.

An agent is the live terminal labelled `backlog.agent=<key>`. A row without one offers **Start**:
`tab.new` named for the agent, focused, in the agent's folder ([Launch settings](#launch-settings)),
running Claude through `bin/start-claude.ps1` under the long-running agents' profile with
`/loop <skill>` as its first message,
so a reboot brings it back on the same conversation, which it names up front (`--session-id`). The
mod then labels that tab's terminal `backlog.agent=<key>` and `claude.session=<id>`, and pins it
(`terminal.pin`) once its agent reports. The palette's **Open the orchestrator** and its siblings
(`backlog-agents.open-<key>`) do what a click does. A running agent's row offers **Stop**, as does
the palette's **Stop the orchestrator** and its siblings (`backlog-agents.stop-<key>`): it cancels a
Start still in progress and closes the agent's tab (`tab.close`, which herdr confirms while the
agent works; `terminal.kill` when the tab is not known), so the row reads missing and offers Start
again. A **stopped** row — its labelled terminal a shell Claude left — opens that tab on a click, as a
running row does, and its **Start** resumes the conversation the terminal names (`claude.session`)
with `--resume <id>` and the same `/loop <skill>` message when its transcript
(`<account folder>/projects/<folder>/<id>.jsonl`, `~/.claude` for Default) is under the account it
starts under; else it starts a new one. Each agent runs under its account ([Accounts](#accounts)). Either
way the old tab is closed (`tab.close`, else `terminal.kill`), so no unlabelled agent shell lingers.
An agent with no folder, or only the home
folder, starts nowhere else: Start opens the folder picker first and keeps the folder chosen;
cancelling starts nothing. The gear on the header, and the palette's **Backlog agents settings**,
open the Agents tab of the [Backlog settings dialog](#layout-settings).

Props: `{ "agents": { "<key>": { "folder", "pace", "skill" } }, "launcher" }` — a `folder` serves only
while the Agents tab sets none for that agent; `pace` (minutes) matches a `/loop` given an
interval.

### Projects

`backlog-projects` is part 3, below Agents: one folding group per repository, each headed by its
project-manager row, then the sessions working there, ordered by their delivery state: needs you,
running, parked, idle, landed, ended.

The head row is the repository's [project manager](#the-project-manager): the live terminal
labelled `backlog.agent=project-manager`, its group found from its folder. It shows a clipboard
glyph (`clipboard.svg`), coloured as its title, the agent's herdr state and the needs-you badge,
and a click opens its tab. With none running — or only one whose agent stopped, a tab left at its shell that reports no status — the row offers
**Start**: `tab.new` named `PM <name>` in the clone folder (git's common dir), running Claude
through `bin/start-claude.ps1` under the long-running agents' profile ([Launch
settings](#launch-settings)) and its repository's account ([Accounts](#accounts)) on a conversation named up front, with
`/loop /backlog-herdr:project-manager <owner/name>` (its `origin`) as its first message; the mod
labels the terminal `backlog.agent=project-manager`, `backlog.repository=<owner/name>` and
`claude.session=<id>`, and pins it once its agent reports; while it starts, the button shows a
spinner. A running project manager's row offers **Stop**: it drops a Start still in progress and
closes the manager's tab (`tab.close`, which herdr confirms while the agent works; `terminal.kill`
when the tab is not known), so the row offers Start again. Start and Stop are the Agents rows' play
and stop icon buttons (`play.svg`, `stop.svg` beside the mod), their label the tooltip and
accessibility label; the row carries no `PM` tag. A project manager is not listed in
Agents, and a group with only a project manager still shows.

| Row | Is | Shows |
| --- | --- | --- |
| Repository | every session whose folder is in a clone or one of its worktrees, named by the clone's folder (two clones with one folder name share a group) | its name and how many live sessions; folded, a needs-you badge |
| Session | a live terminal that reports an agent status or carries `claude.session`, not a long-running agent: one labelled `backlog.agent`, or whose launch argv runs `/loop` of an Agents skill (a label cleared or not yet written), and not a [review session](#the-review-session) (`backlog.review`) | its delivery state's dot, the reason as its tooltip, its tab's name, the provider, the needs-you badge |
| Plan | the terminal execute-plan starts its entry sessions under (their `parent`, labelled `backlog.entry`), or one whose tab execute-plan titled `<tag>:execute-plan` or whose launch argv runs `execute-plan +<tag>` | its plan state's dot, `done / total`, and a bar marked as the plan-based task list marks it: done green, in a session yellow, ready teal |
| Sub-session | one of the plan's entry sessions, live or finished | its delivery state's dot, its entry's status read from the plan's `get_plan_items` answer by its `backlog.entry` label; a finished one dimmed |

A row's state, first match wins (`projects.js` `deliveryStateOf`; the reason is the dot's tooltip):

| State | Dot | When | Reason |
| --- | --- | --- | --- |
| Ended | dim | the terminal finished | — |
| Needs you | orange, with the ringed badge | herdr reports it blocked, `backlog.needsYou` lists its session, its run waits at Personal Validation (not when parked on an open draft into a `plan/` branch, which branch landing merges itself — `run-state.js` `landsOnPlanBranch` — unless its entry is blocked; that row reads Parked), or its run is blocked or an open run has a blocked stage | the gate's stage name, *Question waiting* or *Blocked* |
| Running | the working colour | its turn is under way | — |
| Landed | green | its turn ended, and its entry is Done, its pull request merged, or its run is done with no pull request still open | *PR #n merged*, *Entry done* or *Run done* |
| Parked | yellow (the brand colour) | its turn ended on an open or draft pull request (a finished run's too), an entry in progress, or a run still open or parked | *PR #n draft*, *PR #n open*, the run's current stage or *Entry in progress* |
| Idle | the idle colour | its turn ended, with none of those | — |

A session's run is its own: for one labelled `claude.session`, the newest run of its worktree whose
`sessionIds` name it; for an unlabelled one, only its worktree's open run, so an old finished run of
a shared clone never marks a fresh session landed. A plan row needs you when its own row or any
sub-session does; is landed when `get_plan_items` answered and every entry not archived is done — the
sign-off entry is Done only once the closing pull request merged, so a finished run alone never
lands a plan; is ended when every one of its sessions ended; else running while any of them
runs, else parked. The group's needs-you count includes the rows waiting at a gate.

A row reads herdr's live data. Its repository is the one `git rev-parse --git-common-dir` names
for its folder, read once per folder; until git answers, a worktree folder under
`…/worktrees/<host>/<repo>/` or `<clone>/.claude/worktrees/` names it. A plan's bar counts its
entries from `get_plan_items` under the Herdr mods grant every 30 seconds while the window is
visible (archived entries left out) once the plan's tag is known; without it, or without Backlog,
it counts the sub-sessions, a finished terminal as done. A row's delivery facts are one batched
poll a tick (every 5 seconds while the window is visible): [the run files](#the-run-files) of at
most four of the listed rows' worktrees (`git rev-parse --show-toplevel`), the longest unread first,
each again after 30 seconds; and `gh pr view --json
number,state,isDraft` in the worktree of a row whose turn ended, at most every two minutes per
worktree — `gh` missing or failing means no pull request known. Neither waits on Backlog. Until
a worktree's runs are first read, a row reads as herdr says alone: blocked or asked needs you, working, idle, a turn ended unseen green
(done), a finished terminal ended; a plan row takes its most urgent session's state. A click opens
the session's tab (`agent.focus`, else `tab.select`) and selects it in the menu
(`backlog.selectedSession`); the chevron folds a group or a plan, kept across window restarts.
A New session start not claimed yet (`backlog.pendingStarts`) lists in its folder's group as its
tab's name and Starting…, until its terminal lists as a row of its own; while the menu's pick waits
on that start, that row is the selected one, so no other session reads as picked.

Props: `{ "build": "release" | "debug", "launcher" }`, `build` as `backlog-queue` takes it.

### New session

New session is a view of the Session area, Claude Desktop's New session screen, not a dialog: the
`views` stack's third child, `new`, drawn by `backlog-sessions` (`props.view: "new"`). The Menu
header's **+** expands the Session area and selects it (`layout.select { stack: "views", child:
"new" }`). The palette's **New session** (group Backlog) does the same through `backlog-area`'s own
command, `backlog-area.new-session`, which the first header or rail shown runs. While it shows,
the Session header reads *New session* and draws no third tab beside Chat and Terminal; Esc, Chat or
Terminal in that header, or picking a session in Shaping, Agents or Projects leaves it for the chat.
It asks git about new folders only while it shows. It starts a person's own Claude session, outside Backlog's
queue, never a review session: those start from a pull request's page and are held read-only
([the review session](#the-review-session)).

In the middle, a little above it, the project select lists the repositories shown in [the IDE's
list](#repositories) (by short name with owner/name beside, those with no clone folder left out), then the
recent folders that are not a repository's clone, then **Browse…** (herdr's `pickFolder`); the chosen
one is checked, and the last folder used is chosen while it is offered, else the first repository.
When the list is missing, cannot be read or offers no repository with a clone, the clone of every repository a
live session works in (git's common dir), the live sessions' folders and the recent starts stand in, under a
**Choose the repositories listed here…** row that opens the Repositories tab (*Set a clone folder…*
when the list holds only repositories without one). At the bottom, where the chat's composer sits,
one box — *Describe a task or ask a question*, Enter starts, Shift+Enter a new line — and under it
the chips, each with a small dropdown of its own:

| Chip | Offers | Becomes |
| --- | --- | --- |
| Folder | the same folders, and Browse… | `tab.new.folder`; nothing starts without one |
| Worktree | for a folder inside a clone; on until the person unticks it, kept across starts and folders | `git -C <clone> worktree add -b <branch> <root>/<repo>/<slug>` first, the branch `claude/` and the message's first words (else `claude/session-<hex>`), `<root>` being `BACKLOG_HERDR_WORKTREES` or else `D:/worktrees/herdr`; a git failure shows above the box and starts nothing |
| Model · effort | Default, Opus, Fable, Sonnet, Haiku; Default, Low, Medium, High, Extra high, Max; the last picks, kept across windows | `--model <alias>`, `--effort`; Default adds neither |
| Permission mode | Auto (default), Accept edits, Manual, Plan, Don't ask — most permission to least, each with Claude Code's one-line description; the last pick, kept across windows | `--permission-mode`; never `bypassPermissions`, which the launcher refuses |
| Account | only once the Agents tab lists an account: Default and each account, the chosen repository's account selected until another is picked; a new folder choice goes back to it | `--config-dir <folder>` ([Accounts](#accounts)); Default picked while accounts exist adds `--default-account`, else none |

Files dropped anywhere on the view, files copied in Explorer and a clipboard image pasted into the
box attach to the first message as in the chat: chips over the box, each a line after the text. A
pasted image is saved under the new conversation's id, `%TEMP%\backlog-herdr\<id>\paste-<n>.png`, as
the tab does not exist yet; a paste with nothing to attach says so and starts nothing. Attachments
alone may start a session. They clear once it started, and stay when the start fails. Every minute
the view deletes each folder under `%TEMP%\backlog-herdr` that no tab, labelled conversation or pending
start names, on its second stale pass and only once herdr has read this computer's tabs, so a closed
tab's images go with it.

The box's text is the first message (`tab.new.task`), and its first words name the tab — a Shaping
prefix it starts with (`PLAN: …`) kept, so the session lists in Shaping. Start runs `tab.new` in the
focused space, focused, running `bin/start-claude.ps1 --session-id <new id>` with those flags, so a
reboot resumes it on the same conversation, hands the start on as `backlog.pendingStarts`, sets
the menu's pick (`backlog.selectedSession`) to wait on that start — no terminal yet, which every
reader takes for no pick, and Projects selects the start's row — and turns the Session area to
Chat, where the new session is; the Session header, like the chat, follows the focused tab once focus leaves the picked one's. `backlog-projects` labels the new tab's
terminal — the one whose launch argv names that id — `claude.session=<id>`, never `backlog.agent`,
and selects it in the menu unless the person picked another session meanwhile, so it appears in
Projects (or Shaping) and the Session area follows it;
one not found within 30 seconds is dropped with an error line under Projects. A value Claude would
not take is refused before anything starts. The model is `sessions.js`, held by
`sessions.test.mjs`, and the attachments' is `attachments.js`, held by `attachments.test.mjs`.

The box has the chat's / menu and **+** menu ([The chat](#the-chat)), from copies of its
`composer.js`, `skills.js` and `commands.js`. A new session has no transcript to list its skills,
so the / menu offers Claude's commands and the skills Claude Code would offer in the chosen folder,
found on disk:

- each enabled plugin's skills as `plugin:skill`, from `~/.claude/plugins/installed_plugins.json`
  (a project-scope install only for its own folder) and the `enabledPlugins` of
  `~/.claude/settings.json`, then the folder's `.claude/settings.json` and
  `.claude/settings.local.json`, a plugin counting when the last of those to name it says `true`;
  each read from
  `<installPath>/skills/*/SKILL.md`, or the folders its `.claude-plugin/plugin.json` names;
- `~/.claude/skills/*/SKILL.md` and the folder's `.claude/skills/*/SKILL.md` by bare name.

A skill whose frontmatter says `user-invocable: false` is left out; its description is the
frontmatter's. Claude's built-in and claude.ai skills are on no disk, so they are not offered.
The folder is read off the UI thread, again when the folder changes or **+** opens, and never
while `herdr-app check` loads the mod. The menu ranks and scrolls as the chat's does, but Enter
always fills the name in, since nothing runs until the session starts; Esc closes it, and a second
Esc leaves the view.

On the **+** menu, Add files or photos and Slash commands do what they do in the chat, and Plugins
drills into the same folder's plugins. Add folder takes herdr's folder picker and puts the folder
as a removable chip above the box; Start passes each as `--add-dir <folder>`, which
`start-claude.ps1` hands on to Claude.

### The session menu

A right-click on a Projects session, plan or sub-session row, or on a Shaping row, opens
`backlog-sessions` as a popup at the pointer. The Agents rows, a project manager's row and any
terminal labelled `backlog.agent` open none.

| Item | Does |
| --- | --- |
| Rename | `tab.rename { id }`; herdr asks for the name |
| Move to Shaping › | Projects session rows only, not a plan or its sub-sessions (Shaping never lists those): `PLAN`, `ARTIFACT`, `DESIGN` or `RESEARCH`, renaming the tab `<PREFIX>: <name>` so Shaping lists it |
| Mark as unread / Mark as read | the row's terminal address in `backlog.unread`, herdr shared state and the marks' only copy; Projects and Shaping draw an accent dot, and opening the row clears it |
| Archive | `tab.close { id }`; herdr asks first, and the transcript stays on disk to resume |
