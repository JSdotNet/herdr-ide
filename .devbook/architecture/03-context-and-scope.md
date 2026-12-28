# 03. Context and Scope

```meta
c4: [system]
related: [.devbook/architecture/01-introduction-and-goals.md, .devbook/architecture/02-constraints.md]
```

![System context](c4:context)

herdr-ide is responsible for what the person sees and does in the herdr window, and for how a Claude
Code session starts there. [Introduction and goals](01-introduction-and-goals.md) says what that offers.

| Outside it | Who answers it |
| --- | --- |
| Terminals, tabs and windows | herdr |
| The queue, plan entries, open questions and gates | The Backlog desktop app |
| Choosing and starting queued work, and running a plan | The `backlog-herdr` plugin |
| Tending the Brain and tracking goals | The `backlog-tools` plugin |
| The AI's work inside a session | Claude Code |
| Pull requests and their review threads, and this repository's issues | GitHub |
