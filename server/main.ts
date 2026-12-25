import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { Factory } from './factory.ts';

const HOST = '127.0.0.1';
const PORT = Number(process.env.AI_FACTORY_PORT ?? 8765);
const URL = `http://localhost:${PORT}`;
const HOME = process.env.AI_FACTORY_HOME ?? join(homedir(), 'ai-factory-projects');

/** Kept outside every project folder, so nothing the crew builds can read it. */
function readKey() {
  const file = join(HOME, '.key');
  if (!existsSync(file)) {
    mkdirSync(HOME, { recursive: true });
    writeFileSync(file, randomBytes(32).toString('hex'));
  }
  return readFileSync(file, 'utf8');
}

const KEY = readKey();

function openBrowser() {
  if (process.argv.includes('--no-open')) return;
  const address = `${URL}/?key=${KEY}`;
  const [command, ...args] = {
    win32: ['cmd', '/c', 'start', '', address],
    darwin: ['open', address],
  }[process.platform as string] ?? ['xdg-open', address];
  spawn(command!, args, { stdio: 'ignore', detached: true }).unref();
}

const isAlreadyOpen = () =>
  new Promise<boolean>((resolve) => {
    const socket = connect(PORT, HOST);
    socket.once('connect', () => resolve(true)).once('error', () => resolve(false));
    socket.once('connect', () => socket.destroy());
  });

if (await isAlreadyOpen()) {
  openBrowser();
} else {
  const factory = new Factory(HOME);
  factory.start();
  serve({ fetch: createApp(factory, KEY).fetch, hostname: HOST, port: PORT }, () => {
    console.log(`AI factory is open at ${URL}. Close this window to stop it.`);
    openBrowser();
  });
  const close = async () => {
    await factory.stop();
    process.exit();
  };
  // Ctrl+C, and closing the window.
  process.once('SIGINT', close).once('SIGHUP', close);
}
