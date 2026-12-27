# A call to another process has a time limit, and its failure is never silent History

```meta
related: [".devbook/architecture/adr/0005-outside-calls.md"]
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-25 | herdr's own limit on `exec` counts. | The first version wrongly said those calls had none. |
| 2026-12-25 | A limit in the calling module, no repeated writes, refusals apart from faults. | Several mods worked around the same missing limit. |
