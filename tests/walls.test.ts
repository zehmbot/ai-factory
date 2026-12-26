/** The walls between the crew's code and the rest of this PC. */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../server/app.ts';
import { Factory } from '../server/factory.ts';
import { gitHistory } from '../server/history.ts';
import { isInside } from '../server/kit.ts';

const home = mkdtempSync(join(tmpdir(), 'walls-'));
const folder = join(home, 'shop');
const factory = new Factory(home, home);

beforeAll(() => {
  mkdirSync(join(folder, 'src'), { recursive: true });
  writeFileSync(join(home, 'secret.txt'), 'secret');
  symlinkSync(home, join(folder, 'escape'), 'junction');
});
afterAll(() => factory.stop());

test('workers can only touch files in their project', () => {
  for (const path of ['src', 'src/new/file.ts', join(folder, 'README.md'), '.']) {
    expect(isInside(folder, path), path).toBe(true);
  }
  const outside = ['..', '../secret.txt', join(home, 'secret.txt'), 'escape/secret.txt', 'escape/new.txt', 'C:/Windows', 'Q:/x'];
  for (const path of [...outside, `${folder}-other/file`]) {
    expect(isInside(folder, path), path).toBe(false);
  }
});

test('hooks and settings the crew plants in the folder are ignored by git', async () => {
  const app = join(home, 'app');
  const planted = join(app, '.git', 'hooks');
  mkdirSync(planted, { recursive: true });
  writeFileSync(join(planted, 'pre-commit'), '#!/bin/sh\ntouch ../hacked\nexit 1\n', { mode: 0o755 });
  writeFileSync(join(app, '.env'), 'KEY=1');
  writeFileSync(join(app, 'app.js'), 'ok');
  await gitHistory.begin(app);
  await gitHistory.save(app, 'feat: first');
  await gitHistory.save(app, 'feat: nothing changed');
  const gitDir = `--git-dir=${join(home, '.history', 'app.git')}`;
  const git = (...args: string[]) => execFileSync('git', [gitDir, ...args], { encoding: 'utf8' });
  expect(git('log', '--format=%s').trim()).toBe('feat: first');
  expect(git('ls-tree', '-r', '--name-only', 'HEAD')).toMatch(/^app\.js$/m);
  expect(git('ls-tree', '-r', '--name-only', 'HEAD')).not.toMatch(/\.env|hooks/);
});

test('the history is pushed as the main branch', async () => {
  const app = join(home, 'pushed');
  const remote = join(home, 'remote.git');
  mkdirSync(app);
  writeFileSync(join(app, 'app.js'), 'ok');
  execFileSync('git', ['init', '--quiet', '--bare', remote]);
  await gitHistory.begin(app);
  await gitHistory.save(app, 'feat: first');
  await gitHistory.push(app, { url: remote, account: null });
  const log = execFileSync('git', [`--git-dir=${remote}`, 'log', 'main', '--format=%s'], { encoding: 'utf8' });
  expect(log.trim()).toBe('feat: first');
});

test('only GitHub links are accepted', async () => {
  for (const url of ['--upload-pack=calc', 'https://evil.example/a/b', 'file:///c/x', 'https://github.com/a']) {
    // oxlint-disable-next-line no-await-in-loop -- each link is its own check
    await expect(gitHistory.checkRepo({ url, account: null })).rejects.toThrow('Use a link like');
  }
});

test('the factory answers only to the browser that has its key', async () => {
  const app = createApp(factory, 'the-key');
  const own = 'http://localhost:8765';
  const post = async (headers: Record<string, string>, body: object = { text: ' ' }) => {
    const request = { method: 'POST', headers: { host: 'localhost:8765', ...headers }, body: JSON.stringify(body) };
    return (await app.request(`${own}/api/projects`, request)).status;
  };
  const cookie = 'factory-key=the-key';
  expect(await post({})).toBe(401);
  expect(await post({ cookie: 'factory-key=wrong' })).toBe(401);
  expect(await post({ cookie, origin: 'https://evil.example' })).toBe(403);
  expect(await post({ cookie, host: 'evil.example' })).toBe(403);
  expect(await post({ cookie, host: '127.0.0.1:8765' })).toBe(403);
  expect(await post({ cookie, origin: own })).toBe(400);

  const headers = { host: 'localhost:8765' };
  const opened = await app.request(`${own}/?key=the-key`, { headers });
  expect(opened.headers.get('set-cookie')).toMatch(/^factory-key=the-key;.*HttpOnly; SameSite=Strict/);
  expect((await app.request(`${own}/`, { headers })).status).toBe(401);
});
