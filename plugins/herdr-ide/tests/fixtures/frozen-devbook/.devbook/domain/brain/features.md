# Features

```meta
type: features
```

> What the Brain lets a person do, in business language.

## Knowledge capture

```meta
type: feature
related: [.devbook/domain/inbox/features.md#routing, .devbook/domain/brain/features.md#capture-into-the-brain]
```

Store notes, references, ideas and learnings as Markdown from inbox triage, manual creation or import, attached to projects, topics or tags. Every note is a file in the person's [Brain](domain.md#brain); [Capture into the Brain](#capture-into-the-brain) says where notes come from.

## PARA organization

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#knowledge-capture]
related: [.devbook/domain/brain/domain.md#para-category, .devbook/domain/brain/features.md#brain-folder-setup, .devbook/domain/brain/requirements.md#para-default-gains-someday, .devbook/domain/brain/requirements.md#tabs-lens-folders-and-collections, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md]
```

Organize notes into [areas](domain.md#para-category), one top folder and one tab each, so a note is found where it was filed. The areas the Brain's conventions declare come first. A Brain that declares none uses the PARA set: an inbox, Projects, Areas, Resources, Someday and Archive ([PARA default gains someday](requirements.md#para-default-gains-someday)). Every other top folder holding a note follows as its own area, so a new folder shows at once ([Tabs, lens folders and collections](requirements.md#tabs-lens-folders-and-collections)). People and the journal are [collections](#collections), not areas.

Moving a note to another area is moving its file. The Brain holds what is not actionable and the backlog every commitment: a note points at the tasks it is about.

## Cross-project linking

```meta
type: feature
related: [.devbook/domain/brain/features.md#repo-links-and-backlinks, .devbook/domain/brain/domain.md#project-ref]
```

Reference several projects and repos from one note, and discover notes across projects by tag. A project note names the repositories it concerns ([Project Ref](domain.md#project-ref)). A note that points at one chapter of a repository's devbook uses a [repo link](#repo-links-and-backlinks).

## Topic and tag grouping

```meta
type: feature
related: [.devbook/domain/brain/domain.md#tag, .devbook/domain/devbook/domain.md#roadmap-contribution]
```

Group notes by topic, not just project, with cross-cutting tags, and search all knowledge content via the tag index.

These discovery tags are the context's own [tags](domain.md#tag), not a chapter's [Roadmap Contribution](../devbook/domain.md#roadmap-contribution). A chapter may also declare an [Effort](../devbook/domain.md#effort), which Devbook registers and Work only reads.

## Bi-directional linking

```meta
type: feature
related: [.devbook/domain/brain/requirements.md#bi-directional-linking, .devbook/domain/brain/domain.md#task-link, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.invariants.md#cross-linking, .devbook/domain/work/features.task.md#search-filter-and-organize]
```

Link a Brain note to the tasks it is about, and see the link from both ends, so a note and its work find each other. A note names its tasks by id ([Task Link](domain.md#task-link)). The open note shows them as chips that open the task; an id this backlog does not hold reads *not in this backlog*, since one Brain is read beside several backlogs. A task row carries a badge counting the notes that name it, which opens the note or lists them to pick from.

The link lives in the note alone. [Create task](requirements.md#requirement-create-task-links-the-task-from-its-note) writes it, and the badge shows for the Brain's owner only ([Bi-directional linking](requirements.md#bi-directional-linking)).

## Brain scope

```meta
type: feature
related: [.devbook/domain/brain/requirements.md#brain-scope, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/work/features.task.md#search-filter-and-organize, .devbook/design/interaction-guidelines.md#shell-header, .devbook/domain/notifications/context.md#owner-screens, .devbook/domain/brain/scenarios.md#set-up-a-brain-and-file-into-it]
```

Pick the Brain the way a repository is picked, so work filed against no repository has a home. The header's repository scope leads with a teal **Brain** chip, set off by a divider. It stays put and needs no repository, so the scope works for a person who has configured none.

Pressed alone, Brain narrows the task views and the notification centre to what belongs to no repository, and shows the Brain when the Devbook opens. Ctrl adds it beside the repositories already pressed. On the Board and in a task's repository picker, Brain is the name for no repository. Until a folder is set up, the chip reads **Set up your Brain** and points to Settings › Storage ([Brain scope](requirements.md#brain-scope)).

## Brain folder setup

```meta
type: feature
setting: .devbook/domain/brain/context.md#brain-folder
related: [.devbook/domain/brain/requirements.md#brain-folder-setup, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#para-category, .devbook/domain/brain/scenarios.md#set-up-a-brain-and-file-into-it]
```

Choose where the Brain lives, once, in Settings › Storage: a folder outside every repository, synced by the person's own sync product, OneDrive the expected one. [Brain folder](context.md#brain-folder) says what the field accepts. The Brain card says whether the folder is synced, where its search database lives, and whether the folder's readme and conventions are there.

**Create conventions** scaffolds both from the app's template, with the PARA set, the default collections and every area folder, and keeps any file already there. A second machine reading the synced folder sees the same areas ([Brain folder setup](requirements.md#brain-folder-setup)). **Browse** picks the folder where the host offers a picker, else takes a typed path.

## Brain mode of the Devbook pane

```meta
type: feature
related: [.devbook/domain/brain/requirements.md#brain-mode-of-the-devbook-pane, .devbook/domain/devbook/features.md#area-selection-and-scope, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/design/interaction-guidelines.md#shell-header, .devbook/domain/brain/scenarios.md#set-up-a-brain-and-file-into-it]
```

Read and write the Brain in the pane that reads a repository's devbook, so notes and chapters work alike. On the Brain it shows one tab per area, then the [collections](#collections), filtered by the [life lens](#life-lens). **Show hidden** brings back what the Brain hides, and **Setup** lists the note templates, the conventions and the hidden folders.

Every note is editable, its fields drawn as a Properties panel beside it. From a note, **Create task** picks work up and links it back ([Bi-directional linking](#bi-directional-linking)). **Open Brain in VS Code** opens the whole folder, and **Atlas** maps it ([Atlas edges](#atlas-edges)). [Brain mode of the Devbook pane](requirements.md#brain-mode-of-the-devbook-pane) holds the rules.

## Life lens

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#life, .devbook/domain/brain/domain.md#para-category, .devbook/domain/brain/features.md#para-organization, .devbook/domain/brain/requirements.md#life-lens, .devbook/domain/brain/domain.md#lens-folder]
```

See only the work notes, or only the personal ones, in one Brain, so one folder holds both lives. The pane carries an **All / Work / Personal** lens beside its tabs that filters every tab, collections included. All, the default, shows every note.

A note's [life](domain.md#life) comes from the note itself, else from the folder it is filed in. The person's own Work and Personal folders stay where they are. Listed as [lens folders](domain.md#lens-folder), they are no tabs, and their notes show in the area tabs they match, or under Areas in a group named after the folder ([Life lens](requirements.md#life-lens)).

## Collections

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#collection, .devbook/domain/brain/features.md#brain-folder-setup, .devbook/domain/brain/features.md#books, .devbook/domain/brain/features.md#journal, .devbook/domain/brain/features.md#people, .devbook/domain/brain/features.md#events, .devbook/domain/brain/requirements.md#tabs-lens-folders-and-collections]
```

See every note of one kind together, wherever it is filed, without moving a file. A [collection](domain.md#collection) is a tab after the area tabs that lists every note of its type; a dated one lists newest first. The shipped conventions declare Journal, People, Meetings, Books and Events. A Brain that declares its own areas, or an empty collections table, has none until it declares them.

A note under a hidden folder stays out until **Show hidden** brings it back, and a note whose fields sit only in YAML front matter has no type to the app ([A collection lists its notes by type](requirements.md#requirement-a-collection-lists-its-notes-by-type)).

## Filing an inbox note

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/features.md#capture-into-the-brain, .devbook/domain/brain/requirements.md#filing-an-inbox-note]
```

File a note from the Brain's inbox where tend-brain suggested, without leaving the app. A note with a suggested home offers **File it** on its [clarify queue](#clarify-queue) card. The press does what tend-brain does: it writes a copy at that home and sets the original aside, stamped and still findable.

The app proposes no home of its own: without a suggestion, the reader picks one with **Change…**. The copy keeps the person's words and points back at the original ([Filing an inbox note](requirements.md#filing-an-inbox-note)).

## Clarify queue

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
related: [.devbook/arc42/adr/0100-inbox-capture-and-clarify.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/features.md#filing-an-inbox-note, .devbook/domain/brain/features.md#journal, .devbook/domain/brain/features.md#life-lens, .devbook/domain/brain/requirements.md#clarify-queue]
```

Clarify what waits in the Brain's inbox, one note at a time, and send each to its one home, so nothing captured is left unsorted. The inbox tab is a queue, its count after its name: every note in the inbox, grouped by kind, searchable and narrowed by the [life lens](#life-lens).

The picked note shows its words unchanged, the lines that read as actions, its suggested home and six outcomes: Task, Project, Reference, Someday, [Journal](#journal) and Trash. **Create n tasks** makes a draft task from each ticked action line, and those tasks follow the note wherever it goes. An outcome that does not go through says why and leaves the note in place ([Clarify queue](requirements.md#clarify-queue)).

## Books

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#collections]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#book, .devbook/domain/brain/requirements.md#books-shelf]
```

Keep a shelf of the books read and wished for, and see what to read next. A [book](domain.md#book) is a note filed anywhere, and the Books tab is the shelf itself: **Up next**, **Read** and **Wishlist**, with a search, author and series chips, and covers or a table.

Up next works out, from what was read, the new books in a series, the next one to continue, and what is not started yet. The selected book shows its cover, how far its series is read, its rating and **Mark as read**. **Add book** writes a new book note from the Brain's template, and every change lands in the book's own note ([Books shelf](requirements.md#books-shelf)).

## Meetings

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#collections]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#meeting-note, .devbook/domain/brain/features.md#clarify-queue, .devbook/domain/brain/features.md#filing-an-inbox-note, .devbook/domain/brain/features.md#life-lens, .devbook/domain/brain/requirements.md#meetings-view]
```

See every meeting per customer, and which still wait to be processed. A [meeting note](domain.md#meeting-note) is to process while it waits in the inbox and processed once filed.

The Meetings tab lists them by month under **To process**, **Processed** and **All**, beside a customer list and a strip of meetings per week over the last 12 weeks. The selected meeting shows its attendees and action lines, and **Process meeting** opens it in the [clarify queue](#clarify-queue). **New meeting** writes a note into the inbox from the Brain's template; the view changes no other file ([Meetings view](requirements.md#meetings-view)).

## People

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#collections]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#person-note, .devbook/domain/brain/features.md#meetings, .devbook/domain/brain/features.md#atlas-edges, .devbook/domain/brain/features.md#life-lens, .devbook/domain/brain/requirements.md#people-view]
```

See everyone the person keeps a note on, per organisation, with the meetings they were in and the notes that name them. Only a [person note](domain.md#person-note) makes a card; a name in a meeting's attendees does not.

The People tab groups the cards by organisation and searches name, organisation and role. A card shows the person's role, life and when they were last met. Selecting it lists the meetings they attended and the notes that link to them. **Add person** writes a new person note from the Brain's template; the view changes no other file ([People view](requirements.md#people-view)).

## Events

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#collections]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#conference-note, .devbook/domain/brain/domain.md#conference-session, .devbook/domain/brain/features.md#life-lens, .devbook/domain/brain/requirements.md#events-view]
```

Look back on a conference, day by day, with the notes and slide photos taken in each session. A [conference session](domain.md#conference-session) names its [conference note](domain.md#conference-note), and together they make one event.

The Events tab picks an event, newest first, and lists its sessions by day and time, narrowed to those with notes or to watch later. The selected session shows its slide photos, its notes, and its recording and session page links, which open outside the app. The view reads the Brain's own files, not the [Events](../events/context.md) context's knowledge events, and changes nothing ([Events view](requirements.md#events-view)).

## Journal

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#collections]
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#journal-day, .devbook/domain/inbox/features.md#journal-on-the-phone, .devbook/domain/inbox/domain.md#journal, .devbook/domain/brain/requirements.md#journal, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md]
```

```mermaid
flowchart LR
    Phone["A line typed on the phone"] --> Note["The day's journal Inbox note"]
    Note -->|"note sync"| Desk["Desktop"]
    Desk -->|"append"| Day["journal/YYYY/MM/YYYY-MM-DD.md"]
    Day -->|"18:00, or Send to Inbox now"| Cap["An Inbox capture per unsent [ ] line"]
```

Jot through the day, a line at a time, and let the lines meant as tasks reach the Inbox. A [journal day](domain.md#journal-day) is one file of timed lines, each tagged with its life and marked when it is a task.

The Journal tab opens on today with its days listed, and its entry box adds a line tagged with the [life lens](#life-lens)'s life; **Ctrl+J** jots from anywhere in the app. Lines written on the phone, and their photos, reach the day too ([Journal on the phone](../inbox/features.md#journal-on-the-phone)). At the time the person sets, or on **Send to Inbox now**, every open task line becomes an Inbox capture to clarify ([Journal](requirements.md#journal)).

## Repo links and backlinks

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
related: [.devbook/domain/brain/requirements.md#repo-links-and-backlinks, .devbook/domain/brain/domain.md#repo-link, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/scenarios.md#set-up-a-brain-and-file-into-it]
```

Point a Brain note at the repository chapter it is about. A [repo link](domain.md#repo-link) renders as a chip naming the repository and the chapter. A gold chip opens that chapter; a dashed one says the repository is not on this machine, or the chapter is not in its devbook. An unresolved link is no error, since one Brain is read on machines with different repositories.

Under a repository chapter, a teal **From your Brain** box lists the owner's notes that link to it, each opening on the Brain side. The link reads from both ends while personal notes stay out of shared history ([Repo links and backlinks](requirements.md#repo-links-and-backlinks)).

## Atlas edges

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#repo-links-and-backlinks]
related: [.devbook/domain/brain/requirements.md#atlas-edges, .devbook/design/component-libraries.md]
```

See where the Brain reaches into the repositories. On the Brain, the pane's **Atlas** button maps the whole Brain: its notes grouped by area, the links between them, and an edge for each [repo link](domain.md#repo-link) to the chapter it names, the chapters grouped by repository.

A link this machine can follow is a solid edge to a filled node, any other a dashed edge to a hollow one, like its chip. Selecting a node shows its chip or offers to open the note. Edge labels give way to the node labels the reader navigates by, and without a Brain index the atlas says so ([Atlas edges](requirements.md#atlas-edges)).

## Lobes atlas

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#atlas-edges]
feature-flag: .devbook/domain/brain/context.md#lobes-atlas
related: [.devbook/domain/brain/requirements.md#lobes-atlas, .devbook/domain/brain/features.md#para-organization, .devbook/domain/devbook/features.md#repository-devbook-areas, .devbook/design/component-libraries.md#diagram-and-graph-strategy, .devbook/design/color-scheme.md#the-brains-accent, .devbook/design/interaction-guidelines.md#motion-and-reduced-motion, .devbook/design/interaction-guidelines.md#atlas-maps, .devbook/design/accessibility.md#target-sizes-and-text, .devbook/design/accessibility.md#focus-visibility]
```

See the Brain and the devbook of every repository registered on this machine in one atlas, each drawn as a brain. It opens full-window from the shell header's **Atlas** and closes back to where the person was.

It draws the header's repository scope: the Brain in the middle with each devbook around it, or one of them alone by region. A note's region comes from its area, a chapter's from its devbook folder. A repository the Brain links to that this machine lacks is a dashed ghost. Drag to turn, scroll to zoom; the panel, chips and scope card show, hide and open what is drawn. Without an index, it offers to build one ([Lobes atlas](requirements.md#lobes-atlas)).

## Capture into the Brain

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
related: [.devbook/domain/brain/requirements.md#capture-into-the-brain, .devbook/domain/inbox/features.md#route-to-brain, .devbook/domain/inbox/domain.md#itemtriaged, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#cross-linking]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.DevbookPaneBrainCaptureTests, unit:dotnet:Backlog.Modules.Brain.UnitTests.FileSystem.BrainNoteWriterTests, unit:dotnet:Backlog.Modules.Devbook.UnitTests.BrainNoteTextTests, unit:dotnet:Backlog.Modules.Devbook.UnitTests.BrainNoteDestinationsTests, unit:dotnet:Backlog.Modules.Devbook.UnitTests.Mcp.BrainScopeToolsTests.A_capture_lands_in_the_inbox_area_and_reads_back_as_written]
```

```mermaid
flowchart LR
    Capture[Capture in the pane] --> Writer
    Triage[To Brain from Inbox triage] --> Writer
    Tool[capture_note over MCP] --> Writer
    Writer[One writer, IBrainNoteWriter] --> Note[A new note in the inbox area, or the area or project named]
```

Get a thought into the Brain without leaving what is on screen. In Brain mode the pane's **Capture** takes a title and a body, writes a new note into the Brain's inbox, and opens it. Inbox triage's [To Brain](../inbox/features.md#route-to-brain) and an assistant's capture write through the same writer, into the inbox or the area or project named.

Typed text stays text, a target outside the Brain's areas writes nothing, and a taken name gets the next free one ([Capture into the Brain](requirements.md#capture-into-the-brain)). Capture only creates notes; linking an existing note is [Cross-Linking](domain.md#cross-linking)'s job.

## MCP Brain scope

```meta
type: feature
depends-on: [.devbook/domain/brain/features.md#capture-into-the-brain]
related: [.devbook/domain/brain/requirements.md#mcp-brain-scope, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/devbook/features.md#review-notes-in-a-chapter, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md, .devbook/domain/work/domain.plan.md#knowledge-ref, .devbook/domain/work/features.plan.md#archiving-a-finished-plans-project-note, .devbook/domain/inbox/features.md#work-the-queue-over-mcp, .devbook/domain/brain/context.md#over-mcp]
tests: [unit:dotnet:Backlog.Modules.Devbook.UnitTests.Mcp.BrainScopeToolsTests, unit:dotnet:Backlog.Modules.Brain.UnitTests.Mcp.BrainReviewToolTests, unit:dotnet:Backlog.Modules.Devbook.UnitTests.Mcp.DevbookToolsCreationTests.A_host_without_the_brain_ports_still_builds_the_devbook_tools]
```

Let an assistant read and write the Brain through the same tools it uses on a repository devbook. The knowledge tools take the Brain as a reserved scope in place of a repository, spelled so that no repository and no forgotten argument can stand for it. They list its contexts, read a note by its path inside the Brain, and list and resolve the reader's [remarks](../devbook/domain.md#remark) on it.

An assistant can also capture a note into the Brain's inbox, and list the notes whose review date has come. An action it hears goes to the Inbox instead, so it reaches clarify ([Work the queue over MCP](../inbox/features.md#work-the-queue-over-mcp)). [MCP Brain scope](requirements.md#mcp-brain-scope) holds the rules, and [Over MCP](context.md#over-mcp) the spelling.
