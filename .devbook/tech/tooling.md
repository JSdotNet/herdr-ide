# Tooling

```meta
rating: adopted
```

What builds, checks, and governs the repository.

## GitHub Actions

```meta
rating: adopted
type: service
```

- **Used for** — Running the devbook check on every pull request that touches a chapter.
- **Why** — The repository is hosted on GitHub.

## Node.js

```meta
rating: adopted
type: runtime
```

- **Used for** — Running the devbook check, on a machine and in the workflow.
- **Why** — The check is plain JavaScript and installs no package.
