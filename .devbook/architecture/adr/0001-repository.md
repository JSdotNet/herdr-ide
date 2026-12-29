# The herdr IDE lives in its own repository

```meta
date: 2026-12-24
c4: [system.ide]
c4-touches: [backlogApp, backlogHerdr]
related: [.devbook/architecture/01-introduction-and-goals.md, .devbook/architecture/10-quality-requirements.md]
```

The herdr IDE lives in JSdotNet/herdr-ide and is installed from that repository's own marketplace,
`jsdotnet-herdr`. Backlog's own skills for herdr stay in JSdotNet/Backlog.

## Why

```meta
```

The IDE consists of scripts that run as written, without a build. In the Backlog repository, each change
to it still paid for delivering a .NET application:

- A `flow-code` run took 23 minutes, as the median.
- The .NET job in CI took up to 28 minutes.
- QA started Aspire, although no mod needs it.

Fast iteration on the IDE is the goal, and none of that work tells whether a mod is right. The
choice rests on two facts. The plugin `herdr-ide` runs without any other plugin, and it touches Backlog
only through a small contract, listed under [Consequences](#consequences).

## Rejected

```meta
```

- **Keeping the IDE in the Backlog repository.** Every change would keep paying the times above.
- **Moving the plugin `backlog-herdr` along.** Its skills work on Backlog's queue, gates and entries, so
  they change together with Backlog.
- **Checking the contract on every pull request.** A change in Backlog would then block unrelated work
  here.

## Consequences

```meta
related: [.devbook/architecture/02-constraints.md#optional-plugins, .devbook/architecture/10-quality-requirements.md#a-break-in-the-contract-with-backlog-is-found]
```

**Two plugins in two marketplaces.**

| Plugin | Repository | Marketplace | Depends on |
| --- | --- | --- | --- |
| `herdr-ide` | JSdotNet/herdr-ide | `jsdotnet-herdr` | No plugin |
| `backlog-herdr` | JSdotNet/Backlog | `jsdotnet-backlog` | `herdr-ide`, across the two marketplaces |

`backlog-herdr` keeps its four skills: the orchestrator, the project manager, `execute-plan` and the sequencer.

**What those skills may count on here.** Changing one of these needs a change in Backlog too:

- the launcher, `bin/start-claude.ps1` in herdr's app home, and the `# accepts:` lines that name its options;
- the settings files `agent-settings.json` and `quotas.json`;
- the plan file, which `execute-plan` writes and the IDE reads;
- the skill `session-host`, found by the name `devbook.session-host@1`, and the answers it gives by that contract;
- the line a note on a change sends to a session;
- the terminal labels `backlog.agent`, `backlog.entry`, `backlog.repository`, `backlog.request` and `claude.session`.

**A break shows late.** A change on one side can break the other without a red check on its pull
request. A weekly contract check limits that to a week. It covers five things only:

- the names of the Backlog tools the mods call;
- the words of the `run-stages` block that Backlog writes and the IDE reads;
- the plan file;
- the copies Backlog keeps of files whose original is here;
- the delivery lanes that both repositories copy from devbook, while they name the same release.

**The IDE owns its look.** Its colours and texts are its own. They follow no Backlog file, no check
compares them, and the two may drift apart.

**The history came along.** The plugin's commits were carried over from Backlog, so the reason for a
line can still be found here.

**Backlog's decision records stay Backlog's.** The plugin's files cite some of them as "local ADR".
They stay in JSdotNet/Backlog, and a change to one is made there.
