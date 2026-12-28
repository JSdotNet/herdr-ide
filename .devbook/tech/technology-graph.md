# Technology Graph

```meta
rating: adopted
index: root
related: [.devbook/architecture/02-constraints.md#technical-constraints, .devbook/architecture/adr/0004-runtime.md]
```

This is what the repository builds with. The plugin installs no package, so most of the graph is what the
person's machine already has: herdr, Node.js, Claude Code and a few command-line programs.

## Layers

| File | Covers |
| --- | --- |
| [shared.md](shared.md) | What the IDE, the sample app and the tooling all use, and the programs that more than one of them calls |
| [ide.md](ide.md) | What only the herdr IDE runs on or starts |
| [board.md](board.md) | What the sample app `herdr-board` adds |
| [tooling.md](tooling.md) | Tests, checks, workflows and the plugins this repository is developed with |

## Graph

An arrow points at what a technology needs. The colour is its rating.

```mermaid
graph LR
  subgraph shared
    js[JavaScript]
    node[Node.js]
    claude[Claude Code]
    gh[GitHub CLI]
  end
  subgraph ide
    herdr[herdr-app]
    hc[hc]
    gpui[gpui-kit]
    mcp[Model Context Protocol]
    pwsh[PowerShell]
    python[Python]
    chrome[Headless Chrome]
  end
  subgraph board
    web[HTML and CSS]
  end
  subgraph tooling
    runner[Node test runner]
    ts[TypeScript]
    actions[GitHub Actions]
    codeql[CodeQL]
    deprev[Dependency Review]
    dependabot[Dependabot]
    dsl[Structurizr DSL]
    devbook[devbook]
    schedule[delivery-schedule]
    backlogHerdr[backlog-herdr]
  end
  node --> js
  herdr --> hc
  gpui --> herdr
  python --> chrome
  runner --> node
  ts --> node
  codeql --> actions
  deprev --> actions
  devbook --> claude
  devbook --> node
  schedule --> claude
  schedule --> devbook
  backlogHerdr --> claude
  backlogHerdr --> hc
  classDef adopted fill:#cde7c9,stroke:#3c7a35,color:#1c3a19;
  classDef hold fill:#f6d5c3,stroke:#a4512a,color:#4a2210;
  class js,node,claude,gh,herdr,hc,gpui,mcp,pwsh,web,runner,ts,actions,codeql,deprev,dependabot,dsl,devbook,schedule,backlogHerdr adopted;
  class python,chrome hold;
```

## How to read it

`rating` says how far a technology has got in this repository:

| Rating | Meaning |
| --- | --- |
| `candidate` | Intended, not yet used |
| `trial` | Tried in a limited way |
| `adopted` | In use, and the default for its role |
| `hold` | Kept, but not for new work |
| `retired` | No longer used |

A chapter has a `version` only where the repository pins one, or where a check records the one it ran on.

To add a technology, write its chapter in the layer that owns it, and add its node and arrows here in the
same change.
