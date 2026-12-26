// Whether the Backlog app is set up on this computer, and where. It asks the app nothing.
// mods/backlog-area holds the original; every mod with a source or a started skill carries a copy.

import { exists } from "fs/promises";
import { home } from "herdr";

function localAppData() {
  try {
    const value = process?.env?.LOCALAPPDATA;
    if (value) return value.replace(/\\/g, "/");
  } catch {
    // No process environment: fall back to the Windows default below.
  }
  return `${home()}/AppData/Local`;
}

// The app's home folders, the installed build first: { folder, debug }.
export const backlogHomes = () => [
  { folder: `${localAppData()}/Backlog`, debug: false },
  { folder: `${localAppData()}/Backlog.Debug`, debug: true },
];

// Whether the Backlog app is set up here: either build's settings.json exists, whatever it holds. A
// check that fails counts as set up, so a read error never hides a person's panes.
export async function backlogSetUp() {
  const found = await Promise.all(backlogHomes().map(async ({ folder }) => {
    try {
      return (await exists(`${folder}/settings.json`)) !== false;
    } catch {
      return true;
    }
  }));
  return found.includes(true);
}
