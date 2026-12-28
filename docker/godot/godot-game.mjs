#!/usr/bin/env node
// The few things a worker does with a Godot game, without the editor.
//   godot-game new       start a project in this folder
//   godot-game screens   start a project in this folder that shows the screens in ui/ one by one
//   godot-game check     report script and scene errors
//   godot-game serve     build the browser version and serve it on $PORT
//   godot-game windows [file.exe]   build the Windows game

import { spawnSync } from 'node:child_process';
import { cpSync, createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const PROBLEM = /\b(SCRIPT ERROR|Parse Error|ERROR|Compile Error)\b/i;

/** Runs Godot, prints only what went wrong, and stops if anything did. */
function godot(...args) {
  const { stdout, stderr, status } = spawnSync('godot', ['--headless', ...args], { encoding: 'utf8' });
  const lines = `${stdout}${stderr}`.split('\n');
  const problems = lines.filter((line, i) => PROBLEM.test(line) || PROBLEM.test(lines[i - 1] ?? ''));
  if (problems.length > 0) console.error(problems.join('\n'));
  if (status !== 0 || problems.length > 0) process.exit(1);
}

function build(preset, file) {
  mkdirSync(join('build', preset), { recursive: true });
  writeFileSync('build/.gdignore', '');
  godot('--import');
  godot('--export-release', preset, join('build', preset, file));
}

function serve() {
  build('web', 'index.html');
  createServer(({ url }, response) => {
    const path = normalize(new URL(url, 'http://game').pathname);
    const file = join('build/web', path === '/' ? 'index.html' : path);
    if (!existsSync(file)) return response.writeHead(404).end();
    response.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(response);
  }).listen(process.env.PORT, '0.0.0.0', () => console.log('The game is ready.'));
}

const jobs = {
  new: () => cpSync('/opt/godot-starter', '.', { recursive: true, force: false }),
  screens: () => {
    cpSync('/opt/godot-starter', '.', { recursive: true, force: false });
    cpSync('/opt/godot-screens', '.', { recursive: true });
  },
  check: () => godot('--import'),
  serve,
  windows: () => build('windows', process.argv[3] ?? 'game.exe'),
};
const job = jobs[process.argv[2]];
if (!job) {
  console.error(`Use one of: ${Object.keys(jobs).join(', ')}`);
  process.exit(1);
}
job();
