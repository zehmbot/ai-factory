import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { build } from 'vite';
import { createApp } from './app.ts';
import { DATA, DEFAULT_WORKSPACE, moveOldFiles, readKey, readRunningKey } from './data-folder.ts';
import { Factory } from './factory.ts';

const HOST = '127.0.0.1';
const PORT = Number(process.env.AI_FACTORY_PORT ?? 8765);
const URL = `http://localhost:${PORT}`;

function openBrowser(key: string) {
  if (process.argv.includes('--no-open')) return;
  const address = `${URL}/?key=${key}`;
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

async function openFactory() {
  // Only now, because a factory that is already open still serves the interface it started with.
  await build({ configFile: join(import.meta.dirname, '..', 'vite.config.ts'), logLevel: 'warn' });
  moveOldFiles();
  const key = readKey();
  const factory = new Factory(DATA, DEFAULT_WORKSPACE);
  factory.start();
  serve({ fetch: createApp(factory, key).fetch, hostname: HOST, port: PORT }, () => {
    console.log(`AI factory is open at ${URL}. Close this window to stop it.`);
    openBrowser(key);
  });
  const close = async () => {
    await factory.stop();
    process.exit();
  };
  // Ctrl+C, and closing the window.
  process.once('SIGINT', close).once('SIGHUP', close);
}

if (await isAlreadyOpen()) openBrowser(readRunningKey());
else await openFactory();
