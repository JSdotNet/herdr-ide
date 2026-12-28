# The IDE runs on Node without a build, and PowerShell starts programs History

```meta
related: [".devbook/architecture/adr/0004-runtime.md"]
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-25 | CI checks names with TypeScript, its only installed package. | No test runs a `main.js`. The check found four of four planted mistakes, the tests one. |
| 2026-12-25 | Plain JavaScript on Node, with PowerShell 7 for starting programs. | The constraint was known, but not the reasons or the split between the two. |
