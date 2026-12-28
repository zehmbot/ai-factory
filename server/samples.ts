/** The sample picture: one small scene in the chosen art style, made beside the meeting. */

import { existsSync, writeFileSync } from 'node:fs';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Brief } from './briefs.ts';
import type { Outside } from './factory.ts';
import { GIVEN } from './given-files.ts';
import { GODOT_IMAGE, GODOT_RULES, usesGodot } from './godot.ts';
import type { Kit } from './kit.ts';
import { LiveApp } from './live-app.ts';
import { lookAtModel, makeModel, MODEL_GUIDE } from './models.ts';
import type { Project } from './project.ts';
import { setWorker } from './records.ts';
import { Trouble } from './trouble.ts';

/** The folder of the sample, next to the user's files. */
export const SAMPLE = 'sample';
export const SAMPLE_PICTURE = join(SAMPLE, 'picture.jpg');
/** Runs the simple page of a 2D sample. */
const PAGE_IMAGE = 'node:24-slim';

const TASK = `Make one sample picture for the meeting, so the person can judge the art style before the
game is built. Build one small, still scene as the game would really show it, with the same camera: the
player's character, one or two things they meet, and a piece of the world around them.
- It is only about how it looks. No rules, menus, sound, tests or README. No words, numbers, bars or icons
  either, because the picture later lies behind the real screens.
- Follow the style and look in the proposal exactly. If the person gave files, use them as they asked.
- Use the engine from the proposed stack. For Godot, begin with "godot-game new". For anything else, make
  one page, and a start.sh that serves it on 0.0.0.0 and the port in $PORT with a few lines of Node.js
  and no packages. The page sets window.game = { state: () => ({ screen: 'sample' }) } once it is drawn.
- Look at it with try_app. Time stands still between your calls, so use "wait" to let a 3D scene appear.
  Improve what looks weak, two or three times at most. This is a quick sample, not the game.
- Set "cover" on the call that shows the final picture. Without it, nobody sees your work.
- If this folder already has a sample, picture.jpg is what the person saw. Change it as they asked in the
  conversation instead of starting over.`;

const LIMITS = { minutes: 12, turns: 45 };

const briefFor = (isGodot: boolean): Brief<{ say: string }> => ({
  name: 'sample',
  task: [TASK, ...(isGodot ? [GODOT_RULES, MODEL_GUIDE] : [])].join('\n\n'),
  answer: z.object({ say: z.string().describe('What the picture shows, in one friendly sentence') }),
  limits: LIMITS,
});

type Needs = {
  outside: Outside;
  /** Where a project's files wait before it has a folder. */
  homeOf: (p: Project) => string;
  work: (p: Project, brief: Brief<{ say: string }>, signal: AbortSignal, kit: Kit) => Promise<{ say: string }>;
  finish: (p: Project, say: string) => void;
  save: (p: Project) => void;
};

export class Samples {
  readonly #needs: Needs;
  readonly #runs = new Map<string, { controller: AbortController; done: Promise<void> }>();

  constructor(needs: Needs) {
    this.#needs = needs;
  }

  /** Makes a sample, or makes it again. The last picture stays until the new one is ready. */
  async start(p: Project) {
    await this.stop(p);
    if (this.#runs.has(p.id)) return;
    const controller = new AbortController();
    p.sample = { status: 'working', pictureAt: p.sample?.pictureAt ?? null };
    this.#needs.save(p);
    const done = this.#run(p, controller.signal);
    this.#runs.set(p.id, { controller, done });
  }

  /** Stops the work and keeps the last finished picture, if there is one. */
  async stop(p: Project) {
    const run = this.#runs.get(p.id);
    if (!run) return;
    run.controller.abort();
    await run.done;
  }

  async stopAll() {
    for (const { controller } of this.#runs.values()) controller.abort();
    await Promise.all([...this.#runs.values()].map(({ done }) => done));
  }

  async #run(p: Project, signal: AbortSignal) {
    const { finish, save } = this.#needs;
    const before = p.sample!.pictureAt;
    try {
      const say = await this.#make(p, signal);
      p.sample = { status: 'ready', pictureAt: Date.now() };
      finish(p, say);
    } catch (error) {
      if (signal.aborted) {
        p.sample = before ? { status: 'ready', pictureAt: before } : null;
        setWorker(p, 'art', 'idle', '');
      } else {
        const problem = error instanceof Trouble ? error.message : `Something broke in the factory. (${error})`;
        p.sample = { status: 'failed', pictureAt: before, problem };
        setWorker(p, 'art', 'done', 'Couldn’t finish the sample picture');
      }
      save(p);
    } finally {
      this.#runs.delete(p.id);
    }
  }

  async #make(p: Project, signal: AbortSignal) {
    const { outside, homeOf, work, save } = this.#needs;
    const { workshop } = outside;
    const home = homeOf(p);
    const folder = join(home, SAMPLE);
    await mkdir(folder, { recursive: true });
    // Keeps Godot from adding the sample to the game later on.
    await writeFile(join(folder, '.gdignore'), '');
    if (existsSync(join(home, GIVEN))) await cp(join(home, GIVEN), join(folder, GIVEN), { recursive: true });

    const isGodot = usesGodot(p.proposal!);
    const place = { id: `${p.id}-${SAMPLE}`, folder, image: isGodot ? GODOT_IMAGE : PAGE_IMAGE };
    setWorker(p, 'art', 'working', 'Getting the paint ready');
    save(p);
    await workshop.prepare(place.image);
    signal.throwIfAborted();

    let hasPicture = false;
    const app = new LiveApp({
      start: () => workshop.start(place),
      openBrowser: (address) => outside.openBrowser(address, { frozen: true }),
      onCover: (picture) => {
        writeFileSync(join(home, SAMPLE_PICTURE), picture);
        hasPicture = true;
      },
    });
    const run: NonNullable<Kit['run']> = (script) => workshop.run(place, script, signal);
    const given = p.files.filter(({ kind }) => kind === 'model').map(({ name }) => name);
    const kit: Kit = { folder, canEdit: true, run, app };
    if (isGodot) kit.model = (name) => makeModel(folder, name, run);
    if (isGodot && given.length > 0) kit.look = (name) => lookAtModel(folder, given, name, run);
    try {
      const { say } = await work(p, briefFor(isGodot), signal, kit);
      if (!hasPicture) await app.visit({ path: '/', actions: [{ do: 'wait', ms: 2000 }], cover: true });
      return say;
    } finally {
      await app.close();
      await workshop.remove(place.id);
    }
  }
}
