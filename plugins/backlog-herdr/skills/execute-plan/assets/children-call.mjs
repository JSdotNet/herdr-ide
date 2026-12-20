#!/usr/bin/env node
// execute-plan's two herdr steps that are more than one hc command, each printing JSON:
//
//   node children-call.mjs start <entry id> <entry branch> <cut-from|-> <title> @<brief file>
//       one entry session, a child of this terminal, in its own worktree ("-": the branch exists),
//       kept in ~/.config/herdr-app/backlog/plan-children.json for the project manager's Release
//       (local ADR 0094 §16), which reads it and never writes it
//   node children-call.mjs children
//       this plan session's children, those started under a terminal it was resumed away from
//       included, each with the entry its worktree names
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
import { readHeartbeats } from "./manager-heartbeats.mjs";
import { launcherTakesWorktree } from "../../orchestrator/assets/herdr-host.mjs";
import { launcherMarks, managerOf, planChildren } from "./plan-children.mjs";

const LAUNCHER = path.join(os.homedir(), ".config", "herdr-app", "bin", "start-claude.ps1").replace(/\\/g, "/");
// What the orchestrator started, this plan session included when it did: herdr-call.mjs keeps it.
const ORCHESTRATED = path.join(os.homedir(), ".config", "herdr-app", "backlog", "orchestrator-sessions.json");
// What execute-plan started: its children, one record each by transcript id.
const CHILDREN = path.join(os.homedir(), ".config", "herdr-app", "backlog", "plan-children.json");
const ROOT = process.env.BACKLOG_HERDR_WORKTREES ?? "D:/worktrees/herdr";

const run = (command, args, { timeout = 120_000 } = {}) => {
    const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout });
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

// The installed launcher's text, "" when there is none.
const launcherText = () => {
    try {
        return fs.readFileSync(LAUNCHER, "utf8");
    } catch {
        return "";
    }
};

// The children's store: a write adds or merges one record by transcript id. A file that does not
// parse throws rather than be overwritten; the child still runs and the start says so.
const childRecords = {
    put(record) {
        const held = fs.existsSync(CHILDREN) ? JSON.parse(fs.readFileSync(CHILDREN, "utf8")) : [];
        if (!Array.isArray(held)) throw new Error(`${CHILDREN} holds no list`);
        const at = held.findIndex((r) => r?.transcriptId === record.transcriptId);
        if (at >= 0) held[at] = { ...held[at], ...record };
        else held.push(record);
        fs.mkdirSync(path.dirname(CHILDREN), { recursive: true });
        fs.writeFileSync(CHILDREN, JSON.stringify(held, null, 2));
    },
};

// The orchestrator's records; none kept is none, and one that cannot be read is said on stderr, the
// children of this terminal still listed.
const records = () => {
    if (!fs.existsSync(ORCHESTRATED)) return [];
    try {
        const held = JSON.parse(fs.readFileSync(ORCHESTRATED, "utf8"));
        if (Array.isArray(held)) return held;
        throw new Error("no list");
    } catch (failure) {
        console.error(`Children started before a resume may be missing: ${ORCHESTRATED}: ${failure.message}`);
        return [];
    }
};

const textOf = (value) => (String(value ?? "").startsWith("@") ? fs.readFileSync(String(value).slice(1), "utf8") : String(value ?? ""));

async function main([command, ...rest]) {
    const cwd = process.cwd();
    // Whether the installed launcher takes --backlog-unattended and --backlog-worktree: an older
    // copy, until the mods update replaces it, is passed neither.
    const text = launcherText();
    const plan = planChildren({ run, newId: randomUUID, newTab: () => `tb${randomBytes(16).toString("hex")}`, launcher: LAUNCHER, self: process.env.HC_TERMINAL_ID, root: ROOT, launch, marks: launcherMarks(text), labelWorktree: launcherTakesWorktree(text), records, childRecords });
    switch (command) {
        case "start": {
            const [entryId, branch, cutFrom, title, brief] = rest;
            if (!entryId || !branch || !cutFrom || !brief) throw new Error("usage: start <entry id> <entry branch> <cut-from|-> <title> @<brief file>");
            const top = run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
            if (top.status !== 0) throw new Error("Not in a git checkout.");
            // The clone: the folder holding the common git dir, whichever worktree this runs in.
            const clone = path.dirname(top.stdout.trim()).replace(/\\/g, "/");
            const repo = path.basename(clone);
            return plan.start({ cwd, clone, repo, repository: repositoryOf(cwd), entryId, title: textOf(title), branch, cutFrom: cutFrom === "-" ? null : cutFrom, brief: textOf(brief) });
        }
        case "children":
            return plan.children();
        case "manager": {
            const repository = rest[0] ?? repositoryOf(cwd);
            if (!repository) throw new Error("usage: manager <owner/name>, or run it in a checkout with an origin");
            return managerOf(readHeartbeats(), repository);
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
