/** A real browser the Test Engineer uses to try the app. */

import { chromium, type Browser, type Page } from 'playwright-core';
import { Trouble } from './trouble.ts';

const ACTION_LIMIT_MS = 5000;
const MAX_TEXT = 6000;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 740 };

export type Visit = {
  path?: string;
  phone?: boolean;
  actions?: { do: 'click' | 'fill' | 'select' | 'press'; target: string; value?: string }[];
};
export type Sight = { text: string; errors: string[]; picture: Buffer };

export interface AppBrowser {
  visit(visit: Visit): Promise<Sight>;
  close(): Promise<void>;
}

export async function openAppBrowser(address: string): Promise<AppBrowser> {
  const browser = await launch();
  const page = await browser.newPage({ viewport: DESKTOP });
  page.setDefaultTimeout(ACTION_LIMIT_MS);
  let errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('dialog', (dialog) => dialog.accept());

  return {
    async visit({ path, phone = false, actions = [] }) {
      errors = [];
      await page.setViewportSize(phone ? PHONE : DESKTOP);
      if (path || page.url() === 'about:blank') {
        const url = new URL(path ?? '/', address);
        if (url.origin !== address) throw new Error('Stay inside the app.');
        await page.goto(url.href, { waitUntil: 'load', timeout: 20_000 });
      }
      for (const action of actions) {
        // oxlint-disable-next-line no-await-in-loop -- steps happen in order, like a person's
        await perform(page, action).catch((error: Error) => {
          errors.push(`Could not ${action.do} ${action.target}: ${error.message.split('\n')[0]}`);
        });
      }
      await page.waitForTimeout(400);
      return {
        text: (await page.innerText('body')).slice(0, MAX_TEXT),
        errors: errors.slice(0, 20),
        picture: await page.screenshot({ type: 'jpeg', quality: 70 }),
      };
    },
    close: () => browser.close(),
  };
}

function perform(page: Page, { do: verb, target, value = '' }: NonNullable<Visit['actions']>[number]) {
  const element = page.locator(target).first();
  switch (verb) {
    case 'click':
      return element.click();
    case 'fill':
      return element.fill(value);
    case 'select':
      return element.selectOption(value);
    case 'press':
      return element.press(value);
  }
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
