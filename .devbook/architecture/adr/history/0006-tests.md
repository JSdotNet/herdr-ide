# Tests run on Node's own runner, and each safety rule has a proof History

```meta
related: [".devbook/architecture/adr/0006-tests.md"]
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-29 | A fourth safety rule, for the scout, with its own proof. | The scout runs unwatched and reads issues that anyone can write. |
| 2026-12-25 | `node --test`, one claim per test, a proof for the three safety rules. | The way of testing was a habit without a record. |
