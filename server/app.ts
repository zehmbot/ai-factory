/** The local web server: a live view of the factory and the few things a user can ask of it. */

import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { chooseFolder } from './choose-folder.ts';
import { BIGGEST_FILE, pictureType } from './given-files.ts';
import { NoSuchProject, NotNow, type Factory } from './factory.ts';
import { showInFolder, startGame } from './open-on-pc.ts';
import { SettingsInput } from './settings.ts';
import { Trouble } from './trouble.ts';

/** Not 127.0.0.1: apps the crew builds open there, and must not share the factory's cookie. */
const LOCAL_HOST = /^localhost(:\d+)?$/;
const KEY_COOKIE = 'factory-key';
const YEAR_S = 365 * 24 * 60 * 60;
const HEARTBEAT_MS = 15_000;
const WEB = join(import.meta.dirname, '..', 'web', 'dist');

const Text = z.object({ text: z.string().trim().min(1).max(5000) });
const Message = z
  .object({ text: z.string().trim().max(5000), files: z.array(z.string()).max(20).default([]) })
  .refine(({ text, files }) => text || files.length > 0);
const Repo = z.object({
  url: z.string().trim(),
  account: z
    .string()
    .regex(/^[\w-]+$/)
    .nullable(),
});
const Idea = Text.extend({
  kind: z.enum(['web', 'game']),
  style: z.string().trim().max(200).optional(),
  repo: Repo.optional(),
});
const Approval = z.object({ version: z.number() });
const Known = z.object({ pieces: z.array(z.object({ name: z.string(), madeAt: z.number() })).min(1).max(40) });
const SOUND_TYPES: Record<string, string> = { '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const ModelSide = z.enum(['corner', 'all', 'compared']);
const ArtApproval = z.object({ pictureAt: z.number() });

const tooBig = (c: Context) => c.json({ message: 'That file is too big. A file can be up to 50 MB.' }, 413);

class BadRequest extends Error {}

async function read<T>(c: Context, schema: z.ZodType<T>) {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new BadRequest('Something is missing or too long. Check it, then try again.');
  return body.data;
}

/** `key` proves a request comes from the user's browser and not from code the crew wrote. */
export function createApp(factory: Factory, key: string) {
  const app = new Hono();

  // Other websites open in the browser must not be able to read or steer the factory.
  app.use(async (c, next) => {
    const host = c.req.header('host') ?? '';
    const origin = c.req.header('origin');
    if (!LOCAL_HOST.test(host) || (origin && origin !== `http://${host}`)) {
      return c.json({ message: 'Only this PC can use the factory.' }, 403);
    }
    return next();
  });

  // The start command opens the factory with its key once. After that the browser remembers it.
  app.get('/', async (c, next) => {
    if (c.req.query('key') === key) {
      const cookie = { httpOnly: true, sameSite: 'Strict', path: '/', maxAge: YEAR_S } as const;
      setCookie(c, KEY_COOKIE, key, cookie);
      return c.redirect('/');
    }
    if (getCookie(c, KEY_COOKIE) !== key) return c.text('Open the factory with start.cmd.', 401);
    return next();
  });
  app.use('/api/*', async (c, next) => {
    if (getCookie(c, KEY_COOKIE) === key) return next();
    return c.json({ message: 'Open the factory with start.cmd.' }, 401);
  });

  app.onError((error, c) => {
    const { message } = error;
    if (error instanceof BadRequest) return c.json({ message }, 400);
    if (error instanceof NoSuchProject) return c.json({ message }, 404);
    if (error instanceof NotNow) return c.json({ message }, 409);
    if (error instanceof Trouble) return c.json({ message }, 422);
    console.error(error);
    return c.json({ message: 'Something broke in the factory. Please try again.' }, 500);
  });

  app.get('/api/events', (c) =>
    streamSSE(c, async (stream) => {
      /* oxlint-disable no-await-in-loop -- updates go out one at a time, in order */
      while (!stream.aborted) {
        const change = factory.nextChange().then(() => true);
        await stream.writeSSE({ data: JSON.stringify(factory.snapshot()) });
        while (!stream.aborted && !(await Promise.race([change, stream.sleep(HEARTBEAT_MS)]))) {
          await stream.write(': still here\n\n');
        }
      }
      /* oxlint-enable no-await-in-loop */
    }),
  );

  app.put('/api/settings', async (c) => {
    await factory.changeSettings(await read(c, SettingsInput));
    return c.body(null, 204);
  });
  app.post('/api/choose-folder', async (c) =>
    c.json({ folder: await chooseFolder(factory.snapshot().settings.workspace) }),
  );

  app.post('/api/projects', async (c) => {
    const { kind, text, repo, style } = await read(c, Idea);
    return c.json({ id: await factory.create(kind, text, { repo, style }) });
  });
  app.post('/api/projects/:id/messages', async (c) => {
    const { text, files } = await read(c, Message);
    factory.send(c.req.param('id'), text, files);
    return c.body(null, 204);
  });
  app.post('/api/projects/:id/files', bodyLimit({ maxSize: BIGGEST_FILE, onError: tooBig }), async (c) => {
    const bytes = Buffer.from(await c.req.arrayBuffer());
    return c.json({ name: await factory.addFile(c.req.param('id'), c.req.query('name') ?? '', bytes) });
  });
  app.get('/api/projects/:id/files/:name', async (c) => {
    const name = c.req.param('name');
    const type = pictureType(name);
    const file = type && factory.givenFile(c.req.param('id'), name);
    const picture = file && (await readFile(file).catch(() => null));
    if (!picture) return c.notFound();
    return c.body(picture, 200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
  });
  app.post('/api/projects/:id/approve', async (c) => {
    const { version } = await read(c, Approval);
    await factory.approve(c.req.param('id'), version);
    return c.body(null, 204);
  });
  app.post('/api/projects/:id/repo', async (c) => {
    await factory.connectRepo(c.req.param('id'), await read(c, Repo));
    return c.body(null, 204);
  });
  app.get('/api/github-accounts', async (c) => c.json(await factory.githubAccounts()));
  app.get('/api/projects/:id/app', async (c) => c.redirect(await factory.openApp(c.req.param('id'))));
  app.post('/api/projects/:id/show-windows-game', async (c) => {
    await showInFolder(factory.windowsGameFile(c.req.param('id')));
    return c.body(null, 204);
  });
  app.post('/api/projects/:id/play-windows-game', async (c) => {
    await startGame(factory.windowsGameFile(c.req.param('id')));
    return c.body(null, 204);
  });
  app.get('/api/projects/:id/picture', async (c) => {
    const picture = await readFile(factory.pictureFile(c.req.param('id'))).catch(() => null);
    return picture ? c.body(picture, 200, { 'Content-Type': 'image/jpeg' }) : c.notFound();
  });
  app.post('/api/projects/:id/sample', async (c) => {
    await factory.makeSample(c.req.param('id'));
    return c.body(null, 204);
  });
  app.get('/api/projects/:id/sample', async (c) => {
    const file = factory.samplePicture(c.req.param('id'));
    const picture = file && (await readFile(file).catch(() => null));
    return picture ? c.body(picture, 200, { 'Content-Type': 'image/jpeg' }) : c.notFound();
  });
  app.post('/api/projects/:id/art/:name/messages', async (c) => {
    const { text, files } = await read(c, Message);
    factory.sendAboutArt(c.req.param('id'), c.req.param('name'), text, files);
    return c.body(null, 204);
  });
  app.post('/api/projects/:id/art/:name/approve', async (c) => {
    const { pictureAt } = await read(c, ArtApproval);
    factory.approveArt(c.req.param('id'), c.req.param('name'), pictureAt);
    return c.body(null, 204);
  });
  for (const what of ['sounds', 'screens'] as const) {
    app.post(`/api/projects/:id/${what}/:name/messages`, async (c) => {
      const { text, files } = await read(c, Message);
      factory.sendAbout(c.req.param('id'), what, c.req.param('name'), text, files);
      return c.body(null, 204);
    });
    app.post(`/api/projects/:id/approve-${what}`, async (c) => {
      factory.approveMade(c.req.param('id'), what, (await read(c, Known)).pieces);
      return c.body(null, 204);
    });
  }
  app.get('/api/projects/:id/screens/:name/picture', async (c) => {
    const file = factory.screenPicture(c.req.param('id'), c.req.param('name'));
    const picture = file && (await readFile(file).catch(() => null));
    return picture ? c.body(picture, 200, { 'Content-Type': 'image/jpeg' }) : c.notFound();
  });
  app.get('/api/projects/:id/screens/:name/live', async (c) =>
    c.redirect(await factory.openScreen(c.req.param('id'), c.req.param('name'))),
  );
  app.post('/api/projects/:id/leave-sounds-to-team', (c) => {
    factory.leaveSoundsToTeam(c.req.param('id'));
    return c.body(null, 204);
  });
  app.get('/api/projects/:id/sounds/:name/:version', async (c) => {
    const file = factory.soundFile(c.req.param('id'), c.req.param('name'), Number(c.req.param('version')));
    const sound = file && (await readFile(file).catch(() => null));
    return sound ? c.body(sound, 200, { 'Content-Type': SOUND_TYPES[extname(file)]! }) : c.notFound();
  });
  app.post('/api/projects/:id/leave-art-to-team', (c) => {
    factory.leaveArtToTeam(c.req.param('id'));
    return c.body(null, 204);
  });
  app.get('/api/projects/:id/models/:name', async (c) => {
    const side = ModelSide.safeParse(c.req.query('side'));
    const file = factory.modelPicture(c.req.param('id'), c.req.param('name'), side.data);
    const picture = file && (await readFile(file).catch(() => null));
    return picture ? c.body(picture, 200, { 'Content-Type': 'image/jpeg' }) : c.notFound();
  });
  app.get('/api/projects/:id/models/:name/file', async (c) => {
    const file = factory.modelFile(c.req.param('id'), c.req.param('name'));
    const model = file && (await readFile(file).catch(() => null));
    return model ? c.body(model, 200, { 'Content-Type': 'model/gltf-binary' }) : c.notFound();
  });
  app.post('/api/projects/:id/retry', (c) => {
    factory.retry(c.req.param('id'));
    return c.body(null, 204);
  });
  app.delete('/api/projects/:id', async (c) => {
    await factory.delete(c.req.param('id'));
    return c.body(null, 204);
  });

  app.use(serveStatic({ root: WEB }));
  return app;
}
