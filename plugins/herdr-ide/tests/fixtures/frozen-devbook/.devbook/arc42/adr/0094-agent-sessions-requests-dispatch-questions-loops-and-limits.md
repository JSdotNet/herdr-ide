# ADR 0094: Agent sessions: requests, dispatch, questions, loops and limits

```meta
date: 2026-12-24
related: [".devbook/arc42/adr/0103-dev-pcs-is-a-second-app-in-this-repository.md", ".devbook/arc42/01-introduction-and-goals.md", ".devbook/arc42/02-constraints.md", ".devbook/arc42/08-crosscutting-concepts.md#feature-enablement", ".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/10-quality-requirements.md", ".devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md", ".devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md", ".devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md", ".devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/design/interaction-guidelines.md#drag-and-drop-reordering", ".devbook/design/interaction-guidelines.md#factory-map", ".devbook/domain/notifications/context.md", ".devbook/domain/notifications/features.md#asking-from-the-contexts", ".devbook/domain/notifications/requirements.md#asking-from-the-contexts", ".devbook/domain/sessions/context.md#session-requests", ".devbook/domain/sessions/context.md#sessions-area", ".devbook/domain/sessions/domain.invariants.md#question-relay", ".devbook/domain/sessions/domain.md#loop-register", ".devbook/domain/sessions/domain.md#presence", ".devbook/domain/sessions/domain.md#question-relay", ".devbook/domain/sessions/domain.md#schedule-register", ".devbook/domain/sessions/domain.md#session-request", ".devbook/domain/sessions/domain.md#session-request-queue", ".devbook/domain/sessions/domain.md#waiting-question", ".devbook/domain/sessions/domain.md#weekly-usage", ".devbook/domain/sessions/domain.session-log.md#session-state", ".devbook/domain/sessions/domain.session-log.md#session-title-reading", ".devbook/domain/sessions/features.md#answer-a-sessions-question-from-elsewhere", ".devbook/domain/sessions/features.md#loop-sessions", ".devbook/domain/sessions/features.md#schedules-and-their-runs", ".devbook/domain/sessions/features.md#start-a-session-from-an-entry", ".devbook/domain/sessions/requirements.md#answer-a-sessions-question-from-elsewhere", ".devbook/domain/sessions/requirements.md#loop-sessions", ".devbook/domain/sessions/requirements.md#schedules-and-their-runs", ".devbook/domain/work/features.task.md#copy-as-a-runnable-paste", ".devbook/domain/work/features.task.md#filing-a-follow-up-after-an-entry"]
c4: [backlog.desktop.sessions, backlog.desktop.factory]
c4-touches: [backlog.desktop.mcp, backlog.desktop.notifications, backlog.desktop.repositories, backlog.desktop.sync, backlog.desktop.shell, backlog.cloud.syncService]
```

Only a person's click queues work for an agent. A dispatcher claims the request and starts a
session on a fixed brief. Backlog holds the queue, the questions, the gates, the limits and the
kill switch. One project manager per repository answers its sessions first and passes the rest to
the person. Each repository commits the order its delivery runs follow, and Backlog answers the
engine from it.

## Status

```meta
```

Accepted in part. Plan `backlog-solution-refactor` merged five records into this one on 2026-12-20,
and the merge accepted nothing new. ADR 0038 was accepted on 2026-11-02, ADR 0041 on 2026-10-29 and
ADR 0051 on 2026-11-11, and those parts stand. On
2026-12-23 a person accepted the parts of §2, §4, §9 and §10 that were still proposed, the start of a
resume and a ship request (§1), and that the dialog always opens (§8). [Proposed](#proposed) lists the
parts no person has accepted.

Built, except what the table below names. Being built accepts nothing.

This repository binds `backlog-herdr:sequencer` and commits `.devbook/factory.json` since
2026-12-20, the version the app kept: the default lanes, with the Feature lane's Review
reading each slice while Implement builds the next.

| Not built, or not proved | Where |
| --- | --- |
| Plan usage still comes from Backlog's estimate, not from Claude's own weekly reading | §13 |
| No stand-in reviewer on another provider is registered, so at Factory and Dark a Personal Validation waits for the person | §26 |
| The map draws no work in the lanes | §23 |
| Gate approval needs the `factory` flag on in the app; it is off by default, and without it Backlog holds no gate | §17, §22 |
| A delegated approval needs delivery 1.47.0 on the machine that runs the session; with an older plugin the run parks below Factory | §26 |
| Nothing has run live from end to end; unit, component and script tests are the only proof | §15 to §21 |
| The judge reading the specs the change touched with their proof, and naming them in the approval's note: plan `proof-of-intent`, item `judge-proof` | §17 |

A **local** decision. Every bare ADR number below means the local one.

## Proposed

```meta
```

The Decision describes these parts as they run, and they are built except what [Status](#status)
names. No person has accepted them. For each part, a person is asked whether it stands as the
Decision describes it.

| § | Still proposed | From |
| --- | --- | --- |
| 1 | The start of an update fixer; a project manager's grant cannot queue | ADR 0038 §6; ADR 0080 §2 |
| 6 | The update fixer, the merge order, and at most two fixers a tick; not the update fixer's cap | ADR 0038 §6; ADR 0080 §1, §2 |
| 8 | A project manager may answer | ADR 0080 §3 |
| 12 | The project managers check in | ADR 0080 §2 |
| 15 to 21, 29 | The whole section | ADR 0080 |
| 22 to 28 | The whole section | ADR 0081 |

Accepting a part takes it out of this table and adds a [History](#history) row. Declining one also
adds a History row, and changes its section.

A person did decide some points inside these parts on 2026-12-20, such as the update fixer's cap
(§6), auto-merge of a pull request a project manager approved (§17), and that Backlog keeps the
queue (§18). That accepts no section.

## Context

```meta
```

This record merges ADR 0038 (session requests and their dispatcher), 0041 (questions), 0051
(scheduled runs and loops), 0080 (the orchestrator and the project managers) and 0081 (the factory
configuration and the sequencer).

**A person wants a button that starts the work.** An entry knows its repository, and this machine
knows that repository's clone folder. Only the program that hosts sessions can start one with a
worktree and permission prompts, and the host changes.

**The MCP server never pushes.** A session that waits for work has to ask, and asking on a timer
costs a model turn each time.

**Entry text is not trusted.** It arrives through sync, imports and capture. A queue that started
sessions from what an entry says would let anyone who writes an entry run instructions here.

**A session that asks stops while the person is away.** No hook reaches a question dialog once it is
open, and only a new message wakes an idle session.

**Unattended work fails in silence.** A scheduled run that needs the person, or a loop that hangs,
says so only in its own session. Claude Desktop's schedule and run files are private and change
between releases.

**Unattended work spends without a ceiling,** and stopping all of it took several moves.

**The herdr IDE is to leave this repository.** Its top bar reads and sets Backlog's limits
(`get_agent_limits`, `set_kill_switch`), and its Plan view and Projects read a plan from
`get_plan_items`. So the IDE cannot limit what it picks up by itself, and cannot show a plan that
does not come from Backlog.

**The delivery engine asks for its order.** Devbook's `delivery.sequencer@1`
(`JSdotNet/devbook:.devbook/arc42/adr/0099-sequencer.md`) lets a provider answer which step a run
takes next and who decides each gate. A run without one walks the committed
`.devbook/factory.json`, or the engine's built-in order.

## Decision

```meta
```

```mermaid
flowchart LR
  Person([Person])
  Backlog[("Backlog: queue, questions, gates,<br/>limits, kill switch")]
  Disp["Dispatcher<br/>(the orchestrator in herdr)"]
  PM["Project manager<br/>one per repository"]
  S["Sessions"]
  Person -->|"click: queue, answer, stop"| Backlog
  Disp -->|"wait, claim, check in"| Backlog
  Disp -->|"start, deliver, resume"| S
  S -->|"question, gate, run report"| Backlog
  Backlog -->|"first, for one tick"| PM
  PM -->|"answer, approve, steer, release"| S
  PM -->|"crosses repositories"| Disp
  Backlog -->|"otherwise"| Person
```

| § | Decides |
| --- | --- |
| 1 to 7 | How a click becomes a running session |
| 8 to 10 | How a session's question reaches the person and comes back |
| 11 to 14 | How scheduled runs and loops report, and what raises an alert |
| 15 to 21 | Who runs the agents, and inside which limits |
| 22 to 28 | The order a delivery run follows, its gates and its merges |
| 29 | How a plan reaches the herdr IDE |

### 1. A session request is a Backlog record a click creates

```meta
```

**[Proposed](#proposed) in part:** the start of an update fixer, and that a project manager's grant
cannot queue.

A request lives in the app's local database. It carries the entry id or the plan tag, the repository
as `owner/name` and its clone folder here. No title, body or note is copied into it.

**Only a click creates one:** in the app, or through `start_session` on the same terms under a grant
the app made itself, Herdr mods or Manager (ADR 0093 §10). No other tool, no other grant, and no
import, sync or capture creates one.

Four starts make no new click, and each rests on an earlier one:

| Start | Rests on |
| --- | --- |
| A resume or a ship request the app queues itself (§2) | The click that queued the run |
| A fixer (§6) | The person's start of the dispatcher |
| A plan's hand-off to another repository (§7) | The click that queued the plan |
| A follow-up entry filed by **Approve + follow-up** | The person's answer at the gate |

The follow-up is one ready prompt entry in the gated entry's plan and repository, `after:` that
entry ([Tasks](../../domain/work/features.task.md#filing-a-follow-up-after-an-entry)). A running
`execute-plan` picks it up. It creates no session request.

### 2. Each kind of request has a fixed brief

```meta
```

| Kind | Created on | Brief |
| --- | --- | --- |
| Entry | A prompt entry | `` /backlog-tools:run-plan-item entry `<id>`: `` |
| Plan | A plan's roadmap item | `/backlog-tools:execute-plan +<tag> branch` |
| Resume | A run parked on a fact gate whose fact cleared | The entry brief, for the run's pinned entry |
| Ship | A run at Dark whose pull request's checks failed, that conflicts, or that a trusted person commented on | The block's `/delivery:` skill, the repository, the number and the head commit |

**No entry text ever becomes a brief.** The dispatcher builds it from the kind and the id. A pull
request's title, body, branch name, logs and comments never reach it either. The new session reads
the entry through `run-plan-item`, as an item to check. Both skills check what already landed, so a
second dispatch does no harm.

- **A ship watch has limits.** It runs at most seven days, which the configuration may only shorten,
  and gets three rounds each for checks, branch updates and comments unless `ship.<event>.budget`
  says otherwise. A spent limit stops it and alerts the person. A trusted person is no bot and has
  write, maintain or admin permission on the repository.
- **The app queues a resume or a ship request only for a run a session request started.** It joins
  the queue like any other, so a paused queue holds it and the person orders and cancels it.
- **A plan brief ends in its landing mode, `branch`.** Entries land on the plan's integration branch,
  and `execute-plan` runs unattended: each entry parks at its gate as a draft pull request.
- **A host's own `execute-plan` may replace the shared one,** with the tag and the landing kept, as
  herdr's does.

### 3. Five states, a lease on the claim, no expiry

```meta
```

```mermaid
stateDiagram-v2
  [*] --> Requested: a click
  Requested --> Claimed: a dispatcher claims it
  Claimed --> Requested: the 2-minute lease runs out, for every other dispatcher
  Claimed --> Started: the holder reports the session
  Started --> Linked: the session calls link_session
  Requested --> Cancelled: cancelled, or its work is finished
  Claimed --> Cancelled: the person cancels it
  Started --> Cancelled: cancelled, or its work is finished
  Linked --> [*]
  Cancelled --> [*]
```

- **A claim on anything but a Requested request is refused,** so two dispatchers never hold one.
- **The holder's late report still counts.** Starting a session can outlast the lease. The report is
  accepted until another dispatcher claims the request. Answer deliveries (§9) follow the same rule.
- **Requests never expire.** One waits until a dispatcher runs or the person cancels it.
- **Cancelling stops no session,** and a later `link_session` links nothing.
- **The app closes a Requested or Started request whose work is finished:** its entry is Done or
  Archived, or every entry of its plan is. It sweeps at start and after every local task write. A
  plan with no entries is not finished.
- **`link_session` matches both ids:** the one the host gave the session and its transcript id. A
  plan request is Linked when its session links any entry of the plan.

### 4. A dispatcher waits on a long poll and acts through a session-host port

```meta
```

**The wait is an HTTP route,** `GET /session-requests/wait`, on the MCP listener behind the same
checks (ADR 0093 §1). It answers the request at the head of the queue, or holds the call for up to
50 seconds and answers `204`. Waiting costs no model turn. Claiming and reporting are MCP tools, which
take a request id and a session id and never a brief.

**A dispatcher is a role, not a host.** It claims with the Manager grant (ADR 0093 §10) and touches a
session only through five operations:

| Operation | Does |
| --- | --- |
| Start | Starts a session in a new worktree of the clone folder, on the fixed brief |
| Report id | Answers the id the host gave it |
| List | Lists the sessions the host runs, with id and name |
| Read state | Answers working, waiting or idle |
| Deliver | Sends one message, and starts a turn in an idle session |

Each host is an **adapter** behind the port. Host skills ship in a plugin per host,
`backlog-desktop` and `backlog-herdr`, beside the shared `backlog-tools`; in herdr the mods and the
launcher are the `herdr-ide` plugin's, and the skills stay in `backlog-herdr`. A person starts the
dispatcher by hand in a long-running session, one per machine, and it holds nothing a restart would
lose.

**The person pauses and orders the queue.**

- **Paused, every claim is refused** in the claim's own transaction, and the route hands out no
  request. Claims already held still report, and answer deliveries still flow.
- **Requested requests have one order,** across kinds and repositories, and a new one joins at the
  end. No tool reorders them. The popover moves a row with buttons and Alt+Arrow, not by dragging,
  which departs from the
  [reordering rules](../../design/interaction-guidelines.md#drag-and-drop-reordering).
- **Pausing is the person's act,** in the app or in a herdr mod through `set_dispatch_paused`. The
  state and the order stay in the local database and never sync.

**The app notes when a dispatcher last waited,** in memory. The session queue warns when a request
waits and none has been heard for two minutes.

### 5. Session requests sit behind the flag `session-requests`

```meta
```

The flag is off by default ([Feature Enablement](../08-crosscutting-concepts.md#feature-enablement)).
Off, the Start session action is not shown, the route answers `404` and the tools leave the endpoint.

### 6. The dispatcher mends pull requests nobody watches

```meta
```

**[Proposed](#proposed) in part:** the update fixer, the merge order, and at most two fixers a tick.

With the queue empty, not paused, and room left, the dispatcher starts a **fixer** session.

| Fixer | For | Named | Cap |
| --- | --- | --- | --- |
| Red checks | A bot's pull request, not a draft, whose checks settled and failed | `CI fix <owner/name>#<number>` | Two per pull request |
| Update | An open pull request, drafts included, behind the default branch's head by GitHub's compare, or that GitHub reads as in conflict | `Update <owner/name>#<number>` | Two per pull request for each head of the default branch |

- **Never a fork's.** Anyone can open one, and the fixer would build its code here.
- **Never one that a session or another fixer still works on.** A session watches a pull request only
  in its own repository. A listed session whose repository cannot be named still counts as watching,
  and a Claude Desktop session's repository is read from its folder.
- **The brief is fixed,** from the repository, the number and the head commit alone. The fixer works
  on the pull request's own branch, through the repository's gate. It stops at Personal Validation,
  opens no second pull request and never merges.
- **Its gate is the person's** (§17).
- **At most two start in one tick.**
- **Only the orchestrator starts update fixers,** in the project manager's merge order, else oldest
  first.

GitHub's `BEHIND` merge state alone does not make a pull request behind: GitHub reports it only where
branch protection requires branches to be up to date. The compare's count of commits behind does.

### 7. The dispatcher starts the hand-off of a plan session it started

```meta
```

A plan session hands another repository's entries to a session there
([handoff](../../../plugins/backlog-tools/resources/execute-plan/assets/handoff.md)). Claude Desktop
refuses a start from a session that another session started, so the plan session writes one line in
its report:

```text
handoff <owner/repo> <absolute clone folder> /backlog-tools:execute-plan +<tag> <landing>
```

The dispatcher reads the reports of its own plan sessions only, and starts each line once. It refuses
a line when its prompt has another shape, its tag is not the plan it started that session for, or its
folder is no main checkout whose `origin` is that repository. A paused queue starts no hand-off. It then follows the plan read-only
through `get_plan_items`.

### 8. A question is registered through `ask`, and presence decides when Backlog publishes it

```meta
```

**[Proposed](#proposed) in part:** that a project manager may answer.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> InSession: the session asks
  InSession --> Notified: escalate at passes
  InSession --> Answered: in the session or by a project manager
  Notified --> Answered: in the session or in Backlog
  InSession --> Closed: the session ends
  Notified --> Closed: the session ends
  Answered --> [*]
  Closed --> [*]
```

A question dialog, or a question in prose at the end of a turn, becomes a
[Waiting Question](../../domain/sessions/domain.md#waiting-question). **The session always shows it
too:** Backlog is a second place to answer.

- **Away,** the question becomes a notification at once. Away means no input for 10 minutes, or a
  locked screen.
- **At the keyboard,** it is published only if still unanswered after 15 minutes.
- **Both spans are desktop settings,** and the caller never passes a route.
- **Coming back takes no question back.** Opening Backlog to answer is input too.
- **A dialog's one to four questions** are one notification each. The dialog is answered once all are.

`ask` without a session asks a plain question (ADR 0039). `get_answer` holds a call for at most 55
seconds. With the `notifications` flag off, `ask` says notifications are unavailable and the question
stays in the session. A session with an open question reads
[Waiting](../../domain/sessions/domain.session-log.md#session-state), which does not count as working.

### 9. An answer from Backlog comes back as a delivery, and the first answer wins

```meta
```

```mermaid
sequenceDiagram
  participant S as Session
  participant H as Question hook
  participant B as Backlog
  participant D as Dispatcher
  S->>H: AskUserQuestion (pre)
  H->>B: ask(session, questions)
  H-->>S: no output, so the dialog opens
  alt answered in the session
    S->>H: post
    H->>B: close(answered in the session)
    Note over B: withdraws a delivery not yet claimed
  else answered in Backlog
    D->>B: GET /session-requests/wait
    B-->>D: delivery: session, question, answer
    D->>S: end an open dialog, then send the answer as a message
  end
```

- **A delivery comes before any session request** on the wait route, under the same two-minute lease.
- **Deliver must start a turn.** It ends a dialog still open as the person's own interrupt would.
  Then it sends `You asked: <question>. The answer from Backlog: <answer>`.
- **A refused or failed delivery stays pending** and is handed out again until one is accepted or the
  question closes. The session ending withdraws one not yet sent.
- **The dispatcher never answers a question itself.**
- **An answer counts only from a device paired now** (ADR 0093 §16). Any other is dropped and audited.

### 10. The desktop app ships the question hook

```meta
```

The app writes the hook script to its own folder on every start, so it updates with the app.
Backlog's own Settings › MCP server installs the hooks at user scope, beside the server's
registration (ADR 0093 §3): in this person's Claude folder, and in each herdr account folder the page
lists (ADR 0103 §9). They are written only once the server entry is, and each names the script of the
build that wrote it. Dev PC's tool list holds no `backlog` row. A repository lists no hooks of its
own, where they would run twice and fail on a machine without Backlog. The hook holds the **Question hook** grant, which reaches `notify`, `ask`, `get_answer` and
`close` alone.

### 11. Scheduled runs report themselves, and Backlog reads seven states

```meta
```

The app never reads Claude Desktop's schedule or run files. A `backlog-tools` hook pair reports each
run's start, with the schedule's id, title, repository and cron, and its finish, with the verdict and
any Needs-you lines. No schedule prompt carries a reporting step, because
`delivery-schedule:update` rewrites them. Backlog knows a schedule from its first report on.

| State | When | Alerts |
| --- | --- | --- |
| Needs you | It reported Needs-you lines, and its session is not archived | Yes |
| Held | It skipped itself because an earlier run is unarchived | Yes, once per schedule |
| Failed | It reported a failure | Yes |
| Missed | Enabled, 30 minutes past its due time, and no start report | Yes |
| Review ready | It reported work to review, and its session is not archived | Row only |
| Handled | Its session is archived, or it failed and a later run finished Review ready | Closes the alert |
| No summary yet | A start and no finish | No |

A schedule's state is its latest run's. Archiving a run's session is how the person marks it done,
and Backlog never archives one.

### 12. Loop sessions check in, and the answer says what the app wants

```meta
```

**[Proposed](#proposed) in part:** that the project managers check in.

A loop calls `check_in` on every tick with its state, its heartbeat and its limits. The answer carries
`pause`, `resume` or `stop` as the person set it, the work waiting and the room (§13). Backlog never
stops a session itself. A call to the wait route counts as a check-in too.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Listening: checks in
  Listening --> Holding: work waits and a limit is reached
  Holding --> Listening: room again, or the heartbeat passed
  Listening --> Stalled: alive, silent past heartbeat + 10 min
  Holding --> Stalled: alive, silent past heartbeat + 10 min
  Stalled --> Listening: checks in again
  Listening --> NotRunning: no process, or archived
  Holding --> NotRunning: no process, or archived
  Stalled --> NotRunning: no process, or archived
  NotRunning --> Listening: checks in again
```

- **Backlog's own reading decides Holding,** and the loop's word counts only where the reading cannot.
- **The dispatcher, the Brain tender and the project managers check in.** The goal tracker does not:
  it has no queue, and its proposals already reach the person as questions.

### 13. The app measures capacity

```meta
```

Backlog measures working dispatched sessions, plan usage, CPU over the last 30 seconds and free
memory. A dispatcher's check-in answer carries them as `capacity`, with `hasRoom` and the limits that
hold it in `heldBy`.

| Limit the loop sends | Default | Refused when |
| --- | --- | --- |
| `maxSessions` | 3 | Below 1 |
| `maxUsagePercent` | 80% | 0 or below, or above 100 |
| `maxCpuPercent` | 80% | 0 or below, or above 100 |
| `minFreeMemoryGb` | 4 GB | Negative |

A figure Backlog cannot measure is `null` and holds nothing back. The dispatcher counts each start
since the answer, and measures a figure itself only where the answer lacks it. For plan usage it may
use only a percentage its own host reports from Claude, as Claude Desktop does, never an estimate.

**Plan usage is the weekly percentage Claude itself reports** over all models, for one account: the
one the dispatcher starts its sessions on (§21).

- **Source.** Backlog reads `sevenDay` and its reset time, `sevenDayResets`, from
  `<account folder>/statusline/.usage-cache.json`. The `statusline.mjs` of herdr-ide's `backlog-usage`
  mod writes that file from Claude Code's `rate_limits.seven_day`. Wiring that status line is the
  person's.
- **Account.** The dispatcher names the account's folder in its check-in. Without one, Backlog reads
  the account the checking-in session runs on.
- **Unavailable.** A reading counts until its own reset time. One that is missing, unreadable, without
  a reset time or past it leaves plan usage `null`.

Backlog's own estimate, [Weekly Usage](../../domain/sessions/domain.md#weekly-usage), never feeds
`capacity`.

### 14. Alerts use the notification centre, and the screens sit in Sessions

```meta
```

Six causes raise an **Alert** (ADR 0039): Needs you, Held, Failed, Missed, Stalled, and Not running
while work waits. Each alerts once and closes when its cause clears. A paused queue's requests are no
waiting work.

**Schedules** is a page inside the Sessions takeover, with a badge on its header button. An **Agents**
section always leads the Sessions list, and a waiting row shows its question with an Answer link. All
of it sits behind the `sessions` flag.

### 15. The orchestrator is the dispatcher in herdr, and works across repositories

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

It is the dispatcher of §4 and §6, and the only agent that starts a session from a request. It adds:

- **Routing.** It settles what the limits of §18 to §20 answer about a budget, a cap, capacity, a pause or a
  plan across repositories, and passes the rest to the person.
- **A red default branch first.** It starts none of that repository's requests while its default branch
  fails, and starts the branch's fixer before anything else. That fixer's brief is fixed too: the
  repository, the branch and its head commit.
- **Resuming.** A session stopped on a usage limit resumes once the limit resets, in its own worktree,
  under the account recorded at its start (§21). No session that ended another way is resumed, and no
  plan's child: it shares its plan session's account, and the plan session's own Resume reaches it.
- **Claiming.** It creates the session's worktree and tab, and every container the session starts
  carries the label `backlog.worktree=<path>`. `execute-plan` hands each child session its worktree
  the same way.
- **Flagging** a session idle for 30 minutes where no project manager runs: none has ticked for its
  repository within the pace its heartbeat declares plus 10 minutes. The person gets one notification
  per idle spell, its title fitted to Backlog's 80 characters, recorded only once it was sent.
- **Reporting** what started, held, failed and paused, with an early warning when the day's spend rate
  would reach the budget.

It writes no brief, entry or answer of its own, releases nothing and stops no running session.

### 16. Each repository has one project manager

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

A project manager is a loop the person starts, at most one per repository on this machine. It queues
nothing and starts no session. Each tick it:

1. **Checks in,** and reads the kill switch and its repository's pause, and the IDE's quotas beside
   them (§18).
2. **Answers** its sessions' questions (§17) from the entry, its plan, Backlog's goals and arc42
   chapters 1, 2 and 10. There is no separate vision file.
3. **Approves** Personal Validation, from an effective Assisted up, when every check of §17 passes,
   and sends every other gate to the person.
4. **Watches** its sessions. One with no transcript activity for 30 minutes is stalled, or the span the
   person sets.
5. **Steers** a stuck session with a message, which never answers a gate, stops the session or changes
   its brief.
6. **Follows up** a blocked session by proposing a retry, a split or a drop to the person.
7. **Reviews** open pull requests at each new head: fit, readiness and overlap. It records a verdict
   note and a merge order, and posts nothing to GitHub.
8. **Moves** entries whose pull request merged to Done.
9. **Releases** what a finished session used, the orchestrator's sessions and `execute-plan`'s child
   sessions alike, once its pull request merged or closed and its tab ended. It only reads the
   records the orchestrator and `execute-plan` keep, and releases a child through its own clone.
10. **Records** each answer, steer and gate decision in a digest, with the line that settled it.

**Releasing is careful.** It removes the worktree, the tab, the containers, volumes and networks with
the worktree's label, and the worktree's own Aspire network. It skips a worktree with uncommitted
changes, only warns about an unlabelled container, and never runs `docker system prune`. It releases
nothing while the kill switch or the IDE's Stop all is on (§20) or the limits cannot be read. It leaves a resumed session alone
until the orchestrator recorded its new terminal. Where no project manager runs,
nothing is released.

Its grant is bound to its repository and has no `start_session` (ADR 0093 §11).

### 17. A question or a gate goes to the project manager first

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

| The question or gate | Who answers |
| --- | --- |
| A question the plan, the entry or the chapters settle | The project manager |
| A question across projects: budget, cap, capacity, a pause | The orchestrator |
| Personal Validation inside work the person queued, from an effective Assisted up, every check passing | The project manager, recorded as delegated |
| Everything else | The person, as a notification |

While a project manager is checked in, Backlog holds each waiting question and each such Personal
Validation for one of its ticks. After that tick it is the person's, and a late answer is refused. An
`approval` gate, an `ask` gate and every gate at Manual go to the person at once. With no project
manager, §8 applies unchanged. The person's notification asking to approve or revise a held Personal
Validation waits with the gate: Backlog sends it once when the hold ends undecided, and never when the
project manager decided.

**Queueing is the approval.** The click approves the entries, their acceptance criteria and their
budget. Inside it the project manager approves a step's Personal Validation, from an effective Assisted
up, only when:

- the change stays inside the entry's scope and acceptance criteria;
- its evidence is present, and its review findings are closed;
- every spec it touched is proved, and its Scope recorded no unchaptered criterion, as below;
- its checks are green;
- it touches no protected path, and nothing under `.devbook/` but its specs;
- its spend is within the budget and the cap, Backlog's and the IDE's (§18).

**A spec is proof, not a decision.** A spec here is a requirement or invariant chapter in the domain
folder. A change may add, edit or remove one while it is built, and that alone no longer sends the gate
to the person. Every other path under `.devbook/` still does, a decision record above all.

The run's trace marks each spec the change touched: added, changed, or with a changed test. The
approval reads those marks:

| The run's trace or Scope | The gate |
| --- | --- |
| Every marked spec reads `passed`, with no flag of severity `error` | The judge reads each spec against the change and its evidence, and decides |
| A marked spec has another result, or a flag of severity `error` | Goes to the person, naming the spec |
| No spec is marked | This check passes; the others still hold |
| The run has no trace of its own | Goes to the person, unless Build & Test and Spec Check were both skipped for a recorded reason |
| Scope recorded an unchaptered criterion: one that no requirement or invariant states | Goes to the person, who alone may accept it |

- **The evidence is the run's own**: the trace its Spec Check reported, for its own branch. The
  approval never waits for the nightly run and never reads that run's trace.
- **A removed spec owes no proof.** The trace lists it apart, and the judge sees that it went.
- **The approval's note names each spec** the change added, changed or removed, with its result and a
  link to its evidence; a removed one is only named as removed. The digest keeps that note, so the
  person sees every adjusted spec even when the change merged without them.

The proof is a condition of the approval, not of Done: an entry still moves to Done when its pull
request merges where work lands (§16).

The approval names the request the run started from, whether that request names the session by its
Claude Desktop id or its transcript id, and an older request approves no later run. It is
judged in a fresh context that never saw the build, on a provider and model the person configures. A
failed check sends the gate to the person with the reason. **A fixer's gate, a decision record, a
protected path, an unchaptered criterion and a change of scope or budget are always the person's.**

**An approved pull request may merge without the person.** Once a project manager approves a run's
Personal Validation, that run takes a pull request that targets `main` out of draft, and this
repository's `.github/workflows/auto-merge.yml`, which merges every pull request that is not a draft
once its required checks pass, may then merge it. The workflow merges, never an agent. Such a change
reaches `main` unseen by a person: only the checks above, the fresh-context judge and the required
checks stand before it, and the digest names it afterwards, with each spec it adjusted. A commit pushed after the approval, such
as a branch update or a check fix, has only the required checks before it. Every other merge into
`main` stays the person's:

- a pull request no project manager approved, including one whose approval Backlog refused;
- a stacked pull request whose base moved to `main` after its approval, because the approval judged
  another head commit;
- a plan's closing pull request from its `plan/` branch.

Backlog refuses the approval itself where it can know better:

| Code | When |
| --- | --- |
| `sequencer.judge_not_independent` | The project manager's own session worked on the run |
| `sequencer.checks_not_green` | The merge checks or the pull request's checks are not green |
| `sequencer.checks_pending` | They still run, or no pull request is open; it may try again within its hold |
| `sequencer.protected_path` | The change touches a protected path |
| `sequencer.decision_record` | The change touches a decision record, or any other path under `.devbook/` but a requirement or invariant chapter |
| `sequencer.limit_reached` | The day's budget or the entry's cap is spent |
| `sequencer.unread_fact` | One of these facts cannot be read |

A herdr run's target branch, which these checks read, is the merge base its starter writes on the
branch (`gh-merge-base`), else its upstream (§22).

It refuses only an approval, never a revise or a decline. Scope, evidence with its specs' proof, the
unchaptered criteria and the repository's own `protected` globs stay the project manager's to judge.

### 18. Backlog and the herdr IDE each hold a budget and a cap, and the stricter holds

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

The person sets Backlog's in Backlog, and the IDE's quotas in herdr. Every start is checked against
both: a request, a fixer, a hand-off, a resume.

- **Daily budget.** Once the day's sessions spent it, nothing starts until the next day or until the
  person raises it.
- **Per-item cap.** Once an entry's sessions spent it, the entry gets no further session, and the
  person is asked what to do.

Both count uncached tokens, and the day is the UTC day. A reached limit stops no running session. How many run at once is the orchestrator's own policy,
passed when the person starts it, and the IDE's quotas of the same names: `sessions`, 10 by default,
with fixers and a plan's child sessions counted, and `plans`, 2 by default.

**The herdr IDE's quotas** limit how much the IDE picks up from Backlog's queue. The person sets them
in the Agents tab of the herdr Backlog settings (§21), and the IDE keeps them in
`<herdr app home>/backlog/quotas.json`:

```json
{
  "version": 1,
  "dailyTokens": 2000000,
  "itemCapTokens": 400000,
  "sessions": 6,
  "plans": 1,
  "stopAll": false
}
```

| Field | Means | Absent or `null` |
| --- | --- | --- |
| `version` | The shape, `1`; a reader refuses a higher one | The file is unreadable |
| `dailyTokens` | The IDE's daily budget, in uncached tokens | No IDE budget |
| `itemCapTokens` | The IDE's per-entry cap, in uncached tokens | No IDE cap |
| `sessions`, `plans` | The IDE's sessions and plan sessions at once | The orchestrator's own limit |
| `stopAll` | The IDE's Stop all (§20) | Off |

The IDE counts the spend itself, from the transcripts of the sessions it started — those labelled
`backlog.entry`, `backlog.agent` or `backlog.request` — over the UTC day. An entry's spend is the sum over the sessions
labelled with its id.

The orchestrator and every project manager merge the file into Backlog's limits, and the stricter
value wins: the smaller budget, cap, `sessions` and `plans`, either budget or cap reached, either
switch on. So Backlog's own budget, cap and kill switch keep holding, set from the app or the phone.
A missing file limits nothing more than Backlog does. An unreadable file, a `version` the reader does
not know, or a field of the wrong type is read as absent, and the orchestrator reports it each tick
until it reads again; a file that sets some fields limits by those alone. Backlog's `decide_gate`
refuses an approval on its own limits only (§17); the project manager passes a gate on itself when
the IDE's budget or cap is spent.

The IDE's top bar shows and sets the IDE's quotas and Stop all, not Backlog's (`get_agent_limits`,
`set_kill_switch`).

### 19. A repository pauses after three failed sessions in a row

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

A dispatched session failed when its run finished `blocked`, or when it ended without finishing its
run. A run that ends `done` or `parked` resets the count. A session the person cancelled, or one
stopped on a usage limit, counts neither way. At three, the orchestrator starts none of the
repository's requests until the person resumes it. No agent can.

The pause stays Backlog's, with the queue and the dispatch pause (§4): the IDE's quotas pause no
repository.

### 20. Backlog's kill switch and the IDE's Stop all each stop every orchestrating agent

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

The kill switch is one Backlog flag; Stop all is the IDE's `stopAll` (§18). While either is on, the
orchestrator and every project manager stop at their next check-in. They start, resume, steer,
deliver, answer, approve and release nothing. Running sessions finish their turn and then wait. Only
the person sets or clears them: the kill switch in the app or on the phone, Stop all on the IDE's top
bar.

### 21. Each start runs under the Claude account set for it

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

An **account** is a Claude config folder (`CLAUDE_CONFIG_DIR`) with an id, a name and a provider. The
person keeps them in the herdr Backlog settings, in
`<herdr app home>/backlog/agent-settings.json`. **Default** is `~/.claude`. Every start takes the first
that is set:

| Start | Runs under |
| --- | --- |
| A long-running agent | Its own account; the long-running agents'; Default |
| A project manager | Its repository's account; the long-running agents'; Default |
| A dispatched session or fixer | Its repository's account; the entry sessions'; Default |
| A plan entry | The plan repository's account; the plan session's own; the entry sessions'; Default |
| New session | The account picked on its chip; else as a dispatched session |

The launcher, in `herdr-ide`, takes the account as an argument, keeps it in the resume command, and
refuses a folder that does not exist. Setting a folder up is the person's: the login, the plugins,
the `backlog` server and the telemetry settings (ADR 0093 §8), so its spend counts against §18.

### 22. The repository commits its factory configuration, and Backlog keeps the autonomy record

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

| What | Lives in | Changed by |
| --- | --- | --- |
| Lanes, ship flow, `limits`, `switches`, `reviewer`, `autoMerge` | `.devbook/factory.json` | A merged pull request |
| The person's `level` with `levelSetAt`, and the protected paths | The autonomy record, per repository | The person, on the Factory tab |
| An edit the checker refuses | A local draft in Backlog | The person, until it passes |

- **Backlog reads the file** from the repository's clone, or from its default branch on GitHub, and
  checks it against devbook's schema. Without a file the tab shows the built-in order.
- **An edit is a pull request** on a new branch. The map shows it until it merges or closes.
- **A run pins what it started with:** the commit, the file's text, the lane, the target branch and the
  level. Only a lower level reaches a run in flight, at its next gate. The target is the branch's
  `gh-merge-base`, which herdr's starters write, else its upstream; a run that starts with neither
  reads it once more when an approval comes, and a known target never moves.
- **Only the autonomy record replicates,** by ADR 0089 §14's rules, as kind `autonomy` in the
  `factoryConfigurations` container. A sync service older than the kind refuses it, and it waits.
- **A pulled level applies only when it is lower** and was set later than this desktop's. A higher one
  is shown as the other device's.
- **A configuration from Backlog's earlier store is exported once,** as a pull request that adds the
  file.

### 23. The Factory tab is one page per repository

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

The `factory` surface (ADR 0098 §2) is a takeover behind the flag `factory`, off by default. It shows
the selected repository's lanes as a map or a grid, an edit's pending pull request, the editor for
lanes, steps, gates and autonomy, and four figures against their limits: tokens today, runs under way,
blocked runs in a row and open pull requests.

Its settings panel collapses to a rail, remembered per device, and beside it the Map or Grid view and
the map's orientation, Horizontal or Vertical:
[Factory Map](../../design/interaction-guidelines.md#factory-map). The map lists no open notifications,
which are about running work and not the configuration. With the flag off, the sequencer tools leave the
endpoint too.

### 24. Only the person raises a level, and the ceiling caps it

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

- **Raising is a click in the desktop app with Windows Hello,** asked every time (ADR 0093 §17).
- **One level at a time, and only when the repository is ready.** The committed ceiling must allow the
  target. Factory and Dark also need a daily budget, required pull-request checks, a protected default
  branch and at least one protected path. The raise is refused before Windows Hello while one is
  missing, and a fact that cannot be read counts as missing.
- **Lowering is one click,** and takes effect at the next gate of every run in flight.
- **Nothing else raises one:** no tool, import, sync pull, phone answer or settings file. The checker
  refuses a `level` in the committed file.
- **The ceiling wins.** A run applies the lower of the person's level and the repository's committed
  `policy["autonomy.ceiling"]` in `.devbook/config.json`. Absent means `assisted`.

### 25. The sequencer tools need `factory:sequence`

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

The scope admits `get_configuration`, `next_step`, `complete_step`, `wait_gate`, `decide_gate` and
`list_held_gates`, and only the Backlog delivery grant holds it. `start_run` stays under `runs:write`.

- **`get_configuration` takes `repository` and `commit`** and answers the file at that commit, with the
  person's level merged in. A commit without the file answers `{ none: true }`, and the run follows the
  built-in order.
- **Backlog's walk answers each of devbook's walk vectors** exactly as delivery's own sequencer does.
- **`wait_gate` holds a call for at most 50 seconds,** and the runner calls it again.

### 26. Gates reuse what Backlog already asks and watches

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

| Gate | Answered by | Reaches the engine as |
| --- | --- | --- |
| `personal-validation`, `approval` | The Personal Validation question ([Asking from the contexts](../../domain/notifications/requirements.md#asking-from-the-contexts)); the first also by a stand-in | `approve`, `approve` with `followUpEntryId`, `revise` with its text, or `decline` |
| `notification` · `ask` | A waiting question (§8) | `approve` or `decline` |
| `notification` · `inform` | A notification that holds nothing | Nothing: the run continues |
| `pr-checks` | Pull-request state (ADR 0102 §9) | `cleared`, or `parked` at its timeout |
| `dependencies`, `no-impediment`, `in-iteration` | Work's own state | `cleared`, or `parked` at its timeout |
| `pause` | Pause and Resume on the Factory map; never in the file | `cleared` once resumed |

The first answer wins, from chat or from a paired device, and only one given after the run reached
the gate counts. The run records who answered: the person, the
session or a stand-in. A fact gate that times out parks the run and asks the person whether to
continue.

**Two stand-ins may answer Personal Validation, and no other gate.** At Factory and Dark it is a
reviewer on another provider, with every merge check. For work the person queued, it is the project
manager (§17).

**A spec does not send the gate to the person.** A spec is a requirement or invariant chapter in the
domain folder. The stand-in's own path check keeps every other devbook path for the person, at every
level a stand-in answers:

| The change touches | The gate |
| --- | --- |
| `.devbook/domain/**/requirements*.md` or `.devbook/domain/**/*invariants*.md` | The stand-in's, with the spec's proof (§17) |
| Any other path under `.devbook/`, a decision record above all | The person's, while the `devbookChanges` switch is on, as by default |
| A path protected always or by the record | The person's, while the protected-areas switch is on, as by default |

A run on the spec lane is the person's too while the `devbookChanges` switch is on, even when it
touches specs alone: with no code behind it, it has no evidence to show. Below Factory no switch lifts
the last two rows, and a spec-lane run goes to the person because it has no trace.

**A project manager's decision is a delegated answer,** `by: stand-in`, with the judge's `provider` and
`model`:

| Field | Holds | Example |
| --- | --- | --- |
| `delegated.to` | Always `project-manager` | `project-manager` |
| `delegated.queued` | What the person queued | `entry`, or `plan +checkout` |
| `delegated.at` | When they queued it, ISO 8601 with its offset | `2026-12-20T03:15:02.0000000+01:00` |

No other answer carries `delegated`. A decision whose judge is unknown is refused with
`sequencer.judge_unknown`. One at a gate that is the person's is refused with
`sequencer.gate_is_the_persons`. An approval takes a pull request that targets `main` out of draft,
and the repository's own auto-merge workflow may then merge it (§17).

**A gate in `.devbook/config.json` is not one of these.** The engine holds it beside its phase, on a
lane as in the built-in order, and Backlog never sees it. This repository's `create-pr` gate, with
`unattended: proceed`, asks the person in an attended run and lets an unattended one go on. A session
Backlog's dispatcher starts for an entry is unattended: its launcher sets `BACKLOG_UNATTENDED`, which
`run-plan-item` reads. The gate stays out of the lanes: as a lane's `approval` gate it would hold every
queued run for the person.

### 27. Backlog's merge queue merges, and no agent does

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

At Dark, and at Factory once the file turns `autoMerge` on, the queue merges a pull request when:

- the stand-in passed its Personal Validation;
- its checks are green, and `pr-merge-ready` scored its head `merge-ready`;
- the target branch's checks are green.

It reads the head again just before the merge. It merges one at a time per target branch, with the
repository's own merge method, up to the repository's merges per day.

**Below Factory the queue merges nothing.** The repository's own auto-merge workflow is not the queue,
reads neither these limits nor `autoMerge`, and may merge what a project manager approved (§17).

**It watches the target's checks for two hours.** When they turn red it reverts the newest merge
through a pull request, and pauses the repository until the target is green again.

**Two more limits stop a repository's runs at an effective Factory or Dark:**

- **Open pull requests.** `start_run` refuses at the limit, or while they cannot be counted. Runs that
  have yet to open theirs count too.
- **Failures in a row.** Runs that end blocked pause the repository at the limit, and only the person's
  Resume lifts it. Only runs pinned at Factory or Dark count; a lower one neither counts nor breaks
  the row. A red target's pause sits beneath this one and never replaces it.

**At Factory the ship flow queues no session.** A failing check, a conflict or a trusted comment stops
the watch and goes to the person. The **spot-check share** asks the person **Looks right** or
**Revert** for a sample of the merges.

### 28. In herdr, a run reaches the sequencer through `backlog-herdr:sequencer`

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

A herdr session binds `{ "provider": "backlog-herdr:sequencer" }`. The skill relays each operation to
Backlog's tool of the same name and returns the answer as it stands.

| Case | Answer |
| --- | --- |
| `get_configuration` or `start_run`, and the project manager's heartbeat ticked within the pace it declares (`heartbeatMinutes`, 30 when absent) plus 10 minutes | Backlog's answer, under the delivery grant |
| `next_step`, `complete_step`, `wait_gate` or `decide_gate` on a run Backlog already holds, whatever the heartbeat | Backlog's answer, under the delivery grant |
| `get_configuration` or `start_run` with no heartbeat that fresh, no grant, a refused grant, or Backlog not answering | `{ unavailable: true, reason }` |
| The tool itself refuses | The tool's error, never `unavailable` |

On `unavailable` the runner walks the committed file and asks every gate in the session. A run whose
project manager stops mid-run keeps its relay, and Backlog routes its gates to the person (§17). A host
without the `backlog-herdr` plugin, such as Claude Desktop, finds no provider behind the binding and
does the same. The skill
decides nothing and adds no path beside the delivery gate.

### 29. A plan reaches the herdr IDE as a plan file

```meta
```

**[Proposed](#proposed).** No person has accepted this section.

```mermaid
flowchart LR
  Backlog[("Backlog:<br/>get_plan_items")]
  GitHub[("GitHub issues<br/>with a status, later")]
  EP["execute-plan<br/>backlog-herdr"]
  File[["backlog/plans/tag.json<br/>in herdr's app home"]]
  Delivery["Delivery tab: Plan view"]
  Projects["Projects"]
  EP -- reads --> Backlog
  EP -- writes --> File
  GitHub -. a later source writes .-> File
  File -- reads --> Delivery
  File -- reads --> Projects
```

The IDE defines the plan file, one per plan, at `<herdr app home>/backlog/plans/<tag>.json`:

```json
{
  "version": 1,
  "source": "backlog",
  "tag": "herdr-sources",
  "title": "The herdr IDE reads its own sources",
  "writtenAt": "2026-12-22T09:00:00Z",
  "entries": [
    { "id": "…", "title": "…", "type": "prompt", "status": "in-progress", "effort": 3, "after": ["…"], "repo": "JSdotNet/Backlog" }
  ]
}
```

`source` names the writer, `after` the entry ids an entry waits on, `effort` its story points and
`repo` its repository as `owner/name`. A writer replaces the whole file at once.

- **Backlog's `execute-plan`** (`backlog-herdr`) writes it each time it reads `get_plan_items`, so the
  file is as fresh as the plan session's own view.
- **The Delivery tab's Plan view and Projects** read only the file. Between two writes a merged pull
  request and the entry's run file still mark it done or under way. With no file, or one they cannot
  read, they show the plan as unknown and say so.
- **Another source** — GitHub issues with a status — may write the same file later.
- **Claude Desktop's `execute-plan`** (`backlog-desktop`) does not write it: its plans do not run in
  herdr.

The Queue tab's progress of a plan not yet started keeps reading `get_plan_items`: the queue is
Backlog's (§4).

## Why

```meta
```

- **Trust sits in the click.** Every brief is fixed and built from ids, so no text that arrives by sync
  or from a pull request can steer an agent.
- **The queue never depends on the host.** A new host is a new adapter in its own plugin.
- **Asking elsewhere adds to the session.** The person may always answer where the question was asked.
- **A report is a contract, and another app's files are not.**
- **What raises autonomy stays the person's own act.** What lowers it costs nothing.
- **The herdr IDE limits its own pickup** without Backlog's limit tools, and Backlog's limits, the
  phone's kill switch included, still hold over it.
- **A plan reaches the IDE from any source** that writes the plan file, and the IDE reads no plan tool
  of Backlog's.

## Rejected

```meta
```

Starting and dispatching:

- **Reading requests from chat or entry text.** Whoever writes an entry could start a session.
- **Only a direct launch from the app.** It starts no hosted session with a worktree.
- **A cloud routine per request.** It has neither the plugins nor the loopback listener.
- **Naming the host in this record, or one plugin with every host's skills.** Each change of host would
  reach everybody.
- **Waiting through an MCP tool, or a self-paced loop.** Both spend model turns while nothing changes.
- **Requests that expire.** One would be lost without the person knowing.
- **A plan session queueing its own hand-off.** It needs a tool that creates requests.
- **Two update fixers per pull request in total.** A long-lived one would stop being kept level.

Questions:

- **Holding the dialog shut for Backlog's answer.** The question never showed in the session.
- **A wake-up hook, a held `Stop` hook, or Claude polling `get_answer`.** None fills an open dialog, and
  a poll is a model turn.
- **A question store of the relay's own.** Notifications already keeps questions and answers.
- **The hook in the `backlog-tools` plugin.** It must reach every session and update with the app.

Reports and loops:

- **A reporting step in each schedule prompt.** The next `delivery-schedule:update` removes it.
- **Watching the loop's process alone.** A hung loop keeps its process.
- **An alert per skipped run.** One held schedule would alert every week.
- **Backlog's cost estimate as plan usage.** Telemetry names no account, so the estimate adds up every
  account's cost and divides it by the limit one account hit. An old refusal sets both that limit and
  the week. On 2026-12-24 it read 163% while Claude reported 14%, and the queue was held.

Orchestration:

- **A project manager that starts sessions, or queues from the goals.** Two agents would start work, and
  one would start work nobody asked for.
- **A project manager that answers every gate.** A decision record, a protected path or a change of
  scope or budget was never in what the click approved.
- **Every spec change waiting for the person.** Specs may be adjusted while a change is built, so most
  steps would park; the spec and its proof reach the judge, then the digest.
- **The approval waiting for the nightly run's evidence.** Each step would wait up to a day, and that
  run reads `main`, not the step's branch.
- **An approved pull request staying in draft until the person merges it.** The person declined it on
  2026-12-20: every queued step would still wait on them.
- **The orchestrator answering every question, watching progress or releasing resources.** It knows no
  repository's plan.
- **A spot-check of delegated approvals.** It asks again for what the click approved.
- **A kill switch that stops sessions mid-turn.** It leaves a half-written worktree.
- **Resuming a paused repository on a timer.** It repeats the same failure with nobody looking.
- **Choosing an account by its remaining limits.** A repository's transcripts would scatter over
  folders.
- **The IDE's quotas replace Backlog's limits.** The phone's kill switch and the app's budget would
  stop binding herdr's agents.
- **The IDE takes the queue, the dispatch pause or the failure pause.** The person decided on
  2026-12-20 that Backlog keeps the queue; the pauses act on it.
- **The top bar shows both Backlog's limits and the IDE's quotas.** It would keep a Backlog call the
  move removes; Backlog's limits stay in the app.
- **The Plan view and Projects keep reading `get_plan_items`.** The IDE could then show only a Backlog
  plan, and only while Backlog runs.

The factory:

- **The configuration in `.devbook/config.json`, or in Backlog's own store.** The first mixes lanes into
  every flow's settings, and the second is shared by no team.
- **A committed level, or one raised by a tool, an import or a sync pull.** Whoever can write there would
  take the person out of the gate.
- **The sequencer tools under `runs:write` or the Manager grant.** The first would hand the order to
  every surface caller, and the second is for dispatching alone.
- **An agent that merges.** It can merge what no one validated.
- **A herdr session bound to Backlog's server directly.** Backlog would then hold gates with no project
  manager running to answer them.

## Consequences

```meta
```

- **Someone has to run the loops.** With no dispatcher, requests and answers wait, and the session queue
  says so.
- **Every adapter must answer all five operations.** A host that cannot wake an idle session is no
  dispatcher's host yet.
- **A session outside any host gets no answer from Backlog.** Its question is published, and the answer
  waits for the person in the session.
- **A hand-off in Claude Desktop waits for a turn the person started,** because that host refuses a start
  on any other.
- **Red-check fixers are counted by session name.** A renamed one no longer counts.
- **A fixer waits on the person.** It stops at Personal Validation with its fix pushed. It counts
  against the session limit while it works; parked at the gate it uses no capacity, and the person
  archives it.
- **A schedule that never ran is invisible,** and one disabled after its last report reads Missed once.
- **A wrong delegated approval reaches `main` with no person having looked.** The checks bound it, and
  the digest names the line that settled it, but no one re-checks it before auto-merge lands it.
  Undoing it is a revert.
- **A spec can change with no person having agreed to it first.** The person reads it afterwards in
  the digest, beside its proof, and undoing it is a revert.
- **A steer is the project manager's own text.** Its grant keeps it inside one repository.
- **A wide plan fills the sessions** and holds back single entries.
- **A second account without telemetry settings slips past the daily budget.**
- **Two budgets, counted two ways.** The IDE counts only the sessions it started, from their
  transcripts; Backlog counts the usage it records. The two meters differ, and the top bar shows only
  the IDE's.
- **Plan usage holds nothing until the account's status line is wired,** or once its last reading is
  past its reset.
- **One account's usage holds every repository.** A repository with its own account (§21) is held by
  the dispatcher's account, not by its own.
- **Fable's separate weekly limit is not measured,** because the reading does not carry it.
- **A plan shown in the IDE is as old as its last write.** A plan no `execute-plan` in herdr runs,
  Claude Desktop's included, shows as unknown.
- **An edit to the factory configuration reaches runs only once merged.**
- **The merge queue needs the app running,** and resumes a merge's watch on start.
- **A raised level does not follow the person to another device.** Each desktop raises its own.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-24 | §13: plan usage is the weekly percentage Claude reports for the account the dispatcher starts its sessions on, no longer Backlog's cost estimate. Without a current reading it holds nothing back. Not built yet. | The estimate mixed every account's cost and held the queue at 163% while Claude reported 14%. |
| 2026-12-23 | A person accepted the start of a resume and a ship request (§1), the Resume and Ship kinds and a ship watch's limits (§2), the session-host port and a dispatcher started by hand (§4), that the dialog always opens (§8), how an answer is delivered (§9), and, with ADR 0103, that Backlog's own Settings installs the hooks (§10). The update fixer, everything about the project managers, and §15 to §29 stay proposed. No decision text changes. | The person, on [PR #2806](https://github.com/JSdotNet/Backlog/pull/2806): nothing in §15 to §21 has run live from end to end, so those parts wait. |
| 2026-12-23 | Carried from ADR 0080 as amended on `main` (`7dbd6eb59`, PR #2859, landed by `4d08d2a30`). Status: the Delivery tab's Plan view and Projects read only the plan file (§29), built in the `backlog-delivery` and `backlog-projects` herdr mods (`plan-file.js`), `herdr-ide` 0.63.0. §29 stays proposed: being built accepts nothing. No decision changes. | Neither calls a Backlog tool any more; the Queue still reads `get_plan_items`. |
| 2026-12-23 | Carried from ADR 0041 §4 as amended on `main` (`8586805df`, PR #2787, landed by `2ea88ff9e`). §10: Settings › MCP server writes the `backlog` registration and the question hooks, in this person's Claude folder and each herdr account folder it lists. The Dev PC tool list holds no `backlog` row. ADR 0103, which decides it, is still proposed, so §10 is marked proposed in part. | Plan `dev-pcs-app`, entry `cut-ties`: Dev PCs must run without Backlog, and a herdr account reads its own Claude folder. |
| 2026-12-23 | Status: accepted in part, where it said accepted and took the proposed sections over as built. Proposed added: it lists the parts no person has accepted, and each section it names says so. Not built loses the path check that lets a requirement or invariant chapter pass, built in PR #2779 and landed by PR #2780. No decision changes. | ADRs 0080 and 0081 and some amendments of ADRs 0038 and 0041 were still proposed when this record merged them. Being built is not being accepted. |
| 2026-12-23 | Carried from ADR 0081 as amended on `main` (`cfd757d86`, PR #2836, landed by `68bfb0b6f`). §23: each device also remembers the Factory tab's Map or Grid view and the map's Horizontal or Vertical orientation, as `factoryView` and `factoryMapOrientation` in the shell's navigation file, each written only while off its default, the Map and Horizontal (`ShellFactoryViewPreferences`, `ShellNavigationStore`). The map lines its lanes up by role, a slot per role across every lane (`FactoryMapSlots`); how it reads and moves is [Factory Map](../../design/interaction-guidelines.md#factory-map). No decision changes. | The map gained a vertical orientation and role-aligned lanes on `feat/factory-map-orientation` (PR #2836), and §23 named only the settings panel among what a device remembers. |
| 2026-12-22 | Carried from ADR 0080 as amended on `main` (`e51c23ac1`, PR #2827, landed by `79218cd89`). §18's spend also counts the sessions labelled `backlog.request`, the orchestrator's dispatched ones, toward the day; an entry's spend stays the sessions labelled with its id. Status: the IDE's `quotas.json`, its Agents tab fields, the spend from transcripts and the top bar's budget meter and Stop all on the IDE's quotas (§18, §20) are built in the `backlog-area` and `backlog-topbar` herdr mods, `herdr-ide` 0.62.0. | The orchestrator labels a dispatched session `backlog.request`, not `backlog.entry`, so counting only the other two would leave most of what the IDE picks up out of its budget. |
| 2026-12-22 | Carried from ADR 0080 as amended on `main` (PR #2826, landed by `b11c8c2fe`). §29: `backlog-herdr`'s `execute-plan` writes the plan file at each plan read, built in `assets/write-plan-file.mjs`; the Status row keeps only the IDE's reading of it. No decision changes. | `execute-plan` writes it at each plan read. |
| 2026-12-22 | Carried from ADR 0080 as amended on `main` (`f690062fc`, PR #2829, landed by `b67e13b7e`). §18 and §20 built in the `orchestrator` and `project-manager` skills: both read `quotas.json` at every step and the stricter limit holds, each hold naming whose. The IDE's budget and cap are held against Backlog's count of the spend — the check-in's spend today, and an entry's from `list_run_usage`, which the orchestrator asks for only when the IDE's cap is the stricter — so the IDE's own meter may show another figure; a spend Backlog does not answer holds nothing more. Stop all stops both as the kill switch does. No decision changes. | The quotas the IDE keeps hold Backlog's agents too, with no spend written by the IDE. |
| 2026-12-22 | Carried from ADRs 0038, 0080 and 0081 as amended on `main` (`b80401551`, PR #2800). §16 and §17 say a project manager approves Personal Validation, from an effective Assisted up, where they still said a step's gate. §15: a project manager counts as checked in for the pace its heartbeat declares plus 10 minutes, where the orchestrator assumed 30; the idle notification's title is fitted to Backlog's 80 characters and recorded only once it was sent. §28: a heartbeat is fresh for the declared pace plus 10 minutes, where it was 40 minutes for every pace. Consequences: a fixer counts against the session limit while it works, not until the person archives it. No decision changes. | Plan `orchestrator-pm-roles`'s fifth final check found the text wider than the 2026-12-20 decision and what is built, freshness fixed at 40 minutes for a pace of 1 to 1440, and a long title refused and never retried. |
| 2026-12-22 | Proposed, not built (carried from ADR 0080 as amended on `main`, `e5738cbae`). §18: the herdr IDE keeps its own quotas in `<herdr app home>/backlog/quotas.json`, version 1 — a daily budget counted over the UTC day from the transcripts of the sessions it started, a per-entry cap, `sessions`, `plans` and Stop all — set in its Agents tab; the orchestrator and project managers merge it into Backlog's limits and the stricter wins; a missing, unreadable or partial file limits nothing more than Backlog does; the top bar shows and sets the IDE's quotas, not Backlog's. §19: the queue and both pauses stay Backlog's. §20: Stop all stops the agents as the kill switch does, and the kill switch stays the app's and the phone's. §29 added: the plan file the IDE defines, written by `backlog-herdr`'s `execute-plan` at each `get_plan_items` read and read alone by the Plan view and Projects; other sources may write it later, Claude Desktop's `execute-plan` does not. | The herdr IDE moves to its own repository. The person's words: "Backlog keeps the queue, herdr IDE has quotas on how much it may pickup", and "Plan file can come from multiple sources"; the IDE's day is the UTC day, like Backlog's. |
| 2026-12-21 | Proposed, not built (carried from ADRs 0080 §3 and 0081 §5 as amended on `main`, `dfd507b2d`, PR #2773, landed by `3bdadbf6c`, PR #2780). §17: an approval needs every spec the run's own trace marks as touched to read `passed` with no flag of severity `error`, never waiting for the nightly run; an unchaptered criterion goes to the person; a requirement or invariant chapter the change adds, edits or removes no longer does, and the approval's note and the digest name each with its result and evidence; any other path under `.devbook/` still goes to the person, `sequencer.decision_record` says so, and Done is unchanged. §26: the stand-in's path check lets a spec pass; a run on the spec lane stays the person's while the `devbookChanges` switch is on. | Specs may be adjusted while a change is built, so the change's proof is the specs it touched. An approved pull request may merge unseen, so the digest has to show them. Plan `proof-of-intent`, item `judge-decision`. |
| 2026-12-21 | §4 and §21 name `herdr-ide` for the herdr mods and the launcher; the skills stay in `backlog-herdr`. No decision changes (carried from ADR 0080 as amended on `main`, `739bd4d8c`). | The herdr plugin was split into the IDE and Backlog's skills. |
| 2026-12-21 | Carried from ADRs 0038, 0080 and 0081 as amended on `main` (`9b1fe650e`) after this record merged them. §6: behind is read from GitHub's compare, and a session watches a pull request only in its own repository. §15: a usage-limit stop resumes under its recorded account, and no plan's child is resumed; `execute-plan` labels its children with their worktree. §16: the project manager releases `execute-plan`'s children from their own records. §17: a held Personal Validation's notification is sent once if the hold ends undecided; a request naming the Claude Desktop session id matches; a herdr run's target is its `gh-merge-base`. §22: that target is read again at approval when unknown. §28: an operation on a run Backlog holds is relayed whatever the heartbeat. | GitHub reported behind pull requests as `BLOCKED`; herdr's worktrees have no upstream; a run whose project manager went quiet answered unavailable mid-run. Plan `orchestrator-pm-roles`'s fourth final check, merged into plan `backlog-solution-refactor` entry 18. |
| 2026-12-20 | One record for agent sessions, merging ADRs 0038, 0041, 0051, 0080 and 0081. | Plan `backlog-solution-refactor`. |
| 2026-12-20 | §17: a pull request whose Personal Validation a project manager approved leaves draft, and this repository's auto-merge workflow may merge it into `main` without the person; every other merge stays the person's, and no agent merges. §26: a gate in `.devbook/config.json` stays the engine's. §27: the auto-merge workflow is not the merge queue. §28 names a host without the plugin. Status: this repository binds the sequencer and commits `.devbook/factory.json`. Carried from ADRs 0080 and 0081 as amended on `main`. | The person chose auto-merge for what a project manager approved, in their words "Start with auto-merge". Plan `orchestrator-pm-roles`, item `bind-backlog-sequencer`. |
| 2026-12-20 | A project manager decides Personal Validation alone; an update fixer's cap counts per default-branch head. | The engine takes a delegated answer at that gate only. |
| 2026-12-16 | The factory configuration moves into `.devbook/factory.json`, and herdr gets its own sequencer provider. | A team shares one order through git. |
| 2026-12-15 | A project manager approves gates inside queued work, and only the person queues. | Plan `orchestrator-pm-roles`. |
| 2026-12-07 | The dialog always opens, and every answer from Backlog is a delivery. | The relay adds to the session and never replaces it. |
| 2026-12-04 | The orchestrator and project managers (was ADR 0080), and the factory configuration and sequencer (was ADR 0081). | Unattended work had no ceiling, and the engine asked for its order. |
| 2026-11-26 | The dispatcher acts through a session-host port, and starts a plan's hand-off. | Dispatch moves between hosts. |
| 2026-11-18 | The person pauses and orders the queue, and a finished request leaves it. | Started rows stayed for days. |
| 2026-11-11 | Scheduled runs and loops report over MCP (was ADR 0051). | Unattended work stopped with nobody noticing. |
| 2026-10-27 | Questions reach Backlog by presence (was ADR 0041). | A session that asked stopped until the person was back. |
| 2026-10-22 | A click queues a session request (was ADR 0038). | A person wants a button that starts the work. |
