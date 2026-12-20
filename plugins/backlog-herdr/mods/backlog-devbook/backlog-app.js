// Whether the Backlog app is installed on this PC, for the links that open it (backlog://): its
// settings file in its home folder, the installed build's or the debug build's. Nothing is called;
// the tab works the same without it.

import { home, readTextFile } from "herdr";

function localAppData() {
  try {
    const value = process?.env?.LOCALAPPDATA;
    if (value) return value.replace(/\\/g, "/");
  } catch {
    // No process environment: fall back to the Windows default below.
  }
  return `${home()}/AppData/Local`;
}

export async function backlogInstalled() {
  for (const folder of ["Backlog", "Backlog.Debug"]) {
    if (await readTextFile(`${localAppData()}/${folder}/settings.json`).then(Boolean, () => false)) return true;
  }
  return false;
}
