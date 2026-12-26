// What a project manager's Start needs from disk, through herdr's file access: the launch profile and
// the skill the person set.

import { mkdir } from "fs/promises";
import { appHome, home, readTextFile, shared, writeTextFile } from "herdr";
import { launchProfile, settingsFrom, settingsPath } from "./agent-settings.js";
import { JobSkills } from "./job-skills.js";
import { managersFound } from "./projects.js";
import { SOURCES_CHANGED, sourcesPath } from "./sources-settings.js";
import { backlogSetUp } from "./backlog-set-up.js";

// The long-running agents' profile the person set in the Backlog agents settings (auto when
// none is), under the repository's account (else the long-running agents'), with that account's
// plugin-cache settings file when its switch is on (./agent-settings.js).
export const managerProfile = (repository) => launchProfile("agents", {
  appHome: appHome(),
  home: home(),
  who: "project-manager",
  repository,
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
});

// The started skills (./job-skills.js), its `found` saying per GitHub owner/name of `repositories()`
// whether the project manager's skill is where that repository's starts.
export const managerSkills = ({ repositories, claudeFs, failed }) => new JobSkills({
  read: () => readTextFile(sourcesPath(appHome())),
  backlogSetUp,
  stamp: () => shared(SOURCES_CHANGED)?.at,
  check: async (skills, previous) => managersFound(repositories(), skills.manager.value,
    settingsFrom(await readTextFile(settingsPath(appHome())).catch(() => null), { home: home() }),
    { home: home(), readText: claudeFs.readText, exists: claudeFs.exists, previous }),
  failed,
});
