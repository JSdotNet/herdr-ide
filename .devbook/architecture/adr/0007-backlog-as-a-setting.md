# Backlog data and the skills herdr starts are settings

```meta
date: 2026-12-29
c4: [system.ide]
c4-touches: [backlogApp, backlogHerdr, backlogTools]
related: [.devbook/architecture/02-constraints.md#backlog-is-reached-through-its-listener, .devbook/architecture/02-constraints.md#optional-plugins, .devbook/architecture/adr/0001-repository.md, .devbook/architecture/adr/0003-mods.md, .devbook/architecture/adr/0006-tests.md]
```

Everyone installs every mod, and the plugin `herdr-ide` is not split further. Each person sets which kinds
of data come from Backlog, and which skill herdr starts for each of five jobs. What a
person has not set follows from whether Backlog is set up on the machine. The scout, which looks for
improvements, is also off for each repository until the person turns it on there.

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
  and `gh`. The orchestrator, inbox and goals jobs work on Backlog's own data.
- **The scout is a skill of its own.** Backlog's project manager replaces the IDE's own, so a scout inside
  either one would be missing from the other.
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

**Five jobs that run a skill.** Each is set to the name of a skill or to `off`:

| Job | Starts as, with Backlog set up | Starts as, without Backlog |
| --- | --- | --- |
| Project manager | `backlog-herdr:project-manager` | `herdr-ide:project-manager` |
| Orchestrator | `backlog-herdr:orchestrator` | `off` |
| Tidy the inbox | `backlog-tools:tend-brain` | `off` |
| Track goals | `backlog-tools:track-goals` | `off` |
| Scout | `herdr-ide:scout` | `herdr-ide:scout` |

**The scout has a second switch.** Its job has the id `scout` and is set like the other four. Only the scout
also has a switch per repository, which is off until the person turns it on.

**The scout suggests and never builds.**

| It may | Limit |
| --- | --- |
| Read issues, pull requests, CI runs, local Claude sessions, token use, usage counts, and the data files a repository names in `.devbook/scout.json` | It never quotes a prompt the person typed in a suggestion, a brief or an artifact |
| Write its own memory under herdr's app home | It writes nothing to GitHub |
| Start a Shaping session after the person's yes | That session works the suggestion out in a private artifact and stops |

**The scout asks for data it lacks.** A suggestion can depend on a question that no source answers. The scout
then asks for the least data that would, one request at a time, and holds the suggestion back. A repository
names files in `.devbook/scout.json`, never commands, so it cannot make the scout run something.

**Usage counts are a separate choice.** The IDE can count the opened tool panes per day, on this machine
only. That has a switch of its own, which is off until the person turns it on.

- A day's file holds a number per tool pane and nothing else. It is deleted after 90 days.
- Only what the person opens counts, not a pane the IDE selects by itself.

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
- **A setting for the skill that runs an entry.** Only Backlog's `execute-plan` and orchestrator start
  entries. They always come with `run-plan-item`, because `backlog-herdr` depends on `backlog-tools`.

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

**The scout reads what the person typed.** Its sources include the prompts in local Claude sessions. That is
why it never quotes one, and why it is off until the person chooses it.

**A hook holds the scout only when Projects starts it.** [ADR 0006](0006-tests.md#why) states that rule. A
scout started by hand is held only by the text of its skill.

**A replacement skill keeps the contract of its job.** The README of `herdr-ide` states each contract.
herdr cannot check that a skill keeps it.

**Backlog's own skills stay tied to its app.** The orchestrator, project manager, `execute-plan` and
sequencer live in JSdotNet/Backlog and need the app, whatever is set here.

**Left out of this choice:**

- a source other than Backlog;
- moving the skills of `backlog-tools` to devbook or to a shared plugin;
- a replacement for any job but the project manager.
