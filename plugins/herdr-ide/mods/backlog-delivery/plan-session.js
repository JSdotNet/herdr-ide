// Which session runs a plan, by what herdr shows of it: its title and its launch line. Free of
// herdr. The texts are the run markers of devbook-plan, beside those of Backlog's skills.
// Projects and the tool panes each hold a copy (shared-files.json).

const TITLE = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/;
const TAGGED = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/;
// The command as a session's whole prompt. A plan may be given by a page link or a file too, so
// the launch line then says that it runs a plan and not which.
const COMMAND = /^\s*["']?\/devbook-plan:execute-plan\s+\S/;
// A step's brief may quote either command, so a step's launch line names no plan session.
const STEP_BRIEF = /^\s*You run one step of the plan `/;

// { plan, tag }: whether the terminal runs a plan, and the plan's tag with its `+`, null when
// neither the title nor the launch line names it. `title` is its tab's; without one, its own name.
export function planSessionOf(terminal, title = null) {
  const named = TITLE.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return { plan: true, tag: `+${named[1]}` };
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.map(String) : [];
  if (argv.some((a) => STEP_BRIEF.test(a))) return { plan: false, tag: null };
  const tag = TAGGED.exec(argv.join(" "))?.[1] ?? null;
  return { plan: Boolean(tag) || argv.some((a) => COMMAND.test(a)), tag };
}

export const planTagOf = (terminal, title = null) => planSessionOf(terminal, title).tag;
