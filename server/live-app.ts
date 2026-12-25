import type { AppBrowser, Sight, Visit } from './browser.ts';

/** The project's app in a browser. It starts when someone first looks, or after a change. */
export class LiveApp {
  readonly #start: () => Promise<string>;
  readonly #openBrowser: (address: string) => Promise<AppBrowser>;
  #browser: AppBrowser | null = null;

  constructor(start: () => Promise<string>, openBrowser: (address: string) => Promise<AppBrowser>) {
    this.#start = start;
    this.#openBrowser = openBrowser;
  }

  async visit({ restart, ...visit }: Visit & { restart?: boolean }): Promise<Sight> {
    if (restart) await this.close();
    this.#browser ??= await this.#openBrowser(await this.#start());
    return this.#browser.visit(visit);
  }

  async close() {
    await this.#browser?.close();
    this.#browser = null;
  }
}
