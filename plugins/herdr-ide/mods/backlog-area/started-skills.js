// The started skills as the Backlog settings dialog needs them: the agents its Agents tab has rows for,
// and the Sources tab's warning per job. Free of herdr, so tests/skills-setting.test.mjs runs it as it is.

import { accountFor } from "./agent-settings.js";
import { claudeFolderOf, lookFor, skillWarning, withSkill } from "./installed-plugins.js";
import { JOBS, OFF } from "./sources-settings.js";

// The long-running agents whose folder the Agents tab sets: backlog-agents' agents.js AGENTS, by key,
// title and job (tests/skills-setting.test.mjs holds the two lists together).
export const AGENT_FOLDERS = Object.freeze([
  { key: "orchestrator", title: "Orchestrator", job: "orchestrator" },
  { key: "tend-brain", title: "tend-brain", job: "inbox" },
  { key: "goal-tracker", title: "Goal tracker", job: "goals" },
  { key: "assistant", title: "Assistant" },
]);

export const dialogAgents = (skills) => AGENT_FOLDERS.map((a) => withSkill(a, skills));

// Who runs a job, as accountFor takes it: an agent's key, or the project manager of each repository
// with an account of its own, and of every other one, whose account a scout takes too.
const runners = (job, settings) => (job === "manager" || job === "scout"
  ? [null, ...Object.keys(settings.repositories)].map((repository) => ({ who: "project-manager", repository }))
  : [{ who: AGENT_FOLDERS.find((a) => a.job === job).key, repository: null }]);

// job → the warning for a skill the person named that is not found under an account that would run
// it, naming those accounts. A job without one is absent.
export async function skillWarnings(skills, settings, { home, readText, exists }) {
  const out = {};
  for (const { id } of JOBS) {
    const { value: skill, chosen } = skills[id];
    if (!chosen || skill === OFF) continue;
    const wanted = new Map();
    for (const { who, repository } of runners(id, settings)) {
      const { account } = accountFor(who, settings, { repository });
      wanted.set(account.id, { key: account.id, name: account.name, skill, folder: claudeFolderOf(who, settings, home, repository) });
    }
    const found = await lookFor([...wanted.values()], { readText, exists });
    const missing = [...wanted.values()].filter(({ key }) => found.get(key)?.found !== true).map(({ name }) => name);
    if (missing.length > 0) out[id] = skillWarning(skill, `the account${missing.length > 1 ? "s" : ""} ${missing.join(", ")}`);
  }
  return out;
}
