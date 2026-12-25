# The herdr IDE reports its own errors as public issues

```meta
date: 2026-12-25
c4: [system.ide]
c4-touches: [github]
related: [.devbook/arc42/01-introduction-and-goals.md#goal-fast-iteration, .devbook/arc42/adr/0001-repository.md]
```

The herdr IDE keeps each of its errors on the person's machine, and files a redacted issue per distinct
error in JSdotNet/herdr-ide. It files without asking each time, and only for a person who switched it on.

## Why

```meta
```

- **Errors are lost today.** A mod shows an error in its pane or ignores it, and a failed script leaves
  its message in a terminal that closes. Nobody can fix what was never written down.
- **An issue is where a fix starts.** The scheduled issue sweep reads this repository's open issues and
  drafts pull requests for them, so a filed error needs no second list.
- **The repository is public.** An error can hold paths, prompts, and the names of private repositories
  and accounts. Deleting an issue later does not take back what others have already read.
- **The person is the bottleneck.** An error that waits for approval stops the loop. Limits that a test
  can prove replace that approval.
- **Others install this plugin.** The marketplace is public, so another person's errors must not leave
  their machine unless they chose that.

## Rejected

```meta
```

- **The person approves every issue.** The errors would pile up unread, as they do now. A first period of
  local drafts gives the same insight before anything is filed.
- **A private repository with full detail.** Issues and fixes would live in two places, and the sweep
  would need a second setup.
- **An error-tracking service.** It adds an account and a dependency, and sends full errors to a third
  party.
- **An issue for every failed tool call.** Most failures in a session belong to the work done there, not
  to the IDE.

## Consequences

```meta
related: [.devbook/arc42/05-building-block-view.md#the-herdr-ide]
```

**One script talks to GitHub.** Mods, hooks, the launcher and the installer only write a local record.
The script that files is the one place where the limits below hold.

| Limit | What it means |
| --- | --- |
| Off by default | Without the person's own switch, nothing is recorded or sent |
| Fixed fields | An issue holds the component, operation, error kind, cleaned message, plugin stack frames, versions and counts |
| Doubt holds | An issue that still contains a known name, account, repository or home path stays local |
| One issue per error | A repeat updates the issue; an error that returns after its fix reopens it |
| Daily limit | At most five new issues a day |
| Only the IDE's own errors | herdr's faults, API failures and expected refusals are left out |

**Redaction can fail.** A private name that no rule knows can still reach a public issue. The person
accepts that risk by switching the reporting on.

**Some issues say too little.** The full error stays on the person's machine, so a fix sometimes has to
wait until they add the detail.

**An unattended agent reads error text.** The sweep treats an issue as data and opens draft pull requests
only. A person still merges every fix.

**A fix has to raise the plugin's version.** The script compares versions to tell an error that returned
from an installation that is out of date.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-25 | The IDE files redacted issues for its own errors, without asking for each one. | Errors were lost before anyone could fix them. |
