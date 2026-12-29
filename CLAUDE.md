@AGENTS.md

- `pr-review` (`plugins/herdr-ide/skills/pr-review/SKILL.md`): user-invoked and changes no repository; it reads a pull request at its head commit, drafts remarks beside the person's under the herdr app home, replacing its own undecided ones on a rerun, and posts nothing.
- `pr-walkthrough` (`plugins/herdr-ide/skills/pr-walkthrough/SKILL.md`): user-invoked and changes no repository; it reads a pull request as the repository's GitHub account, walks the person through it step by step, posts nothing, never checks out the branch, and keeps the walkthrough and remarks under the herdr app home.
- `project-manager` (`plugins/herdr-ide/skills/project-manager/SKILL.md`): started by the person's own `/loop` and changes no repository; it reads one repository's herdr sessions and open pull requests and reports. The one thing it may change is a note left on its own session, which it resolves.
- `session-host` (`plugins/herdr-ide/skills/session-host/SKILL.md`): called by a skill that runs a plan, in a herdr terminal only; it starts each step's session in a worktree of its own and writes the plan file under the herdr app home. It opens no pull request and merges nothing.
