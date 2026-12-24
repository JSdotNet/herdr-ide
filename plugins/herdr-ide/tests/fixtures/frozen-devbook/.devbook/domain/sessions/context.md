# Sessions

```meta
index: root
type: context
c4: [backlog.desktop.sessions]
related: [.devbook/arc42/05-building-block-view.md#desktop-app, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md]
code: [src/Modules/Sessions]
```

The Sessions context owns the record of what the AI coding agents have been doing. It
says which sessions an environment has run and which agent ran each one. It also says
where each worked, when it was last active, and whether it is still going. From
the records it also answers the [machine list](domain.md#machine-registry). It owns no
work item or repository. Each of those belongs to a supplier context, and this one holds only the
identifier it was given.

```mermaid
flowchart LR
    Session[Agent Session] -->|leaves| Records[Agents' records]
    Records --> Log[Session Log]
    Replica[Another machine's records] -->|replication| Log
    Updates[Collections MCP updates] -.->|optional enrichment| Log
    Person -->|click| Request[Session Request]
    Request --> Dispatcher
    Dispatcher -->|starts| Session
```

It is a **read model over evidence somebody else wrote.** The agents leave records
on the environments they run on; this context reads them and says what they mean. It
never starts, stops or names a session. That is why nothing here is a command. The
[Session Log](domain.session-log.md#session-log) aggregate has no invariant about state
transitions, because a session's state is derived on every reading, not advanced.

One record here is not evidence: a [Session Request](domain.md#session-request) asks
for a session that does not exist yet. A person creates it with a click, and a
dispatcher outside this context starts the session (local
[ADR 0094 §1](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#1-a-session-request-is-a-backlog-record-a-click-creates)).
The request is the context's one command, and it still never starts a session itself.

Two more records are sent by sessions about themselves (local
[ADR 0094 §11](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#11-scheduled-runs-report-themselves-and-backlog-reads-seven-states)).
A scheduled run reports its start and finish to the
[Schedule Register](domain.md#schedule-register). A loop session checks in with the
[Loop Register](domain.md#loop-register), whose answer carries the pause, resume or stop the
person set. The loop obeys it, so this context still never stops a session. Both are read with
the agents' records, never instead of them.

An optional Collections MCP can add a second kind of evidence: sanitized activity
updates that a configured session reports as it moves. Those updates are an
**enrichment layer**, not a second authority. They say more about what a known
session was doing; they do not decide that a session existed in the first place.

Records can also **travel between the person's own machines**, so the environment
that ran a session need not be the one they are sitting at. That is replication, not
a third kind of evidence; the [Session Log](domain.session-log.md#session-log) says what does and
does not change when records replicate.

"Which agent, in which repository, for how long" is this context's question. "How is
this PC configured" is [Dev PC Management](../dev-pc-management/context.md)'s,
and that context models no sessions.

Pull requests are outside it too. A session or a delivery run often opens one, but
whether it is ready, the stack it sits in and the commands that merge it are
[Repositories](../repositories/context.md)'s. That includes the
[pull requests pane](../repositories/features.md#pull-request-readiness)
and its merge and re-run acts.

A session's detail panel shows, on each pull request the session produced, the
[readiness verdict](../repositories/domain.md#readiness-verdict) that
context publishes. The desktop shell composes that card, so this context holds only
the pull request's number and references nothing of Repositories. Local
[ADR 0102](../../arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md#11-every-reader-goes-through-a-port-of-its-own)
decides it. The pane is Repositories' own screen, and its flag is declared as `RepositoriesFeatures.PullRequests`.

## Sessions area

```meta
type: feature-flag
key: sessions
default: on
related: [".devbook/domain/sessions/features.md#turn-the-area-off"]
```

Turning it on shows the Sessions segment and its list in the Home shell. Switching it
off withdraws the area everywhere else too:

- the `list_sessions` and `list_run_usage` tools and the eight delivery-surface operations
  leave the MCP endpoint;
- the scheduled-run report tools and `check_in` leave it too, and the Schedules page, the
  Agents section and their alerts go (local
  [ADR 0094 §14](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#14-alerts-use-the-notification-centre-and-the-screens-sit-in-sessions));
- the dashboard's hours worked and the roadmap's actual hours stop reading agent
  activity.

It is on by default and marked `DEV`, the settings screen's mark for a feature still
under construction
([Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement)).
The key is `SessionFeatures.Sessions` in the Sessions module. Its string is the one
Dev PC Management used, so a choice a person already stored still applies. It is
retired when the Sessions area leaves `DEV`.

## Session requests

```meta
type: feature-flag
key: session-requests
default: off
related: [".devbook/domain/sessions/features.md#start-a-session-from-an-entry", ".devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md"]
```

Turning it on offers a queue icon on an entry and on a plan's roadmap item, marks each
plan chip on the Tasks filter bar whose plan waits for a session, and shows the filter
bar's session queue. It also opens the dispatchers' wait route, which records each wait
as contact, and the tools a dispatcher claims and reports with. Off, the action, the
marks and the queue are not shown, and the route and the tools are gone (local
[ADR 0094 §5](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#5-session-requests-sit-behind-the-flag-session-requests)).

It is off by default while the dispatchers are built
([Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement)).
The repository owner decides when it turns on. It is retired once the Manager skill
has shipped and the feature leaves `DEV`.

## Over MCP

Agents reach this context through the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2). Each tool is one use-case file at the module's root — `ListSessions`, `StartRun`, `CheckIn` — whose nested `Tool` sends its own handler through the pipeline (local ADR 0085 §6); the classes under `Mcp/` keep the names, the payloads and the checks the handlers share.

- The sessions: `list_sessions`.
- The delivery surface: `start_run`, `update_stage`, `set_run_context`, `record_prompt`, `get_run`, `list_runs`, `finish_run` and `open_dashboard`.
- Usage: `list_run_usage`. [Insights](../insights/context.md#over-mcp) reads run usage; Sessions owns it.
- Schedules: `report_schedule_run` (local ADR 0094 §11).
- Loops and the digest: `check_in`, `record_digest` and `list_digest`.
- The request queue: `claim_session_request`, `mark_session_request`, `list_session_requests`, `claim_delivery`, `mark_delivery` and `list_deliveries`, behind the [`session-requests`](#session-requests) flag (local ADR 0094 §1 and §9), as are `set_dispatch_paused` and the limits' `get_agent_limits`, `set_kill_switch` and `resume_repository`.

Every other tool is behind the [`sessions`](#sessions-area) flag.

No use case is published: only an agent sends them. The other contexts reach Sessions through the ports `Backlog.Modules.Sessions.Contracts` publishes — `IDeliverySurfaceLifecycle`, the `delivery.surface.lifecycle@1` capability Factory and the validation answers write runs through; `IQuestionRelay`, which holds a session's open waits in memory; `ISessionRequestStore`, which Work's queue actions and `link_session` write through; and the session and question read ports Work and Insights read — written exceptions to "no façade" (local ADR 0085 §7). Every command runs in no unit of work, since each port commits its own write. `link_session`, a [Work](../work/context.md#over-mcp) tool, composes the two contexts: it tells this context's request queue that a session picked an entry up.

**Reading an environment.**

- The Claude desktop app's store is read once per reading, before the agents; it alone
  says which Claude sessions the app holds open. A store that fails to read puts
  "Claude desktop app" on the unreadable sources and the Claude sessions answer
  unstamped; a malformed record costs only itself, and a missing store means no desktop app.
- Liveness is assessed last, per session, against one clock per reading.
- An open list reads the Loop Register again every 30 seconds while it holds a loop session.
  Records arriving from another machine change nothing on screen until the list is read again.

**Claude Code telemetry.**

Claude Code sends its OpenTelemetry logs to `/v1/logs` on the MCP listener's port (local
ADR 0093 §8). Settings' **Claude Code** page shows the `env` block to merge into the user-level
`~/.claude/settings.json`: telemetry on, the OTLP logs exporter and endpoint, an
`otelHeadersHelper` that fetches a short-lived token for the Telemetry grant, and
`OTEL_LOG_TOOL_DETAILS=1` so a request names its sub-agent and skill. Prompt and response
events stay off. `.claude/skills/run-backlog/SKILL.md` has the exact keys and the check.

**Run usage for reports.**

`list_run_usage` answers a window of runs, the last seven days by default. A run is placed in
the repository it named, else its session's, else its linked work's; a run nothing places is
kept with no repository. The run a session drives is not handed these figures through the
delivery surface. The `backlog-tools` weekly cost analysis reads it.

**Scheduled runs.**

A `backlog-tools` hook reports a scheduled run's start through `report_schedule_run`, and
another its finish with its verdict and any Needs-you lines, a failure with its error line, or a
skip naming the run that holds it (local ADR 0094 §11).

**The session queue.**

While the `session-requests` flag is on the app reads the queue every five seconds, because a
dispatcher moves a request without telling it; the same read keeps the count, the ages and the
no-dispatcher warning current. The pause and the order are kept on this machine. The warning
names `/loop /backlog-tools:dispatch-sessions` in a pinned Claude Desktop session as the remedy.

**Linked work in a task's side panel.**

Linking from the side panel writes the same record as the `link_session` and `link_change`
tools. A linked pull request the open read did not list is read by number, at most
twenty-five numbers a query: a merged one once, kept on this device; a closed or open one again
at most once a minute. The side panel starts no read of its own.
