import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { BUILD_PLAN, REPLY, RESEARCH, SCREENS, SPEC } from '../server/briefs.ts';
import { Factory, NotNow } from '../server/factory.ts';
import { hasUnread, stageOf, type RoleId } from '../server/project.ts';
import { OutOfEnergy, WorkerFailed, type RunWorker } from '../server/worker.ts';

const ANSWERS = new Map<unknown, unknown>([
  [RESEARCH.answer, { name: 'Barber Book', findings: ['People forget'], say: 'Hi' }],
  [SPEC.answer, { summary: 'S', features: ['F'], leftOut: ['L'], say: 'Spec' }],
  [BUILD_PLAN.answer, { build: ['B'], say: 'Plan' }],
  [SCREENS.answer, { screens: ['Home'], say: 'Screens' }],
  [
    REPLY.answer,
    {
      reply: 'Done',
      proposal: { summary: 'S2', features: ['F'], leftOut: [], screens: ['Home'], build: ['B'] },
    },
  ],
]);

let home: string;
let factory: Factory;
let jobs: { role: RoleId; prompt: string }[];
let failures: Partial<Record<RoleId, Error>>;
let frozen: RoleId | null;

const fakeWorker: RunWorker = async <Answer>(job: Parameters<RunWorker>[0]) => {
  jobs.push({ role: job.role, prompt: job.prompt });
  job.onEnergy({ left: 0.8, resetsAt: null });
  job.onActivity('Thinking it through');
  await sleep(job.role === frozen ? 60_000 : 1, undefined, { signal: job.signal });
  const failure = failures[job.role];
  delete failures[job.role];
  if (failure) throw failure;
  return ANSWERS.get(job.answer) as Answer;
};

const project = (from = factory) => from.snapshot().projects[0]!;
const reach = (stage: string, from = factory) =>
  vi.waitFor(() => expect(stageOf(project(from))).toBe(stage));
const timesAsked = (role: RoleId) => jobs.filter((job) => job.role === role).length;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'factory-'));
  jobs = [];
  failures = {};
  frozen = null;
  factory = new Factory(home, fakeWorker);
});

afterEach(() => factory.stop());

test('an idea becomes an approved spec file', async () => {
  const id = factory.create('Text customers before their haircut');
  await reach('meeting');
  expect(jobs.map((job) => job.role)).toEqual(['research', 'pm', 'cto', 'design']);
  expect(project().name).toBe('Barber Book');
  expect(project().chat.map((m) => m.who).toSorted()).toEqual(['cto', 'design', 'pm', 'research']);
  expect(Object.values(project().workers).map((w) => w.status)).toEqual(Array(4).fill('done'));

  factory.approve(id, 1);
  expect(stageOf(project())).toBe('approved');
  const spec = readFileSync(join(home, 'barber-book', 'SPEC.md'), 'utf8');
  expect(spec).toContain('## How it gets built\n\n- B');
});

test('a message in the meeting updates the spec', async () => {
  const id = factory.create('An idea');
  await reach('meeting');
  factory.send(id, 'Add email');
  expect(() => factory.approve(id, 1)).toThrow(NotNow);
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(project()).toMatchObject({ version: 2, proposal: { summary: 'S2' } });
  expect(project().chat.at(-1)).toEqual({ who: 'pm', text: 'Done' });
  expect(jobs.at(-1)!.prompt).toContain('you: Add email');
  expect(() => factory.approve(id, 1)).toThrow(NotNow);
  factory.approve(id, 2);
});

test('a note sent early is answered before you approve', async () => {
  const id = factory.create('An idea');
  factory.send(id, 'Keep it tiny');
  await reach('meeting');
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(timesAsked('pm')).toBe(2);
});

test('running out of energy pauses, then continues by itself', async () => {
  failures.pm = new OutOfEnergy(Date.now() / 1000 + 0.2);
  factory.create('An idea');
  await vi.waitFor(() => expect(project().problem).not.toBeNull());
  expect(project().workers.pm.status).toBe('stuck');
  await reach('meeting');
  expect(project().problem).toBeNull();
});

test('one failed worker does not lose the work of another', async () => {
  failures.cto = new WorkerFailed('Try again.');
  const id = factory.create('An idea');
  await vi.waitFor(() => expect(project().problem?.message).toBe('Try again.'));
  expect(project().proposal?.screens).toEqual(['Home']);
  factory.retry(id);
  await reach('meeting');
  expect(timesAsked('design')).toBe(1);
});

test('unfinished work continues after a restart', async () => {
  frozen = 'pm';
  const id = factory.create('An idea');
  await vi.waitFor(() => expect(timesAsked('pm')).toBe(1));
  await factory.stop();

  frozen = null;
  factory = new Factory(home, fakeWorker);
  factory.start();
  await reach('meeting');
  expect(project()).toMatchObject({ id, problem: null });
  expect(timesAsked('research')).toBe(1);
});

test('only two workers work at once', async () => {
  frozen = 'research';
  for (const idea of ['One', 'Two', 'Three']) factory.create(idea);
  await vi.waitFor(() => expect(timesAsked('research')).toBe(2));
  const waiting = factory.snapshot().projects.filter((p) => p.workers.research.status === 'idle');
  expect(waiting).toHaveLength(1);
});

test('deleting a project stops its work', async () => {
  frozen = 'research';
  const id = factory.create('An idea');
  await factory.delete(id);
  expect(factory.snapshot().projects).toEqual([]);
});

test('other websites are refused', async () => {
  const app = createApp(factory);
  const own = 'http://localhost:8765';
  const post = async (path: string, body: object, headers = {}) => {
    const response = await app.request(own + path, {
      method: 'POST',
      headers: { host: 'localhost:8765', ...headers },
      body: JSON.stringify(body),
    });
    return response.status;
  };
  const idea = { text: 'An idea' };
  expect(await post('/api/projects', idea, { origin: 'https://evil.example' })).toBe(403);
  expect(await post('/api/projects', idea, { host: 'evil.example' })).toBe(403);
  expect(await post('/api/projects', idea, { origin: own })).toBe(200);
  expect(await post('/api/projects', { text: '  ' })).toBe(400);
  expect(await post('/api/projects/nope/reopen', {})).toBe(404);
});
