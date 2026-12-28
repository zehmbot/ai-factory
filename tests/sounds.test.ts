import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { makeSounds } from '../server/sounds.ts';

const folder = mkdtempSync(join(tmpdir(), 'sounds-'));
mkdirSync(join(folder, 'sounds', 'pictures'), { recursive: true });
writeFileSync(join(folder, 'sounds', 'effects.py'), 'from sound import *');
const punch = { name: 'punch-1', of: 'punch', file: 'punch-1.wav', seconds: 0.5, loudness: -12.3, peakAt: 0.01, deep: 0.6, middle: 0.3, bright: 0.1 };

test('the worker gets the numbers, the problems and a picture', async () => {
  writeFileSync(join(folder, 'sounds', 'pictures', 'effects.png'), 'png');
  const run = vi.fn(async () => ({ ok: true, output: JSON.stringify([{ ...punch, problems: ['It is almost silent.'] }]) }));
  const made = await makeSounds(folder, 'effects', run);
  expect(run).toHaveBeenCalledExactlyOnceWith('make-sounds effects');
  expect(made.text).toContain('punch-1: 0.5 s, -12.3 dB at its loudest');
  expect(made.text).toContain('Fix: It is almost silent.');
  expect(made.picture?.toString()).toBe('png');
  expect(made.files).toEqual([{ of: 'punch', file: 'punch-1.wav' }]);
});

test('a bad name or a missing script never runs, and a broken script is explained', async () => {
  const run = vi.fn(async () => ({ ok: false, output: 'NameError: punhc' }));
  for (const name of ['effects; reboot', '../effects', 'ghost']) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect((await makeSounds(folder, name, run)).picture, name).toBeNull();
  }
  expect(run).not.toHaveBeenCalled();
  expect((await makeSounds(folder, 'effects', run)).text).toContain('NameError: punhc');
});
