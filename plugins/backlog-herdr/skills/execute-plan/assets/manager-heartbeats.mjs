// Where the project managers' heartbeats live and how they are read: one <owner__name>.json each,
// { repository, at, heartbeatMinutes }, written by skills/project-manager/assets/pm-call.mjs on every tick. Read by
// children-call.mjs (execute-plan's `manager`) and by the sequencer skill's sequencer-call.mjs;
// whether one counts as checked in is managerOf's rule (plan-children.mjs).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const managersFolder = (home = os.homedir()) => path.join(home, ".config", "herdr-app", "backlog", "project-manager", "checked-in");

// Every heartbeat in `folder`: { repository, at, heartbeatMinutes } each; a half-written one is skipped.
export function readHeartbeats(folder = managersFolder()) {
    if (!fs.existsSync(folder)) return [];
    return fs
        .readdirSync(folder)
        .filter((name) => name.endsWith(".json"))
        .flatMap((name) => {
            try {
                return [JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"))];
            } catch {
                return [];
            }
        });
}
