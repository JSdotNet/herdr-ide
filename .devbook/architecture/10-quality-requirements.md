# 10. Quality Requirements

```meta
related: [.devbook/architecture/01-introduction-and-goals.md#goal-fast-iteration]
```

| Scenario | Limit |
| --- | --- |
| [A plugin change is checked in CI](#a-plugin-change-is-checked-in-ci) | 10 minutes |
| [A simulated plan step is short](#a-simulated-plan-step-is-short) | About 2 minutes of work |
| [A break in the contract with Backlog is found](#a-break-in-the-contract-with-backlog-is-found) | One week |

## A plugin change is checked in CI

```meta
```

Someone pushes a change to the plugin on a pull request. CI parses every module, checks the list of
pinned mods and runs all tests. It reports the result within 10 minutes, and a run that takes longer
fails.

## A simulated plan step is short

```meta
related: [.devbook/domain/herdr-board/context.md]
```

A plan run is rehearsed on the sample app `herdr-board` instead of on a real product. One step of that
plan takes a session at most about 2 minutes of work.

## A break in the contract with Backlog is found

```meta
related: [.devbook/architecture/adr/0001-repository.md#consequences]
```

Backlog or the IDE changes something the other one relies on. The weekly contract check compares the
two repositories and fails within a week of that change. It never runs on a pull request, so a change in Backlog
blocks no work here.
