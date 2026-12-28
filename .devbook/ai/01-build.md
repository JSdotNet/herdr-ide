# Build

```meta
rating: adopted
type: stage
related: [.devbook/architecture/01-introduction-and-goals.md#goal-fast-iteration]
```

How a change is planned, made and brought to a pull request.

## Plan Runs

```meta
rating: adopted
type: workflow
stage: [specify, code]
feeds: [".devbook/ai/02-check.md#plan-check: the merged plan"]
evidence: recorded
depends-on: [.devbook/tech/tooling.md#backlog-herdr, .devbook/tech/shared.md#claude-code]
related: [.devbook/domain/herdr-board/context.md]
date: 2026-12-24
```

A larger change is written as a plan in Backlog. The skill `execute-plan` then runs each entry in a session
and a worktree of its own, and each entry ends in a pull request into the plan's branch.

- **Used for** — work that splits into steps with their own acceptance criteria.
- **Adopted by** — the repository's owner, for the plans `+herdr-repo`, `+herdr-sources`,
  `+herdr-simulation` and `+plan-skills-to-devbook`.
- **Evidence** — the pull requests that close a plan, such as
  [JSdotNet/herdr-ide#45](https://github.com/JSdotNet/herdr-ide/pull/45), list the pull request of each entry.
- **Limits** — a person signs a plan off by merging its closing pull request. A plan is rehearsed on
  `herdr-board` first when the way of running plans itself changes.

## One Session per Change

```meta
rating: adopted
type: practice
stage: [code, verify]
evidence: recorded
depends-on: [.devbook/tech/shared.md#claude-code]
related: [.devbook/architecture/adr/0006-tests.md]
date: 2026-12-25
```

A smaller change is one Claude Code session on one branch. The session makes the change, runs the tests and
opens the pull request.

- **Used for** — a fix, a feature in one or a few mods, or a decision record.
- **Adopted by** — the repository's owner, for nearly every change outside a plan.
- **Evidence** — every commit since 2026-12-24 that is not a merge names Claude as co-author.
- **Limits** — a session cannot prove how a pane looks from its tests. A person, or a session that drives a
  separate herdr window, checks that in the running app.

## Delivery Flows

```meta
rating: retired
type: workflow
stage: [code, verify]
evidence: partial
depends-on: [.devbook/tech/shared.md#claude-code]
related: [.devbook/architecture/adr/0001-repository.md#why]
date: 2026-12-25
```

The skills `flow-code` and `flow-spec` carried a change through fixed phases, with a review and an approval
by the person. They are turned off here in `.claude/settings.json`.

- **Used for** — changes to this repository until 2026-12-25.
- **Adopted by** — nobody since [JSdotNet/herdr-ide#13](https://github.com/JSdotNet/herdr-ide/pull/13).
- **Evidence** — a `flow-code` run took 23 minutes as the median in the Backlog repository, against the
  [goal](../architecture/01-introduction-and-goals.md#goal-fast-iteration) of a change within minutes.
- **Limits** — without the flows, no change gets a separate review session by default.
