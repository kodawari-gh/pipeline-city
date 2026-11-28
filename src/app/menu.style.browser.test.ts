// Computed-style audit of the in-game menus and the HUD in a real browser (ticket #72; SPEC 1 rules 5 and 6, 4.10, 5.6a, 5.7 to 5.12, 9).
//   - rule 5: no border (the ornament frames of the K1 to K7 kit are exempt), no radius above 4 px, and no radius on a filled box other than a chip;
//   - rule 6: no backdrop-filter, no box-shadow, no text-shadow and no gradient (the scrims and ramps are exempt).
// The screens of one run, at the five sizes of #47: the HUD after Skip, Paused, Settings and Controls and New game opened from Paused.
// Every visible element of the page is read with getComputedStyle; each breach is named (screen, rule, element) and the test fails on the list.
// Gated: it runs only with T44_BROWSER=1 (the same gate as layout.browser.test.ts), because it starts a dev server and Chrome.
// Screenshots (dev and prod build) are not part of this file: they are looked at by hand (tools/shot.mjs).
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright-core';
import * as harness from './layout.harness';

declare const process: { stderr: { write: (text: string) => boolean } };
const TEST_MS = 150_000 + harness.BOOT_MS + 10 * harness.STEP_MS;
const FIVE = [
  { w: 1920, h: 1080 },
  { w: 390, h: 844 },
  { w: 360, h: 800 },
  { w: 412, h: 915 },
  { w: 844, h: 390 },
];

let dev: harness.Dev | null = null;
let browser: Browser | null = null;

/** Runs in the page: one line per computed-style breach of rule 5 or 6 on a visible element. */
function styleBreaches(): string[] {
  const out = new Set<string>();
  const sides = ['top', 'right', 'bottom', 'left'];
  const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  for (const e of document.body.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) {
      continue;
    }
    const cls = e.getAttribute('class') ?? '';
    const name = `${e.tagName.toLowerCase()}${cls ? `.${cls.trim().split(/\s+/u).join('.')}` : ''}`.slice(0, 120);
    const isChip = /\bchip\b/u.test(cls);
    const isFrame = /\b(?:orn|ornament|k[1-7])\b/u.test(cls);
    const isWash = /scrim|ramp/u.test(cls);
    // rule 5: borders
    const bordered = sides.some(
      (s) =>
        // oxlint-disable-next-line unicorn/prefer-number-coercion -- a CSS length has a unit: Number() gives NaN
        Number.parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0 &&
        cs.getPropertyValue(`border-${s}-style`) !== 'none',
    );
    // rule 5: radius
    const radius = Math.max(
      // oxlint-disable-next-line unicorn/prefer-number-coercion -- a CSS length has a unit: Number() gives NaN
      ...corners.map((c) => Number.parseFloat(cs.getPropertyValue(`border-${c}-radius`)) || 0),
    );
    const filled =
      cs.backgroundImage !== 'none' ||
      (/rgba?\(\s*\d+,\s*\d+,\s*\d+,\s*(?:0?\.\d+|1)\)/u.test(cs.backgroundColor) &&
        cs.backgroundColor !== 'rgba(0, 0, 0, 0)');
    const rules: [broken: boolean, rule: string][] = [
      [!isFrame && bordered, 'rule 5 border'],
      [isChip && radius > 4.01, 'rule 5 radius over 4px on a chip'],
      [!isChip && radius > 0 && filled, 'rule 5 radius on a filled box'],
      // rule 6: glass, shadows, glow, gradients
      [cs.backdropFilter !== 'none', 'rule 6 backdrop-filter'],
      [cs.boxShadow !== 'none', 'rule 6 box-shadow'],
      [cs.textShadow !== 'none', 'rule 6 text-shadow'],
      [!isWash && cs.backgroundImage.includes('gradient('), 'rule 6 gradient'],
    ];
    for (const [, rule] of rules.filter(([broken]) => broken)) {
      out.add(`${rule}: ${name}`);
    }
  }
  return [...out];
}

/** Starts a campaign game and gets past the welcome card to the bare HUD. */
async function intoGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^New game/u }).click();
  await page.waitForSelector('.pl-menu.newgame .pl-row.hero');
  await page.click('.pl-menu.newgame .pl-row.hero');
  await page.waitForSelector('header.hud', { timeout: harness.BOOT_MS });
  await page.waitForTimeout(1500);
  const skip = page.locator('button', { hasText: /^Skip$/u });
  if (await skip.count()) {
    await skip.first().click();
  }
  await page
    .waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, {
      timeout: harness.STEP_MS,
    })
    .catch(() => {
      /* no-op */
    });
}

/** Opens the Paused menu from the HUD (Esc). */
async function openPaused(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.waitForSelector('.pl-menu.paused');
}

/** Adds the breaches of the screen the page shows to the report. */
async function check(page: Page, report: Record<string, string[]>, screen: string): Promise<void> {
  const breaches = await page.evaluate(styleBreaches);
  if (breaches.length > 0) {
    report[screen] = breaches;
  }
}

/** Opens New game from the first Paused utility list that has it. */
async function openNewGame(page: Page, lists: RegExp[]): Promise<void> {
  const [list, ...rest] = lists;
  if (!list) {
    return;
  }
  const row = page.locator('.pl-menu.paused .pl-util', { hasText: list }).first();
  if ((await row.count()) > 0) {
    await row.click();
    const ng = page.locator('.pl-menu.paused .pl-sub-item', { hasText: /^New game/u }).first();
    if ((await ng.count()) > 0) {
      await ng.click();
      return;
    }
    await page.keyboard.press('Escape');
  }
  await openNewGame(page, rest);
}

/** A booted main menu on a window of this size; `errors` collects the page errors. */
async function openAt(w: number, h: number, errors: string[]) {
  assert.exists(browser);
  assert.exists(dev);
  return harness.openBooted(browser, dev, { w, h, errors });
}

describe.skipIf(!harness.GATE)('in-game menus and HUD: no rule 5 or 6 breaks (ticket #72)', () => {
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

  it.each(FIVE)(
    '$w x $h: HUD, Paused, Settings, Controls and New game in game have no rule 5 or 6 breaks',
    async (vp) => {
      const errors: string[] = [];
      const { page, ctxClose } = await openAt(vp.w, vp.h, errors);
      const report: Record<string, string[]> = {};
      try {
        await intoGame(page);
        await page.waitForTimeout(400);
        await check(page, report, 'HUD');

        await openPaused(page);
        await check(page, report, 'Paused');

        // Settings, opened from the Paused row, then Escape back to Paused
        await page
          .locator('.pl-menu.paused .pl-row', { hasText: /^Settings/u })
          .first()
          .click();
        await page.waitForTimeout(400);
        await check(page, report, 'Settings (in game)');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.paused');

        // Controls, opened from the Paused row, then Escape
        await page
          .locator('.pl-menu.paused .pl-row', { hasText: /^Controls/u })
          .first()
          .click();
        await page.waitForSelector('[aria-label="Controls"]');
        await page.waitForTimeout(400);
        await check(page, report, 'Controls');
        await page.keyboard.press('Escape');
        await page.waitForSelector('[aria-label="Controls"]', { state: 'detached' }).catch(() => {
          /* no-op */
        });

        // New game, opened from a Paused utility list (Files, Tools or Help), then Escape
        await openNewGame(page, [/^Files/u, /^Tools/u, /^Help/u]);
        await page.waitForSelector('.pl-menu.newgame', { timeout: harness.STEP_MS });
        await page.waitForTimeout(400);
        await check(page, report, 'New game (in game)');
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
      expect(errors, 'page errors').toStrictEqual([]);
      expect(report, 'rule 5 or 6 breaks, by screen').toStrictEqual({});
    },
    TEST_MS,
  );
});
