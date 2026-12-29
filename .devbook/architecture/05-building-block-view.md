# 05. Building Block View

```meta
c4: [system]
related: [.devbook/architecture/03-context-and-scope.md, .devbook/architecture/adr/0001-repository.md]
```

![Containers](c4:containers)

The repository ships one plugin, `herdr-ide`. The sample app `herdr-board` is no part of the IDE: it
is a small, real application for [rehearsing plan runs](../domain/herdr-board/context.md).

## The herdr IDE

```meta
c4: [system.ide]
related: [.devbook/architecture/adr/0003-mods.md, .devbook/architecture/adr/0007-backlog-as-a-setting.md, .devbook/architecture/adr/0008-project-manager-gates.md]
```

![Components of the herdr IDE](c4:components)

Seven things hold for these components that the picture cannot show:

- **A shared module is copied, never imported.** herdr lets a mod import only from its own folder. What
  several mods need, the theme included, is copied into each, and a test keeps the copies equal.
- **The mods reach Backlog only through `sources.js`.** It is one of those shared modules. It reads which
  [kind of data](adr/0007-backlog-as-a-setting.md) each Backlog tool belongs to from `sources-settings.js`, a second
  one, and calls none for a kind that is off.
- **`manager-settings.js` keeps what a project manager may do.** This shared module reads and writes
  `backlog/project-managers.json` in herdr's app home: the person's choices per repository. Its original
  is in `backlog-factory`, and the project manager and sequencer skills hold copies. When the file cannot be read,
  Personal Validation and every question go to the person.
- **`gates.mjs` is the only way a project manager decides a gate.** The script belongs to the Project Manager
  Skill, and Backlog's project manager calls it too. It clears a gate that checks a fact. It approves
  Personal Validation only after the person handed it over, its own checks passed and a separate judge
  approved. Otherwise the gate stays with the person.
- **`steer.mjs` is the only way the project manager types into a session.** It answers a question that a line
  of the repository or of the session's task settles, and nudges a stuck session once. A question about a
  gate, an approval, a merge or a permission stays with the person.
- **`cleanup.mjs` is the only way the project manager removes something from the machine.** Once a session's
  agent has ended and its pull request is merged or closed, it removes the session's labelled Docker
  resources, its worktree and its tab. It forces nothing. A worktree with uncommitted or unpushed work
  stays, and so do the branch and the clone. The person can switch it off per repository.
- **The launcher marks review sessions and unattended sessions.** The hooks read that mark. A review
  session stays read-only, and a session not marked as unattended asks the person before it opens a
  pull request.

Who answers a delivery gate, the person or a project manager, is decided in
[ADR 0008](adr/0008-project-manager-gates.md).

The model is written by hand, because a generator could not find these relations in the code. The mods never
import each other: they meet through files, herdr's shared state and commands. A new mod is therefore
added to the model and to the table below in the same change.

The table says where each component lives in `plugins/herdr-ide`. Every `backlog-` name is a folder
in `mods/`.

| Component | Mods and files |
| --- | --- |
| Top Bar | `backlog-topbar` |
| Needs You | `backlog-notify` |
| Menu | `backlog-shaping`, `backlog-agents`, `backlog-projects` |
| Session Views | `backlog-chat`, `backlog-session`, `backlog-sessions` |
| Tool Panes | `backlog-changes`, `backlog-devbook`, `backlog-artifacts`, `backlog-delivery`, `backlog-evidence`, `backlog-factory` |
| Queue | `backlog-queue` |
| Agent Usage | `backlog-usage` |
| Reviews | `backlog-reviews` |
| Layout and Settings | `backlog-area`, `layouts/`, `mods.lock.json`, `scripts/install-mods.mjs` |
| Theme | `theme/` |
| Claude Launcher | `scripts/start-claude.ps1` |
| Session Hooks | `hooks/` |
| Error Reporter | `scripts/report-errors.mjs`, `scripts/error-record.mjs`, `scripts/error-draft.mjs`, `scripts/error-file.mjs`, and `unexpected.js` in each mod but `backlog-shaping` |
| Review Skills | `skills/pr-walkthrough`, `skills/pr-review` |
| Project Manager Skill | `skills/project-manager` |
| Sequencer Skill | `skills/sequencer` |
