# ADR 0100: Inbox capture and clarify

```meta
date: 2026-12-20
related: [".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md", ".devbook/design/content-editing.md#scheduling-and-dependency-tokens", ".devbook/domain/brain/domain.md#para-category", ".devbook/domain/brain/requirements.md#para-default-gains-someday", ".devbook/domain/capture/domain.md#capture-source", ".devbook/domain/capture/domain.md#source-adapter", ".devbook/domain/capture/features.md#import-manifest", ".devbook/domain/inbox/domain.md#capture-source", ".devbook/domain/inbox/domain.md#inbox-list", ".devbook/domain/inbox/features.md#per-item-triage-actions", ".devbook/domain/inbox/features.md#quick-triage-shortcuts", ".devbook/domain/inbox/features.md#route-to-brain", ".devbook/domain/inbox/features.md#work-the-queue-over-mcp", ".devbook/domain/inbox/requirements.md#clarify-outcomes", ".devbook/domain/inbox/requirements.md#imported-items", ".devbook/domain/work/domain.md#waiting-for", ".devbook/domain/work/features.goals.md#the-weekly-review"]
c4: [backlog.desktop.inbox]
```

Everything reaches the Inbox as a capture, an import from another tool included, and every Inbox
decision is one outcome of the GTD clarify step that sends the item to one home. The Inbox clarifies
and holds nothing for long, the Brain holds what is not actionable, and the backlog holds every
commitment. Links join the three, never copies.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built. ADR 0054 was still proposed,
and this record takes it over as built; the pull request that lands it is where the person accepts
it. The import adapter, the
clarify decisions and their keys, the waiting-for, contexts, the `review` date, `capture_to_inbox`
and the `weekly-review` skill are on. The app's Weekly review takeover stays behind the
`weekly-review` switch, off by default. A **local** decision; every bare ADR number below means the
local one.

## Context

```meta
```

This record merges ADR 0017 (inbox import is a capture source with a Markdown manifest) and 0054
(clarify outcomes follow GTD, and each item has one home).

**GTD needs one trusted place per item.** Getting Things Done clarifies each capture once: is it
actionable, and if not, is it worth keeping? The answer decides where the item lives, and Backlog
has three places: the Inbox, the Brain and the backlog.

**Loose lists in other tools are Inbox material.** Microsoft To Do holds ideas, errands and things
to read that nobody has triaged. Bringing them in once, and again later without doubling them, is
the job. Tasks' import (ADR 0096 §2) makes tasks, which skip the triage an imported list needs most.

**Capture already deduplicates.** A feed monitor delivers every entry under an id derived from the
entry itself, so a re-run adds nothing and nothing remembers what was delivered.

**An assistant skipped clarify.** `capture_note` writes straight into the Brain's inbox area, so
"remind me to call Anna" became a note rather than something the person decides on.

**Waiting is not an impediment.** An [Impediment](../../domain/work/domain.impediment.md#impediment)
holds back a goal and has its own lifecycle. A task waiting on one person's reply needs only a name
and a date to chase it.

## Decision

```meta
```

```mermaid
flowchart TD
    A[Inbox item] --> B{Actionable?}
    B -- No --> C{Worth keeping?}
    C -- No --> X["Archive (a) or Delete"]
    C -- Reference --> R["To Brain (b), destination picker"]
    C -- Maybe one day --> S["Someday (s): To Brain, someday area"]
    C -- Look again later --> T["Defer (d): the tickler"]
    B -- Yes --> D{More than one step?}
    D -- Yes --> PJ[A plan]
    D -- No --> E{Done in two minutes?}
    E -- Yes --> DN["Done now (n): a task created ticked"]
    E -- No --> F{Mine to do?}
    F -- Someone else --> WF["Waiting for (w): a task with a waiting-for"]
    F -- Me --> MB["Move to backlog (r), optional due date or My Day"]
```

### 1. Each item has one home, and links join them

```meta
```

| Home | Answers | Holds |
| --- | --- | --- |
| Inbox | What is this? | Captures until they are clarified, and deferred items until their date |
| Brain | What do I know? | Reference, project support, ongoing standards, possibilities |
| Backlog | What will I do? | Every commitment: tasks, plans, goals, waiting-for |

The Inbox clarifies an item and lets it go. A Brain note holds no commitment: a checkbox in a note
points at a task. A task holds no reference material: it links to the note that explains it. The
homes are joined by a note's `tasks` and `roadmap` fields (ADR 0092 §3 and §8) and a task's links.
The item and the home it becomes are written in one change set.

The decisions, their keys, the To Brain destination picker and the PARA default set with `someday`
are Inbox and Brain rules:
[Per-item triage actions](../../domain/inbox/features.md#per-item-triage-actions),
[Quick-triage shortcuts](../../domain/inbox/features.md#quick-triage-shortcuts),
[Route to Brain](../../domain/inbox/features.md#route-to-brain),
[Clarify outcomes](../../domain/inbox/requirements.md#clarify-outcomes) and
[PARA default gains someday](../../domain/brain/requirements.md#para-default-gains-someday).

### 2. Import is a capture source, and the capture id deduplicates it

```meta
```

Import is the `Capture Source` `import`, with its own `Source Adapter`. It reaches the Inbox through
the same delivery port the feed monitors use, so the Inbox gains no import command and triages an
imported item like any capture. The adapter reads a **manifest** that a skill outside the product,
`import-inbox`, generates from the source tool. The product never talks to Microsoft To Do.

Each item is delivered under `CaptureIds.For(import, "{tool}:{external_id}")`, the name-based UUID
the feed monitors get. The tool is part of the name because two tools may spell ids alike.

- **A re-import delivers every item again,** and the Inbox answers `AlreadyKnown` for each one it
  holds. No table records what was imported.
- **An item the person archived or routed stays where they put it.** Its id is known, so it is never
  re-created.
- **An item without an `external_id` takes a fallback id:** `title-sha256:` and the first sixteen
  hex digits of the SHA-256 of its title and `captured_at` as written. The skill writes the same
  fallback, so a hand-written item and a skill-written one with the same title and time are one
  capture.
- **A changed source id comes in again.** That covers a renamed item without an id, and a Microsoft
  To Do task moved to another list, whose `id` changes.

### 3. The import manifest is Markdown with front matter, and Capture's own

```meta
```

- A document-level `---` block carries `schema`, `1` for now, and `tool`, a slug such as
  `microsoft-todo`.
- One `#`-titled section per capture follows. The title is the Inbox Item's title.
- A fenced `meta` block of `key: value` lines sits under each title: `external_id`, `captured_at`
  (required), and the optional `url`, `kind`, `tags`, `person` and `list`.
- Everything after the fence, up to the next `#` title, is the item's body, kept as Markdown.

The skill's grammar,
`plugins/backlog-tools/skills/import-inbox/assets/inbox-import-manifest.md`, gives every key's rule
and a worked example. A manifest has no status key: the skill drops completed items. How an imported
item is filed, and the state it arrives in, are
[Imported items](../../domain/inbox/requirements.md#imported-items).

**It is not entry text.** The manifest shares entry text's shape, a title, metadata and a body, and
none of its tokens. Its keys are capture facts: where content came from and when. Reading it with
the entry-text parser would put Work's grammar into Capture, which ADR 0096 §1 rules out. The `meta`
fence is borrowed from the devbook folders as a shape only, and no devbook tool reads a manifest.

### 4. A task may wait for someone

```meta
```

A task's **waiting-for** is who it waits on, as free text, and an optional follow-up date. Entry
text writes them as two named tokens on the metadata line: `waiting:<who>` and
`followup:<YYYY-MM-DD>`. A follow-up date that has passed reads overdue, as a reminder does.
Clearing the waiting-for returns the task to the person's next actions. A waiting-for is not an
Impediment and creates none.

### 5. A context is a tag, not a field

```meta
```

A GTD context is a tag whose name starts with `@`, such as `#@pc`. It is a convention on tags, so a
person who uses none sees nothing of it ([Context](../../domain/work/domain.md#context)).

### 6. A Brain note may name a review date

```meta
```

A note may carry `review: <YYYY-MM-DD>` in its top `meta` block. The weekly review reads it. The app
never writes it, not even through the link writer of ADR 0092 §11.

### 7. An assistant captures an action into the Inbox

```meta
```

The MCP tool `capture_to_inbox`, beside `capture_note`, makes an unprocessed Inbox item, so an
action an assistant hears reaches clarify. `capture_note` stays the way to file a note the person
has already judged worth keeping. The remote connector serves the same tool under `inbox:capture`
(ADR 0093 §11 and §19).

### 8. The weekly review walks the three homes

```meta
```

The GTD weekly review runs over the Inbox, the Brain and the backlog in three stages: get clear,
get current and get creative.

- **The `weekly-review` skill** in `backlog-tools` reads the three homes over the `backlog` MCP
  server and reports the checklist, each line an entry or note and the action to take. It changes
  nothing.
- **The app's Weekly review takeover** walks the same stages beside the Inbox. A line that writes
  goes through the home's own use case.

Which lines each stage holds is
[The weekly review](../../domain/work/features.goals.md#the-weekly-review).

## Why

```meta
```

- **One decision files an item.** A capture is clarified and organized in one press, and the
  Brain's inbox area holds only what the person chose to sort later.
- **Capture already owns normalisation and deterministic ids,** so import as a source needs no
  second place that knows about sources and no record of what it imported.
- **The notes are Markdown.** In JSON each body would be one escaped string, and a person checking
  or trimming a manifest by hand would read `\n`s.
- **The two formats answer different questions.** An entry says what the work is and where it
  stands; a capture says where content came from and when.
- **Waiting is cheap.** A name and a date chase a reply without the weight of an Impediment.

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| Import as an Inbox feature | The Inbox would parse files, draw ids and keep its own record of what it imported. |
| Import through the entry-text grammar (ADR 0096 §2) | The items would become tasks and skip triage. |
| A seen-store of imported ids | It duplicates the deterministic id and is one more thing to replicate and reset. |
| A JSON manifest | Every notes body becomes an escaped string; rejected on 2026-09-25. |
| Completed items carried in as archived | It fills the archive with work finished elsewhere and needs a status field. |
| Someday as an `idea` task in the backlog | A possibility not committed to is not a commitment. |
| Done now as an archived item | It leaves no record of the work; a ticked task is counted with the rest. |
| Waiting-for as a tag, or as an Impediment | A tag cannot carry the date; an Impediment holds back a goal. |
| Contexts as a field | Many people drop contexts, and a field would be dead weight for them. |

## Consequences

```meta
```

- **A second source tool needs a generating skill and a `tool` slug,** and no product change.
- **A bad item is skipped, not the file.** It is named and counted on the run's line; only front
  matter that does not read refuses the whole file, and a repeated `external_id` keeps its first item.
- **An import's line counts what was already known,** so a second run reads as working.
- **A list the manifest names that does not exist lands the item unfiled,** and the run's line names
  the list. An import never creates one.
- **An older build keeps the `import` channel as written,** as it does for any channel it does not
  recognise.
- **A task gains two stored values.** The waiting-for and its follow-up date ride the task feed, so
  the replica, the phone and the entry grammar all know them.
- **`review` is a retired devbook field,** which the devbook check reports since its contract 21. A
  person who runs that check over their Brain sees the field reported.
- **A Brain without a `someday` area cannot take Someday.** The key is offered disabled there, with
  its reason.
- **The two inboxes keep different jobs.** The app's Inbox clarifies; the Brain's inbox area is a
  tray of notes already kept.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-20 | One record for Inbox capture and clarify, merging ADRs 0017 and 0054. Left to the Capture chapters: import runs on demand with a file, never on a schedule, and `CaptureItem` carries `kind`, `tags`, `person` and `list` as additive facts. | Plan `backlog-solution-refactor`. |
| 2026-12-15 | Create plan and Merge into a task leave the clarify tree. | The plan drafter was removed (ADR 0095), and Merge was reachable only from the AI duplicate card and the triage pass. |
| 2026-12-03 | The decisions and keys, the PARA set, contexts, what the weekly review walks, and import's filing and arrival rules move to the Inbox, Brain and Work chapters they name. | Local ADRs record architecture only. |
| 2026-12-01 | `someday` follows `resources`, and People and the journal leave the default set to become collections. | The design draws the tabs in that order; plan `brain-lens-journal-books` built it (PR #2138). |
| 2026-11-11 | §8 shown in the app: the Weekly review takeover walks get clear, get current and get creative, behind the `weekly-review` switch. | Plan entry gtd-para:21. |
| 2026-11-11 | §6 built: both database builders keep a Brain note's `review` date, and the weekly review reads the notes whose date has come. | Plan entry gtd-para:12. |
| 2026-11-11 | Waiting for (**w**) routes an item to a task carrying `waiting:` and `followup:`; Move to backlog offers a due date or My Day. | Plan entries gtd-para:7 and gtd-para:9. |
| 2026-11-11 | Someday (**s**), Done now (**n**) and To Brain's destination picker built, and `someday` joins the PARA set. | Plan entries gtd-para:5 and gtd-para:6. |
| 2026-11-11 | §7 built: `capture_to_inbox` makes an Inbox item from an assistant's capture. | Plan entry gtd-para:4. |
| 2026-11-11 | §8 read by the `weekly-review` skill over the `backlog` MCP server, changing nothing. | Plan item `weekly-review-skill` landed. |
| 2026-11-11 | §5 built: `#@pc` parses as the tag `@pc`, and the Next actions slice groups by context. | Plan item `next-actions` landed. |
| 2026-11-11 | §4 built: the waiting-for, its two tokens and the Waiting slice. | Plan item `waiting-for` landed. |
| 2026-11-11 | Clarify outcomes follow GTD, and each item has one home (was ADR 0054). | The owner settled the outcomes, keys and fields on 2026-11-09. |
| 2026-09-27 | An item without an `external_id` imports under the fallback id rather than being skipped. | Building the adapter (`import-adapter`). |
| 2026-09-26 | The `url` and `tags` keys and the fallback `external_id` join the manifest. | The generating skill was written (`import-skill`). |
| 2026-09-26 | Inbox import is a capture source with a Markdown manifest (was ADR 0017). | The owner chose Microsoft To Do, Markdown, dropped completed items and filing on 2026-09-25. |
