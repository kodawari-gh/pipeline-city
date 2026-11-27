// Ticket #46 (motion and reduced motion), criterion 3: the browser script runs once with reduced motion on and reports no error.
// Gated: it runs only with T44_BROWSER=1 (the same gate as errors.browser.test.ts), because it starts a dev server and Chrome.
// The context emulates `prefers-reduced-motion: reduce`. The run goes from the main menu through New game and Start to the first
// tutorial card. It checks that the reduced-motion tokens are on the page (--d-fast is 0ms), and that no page error and no console error
// was reported on the way.
// Waits are all bounded: LOAD_MS (the dev server answers), BOOT_MS (the world builds), STEP_MS (every other action).
// The dev server and Chrome come from layout.harness.ts.
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type * as playwright from 'playwright-core';
import * as harness from './layout.harness';

declare const process: { stderr: { write: (text: string) => boolean } };
const TEST_MS = harness.LOAD_MS + harness.BOOT_MS + 3 * harness.STEP_MS;

let dev: harness.Dev | null = null;
let browser: playwright.Browser | null = null;

function assertAlive(server: harness.Dev): void {
  const code = server.exited();
  if (code !== null) {
    throw new Error(`the dev server is gone (exit ${code})`);
  }
}

/** Collects the page errors, console errors and crashes of a page. */
function watch(page: playwright.Page, errors: string[]): void {
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(`console: ${m.text().slice(0, 200)}`);
    }
  });
  page.on('crash', () => errors.push('PAGE CRASHED'));
}

/** The error of a failed step, with the last things the page said. */
function withPageLog(error: unknown, errors: string[]): Error {
  const said = errors.length > 0 ? errors.slice(-5).join(' | ') : 'nothing';
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`${message}\nthe page said: ${said}`, { cause: error });
}

describe.skipIf(!harness.GATE)('motion with reduced motion on, in the browser (ticket #46)', () => {
  beforeAll(async () => {
    dev = await harness.startServer();
  }, 120_000);
  beforeEach(async () => {
    process.stderr.write(`  running: ${expect.getState().currentTestName}\n`);
    browser = await harness.launchChrome();
  }, 60_000);
  afterEach(async () => {
    await browser?.close().catch(() => {
      /* no-op */
    });
    browser = null;
  }, 60_000);
  afterAll(() => {
    harness.killTree(dev?.child);
    dev = null;
  });

  it(
    'the script runs once with reduced motion on: the menu, New game, Start, the first tutorial card; no page error',
    async () => {
      assert.exists(dev);
      assert.exists(browser);
      assertAlive(dev);
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        reducedMotion: 'reduce',
      });
      const page = await ctx.newPage();
      const errors: string[] = [];
      watch(page, errors);
      page.setDefaultTimeout(harness.STEP_MS);
      try {
        await page.goto(dev.url, { timeout: harness.LOAD_MS });
        await page.waitForSelector('button.mm-btn:has-text("New game")', { timeout: harness.LOAD_MS });
        // The emulation reaches the page: the media query matches, and the duration tokens are zeroed.
        await expect(
          page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
          'the page sees reduced motion',
        ).resolves.toBe(true);
        await expect(
          page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--d-fast').trim()),
          'the duration token is zeroed',
        ).resolves.toBe('0ms');
        await page.click('button.mm-btn:has-text("New game")');
        await page.waitForSelector('.pl-menu.newgame .pl-row.hero');
        await page.click('.pl-menu.newgame .pl-row.hero');
        await page.waitForSelector('[data-step="welcome"]', { timeout: harness.BOOT_MS });
      } catch (error) {
        throw withPageLog(error, errors);
      }
      expect(errors, 'no page error or console error with reduced motion on').toStrictEqual([]);
      await ctx.close();
    },
    TEST_MS,
  );
});
