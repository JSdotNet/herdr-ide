// node --test windows.test.mjs
// What CHANGES.md changed for Windows: a project path's backslashes, a Claude Code worktree folded
// into its project, and the Windows home folder joining "Other folders".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepare, isHome, slashed, SCRATCH_KEY } from './reduce.js';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'collect.mjs');
const NOW = Date.parse('2026-11-24T12:00:00Z');

test('slashed: a Windows path gets forward slashes, a POSIX one is left alone', () => {
  assert.equal(slashed('D:\\Repos\\Backlog'), 'D:/Repos/Backlog');
  assert.equal(slashed('D:/Repos/Backlog'), 'D:/Repos/Backlog');
  assert.equal(slashed('/Users/me/a\\b'), '/Users/me/a\\b');
});

test('isHome: the home folder and above it, on macOS, Linux and Windows', () => {
  for (const p of ['/', '/Users', '/Users/me', '/home/me', 'C:/', 'C:/Users', 'C:/Users/me', 'c:/users/me']) assert.equal(isHome(p), true, p);
  for (const p of ['/Users/me/proj', 'C:/Users/me/proj', 'D:/Repos/Backlog', 'D:/Backlog']) assert.equal(isHome(p), false, p);
});

test('prepare: Windows projects keep their names, the Windows home and Temp join Other folders', () => {
  const row = (project) => ({ d: '2026-11-24', h: 10, agent: 'claude', where: 'host', project, model: 'claude-opus-5-5', n: 1, in: 1, out: 1, cr: 0, cw: 0, cost: 0 });
  const doc = { rows: [row('D:/Repos/Backlog'), row('C:\\Users\\me'), row('D:\\Repos\\Backlog'), row('C:/Users/me/AppData/Local/Temp/x/scratchpad')] };
  const s = prepare([{ machine: null, doc }], NOW);
  const names = Object.values(s.projects).map((x) => x.name).sort();
  assert.deepEqual(names, ['Backlog', 'Other folders']);
  const backlog = Object.values(s.projects).find((x) => x.name === 'Backlog');
  assert.equal(backlog.path, 'D:/Repos/Backlog');
  assert.ok(s.projects[SCRATCH_KEY]);
});

test('collect: a Windows cwd is one project, its Claude Code worktrees folded in', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-win-'));
  const line = (o) => JSON.stringify(o);
  const asst = (session, id, cwd, ts) => line({ type: 'assistant', timestamp: ts, cwd, sessionId: session, isSidechain: false, requestId: 'req_' + id,
    message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [] } });
  const put = (dir, session, cwd, id) => {
    const folder = path.join(home, '.claude', 'projects', dir);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${session}.jsonl`), [
      line({ type: 'user', cwd, sessionId: session, timestamp: '2026-11-24T09:59:00Z' }),
      asst(session, id, cwd, '2026-11-24T10:00:00Z'),
    ].join('\n') + '\n');
  };
  put('D--code-app', 'aaaaaaaa-0000-0000-0000-000000000001', 'D:\\code\\app', 'm1');
  put('D--code-app--claude-worktrees-feat', 'aaaaaaaa-0000-0000-0000-000000000002', 'D:\\code\\app\\.claude\\worktrees\\feat', 'm2');
  const r = spawnSync(process.execPath, [SCRIPT, '--home', home, '--no-state', '--no-rg', '--now', String(NOW)], { encoding: 'utf8', env: { ...process.env, TZ: 'Europe/Rome' } });
  assert.equal(r.status, 0, r.stderr);
  const projects = [...new Set(JSON.parse(r.stdout).rows.map((x) => x.project))];
  assert.deepEqual(projects, ['D:/code/app']);
});
