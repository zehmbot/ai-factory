import type { AppBrowser, Sight, Visit } from './browser.ts';

type Setup = {
  start: () => Promise<string>;
  openBrowser: (address: string) => Promise<AppBrowser>;
  /** Receives a picture good enough to represent the project. */
  onCover: (picture: Buffer) => void;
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
    const sight = await this.#browser.visit(visit);
    if (cover) this.#setup.onCover(sight.pictures.at(-1)!);
    return sight;
  }

  async close() {
    await this.#browser?.close();
    this.#browser = null;
  }
}
