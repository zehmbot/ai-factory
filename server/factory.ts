/** Moves each project from idea to approved spec, and keeps it safe across restarts. */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { BUILD_PLAN, REPLY, RESEARCH, SCREENS, SPEC, writePrompt, type Brief } from './briefs.ts';
import { Desks } from './desks.ts';
import {
  hasUnread,
  stageOf,
  type Energy,
  type Project,
  type RoleId,
  type Snapshot,
  type Worker,
} from './project.ts';
import { OutOfEnergy, runWorker, WorkerFailed, type RunWorker } from './worker.ts';

const WORKERS_AT_ONCE = 2;
const MAX_LOG = 40;
const RETRY_WITHOUT_RESET_TIME_S = 15 * 60;

/** The request doesn't fit the project's current state. The message is shown to the user. */
export class NotNow extends Error {}
export class NoSuchProject extends Error {}

type Step = (p: Project, signal: AbortSignal) => Promise<void>;
type Run = { controller: AbortController; done: Promise<void> };

export class Factory {
  readonly #home: string;
  readonly #runWorker: RunWorker;
  readonly #db: DatabaseSync;
  readonly #projects = new Map<string, Project>();
  readonly #runs = new Map<string, Run>();
  readonly #timers = new Map<string, NodeJS.Timeout>();
  readonly #desks = new Desks(WORKERS_AT_ONCE);
  #energy: Energy | null = null;
  #change = Promise.withResolvers<void>();

  constructor(home: string, run: RunWorker = runWorker) {
    mkdirSync(home, { recursive: true });
    this.#home = home;
    this.#runWorker = run;
    this.#db = new DatabaseSync(join(home, 'factory.db'));
    this.#db.exec('create table if not exists project (id text primary key, data text not null)');
    for (const { data } of this.#db.prepare('select data from project').all()) {
      const p = JSON.parse(String(data)) as Project;
      this.#projects.set(p.id, p);
    }
  }

  // What the interface sees

  snapshot(): Snapshot {
    const projects = [...this.#projects.values()].toSorted((a, b) => b.created - a.created);
    return { projects, energy: this.#energy };
  }

  /** Settles the next time anything in the snapshot changes. */
  nextChange() {
    return this.#change.promise;
  }

  // What the user can do

  /** Pick up whatever was unfinished when the factory last closed. */
  start() {
    for (const p of this.#projects.values()) {
      if (!p.problem) this.#wake(p);
      else if (p.problem.retryAt) this.#retryAt(p, p.problem.retryAt);
    }
  }

  async stop() {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    for (const { controller } of this.#runs.values()) controller.abort();
    await Promise.all([...this.#runs.values()].map((run) => run.done));
    this.#db.close();
  }

  create(idea: string) {
    const p = newProject(idea);
    this.#projects.set(p.id, p);
    this.#save(p);
    this.#wake(p);
    return p.id;
  }

  send(id: string, text: string) {
    const p = this.#find(id);
    if (p.approved) throw new NotNow('This spec is approved. Choose “Change the spec” first.');
    p.chat.push({ who: 'you', text });
    this.#save(p);
    if (!p.problem) this.#wake(p);
  }

  approve(id: string, version: number) {
    const p = this.#find(id);
    if (stageOf(p) !== 'meeting' || hasUnread(p)) {
      throw new NotNow('The team is still working on the spec.');
    }
    if (version !== p.version) {
      throw new NotNow('The spec just changed. Have another look before you approve it.');
    }
    p.folder ??= this.#newFolder(p.name);
    mkdirSync(p.folder, { recursive: true });
    writeFileSync(join(p.folder, 'SPEC.md'), specFile(p));
    p.approved = true;
    this.#save(p);
  }

  reopen(id: string) {
    const p = this.#find(id);
    p.approved = false;
    this.#save(p);
  }

  retry(id: string) {
    const p = this.#find(id);
    if (!p.problem) return;
    clearTimeout(this.#timers.get(id));
    p.problem = null;
    this.#save(p);
    this.#wake(p);
  }

  /** Forget the project. Files already saved in its folder stay on the PC. */
  async delete(id: string) {
    this.#find(id);
    this.#projects.delete(id);
    clearTimeout(this.#timers.get(id));
    const run = this.#runs.get(id);
    run?.controller.abort();
    await run?.done;
    this.#db.prepare('delete from project where id = ?').run(id);
    this.#announce();
  }

  // How work moves along

  #wake(p: Project) {
    if (this.#runs.has(p.id)) return;
    const controller = new AbortController();
    const done = this.#advance(p, controller.signal).finally(() => this.#runs.delete(p.id));
    this.#runs.set(p.id, { controller, done });
  }

  async #advance(p: Project, signal: AbortSignal) {
    for (let steps = this.#nextSteps(p); steps.length > 0; steps = this.#nextSteps(p)) {
      // oxlint-disable-next-line no-await-in-loop -- each round needs the previous round's answers
      const results = await Promise.allSettled(steps.map((step) => step(p, signal)));
      if (signal.aborted) return;
      const failure = results.find((r) => r.status === 'rejected');
      if (failure) return this.#pause(p, failure.reason);
    }
  }

  #nextSteps(p: Project): Step[] {
    switch (stageOf(p)) {
      case 'research':
        return [this.#research];
      case 'spec':
        return [this.#writeSpec];
      case 'plan':
        return [
          ...(p.proposal?.build.length ? [] : [this.#planBuild]),
          ...(p.proposal?.screens.length ? [] : [this.#sketchScreens]),
        ];
      case 'meeting':
        return hasUnread(p) ? [this.#reply] : [];
      case 'approved':
        return [];
    }
  }

  readonly #research: Step = async (p, signal) => {
    const answer = await this.#work(p, 'research', 'Looking into your idea', RESEARCH, signal);
    p.name = answer.name;
    p.findings = answer.findings;
    this.#finish(p, 'research', answer.say, 'Shared the research');
  };

  readonly #writeSpec: Step = async (p, signal) => {
    const { say, ...spec } = await this.#work(p, 'pm', 'Writing the spec', SPEC, signal);
    p.proposal = { ...spec, screens: [], build: [] };
    p.version = 1;
    this.#finish(p, 'pm', say, 'Finished the spec');
  };

  readonly #planBuild: Step = async (p, signal) => {
    const answer = await this.#work(p, 'cto', 'Planning how to build it', BUILD_PLAN, signal);
    p.proposal!.build = answer.build;
    this.#finish(p, 'cto', answer.say, 'Finished the build plan');
  };

  readonly #sketchScreens: Step = async (p, signal) => {
    const answer = await this.#work(p, 'design', 'Sketching the screens', SCREENS, signal);
    p.proposal!.screens = answer.screens;
    this.#finish(p, 'design', answer.say, 'Finished the screens');
  };

  readonly #reply: Step = async (p, signal) => {
    const read = p.chat.length;
    const answer = await this.#work(p, 'pm', 'Answering you', REPLY, signal);
    if (answer.proposal && !isDeepStrictEqual(answer.proposal, p.proposal)) {
      p.proposal = answer.proposal;
      p.version++;
    }
    p.answered = read;
    this.#finish(p, 'pm', answer.reply, 'Answered you');
  };

  async #work<Answer>(
    p: Project,
    role: RoleId,
    doing: string,
    { task, answer }: Brief<Answer>,
    signal: AbortSignal,
  ) {
    const show = (status: Worker['status'], text: string) => {
      setWorker(p, role, status, text);
      this.#save(p);
    };
    const work = async () => {
      signal.throwIfAborted();
      show('working', doing);
      try {
        return await this.#runWorker({
          role,
          prompt: writePrompt(p, task),
          answer,
          cwd: this.#home,
          signal,
          onActivity: (text) => show('working', text),
          onEnergy: (energy) => {
            this.#energy = energy;
            this.#announce();
          },
        });
      } catch (error) {
        if (!signal.aborted) show('stuck', messageOf(error));
        throw error;
      }
    };
    return this.#desks.use(work, () => show('idle', 'Waiting for a colleague to finish'));
  }

  #finish(p: Project, role: RoleId, say: string, done: string) {
    setWorker(p, role, 'done', done);
    p.chat.push({ who: role, text: say });
    this.#save(p);
  }

  #pause(p: Project, error: unknown) {
    const outOfEnergy = error instanceof OutOfEnergy;
    const retryAt = outOfEnergy
      ? (error.resetsAt ?? Date.now() / 1000 + RETRY_WITHOUT_RESET_TIME_S)
      : null;
    p.problem = { message: messageOf(error), retryAt };
    if (retryAt) this.#retryAt(p, retryAt);
    this.#save(p);
  }

  #retryAt(p: Project, seconds: number) {
    const delay = Math.max(0, seconds * 1000 - Date.now());
    this.#timers.set(p.id, setTimeout(() => this.retry(p.id), delay));
  }

  // Keeping and sharing state

  #find(id: string) {
    const p = this.#projects.get(id);
    if (!p) throw new NoSuchProject('That project no longer exists.');
    return p;
  }

  #save(p: Project) {
    if (!this.#projects.has(p.id)) return;
    this.#db
      .prepare('insert or replace into project values (?, ?)')
      .run(p.id, JSON.stringify(p));
    this.#announce();
  }

  #announce() {
    this.#change.resolve();
    this.#change = Promise.withResolvers();
  }

  #newFolder(name: string) {
    const slug = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '') || 'project';
    let folder = join(this.#home, slug);
    for (let n = 2; existsSync(folder); n++) folder = join(this.#home, `${slug}-${n}`);
    return folder;
  }
}

const newWorker = (): Worker => ({ status: 'idle', doing: '', log: [] });

function newProject(idea: string): Project {
  return {
    id: randomUUID(),
    created: Date.now(),
    name: workingTitle(idea),
    idea,
    findings: [],
    proposal: null,
    version: 0,
    approved: false,
    folder: null,
    chat: [],
    answered: 0,
    workers: { research: newWorker(), pm: newWorker(), cto: newWorker(), design: newWorker() },
    problem: null,
  };
}

/** Shown until the Trend Researcher names the project. */
function workingTitle(idea: string) {
  const [sentence = ''] = idea.trim().split(/[.!?\n]/);
  if (sentence.length <= 40) return sentence || 'New project';
  return `${sentence.slice(0, 40).replace(/\s+\S*$/, '')}…`;
}

function setWorker(p: Project, role: RoleId, status: Worker['status'], text: string) {
  const { log } = p.workers[role];
  const newLog = log.at(-1) === text ? log : [...log, text].slice(-MAX_LOG);
  p.workers[role] = { status, doing: text, log: newLog };
}

const messageOf = (error: unknown) =>
  error instanceof WorkerFailed ? error.message : `Something broke in the factory. (${error})`;

function specFile({ name, idea, proposal, findings }: Project) {
  const { summary, features, leftOut, screens, build } = proposal!;
  const sections = Object.entries({
    'What it does': features,
    'Not in the first version': leftOut,
    Screens: screens,
    'How it gets built': build,
    Research: findings,
  }).map(([title, items]) => `## ${title}\n\n${items.map((item) => `- ${item}`).join('\n')}`);
  return `${[`# ${name}`, summary, ...sections, `## Original idea\n\n${idea}`].join('\n\n')}\n`;
}
