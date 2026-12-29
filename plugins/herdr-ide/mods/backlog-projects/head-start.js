// What the Start of a repository's project manager or scout needs from disk, through herdr's file
// access: the launch profile, the skills and switches the person set, and whether a scout is held.

import { mkdir } from "fs/promises";
import { appHome, home, readTextFile, shared, writeTextFile } from "herdr";
import { launchProfile, settingsFrom, settingsPath } from "./agent-settings.js";
import { SCOUT_MARKER, headsFound, holdRefusal } from "./group-heads.js";
import { installedPolicy } from "./installed-hook.js";
import { JobSkills } from "./job-skills.js";
import { REPOSITORIES_CHANGED, readList } from "./repositories.js";
import { SOURCES_CHANGED, sourcesPath } from "./sources-settings.js";
import { backlogSetUp } from "./backlog-set-up.js";

// The long-running agents' profile the person set in the Backlog agents settings (auto when
// none is), under the repository's account (else the long-running agents'), with that account's
// plugin-cache settings file when its switch is on (./agent-settings.js). A scout takes the project
// manager's, the one `who` that reads the repository's account.
export const headProfile = (repository) => launchProfile("agents", {
  appHome: appHome(),
  home: home(),
  who: "project-manager",
  repository,
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
});

// The started skills (./job-skills.js) with `repositories`, the person's list as last read for its Scout
// switches; `found` is ./group-heads.js headsFound over the clones `ownerNames()` answers.
export function headSkills({ ownerNames, claudeFs, failed }) {
  const jobs = new JobSkills({
    read: () => readTextFile(sourcesPath(appHome())),
    backlogSetUp,
    stamp: () => [shared(SOURCES_CHANGED)?.at, shared(REPOSITORIES_CHANGED)?.at].join(" "),
    check: async (skills, previous) => {
      jobs.repositories = (await readList({ read: async (path) => readTextFile(path), appHome: appHome() })).repositories;
      const settings = settingsFrom(await readTextFile(settingsPath(appHome())).catch(() => null), { home: home() });
      return headsFound(ownerNames(), skills, jobs.repositories, settings, { home: home(), readText: claudeFs.readText, exists: claudeFs.exists, previous });
    },
    failed,
  });
  jobs.repositories = [];
  return jobs;
}

// Why no scout may start with this launcher under this account's folder (null for Default), or null.
export async function scoutRefusal({ launcher, configDir, claudeFs }) {
  const folder = configDir || `${home()}/.claude`;
  const launcherText = await Promise.resolve().then(() => readTextFile(launcher)).catch(() => null);
  const held = await installedPolicy(await claudeFs.readText(`${folder}/plugins/installed_plugins.json`), { exists: claudeFs.exists, read: claudeFs.readText, marker: SCOUT_MARKER });
  return holdRefusal({ launcherText, held });
}
