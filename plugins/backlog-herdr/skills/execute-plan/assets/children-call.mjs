#!/usr/bin/env node
// execute-plan's two herdr steps that are more than one hc command, each printing JSON:
//
//   node children-call.mjs start <entry id> <entry branch> <cut-from|-> <title> @<brief file>
//       one entry session, a child of this terminal, in its own worktree ("-": the branch exists)
//   node children-call.mjs children
//       this terminal's children, each with the entry its worktree names
//   node children-call.mjs manager [owner/name]
//       whether a project manager is checked in for the repository (this checkout's origin when
//       none is named), from the heartbeats its pm-call.mjs writes: { repository, checkedIn, at }
//
// Run from the plan session's own herdr terminal, in the repository's checkout. Waiting, reading
// and steering are hc's own: `hc wait --children any`, `hc read`, `hc send`. Exits 0, or prints
// why on stderr and exits 1.

import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { launchFrom, repositoryOfOrigin } from "./agent-settings.mjs";
import { launcherMarks, managerOf, planChildren } from "./plan-children.mjs";

const LAUNCHER = path.join(os.homedir(), ".config", "herdr-app", "bin", "start-claude.ps1").replace(/\\/g, "/");
// Each project manager's last tick, one <owner__name>.json each, written by its pm-call.mjs.
const MANAGERS = path.join(os.homedir(), ".config", "herdr-app", "backlog", "project-manager", "checked-in");
const ROOT = process.env.BACKLOG_HERDR_WORKTREES ?? "D:/worktrees/herdr";

const run = (command, args) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: 120_000 });
    if (answer.error) return { status: 127, stdout: "", stderr: answer.error.message };
    return { status: answer.status ?? 1, stdout: answer.stdout ?? "", stderr: answer.stderr ?? "" };
};

// The repository a clone is, from its origin: the one whose account its entries run under.
const repositoryOf = (cwd) => {
    const origin = run("git", ["-C", cwd, "remote", "get-url", "origin"]);
    return origin.status === 0 ? repositoryOfOrigin(origin.stdout) : null;
};

// The entry-session profile the person set in herdr's Backlog agents settings, read at a start only
// (agent-settings.mjs' launchFrom), under the repository's account, else the account whose folder
// this plan session runs under (its CLAUDE_CONFIG_DIR), else the entry sessions'; a plugin-cache
// file it cannot write is said on stderr.
const launch = ({ cwd } = {}) =>
    launchFrom("entries", {
        env: process.env,
        homeDir: os.homedir(),
        fs,
        warn: (m) => console.error(m),
        repository: cwd ? repositoryOf(cwd) : null,
        inherited: process.env.CLAUDE_CONFIG_DIR || null,
    });

// Whether the installed launcher takes --backlog-unattended: an older copy, until the mods update
// replaces it, is passed none.
const marks = () => {
    try {
        return launcherMarks(fs.readFileSync(LAUNCHER, "utf8"));
    } catch {
        return false;
    }
};

// The project managers' heartbeats: { repository, at } each; a half-written one is skipped.
const heartbeats = () => {
    if (!fs.existsSync(MANAGERS)) return [];
    return fs
        .readdirSync(MANAGERS)
        .filter((name) => name.endsWith(".json"))
        .flatMap((name) => {
            try {
                return [JSON.parse(fs.readFileSync(path.join(MANAGERS, name), "utf8"))];
            } catch {
                return [];
            }
        });
};

const textOf = (value) => (String(value ?? "").startsWith("@") ? fs.readFileSync(String(value).slice(1), "utf8") : String(value ?? ""));

async function main([command, ...rest]) {
    const cwd = process.cwd();
    const plan = planChildren({ run, newId: randomUUID, newTab: () => `tb${randomBytes(16).toString("hex")}`, launcher: LAUNCHER, self: process.env.HC_TERMINAL_ID, root: ROOT, launch, marks: marks() });
    switch (command) {
        case "start": {
            const [entryId, branch, cutFrom, title, brief] = rest;
            if (!entryId || !branch || !cutFrom || !brief) throw new Error("usage: start <entry id> <entry branch> <cut-from|-> <title> @<brief file>");
            const top = run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
            if (top.status !== 0) throw new Error("Not in a git checkout.");
            const repo = path.basename(path.dirname(top.stdout.trim()));
            return plan.start({ cwd, repo, entryId, title: textOf(title), branch, cutFrom: cutFrom === "-" ? null : cutFrom, brief: textOf(brief) });
        }
        case "children":
            return plan.children();
        case "manager": {
            const repository = rest[0] ?? repositoryOf(cwd);
            if (!repository) throw new Error("usage: manager <owner/name>, or run it in a checkout with an origin");
            return managerOf(heartbeats(), repository);
        }
        default:
            throw new Error("usage: children-call.mjs start|children|manager");
    }
}

main(process.argv.slice(2)).then(
    (answer) => console.log(JSON.stringify(answer)),
    (error) => {
        console.error(error.message);
        process.exit(1);
    },
);
