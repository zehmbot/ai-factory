/** The factory's own files, apart from the projects so that the projects folder can change. */

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const custom = process.env.AI_FACTORY_HOME;
export const DATA = custom ?? join(homedir(), '.ai-factory');
export const DEFAULT_WORKSPACE = custom ? join(custom, 'projects') : join(homedir(), 'ai-factory-projects');

const KEY = join(DATA, '.key');
const OWN_FILES = ['factory.db', '.key', '.pictures'];

/** Earlier versions kept these files between the projects. Only safe while no factory is running. */
export function moveOldFiles() {
  if (existsSync(join(DATA, 'factory.db'))) return;
  mkdirSync(DATA, { recursive: true });
  for (const name of OWN_FILES) {
    const old = join(DEFAULT_WORKSPACE, name);
    if (existsSync(old)) renameSync(old, join(DATA, name));
  }
}

/** Proves that a request comes from the user's browser. Nothing the crew builds can read it. */
export function readKey() {
  if (!existsSync(KEY)) writeFileSync(KEY, randomBytes(32).toString('hex'));
  return readFileSync(KEY, 'utf8');
}

/** The key of a factory that is already running, which may be an older version. */
export function readRunningKey() {
  const file = [KEY, join(DEFAULT_WORKSPACE, '.key')].find(existsSync);
  return file ? readFileSync(file, 'utf8') : '';
}
