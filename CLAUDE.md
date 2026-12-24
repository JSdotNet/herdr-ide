@AGENTS.md

- `pr-review` (`plugins/herdr-ide/skills/pr-review/SKILL.md`): user-invoked and changes no repository, so it does not go through the gate; it reads a pull request at its head commit, drafts remarks beside the person's under the herdr app home, replacing its own undecided ones on a rerun, and posts nothing.
- `pr-walkthrough` (`plugins/herdr-ide/skills/pr-walkthrough/SKILL.md`): user-invoked and changes no repository, so it does not go through the gate; it reads a pull request as the repository's GitHub account, walks the person through it step by step, posts nothing, never checks out the branch, and keeps the walkthrough and remarks under the herdr app home.
