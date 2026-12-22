// node --test projects.test.mjs
// Which project a transcript's folder counts under (collect.mjs projectMapper): a Claude Code
// worktree and a herdr worktree fold as before; a worktree whose `.git` file names its repository
// folds into that; a folder at a fixed place under a `worktrees` folder (Claude Desktop's
// D:/worktrees/claude/<Repo>/<name>) folds into the one known checkout named <Repo>; anything
// else stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { projectMapper, gitFileOf } from './collect.mjs';

const WT = 'D:/worktrees/herdr';
const host = (...paths) => paths.map((p) => ({ path: p, where: 'host' }));
// A `.git` reader over a table: { folder: its .git file's text, '' for a .git folder }.
const gitFiles = (files = {}) => (dir) => (dir in files ? files[dir] : null);

// The checkouts on disk: each holds a .git folder ('').
const CO = (...dirs) => Object.fromEntries(dirs.map((d) => [d, '']));
const VIG = 'D:/worktrees/claude/Backlog/vig';

const CASES = [
  // Rule 3: <pre>/worktrees/<host>/<Repo>/<name>[/tail], or <pre>/worktrees/<Repo>/<name>.
  { name: 'a Claude Desktop worktree folds into the one checkout of its repository', known: ['D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: VIG, want: 'D:/Repos/Backlog' },
  { name: 'the tail below the worktree is kept', known: ['D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: `${VIG}/src/x`, want: 'D:/Repos/Backlog/src/x' },
  { name: 'a known folder that is no checkout never matches', known: ['D:/Repos/Backlog'], path: VIG, want: VIG },
  { name: 'the folder of the checkouts being a known folder too changes nothing', known: ['D:/Repos', 'D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: VIG, want: 'D:/Repos/Backlog' },
  { name: 'two checkouts of the same name fold nothing', known: ['D:/Repos/Backlog', 'E:/old/Backlog'], git: CO('D:/Repos/Backlog', 'E:/old/Backlog'), path: VIG, want: VIG },
  { name: 'no checkout of the name folds nothing', known: ['D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: 'D:/worktrees/claude/Foo/brave-turing-123456', want: 'D:/worktrees/claude/Foo/brave-turing-123456' },
  { name: '<pre>/worktrees/<Repo>/<name> folds too', known: ['D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: 'C:/Users/me/worktrees/Backlog/slug', want: 'D:/Repos/Backlog' },
  { name: 'a repository rule 2 found is a checkout by name', known: ['D:/worktrees/live'], git: { 'D:/worktrees/live': 'gitdir: E:/src/devbook/.git/worktrees/live' }, path: 'D:/worktrees/claude/devbook/gone-one', want: 'E:/src/devbook' },
  { name: 'a path with no worktrees segment stays', known: ['D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: 'D:/elsewhere/claude/Backlog/vig', want: 'D:/elsewhere/claude/Backlog/vig' },
  // Every repro of review rounds 1 and 2: stays, or folds to the right checkout.
  { name: 'review 1: a checkout named like the host level (claude) is not chosen', known: ['D:/Repos/Backlog', 'D:/Repos/claude'], git: CO('D:/Repos/Backlog', 'D:/Repos/claude'), path: VIG, want: 'D:/Repos/Backlog' },
  { name: 'review 1: a repository\'s .claude/worktrees folder is not chosen', known: ['D:/Repos/Backlog', 'D:/Repos/Backlog/.claude/worktrees'], git: CO('D:/Repos/Backlog'), path: VIG, want: 'D:/Repos/Backlog' },
  { name: 'review 1: a known folder named worktrees is not chosen', known: ['D:/Repos/Backlog', 'C:/Users/me/worktrees'], git: CO('D:/Repos/Backlog'), path: VIG, want: 'D:/Repos/Backlog' },
  { name: 'review 1: a checkout\'s known subfolder draws in no namesake elsewhere', known: ['D:/Repos/devbook', 'D:/Repos/devbook/tools'], path: 'D:/Repos/Other/tools/x', want: 'D:/Repos/Other/tools/x' },
  { name: 'review 2: a generic folder named worktrees is no checkout', known: ['D:/Repos/Backlog', 'C:/Users/me/worktrees'], git: CO('D:/Repos/Backlog'), path: 'D:/worktrees/claude/Foo/vig', want: 'D:/worktrees/claude/Foo/vig' },
  { name: 'review 2: a generic folder named claude is no checkout', known: ['D:/Repos/Backlog', 'C:/Users/me/Documents/claude'], git: CO('D:/Repos/Backlog'), path: 'D:/worktrees/claude/Foo/vig', want: 'D:/worktrees/claude/Foo/vig' },
  { name: 'review 2: a checkout named claude draws in no worktree of another repository', known: ['D:/Repos/Backlog', 'D:/Repos/claude'], git: CO('D:/Repos/Backlog', 'D:/Repos/claude'), path: 'D:/worktrees/claude/Foo/vig', want: 'D:/worktrees/claude/Foo/vig' },
  { name: 'review 2: a worktree\'s own subfolder named like a checkout does not steal the fold', known: ['D:/Repos/Backlog', 'D:/Repos/src'], git: CO('D:/Repos/Backlog', 'D:/Repos/src'), path: `${VIG}/src/x`, want: 'D:/Repos/Backlog/src/x' },
  { name: 'review 2: a worktree named like a checkout does not steal the fold', known: ['D:/Repos/Backlog', 'D:/Other/vig'], git: CO('D:/Repos/Backlog', 'D:/Other/vig'), path: `${VIG}/src`, want: 'D:/Repos/Backlog/src' },
  { name: 'review 2: a folder under home named like a repository stays', known: ['D:/Repos/Backlog', 'C:/Users/me'], git: CO('D:/Repos/Backlog'), path: 'C:/Users/me/x/Backlog/notes', want: 'C:/Users/me/x/Backlog/notes' },
  { name: 'review 2: a download named like a repository stays', known: ['D:/Repos/Backlog', 'C:/Users/me'], git: CO('D:/Repos/Backlog'), path: 'C:/Users/me/Downloads/Backlog/extract', want: 'C:/Users/me/Downloads/Backlog/extract' },
  // Rule 2: a live .git file.
  { name: 'a live .git file names the repository, even with no Repo level', known: ['D:/Repos/Backlog'], path: 'D:/worktrees/backlog-final-check-2', git: { 'D:/worktrees/backlog-final-check-2': 'gitdir: D:/Repos/Backlog/.git/worktrees/backlog-final-check-2\n' }, want: 'D:/Repos/Backlog' },
  { name: 'a folder below a live worktree keeps its tail', known: [], path: 'D:/worktrees/backlog-final-check-2/plugins/x', git: { 'D:/worktrees/backlog-final-check-2': 'gitdir: D:/Repos/Backlog/.git/worktrees/backlog-final-check-2' }, want: 'D:/Repos/Backlog/plugins/x' },
  { name: 'a deleted worktree with no Repo level stays', known: ['D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: 'D:/worktrees/backlog-final-check-2', want: 'D:/worktrees/backlog-final-check-2' },
  { name: 'a live .git file wins over the folder name', known: ['D:/Repos/Backlog', 'D:/Repos/devbook'], git: { ...CO('D:/Repos/Backlog', 'D:/Repos/devbook'), 'D:/worktrees/claude/Backlog/odd-one': 'gitdir: D:/Repos/devbook/.git/worktrees/odd-one' }, path: 'D:/worktrees/claude/Backlog/odd-one', want: 'D:/Repos/devbook' },
  { name: 'a .git folder stops the walk up: the .git file above it is not read as its own', known: ['D:/Repos/Backlog'], git: { ...CO('D:/Repos/Backlog'), 'D:/worktrees/claude/Backlog/clone': '', 'D:/worktrees/claude/Backlog': 'gitdir: D:/Repos/x/.git/worktrees/y' }, path: 'D:/worktrees/claude/Backlog/clone/src', want: 'D:/Repos/Backlog/src' },
  { name: 'a submodule .git file is no worktree', known: [], path: 'D:/Repos/Backlog/vendor/lib', git: { 'D:/Repos/Backlog/vendor/lib': 'gitdir: ../../.git/modules/lib' }, want: 'D:/Repos/Backlog/vendor/lib' },
  // Rule 1, as before.
  { name: 'a herdr worktree folds as before', known: ['D:/Repos/Backlog'], path: `${WT}/Backlog/some-slug/src`, want: 'D:/Repos/Backlog/src' },
  { name: 'a herdr worktree of a repository never seen stays under the herdr root', known: [], path: `${WT}/Other/some-slug`, want: `${WT}/Other` },
  { name: 'a Claude Code worktree folds as before', known: ['D:/Repos/Backlog'], path: 'D:/Repos/Backlog/.claude/worktrees/feat/src', want: 'D:/Repos/Backlog/src' },
  { name: 'a home folder subfolder stays', known: ['C:/Users/me', 'D:/Repos/Backlog'], git: CO('D:/Repos/Backlog'), path: 'C:/Users/me/AppData/Local/Temp/x', want: 'C:/Users/me/AppData/Local/Temp/x' },
];

for (const c of CASES) {
  test(`projectMapper: ${c.name}`, () => {
    const map = projectMapper(host(...c.known, c.path), WT, { gitFile: gitFiles(c.git) });
    assert.equal(map(c.path), c.want);
  });
}

test('projectMapper: each folder\'s .git is read once per collection', () => {
  const reads = [];
  const gitFile = (dir) => { reads.push(dir); return null; };
  const paths = ['D:/worktrees/claude/Backlog/a', 'D:/worktrees/claude/Backlog/b'];
  const map = projectMapper(host('D:/Repos/Backlog', ...paths), WT, { gitFile });
  for (const p of paths) { map(p); map(p); }
  assert.equal(reads.length, new Set(reads).size);
});

test('gitFileOf: a .git file\'s text, \'\' for a .git folder, null for none', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-git-'));
  const wt = path.join(root, 'wt'), repo = path.join(root, 'repo'), none = path.join(root, 'none');
  fs.mkdirSync(wt); fs.mkdirSync(path.join(repo, '.git'), { recursive: true }); fs.mkdirSync(none);
  fs.writeFileSync(path.join(wt, '.git'), 'gitdir: X/.git/worktrees/wt\n');
  assert.equal(gitFileOf(wt), 'gitdir: X/.git/worktrees/wt\n');
  assert.equal(gitFileOf(repo), '');
  assert.equal(gitFileOf(none), null);
});

test('projectMapper: a temp worktree on disk folds into the repository its .git file names', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-git-')).replace(/\\/g, '/');
  const wt = `${root}/claude/Backlog/live-one`;
  fs.mkdirSync(wt, { recursive: true });
  fs.writeFileSync(`${wt}/.git`, `gitdir: ${root}/repos/devbook/.git/worktrees/live-one\n`);
  const map = projectMapper(host(`${root}/repos/Backlog`, `${root}/repos/devbook`, wt), WT);
  assert.equal(map(wt), `${root}/repos/devbook`);
});
