# herdr-board

```meta
index: root
type: context
c4: [system.board]
code: [samples/herdr-board]
related: [.devbook/architecture/05-building-block-view.md, .devbook/architecture/10-quality-requirements.md#a-simulated-plan-step-is-short]
```

herdr-board is a board of cards to rehearse plan runs on. A rehearsal needs a real application to
change, and this one is small enough that a change to it takes minutes.

**Inside the boundary:** the cards, and the page that shows them.

| Outside it | Who answers it |
| --- | --- |
| Running the plan, its steps and their sessions | The `backlog-herdr` plugin and the herdr IDE |
| Editing cards on the page | Nobody: a card changes only in `cards.json` |

## Ubiquitous Language

```meta
type: ubiquitous-language
```

### Card

```meta
type: term
```

One piece of work on the board. It has a title, an owner and a state.

### Owner

```meta
type: term
```

Who the card belongs to, by name.

### State

```meta
type: term
```

How far the work on a card is: `todo`, `doing` or `done`.
