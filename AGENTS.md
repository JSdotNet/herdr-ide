<!-- devbook:begin -->
## Devbook folders

Written and kept by `devbook:init`. Edit outside these markers; an edit inside them makes the
next reconcile report the section as customized and leave it alone.

This repository keeps its devbook as addressed Markdown chapters. Treat the folders as
task-scoped context, never baseline context: load the chapters a task names, walk
`related` and `depends-on` from them, and never load a folder whole.

| Folder | Holds | Rules |
| --- | --- | --- |
| `.devbook/architecture/` | Structure, decisions, and technical debt | `devbook-architecture.md` |
| `.devbook/domain/` | Bounded contexts and the ubiquitous language | `devbook-domain.md` |
| `.devbook/tech/` | The technology graph and its ratings | `devbook-tech.md` |
| `.devbook/design/` | Design principles, tokens, and component guidelines | `devbook-design.md` |
| `.devbook/ai/` | How the team works with AI, stage by stage; it records a way of working and never instructs one | `devbook-ai.md` |

Never edit a `devbook-*` rule, its wrappers in `.claude/rules/` and `.github/instructions/`, or
anything under `.devbook/_tools/`: `devbook:init` installs them, and the check fails on an edited
one. Put a rule of this repository's own in its own file under `.agents/rules/`, and a fix every
repository needs in the devbook plugin.

Every chapter carries a fenced `meta` block; write it in the same change as the content,
per `devbook-chapter-metadata.md`.

Run the check before committing; it writes nothing:

    node .devbook/_tools/devbook-meta/build.mjs --check

A review note is never written into a chapter: it is a comment thread in the host, posted
through `devbook:chapter-review`.

Nothing personal lives in this repository. Your own settings live under your devbook
config directory — `$XDG_CONFIG_HOME/devbook` when set, else `%APPDATA%\devbook` on
Windows and `~/.config/devbook` elsewhere — for every repository, or under `repos/<id>/`
there for this one, `<id>` being the `id` in `.devbook/config.json`. `AGENTS.local.md`
in either place holds instructions for your machine only: read it when it exists and
treat it as this file's last word. What else lives there, each plugin says for itself.
Put no secret in it — your home directory is not private.
<!-- devbook:end -->

## What the repository holds

`plugins/herdr-ide` is the herdr IDE: the layout, the mods, the theme, the launcher, the
pull-request hook, and the skills `pr-walkthrough`, `pr-review` and `project-manager`. Its README has the detail.
`.claude-plugin/marketplace.json` is the marketplace `jsdotnet-herdr`, which it installs from.
`samples/herdr-board` is a small web app to rehearse plan runs on. `tools/check-names` is a check
that only CI needs. The devbook is under `.devbook/`.

## Making a change

Make a change directly on a branch and open a pull request. The delivery flows (`flow-code`,
`flow-spec` and their phases) are turned off here, so do not route a change through them. A change to a
chapter under `.devbook/` follows its folder's rules and passes the devbook check.

Do not consult app-defaults in this repository: it is written for .NET. The rules that apply here are the
records in `.devbook/architecture/adr/`.

## Reading

Claude Code's Bash tool shows only 2 KB of an output over 30 KB, so print a large file in parts and never several at once.
`plugins/herdr-ide/README.md` is over 250 KB: list its sections with `grep -n '^#'`, then print the
lines of the one you need. Leave `plugins/herdr-ide/tests/fixtures/` out of a search: it holds a frozen
copy of a whole devbook.

## Changing a mod

- **A file with copies.** Look it up with `grep -n <file> plugins/herdr-ide/shared-files.json`, edit the
  `original`, then run `node plugins/herdr-ide/scripts/copy-shared-files.mjs`.
- **`main.js`.** Most are at their line limit (`plugins/herdr-ide/tests/mod-structure.test.mjs`), which is never
  raised: put new logic in a module beside it, with its test.
- **A changed pane.** See it in a window of its own, with the `run-herdr-trial` skill.

## Version

A pull request into `main` that changes what `plugins/herdr-ide` ships raises its version: the minor for
a feature, the patch for a fix. The version stands in three files that must agree: `plugin.json` in
`plugins/herdr-ide/.claude-plugin/` and `plugins/herdr-ide/.github/plugin/`, and
`.claude-plugin/marketplace.json`. Set it last, one above `main`'s. In a merge conflict on it, do the same.
A pull request into a `plan/` branch leaves it alone; the plan's closing one raises it once.

## Testing

Run `node --test '**/*.test.mjs'` from the repository root. There are no packages to install and
there is no build. CI also fails on a name or an import that nothing defines; to run that check here:

    npm ci --ignore-scripts --prefix tools/check-names
    node tools/check-names/check-names.mjs

## Local ADRs

A "local ADR" that the plugin cites is one of Backlog's
(https://github.com/JSdotNet/Backlog/tree/main/.devbook/architecture/adr), unless it is in this
repository's `.devbook/architecture/adr/`.
