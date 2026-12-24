# Technology Graph

```meta
rating: candidate
```

What herdr-ide is built with. No application technology is chosen yet: the graph holds only what checks this devbook.

```mermaid
graph RL
  actions["GitHub Actions"]
  node["Node.js"]
```

## Layers

| File | Covers |
| --- | --- |
| [tooling.md](tooling.md) | What builds, checks, and governs the repository. |

## Rating ladder

| Rating | Meaning |
| --- | --- |
| `candidate` | The intended choice, not yet proved by real use. |
| `trial` | Being tried in a limited, reversible way. |
| `adopted` | In active use, and the default for its role. |
| `hold` | Kept, but not used for anything new. |
| `retired` | No longer used. Kept as a record. |

To extend the graph, add a chapter to the layer file that owns the technology, then add its node and its `depends-on` edges to the diagram in the same change.
