/** A real browser the workers use to try what they built. */

import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser, type Page } from 'playwright-core';
import { Trouble } from './trouble.ts';

const ACTION_LIMIT_MS = 5000;
const GAME_LOAD_LIMIT_MS = 30_000;
const READ_LIMIT_MS = 5000;
const SETTLE_MS = 400;
const LONGEST_WAIT_MS = 60_000;
const MAX_TIMES = 100;
const FRAME_MS = 16;
const MAX_TEXT = 6000;
const MAX_PICTURES = 6;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 740 };

export type Action = {
  do: 'click' | 'fill' | 'select' | 'press' | 'hold' | 'wait' | 'picture';
  target?: string;
  value?: string;
  ms?: number;
  /** For “wait”: stop as soon as this JavaScript is true. */
  until?: string;
};
export type Visit = {
  path?: string;
  phone?: boolean;
  actions?: Action[];
  /** How often to do all the actions. */
  times?: number;
  read?: string;
};
export type Sight = { text: string; read: string | null; errors: string[]; pictures: Buffer[] };

export interface AppBrowser {
  visit(visit: Visit): Promise<Sight>;
  close(): Promise<void>;
}

/** When `frozen`, time in the page only passes during actions, so a game waits for its player. */
export async function openAppBrowser(
  address: string,
  { frozen }: { frozen: boolean },
): Promise<AppBrowser> {
  const browser = await launch();
  const page = await browser.newPage({ viewport: DESKTOP });
  page.setDefaultTimeout(ACTION_LIMIT_MS);
  if (frozen) await page.clock.install();
  const pass = (ms: number) => (frozen ? page.clock.runFor(ms) : page.waitForTimeout(ms));
  const takePicture = () => page.screenshot({ type: 'jpeg', quality: 70 });

  let errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('dialog', (dialog) => dialog.accept());

  async function open(path: string) {
    const url = new URL(path, address);
    if (url.origin !== address) throw new Error('Stay inside the app.');
    if (frozen) await page.clock.resume();
    await page.goto(url.href, { waitUntil: 'load', timeout: 20_000 });
    // A 3D engine loads long after the page does. A game without a state is tried as it is.
    const loaded = '!!window.game?.state()';
    if (frozen) await page.waitForFunction(loaded, null, { timeout: GAME_LOAD_LIMIT_MS }).catch(() => {});
    if (frozen) await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  }

  return {
    async visit({ path, phone = false, actions = [], times = 1, read }) {
      errors = [];
      const pictures: Buffer[] = [];
      await page.setViewportSize(phone ? PHONE : DESKTOP);
      if (path || page.url() === 'about:blank') await open(path ?? '/');
      /* oxlint-disable no-await-in-loop -- steps happen in order, like a person's */
      const steps = Array.from({ length: Math.min(times, MAX_TIMES) }, () => actions).flat();
      for (const action of steps) {
        try {
          if (action.do === 'picture') pictures.push(await takePicture());
          else await perform(page, action, pass);
        } catch (error) {
          const [reason] = (error as Error).message.split('\n');
          errors.push(`Could not ${action.do} ${action.target ?? ''}: ${reason}`);
        }
      }
      /* oxlint-enable no-await-in-loop */
      await pass(frozen ? 0 : SETTLE_MS);
      pictures.push(await takePicture());
      return {
        text: (await page.innerText('body')).slice(0, MAX_TEXT),
        read: read ? await evaluate(page, read) : null,
        errors: errors.slice(0, 20),
        pictures: pictures.slice(-MAX_PICTURES),
      };
    },
    close: () => browser.close(),
  };
}

/** A promise that needs a timer or a frame never ends while time stands still, and Playwright would wait forever. */
async function ask(page: Page, expression: string): Promise<unknown> {
  const giveUp = new AbortController();
  const tooLate = sleep(READ_LIMIT_MS, null, { signal: giveUp.signal }).then(() => {
    throw new Error(
      'It gave no answer within 5 seconds. In a game, time stands still while you read, so timers and frames never ' +
        'come. Let time pass with a “wait” action, then read a plain value.',
    );
  });
  try {
    return await Promise.race([page.evaluate(expression), tooLate]);
  } finally {
    giveUp.abort();
  }
}

/** Runs inside the app's own page, which can do no more than the app itself. */
const evaluate = (page: Page, expression: string) =>
  ask(page, expression).then(
    (value) => (JSON.stringify(value) ?? 'undefined').slice(0, MAX_TEXT),
    (error: Error) => `Could not read it: ${error.message.split('\n')[0]}`,
  );

async function perform(page: Page, action: Action, pass: (ms: number) => Promise<void>) {
  const { do: verb, target = 'body', value = '' } = action;
  const ms = Math.min(action.ms ?? 0, LONGEST_WAIT_MS);
  const element = page.locator(target).first();
  switch (verb) {
    case 'click':
      return element.click(ms ? { delay: ms } : {});
    case 'fill':
      return element.fill(value);
    case 'select':
      return element.selectOption(value);
    case 'press':
      return element.press(value);
    case 'wait':
      return action.until ? waitUntil(page, action.until, ms, pass) : pass(ms);
    case 'hold': {
      const keys = value.split('+');
      await Promise.all(keys.map((key) => page.keyboard.down(key)));
      await pass(ms);
      await Promise.all(keys.map((key) => page.keyboard.up(key)));
    }
  }
}

async function waitUntil(page: Page, until: string, ms: number, pass: (ms: number) => Promise<void>) {
  /* oxlint-disable no-await-in-loop -- one frame at a time, to stop at the right one */
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    if (await ask(page, until)) return;
    await pass(FRAME_MS);
  }
  /* oxlint-enable no-await-in-loop */
  throw new Error(`“${until}” did not become true in time`);
}

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    return chromium.launch({ channel: 'msedge' }).catch(() => {
      throw new Trouble('Install Google Chrome so the Test Engineer can try the app, then try again.');
    });
  }
}
