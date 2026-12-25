/** The local web server: a live view of the factory and the few things a user can ask of it. */

import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { NoSuchProject, NotNow, type Factory } from './factory.ts';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const HEARTBEAT_MS = 15_000;
const WEB = join(import.meta.dirname, '..', 'web', 'dist');

const Text = z.object({ text: z.string().trim().min(1).max(5000) });
const Approval = z.object({ version: z.number() });

class BadRequest extends Error {}

async function read<T>(c: Context, schema: z.ZodType<T>) {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new BadRequest('Write something first, up to 5,000 characters.');
  return body.data;
}

export function createApp(factory: Factory) {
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

  app.onError((error, c) => {
    const { message } = error;
    if (error instanceof BadRequest) return c.json({ message }, 400);
    if (error instanceof NoSuchProject) return c.json({ message }, 404);
    if (error instanceof NotNow) return c.json({ message }, 409);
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

  app.post('/api/projects', async (c) => {
    const { text } = await read(c, Text);
    return c.json({ id: factory.create(text) });
  });
  app.post('/api/projects/:id/messages', async (c) => {
    const { text } = await read(c, Text);
    factory.send(c.req.param('id'), text);
    return c.body(null, 204);
  });
  app.post('/api/projects/:id/approve', async (c) => {
    const { version } = await read(c, Approval);
    factory.approve(c.req.param('id'), version);
    return c.body(null, 204);
  });
  app.post('/api/projects/:id/reopen', (c) => {
    factory.reopen(c.req.param('id'));
    return c.body(null, 204);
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
