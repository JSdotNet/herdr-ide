# 05. Building Block View

```meta
```

## Container View

```meta
related: [".devbook/arc42/03-context-and-scope.md#access-channels-scope", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md"]
```

Container boundaries below are the deployable and runtime split. The domains they serve are the components tagged `Core`, `Supporting` or `Generic` in the C4 workspace, and each context's `.devbook/domain/<context>/domain.md`.

The desktop's canonical store is one SQLite database, `backlog.db` (local ADR 0086 §1);
a task's content is markdown text held in it. The cloud keeps the replica in Cosmos DB
(local ADR 0087) and attachments in a Blob container beside it (local ADR 0087 §9).

![Container Diagram — Backlog](c4:container-view)

### System-level flow

```meta
```

```mermaid
flowchart TB
  subgraph "Backlog System"
    subgraph "Capture Sources"
      Mobile["Mobile App\n(speech, shortcuts)"]
      YTWorker["YouTube Fetcher"]
      WebWorker["Website Monitor"]
      EmailWorker["Email Fetcher\n(IMAP)"]
      IDECap["IDE Capture\n(adapter)"]
      ManualCap["Manual / Web Clipper"]
    end

    subgraph "Desktop App (standalone or connected)"
      InboxQueue["Inbox Queue\n(triage, route)"]
      WorkSvc["Work\n(tasks, plan, goals, impediments,\nsequence, pace)"]
      DevbookSvc["Devbook\n(reader, viewer, search)"]
      BrainSvc["Brain\n(personal notes)"]
      EventsSvc["Events\n(knowledge events)"]
      InsightsSvc["Insights\n(dashboard)"]
      DevPCSvc["Dev PC Management\n(tool catalog, updates)"]
      SessionsSvc["Sessions\n(agent session record)"]
      RepoMgmtSvc["Repositories\n(repo registry, health)"]
    end

    subgraph "IDE Extensions"
      IDEBrowse["Browse Backlog\n& Devbook"]
    end

    subgraph "Cloud Service (optional)"
      SyncAPI["Sync API"]
      GitHubWebhooks["GitHub Webhook\nReceiver"]
      PCRegistry["PC Registry\n& WoL Relay"]
      Notifications["Notification Service\n(Web PubSub, Notification Hubs)"]
    end

    subgraph "Local Storage"
      LocalDB["SQLite backlog.db\n(canonical)"]
      RepoMD["Repository markdown\n(devbook, canonical)"]
      JsonSettings["JSON\n(registry, per-device settings)"]
      BrainMD["Brain folder\n(personal notes, canonical)"]
    end

    subgraph "External Services"
      GitHub["GitHub API"]
      YouTube["YouTube API"]
      Websites["Websites / RSS"]
      Email["Email (IMAP)"]
      PackageRegs["Package Registries\n(npm, NuGet, PyPI)"]
      CopilotSessions["Copilot Sessions"]
      AppInsights["Application Insights"]
    end
  end

  Mobile -.->|sync| SyncAPI
  SyncAPI -.->|deliver| InboxQueue
  Mobile -->|offline: local| InboxQueue
  YTWorker --> InboxQueue
  WebWorker --> InboxQueue
  EmailWorker --> InboxQueue
  IDECap --> InboxQueue
  ManualCap --> InboxQueue

  YTWorker -->|poll| YouTube
  WebWorker -->|poll| Websites
  EmailWorker -->|IMAP| Email

  InboxQueue -->|route| WorkSvc
  InboxQueue -->|To Brain| BrainSvc
  InboxQueue -->|To Event| EventsSvc
  WorkSvc <-->|task links by id| BrainSvc
  DevbookSvc -->|"reader, viewer, search;\npane via Devbook.UI"| BrainSvc
  DevbookSvc -->|chapters by tag| WorkSvc
  WorkSvc -->|prep and harvest tasks| EventsSvc
  EventsSvc -.->|harvested Talk notes| BrainSvc
  WorkSvc -->|plan progress, pace| InsightsSvc
  SessionsSvc -->|session facts, machine list| InsightsSvc
  RepoMgmtSvc -->|registered repositories| InsightsSvc
  DevbookSvc -.->|tech/ ratings| RepoMgmtSvc

  IDEBrowse -->|read| WorkSvc
  IDEBrowse -->|read| DevbookSvc

  WorkSvc -->|sync issues| GitHub
  RepoMgmtSvc -->|repo metadata| GitHub
  RepoMgmtSvc -->|dependency scan| PackageRegs
  CopilotSessions --> SessionsSvc
  GitHub -.->|webhooks| GitHubWebhooks
  GitHubWebhooks -.->|forward| SyncAPI

  WorkSvc --> LocalDB
  InboxQueue --> LocalDB
  EventsSvc --> LocalDB
  DevbookSvc --> RepoMD
  BrainSvc --> BrainMD
  RepoMgmtSvc --> JsonSettings
  DevPCSvc --> JsonSettings

  SyncAPI -.->|nudge| Notifications
  Notifications -.->|push| Mobile
  InsightsSvc -.->|telemetry, not built| AppInsights

  PCRegistry -.->|WoL relay| SyncAPI
```

### Project layout

```meta
related: [".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/guidelines/0004-solution-structure.md", ".devbook/arc42/adr/guidelines/0005-persistence.md"]
```

Every container is composed from the same kinds of project. Infrastructure is organised by technology and knows no context; each context keeps its rules, its adapters and its screens under `src/Modules/<Context>/` (local ADR 0085 §5, §8 and §9).

| Project | Holds | May reference |
| --- | --- | --- |
| `Backlog.Infrastructure.<Technology>`, under `src/Infrastructure/`: Claude, Copilot, Cosmos, FileSystem, GitHub, Mcp, Sqlite, Web | Context-free code: clients and connections, the SQLite open and bootstrap runner, file-store primitives, readers that return the technology's own model. It answers no module port, and no folder or namespace in it names a context. | `Backlog.SharedKernel`, other technology projects |
| `Backlog.Modules.<C>` | The context's rules and use cases, and what answers its ports in folders: storage, file system, GitHub, sync and MCP. Its joins over other contexts' published surfaces sit here too. | `Backlog.SharedKernel`, its own and other modules' `.Contracts`, technology projects |
| `Backlog.Modules.<C>.Contracts` | The commands, queries, ports, specs and wire records other projects see. | `Backlog.SharedKernel` |
| `Backlog.Modules.<C>.UI` | The context's screens (local ADR 0085 §5). | its module and `.Contracts`, another module's `.Contracts` or `.UI` where the context map draws the edge, technology projects |
| `Backlog.Modules.Sync.Adapters` | The client half of Sync, the one module that keeps its adapters apart (local ADR 0085 §11). | `Backlog.SharedKernel`, Sync's `.Contracts`, technology projects |
| composition roots | The desktop, phone, service and harness heads. | every module they register |

`tests/Backlog.ArchitectureTests/InfrastructureKnowsNoContextTests.cs` holds the table with no exceptions: no infrastructure project references a module or names a context, and Sync's client adapters reference no module but Sync. Nothing under a module's `Domain/` folders uses a technology (local ADR 0085 §8). The same test holds `src/Core` to the naming rule, with rows rather than an empty table: no kernel or component-library folder or namespace, and no kernel type, is named for a context unless a row gives the reason it stays. The kernel's `Devbook/` folder (the chapter model, folder settings and paths), `BrainNoteAddress` and `BrainScope` stay because `src/Core`, `Backlog.Infrastructure.GitHub` or another context's `.Contracts` reads them (local ADR 0085 §5); `EventsDecorator` names domain events, not the Events context; and the component library's `Brain/` and `Devbook/` folders stay because several contexts' screens render them. `ModuleBoundaryTests` keeps a module UI off another module's implementation, and `InfrastructureGraphTests` keeps the infrastructure graph acyclic.

- **A technology one context alone uses has no project.** It is a folder of that context's module: Roslyn in `Backlog.Modules.Devbook/Roslyn/`, Azure Maps in `Backlog.Modules.Events/AzureMaps/`, Spec Manager in `Backlog.Modules.Work/SpecManager/`; Blob Storage, Notification Hubs and Web PubSub, which only the sync service uses, are folders of its host, `Backlog.Sync.Api`.
- **Sync has two deployables.** The client's adapters are a project, `Backlog.Modules.Sync.Adapters`, on the desktop and the phone; the service's stores and channels sit in its host, `src/App/Backlog.Sync.Api`, the only project that uses them.
- **Devbook publishes one contract project.** `Backlog.Modules.Devbook.Contracts` holds, under `Database/`, the devbook database's reader: `DevbookDatabase`, `DevbookDatabaseLocation`, the row records and `IDevbookDatabaseRefresher`. The Brain and Work read the database through it; the builder and the refresher sit in the module's `Storage/`. The pane, atlas and Lobes the Brain's screens embed are published by `Backlog.Modules.Devbook.UI`.
- **Values a technology project carries for a context** live in the shared kernel: the GitHub settings hold each repository's devbook folders as `DevbookFolderSetting` and `DevbookSourceKind`, from `Backlog.SharedKernel.Devbook`.

## Desktop App

```meta
related: [".devbook/arc42/06-runtime-view.md#task-to-github-issue", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md", ".devbook/arc42/adr/0100-inbox-capture-and-clarify.md", ".devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md", ".devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md", ".devbook/arc42/adr/0101-events-its-own-context-and-its-map.md", ".devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md", ".devbook/domain/events/context.md", ".devbook/domain/calendar/context.md", ".devbook/domain/sync/domain.md#device-assertion", ".devbook/domain/sync/features.md#pairing-a-device", ".devbook/arc42/adr/0095-model-calls-and-audio.md"]
```

The desktop app is the local-first Windows client and the one channel that serves every domain. It runs **Standalone** or **Connected** (`.devbook/arc42/12-glossary.md#terms`).

![Component Diagram — Desktop App](c4:components-desktop)

```mermaid
graph TB
  McpCallers["MCP clients\n(agents, IDE extensions)"]

  subgraph "Desktop App (Backlog.Desktop)"
    Shell["Shell UI — Backlog.Desktop.UI\n(.NET MAUI Blazor Hybrid)"]

    subgraph "Module UIs"
      WorkUI["Backlog.Modules.Work.UI\n(Tasks pane, Roadmap view,\nGoals view, weekly review)"]
      InboxUI["Backlog.Modules.Inbox.UI"]
      DevbookUI["Backlog.Modules.Devbook.UI\n(panes; publishes the pane mode, atlas,\nLobes, scope, chapter content, editor, parser)"]
      BrainUI["Backlog.Modules.Brain.UI"]
      InsightsUI["Backlog.Modules.Insights.UI"]
      CaptureUI["Backlog.Modules.Capture.UI"]
      ToolsUI["Backlog.Modules.DevPc.UI\n(Tools)"]
      SessionsUI["Backlog.Modules.Sessions.UI"]
      SyncUI["Backlog.Modules.Sync.UI\n(Devices settings)"]
      EventsUI["Backlog.Modules.Events.UI"]
      FactoryUI["Backlog.Modules.Factory.UI\n(Factory map and Grid, autonomy,\ntarget preview, ship band,\nfigures)"]
      CalendarUI["Backlog.Modules.Calendar.UI"]
    end

    subgraph "Modules"
      Work["Backlog.Modules.Work\n(Task, Plan, Goal and Impediment,\nand where they meet)"]
      Inbox["Backlog.Modules.Inbox"]
      Insights["Backlog.Modules.Insights"]
      Capture["Backlog.Modules.Capture"]
      RepoMgmt["Backlog.Modules.Repositories\n(pull-request contract, one cache)"]
      Events["Backlog.Modules.Events\n(knowledge events, series,\nharvest task worker)"]
      Calendar["Backlog.Modules.Calendar\n(Tasks, Plans and Events layer policies,\nno data of its own)"]
      Devbook["Backlog.Modules.Devbook\n(chapter format, write guard, remarks)"]
      Brain["Backlog.Modules.Brain\n(pickup, To Brain routing)"]
      Sessions["Backlog.Modules.Sessions\n(validation questions, alerts, relay)"]
      DevPc["Backlog.Modules.DevPc\n(tool catalog, refresh policy)"]
      Factory["Backlog.Modules.Factory\n(configuration reader and checker,\nlocal drafts,\nautonomy record, level change,\nsequencer: lanes, gates, stand-in,\nship flow, merge queue)"]
    end

    subgraph "Background workers"
      SyncWorkers["TaskSyncWorker, SessionSyncWorker,\nAnnotationSyncWorker, NotificationSyncWorker,\nDevbookSubjectSyncWorker, KnowledgeEventSyncWorker,\nFactoryConfigurationSyncWorker"]
      BackupWorker["BackupWorker"]
      McpWorker["McpServerWorker"]
    end

    subgraph "Adapters in their module (Sync's in a project of its own)"
      BrainInfra["Modules.Brain\n(Brain folder, EventsBrainNotes)"]
      DevbookInfra["Modules.Devbook\n(Storage/ devbook database builder,\nFileSystem/ folder readers, Roslyn/)"]
      DevbookDb["Modules.Devbook.Contracts\n(Database/ devbook database reader)"]
      SyncClient["Modules.Sync.Adapters\n(Sync Client, optional)"]
      FactoryInfra["Modules.Factory adapter folders\n(factory-configurations (cache, drafts),\nfactory-autonomy, factory-runs,\nfactory-ship, factory-merge-queue\nfolders, autonomy exchange,\nsequencer MCP tools, ship watch)"]
      CaptureInfra["Modules.Capture adapter folders\n(YouTube, Website / Feeds, Import\n→ InboxCaptureDelivery)"]
    end

    subgraph "Technology (Backlog.Infrastructure.*)"
      Sqlite["Infrastructure.Sqlite\n(backlog.db: the open and stamp,\nbootstrap runner, change journal)"]
      FileSystem["Infrastructure.FileSystem\n(workspace files, backups)"]
      Mcp["Infrastructure.Mcp\n(MCP server, loopback only)"]
      Web["Infrastructure.Web\n(feed, HTML, schema.org readers)"]
      Claude["Infrastructure.Claude"]
      Copilot["Infrastructure.Copilot"]
      GitHubInfra["Infrastructure.GitHub"]
    end
  end

  SyncAPI["Cloud Sync API\n(optional)"]
  GitHub["GitHub API"]
  Sources["YouTube, websites / feeds,\nimport manifests"]

  Shell --> WorkUI & InboxUI & DevbookUI & InsightsUI & CaptureUI & ToolsUI & SessionsUI & SyncUI & EventsUI & FactoryUI & CalendarUI
  Shell --> Claude & GitHubInfra & FileSystem & Mcp

  WorkUI -->|Contracts| Work
  InboxUI -->|Contracts| Inbox
  InsightsUI -->|Contracts| Insights
  CaptureUI -->|Contracts| Capture
  ToolsUI -->|Contracts| DevPc
  SessionsUI -->|Contracts| Sessions
  SyncUI -->|pairing, sync loops, footer status| SyncClient
  EventsUI -->|Contracts| Events
  FactoryUI -->|Contracts| Factory
  CalendarUI -->|Contracts| Calendar
  Work -->|"IGoalPullRequestReader, ILinkedPullRequestStates (Backlog.Modules.Work)"| RepoMgmt
  Shell -->|IPullRequests| RepoMgmt

  WorkUI --> Copilot & GitHubInfra
  DevbookUI --> DevbookInfra & Copilot & GitHubInfra
  BrainUI -->|IDevbookPaneMode| DevbookUI
  BrainUI & BrainInfra -->|reads the Brain database| DevbookDb
  DevbookInfra -->|builds| DevbookDb
  FactoryInfra -->|implements store port| Factory
  FactoryInfra --> FileSystem
  FactoryInfra -->|"factory.json read,\nedit pull requests,\nceiling, checks, protection\n(default branch)"| GitHubInfra
  FactoryInfra -->|"run record, approval\n(IDeliverySurfaceLifecycle),\nship requests (ISessionRequestStore)"| Sessions
  FactoryInfra -->|"ship flow, merge queue: IPullRequests,\nIPullRequestReviewActivity,\nIBranchChecks, IPullRequestReverts"| RepoMgmt

  Work --> Sqlite
  Work -->|"pace, view choices, project notes\n(Backlog.Modules.Work/FileSystem)"| FileSystem
  Inbox --> Sqlite
  Inbox -->|"IInboxBacklogTarget (Backlog.Modules.Inbox/FileSystem)\nover the Tasks handlers"| Work
  Insights -->|"spend sources (Insights' Claude/ folder)"| Claude
  RepoMgmt -->|"IPullRequestSource, IRegisteredRepositories\n(Repositories GitHub/)"| GitHubInfra
  RepoMgmt -->|"ISettledPullRequestStore\n(Repositories FileSystem/)"| FileSystem

  Events --> Sqlite
  Events -->|"IEventTaskTarget (Backlog.Modules.Events/FileSystem)"| Work
  Events -->|IEventBrainNotes| BrainInfra
  Inbox -->|"IInboxEventTarget (Backlog.Modules.Inbox/FileSystem)"| Events
  Calendar -->|"ICalendarTaskReads, ICalendarPlanReads\n(Backlog.Modules.Calendar/FileSystem)"| Work
  Calendar -->|"ICalendarEventReads (Backlog.Modules.Calendar/FileSystem)"| Events

  Capture -->|ICaptureDelivery| CaptureInfra
  CaptureInfra --> Web
  Web --> Sources
  CaptureInfra -->|IInboxIntake| Inbox

  SyncWorkers --> SyncClient
  SyncClient -->|captures via IInboxIntake| Inbox
  SyncClient -->|"IEventReplication (Backlog.Modules.Events/Sync)"| Events
  SyncClient -.->|push / pull| SyncAPI
  BackupWorker --> FileSystem

  McpCallers -->|HTTP on 127.0.0.1 / ::1| Mcp
  McpWorker --> Mcp
  Mcp -->|"tool groups from each context's module,\neach calling its own handler"| Work & Inbox & Events & Devbook & Sessions

  GitHubInfra --> GitHub
```

Capture sources and background workers run inside the desktop process, so external credentials stay on the machine. `MauiProgram` starts the sync, backup and MCP workers at launch.

**Local task store** is the one `backlog.db` (local ADR 0086 §1). `Backlog.Infrastructure.Sqlite` holds the file, the open and its per-owner stamp (local ADR 0086 §4), the bootstrap runner and the change journal, and references no module (local ADR 0085 §9). The tables [SQLite](../tech/shared.md#sqlite) lists and the repositories over them live in each context's module, in `Storage/` — Inbox, Notifications, Events and Sessions — or, for Work, in `Tasks/Storage/`, `Plans/Storage/` and `Goals/Storage/` of `Backlog.Modules.Work`. Each registers its setup as a `SqliteBootstrap`, which the runner sets up in one order when a host starts, and its journalled kinds, through which the shared journal reads and restores a row it does not own.

Their `RootedSqlite*` repositories bind the tables to the person's workspace root, so the desktop head and the web harness open the same database the same way. Each adapter creates only its own tables. Settings and feature flags stay JSON files beside the database, per device on purpose.

**Background workers** are in-process hosted services: the sync workers, `BackupWorker`, `McpServerWorker`, `LinkedTaskSyncWorker` and the Events harvest worker. Fetching stays local, which keeps external credentials off the cloud (quality goal 2). Capture runs on demand, not as a worker; email capture and stale-item detection are designed as further workers and not built.

**MCP server** is hosted by `McpServerWorker` on its own Kestrel listener bound to `127.0.0.1` and `::1`, never a wildcard address (local ADR 0093 §1). `Backlog.Infrastructure.Mcp` holds its context-free half: the tool group and catalog shapes, the feature and scope gating, and the channel's own tools. Agents and IDE extensions on the machine reach the contexts through it, as the [MCP channel](#mcp-channel) draws; `McpServerRegistrationTests` holds the binding.

The shell also registers that server with Claude, from the **Claude registration** card on Settings › MCP server. `BacklogClaudeRegistrar` writes the entry and the [question hooks](#sessions-adapters) into this person's Claude folder and into each herdr account folder the setting `mcpServer.herdrAccounts` names. The entry is `mcpServers.backlog`: the endpoint and a `headersHelper`, never a token. `BacklogClaudeRegistration` refuses to register before the app has its delivery grant, and changes the hooks only once the entry is written. Only the desktop head composes the registrar, so the web harness registers nothing.

### MCP channel

```meta
related: [".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/05-building-block-view.md"]
```

The MCP server is a channel, like the desktop shell, and not a context (local ADR 0085 §2). It owns no domain data. A context's tool is the nested `Tool` of its use case and sends that use case's handler alone (local ADR 0085 §6). It ships from the context's own `Backlog.Modules.<Context>`, as its screens ship from its `.UI` (local ADR 0085 §8).

Each such module declares one `<Context>McpTools` set in its `Mcp/` folder, and Work a second for its goals: its groups with the feature key that switches each, the scope each tool needs and the notice each write raises. `BacklogMcpTools` in `src/App/Backlog.Channel.Mcp` composes the sets into one `McpToolCatalog`. Both hosts register the server from that catalog. `McpToolNameSetTests` pins the tool names it serves. Each context chapter's **Over MCP** section names its groups, or says it has none.

```mermaid
flowchart LR
  Agents["MCP clients\n(agents, IDE extensions)"]

  subgraph Channel["MCP channel (loopback only)"]
    Own["Backlog.Infrastructure.Mcp\ncatalog, gating, ToolArguments\nGrantTools, AccessTools, WindowTools"]
    Catalog["Backlog.Channel.Mcp\nBacklogMcpTools composes the sets"]
  end

  subgraph Modules["Each context's module"]
    Single["One context each\nWork's use-case tools: Tasks · Plans · Goals\nThe Inbox's and Devbook's chapter use-case tools\nEvents' and Notifications' use-case tools\nSessions' and the Brain's use-case tools"]
    Composed["Two contexts each\nLinkSession.Tool (Work + Sessions)\nDevbook's decision and sync-direction\nuse-case tools (Devbook + Work)"]
  end

  Agents -->|"HTTP on 127.0.0.1 / ::1"| Own
  Catalog -->|registers| Single & Composed
  Own -->|grant and scope checked| Single & Composed
  Single -->|its own handler| Contexts["Work, Inbox, Devbook, Brain,\nEvents, Notifications, Sessions"]
  Composed -->|its handler, over both contexts| Contexts
```

- **The channel's own groups** stay in `Backlog.Infrastructure.Mcp`. `GrantTools` (`list_agent_requests`, `grant_agent`, `edit_agent_scopes`, `revoke_agent`) and `AccessTools` (`request_access`) decide which agent may call which scope, over `SharedKernel.Mcp` (local ADR 0093 §10 to §13). `WindowTools` (`open_window`) opens a registered surface (local ADR 0098 §10). None of them is a context's.
- **The change journal's tools.** `ChangeTools` (`list_change_sets`, `propose_restore`) reads the change journal and publishes a restore proposal as an ask, so it ships from Notifications' module (local ADR 0086 §10).
- **The composing groups** only combine calls. `LinkSession`'s tool writes the entry through Work and tells Sessions' request queue a session picked it up. Devbook's decision, note and sync-direction use cases answer its state, notes and directions for a repository resolved through Work, over `DecisionNotes` and `SyncDirectionAnswers` in its `Mcp/`. A rule either context holds stays there.
- **Work's goal and impediment tools**, always listed, each the `Tool` of its own Goals use case: the goals' `list_goals`, `read_iterations`, `create_goal`, `update_goal`, `attach_to_goal`, `detach_from_goal` and `delete_goal`, and the impediments' `raise_impediment`, `set_impediment_state`, `link_to_impediment` and `unlink_from_impediment`.
- **The Brain** is a `#brain` scope on Devbook's chapter tools, read through Devbook's personal source. Its own two tools, `capture_note` and `list_brain_reviews`, are the nested `Tool`s of the `CaptureNote` and `ListBrainReviews` use cases in `Backlog.Modules.Brain`, so the Devbook names no Brain concept (local ADR 0092 §8).
- **Repositories' group** is `ListRepositories.Tool` (`list_repositories`), a use case of the module over its `IRepositoryReads` port: each configured repository's owner/name, alias, local clone folder and archived flag, never a token. It serves `backlog-herdr` mods installed before 0.55.0 (local ADR 0093 §11); later ones keep their own repository list in herdr's app home.
- **The contexts with no group** are Insights, Dev PC Management, Capture, Sync and Calendar. Every group that takes a `repository` argument resolves it through Work's `RepositoryScope` over `IRepositoryDirectory` and never registers one.

**Work** is `Backlog.Modules.Work`, its `.Contracts` and its `.UI` (local ADR 0085 §1): the Task under `Backlog.Modules.Work.Tasks` and the Plan under `Backlog.Modules.Work.Plans`, each with its own use cases and ports. Where the two meet is the module's own, under `Backlog.Modules.Work.Services` and composed by `AddWorkJoins`. It holds the plan's tags in the task picker, Import's plan entries laid out on the plan, the shelf of imported plans, the finished work a measured pace counts, the task writes the plan hears, and the plan filter chip's queue. Its screens are `Backlog.Modules.Work.UI`: the Tasks pane under `Backlog.Modules.Work.UI.Tasks` and the Roadmap view under `Backlog.Modules.Work.UI.Roadmap`, which also carries the working week's settings page. `Backlog.Modules.Work/FileSystem/` keeps the joins with the world outside Work: a plan item's rollup of devbook chapters and Brain notes, a finished plan's project note, the pace file, and the roadmap's view choices. The rollup's and the actual hours' rules, `RoadmapItemRollupBuilder` and `RoadmapActualHours`, are the module's own, under `Backlog.Modules.Work/Plans` (local ADR 0085 §10).

Module UI projects reference technology projects directly where a pane needs one: Work.UI and Devbook.UI reference Copilot and GitHub, and Devbook.UI references its own module, `Backlog.Modules.Devbook` (local ADR 0089 §6). `ModuleBoundaryTests` permits a module UI to take an adapter and forbids another module's implementation. `PullRequestStateBoundaryTests` forbids a module UI calling a pull-request member of the GitHub adapter (local ADR 0102 §11).

**Repositories** is `Backlog.Modules.Repositories`, its `.Contracts` and its `.UI`: the pull-request state of the registered repositories, with one status, one readiness verdict and one cache (local ADR 0102). Its `.UI` holds the pull requests pane and the repository settings pages (local ADR 0085 §5). The session card stays in the shell and reads `IPullRequests`. Its use cases are one file each, built by the one `PullRequests` over its cache, the queries through `IPullRequestReads` (local ADR 0085 §6, §13). Its folded adapters (local ADR 0085 §8) answer its source ports under `GitHub/`, over `Backlog.Infrastructure.GitHub`, and keep its settled pull requests under `FileSystem/`. Work translates its contract in its own adapter folders (local ADR 0085 §8): `ILinkedPullRequestStates` under `FileSystem/` for its tasks and, under `Goals/`, `IGoalPullRequestReader` for its goals. Work.UI keeps its GitHub reference for issues, settings and the registered repositories only.

**Work's goals** fold into Work's three projects under `Backlog.Modules.Work.Goals`, `Backlog.Modules.Work.Contracts.Goals` and `Backlog.Modules.Work.UI.Goals` (local ADR 0097 §1): the Goal and Impediment aggregates, the stand-up and the iteration. Their stores are the `work_goal` and `work_impediment` tables in `backlog.db`. A file from before the merge has its `goals_goals` and `goals_impediments` rows, or its older `progress_goals` and `progress_impediments` rows, copied over on first open (local ADRs 0085 §4 and 0097 §12).

Work.UI draws the Goals view and the weekly review, and its own screens read goals and impediments in process: the Roadmap item editor, the Tasks pane's side panel and its plan rail. They read Work's tasks and pace in process too (`GoalTasks`, `StandUpPace`), and pull requests through `RepositoriesGoalPullRequests` in `Backlog.Modules.Work/Goals/FileSystem/`, beside the iteration settings store. Their SQLite stores and MCP tool groups sit beside them under `Goals/Storage/` and `Goals/Mcp/` (local ADR 0085 §8). The screens outside Work reach the goal control through the `GoalControlSlot` the shell cascades: the pull requests pane, the shared plan shelf and work links.

**Events** is `Backlog.Modules.Events`, with its `.Contracts` and `.UI` (local ADR 0101). Its stores are the `events_knowledge_events` and `events_series` tables in `backlog.db`. Its pane is a takeover behind the `events` feature, and its `HarvestTaskWorker` sends `FileDueHarvestTasks` after start-up and at each day turn. Each use case is one file, the published ones' handlers registered in the pipeline and the queries read through `IKnowledgeEventReads` and `IEventSeriesReads` (local ADR 0085 §6, §13). No other module sees it and it sees none, so three adapters carry its joins:

- `EventsTaskTarget`, in `Backlog.Modules.Events/FileSystem/` (local ADR 0085 §8), answers `IEventTaskTarget` over Tasks' handlers: `CountTasks`, `GetTask`, `SaveTaskFromText` and `CreateTaskIfAbsent`. It is the one place a prep or harvest task becomes entry text.
- `EventsBrainNotes`, in `Backlog.Modules.Brain`'s `Storage/`, answers `IEventBrainNotes`: whether a note is at the path an event links, and its title. It writes nothing to the Brain.
- `InboxEventTarget`, in `Backlog.Modules.Inbox/FileSystem/`, answers the Inbox's `IInboxEventTarget` by sending Events' published `SpotKnowledgeEvent`, so an item routed To Event becomes a Spotted event.

The Sync Client's `KnowledgeEventSyncWorker` replicates the events through Sync's `IEventReplication`, which `EventReplication` in `Backlog.Modules.Events/Sync/` answers over `IKnowledgeEventReplication`. `TaskFeedMerge` hands the phone's attachment requests to the same port, which sends the module's `ApplyAttachmentRequest`.

**Calendar** is `Backlog.Modules.Calendar`, with its `.Contracts` and `.UI` (local ADR 0099). It owns no data: its services are the read policies of the Tasks, Plans and Events layers, one per window, which read through `GetCalendarTasks`, `GetCalendarPlans` and `GetCalendarEvents` and write through `MoveTaskDue`, `SetDayHours` and `StartShelfPlan` (local ADR 0085 §6). Its `.UI` draws the calendar grid itself, `CalendarGrid`, and Work.UI registers nothing for it (local ADR 0099). Its joins, folded into the module under `FileSystem/`, answer its read and change ports (local ADR 0085 §8):

- `TasksCalendarTasks` answers `ICalendarTaskReads` and `ICalendarTaskChanges` over Tasks' `ListTasks` handler, `ITaskStore` and `ITaskChangeNotice`; `MoveTaskDue` and `SetDayHours` send Tasks' `SetTaskDue` and `SetPlannedHours`. In a host with no Tasks module, `NoCalendarTasks` answers it, and the Calendar draws plans and events alone.

- `RoadmapCalendarPlans` and `RoadmapCalendarCapacity` answer `ICalendarPlanReads`, `ICalendarPlanChanges` and `ICalendarCapacity` over Work's plan ports; `StartShelfPlan` sends Work's `ImportPlanItems`. They are the Calendar's adapters: their other end is the Calendar, not Work.
- `EventsCalendarEvents` answers `ICalendarEventReads` over Events' published `ListDecidedEvents`. With the `events` area off it reads nothing, and the Calendar offers no events.

**Devbook database** is two parts: the C# builder and its refresher, under `Backlog.Modules.Devbook/Storage/`, which index a repository's devbook folders, and the read-only reader over the result, `DevbookDatabase` in `Backlog.Modules.Devbook.Contracts`, `Database/`. The builder indexes:

- the chapters;
- the reference graph;
- the outline;
- the click demos;
- the C4 model.

`DevbookC4Workspace` reads the arc42 folder's `workspace.dsl`, and `DevbookC4Graph` adds an `element` node per element and a `view` node per view. The edges are `contains` and `relationship`. A section that embeds a view adds an `embeds` edge, and an element an arc42 or domain chapter's metadata names adds a `c4` or `c4-touches` edge.

The `demo` and `demo_link` tables (schema 5) pair each `*.demo.html` with its page by name and with every chapter whose `demo` field names it. `DevbookReadingConvention`, in Devbook's Contracts, holds the pairing rule that the builder, the MCP chapter read and the Domain devbook pane share. Each identifier a chapter's `tests` field names is a `tests` row of `node_attribute` (schema 6), read through `DevbookDatabase.Attributes("tests")`, so the Domain view can tell a proved requirement from one no test is linked to (local ADR 0090 §4). The rule id an invariant chapter's `rule` field names is a `rule` row of the same table (schema 8, local ADR 0079 §6), so a rule id finds its chapter. `tools/devbook/build-database.mjs` writes the same tables, and `DevbookBuilderParityTests` compares the two writers.

`Backlog.Modules.Devbook` also reads the Code level of the C4 zoom surface (local ADR 0090 §3). `Roslyn/CSharpCodeReader` parses every `*.cs` under a component's folder, `bin/` and `obj/` left out, with Roslyn syntax trees and never a compilation. It returns the types with their public members and the members of every accessibility, and the uses between types it can see by name. Each use is classed as inherits (named in the base list), holds (named in a field's, property's or record parameter's declared type) or references (named anywhere else). It merges a partial type by name. It reads on demand, keeps each folder's model while every file keeps its path, size and modification time, and writes nothing to the devbook database.

Devbook.UI's `C4DevbookCode` hands it the folders a building block names in `code`, spelled from the repository root. It maps the model for `C4CodeView` in the component library, tagging each type with its namespace, its visibility and the domain role its base list names — aggregate root, entity or value object. `C4CodeLens` groups the types into the tabs of the Domain, Application and Everything lenses; `C4CodeView` draws a tab as class boxes laid out by `C4LayoutEngine`, beside a type panel with the component's decision records. A component no building block names code for stops at level 3, and a branch snapshot carries no source to read. The Devbook component's own block, [`building-blocks/devbook.md`](../domain/devbook/context.md), names its code folder; the [building-blocks index](building-blocks/README.md) lists every block.

The same builder reads the Brain (local ADR 0092 §1) under `BrainCorpusProfile`, which `Backlog.Modules.Brain`'s `Storage/` derives from Devbook's Contracts' `DevbookCorpusProfile`:

```mermaid
flowchart LR
  Settings["IBrainSettings\n(BrainFolder)"]
  Watch["BrainFolderWatch\n(Modules.Brain)"]
  Refresher["IDevbookDatabaseRefresher\n.WatchBrain"]
  Conventions["BrainConventions\n(declared areas + top folders\nholding a note, minus Ignore)"]
  Builder["Devbook builder\n(BrainCorpusProfile)"]
  Db[("Brain database\n(app storage)")]
  Source["BrainFolderSource\n(IBrainFolderSource, key brain)"]
  Pane["Devbook pane"]

  Settings -->|Changed| Watch
  Watch -->|re-points the watch| Refresher
  Refresher -->|rebuild after a change| Builder
  Conventions --> Builder
  Builder --> Db
  Watch -->|raises Changed| Source
  Settings --> Source
  Source --> Pane
```

- **Areas, not devbook folders.** The builder indexes the areas `BrainConventions` (Brain Contracts) resolves (local ADR 0092 §2): those the Brain's `CONVENTIONS.md` declares, or the PARA set. Every other top folder holding a note follows. The `Ignore` section of `CONVENTIONS.md` comes off the whole list. No devbook folder convention applies. `para`, `repos` and `tasks` become node attributes, and a `repo:` link in `related` or prose is stored as an edge whose target is no node.
- **A port of its own.** `BrainFolderSource`, in `Backlog.Modules.Brain`'s `FileSystem/`, resolves the Brain as one local, editable folder keyed `brain`, beside `DevbookFolderSource` in Devbook's `FileSystem/`. The pane reads it through `IBrainFolderSource` in the Brain Contracts, beside `IDevbookFolderSource` in the Devbook Contracts. The repository source stays the one registration every search, reference and annotation reader resolves. `AddBrainAdapters` builds the source over `IBrainSettings.BrainFolder`.
- **The watch.** Both heads resolve `BrainFolderWatch` after `Build()` and call `Start()`. It raises the source's `Changed` after a setting change or a Brain rebuild.
- **Its own root.** `BrainDatabaseLocation`, in `Backlog.Modules.Brain`'s `Storage/`, records the folder in `DevbookDatabaseLocation`'s corpus registry (`Devbook.Contracts`), so it gets its own database in app storage. `BrainConflictCopies` (Brain Contracts) finds OneDrive conflict pairs from note names alone.
- **Parity.** `tools/devbook/brain.mjs` is the Node side of the same convention, compared on a Brain fixture.

The `repo:` edges are read back by four readers (local ADR 0092 §10):

```mermaid
flowchart LR
  Link["BrainRepoLink\n(alias, path, slug)"]
  Resolver["BrainRepoLinkResolver\n(asks IDevbookFolderSource)"]
  Panel["BrainDevbookPanel\n(RepoLinkChip)"]
  Shell["Shell\n(DevbookOpenRequest)"]
  BrainDb[("Brain database\nDevbookDatabase.RepoLinks()")]
  Backlinks["BrainBacklinkReader\n(IBrainBacklinks)"]
  Box["BrainBacklinksBox"]
  Atlas["Brain atlas\n(DevbookAtlasService.ReadBrainAsync)"]

  Link --> Resolver --> Panel
  Panel -->|OnOpenRepositoryChapter| Shell
  BrainDb --> Backlinks --> Box
  BrainDb --> Atlas
  Resolver --> Atlas
  BrainDb --> Lobes
  RepoDb --> Lobes
  Resolver --> Lobes
```

- **Forward links.** `BrainRepoLinkResolver`, in the Brain UI, asks whether this machine has the link's alias and section. The shell opens the chapter through the `DevbookOpenRequest` a task's reference takes.
- **Backlinks.** `BrainBacklinkReader`, in `Backlog.Modules.Brain`'s `Storage/`, answers `IBrainBacklinks` from the Brain's database; `BrainBacklinksBox` asks it for the chapter on screen.
- **The atlas.** `DevbookAtlasReader.ReadBrain` gives every `repo:` target a node and each link a `repo-link` edge labelled with the alias, dashed where it does not resolve. `GraphAtlas` draws an edge's optional `label` and `dashed`.
- **The Lobes atlas.** `DevbookAtlasService.ReadLobesAsync` reads the Brain's database and the devbook database of every repository alias it is handed, nothing else. `DevbookLobesReader` gives each node a scope, a region and a kind by the mappings of [Lobes atlas](../domain/brain/features.md#lobes-atlas). A `repo:` link resolves through `BrainRepoLinkResolver` to that devbook's chapter node, both spellings folded. An unfollowable link is a ghost chapter; an alias not handed in is a ghost scope. Each scope counts its nodes per region and the Brain notes linking into it.

Devbook's module also reads scenarios files outside the database. `FileSystem/Scenarios/` ports devbook's scenarios-file parser and journey signature (each `##` journey of a `scenarios.md` or `scenarios.<name>.md` with its `###` parts), held to devbook's shared vector by `ScenarioSignatureVectorTests`. It also reads each journey's committed `run.json` in all three versions and devbook's `_meta/scenarios.json` register at schema 2, with the disk reads behind them.

The Devbook UI's `DevbookScenarioStore` keeps one catalog per repository from those reads. The menu, the Domain panel, every chapter's `scenario:` images and a task entry's text draw from it; the Tasks pane may not reach it directly. The shell answers the pane's `DevbookImagesFor` parameter from `DevbookScenarioImageSources`, one `IDevbookImageSource` per repository over the same store. `IDevbookImageSource` lives in the component library, so Work.UI references no Devbook project. Outside a devbook document, `MarkdownView` asks that source about images only.

A followed reference's `#anchor` reaches a scenarios file as a `DevbookFocus`, passed from `DevbookPane` through `DomainView` and `DomainViewFilePage` to each journey's `DevbookScenarioPage`. The journey holding that part marks it and reveals it with `backlogRevealRow`.

**Inbox Service** is `Backlog.Modules.Inbox`, a module with its own `.Contracts` project and tables in `backlog.db` (`inbox_items`, `inbox_lists`, `inbox_groups`). It holds the Inbox Item, List and Group aggregates and one feature slice per action:

- intake;
- manual capture;
- tags;
- repositories;
- filing;
- archive;
- route to backlog;
- the list and group organiser.

The Inbox reaches Work only through the `IInboxBacklogTarget` port. `InboxBacklogTarget` in `Backlog.Modules.Inbox/FileSystem/` answers it over Work's Tasks handlers. What the entry text says is the Inbox module's `InboxEntryText`, written in Work's published task grammar (local ADR 0085 §10). A batch goes through `CreateBatchTasksAsync` as one multi-entry document into Work's `ImportPlan` handler. The adapter maps created entries back to items by `import_item_id` and names each entry's item as its source. `Backlog.Modules.Inbox.UI` references its own Contracts and nothing of Tasks (local ADR 0087 §7).

The Inbox calls no model (local ADR 0095 §2). It keeps one unbound port, `IInboxRecordingTranscriber`, for a meeting recording's transcription (local ADR 0095 §6): no adapter answers it, so each recording row's Transcribe button is shown disabled with "No transcription service is set up".

**Sync Client** is `Backlog.Modules.Sync.Adapters`, shared by the desktop head and both web harnesses. The harnesses register it separately, so they pair as two distinct devices. Its parts:

- `IDeviceKeyStore` holds the device key, a P-256 key whose private half cannot be exported (local ADR 0093 §16). On Windows, `CngDeviceKeyStore` keeps it in the TPM's Platform Crypto Provider, or in the Software Key Storage Provider where there is no usable TPM. On the phone, `AndroidKeystoreDeviceKeyStore` tries StrongBox first. The development harnesses use `DpapiDeviceKeyStore`, a software key under DPAPI, and tests use an in-memory store. Each reports whether its key is in hardware or software.
- `IDeviceCredentialStore` holds what the device is: its owner, device id and name, and, only for a device not yet on a key, its registration credential. `DpapiDeviceCredentialStore` serves Windows, `SecureValueDeviceCredentialStore` Android over MAUI `SecureStorage` (Keystore-wrapped `EncryptedSharedPreferences`) so a force-stop does not un-pair the phone, and an in-memory store tests.
- `SyncTokenProvider` gets a device token and caches it, refreshing within two minutes of expiry and never retrying a 401. A key-bound device signs a fresh `DeviceAssertion` (`private_key_jwt`) for every fetch. A device still on a credential with a key store moves onto the key at its next fetch, sending the credential, the public key and an assertion that key signed, then deletes the credential. A host with no key store sends the credential.
- `SyncAuthenticationHandler` attaches the token to outbound requests.
- `DevicePairingClient` drives the enrolment and pairing calls, sending the device's public key where it has a key store. Where that store cannot open or make the key, it refuses both with nothing sent (`sync.device_key_unavailable`). It awaits the store's `SaveAsync`, so the Android store never blocks the pairing screen.

The GitHub and Claude settings stores seal their keys with the same DPAPI scope, one value at a time (local ADR 0102 §7).

On the desktop the Sync Client routes the task feed. `TaskFeedMerge` reduces a pulled page to one document per id and routes each by its kind. A task goes to Work through `ITaskReplication`: `TaskReplication` in `Backlog.Modules.Work/Sync` maps the document, and `TaskReplicaMerge` in `Backlog.Modules.Work` decides whether it replaces the local task (local ADR 0085 §10). A remark goes to Devbook's `IDevbookAnnotationReplication` on the same terms.

The Sync Client also carries the capture path. `TaskFeedMerge` hands every `capture`-kind replica document to the Inbox's `IInboxIntake` before the task merge, and `TaskSyncSession` drains the Inbox's `IInboxCaptureOutbox` into the tasks push as tombstones. Both ports are optional constructor parameters, so a head without an inbox store, such as the phone, composes unchanged and leaves captures on the replica.

`InboxCaptureDelivery` in `Backlog.Modules.Capture/Inbox/` is a second caller of `IInboxIntake`: it answers the Capture module's `ICaptureDelivery` in-process when a source monitor (YouTube channel, website feed) finds a new entry. `IInboxIntake` is idempotent by id, so a second press of Capture is free and the delivery keeps no record of seen ids (`.devbook/arc42/08-crosscutting-concepts.md#strategic-rules`).

**The Settings screen** is the shell's: `Settings.razor` in `Backlog.Desktop.UI/Settings`, drawn in the component library's `SettingsFrame`. The frame holds:

- a back link;
- a `Settings · <group>` eyebrow;
- a one-sentence headline a page writes through `SettingsHeadline` (or its title);
- a menu of three groups (Workspace, AI and Product areas) beside the page.

Every page has its own address, `settings/<page>`; menu items are links, so Back returns. Within a group the app-wide pages come first, then registered sections by order. Every page opened is kept alive, hidden, while another is on screen.

Five app-wide pages (Features, AI providers, Storage & backup, GitHub accounts, Repositories) are one component each, described by `SettingsPages` as `SettingsSection` records like the modules' pages. The screen owns a `SettingsScreenContext` and hands it to every page. It holds what more than one page reads: how this machine reaches GitHub, which logins the GitHub CLI holds, and that a feature was switched. A `SettingsSection` names its menu group and the titles of its cards, which the settings search reads without rendering a page. It may also name an `ISettingsBadgeSource` the shell resolves for the page's menu badge.

`SettingsBadges` builds the short value right of a page's name:

- **Features:** `<on>/<total>` over `AppFeatures.All`.
- **Repositories and GitHub accounts:** their counts.
- **AI providers:** how many of Claude usage and GitHub usage are set up, out of two.
- **A module page:** its source's value.

The feature store, badge sources and the GitHub and Claude settings raise `Changed`, and the screen redraws the menu. A module page whose feature is off stays in the menu with an `Off` badge. Opening it shows a note pointing at the Features page while the module's component is disposed.

Two conventions hold for a module's page:

- **Its menu place is a named constant.** A module publishes its `SettingsSection.Order` as a `public const int Order` beside its registration. A comment names the page it follows, so the next module places its own without reading the screen. Sections sort by ascending `Order`, ties broken by `Id`.
- **Its badge source is a singleton.** An `ISettingsBadgeSource` is registered as a singleton. It raises `Changed` from any thread whenever its value may have moved, so the menu follows a setting changed on this screen, in another window or by a sync.

- **Storage & backup** is two `SettingsCard`s in a wrapping row: *Where the backlog is stored*, with the branch snapshot folder inside it, and *Backup*, with **Back up now** in its header. The headline reads `BackupWorker.Last`, whose `BackupState.DailyCopies` counts the days a copy was committed on.
- **Features** reads its counts from the feature store on every render. It draws a headline of how many features are on and how many of those are unfinished (Dev or Beta). Below it sit three `MetricTile` figures, an unpersisted `RadioGroup` filter (All, On, Off, Unfinished), and one `SettingsCard` per `AppFeatures.Sections` entry, whose titles are the page's search list.
- **Repositories** draws the working set as the library's `DataTable`, a row per repository, and opens that repository's card in a detail row under it. `HasRowDetail` keeps the detail row to the one repository being edited.
- **GitHub accounts** is one `SettingsCard` of rows, one per account, each naming its login, whether the GitHub CLI uses it, and its repository count. Choosing a row opens that account's card under it, one at a time across the list.

Below the width that holds menu and page side by side, the screen shows one of them, by a container query on the frame's own width. `settings` is the menu alone as a grouped list, each group one rounded card of 52px rows with a chevron and the page's badge. `settings/<page>` is the page alone at full width, and its back link goes to that list. The screen tells the frame which address it is on (`PageChosen`), and the stylesheet decides the width.

The header's search slot holds the library's `SettingsSearch`, *Find a setting*. `SettingsPages.Find` keeps a page whose title, or one of whose declared card titles, holds the text, ignoring case. It never reads a field's label or what a page draws, so no page is rendered to search it.

While the search has text, the menu lists only matching pages, drops an empty group, and lists each matched card under its page as a link to `settings/<page>#card-<title>`. Following one opens the page. `backlogRevealSettingsCard` scrolls the card into view and lights its border in `--color-border-focus` for a moment, without the fade under reduced motion. A search that keeps nothing says `No setting matches "<text>".` in the menu's place, and Escape clears it. At phone width the field takes its own row above the list it filters and is not drawn on a page's address.

**Devices settings** belong to `Backlog.Modules.Sync.UI`, the Sync module's only UI. Its Devices page registers and pairs a device, counts down the pairing code, and forgets a device. It also holds the sync service address and drives the task and session sync loops through the Sync Client. `SyncSettingsRegistration.AddSyncSettings` registers it as a `SettingsSection` from `Backlog.SharedKernel`, and the desktop composition calls it.

**The footer's sync status** belongs to `Backlog.Modules.Sync.UI` too. `SyncStatus` draws the band's phrase — *Syncing…*, *Sync failed*, *Update to sync* or *Synced ↑n ↓n · time* — and the Sync activity window it opens: each loop's last cycle, *Sync now*, and what moved, newest first. It reads the loops, the activity log and the compatibility verdict from the Sync Client, and asks the footer's update window to open through `AppUpdateWindowRequests`. `SyncFooterRegistration.AddSyncFooter` registers it as a `ShellFooterItem` from `Backlog.SharedKernel`, and the desktop composition calls it. The footer draws every registered `ShellFooterItem` after the version control and before the save state, as `MainLayout` draws every `ShellOverlay`; an item that has nothing to say draws nothing. The shell reads the task loop only through `ITaskSyncCycles` in Sync's contracts, which Home reloads the Tasks pane and the Inbox on, and the Remote connector card reads `IRemoteConnector` there too, so `Backlog.Desktop.UI` references no Sync adapter.

Each group of the page is a card, and its headline says whether this device is paired. The section declares all seven card titles, both states' among them, for the settings search. The shell lists the page under Product areas and keeps it alive across moves to other pages. While the Sync feature is off, it is marked `Off`, with only the Features-page note.

### Context adapters

```meta
related: [".devbook/domain/sessions/dependencies.md", ".devbook/domain/sync/context.md", ".devbook/domain/notifications/context.md", ".devbook/domain/brain/context.md#brain-folder", ".devbook/domain/inbox/dependencies.md", ".devbook/domain/insights/dependencies.md", ".devbook/domain/dev-pc-management/dependencies.md"]
```

The types and files that carry the contexts below. Each context's `domain/` chapter keeps
what the rule means and links here for the name the code gives it.

#### Sessions adapters

```meta
related: [".devbook/domain/sessions/dependencies.md", ".devbook/domain/sessions/domain.md#session-grouping", ".devbook/domain/sessions/domain.md#presence", ".devbook/domain/sessions/domain.md#question-relay", ".devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md"]
```

- **One catalog.** `CompositeAgentSessionSource`, in `Backlog.Modules.Sessions`, answers `IAgentSessionSource` as one catalog over this machine's readers and the replicated source in `Backlog.Modules.Sync.Adapters`, so the Sessions pane and the dashboard read the same list.
- **The Claude desktop store.** `ClaudeDesktopSessionReader` reads `%APPDATA%\Claude\claude-code-sessions\<account>\<org>\local_*.json`, the first store this product reads from another application's `%APPDATA%`. It keeps only `cliSessionId`, `sessionId`, `isArchived`, `scheduledTaskId`, `lastActivityAt` and `title`, and never reads `scheduled-tasks.json` or `titleSource`.
- **Claude's folders.** herdr starts a session under a Claude account with that account's folder as `CLAUDE_CONFIG_DIR`, so its live marker and transcript land there, never under `~/.claude`. `HerdrClaudeFolders` answers `~/.claude` first, then each account's `configDir` from `accounts` in `<herdr app home>/backlog/agent-settings.json`, each folder once; the app home is `$HERDR_APP_HOME`, else `~/.config/herdr-app`. It keeps an account by the rules `agent-settings.js` in `plugins/backlog-herdr` keeps it by, and reads the file on every call. No file, an unreadable one or no accounts answers `~/.claude` alone. `LocalAgentSessionSource` asks for the folders once per reading and hands them to `ClaudeSessionReader` and `HerdrSessionReader`. `ClaudeSessionReader` reads them as one profile: one cap, one count, one row per session, the more recently written transcript speaking for a session filed under two folders.
- **herdr's agents.** `HerdrSessionReader` runs beside it in `LocalAgentSessionSource`. It reads `hc ls --json` for the live `claude-code` terminals and maps herdr's `working` to Working, `blocked` to Waiting and `idle` or `done` to Idle. It keys each by transcript id: `hc get` names the terminal's foreground process, and Claude Code's `sessions/<pid>.json` under one of Claude's folders names its session. Where several folders hold a marker for that process id, the newest speaks and the earlier folder wins a tie. The session is stamped `AgentSession.Herdr`, reads Running while working and Waiting while blocked, and keeps its own state while idle. Without `hc` it reads no agents and reports nothing unreadable; output that is not hc's JSON names `herdr` unreadable.
- **Grouping.** `AgentSessionGrouping` in `Backlog.Modules.Sessions.Contracts` carves the rows. `AgentsFirst` builds the leading section, key `agents`, and `ScheduledApart` the trailing one, key `scheduled`.
- **Presence.** The context reads it through `IPresence`: `IsAway`, `LastInputAt` and `LastPromptAt(sessionId)`. The Windows desktop head answers from `GetLastInputInfo`, sampled when asked, and from the session-switch events Windows raises on lock and unlock. The last prompt per session comes from the `UserPromptSubmit` events the hook telemetry endpoint receives, kept in memory and forgotten on `SessionEnd` or a restart.
- **The hook script.** The desktop app ships `ask-backlog.mjs` and writes it to `hooks\ask-backlog.mjs` under its app data folder on every start; the MCP listener also serves it at `GET /hooks/ask-backlog.mjs`. Its first argument names the hook: `pre` and `post` for `AskUserQuestion`, `stop`, `prompt` for `UserPromptSubmit`, `end` for `SessionEnd`. `pre` registers the dialog's questions through `ask` and returns at once with no output, so the dialog always opens; it never polls `get_answer`. It keeps the ids it was given in a file per session beside it, which `post`, `prompt` and `end` close from.
- **The hook registration.** Each hook runs `node "<path>/hooks/ask-backlog.mjs" <mode>`, where the path is the app data folder of the build that registered it. `PreToolUse` on `AskUserQuestion` runs `pre`, and `PostToolUse` runs `post`; these, `Stop`, `UserPromptSubmit` and `SessionEnd` all time out at 10 seconds. `ClaudeQuestionHooks`, in `Backlog.Channel.Mcp`, merges them into the `settings.json` of each Claude folder that Settings › MCP server registers, and takes all five out again on Unregister, leaving every other hook. An entry that runs another build's script is replaced, so one Backlog answers each question.
- **The relay.** The MCP channel reaches the Question Relay through `IQuestionRelay` in `Backlog.Modules.Sessions.Contracts`.
- **The machines.** `SessionMachineRegistry`, in `Backlog.Modules.Sessions/FileSystem/`, answers `IMachineRegistry`. It lists this device, then reads `IAgentSessionSource` back to a horizon for the other machines the records name. `AddMachineRegistry()` registers it.

#### Sync and Notifications adapters

```meta
related: [".devbook/domain/sync/context.md", ".devbook/domain/sync/domain.md#pairing-code", ".devbook/domain/sync/domain.md#synccursor", ".devbook/domain/notifications/context.md", ".devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md"]
```

- **The switch.** Sync's feature key is `SyncFeatures.Sync` in `Backlog.Modules.Sync.Contracts`. The settings screen lists it from the catalog in `AppFeatures.cs`, and a person's choice is kept in `features.json`.
- **The pairing code.** `PairingCodeFormat`, in `Backlog.Modules.Sync.Contracts`, holds the alphabet and the `XXXX-XXXX` spelling.
- **The cursor.** `HmacSyncCursorCodec`, in `Backlog.Sync.Api/Security`, checks a cursor's signature and owner before it produces a `SyncCursor`.
- **The published language.** The documents each context exchanges through Sync are types in `Backlog.Modules.Sync.Contracts`:

| Context | Contract types |
| --- | --- |
| Work | `TaskChange`, `TaskPayload`, `PushTasksRequest` |
| Sessions | `SessionRecord`, `SessionRecordEntry` |
| Devbook, remarks | `AnnotationChange`, `AnnotationPayload` |
| Devbook, subject state | `DevbookSubjectChange`, `DevbookSubjectPayload` |
| Notifications | `NotificationChange` with its `NotificationPushPreview`, `RegisterPushInstallationRequest` |
| Events | `KnowledgeEventChange`, kinds `knowledge-event` and `event-series` |

A module never references another module, so each subject context reaches the Notifications abstractions through an adapter, which calls `CloseForSubjectAsync` where it notices the end:

| Context | Adapter | Notices the end in |
| --- | --- | --- |
| Sessions | `Backlog.Modules.Sessions`, `Subjects/` | the session reading, `finish_run`, and a look every five minutes at the runs an open validation question is about |
| Sessions (pull requests) | `Backlog.Desktop.UI` | the session card's pull request reading |
| Tasks | `Backlog.Modules.Work`, `Tasks/Storage/` | the task store, which the sync merge also writes through |
| Devbook | `Backlog.Modules.Devbook`, `Remarks/` | a decorator over the remark store |
| Sync | `Backlog.Modules.Sync.Adapters` | the answer to the pairing question, and the code's expiry |

- **Answer handlers.** Sessions registers `SessionValidationAnswers`, which records the decision on the run file; Sync registers `PairingAnswers`.
- **The owner's screens.** The notification centre and the Settings › Notifications test page read and answer through `NotificationScreen`: `ListNotifications`, `AnswerNotification`, which accepts an answer as a reply from this device, `AcknowledgeNotification`, and `INotificationChangeNotice`, whose `Changed` drives the test page. The centre draws the picked notification as its own `NotificationCard`, its Markdown body through `MarkdownView` and Mermaid through `DiagramView`. Windows app notifications are raised through the Windows App SDK.

#### Brain, Inbox, Insights and Dev PC adapters

```meta
related: [".devbook/domain/brain/context.md#brain-folder", ".devbook/domain/inbox/dependencies.md", ".devbook/domain/inbox/domain.md#itemtriaged", ".devbook/domain/insights/dependencies.md", ".devbook/domain/dev-pc-management/dependencies.md", ".devbook/domain/work/domain.md#device"]
```

- **The Brain folder setting.** `BrainSettingsStore`, in `Backlog.Modules.Brain`'s `FileSystem/`, keeps the path in `brain.settings.json`, a file of its own beside the workspace's `settings.json` in the app's per-user folder, and never as a key of `settings.json`.
- **The Inbox's routes.** `IInboxBacklogTarget` and `IInboxBrainTarget` are declared in `Backlog.Modules.Inbox.Contracts`; neither is an async event. The Tasks route carries `InboxRouteRequestDto` and the To Brain route `InboxBrainNoteRequestDto`. `InboxBrainTarget`, the To Brain routing in `Backlog.Modules.Brain`, sends the Brain's `WriteNote` use case, the one the Devbook pane's Capture sends, over the `IBrainNoteWriter` in the module's `FileSystem/` and tries the write three times. The route runs in no unit of work, and saves the item as routed once the note is written. Work's tags in use reach the Inbox through `IBacklogTagSource`, over the `ListTasks` handler; `InboxBacklogTagSource` in `Backlog.Modules.Inbox/FileSystem/` answers it.
- **Insights' sources.** Each port in `Backlog.Modules.Insights.Contracts` is answered by an adapter in `Backlog.Modules.Insights`'s `FileSystem/` and `GitHub/` folders:

| Port | Adapter | Over |
| --- | --- | --- |
| `IAssistantSessionSource` | `AgentSessionAssistantSessionSource` | Sessions' `IAgentSessionSource` |
| `IAssistantActivitySource` | `AgentActivityAssistantActivitySource` | Sessions' `IAgentActivitySource` |
| `IHoursWorkedSource` | `AgentActivityHoursWorkedSource` | Sessions' agent-activity source |
| `IPlanProgressSource` | `RoadmapPlanProgressSource` | Work's plans |
| `IDriftSources` | `SyncVerdictDriftUnitSource` | Devbook's sync verdicts |
| `IRepositoryDirectory` | `SettingsRepositoryDirectory` | the registered repositories |

- **The device identity.** The shared kernel's `IDeviceIdentitySource` (`Backlog.SharedKernel/DeviceIdentity.cs`) answers the installation identity a Machine, an Environment and a sync Device are built over.
- **Dev PC's own ground.** `Backlog.Modules.DevPc` references only its contracts and the shared kernel; `DevPcAdapterTests` holds it there. The host passes `DevToolService` the catalog's path and a `PcFolder`, whose key names the folder of this PC's choices and last run. The desktop head fills the key from the Sessions Machine's device identity.
- **The tools pane's settings file.** `ToolsViewPreferences` keeps the pane's tab and host filter, as `pane.tab` and `pane.hostFilter`, in `%LOCALAPPDATA%\DevPCs\settings.json`. A debug build uses `DevPCs.Debug`. A file it cannot read is never rewritten.

### UI Components

```meta
related: [".devbook/arc42/11-risks-and-technical-debt.md#technical-debt", ".devbook/design/README.md#living-reference-the-ui-storybook", ".devbook/arc42/adr/guidelines/0010-frontend.md"]
```

`Backlog.UI.Components` (`src/Core/Backlog.UI.Components`) is the shared control library every
screen renders through, on the desktop and, through `Backlog.Mobile.UI`, on the phone. It holds
the controls, the design tokens in `wwwroot/components.css`, and the pointer and scroll scripts in
`wwwroot/components.js`. The module UIs and the shell are its hosts: they place its controls and
hand them data, and own no control of their own. A part named for one context, such as the phone's
capture sheet, is built from these controls and sits in that context's `.UI`
([ADR 0085 §5](adr/0085-solution-structure-modules-use-case-files-and-contracts.md#5-a-modules-projects)).
The storybook renders every control in isolation, and is the review surface each map below names.
The rules the controls follow are the design guidelines'; where a control falls short of one, a
debt record says so (`tdr/`, records 0005–0023).

#### Interaction

```meta
related: [".devbook/design/interaction-guidelines.md#materialization"]
```

Where the interaction rules (`design/interaction-guidelines.md`) live in code.

| Rule area | Where it lives | Review surface |
|---|---|---|
| Auto-save, debounce, indicator | `SaveIndicator` in the shared library; `TasksDesktopState` in the desktop app | Storybook → *Feedback* → **SaveIndicator**; *Entry edit* |
| Toasts and feedback | `Toast`, `ToastHost`, `Alert`, `EmptyState`, `Spinner` | Storybook → *Feedback* |
| Inline confirmation | `CopyButton` in the shared library | Storybook → *Buttons* → **CopyButton** |
| Focus and selection | Every interactive component declares its own `:focus-visible` outline at `border-width-2` with a 2 px offset | Storybook → every page |
| Empty / loading / error states | `EmptyState`, `Spinner`, `Alert` | Storybook → *Feedback* |
| Popover button | `PopoverButton` in `Backlog.UI.Components/Overlays` | Storybook → *Overlays* → **PopoverButton** |
| Press feedback, busy actions, scoped loading | `src/Core/Backlog.UI.Components`: `AppButton`, `TaskAction`, `ConfirmDialog` and more, below | Storybook → *Buttons*, *Overlays*, *Feedback* → **A region refreshing in place**, *File view* |
| Drag-and-drop reordering (items) | The **shared library**, in two halves: `taskListDrag` and `TaskListView.razor` | Storybook → *Task list*, *Prompt tasks* and *Roadmap*, listed below; the Calendar in the desktop web harness |

- **Auto-save, debounce, indicator:** *Entry edit* shows a debounced text save
  while typing, an immediate save on a task toggle, and nothing while idle.
- **Inline confirmation:** the line is a `role="status"` line beside the button.
  The glyph cross-fades into a check for the same few seconds, at
  `transition-base`/`ease-out`, the same pairing and recorded deviation from
  `ease-bounce` as the saved-confirmation flash.
- **Popover button:** a transparent full-screen backdrop, drawn only while the
  panel is open as `ContextMenu` does it, catches the outside click, so no
  document listener outlives the panel. It covers the trigger too, which is how
  a second press closes it.
- **Press feedback, busy actions, scoped loading:**
  - `AppButton`'s `Busy` keeps the button focusable through `aria-disabled`.
    `TaskAction` has `Busy` and `Blocked`, and `ConfirmDialog` is busy until its
    act lands.
  - The rest are `Modal.CloseDisabled`, `FileView.Refreshing`, `Spinner` and
    `Skeleton`. The generic `:active` and `[aria-busy]` rules sit in
    `components.css`.
  - Hosts copy the dashboard's pattern: each part loads on its own, and a
    refresh keeps its figures under the frame's busy mark.
- **Drag-and-drop reordering (items):**
  - `taskListDrag` in `Backlog.UI.Components/wwwroot/components.js` carries the
    pointer gesture and the edge autoscroll. `TaskListView.razor` carries the
    grip, the drop preview, the keyboard move and the announcement.
    `RoadmapTimeline` runs the same gesture against a time axis.
  - The edge autoscroll is one frame loop for every pointer drag. The Board's
    card drag and the Calendar's drag (a chip, a shelf plan) hand themselves to
    it, the Calendar through `window.backlogDragAutoscroll`.
  - The module screens are hosts, not owners: `TasksPane.razor` passes
    `Reorderable`/`OnReorder` and applies the move it is handed.
  - The review surfaces are:
    - *Task list* → **Reordering, by pointer and by key**;
    - *Prompt tasks*, for the link gesture the same pointer machinery drives;
    - *Roadmap* → **Moving a bar, and moving it without a mouse**;
    - the Calendar in the desktop web harness, for a drag to a day scrolled out
      of view. Its grid is the Calendar module's, so it has no story (local
      [ADR 0099](adr/0099-the-calendar-reads-layers-on-its-own-grid.md) §1).

#### Content editing

```meta
related: [".devbook/design/content-editing.md#materialization"]
```

Where the editing model (`design/content-editing.md`) lives in code. The body and the escape
hatch rows are the Backlog pane's, which hosts these controls in `Backlog.Modules.Work.UI`.

| Piece | Where | Review surface |
|---|---|---|
| Parser | `MarkdownPreview` (`src/Core/Backlog.SharedKernel/Markdown/MarkdownPreview.cs`) | Storybook → *Markdown* → **Blocks the parser produces**, which lists what the source in the first story parsed to |
| Read view | `MarkdownView` | Storybook → *Markdown*; *Markdown document* |
| Live block editing | `MarkdownLiveEditor` over `MarkdownSourceBlocks` and `MarkdownLiveState`; no product screen adopts it | Storybook → *Markdown* → *Live editing* |
| Document surface | `FileView`: a file's header and its body, the body scrolling under a fixed header | Storybook → *File view*; *Markdown document* → **Reading a knowledge chapter** for a chapter's records in the body |
| What a file says it is for | A file opening with YAML frontmatter can state it above the body instead of through it | Storybook → *File content* → **What the file says it is for** |
| Comparison surface | `MarkdownCompare` and `MarkdownCompareView`, aligned by heading and never by line | Storybook → *Section comparison*, and *File view* → **Two versions, aligned by the pane** |
| Chapter remarks | `MarkdownView` comments, anchored to a block index, drawn inline or in a margin column. In the margin a block's row never grows to fit its remarks: they run on down the column, the next block's remarks start below them, a chapter insert moves below them, and only the end of the chapter grows; without the margin script, or below the narrow breakpoint, rows stack as before. An orphaned remark or proposal stands beside its remembered block, marked approximate, and a remark is counted there; hovering or focusing a remark highlights its block, and the reverse. A document a host draws in its own shape takes new remarks through `MarkdownRemarkScope`, with a `MarkdownRemarkPassage` around each block of the file | Storybook → *Markdown document* → **The same comments, in the margin**; **A crowded margin**; **Remarks on a document the host draws** |
| Code blocks | `CodeView` — line numbers, copy button, per-language highlighting on the tokens in `color-scheme.md#syntax-highlighting-tokens` | Storybook → *Code* |
| Metadata sigils | `MetadataBadge`, `StatusBadge`, `PriorityBadge`, `TagChip` | Storybook → *Badges* |
| Task lists | `MarkdownView` checkbox, toggling straight back into the source | Storybook → *Entry edit* → **A checkbox writes back to the source** |
| Scheduling and dependency tokens | Read and written by `EntryTextParser`; `TaskAction` is the shape a control over one takes | Storybook → *Inputs* → **A date, a time and a repeat**, **TaskAction — set it, see it, clear it** |
| Entry list and detail pane | `SplitPane` over a `TaskListView` of entries and one open entry | Storybook → *Task list*; *Layout* → **SplitPane**, **SplitPane, anchored to the end** |
| The body | One `MarkdownEditor` over the prose and the `##` chapters together | Backlog pane → the open entry's body |
| Raw-Markdown escape hatch | The whole entry's canonical text in a mono `TextArea`, with the live "reads as" hint under it | Backlog pane → Ctrl+Shift+M |

- **Read view:** *Markdown* covers every block and inline. *Markdown document*
  covers a section with copy, remarks and a way into the editor.
- **Live block editing:** `MarkdownSourceBlocks` cuts the body into verbatim
  segments along `MdBlock.Source` and splices an edited one back with `Replace`.
  Every block is rendered except the one holding the caret, which opens as its
  own source; lines no block claims show as a labelled raw passthrough. Undo and
  redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y and the Edit menu) cover the whole
  document, not the open block. Where one step ends is in
  [Undo and History](../design/interaction-guidelines.md#undo-and-history). The
  newest 500 steps are kept until the host sets a new document.
- **Document surface:** the header also carries what a reader does to the file
  (copy, edit, compare). It carries the file's own `meta` record too, with the
  status beside the name, where it stays while the body moves
  (`design/content-editing.md#knowledge-metadata-blocks`). A Markdown body is read whole: each chapter's
  `meta` status beside its heading, each diagram where its fence is, a copy
  button per chapter, and remarks in the margin.
- **What a file says it is for:** the block shows the description as prose,
  `applyTo` and `tools` as badges, and every other key as a label and a value.
  A view must not hide what it does not show. It is asked for, never
  assumed, and leaves the read view when shown. `---` parses as a divider, so
  frontmatter otherwise reads as two rules around a run-together paragraph. A
  buffer being edited keeps the block verbatim, since a save without those lines
  would drop them.
- **Comparison surface:** `MarkdownCompare` is a pure function over two texts.
  `Bare` gives up its frame so `FileView` can show it without a second header or
  scroll region.
- **Entry list and detail pane:** the `SplitPane` is anchored to the end, so the
  open entry is the fixed half and the list flexes. The open entry holds:
  - its own row (the title as a field);
  - its body (one `MarkdownEditor` over the whole text with no label above it);
  - the `TaskAction` rows;
  - the selectors;
  - the raw hatch.
- **The body:** a step is a `##` chapter written in the body as text. A person edits it there as text;
  `[x]` in its heading or `!done` on its line ticks it. There is no step list and no Steps / Markdown switch. A
  `view:` token is kept and not read (`design/content-editing.md#scheduling-and-dependency-tokens`).


#### Type, spacing and layout tokens

```meta
related: [".devbook/design/typography-and-layout.md#materialization"]
```

Which of the scales in `design/typography-and-layout.md` the stylesheet declares.

Declared in `src/Core/Backlog.UI.Components/wwwroot/components.css`; shown in the
storybook's *Foundations* page, which measures each token in the live document
rather than transcribing it.

| Scale | Materialized | Not yet declared in code |
|---|---|---|
| Font families | all three | — |
| Font sizes | `xs`–`4xl` | `5xl` |
| Line heights | `tight`, `normal` | `none`, `relaxed` |
| Weights, letter spacing | weights `normal`–`bold`; letter spacing `widest` | weight `light`; the other letter-spacing steps |
| Spacing | `xs`–`xl` | `0`, `2xl`, `3xl`, `4xl` |
| Border radius | `none`, `sm`, `md`, `lg`, `full` | `xl` |
| Border width | all three | — |
| Shadows | `sm`, `md`, `lg` | `none`, `xl`, `inner` |
| Motion | `fast`, `base`, `slow` (duration and easing bundled into one token each) | `instant`, `page`; easing is not separately tokenized |
| Z-index | — | the whole scale |
| Icon sizes | — | the whole scale |

- A scale being **partly** declared is not a violation — the rule is that no size
  outside the scale may be introduced. A component needing `font-size-5xl` adds
  the token from the table above; it MUST NOT invent a value.
- **Fonts are declared but not loaded:** [TDR 0018](tdr/0018-the-fonts-are-declared-but-not-loaded.md).
- **Shadow values in code are the dark-reduced ones.** `shadow-md` is declared at
  `0.07` and `shadow-lg` at `0.11`. The table above lists the raw values, and the
  stylesheet already applies the ~30% dark-mode reduction. `shadow-sm` is
  declared unreduced, because it is subtle enough that the reduction would not
  show.
- One layout token exists in code that is not a design-system token:
  `--pane-min-width` (22 rem), how little room a pane resizer must leave the
  content beside it. It is a component measurement, named for the split rather
  than for what a host puts in it.

#### Accessibility semantics

```meta
related: [".devbook/design/accessibility.md#materialization"]
```

How the controls carry the accessibility rules (`design/accessibility.md`).

The storybook is the review surface. Every component renders there in isolation
with the semantics it ships with. Roles, labels, focus order and focus
visibility can therefore be checked one component at a time.

What holds today:

| Rule | Materialized as |
|---|---|
| Names & roles | Composite widgets declare their roles. |
| Live regions | Each transient status has its live region. |
| Focus visibility | Every interactive component sets its own `:focus-visible` outline. |
| Non-native focus targets | Scrollable regions that take focus say so and show it (`FileView` body, `CodeView` body) |
| Reduced motion | Honored per component. |
| Not by colour alone | Each state carries more than colour. |

**Names & roles** by widget:

- `role="tree"`/`treeitem` (TreeView)
- `role="tablist"`/`tab` (Tabs)
- `role="menu"`/`menuitem` (MenuList)
- `role="switch"` (Toggle, because a checkbox role would announce the wrong
  control)
- `role="separator"` (SplitPane resizer)
- `role="search"` (SearchBox)
- `role="region"` with a label (FileView, CodeView, GraphView)

**Live regions** by component:

- `SaveIndicator` is `role="status"` + `aria-live="polite"`. `ToastHost` is one
  polite live region for the page, with warnings and errors raised to
  `role="alert"` inside it.
- `CodeView`'s copy result is a `role="status"` line rather than a changed
  button label. `CopyButton` draws it as a glyph as well, because a task row and
  the task panel hide the line and keep only its announcement.
- `TaskListView` and `RoadmapTimeline` each carry one for reorder, per
  `design/accessibility.md#reorder-announcements`.

**Reduced motion** by component:

- The fold chevron and toggle drop their transitions.
- The spinner stops turning and becomes an opacity-only pulse.
- The skeleton stops altogether rather than substituting one.
- Graph cards keep colour transitions only.
- The copy confirmation keeps its cross-fade but stops scaling.

**Not by colour alone:** save state carries text, not just a dot, and badges
carry their label. The inert-link style is a dotted underline as well as a
colour. An address in a task title, which a pointer follows though it is no
anchor, wears the link colour, the same dotted underline and a pointer cursor.
It keeps them on a finished task, whose title colour it takes.

- **Both app channels are web-rendered.** The desktop and the Android head each
  host Razor components in a WebView (the phone's from `Backlog.Mobile.UI` over
  the shared library). Every accessibility rule therefore applies as written. MAUI's
  `SemanticProperties` govern only a popped-out window's two caption toggles,
  which are native (`design/component-libraries.md`). The IDE webviews have no
  implementation to check.

#### Colour tokens

```meta
related: [".devbook/design/color-scheme.md#materialization"]
```

Where the palette in `design/color-scheme.md` is declared, and what checks it.

| Aspect | Where |
|---|---|
| Declaration | `src/Core/Backlog.UI.Components/wwwroot/components.css`, `:root`, the only place these values exist in code. |
| Review surface | Storybook → *Foundations* → **Colour** |

The desktop's `app.css` links that declaration and adds app-specific values
only.

The Foundations page does not transcribe `design/color-scheme.md`. It reads the tokens out of
the live document, computes each ratio, and scores it against the thresholds in
[Contrast Rules](../design/color-scheme.md#contrast-rules-wcag-aa-minimum). A value edited in
`components.css` and not there therefore shows up as a mismatch rather than
passing unnoticed. The measured pairs in
[Surface and Border Deviation](../design/color-scheme.md#surface-and-border-deviation) come from the same
page, so the evidence the customization guide asks of an override is generated
rather than asserted.

`DesignTokenTests.Every_colour_the_library_declares_matches_the_value_in_dotdesign`
closes the same loop at build time. It fails when:

- a value in `design/color-scheme.md` and a value in `components.css` disagree;
- that file's own tables disagree with each other;
- the stylesheet declares a colour that file does not name.

The deviation chapter is excluded from that comparison, because its second column
is deliberately a value the product does not use.

Materialized: every palette token, every code-theme token, and every band
identity token. Each band reuses a value the palette or the code theme already
carries.

## Mobile App

```meta
related: [".devbook/arc42/06-runtime-view.md#mobile-capture-and-sync", ".devbook/arc42/06-runtime-view.md#talk-note-upload", ".devbook/arc42/06-runtime-view.md#mobile-my-day-and-task-push", ".devbook/arc42/06-runtime-view.md#sync-item-lifecycle", ".devbook/arc42/06-runtime-view.md#mobile-note-sync", ".devbook/arc42/adr/0088-what-rides-the-task-feed.md", ".devbook/domain/capture/features.md#mobile-capture", ".devbook/arc42/07-deployment-view.md#installation-and-updates-mobile", ".devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md", ".devbook/domain/notifications/features.md#answering-from-another-device", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/arc42/06-runtime-view.md#talk-note-attach", ".devbook/arc42/06-runtime-view.md#meeting-recording", ".devbook/arc42/adr/0101-events-its-own-context-and-its-map.md", ".devbook/domain/events/features.md#attach-a-talk-note", ".devbook/domain/work/features.goals.md#goals-on-the-phone"]
```

The mobile app is an Android-first, offline-first capture app serving Capture, Inbox and lightweight Tasks. It owns mobile UI, push plumbing and sync transport, not domain lifecycle rules.

![Component Diagram — Mobile App](c4:components-mobile)

```mermaid
graph TB
  subgraph "UI (.NET MAUI / Blazor Hybrid, Backlog.Mobile.UI)"
    Shell["Shell\n(sync status, pairing gate)"]
    Version["Version control\n(update bottom sheet)"]
    InboxTab["Inbox tab\n(journal field, five kind chips,\ntray, today's stream)"]
    Redirect["JournalRedirect\n(/journal addresses to the Inbox)"]
    CaptureSheet["Capture sheet\n(Inbox, Note or Today)"]
    NoteTab["Note editor\n(type switch, NewEntrySave,\n/notes/new, /notes/{id})"]
    TasksTab["Today tab\n(one open list, quick add, tick, open)"]
    NotificationsTab["Notifications tab\n(icon-only; list, detail, pager, answer)"]
    StandupTab["Stand-up tab\n(goals, finished, planned, impediments)"]
    EventsTab["Events tab\n(upcoming list, detail, attach a note)"]
  end

  subgraph "Device store (SQLite)"
    Outbox["Outbox\n(capture, note, task, notification-reply,\nimpediment-edit, event-attachment-request, talk-note)"]
    InboxCache["Last pulled inbox"]
    TaskView["task_view\n(fold of the task feed)"]
    NoteView["note_view\n(fold of note documents)"]
    GoalsView["goals_view\n(goal, impediment, stand-up documents)"]
    EventView["event_view\n(fold of the knowledgeEvents feed)"]
  end

  Files["talk-notes/outbox\n(attachment upload queue)"]

  subgraph "Platform (Backlog.Mobile)"
    Picker["Attachment picker\n(camera, pictures, files)"]
    Speech["Speech transcriber\n(on-device)"]
    Share["Share target"]
    Shortcut["Launcher shortcut (Capture)"]
    Creds["Android Keystore\n(device key)"]
    Installer["APK installer\n(PackageInstaller)"]
  end

  API["Sync API\n(REST, device JWT)"]
  Releases["GitHub Releases\n(update channel)"]

  Shell --> Version
  Version -->|"list releases"| Releases
  Version -->|"on the person's tap"| Installer
  Installer -->|"download APK"| Releases
  Shell --> InboxTab
  Shell --> TasksTab
  InboxTab --> Outbox
  InboxTab --> InboxCache
  InboxTab --> NoteView
  InboxTab --> NoteTab
  NoteTab --> NoteView
  NoteTab --> Outbox
  NoteTab --> Files
  NoteTab --> Picker
  NoteTab --> Speech
  InboxTab --> Speech
  Share -->|captured on arrival| Shell
  Shell -->|shared capture| Outbox
  Shortcut -->|"open capture sheet, once"| Shell
  Shell --> CaptureSheet
  TasksTab --> TaskView
  TasksTab --> Outbox
  Shell --> NotificationsTab
  NotificationsTab --> Outbox
  NotificationsTab --> Speech
  Shell --> StandupTab
  StandupTab --> GoalsView
  StandupTab --> TaskView
  StandupTab -->|"impediment edit"| Outbox
  Shell --> Redirect
  Redirect --> InboxTab
  Shell --> EventsTab
  EventsTab --> EventView
  EventsTab --> NoteView
  EventsTab -->|"attachment request"| Outbox
  NoteTab --> EventView
  Files -->|"PUT /api/sync/attachments/{id}"| API
  Outbox -->|"POST /api/sync/inbox, /api/sync/tasks"| API
  API -->|"GET /api/sync/inbox"| InboxCache
  API -->|"GET /api/sync/tasks (task feed)"| TaskView
  API -->|"GET /api/sync/tasks (note documents)"| NoteView
  API -->|"GET /api/sync/tasks (goal documents)"| GoalsView
  API -->|"GET /api/sync/knowledge-events"| EventView
  Creds -.->|"signs the token request"| API
```

The shell (`MainLayout`) is an app bar, the page, and bottom tabs. The app bar holds the version control, the sync line and the settings cog. The tabs are withheld until the device is paired.

The **version control** (`AppUpdateControl`) is the app bar's title. It names the app and running version and opens the update bottom sheet, the phone's counterpart of the desktop footer's version control. The sheet offers Check, then Install update once a newer APK is found; a quiet check after launch only puts a dot on the control.

The sheet talks to `IAppUpdateService`, shared with the desktop in `Backlog.UI.Components/AppUpdate`. The Android head registers `ApkAppUpdateService` (`Backlog.Mobile.UI/AppUpdate`), which checks GitHub Releases and installs through `AndroidApkInstaller` (`Backlog.Mobile/Services`); `.devbook/arc42/07-deployment-view.md#installation-and-updates-mobile` describes the path.

The tabs are:

- **Inbox:** today's journal field heads the tab. It writes a stamped line into today's journal note in `note_view`, and its expand control opens the note editor on the words typed. Below it, five chips (All, Journal, Captures, Notes, Meetings) filter today's stream of journal lines, the phone's own captures and the notes and meetings that changed today, newest first. A capture is marked waiting in the outbox or sent. Earlier days' captures the desktop has not decided fold into a tray on All, and a tap presses Captures ([Notes on the phone](../domain/inbox/requirements.md#notes-on-the-phone)). Android Back with a sheet or dialog open closes it before it walks the history. Triage stays on the desktop ([Triage stays on the desktop](../domain/inbox/requirements.md#triage-stays-on-the-desktop)).
- **Notifications:** shown after Inbox once the phone holds a notification, as an icon-only tab: the bell shows, and the word is its hidden name. It shows the notifications the paired desktops published, as a list, a detail and a swipe pager. A question is answered there, each answer box dictatable through the speech transcriber. The reply leaves through the outbox as `notification-reply`.
- **Note editor** (`/notes/new`, `/notes/{id}`) is no tab; an Inbox row or the journal field's expand control opens it. A type switch says what the words become: Journal, Capture, Note or Meeting, each with its own tools, and only Meeting offers Record. `NewEntrySave` writes a Journal line or a capture in one act. A note or meeting has a title, a dictated Markdown body, and attached pictures and files. It saves a second after typing stops and is sent as outbox kind `note`. The type locks once the item exists. A read-only **Attached to** line names the events that list the note, beside the standing of any request still on the phone. `/notes` has no list of its own: it opens the Inbox on the Notes chip.
- **Stand-up:** shown once a desktop has sent the stand-up. It reads the goals, finished and planned work, and impediments from `goals_view` and `task_view` by the desktop's rules ([Goals on the phone](../domain/work/features.goals.md#goals-on-the-phone)). Its one write is an impediment edit, sent as outbox kind `impediment-edit`.
- **Events:** shown once the phone holds a knowledge event. It lists the events in `event_view` and opens a detail ([Events on the phone](../domain/events/requirements.md#events-on-the-phone)). The detail lists the phone's notes and meetings not yet on the event, and **Attach** sends one as outbox kind `event-attachment-request`. A Talk note the phone holds opens from it, and a Brain note shows its title only (local ADR 0101).
- **Today:** My Day from `task_view` as one open list, timed tasks by start and then the untimed, with a quick-add field whose words may name a time. The phone's task writes are what [My Day](../domain/work/requirements.task.md#my-day) states.

`JournalRedirect` keeps the old Journal tab's addresses working: `/journal` and `/journal/{day}` open the Inbox, and `journal?compose=true` opens it with the journal field focused.

The **Capture sheet** (`/capture`, opened from Focus or the launcher shortcut) is a sheet over the screen it was opened from, not a tab. It sends one thought to the Inbox as a capture, creates it as a note through the note view, or adds it to today through `task_view`. It offers dictation and a photo.

The Android launcher shortcut **Capture** opens the sheet too, at `capture?from=inbox`. The head publishes a dynamic shortcut, and `MainActivity` raises the buffered, consume-once `CaptureOpenRequests`, which the shell follows as it follows a notification tap (local ADR 0039). A restored activity raises nothing.

The local SQLite file holds no canonical task data. It holds:

- the outbox;
- `inbox_cache`, the last inbox pulled;
- `task_view`, a fold of the owner's task feed;
- `note_view`, a fold of the `note` documents on the same feed, notes and meetings both, with its own cursor;
- `goals_view`, a fold of the goal, impediment and stand-up documents on the same feed;
- `event_view`, a fold of the `knowledgeEvents` feed, with its cursor in `event_cursor`.

`SqliteDeviceStore` keeps the outbox and the inbox cache. Each view is a `<prefix>_view` table and a `<prefix>_cursor`, kept by one generic `SqliteViewStore<TRow>` that a store gives its table prefix and row mapping. The views hold tasks, notes, goals, notifications and events. The tables are created additively and never migrated, so the names and columns a mapping declares are the layout every phone already has. The phone needs only a durable queue and a cache, so it keeps a schema of its own rather than sharing the desktop's adapter.

Everything the phone sends leaves through the outbox, oldest first, with backoff and a park after five attempts. The entry's kind (`capture`, `capture-edit`, `capture-withdraw`, `note`, `task`, `notification-reply`, `impediment-edit` or `event-attachment-request`) decides how it is sent; `talk-note` only drains an entry an earlier build left queued.

A note's files, and a leftover talk note's, wait in `talk-notes/outbox/`, the attachment upload queue. Each file is uploaded before the document that names it and checkpointed into the entry, so a retry never sends one twice. A note document then goes to `POST /api/sync/tasks`, a leftover talk note's capture to `POST /api/sync/inbox`. An attachment request takes the task route too, as `.devbook/arc42/06-runtime-view.md#talk-note-attach` shows. See `.devbook/arc42/06-runtime-view.md#mobile-note-sync`, `.devbook/arc42/06-runtime-view.md#talk-note-upload`, `.devbook/arc42/06-runtime-view.md#mobile-my-day-and-task-push` and `.devbook/arc42/adr/0088-what-rides-the-task-feed.md`.

The speech transcriber is the phone's own recogniser, and Backlog sends no dictation
audio anywhere (local ADR 0095 §3).

The phone reaches the cloud only through the sync API. No device store goes
through a file-sync product (`.devbook/arc42/02-constraints.md#technical-constraints`).

## IDE Extensions

```meta
related: [".devbook/arc42/06-runtime-view.md#ide-context-aware-capture", ".devbook/arc42/06-runtime-view.md#copilot-app-session-capture", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/tech/ide.md#vs-code-extension-api"]
```

![Component Diagram — herdr Plugin](c4:components-herdr)

```mermaid
graph LR
  subgraph "VS Code extension (Backlog.Ide.VsCode)"
    Tree["backlogInbox\n(explorer tree view)"]
    Refresh["backlog.refreshInbox"]
    Capture["backlog.capture\n(selection to title)"]
    Pair["backlog.pair / backlog.unpair"]
    Client["sync-client\n(token cache)"]
    Secrets[("SecretStorage\ndevice id + credential")]
  end

  subgraph "Agent sessions"
    Claude["Claude Code"]
    Copilot["GitHub Copilot"]
  end

  Sync["Sync service\n(/api/sync at backlog.cloudUrl)"]
  Mcp["MCP server in the desktop app\n(Backlog.Infrastructure.Mcp)"]

  Refresh --> Tree
  Tree --> Client
  Capture --> Client
  Pair --> Client
  Client <-->|"credential"| Secrets
  Client -->|"POST /devices/pair (code)"| Sync
  Client -->|"POST /devices/token (credential)"| Sync
  Client -->|"GET, POST /inbox (Bearer)"| Sync
  Claude -->|"Streamable HTTP, loopback"| Mcp
  Copilot -->|"Streamable HTTP, loopback"| Mcp
```

The VS Code extension talks to the sync service; Claude Code and GitHub Copilot sessions talk to the desktop app through its MCP server. Domain lifecycle rules stay with the owning domains.

The VS Code extension, `Backlog.Ide.VsCode`, serves the Inbox (capture intake). It adds one explorer tree view, `backlogInbox`, and four commands:

- `backlog.refreshInbox` reloads the tree from `GET /api/sync/inbox`.
- `backlog.capture` sends the editor selection as a title to `POST /api/sync/inbox` with the source `vscode`.
- `backlog.pair` redeems a pairing code from the desktop's Devices settings at `POST /api/sync/devices/pair`.
- `backlog.unpair` forgets the pairing.

The extension reads the service's base URL from `backlog.cloudUrl`. Local ADR 0087 §7 fixes the shape of both inbox calls. Local ADR 0087 is why it goes to the sync service rather than the desktop's files: only the service can serve an editor on a second machine.

The inbox routes require a paired device, so the extension joins the desktop's owner as a second device (local ADR 0087 §11). It redeems a code rather than registering, because a registration mints a new owner with an empty inbox. The device id and credential go into `SecretStorage`. `src/sync-client.ts` trades the credential for a short-lived token at `POST /api/sync/devices/token`, reuses it until two minutes before expiry, and sends it as `Authorization: Bearer` on both inbox calls. It handles its 401 cases as [IDE Context-aware Capture](06-runtime-view.md#ide-context-aware-capture) describes. The extension has no webview and caches nothing but the token.

The extension is a TypeScript project outside `Backlog.slnx`. In development the AppHost hosts it through two explicit-start resources: `ide-vscode-build` runs `npm run watch`, and `ide-vscode-host` opens a VS Code Extension Development Host with it side-loaded. `.devbook/tech/ide.md#vs-code-extension-api` has the detail.

Agent sessions reach Backlog the way an IDE does and are not a container of their own. Local ADR 0093 §1 has them call the MCP server inside the desktop app, `Backlog.Infrastructure.Mcp`. Its tools read and change the desktop's store: tasks, the roadmap, devbook chapters and their [remarks](../domain/devbook/domain.md#remark), sessions and delivery runs. The chapters include the Brain's notes, and a new note is written into the Brain's inbox area.

Visual Studio has no extension yet; `.devbook/tech/ide.md` lists Visual Studio extensibility and a VS Code webview UI as candidates.

This capture channel is distinct from the session record Sessions keeps for monitoring (`.devbook/domain/sessions/domain.session-log.md#session-log`); capture uses session context to create backlog and knowledge items.

## Cloud Service

```meta
related: [".devbook/arc42/06-runtime-view.md#state-sync-and-webhook-forwarding", ".devbook/arc42/06-runtime-view.md#notification-reply", ".devbook/arc42/07-deployment-view.md#cloud-deployment-azure", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md", ".devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/arc42/adr/0101-events-its-own-context-and-its-map.md"]
```

The cloud service is the glossary's *Thin cloud* (`.devbook/arc42/12-glossary.md#terms`), deliberately not the backbone. It persists only sync-oriented state, much of it TTL-based, and never canonical domain data or external credentials (local ADR 0087).

"Cloud Service" names where this container runs; the code is `src/App/Backlog.Sync.Api`, the `sync` resource in the Aspire app model. The Sync Service and Notification Service components below are built, their Azure resources first provisioned on 2026-11-04. No push reaches a phone until the hub has its FCM credential (local ADR 0039). The webhook receiver and PC registry are not built.

The sync service is four projects:

```mermaid
flowchart LR
  Api["Backlog.Sync.Api\n(HTTP, JWT bearer, owner-scope filter)\nCosmos/: replica ports, device registry\nBlobStorage/: IAttachmentStore\nWebPubSub/: INotificationNudgeChannel\nNotificationHubs/: INotificationPushChannel"]
  Module["Backlog.Modules.Sync\n(device identity; ports and\nin-memory adapters)"]
  Abs["Backlog.Modules.Sync.Contracts\n(contracts, error codes)"]
  Cosmos["Backlog.Infrastructure.Cosmos\n(client, containers)"]

  Api --> Module
  Api --> Abs
  Module --> Abs
  Api --> Cosmos
```

Among the service's projects, each Azure SDK is referenced by one: Cosmos by `Backlog.Infrastructure.Cosmos`, the other three by `Backlog.Sync.Api`, which alone uses them (local ADR 0085 §9). The Azure resources behind them are in [Cloud Deployment (Azure)](07-deployment-view.md#cloud-deployment-azure).

- `Backlog.Modules.Sync.Contracts` carries the contracts and error codes both sides reference.
- `Backlog.Modules.Sync` holds the domain logic behind ports: device registration, pairing-code issuance and redemption, and device-token issuance. Its `Ports` declare these:
  - `ITaskReplica`
  - `ISessionReplica`
  - `IAnnotationReplica`
  - `IDevbookSubjectReplica`
  - `INotificationReplica`
  - `IKnowledgeEventReplica`
  - `IAttachmentStore`
  - `INotificationNudgeChannel`
  - `INotificationPushChannel`

  Its `Adapters` hold an in-memory stand-in for each store, for endpoint tests and runs with no Cosmos. They also hold no-op channels (`NoNotificationNudgeChannel`, `NoNotificationPushChannel`) for runs with no hub, Aspire included.
- `Backlog.Sync.Api`, under `src/App/`, wires the module to HTTP, JWT-bearer authentication,
  and the owner-scoping filter.
- It also holds Sync's stores on the service (local ADR 0085 §8). Under `Cosmos/` it implements the replica ports against the
  `tasks`, `sessions`, `annotations`, `devbookSubjects`, `factoryConfigurations`, `knowledgeEvents`,
  `notifications` and `notificationReplies` containers (local ADRs 0087, 0039, 0089 §14, 0101 and
  0094 §22). It
  serves the device registry and pairing-code store from `devices` and `pairingCodes`, so a registration survives a restart. It serves the remote connector's credentials from `connectorCredentials` and the spent-assertion store from `assertionReplays` (local ADR 0093 §16 and §19). `AddCosmosReplicas` registers them all.
- `Backlog.Infrastructure.Cosmos` is the technology and knows no context (local ADR 0085 §9). It holds the account's one client and its registration, `CosmosOptions` with the database and container names, the readiness gate, the container handle and the documents' JSON contract. It is the only project referencing the Cosmos SDK.
- Under `BlobStorage/`, `Backlog.Sync.Api` implements `IAttachmentStore`
  against the `attachments` blob container (local ADR 0087 §9).
- Under `WebPubSub/`, it implements `INotificationNudgeChannel`: it hands a desktop
  its socket URL and publishes "pull now" to an owner's group.
- Under `NotificationHubs/`, it implements `INotificationPushChannel` through
  `Microsoft.Azure.NotificationHubs`. It keeps one FCM v1 installation per
  phone and sends a data-only push to the owner's tag. It sends with the hub's
  `sync-send` rule and keeps installations with `sync-manage`.

The API head serves sessions, annotations, devbook subject state, knowledge
events and autonomy records as one route each: `/api/sync/sessions`, `/api/sync/annotations`,
`/api/sync/devbook-subjects`, `/api/sync/knowledge-events` and
`/api/sync/factory-configurations`.
A device pushes a batch with `POST` and pulls the owner's feed from a cursor with `GET`, as
it does on `/api/sync/tasks`. The phone only pulls knowledge events (local ADR 0101). A
desktop that meets a bare 404 on `/api/sync/devbook-subjects`, `/api/sync/knowledge-events`
or `/api/sync/factory-configurations` takes it for a service not yet deployed with the route.
It asks again on its next cycle (local ADR 0089 §14). A service whose factory route predates
the autonomy record refuses that kind as invalid; the desktop holds its autonomy records back
under their own watermark and sends them once the service is updated (local ADR 0094 §22).
`/api/sync/factory-configurations` carries the autonomy record alone, because the
configuration is committed in the repository.

Captures have no container of their own. A capture is a document kind in the
`tasks` container, and the module writes it through `ITaskReplica` (local ADR
0087 §7). A device posts a capture to `/api/sync/inbox`, the desktop lists the
owner's waiting captures from the same route, and it acknowledges one with
`POST /api/sync/inbox/{id}/ack`. The phone rewords a waiting capture with
`PUT /api/sync/inbox/{id}` (the EditCapture slice), and withdraws one through
the acknowledgement route. The session, annotation and inbox routes sit
behind the same paired-device authorization, owner-scope and replica-fault
filters as every other sync route.

Notifications have two containers (local ADR 0039). The owner desktop pushes to
`POST /api/sync/notifications`, every device reads the feed from
`GET /api/sync/notifications`, and a viewer posts a reply to
`POST /api/sync/notifications/replies`. The owner instance lists the replies
addressed to it and deletes each once processed. A desktop asks
`GET /api/sync/notifications/negotiate` for its Web PubSub socket URL. A phone
hands its FCM token to `PUT /api/sync/notifications/push`, which answers whether
the service registered it.

The Cosmos database holds twelve containers: `tasks`, `sessions`, `annotations`, `devbookSubjects`, `factoryConfigurations`, `knowledgeEvents`, `notifications` and `notificationReplies` partitioned on the owner, and `devices`, `pairingCodes`, `connectorCredentials` and `assertionReplays` on their own id.

The blob store stages an upload as uncommitted blocks. It commits them only once
the handler has checked the size and digest, so a refused upload never becomes a
blob. The API head exposes it as `PUT`/`GET /api/sync/attachments/{id}`, behind the
same authorization, owner-scope and replica-fault filters as every other sync
route. The per-file cap and the type allowlist are `Modules:Sync:Attachments`
settings. A capture names its files as metadata. The acknowledgement tombstone,
the phone's own or the desktop's pushed one, releases them, best effort; the container's 30-day lifecycle rule is the backstop.

![Component Diagram — Cloud Service](c4:components-cloud)


| Component | Responsibility |
|---|---|
| **API Gateway & Auth** | Minimal REST surface; GitHub OAuth for webhook registration; JWT device sessions; rate limiting. |
| **Sync Service** | The only domain-aware service; stores sync *state*, never the canonical domain data. |
| **GitHub Webhook Receiver** | Validates HMAC-SHA256, stores events (TTL 24h), forwards to desktop; never processes domain data. |
| **Notification Service** | Tells a device to pull the `notifications` container, and carries no document itself. |
| **Remote PC Registry & WoL Relay** | Register machines, heartbeat, Wake-on-LAN relay, connection details. |

- **Sync Service:** delta push and pull of every replica kind, the capture inbox and attachments, and conflict listing and resolution. The Desktop App runs all the workers.
- **Notification Service:** the sync service publishes to an Azure Web PubSub hub (Free tier) that desktops hold a WebSocket to. It sends Android pushes through Azure Notification Hubs (Free tier), which relays to FCM, only when a notification is published or changes state. A push is a data-only FCM v1 message holding the id, kind, severity, state, title and summary from the owner's push preview, never the body. Bicep passes two SAS keys, Send and Manage, into container app secrets. Built and deployed on 2026-11-04; pushes wait on the hub's FCM credential (local ADR 0039).
