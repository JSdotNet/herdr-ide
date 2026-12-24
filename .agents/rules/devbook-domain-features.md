---
name: devbook-domain-features
description: Authoring rules for a bounded context's features.md or skills.md and their split files, with the template of each.
---

# Features and skills

Beside `devbook-domain.md`, for `features.md`, `skills.md`, and their split files.

**A context takes `features.md` or `skills.md`, never both.** They answer the same question —
what does this context let someone do — for a running application and for a repository whose
product is procedures.

- A feature says what a person can do and why, in business language, and draws its flow. It
  names no code span, file, decision record path, or endpoint: the mechanism is `context.md`'s,
  and a record is reached through `related`.
- It uses no promise word — SHALL, must, never, always, cannot, refuse. A promise is a
  requirement. The feature and its chapter in `requirements.md` name each other in `related`.
- The check counts words outside fences and headings: a lead past `policy["prose.feature-lead"]`
  (120) or a sub-feature past `policy["prose.sub-feature"]` (60) warns at `policy["prose.level"]`
  1, the default, and fails at 2.
- A skill *is* a feature, so `skills.md` uses the same two types: one `feature` per skill, headed
  exactly as a user types it, its stages or modes as `sub-feature`s and never a `##` of their
  own. Say what it lets someone do and guarantees, not how it is implemented.

Fields a feature or sub-feature may carry, each omitted when it has nothing to point at:

| Field | Holds |
|---|---|
| `depends-on` | The features that must be delivered first, as chapter references |
| `feature-flag` | The `feature-flag` chapters in a `context.md` that gate it. The switch's chapter, never its bare key |
| `setting` | The `setting` chapters in a `context.md` that gate or configure it |
| `playthrough` | A demo's playthrough of a journey that walks it, per `devbook-demos.md` |

A reference to a chapter of another type is an error. It says that chapter and switch are the
same capability, never how far a rollout is.

## Template: features.md

```markdown
# Features

\`\`\`meta
type: features
\`\`\`

> What this bounded context supports, in business language.

## <FeatureName>

\`\`\`meta
type: feature
feature-flag: [.devbook/domain/<context>/context.md#<switch-heading-slug>]
related: [.devbook/domain/<context>/requirements.md#<feature-heading-slug>]
\`\`\`

\`\`\`mermaid
<flowchart of the process it runs, when no domain service owns it>
\`\`\`

<What a person can do with it and why it matters.>

### <SubFeatureName>

\`\`\`meta
type: sub-feature
\`\`\`

<What this part adds under the parent feature.>
```

`skills.md` has the same shape: `# Skills`, `type: skills`, a `## <skill-name>` typed `feature`
that says what the skill does and where it stops, and a `### <Stage or Mode Name>` typed
`sub-feature`.
