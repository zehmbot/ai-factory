import { setTimeout as sleep } from 'node:timers/promises';
import type { AppBrowser, Sight, Visit } from './browser.ts';
import { AppDidNotStart } from './workshop.ts';

/** Even long visits to a game take less than this. An app that is stuck would use up the worker's whole time. */
const VISIT_LIMIT_MS = 5 * 60 * 1000;

type Setup = {
  start: () => Promise<string>;
  openBrowser: (address: string) => Promise<AppBrowser>;
  /** Receives a picture good enough to represent the project. */
  onCover: (picture: Buffer) => void;
  visitLimitMs?: number;
};

/** The project's app in a browser. It starts when someone first looks, or after a change. */
export class LiveApp {
  readonly #setup: Setup;
  #browser: AppBrowser | null = null;

  constructor(setup: Setup) {
    this.#setup = setup;
  }

  async visit({ restart, cover, ...visit }: Visit & { restart?: boolean; cover?: boolean }): Promise<Sight> {
    if (restart) await this.close();
    this.#browser ??= await this.#setup.openBrowser(await this.#setup.start());
    const sight = await this.#visitInTime(this.#browser, visit);
    if (cover) this.#setup.onCover(sight.pictures.at(-1)!);
    return sight;
  }

  async #visitInTime(browser: AppBrowser, visit: Visit) {
    const giveUp = new AbortController();
    const tooLate = sleep(this.#setup.visitLimitMs ?? VISIT_LIMIT_MS, 'too late' as const, { signal: giveUp.signal });
    try {
      const sight = await Promise.race([browser.visit(visit), tooLate]);
      if (sight !== 'too late') return sight;
    } finally {
      giveUp.abort();
    }
    // The page may be stuck for good, so the next visit gets a new one.
    await this.close();
    throw new AppDidNotStart('The app stopped answering, so I closed it. Look for a loop that never ends, or do less in one visit.');
  }

  async close() {
    await this.#browser?.close();
    this.#browser = null;
  }
}
