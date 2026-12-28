import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { makePictures, printOf } from '../server/screens.ts';

let folder: string;
const write = (file: string, text: string) => writeFileSync(join(folder, 'screens', 'ui', file), text);
const prints = async () => ({ start: await printOf(folder, 'start'), hud: await printOf(folder, 'hud') });

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'screens-'));
  mkdirSync(join(folder, 'screens', 'ui', 'fonts'), { recursive: true });
  write('start.tscn', 'theme "res://ui/theme.tres" script "res://ui/start.gd"');
  write('start.gd', 'extends Screen\nload("res://ui/leaf-%d.png" % 2)');
  write('screen.gd', 'class_name Screen\nextends Control');
  write('hud.tscn', 'theme "res://ui/theme.tres"');
  write('theme.tres', 'font "res://ui/fonts/moss.woff2"');
  write('fonts/moss.woff2', 'letters');
  write('leaf-2.png', 'a leaf');
  write('notes.txt', 'nobody uses this');
});

test.each([
  ['its own scene', 'hud.tscn', ['hud']],
  ['its script', 'start.gd', ['start']],
  ['a script it builds on', 'screen.gd', ['start']],
  ['a picture chosen while it runs', 'leaf-2.png', ['start']],
  ['the letters they share', 'fonts/moss.woff2', ['start', 'hud']],
  ['a file nobody uses', 'notes.txt', []],
])('a change to %s is seen where it matters', async (_, file, changed) => {
  const before = await prints();
  expect(await prints()).toEqual(before);
  write(file, 'theme "res://ui/theme.tres" and something new');
  const after = await prints();
  for (const name of ['start', 'hud'] as const) expect(after[name] !== before[name], name).toBe(changed.includes(name));
});

test('pictures come with their sizes, and a bad name never runs', async () => {
  mkdirSync(join(folder, 'ui'));
  const run = vi.fn(async () => ({ ok: true, output: JSON.stringify([{ name: 'window', wide: 160, tall: 160, edges: 44 }]) }));
  for (const name of ['../x', 'a; reboot', 'ghost']) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await makePictures(folder, name, run);
  }
  expect(run).not.toHaveBeenCalled();
  writeFileSync(join(folder, 'ui', 'frames.py'), 'from picture import *');
  expect((await makePictures(folder, 'frames', run)).text).toContain('ui/window.png: 160 × 160, texture margins 44');
});
