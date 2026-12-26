import { existsSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { beforeEach, expect, test } from 'vitest';
import { createApp } from '../server/app.ts';
import { Factory, type Outside } from '../server/factory.ts';
import { keepFile } from '../server/given-files.ts';

const PNG = Buffer.from('\x89PNG and the rest', 'latin1');
const KEY = 'secret';
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'given-'));
});

test('files get simple names of their own', async () => {
  const first = await keepFile(home, 'My Héro (final)!.PNG', PNG, []);
  expect(first).toEqual({ name: 'my-h-ro-final.png', kind: 'picture' });
  expect((await keepFile(home, 'my h ro final.png', PNG, [first])).name).toBe('my-h-ro-final-2.png');
  expect((await keepFile(home, '../../..//$(reboot).png', PNG, [])).name).toBe('reboot.png');
  expect((await keepFile(home, '猫.png', PNG, [])).name).toBe('picture.png');
  expect(readFileSync(join(home, 'given', 'reboot.png')).equals(PNG)).toBe(true);
});

test.each([
  ['game.exe', PNG, 'can’t use'],
  ['page.svg', PNG, 'can’t use'],
  ['no-ending', PNG, 'can’t use'],
  ['fake.png', Buffer.from('<script>alert(1)</script>'), 'isn’t really a .png'],
  ['song.wav', Buffer.from('RIFF0000WEBP'), 'isn’t really a .wav'],
  ['empty.glb', Buffer.alloc(0), 'isn’t really a .glb'],
])('%s is refused', async (name, bytes, message) => {
  await expect(keepFile(home, name, bytes, [])).rejects.toThrow(message);
  expect(existsSync(join(home, 'given'))).toBe(false);
});

test('a link planted in the project cannot lead files elsewhere', async () => {
  const elsewhere = mkdtempSync(join(tmpdir(), 'elsewhere-'));
  symlinkSync(elsewhere, join(home, 'given'), 'junction');
  await expect(keepFile(home, 'cat.png', PNG, [])).rejects.toThrow('can’t save');
  expect(existsSync(join(elsewhere, 'cat.png'))).toBe(false);
});

test('files travel from the browser to the team', async () => {
  const outside = {
    runWorker: ({ signal }: { signal: AbortSignal }) => sleep(60_000, undefined, { signal }),
    workshop: { remove: async () => {}, close: async () => {} },
  };
  const factory = new Factory(home, home, outside as unknown as Outside);
  const app = createApp(factory, KEY);
  const headers = { host: 'localhost', cookie: `factory-key=${KEY}` };
  const ask = (path: string, init: RequestInit = {}) =>
    app.request(`http://localhost/api/projects/${path}`, { ...init, headers: { ...headers, ...init.headers } });
  const id = await factory.create('game', 'A cat game');

  const added = await ask(`${id}/files?name=Cat.png`, { method: 'POST', body: PNG });
  expect(await added.json()).toEqual({ name: 'cat.png' });
  const refused = await ask(`${id}/files?name=virus.exe`, { method: 'POST', body: PNG });
  expect(refused.status).toBe(422);

  const picture = await ask(`${id}/files/cat.png`);
  expect(picture.headers.get('content-type')).toBe('image/png');
  expect(picture.headers.get('x-content-type-options')).toBe('nosniff');
  for (const name of ['dog.png', '..%2F..%2Fsettings.json', '..%2Fgiven%2Fcat.png']) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect((await ask(`${id}/files/${name}`)).status, name).toBe(404);
  }
  const json = { 'content-type': 'application/json' };
  const send = (body: object) => ask(`${id}/messages`, { method: 'POST', headers: json, body: JSON.stringify(body) });
  expect((await send({ text: ' ' })).status).toBe(400);
  expect((await send({ text: '', files: ['cat.png', 'dog.png'] })).status).toBe(204);
  expect(factory.snapshot().projects[0]!.chat).toEqual([{ who: 'you', text: '', files: ['cat.png'] }]);
  await factory.delete(id);
  expect(existsSync(join(home, '.files', id))).toBe(false);
  await factory.stop();
});
