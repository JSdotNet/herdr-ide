# herdr-ide answers delivery gates, and the person may hand over Personal Validation

```meta
date: 2026-12-29
c4: [system.ide]
c4-touches: [backlogApp, backlogHerdr]
related: [.devbook/architecture/adr/0001-repository.md, .devbook/architecture/adr/0007-backlog-as-a-setting.md]
```

`herdr-ide` holds and answers delivery gates itself, through its own skill `herdr-ide:sequencer`, and never
depends on the Backlog app for this. Personal Validation goes to the person, until they hand it to the
project manager on the Factory tab. That choice counts per repository and per person.

## Why

```meta
```

A gate is a point where a delivery run waits for an answer. A repository's `.devbook/factory.json` says
which gates a run meets. The kind of gate then says who answers it:

| Gate in `factory.json` | Default | Override |
| --- | --- | --- |
| `personal-validation` | The person | To the project manager |
| `approval` | The person | None |
| `notification`, mode `ask` | The person | None |
| `dependencies`, `no-impediment`, `pr-checks`, `in-iteration` | The project manager | None |
| `notification`, mode `inform` | The project manager | None |

- **Not everyone has Backlog.** A person without it should be able to hand over a gate too.
- **Delivery accepts a delegated answer at Personal Validation only.** An override on `approval` or `ask`
  would give an answer that delivery refuses.
- **The other gates need no judgement.** The four fact gates check a fact, and `inform` holds nothing.
  `pr-checks` reads GitHub. The other three need a tracker, which herdr's own project manager does not have,
  so [they only wait there](#consequences).
- **The approval is the person's to hand over.** The override is therefore theirs alone, and it is off until
  they switch it on.

**The override covers every session of the repository:** queued work, fixers, and sessions the person
started. It holds for herdr's own project manager and for Backlog's.

**The override hands over the clear cases only.** The project manager first runs scripted checks, and then
has the change judged by an agent that did not work on it. When a check fails or that agent is in doubt, the
person gets the gate, with the reason. They also get every `flow-spec` run. The
[README](../../../plugins/herdr-ide/README.md#the-gates-it-decides) lists the checks.

**A repository can stay with Backlog.** While its `delivery.sequencer` binding names Backlog, Backlog's
rules hold for its gates. The override can then only send Personal Validation to the person.

## Rejected

```meta
```

- **Holding the gate in the Backlog app.** A person without Backlog could then hand over nothing.
- **A separate settings tab.** The Factory tab already shows the gates of the repository, so the choice
  belongs beside them.
- **A mark per session.** The person would have to set it again for every session, and fixers start without
  them.
- **Committing the override in the repository.** A merged pull request could then hand over the approval of
  everyone who works there.

## Consequences

```meta
related: [.devbook/architecture/05-building-block-view.md#the-herdr-ide]
```

**An approval can end in a merge.** An approved pull request leaves draft, and the repository's auto-merge
workflow may then merge it.

**Without Backlog, a tracker gate only waits.** Herdr's own project manager reports `dependencies`,
`no-impediment` and `in-iteration` to the person and clears none of them. Such a gate ends when its `timeout`
parks the run, or when the project manager stops looking. A repository without Backlog should leave them out
of its `factory.json`.

**A session could change the override.** The settings file is in herdr's app home, where any process of the
person's account can write. Two things limit the risk:

- No project manager writes the file.
- The committed `autonomy.ceiling` in `.devbook/config.json` still caps the override. At `manual`, only the
  person answers Personal Validation.

**Backlog's project manager counts on more here.** It has to follow the override, so a change to how the
override is kept [needs a change in Backlog too](0001-repository.md#consequences).
