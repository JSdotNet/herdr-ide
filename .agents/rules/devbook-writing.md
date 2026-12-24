---
name: devbook-writing
description: How a devbook chapter reads. Plain sentences a new team member understands on first read, and a diagram wherever a picture tells the story better than prose.
---

# Writing a devbook chapter

This file exceeds the 60-line body budget on purpose: it is the whole standard
`prose-check` reports against, and a convention stated by half reports the wrong sentence.
It also states the folder priority every folder rule points at, so the rank lives in one file.

A change's proposal and deltas follow this rule too, because a delta becomes a chapter.

Write a chapter for a person first: a new team member reading it without context. An agent
reads the same text, and plain sentences cost it less than packed ones.

This rule covers the prose and which folder keeps a fact. The folder's own rule says which
sections a chapter has, and `devbook-chapter-metadata.md` covers the `meta` block. Skills,
agents, and rules use a terser style meant for a model. Never copy that style into a chapter.

## One folder keeps a fact

Each folder answers its own question. When two folders hold the same text, the earlier folder
in this rank keeps it and the later one links to it.

| Rank | Folder | Its question |
| --- | --- | --- |
| 1 | `arc42/` | How is the system built and run, why this choice, and what is known to be wrong? |
| 2 | `design/` | How does it look and behave for a person? |
| 3 | `tech/` | What does it build on, at what version and rating? |
| 4 | `domain/` | What does the business mean, and what must hold? |
| 5 | `ai/` | How does the team work with AI? |

Four exceptions hold whatever the rank, and every other folder links to them:

- **A business rule** stays in `domain/`: a `### Requirement:` or `### Invariant:` chapter.
- **A term** its ubiquitous language defines stays in `domain/`. The `arc42/` glossary defines
  only words no bounded context owns, and links to the rest.
- **A bounded context's whitebox** stays in its `domain/<context>/context.md`: a module the
  repository writes is no `arc42/` building block. Which part is a building block, and which
  concept is cross-cutting, is decided in `devbook-arc42.md`.
- **How AI is used** stays in `ai/`: the practice, the stage, what a tool is used for, and the
  AI vocabulary. `tech/` keeps only an AI tool's version and rating.

**Why:** devbook's [Folder Priority](https://github.com/JSdotNet/devbook/blob/main/.devbook/arc42/adr/0088-chapter-schema.md#folder-priority)
decision.

### Loading a folder

No devbook folder is baseline context. Load only the chapters a task needs, then walk their
`related` and `depends-on` links. Never load a folder whole. The folder's own rule says which
tasks need it.

## The goal

Deliver information efficiently, in a form a person reads easily.

Use the fewest words that stay plain. A rewrite that grows a passage is wrong unless it adds a
fact. Diagrams and extra lines do not count against it: only words do.

Prefer a picture over text wherever the content has a shape, and put it at the top of the
chapter. Add an opening sentence only when the title and the folder's convention leave the
subject unclear. A section the folder rule requires first keeps its place.

## Show it first

When the `show-me` skill is available, follow it for every chapter except `domain.md` and its
`domain.<name>.md` splits, which keep the diagrams `devbook-domain.md` names. Without it, draw
a Mermaid diagram when a passage describes one of these:

| The passage describes | Use |
| --- | --- |
| Three or more steps in order, or a request passing between parts | `sequenceDiagram` or `flowchart` |
| Something that moves through states | `stateDiagram-v2` |
| Three or more parts and how they connect | `flowchart` or `classDiagram` |
| Options or items compared on the same points | a table |

A Mermaid diagram stays inside one architecture element: its states and its flow. A
diagram whose boxes are people, systems, containers, components, or deployment nodes, and the
relationships between them, is a view of the C4 model, embedded as `devbook-arc42.md` says,
whichever skill or row above asked for it. A chapter outside `arc42/` links to the section
that embeds the view. Only a repository without an `arc42/` folder draws one in Mermaid.

Put the diagram before the prose. A diagram or C4 view replaces its narration, so the prose
says only what it cannot show: why it works this way, the exceptions, and the limits. Never
narrate one box by box, and never convert one into steps that retell it. Keep a diagram to
about nine nodes, and split a larger one.

## Sentences

- Write full sentences with a subject and a verb. Give each sentence one idea in under
  about 25 words, and each paragraph six sentences at most.
- Stack at most three nouns: "the policy that retries a payment order run", not "payment
  order run retry policy".
- Open a section with its point. Background comes after.
- Use at most one dash per paragraph. Never chain clauses with dashes or write fragments
  such as "no X, no Y, no Z": write sentences or a bulleted list. A field line or a list
  item under a lead-in, below, are the only places a fragment stands.
- Use each term the glossary or ubiquitous language defines in that one meaning, never a
  synonym. Never coin a name, such as a "fill-run", unless the same change defines it there.
- Explain an abbreviation or code name at its first use in a chapter, or link to where it is
  defined.
- Use the active voice and name who acts: "Finance opens the gate", not "the gate is opened".
- Write in the language the chapter is in, as a native speaker would. Never carry English
  sentence structure into another language.
- Cut what the reader does not need: a closing summary, "note that", a hedge.

## Lists, fields, and tables

When a passage enumerates, list
it, and keep sentences for what connects the items. A list must not cost words: its items
repeat no subject and no lead-in, and a list longer than the sentence it replaces is wrong.

- Write a block's scope as labelled lists: **Owns**, then **Nested blocks** where it has
  them, one short item each. Write what lies outside it as a table of concern and owner.
- When sibling sections share one shape, such as one section per skill, open each with the
  same bold field lines as list items, such as `**Does:**`, `**Refuses:**`, `**Only writer
  of:**`, and `**Never:**`, labelled in the chapter's language. A field line may be a
  fragment. Leave out what its label already says, and keep only the words a plain reading needs.
- Keep a table cell to about 15 words. Cut first, and move only what the reader needs to the
  section below, with a link. Moved text never repeats the row's name or restates the row.
- Say a phrase that repeats across rows or sections once, as a column or one sentence before
  them, and leave it out of every row.
- Put the reason for a fact on its own `**Why:**` field line after it. A decision record keeps its
  reasoning in prose, because there the reasoning is the content.
- Use an arrow only for a sequence or a direction, such as `detect → plan → stamp`, and never
  in place of a verb.

```markdown
### update
- **Does:** detect → resolve → plan → migrate → materialize → stamp → verify, idempotently.
- **Refuses:** a repository without a stamp.
- **Why:** with no provenance, every file on disk would read as customized.
```

## Steps

Write a how-to as numbered steps. Open each with an imperative verb, and give it one action
in under about 20 words.

## A journey

A journey reads start to finish, in the order the actor lives it. Give each part
one `###`, titled as the outcome the actor reaches. Give each step one list item:
one action or one thing the actor sees, in under about 20 words. Write a journey
in English whatever language the other chapters use, because its steps are the
test's steps. Its shape is `devbook-journeys.md`'s.

## Example

Before:

> Het is de zichtbare kant van de poort van Financieel: staat die dicht, dan komt er in dit
> dossier geen euro in beweging — geen betaalopdracht-run, geen vul-run, geen betaalpoging.

After:

> Dit toont de poort van Financieel. Zolang die dicht is, beweegt er in dit dossier geen geld.
