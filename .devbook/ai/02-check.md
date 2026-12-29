# Check

```meta
rating: adopted
type: stage
related: [.devbook/architecture/adr/0006-tests.md]
```

What holds a session back, and how finished work is checked.

## The Person Opens the Pull Request

```meta
rating: adopted
type: guardrail
stage: [verify]
layer: [harness]
evidence: partial
depends-on: [.devbook/tech/shared.md#claude-code]
related: [.devbook/architecture/05-building-block-view.md#the-herdr-ide, .devbook/architecture/adr/0006-tests.md#why]
date: 2026-12-25
```

In herdr, a session asks the person before it runs `gh pr create`. The hook is the plugin's own, so the
repository is developed under the rule it ships.

- **Used for** — a last look by the person, because a pull request that is ready merges once it is green.
- **Adopted by** — every herdr session with the plugin that is not marked as unattended and was given no plan to run.
- **Evidence** — a test switches the rule off and expects the tests that guard it to fail. How often a person
  declined is not recorded.
- **Limits** — a session that `execute-plan` or the orchestrator started does not ask, nor does one that runs a plan. Outside herdr, Claude
  Code's own permission settings decide.

## Plan Check

```meta
rating: trial
type: skill
stage: [verify]
feeds: [".devbook/ai/01-build.md#one-session-per-change: the gaps to close"]
evidence: partial
depends-on: [.devbook/tech/tooling.md#devbook]
date: 2026-12-28
```

After a plan has merged, the skill `plan-check` compares the code with what the plan promised.

- **Used for** — finding what fell between the entries of a plan.
- **Adopted by** — the repository's owner, after `+herdr-sources`.
- **Evidence** — [JSdotNet/herdr-ide#71](https://github.com/JSdotNet/herdr-ide/pull/71) closes the seven gaps
  it found there.
- **Moves up when** — the next plan is checked this way as a matter of course.
- **Limits** — it reads code and runs tests. That pull request was not tried in a running herdr window.
