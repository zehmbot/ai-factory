import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BRIEFS } from '../server/briefs.ts';
import type { Effort, RoleId } from '../server/crews.ts';
import { Factory, NotNow, type Outside } from '../server/factory.ts';
import { GODOT_IMAGE, makeWindowsGame } from '../server/godot.ts';
import { EXAMPLE } from '../server/models.ts';
import { accountFor, guestsOf, hasUnread, isReadyForYou, nextPiece, stageOf, type Issue, type RepoChoice, type Stage } from '../server/project.ts';
import { OutOfEnergy, Trouble } from '../server/trouble.ts';
import type { RunWorker } from '../server/worker.ts';
import { AppDidNotStart } from '../server/workshop.ts';

const STACK = [{ part: 'server', choice: 'Go', why: 'Small' }];
const REPO = { url: 'https://github.com/someone/shop', account: 'someone' };
const issue = (title: string): Issue => ({ title, details: 'D', owner: 'back' });

let home: string;
let factory: Factory;
let jobs: { role: RoleId; effort: Effort; prompt: string }[];
let failures: Partial<Record<RoleId, Error>>;
let frozen: RoleId | null;
/** Answers for one test, handed out in order before the usual ones. */
let special: Map<unknown, unknown[]>;
let saved: string[];
let outside: Outside;

const usual = () =>
  new Map<unknown, unknown>([
    [BRIEFS.web.research.answer, { name: 'Barber Book', findings: ['People forget'], say: 'Hi' }],
    [BRIEFS.web.spec.answer, { summary: 'S', features: ['F'], leftOut: ['L'], say: 'Spec' }],
    [BRIEFS.web.buildPlan.answer, { stack: STACK, build: ['B'], say: 'Plan' }],
    [BRIEFS.web.design.answer, { screens: ['Home'], look: ['Warm'], say: 'Screens' }],
    [BRIEFS.web.opinion.answer, { agree: true, say: 'Fine' }],
    [BRIEFS.web.splitWork.answer, { image: 'golang:1.27', tasks: [issue('show times'), issue('take bookings')], say: 'Go' }],
    [BRIEFS.web.test.answer, { issues: [], say: 'Works' }],
    [BRIEFS.web.review.answer, { issues: [], say: 'Clean' }],
    [
      BRIEFS.web.reply.answer,
      {
        reply: 'Done',
        proposal: { summary: 'S2', features: ['F'], leftOut: [], screens: ['Home'], look: ['Warm'], stack: STACK, build: ['B'] },
      },
    ],
  ]);

const fakeWorker: RunWorker = async <Answer>(job: Parameters<RunWorker>[0]) => {
  jobs.push({ role: job.role, effort: job.effort, prompt: job.prompt });
  job.onEnergy({ left: 0.8, resetsAt: null });
  job.onActivity('Thinking it through');
  await sleep(job.role === frozen ? 60_000 : 1, undefined, { signal: job.signal });
  const failure = failures[job.role];
  delete failures[job.role];
  if (failure) throw failure;
  const answer = special.get(job.answer)?.shift() ?? usual().get(job.answer) ?? { say: 'Built' };
  return answer as Answer;
};

const project = (from = factory) => from.snapshot().projects[0]!;
const reach = (stage: Stage) => vi.waitFor(() => expect(stageOf(project())).toBe(stage));
const paceOf = (role: RoleId) => project().workers[role].pace;
const timesAsked = (role: RoleId) => jobs.filter((job) => job.role === role).length;

/** The crew's answers up to the meeting about a game. */
function planGame(name: string, design: object) {
  const { game } = BRIEFS;
  special.set(game.research.answer, [{ name, findings: ['F'], say: 'Hi' }]);
  special.set(game.spec.answer, [{ summary: 'S', features: ['F'], leftOut: [], say: 'S' }]);
  special.set(game.buildPlan.answer, [{ stack: STACK, build: ['B'], say: 'P' }]);
  special.set(game.design.answer, [design]);
  special.set(game.opinion.answer, [
    { agree: true, say: 'A' },
    { agree: true, say: 'A' },
  ]);
}

async function reachDemo(repo?: RepoChoice) {
  const id = await factory.create('web', 'An idea', { repo });
  await reach('meeting');
  await factory.approve(id, 1);
  await reach('demo');
  return id;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'factory-'));
  jobs = [];
  failures = {};
  frozen = null;
  special = new Map();
  saved = [];
  outside = {
    runWorker: fakeWorker,
    workshop: {
      prepare: vi.fn(async () => {}),
      run: vi.fn(async () => ({ ok: true, output: '' })),
      start: vi.fn(async () => 'http://127.0.0.1:1'),
      open: vi.fn(async () => 'http://127.0.0.1:1'),
      remove: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    },
    history: {
      begin: vi.fn(async () => {}),
      save: vi.fn(async (_, message) => void saved.push(message)),
      checkRepo: vi.fn(async () => {}),
      push: vi.fn(async () => {}),
      accounts: async () => [],
    },
    openBrowser: vi.fn(async () => ({
      visit: async () => ({ text: '', read: null, errors: [], pictures: [Buffer.from('jpg')] }),
      close: async () => {},
    })),
  };
  factory = new Factory(home, home, outside);
});

afterEach(() => factory.stop());

test('an idea becomes a spec with a stack the developers agreed on', async () => {
  const id = await factory.create('web', 'Text customers before their haircut');
  await reach('meeting');
  const asked = jobs.map((job) => job.role);
  expect(asked).toEqual(['research', 'pm', 'cto', 'design', 'front', 'back']);
  expect(project()).toMatchObject({ name: 'Barber Book', proposal: { stack: STACK } });

  frozen = 'cto';
  await factory.approve(id, 1);
  const spec = readFileSync(join(home, 'barber-book', 'SPEC.md'), 'utf8');
  expect(spec).toContain('## Stack\n\n- server: Go. Small');
  expect(saved).toEqual(['docs: add the approved spec']);
});

test('when a developer disagrees, the CTO decides again', async () => {
  const better = [{ part: 'server', choice: 'Python', why: 'Simpler' }];
  special.set(BRIEFS.web.opinion.answer, [{ agree: false, say: 'Use Python' }]);
  special.set(BRIEFS.web.settleStack.answer, [{ stack: better, build: ['B'], say: 'Agreed' }]);
  await factory.create('web', 'An idea');
  await reach('meeting');
  expect(jobs.at(-1)).toMatchObject({ role: 'cto' });
  expect(jobs.at(-1)!.prompt).toContain('Use Python');
  expect(project().proposal!.stack).toEqual(better);
});

test('a message in the meeting updates the spec', async () => {
  const id = await factory.create('web', 'An idea');
  await reach('meeting');
  factory.send(id, 'Add email');
  await expect(factory.approve(id, 1)).rejects.toThrow(NotNow);
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(project()).toMatchObject({ version: 2, proposal: { summary: 'S2' } });
  expect(project().chat.at(-1)).toEqual({ who: 'pm', text: 'Done' });
  expect(jobs.at(-1)!.prompt).toContain('you: Add email');
  await expect(factory.approve(id, 1)).rejects.toThrow(NotNow);
  frozen = 'cto';
  await factory.approve(id, 2);
});

test('the team says how well it can do your art style, and you can take the closest one', async () => {
  const anime = { wanted: 'Anime', chosenBy: 'person', fit: 'weak', why: 'Faces will look simple.', closest: 'Bold cartoon' };
  planGame('Fish', { play: ['Fish'], screens: ['Lake'], look: ['Big eyes'], style: anime, say: 'Hm' });
  const cartoon = { wanted: 'Bold cartoon', chosenBy: 'person', fit: 'strong', why: 'Clean shapes.', closest: '' };
  special.set(BRIEFS.game.reply.answer, [
    { reply: 'Done', proposal: { look: ['Thick lines'], style: cartoon } },
    { reply: 'Sure', proposal: null },
  ]);

  const id = await factory.create('game', 'A fishing game', { style: 'Anime' });
  await reach('meeting');
  const asked = 'The art style they picked: Anime';
  expect(jobs.find(({ role }) => role === 'gamedesign')!.prompt).toContain(asked);
  expect(project().proposal!.style).toEqual(anime);
  factory.send(id, 'Let’s use the closest style instead: Bold cartoon');
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(project()).toMatchObject({ version: 2, proposal: { style: cartoon, look: ['Thick lines'] } });
  factory.send(id, 'Thanks');
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  // The style in the spec counts now, not the first pick.
  expect(jobs.at(-1)!.prompt).not.toContain(asked);
  frozen = 'cto';
  await factory.approve(id, 2);
  const spec = readFileSync(join(project().folder!, 'SPEC.md'), 'utf8');
  expect(spec).toContain('- Art style: Bold cartoon');
});

test('the team sees your files in the meeting, and builds with them', async () => {
  const id = await factory.create('web', 'A cat shop');
  await reach('meeting');
  expect(jobs.map(({ prompt }) => prompt).join()).not.toContain('Files the person gave');
  const seen: (string | undefined)[] = [];
  outside.runWorker = (job) => {
    if (job.role === 'pm' || job.role === 'back') seen.push(job.kit?.folder);
    return fakeWorker(job);
  };
  const name = await factory.addFile(id, 'Cat.png', Buffer.from('\x89PNG', 'latin1'));
  factory.send(id, 'This is our cat', [name, 'unknown.png']);
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(jobs.at(-1)!.prompt).toContain('- cat.png (picture)');
  expect(jobs.at(-1)!.prompt).toContain('you: This is our cat (you added given/cat.png)');
  await factory.approve(id, 2);
  await reach('demo');
  const { folder } = project();
  expect(existsSync(join(folder!, 'given', 'cat.png'))).toBe(true);
  expect(seen).toEqual([join(home, '.files', id), folder, folder]);
  expect(factory.givenFile(id, 'cat.png')).toBe(join(folder!, 'given', 'cat.png'));
  // Later files go straight to the project.
  await factory.addFile(id, 'cat.png', Buffer.from('\x89PNG', 'latin1'));
  expect(existsSync(join(folder!, 'given', 'cat-2.png'))).toBe(true);
});

const NEON = { wanted: 'Neon', chosenBy: 'team', fit: 'strong', why: 'It glows.', closest: '' };
const planNeonGame = () => planGame('Glow', { play: ['Run'], screens: ['City'], look: ['Pink'], style: NEON, say: 'Bright' });
const sampleJobs = () => jobs.filter(({ prompt }) => prompt.includes('Make one sample picture'));

test('a game gets a sample picture beside the meeting, and the builders follow it', async () => {
  planNeonGame();
  special.set(BRIEFS.game.reply.answer, [
    { reply: 'Darker it is', proposal: null, newSample: true },
    { reply: 'Two levels', proposal: null, newSample: false },
  ]);
  const id = await factory.create('game', 'A city run');
  const given = await factory.addFile(id, 'Hero.png', Buffer.from('\x89PNG', 'latin1'));
  await vi.waitFor(() => expect(project().sample?.status).toBe('ready'));
  expect(stageOf(project())).toBe('meeting');
  expect(sampleJobs()).toHaveLength(1);
  expect(readFileSync(factory.samplePicture(id)!, 'utf8')).toBe('jpg');
  expect(outside.workshop.prepare).toHaveBeenCalledWith('node:24-slim');
  expect(outside.workshop.remove).toHaveBeenCalledWith(`${id}-sample`);
  expect(existsSync(join(home, '.files', id, 'sample', 'given', given))).toBe(true);

  factory.send(id, 'Make it darker');
  await vi.waitFor(() => expect(sampleJobs()).toHaveLength(2));
  await vi.waitFor(() => expect(project().sample?.status).toBe('ready'));
  factory.send(id, 'How many levels?');
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(sampleJobs()).toHaveLength(2);

  frozen = 'cto';
  await factory.approve(id, 1);
  await vi.waitFor(() => expect(jobs.at(-1)!.role).toBe('cto'));
  expect(jobs.at(-1)!.prompt).toContain('The person approved this look: sample/picture.jpg');
  const { folder } = project();
  expect(factory.samplePicture(id)).toBe(join(folder!, 'sample', 'picture.jpg'));
  expect(existsSync(join(folder!, 'sample', 'picture.jpg'))).toBe(true);
  expect(existsSync(join(folder!, 'sample', 'given'))).toBe(false);
});

test('nobody has to wait for the sample picture', async () => {
  planNeonGame();
  special.set(BRIEFS.game.reply.answer, [{ reply: 'Yes', proposal: null, newSample: false }]);
  let painting = false;
  outside.runWorker = (job) => {
    if (!job.prompt.includes('Make one sample picture')) return fakeWorker(job);
    painting = true;
    return sleep(60_000, undefined as never, { signal: job.signal });
  };
  const id = await factory.create('game', 'A city run');
  await vi.waitFor(() => expect(painting).toBe(true));
  expect(guestsOf(project())).not.toContain('art');
  factory.send(id, 'Can I jump?');
  await vi.waitFor(() => expect(project().chat.at(-1)!.text).toBe('Yes'));
  expect(project().sample!.status).toBe('working');
  frozen = 'cto';
  await factory.approve(id, 1);
  expect(project()).toMatchObject({ approved: true, sample: null, problem: null });
});

test('a sample that fails does not stop the project, and can be tried again', async () => {
  planNeonGame();
  outside.runWorker = (job) =>
    job.prompt.includes('Make one sample picture') && sampleJobs().length === 0
      ? (jobs.push(job), Promise.reject(new Trouble('Too much at once.', 'memory')))
      : fakeWorker(job);
  const id = await factory.create('game', 'A city run');
  await vi.waitFor(() => expect(project().sample).toMatchObject({ status: 'failed', problem: 'Too much at once.' }));
  expect(project().problem).toBeNull();
  expect(project().workers.art.stop).toBeUndefined();
  await factory.makeSample(id);
  await vi.waitFor(() => expect(project().sample!.status).toBe('ready'));
});

test('samples can be switched off', async () => {
  await factory.changeSettings({ ...factory.snapshot().settings, samples: false });
  planNeonGame();
  const id = await factory.create('game', 'A city run');
  await reach('meeting');
  await sleep(50);
  expect(project().sample).toBeNull();
  await factory.makeSample(id);
  await vi.waitFor(() => expect(project().sample!.status).toBe('ready'));
});

test('web apps have no art style to choose', async () => {
  await factory.create('web', 'An idea');
  await reach('meeting');
  expect(project().proposal!.style).toBeNull();
  expect(jobs.map(({ prompt }) => prompt).join()).not.toContain('The art style:');
});

test('a note sent early is answered before you approve', async () => {
  const id = await factory.create('web', 'An idea');
  factory.send(id, 'Keep it tiny');
  await reach('meeting');
  await vi.waitFor(() => expect(hasUnread(project())).toBe(false));
  expect(timesAsked('pm')).toBe(2);
});

test('an approved spec becomes a tested app, saved task by task', async () => {
  const id = await reachDemo();
  expect(saved.slice(1)).toEqual(['feat: show times', 'feat: take bookings']);
  expect(timesAsked('back')).toBe(3);
  expect([timesAsked('test'), timesAsked('review')]).toEqual([1, 1]);
  expect(existsSync(factory.pictureFile(id))).toBe(true);
  expect(await factory.openApp(id)).toBe('http://127.0.0.1:1');
  await factory.approve(id, 1);
  expect(stageOf(project())).toBe('done');
  expect(outside.history.push).not.toHaveBeenCalled();
});

test('problems go back to the developers, then everything is checked again', async () => {
  special.set(BRIEFS.web.test.answer, [{ issues: [issue('button is dead')], say: 'Broken' }]);
  special.set(BRIEFS.web.review.answer, [{ issues: [issue('password is shown')], say: 'Unsafe' }]);
  await reachDemo();
  expect(saved).toHaveLength(4);
  expect(saved[3]).toMatch(/^fix: .*button is dead/);
  expect(saved[3]).toContain('password is shown');
  expect(project().build).toMatchObject({ round: 2, issues: [] });
  expect([timesAsked('test'), timesAsked('review')]).toEqual([2, 2]);
});

test('after three rounds the remaining problems come to you', async () => {
  const broken = () => ({ issues: [issue('still broken')], say: 'Hm' });
  special.set(BRIEFS.web.test.answer, [broken(), broken(), broken()]);
  await reachDemo();
  expect(project().build).toMatchObject({ round: 3, issues: [issue('still broken')] });
});

test('an app that does not start goes back without a test', async () => {
  vi.mocked(outside.workshop.start).mockRejectedValueOnce(new AppDidNotStart('port in use'));
  await reachDemo();
  expect(saved).toContain('fix: app does not start');
  expect(timesAsked('test')).toBe(1);
});

test('asking for a change at the demo starts more work', async () => {
  const id = await reachDemo();
  special.set(BRIEFS.web.demoReply.answer, [{ reply: 'On it', tasks: [issue('add colours')] }]);
  factory.send(id, 'More colour');
  await expect(factory.approve(id, 1)).rejects.toThrow(NotNow);
  await vi.waitFor(() => expect(saved).toContain('feat: add colours'));
  await reach('demo');
});

test('the app goes to GitHub only after you approve it', async () => {
  const id = await reachDemo(REPO);
  expect(outside.history.push).not.toHaveBeenCalled();
  await factory.approve(id, 1);
  await vi.waitFor(() => expect(project().repo).toEqual({ ...REPO, pushed: true }));
  expect(outside.history.push).toHaveBeenCalledWith(project().folder, expect.objectContaining(REPO));
});

test('a repository can be added after the app is finished', async () => {
  const id = await reachDemo();
  await factory.approve(id, 1);
  await factory.connectRepo(id, REPO);
  await vi.waitFor(() => expect(project().repo?.pushed).toBe(true));
});

test('a failed push waits for you and can be tried again', async () => {
  vi.mocked(outside.history.push).mockRejectedValueOnce(new Trouble('No access.'));
  const id = await reachDemo(REPO);
  await factory.approve(id, 1);
  await vi.waitFor(() => expect(project().problem?.message).toBe('No access.'));
  factory.retry(id);
  await vi.waitFor(() => expect(project().repo?.pushed).toBe(true));
});

test('running out of energy pauses, then continues by itself', async () => {
  failures.pm = new OutOfEnergy(Date.now() / 1000 + 0.2);
  await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(project().problem).not.toBeNull());
  expect(project().workers.pm.status).toBe('stuck');
  await reach('meeting');
  expect(project().problem).toBeNull();
});

test('you see who stopped and why, even while a colleague still works', async () => {
  failures.cto = new Trouble('Too much at once.', 'memory');
  frozen = 'design';
  await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(project().workers.cto.stop?.reason).toBe('memory'));
  expect(project().problem).toBeNull();
  expect(project().workers.design.status).toBe('working');
});

test('a problem only you can solve is shown before a limit that ends by itself', async () => {
  failures.cto = new OutOfEnergy(Date.now() / 1000 + 3600, 'week');
  failures.design = new Trouble('Signed out.', 'account');
  const id = await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(project().problem).not.toBeNull());
  expect(project().problem).toEqual({ reason: 'account', message: 'Signed out.', retryAt: null, who: 'design' });
  expect(project().workers.cto.stop).toMatchObject({ reason: 'week' });
  factory.retry(id);
  await reach('meeting');
  expect(project().workers.cto.stop).toBeUndefined();
});

test('one failed worker does not lose the work of another', async () => {
  failures.cto = new Trouble('Try again.');
  const id = await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(project().problem?.message).toBe('Try again.'));
  expect(project().proposal?.screens).toEqual(['Home']);
  factory.retry(id);
  await reach('meeting');
  expect(timesAsked('design')).toBe(1);
});

test('unfinished work continues after a restart', async () => {
  frozen = 'pm';
  const id = await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(timesAsked('pm')).toBe(1));
  await factory.stop();

  frozen = null;
  factory = new Factory(home, home, outside);
  factory.start();
  await reach('meeting');
  expect(project()).toMatchObject({ id, problem: null });
  expect(timesAsked('research')).toBe(1);
});

test('estimates start as guesses, then come from finished jobs', async () => {
  frozen = 'research';
  const first = await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(paceOf('research')).toMatchObject({ name: 'research', isGuess: true }));
  expect(paceOf('pm')).toBeUndefined();
  await factory.delete(first);

  frozen = null;
  for (let i = 0; i < 5; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one project after another
    const id = await factory.create('web', 'An idea');
    // oxlint-disable-next-line no-await-in-loop
    await reach('meeting');
    expect(paceOf('research')).toBeUndefined();
    // oxlint-disable-next-line no-await-in-loop
    await factory.delete(id);
  }

  frozen = 'research';
  await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(paceOf('research')?.isGuess).toBe(false));
  expect(paceOf('research')!.before).toHaveLength(5);
  expect(Math.max(...paceOf('research')!.before)).toBeLessThan(2);
});

test('only two workers work at once', async () => {
  frozen = 'research';
  await Promise.all(['One', 'Two', 'Three'].map((idea) => factory.create('web', idea)));
  await vi.waitFor(() => expect(timesAsked('research')).toBe(2));
  const waiting = factory.snapshot().projects.filter((p) => p.workers.research.status === 'idle');
  expect(waiting).toHaveLength(1);
});

test('deleting a project stops its work', async () => {
  frozen = 'research';
  const id = await factory.create('web', 'An idea');
  await factory.delete(id);
  expect(factory.snapshot().projects).toEqual([]);
  expect(outside.workshop.remove).toHaveBeenCalledWith(id);
});

test('the GitHub account follows the repository unless you pick one', () => {
  const url = 'https://github.com/Bob/shop';
  expect(accountFor({ url, account: null }, ['ann', 'bob'])).toBe('bob');
  expect(accountFor({ url, account: 'ann' }, ['ann', 'bob'])).toBe('ann');
  expect(accountFor({ url: 'https://github.com/team/x', account: null }, ['ann', 'bob'])).toBe('ann');
  expect(accountFor({ url, account: null }, [])).toBeNull();
});

test('a game gets its own crew, rules and frozen time', async () => {
  const { game } = BRIEFS;
  const design = { play: ['Jump'], screens: ['Start'], look: ['Neon'], say: 'Fun' };
  planGame('Cave Run', design);
  const tasks = [{ title: 'first jump', details: 'D', owner: 'gamedev' }];
  special.set(game.splitWork.answer, [{ image: GODOT_IMAGE, tasks, say: 'Go' }]);
  special.set(game.test.answer, [{ issues: [], say: 'Fun' }]);
  special.set(game.review.answer, [{ issues: [], say: 'Clean' }]);

  const id = await factory.create('game', 'A cave runner');
  await reach('meeting');
  expect(project().proposal).toMatchObject({ play: ['Jump'], look: ['Neon'] });
  expect(guestsOf(project())).toEqual(['research', 'pm', 'cto', 'gamedesign', 'gamedev', 'art']);
  await factory.approve(id, 1);
  await reach('demo');
  expect(outside.openBrowser).toHaveBeenCalledWith(expect.any(String), { frozen: true });
  expect(jobs.map((job) => job.role)).not.toContain('front');
  expect(jobs[0]!.prompt).toContain('browser game');
  expect(jobs.at(-1)!.prompt).toContain('How Godot games work here');
  expect(project().build!.windowsGame).toBe('cave-run.exe');
  const scripts = vi.mocked(outside.workshop.run).mock.calls.map(([, script]) => script);
  expect(scripts).toEqual([makeWindowsGame('cave-run.exe')]);
  const split = jobs.findLast((job) => job.role === 'cto')!.prompt;
  expect(split).toContain('Never plan a step or a task for making, checking or serving it');
  expect(() => factory.windowsGameFile(id)).toThrow('no Windows game');
});

test('the Technical Artist makes 3D models, and only for Godot games', async () => {
  const { game } = BRIEFS;
  planGame('Fox Run', { play: ['Run'], screens: ['Start'], look: ['Warm'], say: 'Fun' });
  const tasks = [
    { title: 'first run', details: 'D', owner: 'gamedev' },
    { title: 'the fox', details: 'D', owner: 'art' },
  ];
  special.set(game.splitWork.answer, [{ image: GODOT_IMAGE, tasks, say: 'Go' }]);
  special.set(game.test.answer, [{ issues: [], say: 'Fun' }]);
  special.set(game.review.answer, [{ issues: [], say: 'Clean' }]);
  const report = { size: [1, 1, 1], triangles: 9, pieces: [], problems: [] };
  vi.mocked(outside.workshop.run).mockResolvedValue({ ok: true, output: JSON.stringify(report) });

  const canModel: RoleId[] = [];
  outside.runWorker = async (job) => {
    const make = job.kit?.model;
    if (make) {
      canModel.push(job.role);
      const { folder } = project();
      mkdirSync(join(folder!, 'models', 'pictures'), { recursive: true });
      for (const name of ['fox', 'draft']) writeFileSync(join(folder!, 'models', `${name}.json`), JSON.stringify(EXAMPLE));
      await Promise.all(['fox', 'draft'].map(make));
      // The artist threw the draft away again.
      writeFileSync(join(folder!, 'models', 'fox.glb'), '');
      expect(job.prompt).toContain('How you make 3D models here');
    }
    return fakeWorker(job);
  };
  const id = await factory.create('game', 'A fox who runs');
  await reach('meeting');
  await factory.approve(id, 1);
  await reach('demo');
  expect(canModel).toEqual(['art']);
  expect(project().build!.models!.map(({ name }) => name)).toEqual(['fox']);
  expect(factory.modelPicture(id, 'fox')).toContain('fox.jpg');
  expect(factory.modelPicture(id, '../../secret')).toBeNull();
});

/** A game with models to approve. With `answersOnly` the artist talks but changes nothing. */
async function reachArtRoom(names = ['fox', 'tree']) {
  const { game } = BRIEFS;
  planGame('Fox Run', { play: ['Run'], screens: ['Start'], look: ['Warm'], say: 'Fun' });
  const models = names.map((name) => ({ name, title: `The ${name}`, details: `A small ${name}` }));
  const tasks = [{ title: 'first run', details: 'D', owner: 'gamedev' }];
  special.set(game.splitWork.answer, [{ image: GODOT_IMAGE, tasks, models, say: 'Go' }]);
  special.set(game.test.answer, Array.from({ length: 3 }, () => ({ issues: [], say: 'Fun' })));
  special.set(game.review.answer, Array.from({ length: 3 }, () => ({ issues: [], say: 'Clean' })));
  const report = { size: [1, 1, 1], triangles: 9, pieces: [], problems: [] };
  vi.mocked(outside.workshop.run).mockResolvedValue({ ok: true, output: JSON.stringify(report) });
  const artist = { answersOnly: false, refused: '' };
  outside.runWorker = async (job) => {
    const wanted = /Make The \w+ as models\/(\w+)\.json/.exec(job.prompt)?.[1];
    if (wanted && !artist.answersOnly) {
      const folder = join(project().folder!, 'models');
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${wanted}.json`), JSON.stringify(EXAMPLE));
      writeFileSync(join(folder, `${wanted}.glb`), '');
      // Two versions must not get the same time.
      await sleep(5);
      await job.kit!.model!(wanted);
      artist.refused = (await job.kit!.model!('other')).text;
    }
    return fakeWorker(job);
  };
  const id = await factory.create('game', 'A fox who runs');
  await reach('meeting');
  await factory.approve(id, 1);
  await reach('art');
  return { id, artist };
}

const piece = (name: string) => project().build!.art!.find((one) => one.name === name)!;
const isShown = (name: string) =>
  vi.waitFor(() => expect(piece(name)).toMatchObject({ status: 'ready', making: false }));
const pictureTime = (name: string) => project().build!.models!.find((model) => model.name === name)!.pictureAt;
const approveShown = (id: string, name: string) => factory.approveArt(id, name, pictureTime(name));

test('you approve the first model before the others, and all of them before the game is built', async () => {
  const { id, artist } = await reachArtRoom();
  await isShown('fox');
  expect(piece('tree').status).toBe('waiting');
  expect(nextPiece(project().build!)).toBeNull();
  expect(artist.refused).toContain('Make only "fox"');
  expect(timesAsked('gamedev')).toBe(1); // Only their opinion on the stack.
  expect(piece('fox').chat).toEqual([{ who: 'art', text: 'Built' }]);

  approveShown(id, 'fox');
  await isShown('tree');
  expect(stageOf(project())).toBe('art');
  approveShown(id, 'tree');
  await reach('demo');
  expect(saved).toEqual(expect.arrayContaining(['feat: add the fox model', 'feat: add the tree model', 'feat: first run']));
});

test('the artist hears what you say about a model, with your pictures, and the builders do too', async () => {
  const { id } = await reachArtRoom(['fox']);
  await isShown('fox');
  const old = pictureTime('fox');
  const picture = await factory.addFile(id, 'Ref.png', Buffer.from('\x89PNG', 'latin1'));
  factory.sendAboutArt(id, 'fox', 'Bigger ears, like this', [picture]);
  expect(() => factory.approveArt(id, 'fox', old)).toThrow('still working');
  await vi.waitFor(() => expect(piece('fox').chat).toHaveLength(3));
  const asked = jobs.at(-1)!;
  expect(asked.role).toBe('art');
  expect(asked.prompt).toContain('you: Bigger ears, like this (you added given/ref.png)');
  expect(() => factory.approveArt(id, 'fox', old)).toThrow('just changed');
  expect(project().chat.map(({ text }) => text)).not.toContain('Bigger ears, like this');

  approveShown(id, 'fox');
  await reach('demo');
  expect(jobs.findLast(({ role }) => role === 'gamedev')!.prompt).toContain('Bigger ears, like this');
});

test('a question leaves an approved model approved, but a change is tested again', async () => {
  const { id, artist } = await reachArtRoom(['fox']);
  await isShown('fox');
  approveShown(id, 'fox');
  await reach('demo');
  const tests = timesAsked('test');

  artist.answersOnly = true;
  factory.sendAboutArt(id, 'fox', 'Which colours are these?');
  expect(stageOf(project())).toBe('art');
  await reach('demo');
  expect(timesAsked('test')).toBe(tests);

  artist.answersOnly = false;
  factory.sendAboutArt(id, 'fox', 'Make it blue');
  await vi.waitFor(() => expect(piece('fox').chat).toHaveLength(5));
  expect(stageOf(project())).toBe('art');
  approveShown(id, 'fox');
  await reach('demo');
  expect(timesAsked('test')).toBe(tests + 1);
});

test('a Godot game gets the Godot image, whatever else the plan mentions', async () => {
  const { game } = BRIEFS;
  planGame('Fox Run', { play: ['Run'], screens: ['Start'], look: ['Warm'], say: 'Fun' });
  special.set(game.buildPlan.answer, [
    { stack: [...STACK, { part: 'engine', choice: 'Godot 4.8', why: 'W' }], build: ['B'], say: 'P' },
  ]);
  const models = [{ name: 'fox', title: 'The fox', details: 'Small' }];
  special.set(game.splitWork.answer, [{ image: 'nginx:1.29', tasks: [], models, say: 'Go' }]);
  const id = await factory.create('game', 'A fox who runs');
  await reach('meeting');
  frozen = 'art';
  await factory.approve(id, 1);
  await reach('art');
  expect(project().build).toMatchObject({ image: GODOT_IMAGE, art: [{ name: 'fox' }] });
});

test('the team can finish the art without you', async () => {
  const { id } = await reachArtRoom(['fox', 'tree', 'rock']);
  await isShown('fox');
  factory.leaveArtToTeam(id);
  await reach('demo');
  expect(project().build!.art!.every(({ status }) => status === 'approved')).toBe(true);
  expect(() => factory.leaveArtToTeam(id)).toThrow('no art to finish');
  expect(() => factory.sendAboutArt(id, 'ghost', 'Hi')).toThrow('isn’t in the art room');
});

test('a model that was never made stops the work with a reason', async () => {
  const { id, artist } = await reachArtRoom(['fox']);
  await isShown('fox');
  artist.answersOnly = true;
  project().build!.models = [];
  factory.sendAboutArt(id, 'fox', 'Again please');
  await vi.waitFor(() => expect(project().problem?.message).toContain('didn’t get a model'));
  expect(piece('fox').making).toBe(false);
});

const plannedSound = (name: string, kind: string) => ({ name, title: `The ${name}`, details: 'Loud', kind });

/** A game with sounds to approve. With `models`, the artist never finishes them. `content` is what each file holds. */
async function reachSoundRoom(models: string[] = []) {
  const { game } = BRIEFS;
  planGame('Fox Run', { play: ['Run'], screens: ['Start'], look: ['Warm'], say: 'Fun' });
  special.set(game.splitWork.answer, [
    {
      image: GODOT_IMAGE,
      tasks: [{ title: 'first run', details: 'D', owner: 'gamedev' }],
      models: models.map((name) => ({ name, title: `The ${name}`, details: 'Small' })),
      sounds: [plannedSound('hit', 'effect'), plannedSound('step', 'effect'), plannedSound('theme', 'music')],
      say: 'Go',
    },
  ]);
  special.set(game.test.answer, Array.from({ length: 3 }, () => ({ issues: [], say: 'Fun' })));
  special.set(game.review.answer, Array.from({ length: 3 }, () => ({ issues: [], say: 'Clean' })));
  const content: Record<string, string> = { 'hit-1.wav': 'a', 'hit-2.wav': 'b', 'step.wav': 'c', 'theme-calm.ogg': 'd' };
  const madeBy: Record<string, string[]> = { effects: ['hit-1.wav', 'hit-2.wav', 'step.wav'], music: ['theme-calm.ogg'] };
  vi.mocked(outside.workshop.run).mockImplementation(async ({ folder }, script) => {
    const files = madeBy[script.replace('make-sounds ', '')] ?? [];
    for (const file of files) writeFileSync(join(folder, 'sounds', file), content[file]!);
    const numbers = { seconds: 1, loudness: -12, peakAt: 0, deep: 0, middle: 1, bright: 0, problems: [] };
    return { ok: true, output: JSON.stringify(files.map((file) => ({ ...numbers, name: file, of: file.split(/[-.]/)[0], file }))) };
  });
  const refused: string[] = [];
  outside.runWorker = async (job) => {
    if (job.kit?.sounds && job.role === 'sound') {
      mkdirSync(join(job.kit.folder, 'sounds'), { recursive: true });
      const script = job.prompt.includes('all in sounds/music.py') ? 'music' : 'effects';
      writeFileSync(join(job.kit.folder, 'sounds', `${script}.py`), '');
      // Two versions must not get the same time.
      await sleep(5);
      await job.kit.sounds(script);
      refused.push((await job.kit.sounds('other')).text);
      special.set(BRIEFS.game.sounds.answer, [
        { answers: ['hit', 'step', 'theme'].map((name) => ({ name, say: `About ${name}` })) },
      ]);
    }
    return fakeWorker(job);
  };
  const id = await factory.create('game', 'A fox who runs');
  await reach('meeting');
  if (models.length > 0) frozen = 'art';
  await factory.approve(id, 1);
  await reach('art');
  return { id, content, refused };
}

const soundOf = (name: string) => project().build!.sounds!.find((one) => one.name === name)!;
const heard = (...names: string[]) => names.map((name) => ({ name, madeAt: soundOf(name).madeAt! }));
const allMade = () => vi.waitFor(() => expect(project().build!.sounds!.every(isReadyForYou)).toBe(true));

test('you approve every sound before the game is built', async () => {
  const { id, refused } = await reachSoundRoom();
  await allMade();
  // One job for all effects, and one for the music.
  expect(timesAsked('sound')).toBe(2);
  expect(refused[0]).toContain('Work only on "effects"');
  expect(soundOf('hit')).toMatchObject({ files: ['hit-1.wav', 'hit-2.wav'], chat: [{ who: 'sound', text: 'About hit' }] });
  expect(factory.soundFile(id, 'hit', 1)).toContain('hit-2.wav');
  expect(factory.soundFile(id, 'hit', 2)).toBeNull();

  factory.approveMade(id, 'sounds', heard('hit', 'step'));
  expect(stageOf(project())).toBe('art');
  factory.approveMade(id, 'sounds', heard('theme'));
  await reach('demo');
  expect(saved).toEqual(expect.arrayContaining(['feat: add the effects', 'feat: add the music']));
  expect(jobs.findLast(({ role }) => role === 'gamedev')!.prompt).toContain('sounds/hit-1.wav, sounds/hit-2.wav');
});

test('a change to one sound leaves the others approved', async () => {
  const { id, content } = await reachSoundRoom();
  await allMade();
  const old = heard('hit');
  factory.approveMade(id, 'sounds', heard('step'));
  content['hit-1.wav'] = 'heavier';
  factory.sendAbout(id, 'sounds', 'hit', 'Make it heavier');
  expect(() => factory.approveMade(id, 'sounds', old)).toThrow('still working');
  await vi.waitFor(() => expect(soundOf('hit').chat).toHaveLength(3));
  const asked = jobs.at(-1)!;
  expect(asked.prompt).toContain('you: Make it heavier');
  expect(asked.prompt).not.toContain('- step (The step, already made)');
  expect(soundOf('step').status).toBe('approved');
  expect(() => factory.approveMade(id, 'sounds', old)).toThrow('just changed');

  // Whatever changes without being asked for comes back to you.
  content['step.wav'] = 'different';
  factory.sendAbout(id, 'sounds', 'hit', 'Shorter');
  await vi.waitFor(() => expect(soundOf('hit').chat).toHaveLength(5));
  expect(soundOf('step').status).toBe('ready');
});

test('a question about an approved sound changes nothing', async () => {
  const { id, content } = await reachSoundRoom();
  await allMade();
  factory.approveMade(id, 'sounds', heard('hit', 'step', 'theme'));
  await reach('demo');
  const tests = timesAsked('test');
  factory.sendAbout(id, 'sounds', 'hit', 'What is it made of?');
  await reach('demo');
  expect(timesAsked('test')).toBe(tests);

  content['hit-1.wav'] = 'new';
  factory.sendAbout(id, 'sounds', 'hit', 'Softer');
  await vi.waitFor(() => expect(isReadyForYou(soundOf('hit'))).toBe(true));
  factory.approveMade(id, 'sounds', heard('hit'));
  await reach('demo');
  expect(timesAsked('test')).toBe(tests + 1);
});

test('the Sound Designer answers you while the artist is still busy', async () => {
  const { id } = await reachSoundRoom(['fox']);
  await allMade();
  expect(project().build!.art![0]!.making).toBe(true);
  factory.sendAbout(id, 'sounds', 'hit', 'Louder');
  await vi.waitFor(() => expect(soundOf('hit').chat).toHaveLength(3));
  expect(project().build!.art![0]!.making).toBe(true);
  factory.leaveSoundsToTeam(id);
  expect(project().build!.sounds!.every(({ status }) => status === 'approved')).toBe(true);
  expect(stageOf(project())).toBe('art');
  expect(() => factory.leaveSoundsToTeam(id)).toThrow('no sounds to finish');
});

test('the Sound Designer hears about a missing sound while still working', async () => {
  const { id } = await reachSoundRoom();
  await allMade();
  const usualRun = vi.mocked(outside.workshop.run).getMockImplementation()!;
  const told: string[] = [];
  outside.runWorker = async (job) => {
    if (job.role === 'sound') {
      soundOf('hit').files = [];
      vi.mocked(outside.workshop.run).mockResolvedValueOnce({ ok: true, output: '[]' });
      told.push((await job.kit!.sounds!('effects')).text);
      vi.mocked(outside.workshop.run).mockImplementation(usualRun);
      told.push((await job.kit!.sounds!('effects')).text);
    }
    return fakeWorker(job);
  };
  special.set(BRIEFS.game.sounds.answer, [{ answers: [] }]);
  factory.sendAbout(id, 'sounds', 'hit', 'Again');
  await vi.waitFor(() => expect(told).toHaveLength(2));
  expect(told[0]).toContain('Still missing: hit');
  expect(told[1]).not.toContain('Still missing');
  await vi.waitFor(() => expect(isReadyForYou(soundOf('hit')) || soundOf('hit').status === 'approved').toBe(true));
});

test('a sound that was never made stops the work with a reason', async () => {
  const { id } = await reachSoundRoom();
  await allMade();
  outside.runWorker = async (job) => {
    soundOf('hit').files = [];
    return fakeWorker(job);
  };
  special.set(BRIEFS.game.sounds.answer, [{ answers: [] }]);
  factory.sendAbout(id, 'sounds', 'hit', 'Again');
  await vi.waitFor(() => expect(project().problem?.message).toContain('didn’t get “The hit” done'));
  expect(soundOf('hit').making).toBe(false);
});

/** A game with two screens to approve. `shown` is what the browser sees of each, or null if one doesn't open. */
async function reachScreens(shown: Record<string, string | null> = { start: 'a', hud: 'b' }) {
  const { game } = BRIEFS;
  planGame('Fox Run', { play: ['Run'], screens: ['Start'], look: ['Warm'], say: 'Fun' });
  const screens = ['start', 'hud'].map((name) => ({ name, title: `The ${name}`, details: 'Clear' }));
  const tasks = [
    { title: 'first run', details: 'D', owner: 'gamedev' },
    { title: 'bigger letters', details: 'D', owner: 'design' },
  ];
  special.set(game.splitWork.answer, [{ image: GODOT_IMAGE, tasks, screens, say: 'Go' }]);
  special.set(game.test.answer, [{ issues: [], say: 'Fun' }]);
  special.set(game.review.answer, [{ issues: [], say: 'Clean' }]);
  special.set(
    game.screens.answer,
    Array.from({ length: 5 }, () => ({ answers: [{ name: 'start', say: 'A logo' }, { name: 'hud', say: 'Two bars' }] })),
  );
  outside.openBrowser = vi.fn(async () => ({
    visit: async ({ path }: { path?: string }) => {
      const screen = shown[path?.split('=')[1] ?? ''] ?? null;
      return { text: '', read: screen === null ? 'false' : 'true', errors: [], pictures: [Buffer.from(screen ?? '')] };
    },
    close: async () => {},
  }));
  outside.runWorker = async (job) => {
    if (job.role === 'design') {
      mkdirSync(join(job.kit!.folder, 'ui'), { recursive: true });
      for (const [name, text] of Object.entries(shown)) writeFileSync(join(job.kit!.folder, 'ui', `${name}.tscn`), String(text));
    }
    return fakeWorker(job);
  };
  const id = await factory.create('game', 'A fox who runs');
  await reach('meeting');
  await factory.approve(id, 1);
  await reach('art');
  return { id, shown };
}

const screenOf = (name: string) => project().build!.screens!.find((one) => one.name === name)!;
const seen = (...names: string[]) => names.map((name) => ({ name, madeAt: screenOf(name).madeAt! }));
const allShown = () => vi.waitFor(() => expect(project().build!.screens!.every(isReadyForYou)).toBe(true));

test('you approve the screens, and the game gets exactly those', async () => {
  const { id, shown } = await reachScreens();
  await allShown();
  expect(timesAsked('design')).toBe(1);
  expect(screenOf('hud').chat).toEqual([{ who: 'design', text: 'Two bars' }]);
  const { folder } = project();
  expect(readFileSync(factory.screenPicture(id, 'start')!, 'utf8')).toBe('a');
  expect(await factory.openScreen(id, 'hud')).toBe('http://127.0.0.1:1/?screen=hud');
  expect(outside.workshop.open).toHaveBeenCalledWith(expect.objectContaining({ id: `${id}-screens`, folder: join(folder!, 'screens') }));

  // Only the screen that looks different needs another look.
  factory.approveMade(id, 'screens', seen('hud'));
  shown.start = 'bigger';
  factory.sendAbout(id, 'screens', 'start', 'Bigger logo');
  await vi.waitFor(() => expect(screenOf('start').chat).toHaveLength(3));
  expect(screenOf('hud').status).toBe('approved');
  expect(readFileSync(join(folder!, 'ui', 'start.tscn'), 'utf8')).toBe('bigger');
  factory.approveMade(id, 'screens', seen('start'));

  // Later changes to the screens come back to the art room.
  await vi.waitFor(() => expect(timesAsked('gamedev')).toBe(2));
  shown.hud = 'larger letters';
  await vi.waitFor(() => expect(screenOf('hud').status).toBe('ready'));
  expect(stageOf(project())).toBe('art');
  expect(screenOf('start').status).toBe('approved');
  expect(jobs.findLast(({ role }) => role === 'gamedev')!.prompt).toContain('ui/start.tscn (The start, approved)');
  factory.approveMade(id, 'screens', seen('hud'));
  await reach('demo');
});

test('a screen that does not open stops the work with a reason', async () => {
  await reachScreens({ start: 'a', hud: null });
  await vi.waitFor(() => expect(project().problem).toMatchObject({ who: 'design' }));
  expect(project().problem!.message).toContain('the screen “The hud” to open');
  expect(screenOf('hud').making).toBe(false);
});

test('a change that breaks another screen is noticed', async () => {
  const { id, shown } = await reachScreens();
  await allShown();
  shown.hud = null;
  factory.sendAbout(id, 'screens', 'start', 'Other letters');
  await vi.waitFor(() => expect(project().problem).not.toBeNull());
  expect(project().problem!.message).toContain('“The hud”');
});

test('settings apply at once and are remembered', async () => {
  const { settings } = factory.snapshot();
  const workspace = join(home, '文档', 'My projects');
  const effort = { ...settings.effort, research: 'high' } as const;
  await factory.changeSettings({ ...settings, workspace, workersAtOnce: 1, effort });

  frozen = 'cto';
  await factory.create('web', 'An idea');
  await vi.waitFor(() => expect(timesAsked('cto')).toBe(1));
  expect(jobs[0]).toMatchObject({ role: 'research', effort: 'high' });
  expect(timesAsked('design')).toBe(0);
  await factory.changeSettings({ ...settings, workspace, workersAtOnce: 2, effort });
  await vi.waitFor(() => expect(timesAsked('design')).toBe(1));

  await factory.stop();
  frozen = null;
  factory = new Factory(home, home, outside);
  expect(factory.snapshot().settings).toEqual({ workspace, workersAtOnce: 2, samples: true, effort });
  factory.start();
  await reach('meeting');
  await factory.approve(project().id, 1);
  expect(project().folder).toBe(join(workspace, 'barber-book'));
});

test('a projects folder that cannot be used is refused', async () => {
  const { settings } = factory.snapshot();
  const use = (workspace: string) => factory.changeSettings({ ...settings, workspace });
  await expect(use('just-a-name')).rejects.toThrow('full path');
  writeFileSync(join(home, 'file.txt'), '');
  await expect(use(join(home, 'file.txt'))).rejects.toThrow('can’t save');
  expect(factory.snapshot().settings).toEqual(settings);
});
