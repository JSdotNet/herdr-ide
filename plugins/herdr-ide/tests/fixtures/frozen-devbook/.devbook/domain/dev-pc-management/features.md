# Dev PC Management

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## PC registration

```meta
type: feature
```

The desktop app registers its machine with the cloud on startup. It reports the
machine's:

- name and OS;
- local and public IP;
- MAC address and status.

A heartbeat tracks whether the machine is online, sleeping or offline, and the
registration is removed after a period of inactivity.

Not built. The Dev PCs app needs no machine identity, and the machine list is
[Sessions'](../sessions/domain.md#machine-registry), which session records fill.

## Wake-on-LAN

```meta
type: feature
depends-on: [.devbook/domain/dev-pc-management/features.md#pc-registration]
```

Send a magic packet to wake a registered PC that is sleeping or powered off.

```mermaid
sequenceDiagram
    actor Person
    participant App as Desktop app
    participant Cloud as Cloud service (relay and registry)
    participant PC as Target PC

    Person->>App: Wake the PC
    alt the PC is on the same local network
        App->>PC: magic packet
    else the PC is elsewhere
        App->>Cloud: wake request
        Cloud->>Cloud: queue the request
        Cloud->>PC: magic packet, through the relay
    end
    PC->>Cloud: heartbeat resumes
    Cloud-->>App: the PC is online
    App->>Person: wake verified
```

A wake counts as done only when the PC's heartbeat resumes. A request that needs
the relay waits in the cloud's queue until it can be sent.

Not built, and left out of the Dev PCs app: waking another PC needs more than an
app on one PC.

## Remote desktop session

```meta
type: feature
depends-on: [.devbook/domain/dev-pc-management/features.md#pc-registration]
```

Start a remote desktop session to any online PC, over RDP with VNC as the
fallback. The cloud brokers the connection details, and a relay can tunnel the
session to a machine behind NAT or a firewall.

Not built, and left out of the Dev PCs app.

## Machine status dashboard

```meta
type: feature
related: [.devbook/domain/insights/features.md#personal-productivity-dashboard]
```

List all registered PCs, each with:

- its current state and last-seen time;
- its uptime;
- the desktop app version it runs.

Each row offers quick actions: wake, connect, and optionally shut down.

## Configuration and tool version tracking

```meta
type: feature
```

Report installed tool versions on startup and on demand, store version snapshots,
compare them against the team tool baseline the
[tool catalog](#copilot-tool-catalog) declares, and alert when a tool is outdated
or incompatible.

### Copilot tool catalog

```meta
type: sub-feature
related: [.devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md, .devbook/domain/dev-pc-management/domain.md#team-tools-baseline]
```

Track the plugins, marketplaces, MCP servers and applications a development
machine should run, in a catalog the repository declares and each machine
layers its own choices over. Each tool reads up to
date, behind or not installed, and a manual check takes this machine's
acknowledgement instead. The catalog is the
[team tool baseline](domain.md#team-tools-baseline).

### Catalog authoring

```meta
type: sub-feature
feature-flag: .devbook/domain/dev-pc-management/context.md#system-tools
depends-on: [.devbook/domain/dev-pc-management/features.md#copilot-tool-catalog]
related: [.devbook/domain/dev-pc-management/requirements.md#catalog-authoring]
```

Author the catalog from the machine rather than by editing a file. A person
can create it where none exists, add or remove an entry with the download page
somebody installing it by hand gets it from, or
[import a whole catalog](requirements.md#requirement-an-import-replaces-the-whole-catalog-or-nothing)
from a file or pasted text.

### Tool list format

```meta
type: sub-feature
feature-flag: .devbook/domain/dev-pc-management/context.md#system-tools
depends-on: [.devbook/domain/dev-pc-management/features.md#copilot-tool-catalog]
related: [.devbook/domain/dev-pc-management/requirements.md#tool-list-format]
```

Keep one tool list for every machine, in install order, older catalogs readable. A row
is [on for the hosts it names](requirements.md#requirement-a-row-is-on-for-the-hosts-its-list-names),
herdr among them, says whether it
[sets up the PC](requirements.md#requirement-a-row-that-sets-up-the-pc-is-not-an-application),
and carries its needs, script and check for a [setup run](#setup-run), and
[other ids it installs as](requirements.md#requirement-a-program-installed-another-way-is-not-missing).
The list also holds Claude's rules and a marketplace's earlier names.

### System tools pane

```meta
type: sub-feature
feature-flag: .devbook/domain/dev-pc-management/context.md#system-tools
depends-on: [.devbook/domain/dev-pc-management/features.md#copilot-tool-catalog]
related: [.devbook/domain/dev-pc-management/requirements.md#system-tools-pane]
```

```mermaid
flowchart TD
    Pane[System tools pane] --> Headline[Headline: what is outstanding]
    Pane --> Checked[Line: last check and counts]
    Pane --> Filter[Host filter]
    Pane --> Strip[Tab strip]
    Strip --> Overview[Overview]
    Strip --> Kinds[Kind tabs]
    Kinds --> Toolbar[Toolbar]
    Kinds --> Groups[Catalog groups]
```

Read the catalog against this machine one kind at a time, on an Overview and
a tab per kind, and find what needs doing without reading what matches. A
[headline](requirements.md#requirement-the-headline-counts-each-kind-of-outstanding-in-order) says what
is outstanding, and a [host filter](requirements.md#requirement-the-host-filter-narrows-every-tab-and-every-count)
and a toolbar narrow to one host, to what needs action or to a name.

### Overview tab

```meta
type: sub-feature
feature-flag: .devbook/domain/dev-pc-management/context.md#system-tools
depends-on: [.devbook/domain/dev-pc-management/features.md#system-tools-pane, .devbook/domain/dev-pc-management/features.md#last-run-record]
related: [.devbook/domain/dev-pc-management/requirements.md#overview-tab]
```

See the whole machine at once: the
[headline figures](requirements.md#requirement-the-headline-figures-count-the-entries-this-machine-wants),
[Needs you](requirements.md#requirement-needs-you-lists-every-action-in-a-fixed-order), a bar per kind,
the [last run](requirements.md#requirement-last-run-shows-the-last-finished-run) and where the setup comes
from. A machine with no catalog yet is
[offered a start](requirements.md#requirement-a-machine-with-no-catalog-is-offered-three-ways-to-start):
built from what its hosts have installed, imported from the team, or empty.

## Remote tool updates

```meta
type: feature
depends-on: [.devbook/domain/dev-pc-management/features.md#configuration-and-tool-version-tracking]
```

Trigger single, targeted, or bulk tool updates from the dashboard. Updates queue
for offline PCs.

Not built, and left out of the Dev PCs app, which updates only the PC it runs on, through
[local tool enablement and updates](#local-tool-enablement-and-updates).

**Tool update lifecycle**

```mermaid
stateDiagram-v2
    [*] --> Queued : update requested and authorized
    Queued --> InProgress : machine online, package manager runs
    InProgress --> Succeeded : update completed
    InProgress --> Failed : update failed
    Failed --> RolledBack : previous version restored
    Succeeded --> [*] : archived as an Update Record
    Failed --> [*] : archived as an Update Record
    RolledBack --> [*] : archived as an Update Record
```

A queued update is a [Pending Update](domain.md#pending-update) and waits while
its machine is offline. [Remote Update](domain.md#remote-update) runs it through
the machine's native package manager. Once it completes or fails, it is kept as an
[Update Record](domain.md#update-record). Updates report progress with rollback on failure, and an update can require explicit confirmation.

### Local tool enablement and updates

```meta
type: sub-feature
feature-flag: .devbook/domain/dev-pc-management/context.md#system-tools
depends-on: [.devbook/domain/dev-pc-management/features.md#copilot-tool-catalog]
related: [.devbook/domain/dev-pc-management/requirements.md#local-tool-enablement-and-updates, .devbook/domain/dev-pc-management/domain.invariants.md#invariant-the-only-missing-tools-update-all-takes-are-marketplaces-and-installable-applications]
```

Act on the machine the person is sitting at: re-check the catalog for newer
versions, update one tool or every updatable one at once, and switch a tool on
or off for this machine alone. A run of every tool shows its progress tool by
tool beside its transcript as it is written.

### Last run record

```meta
type: sub-feature
feature-flag: .devbook/domain/dev-pc-management/context.md#system-tools
depends-on: [.devbook/domain/dev-pc-management/features.md#local-tool-enablement-and-updates]
related: [.devbook/domain/dev-pc-management/domain.md#last-tool-run, .devbook/domain/dev-pc-management/requirements.md#requirement-a-read-only-hosts-update-all-is-kept-as-a-failed-run]
```

Keep the last run this machine finished, whether an Update all, Update, Install
or Clear stale cache, so its outcome, each tool's step and the whole transcript
survive an app restart. Only the latest is kept: a new run replaces it once it
finishes.

## Setup run

```meta
type: feature
depends-on: [.devbook/domain/dev-pc-management/features.md#copilot-tool-catalog]
related: [.devbook/arc42/adr/0103-dev-pcs-is-a-second-app-in-this-repository.md]
```

```mermaid
flowchart LR
    Check[Check the PC] --> Groups[Group: app installs, administrator, by hand]
    Groups --> Run[Run in the order the needs give]
    Run --> Admin[Administrator step: own elevated process]
    Run --> Restart[Restart needed: save the place]
    Restart --> Resume[Continue after sign-in]
    Admin --> Run
    Resume --> Run
    Run --> Done[Done, failed, and the checklist by hand]
```

Set up a new PC from start to finish with the app alone. Each row of the list names the rows
it needs, and the run follows that order; a failed step holds back only the steps that need
it. Windows asks once per administrator step while the app itself runs without those rights.
When a step needs a restart, the run continues after sign-in. The person can restart later;
only the steps that need the restart wait for it.

### Script steps

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#setup-run]
```

Run a script from the list's scripts folder as a step, read before its first run and after
it changes. A script asks nothing, can run again, and ends done, failed or restart needed.
A check says whether a step is done; without one, the person ticks it. Plugin rows stay
read-only while the AI tools script is a step.

### Claude steps

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#script-steps]
related: [.devbook/domain/dev-pc-management/requirements.md#claude-steps]
```

Do for Claude and the herdr accounts what a plugin row does not, each a script step: close the
programs that lock plugin files, follow a renamed marketplace, install herdr's plugins, add the
list's allow and deny rules, and remove a plugin a project installs a second time. Claude's own
and Copilot's plugins are installed from their rows.

### Setup guide in the app

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#setup-run]
```

Read the setup guide where a step needs it: how to do a step by hand, and what to try when a
step fails, else its output. A Guide page shows the whole guide, split into what the person does
and what the app does. A heading the guide lost opens the whole guide.

## Tool list page

```meta
type: feature
depends-on: [.devbook/domain/dev-pc-management/features.md#tool-list-format]
related: [.devbook/domain/dev-pc-management/requirements.md#tool-list-page, .devbook/arc42/adr/0103-dev-pcs-is-a-second-app-in-this-repository.md]
```

```mermaid
flowchart LR
    List[Tool list page] --> Entries[Add, import, remove entries]
    List --> Switch[Switch an entry on or off here]
    Overview[Overview] --> Check[Check again, Update all, Update, Install]
    Overview --> Repo[Update a repository's plugins]
    Overview --> Hand[Done here, Undo]
    Overview --> Cache[Clear the stale cache]
    Overview --> Output[Last run output]
    Setup[Set up this PC] --> Run[Review, Install, Finish by hand]
```

Keep the list in Dev PCs on [a page of its Settings](requirements.md#requirement-settings-holds-the-tool-list-page):
one tab per kind, a name filter,
[a host filter where entries name hosts](requirements.md#requirement-the-tool-list-page-filters-by-host-only-where-entries-name-hosts), and per entry its hosts, notes and setup fields, its on-or-off switch for this PC and, where the list
can be edited, Remove; Add, Import and Create sit beside it. Nothing on it checks, installs or
updates this PC. Backlog's own tools pane keeps all of it until it leaves (local ADR 0103 §9).

### Overview list

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#tool-list-format]
related: [.devbook/domain/dev-pc-management/requirements.md#overview-list, .devbook/domain/dev-pc-management/features.md#local-tool-enablement-and-updates]
```

See on Dev PCs' Overview [what needs the person or the whole list](requirements.md#requirement-the-overview-shows-what-needs-the-person-or-the-whole-list),
[one type at a time](requirements.md#requirement-the-overview-filters-on-type) if they want, each row with
[what to do about it](requirements.md#requirement-every-row-on-the-overview-says-what-to-do). Plugins show
[by repository, on or off](requirements.md#requirement-plugins-show-by-repository-with-what-is-on-and-off),
and [one Update per repository](requirements.md#requirement-a-repositorys-update-leaves-its-plugins-as-the-list-has-them)
installs, updates and removes them to match the list.

## Disk space

```meta
type: feature
depends-on: [.devbook/domain/dev-pc-management/features.md#setup-run]
related: [.devbook/arc42/adr/0103-dev-pcs-is-a-second-app-in-this-repository.md]
```

Notice a drive running full and free space without losing work. The app checks each drive on
start and every hour while open, and warns under Needs you below a limit per drive: 15% free
at first, a guess the person can change in settings. The warning opens the worktrees that can
go, each with its size, beside those that stay and why. The person chooses and confirms; the
app shows the space freed and what it could not remove, to try again. It deletes nothing by
itself, and the branches stay. A worktree can go when it has no open changes and its branch
is merged or gone on the remote.

### Worktrees in use

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#disk-space]
```

Leave a worktree somebody is working in off the list: one where a file, or a Claude or
Copilot session log for that folder, changed in the last 24 hours. It shows under what stays,
as used in the last 24 hours, and is asked again just before a removal. Caches come later.

### Docker data

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#disk-space]
```

See what Docker holds beside the worktrees: images, containers, volumes and build cache, each
with its size. Clean up stopped containers, untagged images and the build cache after
confirming the list. When Docker is missing or silent, the card says so and the worktrees
still work.

### Containers by repository

```meta
type: sub-feature
depends-on: [.devbook/domain/dev-pc-management/features.md#docker-data]
```

Clean up one project's stopped containers and keep another's. They are listed per repository that
created them, with their number, size and when the last one stopped. Where only a Compose project or
an Aspire application is known, that is the group. The rest are a group of their own. Nothing is
ticked at first.

## Security

```meta
type: feature
```

Require authentication for registration and connections. Wake, connect and update
also need explicit authorization. Communication is encrypted, and the
cloud stores no target-machine credentials.
