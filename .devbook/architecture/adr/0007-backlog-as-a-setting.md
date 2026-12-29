# Backlog data and the skills herdr starts are settings

```meta
date: 2026-12-26
c4: [system.ide]
c4-touches: [backlogApp, backlogHerdr, backlogTools]
related: [.devbook/architecture/02-constraints.md#backlog-is-reached-through-its-listener, .devbook/architecture/02-constraints.md#optional-plugins, .devbook/architecture/adr/0001-repository.md, .devbook/architecture/adr/0003-mods.md]
```

Everyone installs every mod, and the plugin `herdr-ide` is not split further. Each person sets which kinds
of data come from Backlog, and which skill herdr starts for each of four jobs. What a
person has not set follows from whether Backlog is set up on the machine.

## Why

```meta
```

- **Not everyone has Backlog.** The marketplace is public, and `herdr-ide` needs no other plugin. Someone
  without Backlog should see no message about it.
- **A person may want only part of Backlog.** One setting for everything could not keep the questions and
  drop the queue.
- **Most of the IDE does not need Backlog.** The diff, the devbook, the plan file and the reviews
  read herdr's own files, git and GitHub.
- **Watching a repository needs no Backlog.** Sessions and pull requests can be read through herdr, `git`
  and `gh`. The other three jobs work on Backlog's queue, inbox and goals.
- **The setting is a word, not a switch.** Another source can then be added without changing what people
  have saved.

**Four kinds of data.** Each is set to `backlog` or `off`:

| Kind | What it holds |
| --- | --- |
| `questions` | The open questions, and the person's answers to them |
| `entries` | The plan entries behind the queue's requests |
| `queue` | The session requests, the answers not yet delivered, and pausing or resuming the queue |
| `sessions` | The session titles and states that Backlog keeps |

The repository list, delivery runs, notes and chapters are herdr's own, so they have no such setting.

**Four jobs that run a skill.** Each is set to the name of a skill or to `off`:

| Job | Starts as, with Backlog set up | Starts as, without Backlog |
| --- | --- | --- |
| Project manager | `backlog-herdr:project-manager` | `herdr-ide:project-manager` |
| Orchestrator | `backlog-herdr:orchestrator` | `off` |
| Tidy the inbox | `backlog-tools:tend-brain` | `off` |
| Track goals | `backlog-tools:track-goals` | `off` |

**The starting value depends on the machine.** Backlog is set up when its app has written its
`settings.json` there. Every kind then starts as `backlog`, and otherwise as `off`.

- A choice the person saved always wins.
- An automatic `off` is never saved. Setting up Backlog later therefore turns on what was never chosen.
- A closed app, or a missing or revoked grant, still counts as set up. Those messages stay visible,
  because the person has to act on them.

## Rejected

```meta
```

- **Splitting the mods over a core plugin and a Backlog plugin.** That makes two products to install and
  test, and a person still cannot drop one kind of data.
- **A core set and a Backlog set in the installer.** It has the same two faults.
- **A setting for the skill that runs an entry.** Whatever starts an entry names that skill itself.
  Backlog's `execute-plan` and orchestrator come with the `run-plan-item` of `backlog-tools`. The
  `execute-plan` of `devbook-plan` comes with its own.

## Consequences

```meta
related: [.devbook/architecture/05-building-block-view.md#the-herdr-ide]
```

**`off` is silent.** The IDE makes no call to Backlog for that kind, and hides the parts that need it
instead of showing an error.

**One client keeps to the kinds.** `sources-settings.js` holds which Backlog tool belongs to which kind, and
`sources.js` makes every call by it. Each mod that calls Backlog carries a copy of both, because [a mod imports only from its own folder](0003-mods.md).

**The choice is kept per person,** in `<herdr app home>/backlog/sources.json`. No skill of Backlog reads
that file, so the list of [what those skills count on](0001-repository.md#consequences) does not grow.

**`herdr-ide` ships a small project manager.** It watches and reports through herdr, `git` and `gh`, and
answers the notes left on its own session. It decides nothing and never calls Backlog.

**A replacement skill keeps the contract of its job.** The README of `herdr-ide` states each contract.
herdr cannot check that a skill keeps it.

**Running a plan needs no Backlog app.** The `execute-plan` of `devbook-plan` runs it, through the skill
`session-host` of `herdr-ide`. That skill starts and follows the sessions in herdr. It also writes the plan file
from what `execute-plan` hands over, so the Plan tab and Projects show the plan.

**Backlog's own skills stay tied to its app.** The orchestrator, the project manager and the sequencer
live in JSdotNet/Backlog and need the app, whatever is set here.

**Left out of this choice:**

- a source other than Backlog;
- moving the skills of `backlog-tools` to devbook or to a shared plugin;
- a replacement for any job but the project manager.
