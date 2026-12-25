/**
 * Saves each project's work with git. The history lives outside the project folder, because the
 * crew's code can write there and git would run hooks or settings it finds.
 */

import { appendFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { command } from './command.ts';
import { accountFor, type RepoChoice } from './project.ts';
import { Trouble } from './trouble.ts';

const GITHUB_REPO = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;
const NETWORK_LIMIT_MS = 90_000;
const NEVER_SAVED = ['node_modules/', '.venv/', '__pycache__/', '.env', '*.log', '.DS_Store'];
const SAFE = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'core.autocrlf=false'];

export interface History {
  begin(folder: string): Promise<void>;
  save(folder: string, message: string): Promise<void>;
  /** Makes sure the address is an empty GitHub repository this PC can reach. */
  checkRepo(repo: RepoChoice): Promise<void>;
  push(folder: string, repo: RepoChoice): Promise<void>;
  /** GitHub accounts signed in on this PC. */
  accounts(): Promise<string[]>;
}

const gitDirOf = (folder: string) => join(dirname(folder), '.history', `${basename(folder)}.git`);

const run = (folder: string, args: string[]) =>
  command('git', [
    ...SAFE.flatMap((setting) => ['-c', setting]),
    `--git-dir=${gitDirOf(folder)}`,
    `--work-tree=${folder}`,
    ...args,
  ]);

async function git(folder: string, ...args: string[]) {
  const { ok, missing, output } = await run(folder, args);
  if (missing) throw new Trouble('Install Git, then try again.');
  if (!ok) throw new Trouble(`Git couldn’t save the work. Try again. (${output})`);
  return output;
}

/** With an account Git never has to ask. If none is signed in, it may open a sign-in window. */
async function gitOnline(repo: RepoChoice, ...args: string[]) {
  const account = accountFor(repo, await savedAccounts());
  const settings = [...SAFE, ...(account ? [`credential.https://github.com.username=${account}`] : [])];
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    ...(account && { GCM_INTERACTIVE: 'never' }),
  };
  const everything = [...settings.flatMap((setting) => ['-c', setting]), ...args];
  return command('git', everything, { timeout: NETWORK_LIMIT_MS, env });
}

async function savedAccounts() {
  const { ok, output } = await command('git', ['credential-manager', 'github', 'list']);
  return ok ? output.split(/\s+/).filter(Boolean) : [];
}

export const gitHistory: History = {
  async begin(folder) {
    const gitDir = gitDirOf(folder);
    if (existsSync(gitDir)) return;
    await mkdir(gitDir, { recursive: true });
    await git(folder, 'init', '--quiet', '--initial-branch=main');
    await mkdir(join(gitDir, 'info'), { recursive: true });
    await appendFile(join(gitDir, 'info', 'exclude'), `${NEVER_SAVED.join('\n')}\n`);
  },

  async save(folder, message) {
    // Windows can't read links made inside a container, so git skips those and adds the rest.
    const added = await run(folder, ['add', '--all', '--ignore-errors']);
    if (!added.ok && !added.output.includes('unable to index file')) {
      throw new Trouble(`Git couldn’t save the work. Try again. (${added.output})`);
    }
    if (!(await run(folder, ['diff', '--cached', '--quiet'])).ok) {
      await git(folder, 'commit', '--quiet', '--no-gpg-sign', '--message', message);
    }
  },

  async checkRepo(repo) {
    const { url } = repo;
    if (!GITHUB_REPO.test(url)) {
      throw new Trouble('Use a link like https://github.com/you/your-project.');
    }
    const { ok, output } = await gitOnline(repo, 'ls-remote', '--heads', url);
    if (!ok) throw new Trouble('This PC can’t open that repository. Check the link and your access.');
    if (output.includes('refs/heads/')) {
      throw new Trouble('That repository already has files in it. Use an empty one.');
    }
  },

  async push(folder, repo) {
    const gitDir = `--git-dir=${gitDirOf(folder)}`;
    const { ok, output } = await gitOnline(repo, gitDir, 'push', repo.url, 'main:main');
    if (!ok) throw new Trouble(`GitHub didn’t accept the work. Try again. (${output})`);
  },

  accounts: savedAccounts,
};
