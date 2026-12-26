# Requirements

```meta
type: requirements
```

> What the board promises to someone who opens it.

## Showing the board

```meta
type: requirements
related: [.devbook/domain/herdr-board/features.md#showing-the-board]
```

### Requirement: Every card is shown

```meta
type: requirement
tests: [integration:node:samples/herdr-board/board.test.mjs#A person opens the board]
```

The board SHALL show every card in `cards.json` with its title, owner and state, under the heading "Herd board".

#### Scenario: A person opens the board

- **Given** `cards.json` holds several cards
- **When** a person opens the board
- **Then** the page has the heading "Herd board"
- **And** each card appears under it with its title, owner and state

### Requirement: The board has a known port

```meta
type: requirement
tests: [seam:node:samples/herdr-board/board.test.mjs#PORT is not set]
```

The board SHALL be served on port 4317, or on `PORT` when set.

#### Scenario: PORT is not set

- **Given** `PORT` is not set
- **When** the board's server starts
- **Then** the board is served on port 4317

### Requirement: Card count

```meta
type: requirement
tests: [integration:node:samples/herdr-board/board.test.mjs#A person sees the card count]
```

The board SHALL show how many cards it holds.

#### Scenario: A person sees the card count

- **Given** `cards.json` holds five cards
- **When** a person opens the board
- **Then** `5 cards` shows under the heading
