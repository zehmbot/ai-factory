import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { Factory } from './factory.ts';

const HOST = '127.0.0.1';
const PORT = 8765;
const URL = `http://localhost:${PORT}`;
const HOME = process.env.AI_FACTORY_HOME ?? join(homedir(), 'ai-factory-projects');

function openBrowser() {
  if (process.argv.includes('--no-open')) return;
  const [command, ...args] = {
    win32: ['cmd', '/c', 'start', '', URL],
    darwin: ['open', URL],
  }[process.platform as string] ?? ['xdg-open', URL];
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
  serve({ fetch: createApp(factory).fetch, hostname: HOST, port: PORT }, () => {
    console.log(`AI factory is open at ${URL}. Close this window to stop it.`);
    openBrowser();
  });
  process.once('SIGINT', async () => {
    await factory.stop();
    process.exit();
  });
}
