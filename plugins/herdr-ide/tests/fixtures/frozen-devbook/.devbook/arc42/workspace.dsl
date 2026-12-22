/*
 * The C4 model of Prompt Backlog.
 *
 * Authored in c4hero (https://github.com/c4hero/c4hero) and read by the desktop
 * app, which draws each view from this file. It is the only place an element or
 * a view is defined: the arc42 chapters carry no C4 fences of their own.
 *
 * Every view is embedded in the one chapter section it documents, by its key:
 *
 *     ![Container Diagram — Backlog](c4:container-view)
 *
 * That embed is the only statement of the link. The app reads it the other way
 * round to show, on a view, which chapter documents it.
 *
 * Editing: open this folder in c4hero, which writes the file back and keeps node
 * positions in a c4hero sidecar file beside it. The app does not read
 * that sidecar and does not need it. A large model may split into files under
 * `c4/`, which this workspace includes.
 *
 * The containers, the components a building block names in `code`, and each
 * component's Code level are generated from the code into `c4/generated/` by
 * devbook:c4-update, and included below; never edit a file there. The AppHost
 * mapping the container level reads, `c4/aspire-map.json`, is hand-written and
 * holds each container's name and description. A generated component takes its
 * description from its project's <Description>.
 *
 * See tools/diagrams/C4.md.
 */

workspace "Prompt Backlog" "Local-first, AI-first personal work management across desktop, mobile and IDE channels." {

    !identifiers hierarchical

    model {

        me = person "ME" "Personal owner of the system, across projects and devices."

        backlog = softwareSystem "Prompt Backlog" "Local-first personal productivity system: capture, triage, tasks, roadmap, devbook and monitoring." {

            taskStore = container "Local Task Store" "Canonical desktop store for tasks, inbox and roadmap; a task's content is markdown text inside the database." "SQLite (backlog.db)" "Database"

            herdrPlugin = container "herdr Plugin" "plugins/backlog-herdr: the Backlog window's mods, layout and Claude launcher that herdr loads, and the dispatcher, project manager and plan skills its sessions run (local ADR 0080)." "JavaScript (herdr mods), PowerShell, Claude Code skills" {
                topBar = component "Top Bar" "backlog-topbar: Claude's weekly limit, today's token budget, the bell that polls the open questions, raises them as herdr notifications and opens the Notifications page, and Stop all agents." "herdr mod"
                needsYou = component "Needs You" "backlog-notify: every question Backlog holds open for the person, listed in the menu's bell mode in one group per project, filtered by project and by approval or question, and answered on the Notifications page in the Session area, which pages through that list and points the tool panes at its session or run." "herdr mod"
                menu = component "Menu" "One menu in three modes, in the order Work, Reviews and bell, back in Work on every herdr start. Work is backlog-shaping, backlog-agents and backlog-projects: the shaping sessions, the long-running agents, and each repository's project manager and sessions with its plans' progress. Reviews lists the Reviews component's pull requests, the bell Needs You's questions." "herdr mods"
                reviews = component "Reviews" "backlog-reviews: the Menu's Reviews mode, the team members' open pull requests in the person's repository list, kept in herdr's app home, and a pull request's page in the Session area — its overview, its head fetched into refs/backlog/reviews/<number> of the listed clone for the Changes tab, the Walkthrough tab, and the Remarks tab where the person decides each remark and posts the approved ones as one review. The list is read page by page and says when it was cut. One Claude session per pull request runs the walkthrough and review skills in that clone, labelled backlog.review, held read-only and unable to post by the plugin's review hook, and ended once the pull request is merged or closed." "herdr mod, Node.js"
                sessionViews = component "Session Views" "backlog-chat, backlog-session and backlog-sessions: the selected session's chat and Activity pane, New session and the session menu." "herdr mods"
                toolPanes = component "Tool Panes" "backlog-changes, backlog-devbook, backlog-artifacts and backlog-delivery: the session's diff and the notes on its lines, kept in the mod's own file, the devbook in its worktree (else the default branch's, read with git; only its notes through the app), its artifacts, a plan session's Plan tab (its entries in waves from dependsOn, done/total in the title) and a task session's Delivery tab (its one run: the stage stepper, the current stage's detail and a live dot)." "herdr mods"
                queue = component "Queue" "backlog-queue: the session requests on their way, the answers not yet delivered, the Dispatch switch and the repositories paused after failures." "herdr mod"
                usage = component "Agent Usage" "backlog-usage: token use, cost and pace against Claude's limits, per project." "herdr mod"
                layout = component "Layout and Settings" "backlog-area, layouts/backlog.json and mods.lock.json: the window's areas and headers, the Backlog settings dialog, and the pinned mods install-mods.mjs copies into herdr." "herdr mod, JSON, Node.js"
                launcher = component "Claude Launcher" "start-claude.ps1: starts Claude Code under a new session id, announces its resume command, refuses bypassPermissions, and marks an unattended session and a review session for the plugin's two Claude Code hooks: one makes any other session's pull request wait for the person, the other holds a review session read-only." "PowerShell"
                orchestrator = component "Orchestrator" "The herdr dispatcher: turns each queued session request into a tab in its own worktree and delivers accepted answers, inside Backlog's limits (local ADRs 0038, 0041, 0080)." "Claude Code skill, Node.js"
                projectManager = component "Project Manager" "One per repository: queues its next ready entry and answers its sessions' questions from the plan and arc42 chapters 1, 2 and 10 (local ADR 0080 §2)." "Claude Code skill, Node.js"
                executePlan = component "Execute Plan" "Runs a plan's prompt entries as child sessions of the plan's tab, one worktree each." "Claude Code skill, Node.js"
            }
        }

        # --- generated from the AppHost: the containers the AppHost runs ---------

        !include c4/generated/containers.dsl

        !element backlog.desktop {
            shell = component "Shell" "Hosts the panes and the settings screen, and decides which areas are offered." "Blazor"
            capture = component "Capture" "Source monitors for YouTube channels, website feeds and import manifests, delivering into the inbox." "Class Library, Razor Class Library" "Core"
            calendar = component "Calendar" "The Calendar view, which owns no data and draws the Tasks, Plans and Events layers on its days." "Class Library, Razor Class Library" "Composition"
            brain = component "Brain" "The personal notes folder, read as a devbook beside the repositories." "Razor Class Library" "Core"
            insights = component "Insights" "Personal insight for one person: productivity, sessions, hours worked, usage and cost, and drift, read across the other contexts." "Class Library, Razor Class Library" "Supporting"
            devPc = component "Dev PC Management" "The tools installed on this PC and their configuration." "Razor Class Library" "Supporting"
            sessions = component "Sessions" "The record of Claude and Copilot sessions on this PC." "Razor Class Library" "Supporting"
            repositories = component "Repositories" "Pull-request state of the registered repositories: status, readiness verdict, stacks, merge commands and one cache." "Class Library" "Supporting"
            factory = component "Factory" "Each repository's committed factory configuration, read and checked and edited through pull requests, its autonomy record, and the delivery sequencer's answers, gates, ship flow and merge queue (local ADR 0081)." "Class Library, Razor Class Library"
            mcp = component "MCP Server" "The agents' channel, loopback only: one tool group per context's Abstractions, and the agent grants, scopes and change journal tools that are its own (local ADR 0073 §6)." "ASP.NET Core, Kestrel"
            components = component "UI Components" "The shared control library every screen renders through." "Razor Class Library"
            workers = component "Background Workers" "The sync loops, the daily backup, the devbook import and the MCP listener host." "Background services"
            persistence = component "Local Persistence" "The task store, the backups and the settings files." "SQLite, JSON"
        }

        !element backlog.cloud {
            gateway = component "API Gateway & Auth" "Minimal REST surface, device sessions and rate limiting." "ASP.NET Core"
            syncService = component "Sync Service" "The only domain-aware service: stores sync state and serves the delta feeds." "ASP.NET Core"
            webhookReceiver = component "GitHub Webhook Receiver" "Validates and forwards GitHub webhook events; not built." "ASP.NET Core"
            notificationService = component "Notification Service" "Tells a device to pull notifications, and carries no document itself." "Web PubSub, Notification Hubs"
        }

        !element backlog.mobile {
            shell = component "Mobile Shell" "The app bar, the bottom tabs, the pairing gate, the sync status, the settings and the Capture sheet." "Razor Class Library"
            tasks = component "Tasks" "The Today tab: My Day from task_view, a fold of the task feed, with quick add and task edits." "Class Library"
            notes = component "Notes" "The note editor and today's journal: note_view, journal drafts and lines." "Class Library"
            talkNotes = component "Talk Notes" "A note's pictures and files: attachment rules, downscaling, orientation and the talk-notes/outbox upload queue." "Class Library"
            recordings = component "Recordings" "Meeting recordings in parts, with recovery, free-space and silence checks." "Class Library"
            events = component "Events" "event_view, a fold of the knowledgeEvents feed, and the attachment requests." "Class Library"
            goals = component "Goals" "goals_view and the stand-up, from the goal, impediment and stand-up documents." "Class Library"
            notifications = component "Notifications" "The notifications the desktops publish: the view, the filters, push registration, the tray and answer picks." "Class Library"
            outbox = component "Outbox" "Everything the phone sends, oldest first with backoff, by kind; keeps the outbox and the inbox cache." "Class Library"
            storage = component "Device Storage" "The generic view store: a <prefix>_view table and cursor per view, created additively." "SQLite"
            appUpdate = component "App Update" "Checks GitHub Releases for a newer APK and installs it on the person's tap." "Class Library"
            services = component "Device Services" "The sync client, on-device dictation, the share target, and the launch and capture requests." "Class Library"
            platform = component "Android Head" "The Keystore device key, speech, the recorder, the attachment picker, the share target and the APK installer." ".NET MAUI"
        }

        !element backlog.cloudDb {
            tags "Database"
        }

        !element backlog.attachments {
            tags "Database"
        }

        # --- generated from the project graph: the components building blocks name ---

        !include c4/generated/components.dsl

        group "Capture sources" {
            youtube = softwareSystem "YouTube" "Subscription feed for content capture." "External"
            email = softwareSystem "Email / IMAP" "Email capture inbox; not built." "External"
            websites = softwareSystem "Websites / RSS" "Web content monitoring by RSS and DOM diff." "External"
        }

        group "Work tracking" {
            github = softwareSystem "GitHub" "Issues, pull requests, repository management and webhook events." "External"
            specManager = softwareSystem "Spec Manager" "A product backlog whose items arrive as linked tasks." "External"
        }

        group "AI" {
            claude = softwareSystem "Claude" "Usage and cost reporting." "External"
            codingAgents = softwareSystem "Coding Agents" "Claude Code and Copilot sessions on this PC." "External"
            herdr = softwareSystem "herdr" "The terminal workspace on this PC that runs Claude Code sessions in tabs and hosts the Backlog plugin's mods and layout." "External"
        }

        group "Maps" {
            azureMaps = softwareSystem "Azure Maps" "Map tiles and address lookup for the Events map, on the EU endpoint." "External"
        }

        group "Operations" {
            appInsights = softwareSystem "Application Insights" "Telemetry behind the monitoring dashboards." "External"
            pushProvider = softwareSystem "Push Provider" "Azure Notification Hubs, relaying to FCM, for Android alerts." "External"
        }

        # --- how the channels are used -------------------------------------------

        me -> backlog.desktop "Captures, triages, manages tasks, roadmap and devbook" "local"
        me -> backlog.mobile "Captures on the move" "touch / voice"
        me -> backlog.ide "Captures from the editor" "IDE commands"

        # --- desktop ------------------------------------------------------------

        backlog.desktop.shell -> backlog.desktop.work "OHS + Published Language: offers the pane, and asks Work which task a session or a pull request belongs to, ITaskLookup"
        backlog.desktop.shell -> backlog.desktop.inbox "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.capture "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.events "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.calendar "Offers the view"
        backlog.desktop.shell -> backlog.desktop.devbook "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.brain "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.insights "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.devPc "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.sessions "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.notifications "Offers the pane"
        backlog.desktop.shell -> backlog.desktop.sync "Offers the Devices settings"
        backlog.desktop.shell -> backlog.desktop.components "Renders through"
        backlog.desktop.shell -> backlog.desktop.repositories "Reads pull-request status and verdict; runs the merge commands"
        backlog.desktop.shell -> backlog.desktop.factory "Offers the Factory surface, behind the factory flag"

        backlog.desktop.work -> backlog.desktop.persistence "Reads and writes entries, planned work, goals and impediments"
        backlog.desktop.inbox -> backlog.desktop.persistence "Reads and writes items"
        backlog.desktop.inbox -> backlog.desktop.work "OHS + Published Language: ItemTriaged, routing items to the backlog through the IInboxBacklogTarget port Work's ITaskItems answers"
        backlog.desktop.capture -> backlog.desktop.inbox "OHS + Published Language: ItemCaptured, delivering captured items through the IInboxIntake port"
        backlog.desktop.work -> backlog.desktop.repositories "Customer/Supplier: repo registry lookup by id and by alias, and linked pull-request status and verdict through an adapter, ILinkedPullRequestStates"
        backlog.desktop.work -> backlog.desktop.repositories "Customer/Supplier: a goal's repo registry lookup by alias, and goal pull-request status through an adapter, IGoalPullRequestReader"
        backlog.desktop.repositories -> backlog.desktop.persistence "Remembers merged pull requests"
        backlog.desktop.brain -> backlog.desktop.devbook "Customer/Supplier: is indexed by the devbook builder and read through Devbook.Contracts.Database, opens in its pane through Devbook.Contracts.UI, and reads every registered devbook read-only"
        backlog.desktop.brain -> backlog.desktop.devbook "One-way reference: its repo: links run one way into a repository chapter"
        backlog.desktop.events -> backlog.desktop.persistence "Reads and writes knowledge events and series"
        backlog.desktop.events -> backlog.desktop.work "Customer/Supplier: files and completes prep and harvest tasks under the Brain scope by id through an adapter, IEventTaskTarget; Work never shows the event"
        backlog.desktop.events -> backlog.desktop.brain "One-way reference: reads the notes an event links by path through an adapter, and writes harvested Talk notes into its inbox; the Brain knows no event"
        backlog.desktop.inbox -> backlog.desktop.events "OHS + Published Language: ItemTriaged, routing items to an event through an adapter"
        backlog.desktop.calendar -> backlog.desktop.work "Customer/Supplier: hosts the Tasks layer Work offers, ICalendarTasks; reads the Plans layer and the working week through an adapter, ICalendarPlans"
        backlog.desktop.calendar -> backlog.desktop.events "Customer/Supplier: reads the Events layer over the read contract through an adapter, ICalendarEvents"
        backlog.desktop.persistence -> backlog.taskStore "Reads and writes" "file system"

        backlog.desktop.workers -> backlog.desktop.sync "Runs the task, session, annotation, notification and knowledge event sync loops"
        backlog.desktop.workers -> backlog.desktop.persistence "Commits the daily backup"
        backlog.desktop.workers -> backlog.desktop.mcp "Hosts the listener"
        backlog.desktop.sync -> backlog.desktop.inbox "Customer/Supplier: hands over synced capture-kind documents through IInboxIntake"
        backlog.desktop.sync -> backlog.desktop.notifications "Conformist: hands over synced notifications and replies"
        backlog.desktop.sync -> backlog.desktop.notifications "OHS + Published Language: the pairing flow publishes its question through INotifications and takes the answer through the answer handler"
        backlog.desktop.sync -> backlog.desktop.events "Conformist: replicates knowledge events and hands over the phone's attachment requests on the task feed"
        backlog.desktop.mcp -> backlog.desktop.work "Reads and writes entries, plans, goals and impediments"
        backlog.desktop.mcp -> backlog.desktop.devbook "Reads chapters and notes"
        backlog.desktop.mcp -> backlog.desktop.sessions "Records runs and questions"
        backlog.desktop.mcp -> backlog.desktop.inbox "Lists, reads, archives and captures inbox items"
        backlog.desktop.mcp -> backlog.desktop.events "Adds knowledge events"
        backlog.desktop.mcp -> backlog.desktop.notifications "Tells and asks the person"
        backlog.desktop.mcp -> backlog.desktop.shell "Opens a window"
        backlog.desktop.mcp -> backlog.desktop.factory "Answers the delivery sequencer: configuration, next step, step completion and gates, under factory:sequence"
        backlog.desktop.factory -> backlog.desktop.persistence "Keeps configurations, autonomy records, runs and the merge queue as JSON files" "file system"

        backlog.desktop.capture -> youtube "Polls the subscription feed" "HTTPS"
        backlog.desktop.capture -> websites "Monitors by RSS and DOM diff" "HTTPS"
        backlog.desktop.capture -> email "Ingests; not built" "IMAP"
        backlog.desktop.work -> github "Syncs issues as linked tasks" "HTTPS / gh CLI"
        backlog.desktop.work -> specManager "Links backlog items as tasks" "HTTPS, OAuth"
        backlog.desktop.repositories -> github "Reads pull requests, checks and reviews; sends merge commands" "HTTPS / gh CLI"
        backlog.desktop.events -> azureMaps "Looks up addresses and loads map tiles" "HTTPS"
        backlog.desktop.insights -> appInsights "Reads telemetry signals" "HTTPS"
        backlog.desktop.insights -> claude "Reads usage and cost" "HTTPS, optional"
        backlog.desktop.sessions -> codingAgents "Reads session transcripts" "file system"
        backlog.desktop.work -> codingAgents "Starts a Copilot session" "CLI"
        backlog.desktop.devPc -> codingAgents "Writes tool configuration and hooks" "file system"
        codingAgents -> backlog.desktop.mcp "Calls tools" "HTTP on loopback"
        backlog.desktop.factory -> github "Reads the default branch's autonomy ceiling and safeguards" "HTTPS"
        backlog.desktop.sessions -> herdr "Reads the live agent terminals and their states" "hc CLI"
        herdr -> codingAgents "Runs Claude Code sessions in its terminals" "terminal"

        # --- the herdr plugin ----------------------------------------------------

        herdr -> backlog.herdrPlugin.layout "Loads the Backlog layout and its mods"
        backlog.herdrPlugin.layout -> herdr "Installs the pinned mods and layout, and checks each mod" "file system, herdr-app check"
        backlog.herdrPlugin.topBar -> backlog.desktop.mcp "Reads the limits and the open questions; Stop all agents" "HTTP on loopback, Herdr mods grant"
        backlog.herdrPlugin.needsYou -> backlog.desktop.mcp "Reads and answers the open questions" "HTTP on loopback, Herdr mods grant"
        backlog.herdrPlugin.menu -> backlog.desktop.mcp "Reads plan progress" "HTTP on loopback, Herdr mods grant"
        backlog.herdrPlugin.reviews -> github "Reads open pull requests and one pull request's overview; fetches its head into the clone; its review session reads the review threads; posts the review the person approved, as the account chosen per repository" "HTTPS / gh CLI, git"
        backlog.herdrPlugin.reviews -> backlog.herdrPlugin.toolPanes "Hands the fetched pull request to Changes"
        backlog.herdrPlugin.reviews -> backlog.herdrPlugin.launcher "Starts or resumes the pull request's review session in a background tab, marked as a review session"
        backlog.herdrPlugin.reviews -> herdr "Sends the second skill, interrupts and ends the review session" "hc CLI"
        backlog.herdrPlugin.menu -> backlog.herdrPlugin.launcher "Opens the long-running agents and the project managers in pinned tabs"
        backlog.herdrPlugin.sessionViews -> backlog.desktop.mcp "Reads the session titles and questions; answers a question" "HTTP on loopback, Herdr mods grant"
        backlog.herdrPlugin.sessionViews -> backlog.herdrPlugin.launcher "Starts a new session"
        backlog.herdrPlugin.sessionViews -> herdr "Reads and writes to the session's terminal" "hc read, hc send"
        backlog.herdrPlugin.toolPanes -> backlog.desktop.mcp "Reads the default branch's chapters when a session has no devbook of its own, note counts, the entries behind the Building state, devbook_get_state and a plan's items; posts Devbook notes" "HTTP on loopback, Herdr mods grant"
        backlog.herdrPlugin.queue -> backlog.desktop.mcp "Reads the queue and the undelivered answers; pauses dispatch and resumes a repository" "HTTP on loopback, Herdr mods grant"
        backlog.herdrPlugin.usage -> codingAgents "Reads the Claude Code transcripts" "file system"
        backlog.herdrPlugin.launcher -> codingAgents "Starts Claude Code under a new session id" "CLI"
        backlog.herdrPlugin.launcher -> herdr "Announces the resume command" "OSC 7577"
        backlog.herdrPlugin.orchestrator -> backlog.desktop.mcp "Claims and reports session requests; reads Backlog's limits" "HTTP on loopback, Manager grant"
        backlog.herdrPlugin.orchestrator -> herdr "Opens a tab per session in its own worktree; delivers answers" "herdr-app do tab.new, hc send"
        backlog.herdrPlugin.orchestrator -> backlog.herdrPlugin.launcher "Starts each session"
        backlog.herdrPlugin.projectManager -> backlog.desktop.mcp "Reads entries and plans, queues the next entry, answers its sessions' questions" "HTTP on loopback, Manager grant"
        backlog.herdrPlugin.projectManager -> backlog.herdrPlugin.orchestrator "Passes a question that crosses projects up" "orchestrator-inbox file"
        backlog.herdrPlugin.executePlan -> backlog.desktop.mcp "Reads the plan's items" "HTTP on loopback"
        backlog.herdrPlugin.executePlan -> herdr "Starts each entry as a child terminal and waits on it" "hc run --bg, hc wait"
        backlog.herdrPlugin.executePlan -> backlog.herdrPlugin.launcher "Starts each entry session"
        backlog.desktop.sync -> backlog.cloud.gateway "Pairs, pushes and pulls state" "HTTPS"

        # --- the other channels --------------------------------------------------

        backlog.mobile -> backlog.cloud.gateway "Syncs captures, notes and state" "HTTPS"
        backlog.ide -> backlog.cloud.gateway "Pairs and posts inbox items as a device" "HTTPS /api/sync/inbox, Bearer"

        backlog.mobile.shell -> backlog.mobile.tasks "Offers the tab"
        backlog.mobile.shell -> backlog.mobile.notes "Offers the tab"
        backlog.mobile.shell -> backlog.mobile.events "Offers the tab"
        backlog.mobile.shell -> backlog.mobile.goals "Offers the tab"
        backlog.mobile.shell -> backlog.mobile.notifications "Offers the tab"
        backlog.mobile.shell -> backlog.mobile.appUpdate "Offers the version control"
        backlog.mobile.shell -> backlog.mobile.services "Shows the sync status; follows the launch and capture requests"
        backlog.mobile.platform -> backlog.mobile.shell "Hands over shared content and the Capture shortcut"
        backlog.mobile.notes -> backlog.mobile.talkNotes "Attaches pictures and files"
        backlog.mobile.notes -> backlog.mobile.recordings "Records a meeting"
        backlog.mobile.tasks -> backlog.mobile.storage "Keeps its view"
        backlog.mobile.notes -> backlog.mobile.storage "Keeps its view"
        backlog.mobile.events -> backlog.mobile.storage "Keeps its view"
        backlog.mobile.goals -> backlog.mobile.storage "Keeps its view"
        backlog.mobile.notifications -> backlog.mobile.storage "Keeps its view"
        backlog.mobile.tasks -> backlog.mobile.outbox "Queues task writes"
        backlog.mobile.notes -> backlog.mobile.outbox "Queues note documents"
        backlog.mobile.events -> backlog.mobile.outbox "Queues attachment requests"
        backlog.mobile.goals -> backlog.mobile.outbox "Queues impediment edits"
        backlog.mobile.notifications -> backlog.mobile.outbox "Queues replies"
        backlog.mobile.outbox -> backlog.cloud.gateway "Sends, oldest first" "HTTPS"
        backlog.mobile.talkNotes -> backlog.cloud.gateway "Uploads attachments" "HTTPS"
        backlog.mobile.services -> backlog.cloud.gateway "Pulls the inbox, task and event feeds; sends dictation (Cloud engine)" "HTTPS, device JWT"
        backlog.mobile.appUpdate -> github "Lists releases, downloads the APK" "HTTPS"

        # --- cloud ---------------------------------------------------------------

        backlog.cloud.gateway -> backlog.cloud.syncService "Routes requests"
        backlog.cloud.syncService -> backlog.cloudDb "Reads and writes sync state" "TCP"
        backlog.cloud.syncService -> backlog.attachments "Uploads and downloads, owner-prefixed" "Blob SDK"
        github -> backlog.cloud.webhookReceiver "Delivers webhooks; not built" "HTTPS"
        backlog.cloud.webhookReceiver -> backlog.cloud.syncService "Forwards the event"
        backlog.cloud.syncService -> backlog.cloud.notificationService "Asks for a nudge"
        backlog.cloud.notificationService -> pushProvider "Sends push notifications" "HTTPS"
        backlog.cloud.notificationService -> backlog.mobile.notifications "Pull now" "Notification Hubs to FCM"
        backlog.cloud.notificationService -> backlog.desktop "Pull now" "Web PubSub"
        backlog.cloud -> backlog.desktop "Forwards webhook events; not built" "SSE / WebSocket, optional"

        # --- deployment ----------------------------------------------------------

        deploymentEnvironment "Local machine" {
            pc = deploymentNode "Windows PC" "The canonical deployment. Everything needed for core workflows runs here." "Windows 11" {
                msix = deploymentNode "MSIX package" "Signed, sideloaded from GitHub Releases and updated through an App Installer manifest." "MSIX" {
                    containerInstance backlog.desktop
                }

                userRoot = deploymentNode "User-owned root" "The storage root, %LOCALAPPDATA%\Backlog by default, holding backlog.db and the per-device settings." "File system" {
                    containerInstance backlog.taskStore
                    clones = infrastructureNode "Repository working copies" "The devbook folders are read in place, wherever the repository was cloned." "Git"
                }

                herdrHost = deploymentNode "herdr" "The terminal workspace the agents' sessions run in, beside the desktop app." "herdr-app" {
                    softwareSystemInstance herdr
                    containerInstance backlog.herdrPlugin
                }

                vscode = deploymentNode "VS Code" "The IDE extension host on the same machine; the extension talks to the sync service, not the desktop store." "Extension host" {
                    containerInstance backlog.ide
                }
            }

            phone = deploymentNode "Android phone" "Runs the mobile app, which reaches the desktop through the cloud sync service." "Android" {
                containerInstance backlog.mobile
            }
        }

        deploymentEnvironment "Azure" {
            azure = deploymentNode "Azure" "Additive and optional: nothing in the core workflows depends on it being up." "Azure subscription" {
                containerApps = deploymentNode "Azure Container Apps" "Hosts the cloud sync service, on the consumption plan and scaling to zero." "Consumption" {
                    containerInstance backlog.cloud
                }
                data = deploymentNode "Managed data" "The cloud replica and attachment stores the sync service writes to." "PaaS" {
                    cosmos = deploymentNode "Azure Cosmos DB" "Serverless account with eight containers and a change feed per replica container." "Serverless" {
                        containerInstance backlog.cloudDb
                    }
                    storage = deploymentNode "Azure Storage" "Private attachments container with a 30-day lifecycle rule." "Standard LRS" {
                        containerInstance backlog.attachments
                    }
                    keyVault = infrastructureNode "Azure Key Vault" "Holds webhook secrets and OAuth tokens when they arrive." "Key Vault"
                }
                messaging = deploymentNode "Messaging" "The services that tell a device to pull." "PaaS" {
                    webPubSub = infrastructureNode "Azure Web PubSub" "The notifications hub desktops hold a socket to." "Free_F1"
                    notificationHubs = infrastructureNode "Azure Notification Hubs" "Namespace ntfns, hub backlog; relays pushes to FCM." "Free"
                }
            }
        }

        # --- bounded contexts: the relationships between contexts, each opening with its DDD pattern (devbook contract 39) ---

        backlog.desktop.inbox -> backlog.desktop.brain "OHS + Published Language: ItemTriaged, To Brain"
        backlog.desktop.brain -> backlog.desktop.work "Partnership: task links by id, coordinated by Cross-Linking"
        backlog.desktop.brain -> backlog.desktop.repositories "Customer/Supplier: repo registry lookup by alias"
        backlog.desktop.work -> backlog.desktop.devbook "Customer/Supplier: chapters by tag and ref, and their registered effort"
        backlog.desktop.repositories -> backlog.desktop.devbook "Customer/Supplier: every registered devbook's tech/, read-only, for portfolio adoption; not built"
        backlog.desktop.work -> backlog.desktop.insights "OHS + Published Language: AIWorkLogged; StatusChanged, TaskProjected, TaskCompleted and RoadmapItemScheduled are not built"
        backlog.desktop.work -> backlog.desktop.insights "Customer/Supplier: reads productivity summaries"
        backlog.desktop.insights -> backlog.desktop.work "Customer/Supplier: plan progress, pace and working week"
        backlog.desktop.insights -> backlog.desktop.devbook "Customer/Supplier: sync verdicts of the drifted units"
        backlog.desktop.insights -> backlog.desktop.repositories "Customer/Supplier: registered repositories, archived skipped"
        backlog.desktop.insights -> backlog.desktop.devPc "Customer/Supplier: machine registry, this device and the machines records name, IMachineRegistry"
        backlog.desktop.devPc -> backlog.desktop.insights "OHS + Published Language: MachineStatusChanged and ComplianceUpdated; not built"
        backlog.desktop.sessions -> backlog.desktop.devPc "Customer/Supplier: machine identity for an environment; not built"
        backlog.desktop.devPc -> backlog.desktop.sessions "Customer/Supplier: session records naming the other machines"
        backlog.desktop.insights -> backlog.desktop.sessions "Customer/Supplier: agent session facts from the Session Log; the stalled-session alert is not built"
        backlog.desktop.work -> backlog.desktop.sessions "Customer/Supplier: linked session state, dated work, actual hours"
        backlog.desktop.sessions -> backlog.desktop.work "Customer/Supplier: file a follow-up after an entry, ITaskFollowUps"
        backlog.desktop.work -> backlog.desktop.sessions "Customer/Supplier: a goal's attached session state and branch; not built"
        backlog.desktop.sync -> backlog.desktop.work "OHS + Published Language: task replica feed, with the plan and the pace"
        backlog.desktop.sync -> backlog.desktop.sessions "OHS + Published Language: session record replica"
        backlog.desktop.sync -> backlog.desktop.devbook "OHS + Published Language: annotation replica"
        backlog.desktop.sessions -> backlog.desktop.notifications "OHS + Published Language: INotifications, and the answer handler"
        backlog.desktop.devbook -> backlog.desktop.notifications "OHS + Published Language: INotifications"
        backlog.desktop.work -> backlog.desktop.notifications "OHS + Published Language: INotifications, close by subject"
        backlog.desktop.capture -> backlog.desktop.events "OHS + Published Language: event facts on the capture, through the Inbox; watched pages stay Capture's targets"
        backlog.desktop.factory -> backlog.desktop.work "Customer/Supplier: moves a run's entry along its lifecycle, and reads the fact gates' dependencies, impediments and goals, through Work.Abstractions"
        backlog.desktop.factory -> backlog.desktop.sessions "Customer/Supplier: a run's record and Personal Validation answer; queues the resume and ship session requests (local ADR 0081 §6, amends local ADR 0038)"
        backlog.desktop.factory -> backlog.desktop.repositories "Customer/Supplier: registry lookup, open pull-request count, ship pull-request facts, merge-queue merges and reverts (local ADR 0042)"
        backlog.desktop.factory -> backlog.desktop.notifications "OHS + Published Language: INotifications, for gate, ship-stop and merge-queue notices"
        backlog.desktop.sync -> backlog.desktop.factory "OHS + Published Language: autonomy record replica"
        backlog.desktop.events -> backlog.desktop.inbox "Triage only: a Talk note leaves the Inbox for the Brain on harvest and is archived; the Inbox knows no event"
    }

    views {

        systemContext backlog "business-context" "System Context — Backlog" {
            include *
            autolayout lr
        }

        container backlog "container-view" "Container Diagram — Backlog" {
            include *
            autolayout lr
        }

        component backlog.desktop "components-desktop" "Component Diagram — Desktop App" {
            include *
            exclude backlog.herdrPlugin.topBar backlog.herdrPlugin.needsYou backlog.herdrPlugin.menu backlog.herdrPlugin.sessionViews backlog.herdrPlugin.toolPanes backlog.herdrPlugin.queue backlog.herdrPlugin.orchestrator backlog.herdrPlugin.projectManager backlog.herdrPlugin.executePlan
            autolayout tb
        }

        component backlog.mobile "components-mobile" "Component Diagram — Mobile App" {
            include *
            autolayout tb
        }

        component backlog.herdrPlugin "components-herdr" "Component Diagram — herdr Plugin" {
            include *
            autolayout tb
        }

        component backlog.cloud "components-cloud" "Component Diagram — Cloud Service" {
            include *
            autolayout tb
        }

        !include c4/generated/code.dsl

        dynamic backlog "capture-to-issue" "Capturing an item and pushing it to GitHub" {
            me -> backlog.desktop "Captures an entry"
            backlog.desktop -> backlog.taskStore "Writes the entry"
            backlog.desktop -> github "Creates the issue"
            github -> backlog.cloud "Delivers the webhook (not built)"
            backlog.cloud -> backlog.desktop "Forwards the event (not built)"
            autolayout lr
        }

        dynamic backlog "state-sync" "Syncing task state between devices" {
            backlog.desktop -> backlog.cloud "Pushes changes since the watermark"
            backlog.cloud -> backlog.cloudDb "Upserts documents"
            backlog.mobile -> backlog.cloud "Pulls from its cursor"
            backlog.cloud -> backlog.cloudDb "Reads the change feed"
            github -> backlog.cloud "Delivers a webhook (not built)"
            backlog.cloud -> backlog.cloudDb "Stores the event (not built)"
            backlog.cloud -> backlog.desktop "Forwards the event (not built)"
            autolayout lr
        }

        dynamic backlog "capture-attachments" "A capture's files travelling beside it" {
            backlog.mobile -> backlog.cloud "Uploads a file"
            backlog.cloud -> backlog.attachments "Stages, then commits the blocks"
            backlog.mobile -> backlog.cloud "Posts the capture"
            backlog.cloud -> backlog.attachments "Finds each named file"
            backlog.cloud -> backlog.cloudDb "Upserts the capture document"
            backlog.desktop -> backlog.cloud "Downloads a file"
            backlog.cloud -> backlog.attachments "Downloads the blob"
            backlog.desktop -> backlog.cloud "Pushes the capture tombstone"
            backlog.cloud -> backlog.cloudDb "Finds the capture, upserts the tombstone"
            backlog.cloud -> backlog.attachments "Deletes the capture's files"
            autolayout lr
        }

        dynamic backlog "ide-capture" "Capturing from the VS Code extension" {
            me -> backlog.desktop "Generates a pairing code"
            backlog.desktop -> backlog.cloud "Requests the code"
            me -> backlog.ide "Pairs, then runs the capture command"
            backlog.ide -> backlog.cloud "Pairs, gets a token, posts the capture"
            autolayout lr
        }

        dynamic backlog "mobile-note-sync" "A note syncing both ways" {
            me -> backlog.mobile "Creates or edits a note"
            backlog.mobile -> backlog.cloud "Posts the note document"
            backlog.desktop -> backlog.cloud "Pulls the note, later pushes its edit or tombstone"
            me -> backlog.desktop "Edits, archives or deletes the note"
            backlog.mobile -> backlog.cloud "Pulls changed documents"
            autolayout lr
        }

        deployment backlog "Local machine" "deployment-local" "Local Deployment — the canonical one" {
            include *
            autolayout tb
        }

        deployment backlog "Azure" "deployment-azure" "Cloud Deployment — optional and additive" {
            include *
            autolayout tb
        }
    }
}
