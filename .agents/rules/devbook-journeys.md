---
name: devbook-journeys
description: How an end-to-end journey is written in a bounded context's scenarios.md — its parts, steps, setup fields, screenshot points, and address.
---

# Journeys

A **journey** is one end-to-end walk through the product, written as a `##`
chapter typed `scenario` in its bounded context's scenarios file —
`scenarios.md`, a split `scenarios.<name>.md`, or a split's subpage
`scenarios.<name>.<page>.md`. Its `###` headings are the
journey's **parts**, and its steps are list items under them. Keep two words apart
in every rule: the journey is the `scenario` chapter; a **scenario case** is a
`#### Scenario:` under a requirement, which points at one part with `Proved by:`
per `devbook-domain-behaviour.md`. Because a journey is a chapter, any number of features and
requirements point at it through `related`, and it points back.

| Element | Convention | Checked |
|---|---|---|
| Recognition | `type: scenario` in the block under a `##` of a scenarios file. Every `##` there is a journey. The type on a file-level block, or on a chapter of any other file, is an error; `032-scenarios-md` folds the pages of contract 31 into `scenarios.md`. | Yes |
| Location | `.devbook/domain/<context>/scenarios.md`, `scenarios.<name>.md`, or `scenarios.<name>.<page>.md`, in the context of the requirements whose cases point at its parts — a part proves cases in its own bounded context only, and a `Proved by:` from another context is a finding at the severity `policy["testing.level"]` gives every proof finding. Any other folder is an error. `.devbook/scenarios/` holds profiles and data sets, never a journey. | Yes |
| Address | `<scenarios file>#<journey>`, the journey's anchor in its file. It is the journey's identity for every tool; the same name in two files is two journeys. | Yes |
| Anchors | Every journey and part heading is unique in its file, so `<scenarios file>#<anchor>` names one. | Yes, a repeat is an error |
| Language | English only: headings, steps, captions, labels, and every keyword. | The keywords only |
| Lead | One paragraph under the journey's block: who does what, and why it matters. | No |
| Setup fields | `start`, `actor`, `data`, `profile`, `flags`, `settings` on the journey's block, per the table below. | Yes, the references resolve |
| Parts | Each `###` under a journey is one part, titled as an outcome the actor reaches. A part, and any heading under it, carries no `meta` block; a part stays addressable as `<scenarios file>#<part>`. | Yes, the exemption |
| Steps | List items opening with a bold **Given**, **When**, **Then**, or **And**. One action or one observable outcome per step, and no other keyword. | Yes, the keyword set |
| Screenshot point | `![caption](shot:<label>)` between step lists, never inside one, and inside a journey. The label is `[a-z0-9-]+`, unique in the file. | No: the tool that takes it checks it |
| Reference elsewhere | `![caption](scenario:<context>/<scenarios file>#<label>)` shows a screenshot on another page; `related: [<scenarios file>#<journey>]` links a journey and `#<part>` a part. | The reference resolves |
| Fields | `related`, `date`, `aliases`, `ext.*`, and the six setup fields. `tests` is an error: the journey is the test. A merged journey is in force; what proves it is its run. | Yes |
| Runs | `<scenarios file without .md>/<journey>/`: `run.json` and one PNG per label, beside the file, so a subpage's journey runs into `scenarios.<name>.<page>/<journey>/`. | By the scenario tools |

The setup fields say where the journey starts and in which configuration it runs.
They are legal on a journey's block and nowhere else. A reference is written from
the scenarios file's folder — its bounded context — or from the repository root.

| Field | Meaning | Resolves to |
|---|---|---|
| `start` | The route the journey opens on, relative to the profile's base URL, as `[portal:]/route`. A bare route opens on the profile's first portal. | A portal in the profile |
| `actor` | Who is signed in at the start, as `[portal:]<path>#<slug>`; a journey that crosses portals lists one per portal. | A `user`, `organisation`, or `technical` chapter |
| `data` | The named test data sets imported, in order, before the journey starts. | A data set in `.devbook/scenarios/data/<name>/` |
| `profile` | The named configuration to run under; absent means `default`. | A profile in `.devbook/scenarios/profiles.json`, when the repository has one |
| `flags` | The feature flags switched on for this journey; a leading `-` switches one off. A switch modelled as a `setting` goes under `settings` as `=true` or `=false`. | A `feature-flag` chapter |
| `settings` | The settings set for this journey, as `<path>#<slug>=<value>`. | A `setting` chapter |

The effective configuration is the profile with the journey's `flags` and
`settings` on top. Put a flag or a setting on the journey only when it depends on
it; one that describes the environment belongs in the profile. Never write a
secret or a URL as a value: the profile names an environment variable as
`env:<NAME>`.

```markdown
# Scenarios

\`\`\`meta
type: scenarios
\`\`\`

The end-to-end journeys of the work context.

## Set up and fill the backlog

\`\`\`meta
type: scenario
related: [features.md#backlog-board, features.md#backlog-items]
start: /products/webshop/backlog
actor: actors.md#product-owner
data: [webshop-without-statuses]
flags: [context.md#new-board]
\`\`\`

A product owner sets up the backlog of a new product, adds the first item and moves it on.

### Statuses are set up

- **Given** a product "Webshop" with no backlog statuses
- **When** I create the statuses "New", "Doing" and "Done"
- **Then** they appear as board columns in that order

![The board with three empty columns](shot:statuses-set-up)
```

## Where a journey lives

**Journeys live in `scenarios.md`, beside the requirements they prove.** A
journey is one end-to-end walk through the product: a `##` chapter typed
`scenario` in the context's `scenarios.md`, with its `###` parts and their
Given/When/Then steps. A requirement's case points at the part that proves it, so
one journey proves the requirements of as many features as it walks through, and a
feature or requirement points at a journey through `related` like at any other
chapter. A journey sits in the context of the requirements it proves, and a part
proves cases in that context only: a case another context promises is proved at
`seam` there, or by a journey of its own. The check reports a `Proved by:` into
another context's journey. Its runs sit beside
the file, in `scenarios/<journey>/`; profiles and data sets live in
`.devbook/scenarios/`, which holds no journey.

A split `scenarios.<name>.md` may hold several journeys: those of one subject, such as
`scenarios.returns.md`. It may split once more into subpages, `scenarios.<name>.<page>.md`,
when the subject is walked again under another variant, such as
`scenarios.returns.courier.md`; no deeper level exists.
