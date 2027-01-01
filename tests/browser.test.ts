import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { openAppBrowser } from '../server/browser.ts';
import { LiveApp } from '../server/live-app.ts';
import { AppDidNotStart } from '../server/workshop.ts';

/** A dot that moves right at 100 pixels a second while the key is down. */
const GAME = `<h1>Dot</h1><script>
  let x = 0, right = false, last = performance.now();
  onkeydown = (e) => { if (e.key === 'ArrowRight') right = true; };
  onkeyup = (e) => { if (e.key === 'ArrowRight') right = false; };
  requestAnimationFrame(function step(now) {
    if (right) x += (now - last) * 0.1;
    last = now;
    requestAnimationFrame(step);
  });
  window.game = { state: () => ({ screen: 'play', x: Math.round(x), time: Math.round(performance.now()) }) };
</script>`;

let server: Server;
let address: string;

beforeAll(async () => {
  server = createServer((_, response) => response.setHeader('content-type', 'text/html').end(GAME));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

test('a game stands still until the player acts', async () => {
  const browser = await openAppBrowser(address, { frozen: true });
  const read = 'game.state()';
  const before = await browser.visit({ path: '/', read });
  await sleep(300);
  expect((await browser.visit({ read })).read).toBe(before.read);

  const actions = [
    { do: 'hold', value: 'ArrowRight', ms: 1000 },
    { do: 'picture' },
    { do: 'wait', ms: 500 },
  ] as const;
  const after = await browser.visit({ actions: [...actions], read });
  expect(JSON.parse(after.read!).x).toBeGreaterThan(90);
  expect(JSON.parse(after.read!).x).toBeLessThan(115);
  expect(after.pictures).toHaveLength(2);
  expect(after.errors).toEqual([]);
  const steps = [
    { do: 'wait', until: 'game.state().time % 200 < 20', ms: 1000 },
    { do: 'hold', value: 'ArrowRight', ms: 100 },
  ] as const;
  const long = await browser.visit({ actions: [...steps], times: 20, read });
  expect(JSON.parse(long.read!).x - JSON.parse(after.read!).x).toBeGreaterThan(170);
  expect(long.errors).toEqual([]);
  const never = await browser.visit({ actions: [{ do: 'wait', until: 'false', ms: 50 }] });
  expect(never.errors[0]).toContain('did not become true in time');
  await expect(browser.visit({ path: 'https://example.com' })).rejects.toThrow('Stay inside');
  await browser.close();
}, 20_000);

test('reading something that needs time to pass ends with an explanation', async () => {
  const browser = await openAppBrowser(address, { frozen: true });
  const nextFrame = 'new Promise((done) => requestAnimationFrame(done))';
  const { read } = await browser.visit({ path: '/', read: nextFrame });
  expect(read).toContain('time stands still');
  const { errors } = await browser.visit({ actions: [{ do: 'wait', until: nextFrame, ms: 100 }] });
  expect(errors[0]).toContain('time stands still');
  // The page still works afterwards.
  expect((await browser.visit({ read: 'game.state().screen' })).read).toBe('"play"');
  await browser.close();
}, 30_000);

test('an app that is stuck is closed, and the next visit starts afresh', async () => {
  const app = new LiveApp({
    start: async () => address,
    openBrowser: (at) => openAppBrowser(at, { frozen: true }),
    onCover: () => {},
    visitLimitMs: 4000,
  });
  await app.visit({ path: '/' });
  const stuck = app.visit({ actions: [{ do: 'wait', ms: 100, until: '(() => { for (;;); })()' }] });
  await expect(stuck).rejects.toThrow(AppDidNotStart);
  expect((await app.visit({ read: 'game.state().screen' })).read).toBe('"play"');
  await app.close();
}, 30_000);
