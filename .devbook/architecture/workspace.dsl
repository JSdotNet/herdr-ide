workspace "herdr-ide" "The C4 model of herdr-ide." {
    !identifiers hierarchical

    model {
        user = person "User" "The person who runs AI coding sessions in herdr."

        system = softwareSystem "herdr-ide" "The herdr IDE: the layout, mods and launcher that make the herdr desktop app a workspace for AI coding sessions." {

            ide = container "herdr IDE" "The plugin herdr-ide: everything herdr loads, and the skills and hooks its Claude Code sessions use." "JavaScript (herdr mods), PowerShell, Claude Code plugin" {
                topBar = component "Top Bar" "Claude's weekly limit, the day's token budget, the bell for open questions, and Stop all agents." "herdr mod"
                needsYou = component "Needs You" "The open questions, listed per project and answered on their own page." "herdr mod"
                menu = component "Menu" "The shaping sessions, the long-running agents, and each repository's project manager, scout and sessions." "herdr mods"
                sessionViews = component "Session Views" "The selected session's chat and activity, and New session." "herdr mods"
                toolPanes = component "Tool Panes" "The selected session's diff, devbook, artifacts, plan, delivery run and evidence, the factory map beside a project manager, and a scout's suggestions beside that scout." "herdr mods"
                queue = component "Queue" "Backlog's session requests on their way, the answers not yet delivered, and the Dispatch switch." "herdr mod"
                usage = component "Agent Usage" "Token use, cost and pace against Claude's limits, per project." "herdr mod"
                layout = component "Layout and Settings" "The window's areas, the settings dialog, and the installer of the pinned mods." "herdr mod, JSON, Node.js"
                theme = component "Theme" "The colours, type sizes and shared element styles of every mod." "JavaScript, JSON"
                reviews = component "Reviews" "The team's open pull requests, and a page per pull request with its overview, walkthrough and remarks." "herdr mod, Node.js"
                launcher = component "Claude Launcher" "Starts Claude Code so that its terminal returns to the same conversation, and marks what kind of session it is." "PowerShell"
                hooks = component "Session Hooks" "Make an unmarked session ask before it opens a pull request, hold a review session and a marked scout read-only, and notice when one of the IDE's scripts breaks in a session." "Claude Code hooks, Node.js"
                errorReporter = component "Error Reporter" "Once the person switched it on, keeps the IDE's own errors on this machine and files a redacted issue for each one." "Node.js"
                reviewSkills = component "Review Skills" "Walk the person through a pull request, and draft remarks on it." "Claude Code skills, Node.js"
                projectManagerSkill = component "Project Manager Skill" "Watches one repository's sessions and pull requests, and reports on them without Backlog." "Claude Code skill, Node.js"
                scoutSkill = component "Scout Skill" "Suggests improvements for one repository from its issues, pull requests, CI runs and Claude sessions, and remembers the answers." "Claude Code skill, Node.js"
            }

            board = container "herdr-board" "The sample app: a board of cards to rehearse plan runs on." "HTML, JavaScript, Node.js"
        }

        herdr = softwareSystem "herdr" "The desktop app and terminal core that run the sessions and host the IDE's mods and layout." "External"
        claude = softwareSystem "Claude Code" "The AI coding agent that runs in each session." "External"
        github = softwareSystem "GitHub" "Pull requests, their reviews and their checks, and this repository's issues." "External"
        backlogApp = softwareSystem "Backlog desktop app" "Holds the queue, the plan entries, the open questions and the gates." "External"
        backlogHerdr = softwareSystem "backlog-herdr" "Backlog's optional plugin for herdr: the orchestrator, the project manager, execute-plan and the sequencer." "External"
        backlogTools = softwareSystem "backlog-tools" "Backlog's optional plugin with tend-brain and the Goal tracker." "External"

        # --- the person ----------------------------------------------------------

        user -> system.ide "Starts, follows and answers sessions, and reviews pull requests"
        user -> system.board "Views the cards" "HTTP"

        # --- herdr and Claude Code -----------------------------------------------

        herdr -> system.ide.layout "Loads the layout and its mods"
        system.ide.layout -> herdr "Installs the pinned mods and layout, and checks each mod" "file system, herdr-app check"
        system.ide.sessionViews -> herdr "Reads and writes the session's terminal" "hc"
        system.ide.menu -> herdr "Labels the sessions it starts" "hc"
        system.ide.toolPanes -> herdr "Sends an approval, a note or an answer to the scout to the session's terminal" "hc"
        system.ide.reviews -> herdr "Messages and ends the review session" "hc"
        system.ide.launcher -> herdr "Announces the command that resumes the session" "OSC 7577"
        system.ide.launcher -> claude "Starts a session" "CLI"
        system.ide.topBar -> claude "Counts the day's tokens from the transcripts" "file system"
        system.ide.usage -> claude "Reads the transcripts" "file system"
        system.ide.topBar -> system.ide.usage "Runs its collector for Claude's weekly limit" "Node.js"
        claude -> system.ide.hooks "Asks before each tool call, and reports a failed one" "PreToolUse and PostToolUseFailure hooks"
        claude -> system.ide.reviewSkills "Runs in a review session"
        claude -> system.ide.projectManagerSkill "Runs each round of the person's loop"
        system.ide.projectManagerSkill -> herdr "Reads the repository's sessions" "hc"
        system.ide.projectManagerSkill -> claude "Reads when a transcript was last written" "file system"
        system.ide.projectManagerSkill -> system.ide.layout "Reads Stop all, the accounts and the skills the person set" "files in herdr's app home"
        system.ide.sessionViews -> system.ide.layout "Reads the sources and skills the person set" "file in herdr's app home"
        system.ide.menu -> system.ide.layout "Reads the skills and the scout switches the person set" "files in herdr's app home"
        system.ide.topBar -> system.ide.layout "Reads the sources the person set" "file in herdr's app home"
        system.ide.needsYou -> system.ide.layout "Reads the sources the person set" "file in herdr's app home"
        system.ide.toolPanes -> system.ide.layout "Reads the sources the person set" "file in herdr's app home"
        system.ide.queue -> system.ide.layout "Reads the sources the person set" "file in herdr's app home"
        system.ide.toolPanes -> system.ide.scoutSkill "Reads the suggestions it remembers" "file in herdr's app home"
        claude -> system.ide.scoutSkill "Runs each round of the person's loop"
        system.ide.scoutSkill -> system.ide.toolPanes "Reads and resolves a note left on its session" "Node.js"
        system.ide.scoutSkill -> claude "Reads the calls, failures and typed prompts in the transcripts" "file system"
        system.ide.scoutSkill -> system.ide.layout "Reads Stop all, the accounts, the clone folder and the counts of opened tool panes" "files in herdr's app home"
        system.ide.scoutSkill -> system.ide.usage "Reads the token history" "file"
        system.ide.scoutSkill -> system.ide.errorReporter "Reads the recorded errors, for this repository alone" "file in herdr's app home"
        system.ide.projectManagerSkill -> system.ide.toolPanes "Reads and resolves a note left on its session" "Node.js"
        claude -> system.board "Changes the app in a rehearsed plan run"

        # --- starting sessions ---------------------------------------------------

        system.ide.menu -> system.ide.launcher "Starts the agents, project managers and scouts"
        system.ide.sessionViews -> system.ide.launcher "Starts a new session"
        system.ide.reviews -> system.ide.launcher "Starts the review session"
        backlogHerdr -> system.ide.launcher "Starts each queued or planned session"
        backlogHerdr -> system.ide.layout "Reads the agent settings and quotas the person set" "files in herdr's app home"
        backlogHerdr -> system.ide.toolPanes "Hands over the plan's entries" "plan file"
        backlogHerdr -> system.ide.menu "Hands over the plan's entries" "plan file"
        system.ide.menu -> system.ide.projectManagerSkill "Starts for a repository, when set as its project manager"
        system.ide.menu -> system.ide.scoutSkill "Starts for a repository where its switch is on"
        system.ide.menu -> backlogHerdr "Offers the orchestrator and project managers, each a setting"
        system.ide.menu -> backlogTools "Offers tend-brain and the Goal tracker, each a setting"

        # --- Backlog's listener --------------------------------------------------

        system.ide.topBar -> backlogApp "Reads the open questions" "MCP on loopback, Herdr mods grant"
        system.ide.needsYou -> backlogApp "Reads and answers the open questions" "MCP on loopback, Herdr mods grant"
        system.ide.sessionViews -> backlogApp "Reads session titles and questions, and answers a question" "MCP on loopback, Herdr mods grant"
        system.ide.toolPanes -> backlogApp "Sends the person's approval of a gate" "MCP on loopback, Herdr mods grant"
        system.ide.queue -> backlogApp "Reads the queue, pauses dispatching and resumes a repository" "MCP on loopback, Herdr mods grant"

        # --- pull requests -------------------------------------------------------

        system.ide.reviews -> github "Reads open pull requests, and posts the review the person approved" "gh, git"
        system.ide.topBar -> github "Polls the team's open pull requests" "gh"
        system.ide.toolPanes -> github "Reads the session's pull request" "gh"
        system.ide.menu -> github "Reads the state of each session's pull request" "gh"
        system.ide.sessionViews -> github "Reads the session's pull request" "gh"
        system.ide.reviewSkills -> github "Reads one pull request" "gh"
        system.ide.projectManagerSkill -> github "Reads the repository's open pull requests" "gh"
        system.ide.scoutSkill -> github "Reads issues, merged pull requests and CI runs" "gh"
        system.ide.reviewSkills -> system.ide.reviews "Hands over the walkthrough and the drafted remarks" "files in herdr's app home"
        system.ide.reviews -> system.ide.toolPanes "Hands over the fetched pull request for its diff"

        # --- the IDE's own errors ------------------------------------------------

        system.ide.topBar -> system.ide.errorReporter "Starts it every ten minutes, and hands it its own bugs" "Node.js"
        system.ide.needsYou -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.menu -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.sessionViews -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.toolPanes -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.queue -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.usage -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.layout -> system.ide.errorReporter "Hands it a failed install and its own bugs" "Node.js"
        system.ide.reviews -> system.ide.errorReporter "Hands it its own bugs" "Node.js"
        system.ide.launcher -> system.ide.errorReporter "Starts it at each session start, and hands it a failed start" "Node.js"
        system.ide.hooks -> system.ide.errorReporter "Hand it their own bugs and a session's broken IDE script" "Node.js"
        system.ide.errorReporter -> herdr "Reads the mods and layouts that failed to load" "herdr-app status"
        system.ide.errorReporter -> github "Files, updates and reopens redacted issues" "gh"

        # --- the look ------------------------------------------------------------

        system.ide.topBar -> system.ide.theme "Draws with"
        system.ide.needsYou -> system.ide.theme "Draws with"
        system.ide.menu -> system.ide.theme "Draws with"
        system.ide.sessionViews -> system.ide.theme "Draws with"
        system.ide.toolPanes -> system.ide.theme "Draws with"
        system.ide.queue -> system.ide.theme "Draws with"
        system.ide.usage -> system.ide.theme "Draws with"
        system.ide.layout -> system.ide.theme "Draws with"
        system.ide.reviews -> system.ide.theme "Draws with"
    }

    views {
        systemContext system "context" "System context" {
            include *
            autolayout lr
        }

        container system "containers" "Containers" {
            include *
            autolayout lr
        }

        component system.ide "components" "The components of the herdr IDE" {
            include *
            autolayout tb
        }
    }
}
