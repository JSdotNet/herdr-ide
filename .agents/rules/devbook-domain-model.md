---
name: devbook-domain-model
description: Authoring rules for a bounded context's domain.md, model.md, and their split files — aggregates, services, events, shared types, and the ubiquitous language — with the template of each.
---

# The domain model

Beside `devbook-domain.md`, for `domain.md`, `model.md`, and their split files. What an aggregate
guarantees is `devbook-domain-behaviour.md`'s.

**The ubiquitous language is the model, so it lives on the model.** A term that
is already a chapter — an aggregate, an entity, a value object, an enum, a
domain service, a domain event, an actor — carries its surface names in that
chapter's `aliases` field and earns no second chapter. Only a term with no
chapter to sit on — a role word, a process word, a name a consumer uses for
something this context never models as a thing — becomes a `term` chapter, under
the `## Ubiquitous Language` grouping at the end of `domain.md`. There is no
separate glossary file: a registry that names what the model already names is a
second copy, and it goes stale on the side nobody reads.

## File responsibilities

- **domain.md** — One chapter per Aggregate, Domain Service, Domain Event, or
  Shared Value Objects / Shared Enums grouping in the context.
  - Aggregate chapters include sub-chapters for their owned Entities, Value
    Objects, and Enums, each carrying its own metadata block.
  - The rules an aggregate guarantees are **not** here: they are `### Invariant:`
    chapters in this page's invariants subpage, and the aggregate chapter points
    at its `## <AggregateName>` chapter there through `related`.
  - Domain Service chapters describe the service's responsibility and the
    aggregates/policies it coordinates.
  - Domain Event chapters are first-class addressable chapters and carry
    metadata blocks like other `domain.md` chapters. Each names the aggregate
    or domain service that raises it in `related`, which places it in that
    unit, per "Sync units" in `devbook-chapter-fields.md`.
  - Value Objects and Enums **shared across multiple aggregates** within the
    context get their own separate chapter — do not duplicate them under each
    aggregate that uses them.

- **model.md** — The structural domain model: relationships between
  aggregates, entities, and value objects, ideally as a Mermaid class diagram,
  plus relationship notes. A lifecycle or process opens the chapter of what
  moves, not here.
- **<file>.<name>.md** — One chapter split out of `domain.md`, `features.md`,
  `skills.md`, `requirements.md`, or `model.md`, under the rules of that file:
  a `domain.<name>.md` chapter and its sub-chapters carry their blocks, a
  `model.<name>.md` carries only the file-level one.

## Rules

- `domain.md` chapters use no `depends-on`, `feature-flag`, or `setting`: they describe
  standing structure, and a switch belongs to a capability.
- In Domain Service chapters, state invocation semantics when it clarifies
  behavior boundaries: whether logic is command-invoked, scheduled,
  query/composition-oriented, or event-triggered policy/process-manager
  behavior.
- Do not introduce a separate `policy.md` or a distinct `Policy` chapter type
  just to document process-manager behavior; keep that semantics in the
  relevant Domain Service chapter unless a separate structure is later decided
  explicitly.
- Any chapter may carry an `aliases` field: a list of plain-string surface
  names the thing is also known by — a code class or identifier name, a
  snake_case id field, a consumer context's local copy name, a host's own word
  for it. Unlike `related`/`depends-on`, `aliases` entries are plain strings,
  not `<path>#<heading-slug>` references. Omit the field when there are none;
  the file-level block may not carry it, like every other folder-specific
  field. This is how a modelled concept is its own glossary entry: the aggregate
  chapter `## Order` with `aliases: [OrderRoot, order_id]` is the term *Order*,
  and every synonym resolves to that one chapter. A `term` chapter exists only
  for a word that has no chapter to carry the field, and its `related` field
  points at the chapters it is about.

## Templates

### domain.md

```markdown
# Domain

\`\`\`meta
type: domain
\`\`\`

## <AggregateName>

\`\`\`meta
type: aggregate
related: [.devbook/domain/<context>/domain.invariants.md#<aggregate-heading-slug>]
\`\`\`

\`\`\`mermaid
<stateDiagram-v2 of its lifecycle, when it has more than one state>
\`\`\`

Responsibility, and why this aggregate exists as a consistency
boundary. The rules it guarantees are not here: they are `### Invariant:`
chapters under `## <AggregateName>` in `domain.invariants.md`, which `related`
above points at.

### <EntityName>

\`\`\`meta
type: entity
\`\`\`

Role within the aggregate, identity, and lifecycle notes.

### <ValueObjectName>

\`\`\`meta
type: value-object
\`\`\`

Meaning, equality semantics, and validation rules.

### <EnumName>

\`\`\`meta
type: enum
\`\`\`

Values and what each one means in business terms.

## <NextAggregateName>

...

## <DomainServiceName>

\`\`\`meta
type: domain-service
\`\`\`

\`\`\`mermaid
<flowchart or sequenceDiagram of the process it runs>
\`\`\`

Responsibility of the service, which aggregates/policies it coordinates, and
why the behavior does not belong on a single aggregate.

Invocation semantics: <command-invoked | scheduled |
query/composition-oriented | event-triggered policy/process manager>.

What it reacts to is a requirement of the unit that reacts, in
`requirements.md`; what it enforces itself is a `## <ServiceName>` chapter in
`domain.invariants.md`, pointed at from `related` when it has one.

## <EventName>

\`\`\`meta
type: domain-event
related: [.devbook/domain/<context>/domain.md#<aggregate-heading-slug>]
\`\`\`

Published when <business trigger>.

### Payload

- `<field>` - <meaning and type/shape expectations>

### Consumers

- <Consumer context/service and why it consumes the event>

### Published language rules

- <contract stability and interpretation rules for consumers>

## Shared Value Objects

\`\`\`meta
type: shared-value-objects
\`\`\`

> Value Objects used by more than one aggregate in this bounded context.

### <SharedValueObjectName>

\`\`\`meta
type: value-object
\`\`\`

Meaning, equality semantics, validation rules, and which aggregates use it.

## Shared Enums

\`\`\`meta
type: shared-enums
\`\`\`

> Enums used by more than one aggregate in this bounded context.

### <SharedEnumName>

\`\`\`meta
type: enum
\`\`\`

Values and what each one means in business terms, and which aggregates use it.

## Ubiquitous Language

\`\`\`meta
type: ubiquitous-language
\`\`\`

> The terms this context owns that are not chapters above. A term that is a
> chapter carries its aliases on that chapter instead. A grouping heading, so
> its descriptive text *is* its name; omit the grouping when there are none.

### <Canonical Term>

\`\`\`meta
type: term
aliases: [<AliasA>, <AliasB>]
related: [.devbook/domain/<context>/domain.md#<heading-slug>]
\`\`\`

Definition of the term and, where useful, when each alias appears.
```

The Entity, Value Object, and Enum sub-chapters sit directly under their
aggregate as `###` headings. There are no `### Entities` / `### Value Objects`
/ `### Enums` grouping headings — `type` already says which is which, and the
grouping headings only pushed every real chapter a level deeper and added
anchors nobody references.

`### Payload`, `### Consumers`, and `### Published language rules` under a Domain Event are
structural sub-sections of that one chapter rather than addressable chapters, so they carry no
metadata block. The check warns on each, as on every structural heading; the warning is expected.

### model.md

```markdown
# Model

\`\`\`meta
type: model
\`\`\`

> Structural view of the domain model for this bounded context: aggregates,
> entities, value objects, and their relationships. Keep this in sync with
> `domain.md` (which describes responsibilities/invariants in prose) — this
> file focuses on structure and relationships.

## Model diagram

\`\`\`mermaid
classDiagram
    class AggregateName {
        +Identity Id
        +Value fields...
    }
    class EntityName
    class ValueObjectName

    AggregateName "1" --> "many" EntityName : contains
    AggregateName --> ValueObjectName : has
\`\`\`

## Relationship notes

- Describe cardinalities, ownership direction, and any relationships that
  aren't obvious from the diagram alone (e.g. why an association is one-way,
  or why two aggregates only relate by id reference rather than direct
  object reference).
```

### <file>.<name>.md

One chapter split out of its file, under that file's template: the file-level
block carries the base file's `type`, the title names the chapter, and the chapter
follows as it stood there.
`domain.order.md` is the `## <AggregateName>` section of the `domain.md`
template under a `type: domain` file block; `features.checkout.md` and
`skills.<skill-name>.md` the same for one feature or skill;
`requirements.checkout.md` one feature's `## <FeatureName>` chapter with its
`### Requirement:` chapters under a `type: requirements` file block;
and `model.order.md` the `model.md` template narrowed to one aggregate.
