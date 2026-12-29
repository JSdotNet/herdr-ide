# Architecture Decision Records

```meta
index: root
```

One record per concern, each describing the choice as it stands. The plugin's files also cite "local
ADR" numbers from before the move. Those are Backlog's records, unless the number is listed here.

| Record | Standing choice |
| --- | --- |
| [0001](0001-repository.md) | The herdr IDE lives in its own repository, with its own marketplace |
| [0002](0002-error-reporting.md) | The herdr IDE files redacted public issues for its own errors, once a person switches that on |
| [0003](0003-mods.md) | A mod is one folder that imports only from itself, with its logic outside `main.js` |
| [0004](0004-runtime.md) | Plain JavaScript on Node without a build or packages; PowerShell 7 starts programs |
| [0005](0005-outside-calls.md) | Every call to another process has a time limit, and a refusal is kept apart from a fault |
| [0006](0006-tests.md) | `node --test`, with a proof for each of the three safety rules |
| [0007](0007-backlog-as-a-setting.md) | Each kind of Backlog data, and each skill herdr starts, is a setting per person |
| [0008](0008-project-manager-gates.md) | herdr-ide answers delivery gates itself, and a person may hand Personal Validation to the project manager, per repository |
