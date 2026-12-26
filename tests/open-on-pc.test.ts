import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { startGame } from '../server/open-on-pc.ts';

test.runIf(process.platform === 'win32')('a game that does not open is reported', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'my games '));
  await expect(startGame(join(folder, 'missing.exe'))).rejects.toThrow('couldn’t start');
  const closesAtOnce = join(folder, 'closes.exe');
  copyFileSync(join(process.env.SystemRoot!, 'System32', 'whoami.exe'), closesAtOnce);
  await expect(startGame(closesAtOnce)).rejects.toThrow('didn’t open');
}, 20_000);
