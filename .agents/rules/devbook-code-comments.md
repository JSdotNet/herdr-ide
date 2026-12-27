---
name: devbook-code-comments
description: What a code comment carries in a repository that keeps a devbook — the member's contract and a short local reason — and how it links a devbook term, rule, invariant, or decision instead of retelling it.
---

# Code comments

The devbook keeps the terms, rules, invariants, and decisions; a comment keeps what is true
of the code in front of it. A comment that retells a chapter is a second copy, and the copy
drifts from the chapter the day either changes.

## A doc comment states the contract

An XML doc comment, JSDoc, a docstring, or any other doc comment says what the member means,
its units, and what `null` or empty means. That is all it must say.

It may add a local reason, at most three lines, where the code would otherwise invite a wrong
"fix" — the check that looks redundant, the order that looks arbitrary.

## Link a devbook concept, never retell it

A domain term, rule, invariant, or decision is one line that links it:

- a devbook path with its `#anchor`, the heading's slug as the chapter renders it —
  `See .devbook/domain/work/domain.md#human-turn`;
- or the repository's decision record by number and section — `See ADR 0012, Consequences`.

A member named after a devbook term means what the chapter says, and its comment links the
chapter rather than defining the term again.

When the devbook lacks the concept, write it into the devbook first, through the flow that
covers its folder — or under that folder's rule where no flow engine is installed — and then
link the comment to it.

## No history

What a member used to mean, what it was renamed from, and why it changed belong in the commit
message and the pull request. A comment says what is true now.

## Inline comments

An inline comment explains a non-obvious why: a constraint, a workaround, a reason for the
order. When the next line already says what it does, it carries no comment.

## What is checked

`build.mjs --check` resolves every link a comment introduces with *See* — `See`, `@see`,
`<see href=…>` — to the end of its sentence: the devbook file must exist, its `#anchor` must
be a heading the file renders, and an ADR number must name a record under
`.devbook/architecture/adr/`. A dead one fails the check. So write every link after *See*: a path
mentioned any other way is read as data and goes unchecked. The ADR's section name is not
checked; when a record's heading changes, search the code for the old one in the same change.
