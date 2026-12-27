---
name: devbook-domain-context
description: Authoring rules for a bounded context's context.md, actors.md, and dependencies.md — the boundary, flags, settings, actors, whitebox, and dependency tables — with the template of each.
---

# The context, its actors, and its dependencies

Beside `devbook-domain.md`, for `context.md`, `actors.md`, and `dependencies.md`.

## What belongs here

- A module or bounded context written in this repository is no `architecture/` building
  block, per "Building block or bounded context" in `devbook-architecture.md`. Its whitebox
  — responsibility, interfaces, structure, runtime, and dependencies — is its
  `context.md`'s, which names the hosting C4 element in `c4` and its folders in
  `code`. A building block the context uses, such as an identity provider, is linked
  through `related`, never restated.
- Which contexts there are, how each ships, how they relate, and which subdomain
  each serves are the C4 workspace's, per "C4 model" in `devbook-architecture.md`. `domain/`
  holds no context map.

**`context.md` is the boundary, and the context's root document.** It opens
with what the context is responsible for — inside the boundary, outside it,
and where the outside is answered — as prose under the file-level block, with
no chapter of its own. After that come the chapters that describe the context
as a whole rather than its model: the feature flags its capabilities are
switched by, the settings a person chooses, its actors, and its dependencies. A reader
arrives here first and leaves with the shape of the context before opening
`domain.md`, which is the model and nothing else.

**A kind lives in its own file or in `context.md`, never both.** Actor
chapters (`user`, `organisation`, `technical`) sit in `context.md` until the
context has enough of them that the boundary file stops being about the
boundary; then all of them move to `actors.md`. The dependency tables sit
under one structural `## Dependencies` section in `context.md`, and move whole
to `dependencies.md` the same way. A chapter's type says what it is wherever
it sits, so a move changes addresses and nothing else; a context with an actor
in each place has split one answer across two files, exactly as one holding
both `features.md` and `skills.md` has.

**A flag is decided at release; a setting is decided by a person.** A
`feature-flag` chapter is a switch decided at release, from configuration: the
team turns it on for an environment, a ring, or everyone, and retires it once
the capability is simply there. A `setting` chapter is a value a person
chooses at runtime — a user for themselves, an administrator for a tenant, an
operator for the system, which is what its `scope` records. Whether that value
turns a capability on or shapes how it behaves is not a second kind: a setting
that enables a feature is a setting whose values are `on` and `off`, and the
feature chapter's `setting` reference is what says the capability hangs on it.
Both carry `key`, the identifier as the code spells it, which is what lets a
flag check or a configuration read found in code resolve to a chapter instead
of to prose. A feature points at what gates or configures it through
`feature-flag` or `setting`. A deployment or environment value — a retry
budget, a timeout, a maximum an operator sets per environment — is a `setting`
with `scope: system`: a person chooses it, it is not decided at release, and it
is never retired the way a flag is. A `feature-flag` is only ever a capability
switch.

**The actor chapters say who; the rest of the context says what.** No other
chapter states which role the someone in "the case worker files a request" is.
They are that record — in `context.md`, or in `actors.md` once they have
outgrown it: one flat `##` chapter per actor, headed by its name alone,
with `type` carrying which of three kinds it is. A `user` is a person with an
account who operates the context — it needs a right, and it issues the actions
the feature chapters describe. An `organisation` is a person or body the context
acts toward or models without operating it: a creditor answering a request, a
bank receiving a file, a judge whose ruling unblocks a case. A `technical` actor
is a system or timer that triggers a use case from outside — a scheduler that
closes the month, an inbound callback, the system account an audit trail records.
Users first, then organisations, then technical actors, with no grouping headings
— `type` already says which is which. Generalisation ("every Consultant is an
Employee") is a sentence in the first beat, never a nested chapter.

A `user` chapter carries `role`: the role, claim, or group name as the
authorization layer spells it, a string or a list. It is what lets a role check
found in code resolve to the actor that holds it instead of to prose. Omit it
where it has no value; an `organisation` or `technical` chapter rarely has one.

An actor is the EventStorming and Domain Storytelling actor — the one that issues
a command — and deliberately not a persona. A persona is a UX archetype of goals
and frustrations, is not ubiquitous language, and belongs in `design/` where a
repository wants one. Nor is a `technical` actor the actor-model kind: a mailbox
object, grain, or process is implementation structure and belongs in
`context.md`'s `## Structure`. A context nobody works with directly — a library, or one reached only
by another context — omits the file, and its absence is not a missing file.

## File responsibilities

- **context.md** — The bounded context as a whole: its boundary, its
  switches, and — until they outgrow it — its actors and dependencies. The
  context's root document.
  - Opens with the boundary: what the context is responsible for, what is
    inside it, what is outside it and where that is answered instead. Prose
    under the file-level block, no chapter of its own. The block names the
    hosting C4 element in `c4` and the folders that hold the context's code in
    `code`.
  - **`type: feature-flag`** — a capability switch decided at release, from
    configuration. Carries `key` (the flag key the code checks) and, where the
    catalog states one, `default: on` or `off`. The prose says who owns the
    rollout, what turning it on changes, and when the flag is retired.
  - **`type: setting`** — a value a person chooses at runtime, whether it
    turns a capability on or shapes how it behaves. Carries `key` (the setting
    key the code reads), `scope` (`user`, `tenant`, or `system` — who may
    change it), and `default`, the value the product ships with. The prose
    says what each value does. A deployment or environment value an operator
    sets per environment is this type, at `scope: system`.
  - Both are headed by their name in business language, never the key; the
    key is the field. Their `related` points at the feature chapters they gate
    or configure, and those chapters point back through `feature-flag` or
    `setting`.
  - The actor chapters, exactly as `actors.md` describes them, when the
    context keeps them here.
  - The whitebox, as structural sections after the chapters, each optional and
    carrying no metadata block, like `model.md`'s sections:
    `## Interfaces` — how the context is reached: its UI, routes, ports,
    commands, and the published language it offers other contexts;
    `## Structure` — its parts with a distinct responsibility, with its
    component view and each component's `image` view embedded;
    `## Runtime` — flows inside it, as `dynamic` views;
    `## Dependencies`, last — the tables `dependencies.md` describes, when the
    context keeps them here.

- **actors.md** — Who works with this bounded context: one flat chapter per
  actor, headed by its name alone, with `type` carrying which of the three
  kinds it is. The chapters live in `context.md` until they outgrow it; this
  file exists only once they have moved, and then holds all of them.
  - **`type: user`** — a person with an account who operates the context.
    Four beats, in order, skipping any the context has no answer for: who it
    is, in one sentence, naming the term the screens use where it differs from
    the model term; what it does here, in business language, with `related`
    pointing at the feature chapters those actions live in; what the model holds
    it to, named only where the model actually records the role — a required
    field, an audit trail, a recorded submitter; and which right it needs, and
    where that right is configured. Its `role` field carries the name the
    authorization layer checks for that right.
  - **`type: organisation`** — a person or body the context acts toward or
    models without operating it. Three beats: who it is, what the context needs
    from it or does toward it, and how it appears in the model.
  - **`type: technical`** — a system or timer that triggers a use case from
    outside: a scheduler, an inbound callback, the system account. The same
    three beats: what it is, what it triggers here, and how the model records
    it. Its contract, where it has one, stays in the dependency tables.
  - A beat the repository cannot answer is left out and raised as a review
    note, never filled in with a plausible sentence. "Nobody has
    stated which right this needs" is information; an invented right is not.
  - Another bounded context or a module is a dependency and belongs in the
    dependency tables, never here. Name a bank, a portal, or a scheduler here
    only for what the context needs from it or what it triggers, and leave its
    contract to the tables. A tenant is not an actor either: it appears as the
    administrator user that changes settings.
  - Rights are stated here, not argued. Why a right is split — separation of
    duties, four eyes — is a modeling decision and belongs in `domain.md`, beside
    the invariant it protects. A modeling decision that was contested, is
    expensive to reverse, or would otherwise be re-litigated is an
    `architecture/adr/` record instead — one per concern, with its history — and the
    chapter's `related` points at it. There is no `decisions.md` here: a
    decision log beside the model is a second copy of the *why*, and it goes
    stale on the side nobody reads.
    A context whose rights need a screen-to-right matrix closes the file with one
    `## Rights` section carrying that table.

- **dependencies.md** — Outbound dependencies on other bounded contexts or
  modules, and known inbound dependents. The tables live under
  `## Dependencies` in `context.md` until they outgrow it; this file exists
  only once they have moved.
  - Use explicit DDD relationship semantics (`ACL`, `Customer/Supplier`,
    `Partnership`, `OHS + Published Language`, etc.) instead of ad hoc
    integration prose.
  - For each relationship, document the DDD pattern, why or what the
    dependency relies on, and the mechanism and the contract. A strategic rule
    that constrains the relationship is a sentence under its table.
  - An actor chapter never restates one of these relationships: another bounded context or a
    module is a dependency, not an actor, and a `technical` actor is named there only for what
    it triggers.

## Field rules

- `context.md` Feature Flag and Setting chapters carry `key`: the identifier
  as the code spells it, a single plain string — `key: checkout.express` — and
  never a reference. It is what a flag check or a configuration read found in
  code resolves to, so a switch chapter without one is an error. Both may
  carry `default`: `on` or `off` for a flag, the shipped value for a setting.
  A Setting chapter also carries `scope`, one of `user`, `tenant`, `system` —
  who may change it at runtime. A flag has no `scope`: it is decided at
  release, and writing one on it is an error. No other chapter carries any of
  the three.
- `context.md` carries `c4` on its file-level block: the C4 element that hosts the
  context, per "C4 model" in `devbook-architecture.md` — a `container` for a context that
  ships as a service, a `component` for one that runs as a module. How it ships, its
  relationships to other contexts, and its subdomain class are that element's, and
  no `domain/` chapter restates them. Moving a context from module to service, or
  back, is a decision worth an `architecture/adr/` record that `context.md`'s `related`
  points at. A `context-map.md`, a `bounded-context` chapter, or a `deployment`
  field left from before contract 39 is an error naming `039-context-map-joins-c4`.
- Actor chapters may carry a `role` field: the role, claim, or group name
  the authorization layer checks for this actor, as the code spells it — e.g.
  `role: Consultant` or, where one actor holds several, `role: [Consultant,
  TeamLead]`. Like `key`, entries are plain application identifiers,
  not `<path>#<heading-slug>` references: the name lives in the repository's
  authorization configuration, so the field produces no graph edge and the value
  is never validated here. It is the fourth beat made addressable — a role check
  found in code resolves to the `user` whose `role` matches. Omit it when the
  actor has none, which is the usual case for `organisation` and `technical`;
  no other chapter type carries it. `role` here is the RBAC role a right is
  granted to, never the role a domain object plays in a relationship — that is
  modelled in `domain.md`.
- In the dependency tables — under `## Dependencies` in `context.md` or in
  `dependencies.md` — use explicit DDD relationship terminology for each
  cross-context row when applicable (for example: `ACL`,
  `Customer/Supplier`, `Partnership`, `OHS + Published Language`).

## Templates

### context.md

```markdown
# <Bounded Context Name>

\`\`\`meta
index: root
type: context
c4: [<system>.<container>.<component>]
code: [<src/the/context's/folder>]
\`\`\`

What this context is responsible for, in one or two sentences.

Inside the boundary: <the things this context owns and decides>.

Outside it: <what it deliberately does not own, and which context answers it
instead>.

## <Switch Name>

\`\`\`meta
type: feature-flag
key: <flag.key.as.the.code.checks.it>
default: off
related: [.devbook/domain/<context>/features.md#<heading-slug>]
\`\`\`

Decided at release, from configuration. Who owns the rollout, what turning it
on changes, and when the flag is retired.

## <Setting Name>

\`\`\`meta
type: setting
key: <setting.key.as.the.code.reads.it>
scope: user
default: <the shipped value>
related: [.devbook/domain/<context>/features.md#<heading-slug>]
\`\`\`

Chosen at runtime by whoever `scope` names. What each value does — whether it
turns the capability on or shapes how it behaves.

## <User Name>

\`\`\`meta
type: user
role: <RoleNameAsTheAuthorizationLayerSpellsIt>
related: [.devbook/domain/<context>/features.md#<heading-slug>]
\`\`\`

The actor chapters, exactly as in `actors.md` below, while the context keeps
them here.

## Interfaces

The UI, routes, ports, and commands that reach the context, and the published
language it offers other contexts.

## Structure

![<Context> components](c4:<component-view-key>)

The parts with a distinct responsibility, and what each one guarantees.

## Runtime

![<Flow>](c4:<dynamic-view-key>)

## Dependencies

### Outbound dependencies

| Depends on (context, module, or building block) | DDD pattern | Why | Mechanism and contract |
|---|---|---|---|
| <OtherContext> | <ACL / Customer-Supplier / Partnership / OHS + Published Language> | <reason this context needs it> | <port, event, or API, and its contract> |

### Inbound dependents (known)

| Consumer (context/module) | DDD pattern | What it relies on | Mechanism and contract |
|---|---|---|---|
| <OtherContext> | <ACL / Customer-Supplier / Partnership / OHS + Published Language> | <what would break if changed> | <port, event, or API, and its contract> |
```

The whitebox sections are structural: they carry no metadata block, each is
optional, and `## Dependencies` comes last. Its tables are the ones
`dependencies.md` describes, one heading level down.

### actors.md

Only once the actor chapters have outgrown `context.md`; then every one of them
moves here.

```markdown
# Actors

\`\`\`meta
type: actors
\`\`\`

> Who works with this bounded context: the users that operate it, the
> organisations it acts toward, and the technical actors that trigger it.
> Another bounded context or module is a dependency and belongs in the
> dependency tables, never here.

## <User Name>

\`\`\`meta
type: user
role: <RoleNameAsTheAuthorizationLayerSpellsIt>
related: [.devbook/domain/<context>/features.md#<heading-slug>]
\`\`\`

Who this user is, in one sentence, naming the term the screens use where it
differs from the model term.

What it does in this context, in business language, pointing at the feature
chapters those actions live in.

What the model holds it to: the required field, audit trail, or recorded
submitter where the model actually records the role.

Which right it needs, and where that right is configured.

## <Organisation Name>

\`\`\`meta
type: organisation
\`\`\`

Who this organisation is, what the context needs from it or does toward it,
and how it appears in the model.

## <Technical Actor Name>

\`\`\`meta
type: technical
related: [.devbook/domain/<context>/context.md#dependencies]
\`\`\`

What this actor is, what it triggers in this context, and how the model records
it. Its contract lives in the dependency tables.

## Rights

| Action | <User> | <User> |
|---|---|---|
| <what can be done> | <the right it needs, or —> | <the right it needs, or —> |
```

The `## Rights` section is present only where the context's rights want a matrix.
It is the file's one structural section: it carries no metadata block, and it
comes last.

### dependencies.md

Only once the dependency tables have outgrown `context.md`'s `## Dependencies`
section; then the section moves here whole.

```markdown
# Dependencies

\`\`\`meta
type: dependencies
\`\`\`

> Dependencies this bounded context has on other bounded contexts,
> modules, and building blocks, and known dependents, by DDD pattern, with the
> mechanism and the contract.

## Outbound dependencies

| Depends on (context, module, or building block) | DDD pattern | Why | Mechanism and contract |
|---|---|---|---|
| <OtherContext> | <ACL / Customer-Supplier / Partnership / OHS + Published Language> | <reason this context needs it> | <port, event, or API, and its contract> |

## Inbound dependents (known)

| Consumer (context/module) | DDD pattern | What it relies on | Mechanism and contract |
|---|---|---|---|
| <OtherContext> | <ACL / Customer-Supplier / Partnership / OHS + Published Language> | <what would break if changed> | <port, event, or API, and its contract> |

## Notes

- Prefer explicit DDD pattern names over free-text integration wording.
- Flag any dependency that crosses a bounded-context boundary without an
  anti-corruption layer or published language, so it can be revisited.
- Link to the relevant `domain-interaction-diagram` / `context-mapping`
  artifact if one exists for this relationship, instead of duplicating it.
```
