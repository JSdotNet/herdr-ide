# 03. Context and Scope

```meta
c4: [system]
related: [.devbook/arc42/01-introduction-and-goals.md, .devbook/arc42/02-constraints.md, .devbook/arc42/adr/0007-backlog-as-a-setting.md]
```

![System context](c4:context)

herdr-ide is responsible for what the person sees and does in the herdr window, and for how a Claude
Code session starts there. [Introduction and goals](01-introduction-and-goals.md) says what that offers.

| Outside it | Who answers it |
| --- | --- |
| Terminals, tabs and windows | herdr |
| The queue, plan entries, open questions and gates | The Backlog desktop app |
| Choosing and starting queued work, and running a plan | The `backlog-herdr` plugin |
| Watching a repository | The `backlog-herdr` plugin; without Backlog, the IDE's [own project manager](adr/0007-backlog-as-a-setting.md) |
| Tending the Brain and tracking goals | The `backlog-tools` plugin |
| The AI's work inside a session | Claude Code |
| Pull requests and their review threads | GitHub |
