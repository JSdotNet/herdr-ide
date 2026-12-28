# The sample app

```meta
rating: adopted
related: [.devbook/domain/herdr-board/context.md]
```

What `samples/herdr-board` adds to the [shared](shared.md) technologies.

## HTML and CSS

```meta
rating: adopted
type: language
related: [.devbook/domain/herdr-board/features.md#showing-the-board]
```

The board is one page with one stylesheet, served by a small Node.js server. It uses no framework.

- **Used for** — showing the cards.
- **Why** — a rehearsed plan step has to be [short](../architecture/10-quality-requirements.md#a-simulated-plan-step-is-short),
  so the app has nothing to install or build.
