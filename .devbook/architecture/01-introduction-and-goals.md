# 01. Introduction and Goals

```meta
related: [.devbook/architecture/03-context-and-scope.md, .devbook/architecture/adr/0001-repository.md]
```

The herdr IDE turns the herdr desktop app into a workspace for AI coding sessions. The person who
runs those sessions starts them, follows them, answers their questions and reviews their pull requests in one window.

## What it offers

```meta
related: [.devbook/architecture/05-building-block-view.md, .devbook/architecture/adr/0007-backlog-as-a-setting.md]
```

| Part | What the person gets |
| --- | --- |
| Layout | One window: the top bar, the menu, the running session, the tool panes and the queue |
| Mods | The content of each area, such as a session's chat, its diff and its delivery run |
| Launcher | Claude Code sessions that return to the same conversation after a reboot |
| Pull request walkthrough | A teammate's pull request explained in ordered steps, before the review |
| Pull request review | Drafted remarks on a pull request, which the person approves or rejects |
| Project manager | A regular report on one repository: sessions that wait, open pull requests and a suggested merge order |
| Scout | Suggested improvements for one repository, each with its evidence, once switched on there |

None of these skills posts anything. Only the remarks the person approved go to GitHub, as one review.

## Goal: fast iteration

```meta
related: [.devbook/architecture/10-quality-requirements.md, .devbook/architecture/adr/0001-repository.md]
```

A change to the IDE should be tried, checked and corrected within minutes. That was not possible
while the IDE lived in the Backlog repository, where every change paid for Backlog's whole delivery:

| Step in Backlog | What it cost |
| --- | --- |
| A `flow-code` run, the delivery flow for a code change | 23 minutes, as the median |
| The .NET job in CI | Up to 28 minutes |
| QA | A start of Aspire, which runs the whole Backlog application |

The [quality requirements](10-quality-requirements.md) set the times that replace these.
