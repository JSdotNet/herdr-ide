# ADR 0102: The repository registry: accounts, credentials, archive, renames and pull requests

```meta
date: 2026-12-23
related: [".devbook/arc42/09-architecture-decisions.md", ".devbook/domain/repositories/context.md", ".devbook/domain/repositories/requirements.md#archiving-a-repository", ".devbook/domain/repositories/domain.invariants.md#repository-registry", ".devbook/domain/repositories/domain.invariants.md#invariant-a-rename-relabels-only-an-alias-that-is-still-its-old-name", ".devbook/domain/repositories/domain.md#repository", ".devbook/domain/repositories/domain.md#repository-registry", ".devbook/domain/repositories/domain.md#removal-record", ".devbook/domain/repositories/domain.md#repository-alias", ".devbook/domain/repositories/domain.md#rename-record", ".devbook/domain/repositories/features.md#repository-registry-configuration", ".devbook/domain/repositories/features.md#following-a-repository-rename", ".devbook/domain/repositories/features.md#github-integration", ".devbook/domain/repositories/features.md#pull-request-readiness", ".devbook/domain/repositories/features.md#one-verdict-per-pull-request", ".devbook/domain/work/features.task.md#search-filter-and-organize", ".devbook/domain/work/features.task.md#board-view", ".devbook/domain/work/features.task.md#linked-tasks", ".devbook/domain/work/features.plan.md#reading-the-plan-by-repository", ".devbook/domain/work/features.goals.md#pull-request-status", ".devbook/domain/work/dependencies.md", ".devbook/domain/devbook/features.md#area-selection-and-scope", ".devbook/domain/devbook/features.md#the-devbook-on-the-repositorys-latest-version", ".devbook/domain/sessions/context.md", ".devbook/domain/sessions/features.md#in-progress-by-task", ".devbook/domain/insights/features.md#personal-productivity-dashboard", ".devbook/domain/sync/domain.md#device-key", ".devbook/arc42/05-building-block-view.md", ".devbook/arc42/05-building-block-view.md#desktop-app", ".devbook/arc42/08-crosscutting-concepts.md#authentication-and-authorization", ".devbook/arc42/08-crosscutting-concepts.md#feature-enablement", ".devbook/arc42/11-risks-and-technical-debt.md#architectural-risks", ".devbook/arc42/12-glossary.md#terms", ".devbook/tech/desktop.md#systemsecuritycryptographyprotecteddata", ".devbook/tech/desktop.md#github-cli", ".devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0088-what-rides-the-task-feed.md", ".devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md", ".devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md", ".devbook/arc42/adr/guidelines/0004-solution-structure.md", ".devbook/arc42/adr/guidelines/0013-resilience.md", ".devbook/arc42/tdr/0004-the-side-panel-reads-sessions-outside-ilinkedsessionstates.md"]
c4: [backlog.desktop, backlog.desktop.repositories, backlog.desktop.persistence, backlog.mobile, github, claude]
c4-touches: [backlog.desktop.work, backlog.desktop.devbook, backlog.desktop.sessions, backlog.desktop.notifications, backlog.desktop.shell, backlog.cloud]
```

The repository registry is one row per repository, and the Repositories context owns it and every
pull request read from it. This record decides what a row carries beyond its identity — the
archived flag, the account binding and the alias moves a relabel leaves — how a GitHub call picks
its credential, how every stored credential is sealed, and that pull-request state has one owner
and one contract. How the registry travels between devices is ADR 0088 §6, and the accounts ADR
0088 §7.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built. ADRs 0029, 0030, 0031 and 0060
were still proposed, and this record takes them over as built; the pull request that lands it is
where the person accepts them. A **local** decision; every
bare ADR number below means the local one.

## Context

```meta
```

This record merges ADR 0029 (an archived repository stays in the registry), 0030 (stored
credentials go through the OS-protected envelope), 0031 (GitHub calls resolve their account per
repository and never store a `gh` token), 0042 (repository management owns pull-request state) and
0060 (a renamed repository takes its new name as its alias and its data follows).

- **A retired repository failed on every refresh,** and Remove, the only way to quiet it, dropped
  its settings, orphaned its tasks and made its devbook Unavailable.
- **One identity served every call.** `gh api` has no per-call account selector, so calls for a
  second owner's repositories went out as the active login and came back 404. `gh auth token --user
  <login>` hands out the token of any signed-in login.
- **Three settings stores wrote bearer keys as plaintext JSON** under `%LOCALAPPDATA%\Backlog`, keys
  that work from any machine. Risk R8 named OS secure storage as the answer.
- **A rename kept the alias,** so a renamed repository answered to its old name, and a relabel left
  every alias-keyed store under a label no row carried.
- **One pull request was read five ways,** each mapping GitHub's answer on its own, so the pane and
  the task row could show two verdicts, and the verdict rules sat in the shell with no context
  owning them.

The envelope defends against a copy of a settings file leaving the person's logon: another account
on the machine, a backup, a support bundle, a disk image. It does not defend against code already
running as the signed-in user, which no local design can.

## Decision

```meta
```

```mermaid
flowchart LR
    Person["Person: archive, rename,<br/>relabel, bind an account"] --> Row["Registry row<br/>id, alias, archived, account"]
    Row --> Feed["repository-registry document<br/>(ADR 0088 §6)"]
    Row --> Moves["Alias moves"] --> Stores["Alias-keyed stores follow"]
    Row --> Resolve["Account per call path"] --> Sealed["github.json<br/>sealed tokens"]
    Resolve --> GitHub["GitHub"]
    GitHub --> Repos["Repositories<br/>status, verdict, commands, one cache"]
    Row -->|"archived: no read"| Repos
    Repos --> Readers["Work, Goals, the shell<br/>through their own ports"]
```

### 1. Archived is one optional field on the registry row, and only a person sets it

```meta
```

The shared row gains a boolean `Archived`, written only when true. It travels with the row inside
the `repository-registry` document (ADR 0088 §6). The repository keeps its id, alias, colour,
account binding, clone directory and devbook settings, and every task keeps its `repo:` id; a
rename or merge keeps the flag on the row it lands on.

Archive and Unarchive are a registry edit beside Rename, Merge, Removal, Relabel and Alias swap.
GitHub's own `archived` field never sets or clears it: a GitHub-archived repository still reads, so
GitHub's field raises a hint in Settings and nothing more. Which edits are refused and what is
offered for open tasks are
[the requirements'](../../domain/repositories/requirements.md#archiving-a-repository) and
[the registry's invariants](../../domain/repositories/domain.invariants.md#repository-registry).

A paired device on a build older than the field drops it on its next registry write, and so
unarchives the repository everywhere. That narrowing is accepted, as ADR 0088 §6 accepts it for
every later field.

### 2. Every consumer reads the flag, and none keeps a copy

```meta
```

What each view does with an archived repository is
[the requirements'](../../domain/repositories/requirements.md#archiving-a-repository). The
architecture is that each reads the row:

- **GitHub reads stop.** `IRegisteredRepositories.IsArchived` answers the pull-request contract
  (§9), which lists no archived repository and refuses an act on one.
- **Its devbook is read-only.** Only a clone of an active repository is editable (ADR 0089 §3). An
  archived one reads from its clone or cached snapshot, fetches no snapshot of its own, and takes no
  remark, subject state or instruction file, in the app or over MCP.
- **A linked-task target pauses by derivation.** A connected target whose tasks file under an
  archived repository does not sync (ADR 0096 §12). Its own enabled setting is never written, so
  Unarchive resumes it as it was; a written setting would pause it on one device only, because
  connector settings are per device and the flag travels.
- **"Show archived" is a per-device switch,** `IShowArchivedRepositories`, never synced. While it is
  off the header scope (ADR 0092 §9), the Board and the pickers offer no archived repository.

Work's `IRepositoryDirectory` still lists and resolves an archived repository, carrying
`IsArchived`, so its finished work keeps counting and the start-up reconcile neither re-registers
nor orphans its id.

### 3. A relabel records an alias move in the registry

```meta
```

A rename relabels the repository only while its alias is still the one its old name gave it, and a
merge always moves the renamed row's alias to the kept row; the rule is
[the registry's invariant](../../domain/repositories/domain.invariants.md#invariant-a-rename-relabels-only-an-alias-that-is-still-its-old-name).
`GitHubSettings.UniqueAlias` still never takes an alias from a different repository. A relabel made
by hand in the list takes the same path, and an alias swap records two moves in one edit.

- **The registry keeps `AliasMoves` beside `Renames`:** old alias, new alias, the repository's id,
  and when. One edit writes its moves with one time, and a device applies a group together, so a
  swap never runs into itself.
- **Moves merge as a union,** ordered by time, when a registry arrives. The rows still follow the
  newer copy.
- **An alias no row carries resolves through the moves,** latest first and bounded by their count,
  in `GitHubSettings.Find`, as an old id resolves through `RenamedTo`. A configured row always wins.
- **A rename made before alias moves existed is relabelled once at start,** when a Rename Record
  leads to the row, its alias equals the normalized old name, and no move names that alias. The
  move it records keeps it from running twice.

### 4. The stores keyed by an alias follow the moves

```meta
```

```mermaid
sequenceDiagram
    participant A as Device A
    participant Feed as Sync service
    participant B as Device B
    A->>A: relabel old to new, record the move
    A->>A: re-key local and replicated stores
    A->>Feed: registry with the move, re-keyed documents
    Feed->>B: registry arrives (either one first)
    B->>B: apply each new move once to local stores
    B->>B: backstop: move replicated data under an alias no row carries
    Feed->>B: re-keyed documents arrive and win as newer
```

Every store that keeps data under an alias answers `IRepositoryAliasKeyedStore` in the shared
kernel, and `RepositoryAliasFollower` in the GitHub adapter drives them:

- **A replicated store is re-keyed once, by the device that made the edit,** and pushed, and the
  newer document wins elsewhere by the store's own merge rule. The devbook subject state deletes its
  old record rather than tombstoning it, so the sync service needs no change.
- **A local store is re-keyed on each device,** past a cursor per store kept in `github.json`. A
  failing store holds back only its own cursor. A store with no cursor replays the moves only when it
  holds data under an orphaned moved alias; otherwise it starts at the newest move, so a fresh device
  never replays an old swap.
- **Where the new alias already holds data, that data wins,** as the kept row's settings do in a
  merge.
- **A backstop runs at start and when a registry arrives.** Replicated data under an alias no row
  carries, which a move resolves to a row, moves to that row's alias. It only acts on an orphan, so
  it is idempotent.
- **An edit's move stamps the data now; a backstop move keeps each copy's own stamp,** so a device
  that got the registry first never outranks the copy the editing device pushed.
- **Person-authored text and records of what happened are never rewritten.** A Brain link, a plan's
  `Repositories` list, a session record and a notification (ADR 0039) keep the alias as written and
  resolve it through the moves.

Entries, inbox items, inbox routing rules and impediments store the id and need none of this.

### 5. Every GitHub call resolves its account from its path

```meta
```

```mermaid
flowchart TD
    P["Call path"] --> R{"Which account?"}
    R -- "repos/{owner}/{name}, GraphQL with a repository" --> B["The repository's binding"]
    R -- "orgs/{org}, organizations/{org}" --> O["The binding every repository under that owner shares"]
    R -- "users/{login}" --> L["The account with that login"]
    R -- "search/ with repo:, org: or user: in q=" --> S["As repos/ for repo:, as orgs/ for org: and user:"]
    R -- "anything else, or no path" --> D["Default"]
    B --> C{"Bound?"}
    O --> C
    L --> C
    S --> C
    C -- "yes" --> A["That account's credential, or fail naming it"]
    C -- "no, repository has a token" --> T["That token"]
    C -- "no" --> D
    D --> G["The login gh is signed in as"]
```

`GitHubSettings.AccountForPath` resolves each path, and `GitHubCredentialResolver` turns the answer
into a credential, per call and never from a snapshot. Repositories under one owner bound to
different accounts send an `orgs/` call to the default.

- **A bound path never falls back to another identity.** When its account has no usable credential
  on this machine, the call fails with the login named, because falling back was the 404.
  `HasAnyCredential` answers whether this machine can reach GitHub at all and never picks a
  credential.
- **The binding is the optional `account` field on the registry row,** picked from a list in
  Settings. The account list and its credentials stay in the machine's `github.json`, so no row is
  split across two files; ADR 0088 §7 carries the accounts, without credentials, as a document of
  their own.
- **The activity source filters by the bound login,** or the signed-in one when the repository is
  unbound.
- **The fields arrived additively** (ADR 0086 §4's discipline, by convention): an unbound workspace
  writes a registry byte-identical to before, and a repository's existing token is not turned into
  an account, because the login it belongs to is unknown.

### 6. The GitHub CLI is a credential source, and its token is never stored

```meta
```

`GhCliAccountSource` lists the logins `gh` is signed in to, which feeds the Settings picker, and
takes one login's token with `gh auth token --user`. Where `gh` is absent or too old, an account
holds a personal access token instead.

**A token taken from `gh` is held in memory only,** keyed by login, for five minutes
(`GhCliAccountSource.TokenLifetime`); "Check the connection" in Settings clears it. `gho_` tokens
are OAuth tokens `gh` refreshes and rotates, so a copy on disk would be a stale secret.

**An unbound call borrows the token of the CLI's active login** and goes over HTTP, because a `gh
api` process per call cost 100 to 300 ms on Windows. `ResolvingGitHubTransport` falls back to `gh
api` when `gh` holds no github.com token for that login, when the endpoint is not `api.github.com`,
and when `GH_HOST` or `GH_ENTERPRISE_TOKEN` is set. A 401 on a borrowed token is not resent
(guidelines ADR 0013); the token and the CLI's cached availability are forgotten, and the next call
probes `gh` again.

### 7. Every stored credential is sealed by the operating system

```meta
```

| Credential | Store | Windows | Android |
| --- | --- | --- | --- |
| GitHub account and repository tokens | `GitHubSettingsStore` | DPAPI, per value | not composed |
| Claude Admin API keys | `ClaudeSettingsStore` | DPAPI, per value | not composed |
| MCP grant secrets (ADR 0093 §10) | `FileMcpGrantStore` | DPAPI, per value | not composed |
| Azure Maps key (ADR 0101) | `AzureMapsSettingsStore` | DPAPI, per value | not composed |
| Spec-manager OAuth tokens | `DpapiSpecManagerTokenStore` | DPAPI, whole file | not composed |
| Sync device credential, for a device without a key | `DpapiDeviceCredentialStore`, `SecureValueDeviceCredentialStore` | DPAPI, whole file | Keystore-backed `SecureStorage` |

- **The envelope is on the value, not the file.** A sealed value is `dpapi:` and the base64 of a
  `ProtectedData` envelope under `CurrentUser`. Every other field stays legible JSON, so a clone
  directory, an endpoint or a login can still be diagnosed. `SecretEnvelope` does it, over
  `UserDpapi`, both in the GitHub adapter and compiled by link into the Claude, Events and
  file-system adapters; the whole-file stores use `UserDpapi` alone.
- **A plaintext value is read as it is and written back sealed** during that first read.
- **An envelope this user cannot open reads as no key,** and the rest of the file loads. Entering
  the key again is the recovery.
- **A device key is no stored secret.** The device's P-256 key lives in the CNG Platform Crypto
  Provider or the Android Keystore (ADR 0093 §16), so it has no row above.
- **No MCP credential is stored in plaintext.** The shared loopback token, once the one exception,
  gave way to grants (ADR 0093 §10). `BACKLOG_MCP_TOKEN` is a development and CI escape hatch, read
  from the environment under a hand-edited setting.
- **A new stored credential follows this section,** unless its own record states an exception.
- **Off Windows, a development harness keeps plaintext,** because there is no DPAPI there and it
  holds development values only.

`IDeviceCredentialStore.SaveAsync` is asynchronous, because the Android store awaits the platform
write; pairing still maps a failed save to `CredentialStoreFailed`.

### 8. A Claude organization is a credential, and a session folder is not

```meta
```

A Claude organization is an Admin API key, an optional workspace and an actor, kept as a
`ClaudeAccount` in `claude.json`; the spend of every configured one is added up. The Admin API
reports by date, model and actor, with no repository dimension, so no Claude figure is shown per
repository.

The folders where Claude Code and Copilot keep their sessions are a Sessions concern and never go
into `claude.json`. `LocalAgentSessionSource` reads every folder on this machine: the two agents'
own, the Claude desktop app's session store and herdr's Claude folders. A second source
implementation is reserved for sessions that ran somewhere else.

### 9. Repositories owns pull-request state and publishes one contract

```meta
```

| Edge | Built as |
| --- | --- |
| GitHub to Repositories | `GitHubPullRequestSource` in `Backlog.Modules.Repositories/GitHub/`, registered by `AddRepositoriesAdapters` |
| Repositories to Work's tasks | `LinkedPullRequestStates` in `Backlog.Modules.Work/FileSystem/`, answering `ILinkedPullRequestStates` |
| Repositories to Work's goals | `RepositoriesGoalPullRequests` in `Backlog.Modules.Work/Goals/FileSystem/`, answering `IGoalPullRequestReader` |
| Repositories to its own screen | `PullRequestsPane.razor` in `Backlog.Modules.Repositories.UI`, reading `IPullRequests` |
| Repositories to the shell | `SessionPullRequestStatuses` and `WorkInProgressReader`, reading `IPullRequests` |
| Work to the shell | `ShellTaskReferences` and `WorkInProgressReader`, asking `ITaskLookup` |

A pull request is a fact about a registered repository, and Repositories already reaches GitHub per
repository with the account it resolves to (§5) and decides which repositories are read (§2). So it
owns each pull request's status, its readiness verdict, its stack and the commands on it.

- **The module is `Backlog.Modules.Repositories`,** with `.Contracts` as the published surface: the
  ports, `IPullRequests` and `IRegisteredRepositories` among them, under `Services/`, and four pure
  rules at its root, `PullRequestVerdict`, `PullRequestStacks`, `PullRequestMerges` and
  `PullRequestLabelFilter`. Each query and command is one file at the module's root, and
  `AddRepositoriesModule` registers it.
- **Its screens are `Backlog.Modules.Repositories.UI`:** the pull requests pane, and the settings pages
  of the repositories and the GitHub accounts (ADR 0085 §5).
- **One status shape per pull request:** state and merge day, checks, approvals given and required,
  mergeable, behind by, auto-merge, stack parent, and whether a review request names the viewer
  directly. The checks and approvals marks are the ones ADR 0097 §6 shows on every row.
- **One verdict function,** `PullRequestVerdict.Of`, from a status to its
  [readiness verdict](../../domain/repositories/features.md#one-verdict-per-pull-request) with its
  lane, tone and acts. The pane, the session card and the task row all call it.
- **The pane's flag is `RepositoriesFeatures.PullRequests`,** key `pull-requests`, kept from when
  Sessions declared it, because a stored choice is read under that key
  ([Feature Enablement](../08-crosscutting-concepts.md#feature-enablement)).

### 10. One set of commands and one cache

```meta
```

The contract offers the acts a verdict names: merge, auto-merge on and off, update branch, mark
ready for review and re-run failed. Each reads its repository again once it returns, so every
reader sees the new state, and no other code sends them to GitHub.

`PullRequestCache` is the one cache every reader shares:

- A merged pull request cannot change again: it is read once, kept, and remembered across a restart
  as a [settled fact](../12-glossary.md#terms).
- A number GitHub answers without is not asked about again.
- Any other answer is reused for `PullRequestReadOptions.FreshFor`, one minute, and a read still out
  is waited on rather than sent twice.
- A closed pull request is asked again, because GitHub can reopen it; a refused read is kept nowhere.

**Only the end state is remembered.** `SettledPullRequestStore`, in
`Backlog.Modules.Repositories/FileSystem/`, keeps merged pull requests in the app storage
folder `settled-pull-requests`: state, merge day, branches, closing issues and labels, with
`StatusRead` false. Checks, reviews and auto-merge are never persisted, because a stale one would
offer a merge GitHub no longer allows. Which of a task's entries a merge finished is Work's own
fact, `IPullRequestFinishMemory`.

### 11. Every reader goes through a port of its own

```meta
```

- **Work's tasks read through `ILinkedPullRequestStates`,** shaped like `ILinkedSessionStates`: the
  state, the verdict's label and tone, and for a merge the base and default branch, plus the merge
  and auto-merge commands the task row offers. The row's badge, its merge offer and a prompt entry's
  auto-Done read through it. A host that composes no Repositories answers nothing, and the badge
  draws as it did before it had a state.
- **Work's goals keep `IGoalPullRequestReader`,** whose adapter reads the contract and calls no
  `GitHubIntegration` member. GitHub reaches the goal rows and the stand-up only through
  Repositories (ADR 0097 §6).
- **The pane is Repositories' own screen,** in `Backlog.Modules.Repositories.UI` with
  `PullRequestStatusLines` (ADR 0085 §5). The shell answers what the pane asks of its window.
- **The shell composes the session card,** and `SessionPullRequestStatuses` and
  `PullRequestSubjects` stay in it, reading the contract. No module
  screen references another context's screen, so Sessions and Repositories form no cycle.
- **No module screen reads pull-request state from the GitHub adapter.** A `.UI` project reads it
  and runs its commands only through its own module's port. `Backlog.Modules.Work.UI` keeps its
  reference to `Backlog.Infrastructure.GitHub` for issues and settings alone.
- **Work publishes `ITaskLookup`,** the reverse edge: the task a session names, the task a pull
  request names, and every pull request the tasks link. `TaskLookup` answers it over the candidates
  `ITaskLookupCandidates` supplies, with `PullRequestTaskMatching` beside it. `ShellTaskReferences`
  and `WorkInProgressReader` ask it, and read no Work screen state.

Out of scope: the pull-request activity history the Dashboard and Productivity read through
`IActivitySource`, which asks a different question from readiness, and the herdr plugins' readers —
the Reviews mode of `herdr-ide` and the project manager of `backlog-herdr` — which ask the `gh` CLI
outside the desktop app.

## Why

```meta
```

- **Archived is set once and travels,** so every paired device agrees, and Unarchive restores the
  row's place in every view with nothing re-entered.
- **Each repository is called as its own account,** and a refusal names the login rather than a call
  going out as the wrong identity.
- **A copied settings folder carries no usable key,** and the files stay readable for diagnosis.
- **A relabel orphans nothing,** and an old alias still written somewhere resolves.
- **One pull request reads the same everywhere,** from one cache asked once a minute, and archived
  repositories are skipped in one place.

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| Remove plus the Removal Record to retire a repository | It drops the settings, leaves the tasks under no repository and makes the devbook Unavailable, and none of that comes back. |
| A per-device hide that never syncs | The reads and their failures keep running on every other device. |
| Inferring archived, or a rename, from GitHub | GitHub archives for its own reasons, and a deleted or unreachable repository carries no such field. |
| Writing a connected target's enabled setting to pause it | It loses the person's setting and pauses the target on one device only. |
| Switching the active login with `gh auth switch` | It rewrites `gh`'s `hosts.yml`, which terminals, VS Code and other windows also read. |
| Running `gh api` with `GH_TOKEN` injected | A process per call, `gh`'s error text instead of the mapped messages, and `gh` made a hard dependency. |
| Storing a token taken from `gh` | A stale secret on disk. |
| The account list in the registry, its tokens in `github.json` keyed by login | One row split across two files, and a partial write leaves it inconsistent. |
| `alias = owner/repo as login` in the repository grammar | Five parsing sites for a value better picked from a list. |
| Plaintext under the OS profile's file permissions | They stop other accounts only; the file still leaves in backups, bundles and copies. |
| Sealing the whole settings file | People and the diagnose procedure read the non-secret settings. |
| Windows Credential Manager | An entry per secret through P/Invoke, harder to reach from unit tests, and DPAPI was already in use. |
| Rewriting every alias-keyed store at rename time, and nothing more | It reaches this device's local stores only, and a lagging device's later write is orphaned. |
| Keying every store by the repository's id | It migrates every store on every device, changes every devbook subject id, and person-authored text still needs an alias resolver. |
| Relabelling a custom alias on a rename | The person decided a custom alias stays. |
| A Pull Requests context of its own | It would ask the registry on every read; the owner chose Repositories on 2026-10-29. |
| Pull-request state left in Sessions | Sessions owns no work item and has no command, yet the pane merges and re-runs. |
| The shell as owner, sharing only a cache | The verdict and the task row's badge could still disagree. |

## Consequences

```meta
```

- **Consumers in several contexts filter on one field,** and a new reader of the registry has to
  read it too.
- **An older build unarchives everywhere** (§1), and GitHub's archived state and Backlog's can
  disagree until the person archives.
- **"Archived" names both a repository state and a task status;** the domain chapters keep them
  apart on the `Repository` entity.
- **A bound repository fails until its account has a credential on this machine,** and the default
  path holds a borrowed token in memory for up to five minutes.
- **Moving to a new machine, or a Windows profile reset, means entering the keys again.** The backup
  holds the database only (ADR 0086 §14), and rotation stays manual.
- **Until the registry arrives, a device may show re-keyed data under no repository,** or after a
  swap under the other one. A write a lagging device makes under a swapped alias lands on the
  repository holding that alias now.
- **Two devices relabelling at once keep both moves, but one relabel is undone,** and the cursor
  compares device clocks. A lost cursor can replay a swap.
- **A person who kept the old name as the alias on purpose loses it once** to §3's start-up pass,
  and a merge made before alias moves may be relabelled the same way.
- **The phone's notification filter keeps the old alias** until the person picks again, because the
  phone keeps no registry. Alias moves, like Rename Records, are never pruned.
- **Repositories' subject is wider:** the health of repositories and the readiness of their pull
  requests. If the two pull apart, the second becomes its own context.
- **The side panel still reads sessions outside `ILinkedSessionStates`**
  ([TDR 0004](../tdr/0004-the-side-panel-reads-sessions-outside-ilinkedsessionstates.md)).

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-23 | §9 names the module's projects as built: `.Contracts`, one file per use case, and `.UI` with the pull requests pane and the settings pages. | Plan `backlog-solution-refactor`, entry `reimport-renumbered-guidelines`: the module changed shape after §9 was written. |
| 2026-12-23 | §9 and §11: the pull requests pane and `PullRequestStatusLines` move from the desktop shell to `Backlog.Modules.Repositories.UI`. Who owns pull-request state is unchanged. | ADR 0085 §5 gives the pane to its context. |
| 2026-12-21 | Out of scope names both herdr plugins: the Reviews mode is `herdr-ide`'s, the project manager `backlog-herdr`'s. The decision is unchanged (was ADR 0042, as amended on `main`, `739bd4d8c`). | The herdr plugin was split into the IDE and Backlog's skills. |
| 2026-12-20 | One record for the repository registry, merging ADRs 0029, 0030, 0031, 0042 and 0060. The module is named `Repositories`, as built, where ADR 0042 said Repository Management; `SettledPullRequestStore` sits in the Repositories adapters. ADR 0031's "the session source still reads the two default folders" is gone: it reads the desktop app's store and herdr's folders too. Each record's verification list is left to its tests. Also left to the domain chapters: no feature switch gates archive, Remove stays the edit for a repository to forget, an unopenable envelope logs nothing, and the header scope follows a relabel at its next filter. | Plan `backlog-solution-refactor`. |
| 2026-12-19 | Out of scope gains the herdr plugin's pull request readers (was ADR 0042). | Plan `herdr-menu-modes` added readers outside the desktop app. |
| 2026-12-03 | Which rename relabels moved to the registry's invariants (was ADR 0060); what each pane does with an archived repository moved to the requirements (was ADR 0029); goal pull requests are read by Work's goals (was ADR 0042). | A record keeps the architecture only; Goals merged into Work (ADR 0097). |
| 2026-11-25 | A device key replaces the sync device credential, which stays for a device with no key store (was ADR 0030). | ADR 0093 §16. |
| 2026-11-24 | Alias moves amended as built: no subject tombstone, a local direction map, edit and backstop stamps, a cursor per store, moves merged as a union (was ADR 0060). | The build settled what the proposal left open. |
| 2026-11-24 | A renamed repository takes its new name as its alias, and its data follows (was ADR 0060). | A renamed repository kept answering to its old name. |
| 2026-11-19 | The legacy Claude flat file, the legacy GitHub global token and the registry carry-over are no longer read (was ADR 0030). | Every install had run v0.1.149 or later; PR #1910. |
| 2026-11-12 | The MCP token exception is closed by grants (was ADR 0030). | ADR 0093 §10. |
| 2026-11-03 | The status gains Review requested (was ADR 0042). | PR #1637, so a row can say "your review". |
| 2026-11-02 | Pull-request ownership accepted as built in PR #1617; only the end state is persisted (was ADR 0042). | The record still called itself proposed. |
| 2026-10-29 | Repositories owns pull-request state (was ADR 0042). | One pull request was read five ways. |
| 2026-10-15 | An archived repository stays in the registry (was ADR 0029). | A retired repository failed on every refresh, and Remove forgot it. |
| 2026-10-15 | Every stored credential goes through the OS-protected envelope (was ADR 0030). | Three stores wrote bearer keys in plaintext; issue #753. |
| 2026-10-13 | An unbound call borrows the CLI's token, in memory only (was ADR 0031). | A `gh api` process per call cost 100 to 300 ms. |
| 2026-09-16 | GitHub calls resolve their account per repository, and a `gh` token is never stored (was ADR 0031). | Calls for another owner's repositories came back 404. |
