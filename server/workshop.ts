/** Runs the crew's code in Docker, where it can touch its own project folder and nothing else here. */

import { spawn, type ChildProcess } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { command } from './command.ts';
import { GODOT_FILES, GODOT_IMAGE } from './godot.ts';
import { Trouble } from './trouble.ts';

const APP_PORT = 3000;
const COMMAND_LIMIT_S = 300;
const START_LIMIT_MS = 4 * 60 * 1000;
const DOCKER_START_LIMIT_MS = 2 * 60 * 1000;
const MAX_OUTPUT = 12_000;

export type Place = { id: string; folder: string; image: string };

/** The app stopped or stayed silent. The message is its own output, for the developers. */
export class AppDidNotStart extends Error {}

export interface Workshop {
  /** Makes sure Docker is open and the image exists. */
  prepare(image: string): Promise<void>;
  run(place: Place, script: string, signal: AbortSignal): Promise<{ ok: boolean; output: string }>;
  /** Starts the app afresh and returns its address. */
  start(place: Place): Promise<string>;
  /** The address of the running app, starting it if needed. */
  open(place: Place): Promise<string>;
  remove(id: string): Promise<void>;
  close(): Promise<void>;
}

const nameOf = (id: string) => `ai-factory-${id}`;
const depsOf = (id: string) => `ai-factory-${id}-packages`;
const tail = (text: string) => (text.length > MAX_OUTPUT ? `…${text.slice(-MAX_OUTPUT)}` : text);

export class DockerWorkshop implements Workshop {
  readonly #apps = new Map<string, ChildProcess>();
  /** Marks this factory's containers, so closing it leaves another factory's alone. */
  readonly #label: string;

  constructor(home: string) {
    this.#label = `ai-factory=${home}`;
  }

  async prepare(image: string) {
    await openDocker();
    if ((await command('docker', ['image', 'inspect', image])).ok) return;
    // Godot and Blender have no official image, so the factory builds its own.
    const get = image === GODOT_IMAGE ? ['build', '--tag', image, GODOT_FILES] : ['pull', image];
    const { ok } = await command('docker', [...get, '--quiet']);
    if (!ok) throw new Trouble(`Docker couldn’t get ${image}. Check the internet, then try again.`);
  }

  async run(place: Place, script: string, signal: AbortSignal) {
    await this.#ensure(place);
    const limited = ['timeout', String(COMMAND_LIMIT_S), 'sh', '-c', script];
    const { ok, output } = await command('docker', ['exec', nameOf(place.id), ...limited], { signal });
    return { ok, output: tail(output) };
  }

  async start(place: Place) {
    await this.#ensure(place);
    // A restart also ends anything a worker left running.
    await docker('restart', '--time', '0', nameOf(place.id));
    const address = await addressOf(place.id);
    const app = spawn('docker', ['exec', nameOf(place.id), 'sh', 'start.sh'], { windowsHide: true });
    this.#apps.set(place.id, app);
    let output = '';
    const keep = (chunk: Buffer) => {
      output = tail(output + chunk);
    };
    app.stdout.on('data', keep);
    app.stderr.on('data', keep);
    const deadline = Date.now() + START_LIMIT_MS;
    /* oxlint-disable no-await-in-loop -- waiting for one app to answer */
    while (app.exitCode === null && Date.now() < deadline) {
      if (await answers(address)) return address;
      await sleep(500);
    }
    /* oxlint-enable no-await-in-loop */
    throw new AppDidNotStart(output || 'start.sh printed nothing and the app never answered.');
  }

  async open(place: Place) {
    const app = this.#apps.get(place.id);
    if (app?.exitCode === null) {
      const address = await addressOf(place.id);
      if (await answers(address)) return address;
    }
    return this.start(place);
  }

  async remove(id: string) {
    this.#apps.delete(id);
    await command('docker', ['rm', '--force', nameOf(id)]);
    await command('docker', ['volume', 'rm', '--force', depsOf(id)]);
  }

  async close() {
    const { output } = await command('docker', ['ps', '--quiet', '--filter', `label=${this.#label}`]);
    if (output) await command('docker', ['kill', ...output.split(/\s+/)]);
  }

  async #ensure({ id, folder, image }: Place) {
    await this.prepare(image);
    const name = nameOf(id);
    const made = await command('docker', ['inspect', '--format', '{{.Config.Image}}', name]);
    if (made.ok && made.output !== image) await command('docker', ['rm', '--force', name]);
    if ((await command('docker', ['start', name])).ok) return;
    const settings = [
      ['--name', name],
      ['--label', this.#label],
      ['--volume', `${folder}:/app`],
      ['--volume', `${depsOf(id)}:/app/node_modules`],
      ['--workdir', '/app'],
      ['--env', `PORT=${APP_PORT}`],
      ['--publish', `127.0.0.1::${APP_PORT}`],
      ['--add-host', 'host.docker.internal:0.0.0.0'],
      ['--memory', '4g'],
      ['--pids-limit', '1024'],
      ['--cap-drop', 'ALL'],
      ['--security-opt', 'no-new-privileges'],
      ['--entrypoint', 'sleep'],
    ];
    await docker('run', '--detach', '--init', ...settings.flat(), image, 'infinity');
  }
}

async function docker(...args: string[]) {
  const { ok, output } = await command('docker', args);
  if (!ok) throw new Trouble(`Docker had a problem. Restart Docker Desktop, then try again. (${output})`);
  return output;
}

async function openDocker() {
  const { ok, missing } = await command('docker', ['info']);
  if (ok) return;
  if (missing) throw new Trouble('Install Docker Desktop, then try again.');
  await command('docker', ['desktop', 'start'], { timeout: DOCKER_START_LIMIT_MS });
  if (!(await command('docker', ['info'])).ok) {
    throw new Trouble('Open Docker Desktop, then try again.');
  }
}

/** 127.0.0.1 on purpose: the factory's own cookie belongs to “localhost” and must not reach apps. */
const addressOf = async (id: string) =>
  `http://${(await docker('port', nameOf(id), String(APP_PORT))).split('\n')[0]!.trim()}`;

const answers = (address: string) =>
  fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(3000) }).then(
    (response) => response.status < 500,
    () => false,
  );
