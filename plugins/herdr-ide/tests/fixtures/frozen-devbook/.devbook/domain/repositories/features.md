# Repositories

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## Repository registration

```meta
type: feature
related: [.devbook/domain/repositories/scenarios.md#retire-a-repository-and-bring-it-back]
```

Register the repositories the product works with:

- record each one's metadata: name, clone path, language, team, GitHub URL and type;
- register a repository with a local clone, or remote-only;
- discover repositories automatically from configured folders;
- track when each was last scanned.

### Repository registry configuration

```meta
type: sub-feature
related: [.devbook/domain/work/features.task.md#multi-repo-targeting, .devbook/domain/devbook/features.md#repository-devbook-areas]
```

Maintain the [registry](domain.md#repository-registry) of repositories the app acts on, each known by a short [alias](domain.md#repository-alias) that tasks file themselves against. One list shows the working set: per repository its alias and colour, its clone on this machine, its devbook, and its account. Each repository is set up under its own row, where a new one opens.

### Following a repository rename

```meta
type: sub-feature
related: [.devbook/domain/repositories/requirements.md#following-a-repository-rename, .devbook/domain/repositories/domain.md#repository, .devbook/domain/repositories/domain.md#repository-alias, .devbook/domain/repositories/domain.invariants.md#invariant-a-rename-relabels-only-an-alias-that-is-still-its-old-name, .devbook/domain/work/features.task.md#multi-repo-targeting, .devbook/domain/inbox/features.md#per-item-triage-actions, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md]
```

Rename a repository when its owner or name changes on GitHub, so what was filed against it follows instead of naming a repository nobody holds. Renaming onto another registered repository merges the two. [The registry](domain.md#repository-registry) tells its seven edits apart. A [Rename Record](domain.md#rename-record) bridges the two routes to another workspace:

```mermaid
sequenceDiagram
    participant A as Workspace A
    participant Folder as Workspace folder (registry)
    participant Feed as Sync service (entries)
    participant B as Workspace B

    A->>A: rename me/old to me/new, re-point the entries
    A->>Folder: renamed registry, with its rename record
    A->>Feed: re-pointed entries
    Folder->>B: renamed registry arrives first
    B->>B: an entry still names me/old
    B->>B: the record resolves me/old to me/new
    B->>B: next start: re-point the entry itself
    Feed->>B: re-pointed entries arrive, already followed
```

### Archiving a repository

```meta
type: sub-feature
related: [.devbook/domain/repositories/scenarios.md#retire-a-repository-and-bring-it-back, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/domain/repositories/domain.md#archived-repository, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md]
```

Quiet a repository nobody works on any more without forgetting it, as removal would. An [archived repository](domain.md#archived-repository) keeps its identity, settings, tasks and devbook, and leaves GitHub reads, the scope and the pickers until Unarchive. A person [archives it from its row](requirements.md#requirement-archive-and-unarchive-are-offered-on-the-repositorys-row) and [settles its open tasks](requirements.md#requirement-archiving-offers-to-move-or-drop-the-open-tasks).

### Repository identity colour

```meta
type: sub-feature
related: [.devbook/domain/repositories/requirements.md#repository-identity-colour, .devbook/design/color-scheme.md#band-identity-tokens, .devbook/domain/work/features.plan.md#telling-one-project-from-another-at-a-glance]
```

Give each registered repository one colour, so a workspace holding several reads one project at a time. The colour belongs to the repository, not a screen, so a project wears it wherever it shows. It is one the design system sanctions, placed automatically until a person picks one. The alias stays the identifier, as two repositories may share a colour.

### Repository devbook folder settings

```meta
type: sub-feature
related: [.devbook/domain/devbook/features.md#repository-devbook-areas, .devbook/domain/devbook/features.md#review-folders, .devbook/domain/devbook/requirements.md#repository-devbook-areas, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md, .devbook/domain/repositories/requirements.md#evidence-source, .devbook/domain/repositories/requirements.md#repository-devbook-folder-settings, .devbook/arc42/adr/0088-what-rides-the-task-feed.md]
```

Decide, per repository, which devbook folders the product reads and where they live, in the local clone or, without one, a branch on GitHub. The same card lists its [review folders](../devbook/domain.md#review-folder), read for review beside the devbook, and its [evidence source](requirements.md#evidence-source), where its test runs and screenshots are published.

## Package and dependency tracking

```meta
type: feature
depends-on: [.devbook/domain/repositories/features.md#repository-registration]
```

Keep track of each repository's dependencies:

- scan dependency files and parse package versions and constraints;
- track transitive dependencies;
- detect outdated packages against their registries, including custom feeds;
- alert on critical or security patches.

## Technology stack inventory

```meta
type: feature
depends-on: [.devbook/domain/repositories/features.md#repository-registration]
related: [.devbook/domain/repositories/features.md#portfolio-technology-adoption]
```

Detect for each repository:

- primary languages;
- framework versions;
- build tools;
- runtimes;
- use of Docker, Kubernetes and the cloud.

A person can also tag a repository with technologies of their own.

## GitHub integration

```meta
type: feature
```

Read each repository's GitHub side:

- metadata: stars, forks, last commit, branch protection;
- open issues and pull requests, and their age;
- whether the repository looks unmaintained;
- the status of its GitHub Actions CI/CD runs.

GitHub keeps an archived mark of its own on a repository, and an archived GitHub repository stays readable. Backlog [suggests archiving](requirements.md#requirement-archiving-is-suggested-and-never-inferred) the repository rather than copying that mark.

The open pull requests counted here for health are those whose [status](#pull-request-status) and [readiness](#pull-request-readiness) this context publishes. Health counts them per repository; readiness says what each is waiting on.

### GitHub access resolution

```meta
type: sub-feature
related: [.devbook/domain/work/features.task.md#projection]
```

Reach GitHub through whichever credential the machine already has: a signed-in GitHub CLI first, so the product stores no credential, else a per-repository personal access token. An on-demand check says which route is in use and whether it works. Tokens stay outside the backlog folder, so the backlog stays safe to sync or commit.

## Pull request status

```meta
type: feature
related: [.devbook/domain/repositories/requirements.md#pull-request-status, .devbook/domain/repositories/features.md#pull-request-readiness, .devbook/domain/work/features.goals.md#pull-request-status, .devbook/design/color-scheme.md, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md]
```

See whether a pull request can merge without opening it. Repositories publishes one [pull request status](domain.md#pull-request-status) per pull request it reads, and every screen showing one draws from it: the [pull requests pane](#pull-request-readiness), a goal's rows in the [Goals view](../work/features.goals.md#pull-request-status), and the open pull requests among a task's linked work.

Beside the number sit two marks, checks passed over total and approvals over required, then a "your review" label [when the pull request asks for yours](requirements.md#requirement-a-pull-request-asking-for-your-review-says-so). [Its requirements](requirements.md#pull-request-status) say what each mark reads and when it is left out.

## Pull request readiness

```meta
type: feature
feature-flag: .devbook/domain/repositories/context.md#pull-requests
related: [.devbook/domain/repositories/requirements.md#pull-request-readiness, .devbook/domain/repositories/features.md#pull-request-status, .devbook/domain/sessions/features.md#the-detail-of-one-session, .devbook/domain/sessions/features.md#the-work-a-run-is-linked-to, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md]
tests: [unit:dotnet:Backlog.Modules.Repositories.UnitTests.UI.PullRequests.PullRequestsPaneTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestVerdictTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestLabelFilterTests, unit:dotnet:Backlog.Infrastructure.GitHub.UnitTests.GitHubClientHeadChecksTests, unit:dotnet:Backlog.Infrastructure.GitHub.UnitTests.GitHubIntegrationPullRequestListTests]
```

Follow each open pull request of the registered repositories to its merge, whether a session, a delivery run or a person opened it. The pull requests pane is a triage list grouped by [lane](#lanes-that-filter-the-list), each row giving [one verdict](#one-verdict-per-pull-request) on what it waits on, so a reader scanning twenty need not open each. The one picked opens in [a detail panel](#the-detail-panel-of-a-pull-request) beside the list.

Open and Recently merged views, a Mine or Everyone's choice and a per-repository label filter narrow the list, and a pin keeps a pull request in view. A stacked pull request says which one merges first. [Its requirements](requirements.md#pull-request-readiness) say what each row shows.

### Lanes that filter the list

```meta
type: sub-feature
related: [.devbook/domain/repositories/features.md#one-verdict-per-pull-request, .devbook/domain/repositories/requirements.md#pull-request-readiness]
tests: [unit:dotnet:Backlog.Modules.Repositories.UnitTests.UI.PullRequests.PullRequestsPaneTests]
```

Four lane tiles, Needs you, Ready to merge, Waiting and Drafts, count the pull requests in each lane and say what put them there, such as "conflicts · failing checks". Pressing one narrows the list to that lane. Mine says whose pull requests to look at, a lane which to look at first, so the two combine.

### One verdict per pull request

```meta
type: sub-feature
related: [.devbook/domain/repositories/domain.md#readiness-verdict, .devbook/domain/repositories/requirements.md#pull-request-readiness, .devbook/design/color-scheme.md]
tests: [unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestVerdictTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestStacksTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestMergesTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.UI.PullRequests.PullRequestsPaneTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.SessionPullRequestStatusesTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.PullRequestVerdictAcrossScreensTests]
```

Give each open pull request one [readiness verdict](domain.md#readiness-verdict) rather than a row of badges, because a reader acts on one thing at a time. Where several apply, the one that blocks the most wins: a conflict before failing checks, failing checks before review. The verdict sets the row's lane, its chip and its banner's acts.

### The detail panel of a pull request

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#the-detail-of-one-session, .devbook/domain/repositories/requirements.md#pull-request-readiness]
tests: [unit:dotnet:Backlog.Modules.Repositories.UnitTests.UI.PullRequests.PullRequestsPaneTests, unit:dotnet:Backlog.Infrastructure.GitHub.UnitTests.GitHubClientHeadChecksTests]
```

Pick a pull request to see what stands between it and its merge in one place. A banner gives its verdict and the act that fits. Below it sit a merge-readiness list of checks, review, up to date and mergeable, then its checks with failures first, its latest published evidence, its stack, and the task and session behind it.

### Re-run failed

```meta
type: sub-feature
related: [.devbook/domain/repositories/requirements.md#pull-request-readiness, .devbook/domain/repositories/domain.md#merge-command]
tests: [unit:dotnet:Backlog.Infrastructure.GitHub.UnitTests.GitHubClientHeadChecksTests, unit:dotnet:Backlog.Infrastructure.GitHub.UnitTests.GitHubIntegrationPullRequestListTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestVerdictTests, unit:dotnet:Backlog.Modules.Repositories.UnitTests.PullRequestCommandTests.Each_command_acts_once_reads_its_repository_again_once_and_says_what_changed]
```

```mermaid
flowchart TD
    Failed["A failed check is a GitHub Actions run"] --> Offer["Failing checks offers Re-run failed"]
    Offer --> Ask["Each workflow run behind a failed check is asked once"]
    Ask --> Jobs["Its failed jobs and the jobs that depend on them start again"]
    Ask --> Read["The pane reads that one repository again"]
    Read --> Row["The row shows the checks running instead of failed"]
```

Re-run failed covers the most common way a check goes red without anyone's code being wrong: a runner that flaked. It sits in the detail panel's banner and covers GitHub Actions runs, the only checks this product can ask GitHub to run again. Handing a pull request to an agent stays with the person, in their own agent.

## Repository health scoring

```meta
type: feature
depends-on: [.devbook/domain/repositories/features.md#package-and-dependency-tracking, .devbook/domain/repositories/features.md#github-integration]
```

**Health scoring flow**

```mermaid
flowchart TD
    Scan["Repository Scan"] --> Packages["Package freshness"]
    Scan --> GitHub["GitHub metrics"]
    Scan --> Coverage["Test coverage"]
    Scan --> Security["Security alerts"]
    Packages --> Score["HealthScore (0-100)"]
    GitHub --> Score
    Coverage --> Score
    Security --> Score
    Score --> Action["Recommendations to Tasks"]
```

Compute a health score from package freshness, the GitHub issue and pull request backlog, test coverage and security alerts. Low-health repositories surface on their own, each with actionable recommendations.

## Technology trend analysis

```meta
type: feature
related: [.devbook/domain/repositories/features.md#portfolio-technology-adoption]
```

Aggregate package versions across repositories to see platform-wide adoption. The analysis surfaces deprecated technology still in use, recommends upgrades, and tracks how new libraries and frameworks are adopted.

## Portfolio technology adoption

```meta
type: feature
depends-on: [.devbook/domain/repositories/features.md#repository-registration]
related: [.devbook/domain/devbook/features.md#technology-view, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md]
```

Read the technology graph of every registered repository's devbook through
Devbook's reader, read-only, the way the Brain's Lobes atlas reads it. Across the
portfolio, see:

- which repositories use each technology, and at which version;
- a technology rated differently, or pinned to another version, from one
  repository to the next;
- each repository still on a technology its own technology graph rates hold or retired.

Each repository's ratings and versions stay in its own devbook: this feature
writes none and keeps no baseline of its own. It is planned and not built.

## Environment quick access

```meta
type: feature
related: [.devbook/domain/repositories/domain.md#environment, .devbook/domain/repositories/domain.md#environment-launch, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#1-the-bounded-contexts]
```

Open the places a repository runs from the repository itself, without digging through portals, terminal history or documentation. They are its local harness, development, staging and production, and its cloud dashboards. Environment folded into this context, so these are a registered repository's own [environments](domain.md#environment). It is built on the repository's card in Settings → Repositories.

### A repository's environments

```meta
type: sub-feature
```

Each registered repository lists its named environments, each with its launch link. Pinned ones come first, hidden ones stay out of the list until asked for.

### The no-repository group

```meta
type: sub-feature
```

A destination no repository owns, such as a cloud portal, sits in the [no-repository group](domain.md#no-repository-group) and is launched the same way.

### Safe access hints

```meta
type: sub-feature
```

An environment shows non-secret reminders of how to reach it, such as a tenant, a VPN, a profile or the credential store. It holds no password or token, only [where the credential is kept](domain.md#access-hint).

## Bulk operations

```meta
type: feature
depends-on: [.devbook/domain/repositories/features.md#repository-health-scoring]
related: [.devbook/domain/work/features.task.md#task-creation]
```

Act on many repositories at once:

- queue package updates;
- coordinate synchronized upgrades;
- run custom workflows through GitHub Actions;
- generate migration guides for major versions.
