# AI Adoption Map

```meta
rating: adopted
type: adoption-map
related: [".devbook/tech/ai-development.md"]
```

> How this repository is developed with AI, read along the seven-stage delivery path and
> the three layers beneath it. `.devbook/tech/ai-development.md` registers the tools;
> this folder records how they are used, where, and how far.

## The loop

```mermaid
graph LR
    decide["1 · Decide"] --> specify["2 · Specify & plan"] --> code["3 · Code"] --> verify["4 · Verify"] --> pr{{"pull request"}} --> integrate["5 · Integrate"] --> release["6 · Release & deploy"] --> operate["7 · Operate & feedback"]
    operate --> decide
    subgraph layers [Underneath the path]
        thread["Spec ↔ code thread"]
        upkeep["Upkeep loop"]
        harness["Agent harness"]
    end
    u01["Devbook chapters through flow-spec"]:::adopted
    u02["Import plans"]:::adopted
    u03["Estimate against landed work"]:::trial
    u04["Answer remarks"]:::trial
    u05["Code gate through flow-code"]:::adopted
    u06["Plan items pasted into a session"]:::adopted
    u07["Roles bound to specialist agents"]:::adopted
    u08["Worktree session per change"]:::adopted
    u09["Rules wrapped per host"]:::adopted
    u10["Backlog as the delivery tracker"]:::adopted
    u11["Run tracking on delivery surfaces"]:::adopted
    u12["Session telemetry to the app"]:::adopted
    u13["Out-of-scope findings become issues"]:::retired
    u14["Guidance from MCP servers"]:::retired
    u15["QA agent on the running application"]:::adopted
    u16["Repository procedures"]:::trial
    u17["Devbook checks around a flow"]:::trial
    u18["Personal Validation gate"]:::adopted
    u19["Merge-ready and CI repair"]:::trial
    u20["Alerts to work items"]:::candidate
    u21["What an unattended run may do"]:::trial
    u22["Scheduled issue sweep"]:::trial
    u23["Scheduled merge review"]:::trial
    u24["Scheduled devbook upkeep"]:::trial
    u25["Scheduled devbook sync sweeps"]:::candidate
    u26["Scheduled instruction review"]:::trial
    u27["Scheduled package update"]:::trial
    u28["Scheduled reports"]:::trial
    u29["Scheduled security review"]:::candidate
    u30["Plugins from versioned marketplaces"]:::adopted
    u31["Skills loaded on demand"]:::adopted
    u32["MCP servers for live state"]:::adopted
    u33["Flows configured by the stack config"]:::adopted
    u34["Backlog Tools skills"]:::adopted
    u35["Devbook convention and its tools"]:::adopted
    u01 --- specify
    u01 --- thread
    u02 --- specify
    u03 --- specify
    u04 --- specify
    u05 --- code
    u05 --- verify
    u06 --- code
    u07 --- harness
    u08 --- harness
    u09 --- harness
    u10 --- decide
    u11 --- harness
    u12 --- harness
    u13 --- decide
    u14 --- harness
    u15 --- verify
    u16 --- verify
    u17 --- verify
    u17 --- thread
    u18 --- verify
    u18 --- integrate
    u19 --- integrate
    u20 --- operate
    u21 --- harness
    u22 --- decide
    u22 --- code
    u23 --- integrate
    u24 --- upkeep
    u25 --- thread
    u26 --- upkeep
    u27 --- upkeep
    u28 --- operate
    u29 --- operate
    u30 --- harness
    u31 --- harness
    u32 --- harness
    u33 --- harness
    u34 --- harness
    u35 --- harness
    u01 -->|agreed spec| u02
    u01 -->|apply-change| u05
    u02 -->|prompt entries| u06
    u03 -->|effort:| u02
    u04 -->|chapter fixes an answer needs| u01
    u05 -->|verify| u15
    u05 -->|spec check| u17
    u06 -->|through the gate| u05
    u10 -->|what you pick| u01
    u15 -->|evidence| u18
    u17 -->|drift found| u18
    u20 -->|would enter Decide| u10
    u22 -->|draft pull requests park here| u18
    u24 -->|the drift table| u25
    u25 -->|draft pull requests| u18
    classDef adopted fill:#1a3a22,stroke:#72c086,color:#f8f9fa
    classDef trial fill:#3d2e00,stroke:#d4a72c,color:#f8f9fa
    classDef candidate fill:#202023,stroke:#737379,stroke-dasharray:4 3,color:#f8f9fa
    classDef hold fill:#2b2b30,stroke:#adb5bd,color:#f8f9fa
    classDef retired fill:#121214,stroke:#545459,color:#adb5bd
```

Each usage joins every stage or layer it lists, shaded by its rating. A labelled arrow is a
hand-off its `feeds` records.

## What the loop shows

- **Adopted ends at the pull request.** Every stage before it has an adopted usage:
  - the tracker at `decide`
  - chapters and import plans at `specify`
  - pasted plan items and the code gate at `code`
  - the QA agent and Personal Validation at `verify`

  Eleven more adopted usages are the `harness` they stand on. All eighteen have recorded evidence. No
  usage in the `upkeep` loop is adopted, and neither is any whose home is `integrate`,
  `release` or `operate`.
- **Trial is wired, not proven.** None of the twelve `trial` usages has recorded evidence:
  two are `partial`, three have `fired` without publishing anything, and seven have none.
  Seven of them wait on one event. The six trial schedules and the unattended-run limits
  they run under all move up when a schedule publishes its first issue or pull request.
  They come down if none does.
- **`verify` splits five ways, `integrate` shows its gaps.** Build and tests, review,
  functional QA, spec conformance, and acceptance each run on a different tool. At
  `integrate`, review and readiness have a usage each. CI checks and the merge have none,
  and the merge stays the owner's by intent.
- **`release` is empty.** Deployment runs as `azd` and the release workflows and has no AI
  usage of its own. The emptiness is the finding, not a gap to fill.
- **Production does not reach `decide` yet.** Alerts to work items would close the loop
  from `operate`, but it is a `candidate` whose workflow fails its preflight. The security
  review would only add its findings to a bundle report, and is kept out on purpose.
- **The layers carry the rest.** The spec ↔ code thread is written at `specify` and checked
  at `verify`; the sync sweeps that would level it between runs are a `candidate`. The
  upkeep loop's devbook and instruction schedules land draft pull requests at `integrate`;
  package update leaves each major bump to a person. The harness holds what
  every session stands on: plugins, skills, MCP servers, the stack config, roles, worktrees,
  rules, run tracking, and telemetry. It also
  holds the limits every schedule runs under, and the retired guidance servers.

## Usage files

| File | Covers |
| --- | --- |
| `01-plan.md` | Agreeing and sizing work: devbook chapters through `flow-spec`, import plans, estimates, answered remarks. |
| `02-code.md` | Making a change, and what fires around it. |
| `03-test.md` | Proving a change: the QA agent, repository procedures, devbook checks around a flow, and Personal Validation. |
| `04-release-operate.md` | Getting a change to `main` and a production failure back into the loop. |
| `05-unattended-runs.md` | The schedules selected from the catalog, and what an unattended run may and may not do. |
| `06-harness.md` | What every session stands on: plugins, skills, MCP servers, the stack config, Backlog Tools, and the devbook convention. |
| `concepts.md` | The ideas the practices above rest on. |

`02-code.md` holds these usages:

- the code gate
- plan items pasted into a session
- the roles and their agents
- worktree sessions
- per-host rules
- the Backlog tracker
- run surfaces
- the session telemetry hook
- the retired findings-to-issues hook and guidance servers

## What the adoption left out

The parts of the stack left out on purpose have no chapter, because nobody works that way
here: `devbook-derived`, because nothing derived is committed
([local ADR 0089 §1](../arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md#1-the-markdown-is-canonical-and-the-index-is-derived)), and
`devbook-collaboration`. The `security-review` schedule stays a
[candidate](05-unattended-runs.md#scheduled-security-review).

## AI development vocabulary

The [AI Coding Dictionary](https://www.aicodingdictionary.com/) names the
concepts of agent-driven development. The tables below index its terms: the
right-hand column says what each denotes **in this repository** and links the chapter
that records the usage, or the `.devbook/tech` chapter that registers the technology.

### The model

| Term | In this repository |
|---|---|
| Model provider | Anthropic, for the harness, via [Claude Code](../tech/ai-development.md#claude-code). The product calls no hosted model ([ADR 0095 §1](../arc42/adr/0095-model-calls-and-audio.md)). |
| Model, inference, next-token prediction, parameters, training | Vendor-side concepts. Nothing here configures them. |
| Harness | [Claude Code](../tech/ai-development.md#claude-code) |
| Effort | Not configured. `CLAUDE.md` records that this repository sets no model or effort override. |
| Token, input/output tokens, cache tokens, prefix cache | Not configured. The product measures them: [Insights](../domain/insights/context.md#ai-usage-metrics). |
| Non-determinism | Why the [testing layer](../tech/testing.md) exists in the shape it does. |

- **Effort:** Runs take each plugin's default.
- **Non-determinism:** Deterministic checks (`dotnet test`, the devbook-meta check, CodeQL)
  gate what a non-deterministic agent produces.

### Sessions, context windows, and turns

| Term | In this repository |
|---|---|
| Agent | Every `flow-*` run of the [delivery engine](06-harness.md#flows-configured-by-the-stack-config), plus its [specialist agents](02-code.md#roles-bound-to-specialist-agents) |
| Session | One worktree's run, the isolation unit: a [worktree session per change](02-code.md#worktree-session-per-change), on [Git](../tech/tooling.md#git) |
| System prompt | Composed from the harness plus [repository instruction files](02-code.md#rules-wrapped-per-host) |
| Context window | The budget a run's record on the [delivery surfaces](02-code.md#run-tracking-on-delivery-surfaces) outlives: a resumed session reattaches to it |
| Turn, stateful, stateless | Harness-level. The repository's own statefulness is the dashboard run record and the checked-in devbook folders. |

- **Session:** `.claude/` holds per-session state.

### Tools and environment

| Term | In this repository |
|---|---|
| MCP | [MCP servers for live state](06-harness.md#mcp-servers-for-live-state) |
| Tool, tool call, tool result | The MCP surfaces above, plus the harness's own file and shell tools |
| Environment | [.NET Aspire](../tech/shared.md#net-aspire)'s app model: a running system, logs, and traces for an agent to observe |
| Filesystem | The worktree. `.agents/rules/context-loading.md` limits which devbook folders a given workflow may read. |
| Sandbox | The git worktree, plus `aspire start --isolated` for ports and user-secrets state |
| Permission mode, permission request | Harness-level and unpinned. The repository-level equivalent is Personal Validation, which no run may skip. |

- **MCP:** The servers are Backlog's own, Microsoft Learn, JSdotNet App Defaults, and the [delivery surfaces](02-code.md#run-tracking-on-delivery-surfaces). Aspire and [Playwright](../tech/testing.md#playwright) are driven through their CLIs instead. Repository guidance is not one of them. It is checked in under
  `.devbook/arc42/adr/guidelines/` and `.devbook/design/`; JSdotNet App Defaults serves only the org defaults a checked-in record cites, and that record wins.

### Failure modes

| Term | In this repository |
|---|---|
| Knowledge cutoff | Why agents consult the `microsoft-learn` MCP server and the guidelines under `.devbook/arc42/adr/guidelines/` rather than memory |
| Parametric vs. contextual knowledge | The whole reason the five `.devbook/` folders are checked in: project facts are read, not recalled |
| Attention degradation, smart zone | Why long runs hand off rather than continue, and why chapters are kept short |
| Hallucination | Deterministic checks catch it: a broken `depends-on` fails the devbook-meta check, a wrong API the build |
| Sycophancy | Every `flow-*` run closes on a review and on Personal Validation: a person decides, not the agent |

### Handoffs

| Term | In this repository |
|---|---|
| Handoff, handoff artifact | The run record on the [delivery surfaces](02-code.md#run-tracking-on-delivery-surfaces): a resumed session reattaches instead of opening a duplicate |
| Compaction, autocompact, clearing | Harness-level. The standing brief and the devbook folders make a fresh session cheap to start. |
| Primary source | The code, `Directory.Packages.props`, the workflows, `.devbook/arc42` — what a `.devbook/tech` chapter is written *from* |
| Secondary source | This folder. `.devbook/tech` records outcomes and `.devbook/arc42` the reasoning; `.devbook/arc42` wins a disagreement. |
| Spec, ticket | Backlog entries (local ADR 0096) and the GitHub issues they sync with |

### Memory and steering

| Term | In this repository |
|---|---|
| AGENTS.md | `AGENTS.md`, imported by `CLAUDE.md` — see [repository instruction files](02-code.md#rules-wrapped-per-host) |
| Context pointer | Every `related` and `depends-on` reference, and the standing brief's links into `.agents/rules/` |
| Progressive disclosure | The design of the whole devbook convention, from a short brief down to its chapters |
| Skill | [Skills loaded on demand](06-harness.md#skills-loaded-on-demand): the plugin `flow-*` and `schedule-*` skills, and the `.agents/skills/` procedures |
| Subagent | [Roles bound to specialist agents](02-code.md#roles-bound-to-specialist-agents) — `architecture:architect`, `csharp-coding:coding`, `qa:qa`, and the rest |
| Memory system | Not adopted. Cross-session state is the checked-in devbook folders and the delivery surfaces' run record. |

- **Progressive disclosure:** A short brief points at scoped instruction files, which point
  at chapters, which point at each other.
- **Memory system:** Keeping cross-session state in those two places is deliberate, because
  a human can read both.

### Patterns of work

| Term | In this repository |
|---|---|
| Automated check | The deterministic gates listed below |
| Automated review | The [scheduled merge review](05-unattended-runs.md#scheduled-merge-review), and the `phase-verify` stage every code-modifying flow runs |
| Human review | [Personal Validation](03-test.md#personal-validation-gate) — the gate no flow may skip and no agent may self-approve |
| Human-in-the-loop | The default mode of every `flow-*` run |
| AFK | The [unattended runs](05-unattended-runs.md) selected from the `delivery-schedule` catalog |
| AX | What `src/Harness/` is for: it gives the UI a URL an agent can drive |
| DX | The Aspire one-command start, and MSBuild defaults a new project cannot forget |
| Design concept, grilling, prototyping | `.devbook/design/` and the `ux-design` plugin's wireframe and review skills |
| Vibe coding | Explicitly not the model here: the [code gate](02-code.md#code-gate-through-flow-code) exists to prevent it |

- **Automated check:** `dotnet test`, `dotnet build`, CodeQL, the devbook-meta check and `check-metadata.mjs`, and `apksigner verify`.
- **AX:** An agent cannot drive a MAUI head, so the harnesses serve the same UI at a URL.

## Reading and extending the folder

Every chapter carries `rating` and `date`, and says where it works with `stage`, `layer`,
or both; its file places nothing. Three more fields say how it connects:

- `substage` names the part of a stage it works in.
- `feeds` names the chapters it hands work to.
- `evidence` says how much its rating rests on.

`rating` rates the **usage** on the ladder `.devbook/tech` uses, from `candidate` through
`trial` and `adopted` to `hold` and `retired`. It moves only when the **Adopted by** line
says the way of working changed. Below `adopted`, **Moves up when** names the event that
would move it.

A new chapter goes in the file for its part of the flow. Register its tool in
`.devbook/tech` first, name it in `depends-on`, and change the table and diagram above in
the same edit.
