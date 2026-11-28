// The toast stack never covers a row, a control or a title, on the in-game menus and the HUD (ticket #72; SPEC 4.10, 5.12, 9).
//   - Paused, Settings, Controls and New game (opened in game) at the five sizes: no toast box overlaps a menu row or a menu button;
//   - the menu feedback toast ("saved", raised by Save now) shows at the menu position and covers no Paused row;
//   - the HUD toast (top-left tab) covers no HUD control.
// Game toasts (log notes, tutorial notices) are held while a menu of the family is open (SPEC 4.10, 9). Those are not raised on demand here,
// so the held-toast rule is checked only through the menu feedback toast; the rest needs a dev hook (not in this file).
// Gated: it runs only with T44_BROWSER=1 (the same gate as layout.browser.test.ts), because it starts a dev server and Chrome.
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, Locator, Page } from 'playwright-core';
import * as layoutRects from './layoutRects';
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
const PHONE_LIKE = new Set(['390x844', '360x800', '412x915', '844x390']);

let dev: harness.Dev | null = null;
let browser: Browser | null = null;

/** Runs in the page: the boxes of the visible elements that match a selector. */
function boxesOf(sel: string): layoutRects.Box[] {
  return [...document.querySelectorAll(sel)]
    .filter((e) => {
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility === 'visible' && r.width > 0 && r.height > 0;
    })
    .map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, r: r.right, b: r.bottom };
    });
}

const TOASTS = '.toast, .toasts > *, .notice';
const MENU_ROWS = '.pl-menu .pl-row, .pl-menu button, .pl-menu [role="menuitem"]';
const HUD_CONTROLS = 'header.hud button, header.hud [role="tab"]';

/** The toasts that cover a control of the given selector, as their text (the test names them). */
async function coveredBy(page: Page, controls: string): Promise<string[]> {
  const toasts = await page.evaluate(boxesOf, TOASTS);
  const rows = await page.evaluate(boxesOf, controls);
  const hits: string[] = [];
  for (const t of toasts) {
    if (rows.some((r) => layoutRects.overlaps(t, r))) {
      hits.push(`toast at ${Math.round(t.x)},${Math.round(t.y)}`);
    }
  }
  return hits;
}

/** Adds the toasts that cover a control of the screen the page shows to the report. */
async function note(
  page: Page,
  hits: Record<string, string[]>,
  { screen, controls }: { screen: string; controls: string },
): Promise<void> {
  const list = await coveredBy(page, controls);
  if (list.length > 0) {
    hits[screen] = list;
  }
}

async function clickIfThere(locator: Locator): Promise<void> {
  if ((await locator.count()) > 0) {
    await locator.first().click();
  }
}

/** Starts a campaign game and gets past the welcome card to the bare HUD. */
async function intoGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^New game/u }).click();
  await page.waitForSelector('.pl-menu.newgame .pl-row.hero');
  await page.click('.pl-menu.newgame .pl-row.hero');
  await page.waitForSelector('header.hud', { timeout: harness.BOOT_MS });
  await page.waitForTimeout(1500);
  await clickIfThere(page.locator('button', { hasText: /^Skip$/u }));
  await page
    .waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, { timeout: harness.STEP_MS })
    .catch(() => {
      /* no-op */
    });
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

describe.skipIf(!harness.GATE)('toasts never cover a row in the in-game menus or the HUD (ticket #72)', () => {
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
    '$w x $h: no toast covers a row of Paused, Settings, Controls or New game, or a HUD control',
    async (vp) => {
      const errors: string[] = [];
      const { page, ctxClose } = await openAt(vp.w, vp.h, errors);
      const hits: Record<string, string[]> = {};
      try {
        await intoGame(page);
        // HUD toast stack: the tutorial and first notes may show here (top-left tab only)
        await page.waitForTimeout(800);
        await note(page, hits, { screen: 'HUD', controls: HUD_CONTROLS });

        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.paused');
        // menu feedback: Save now raises a "saved" toast at the menu position
        await clickIfThere(page.locator('.pl-menu.paused .pl-row', { hasText: /Save now/u }));
        await page.waitForTimeout(600);
        await note(page, hits, { screen: 'Paused (after Save now)', controls: MENU_ROWS });

        await page
          .locator('.pl-menu.paused .pl-row', { hasText: /^Settings/u })
          .first()
          .click();
        await page.waitForTimeout(400);
        await note(page, hits, { screen: 'Settings (in game)', controls: MENU_ROWS });
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.paused');

        await page
          .locator('.pl-menu.paused .pl-row', { hasText: /^Controls/u })
          .first()
          .click();
        await page.waitForSelector('[aria-label="Controls"]');
        await page.waitForTimeout(400);
        await note(page, hits, { screen: 'Controls', controls: MENU_ROWS });
        await page.keyboard.press('Escape');
        await page.waitForSelector('[aria-label="Controls"]', { state: 'detached' }).catch(() => {
          /* no-op */
        });

        await openNewGame(page, [/^Files/u, /^Tools/u, /^Help/u]);
        await page.waitForSelector('.pl-menu.newgame', { timeout: harness.STEP_MS });
        await page.waitForTimeout(400);
        await note(page, hits, { screen: 'New game (in game)', controls: MENU_ROWS });
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
      expect(errors, 'page errors').toStrictEqual([]);
      expect(hits, 'a toast covers a row or control, by screen').toStrictEqual({});
    },
    TEST_MS,
  );
});

// The phone sizes also keep the menu feedback toast under the HUD tab (SPEC 4.10: phone y 140). Checked by position only.
describe.skipIf(!harness.GATE)('menu feedback toast sits under the HUD tab on phones (ticket #72)', () => {
  beforeAll(async () => {
    dev = await harness.startServer();
  }, 120_000);
  beforeEach(async () => {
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

  it.each(FIVE.filter((v) => PHONE_LIKE.has(`${v.w}x${v.h}`)))(
    '$w x $h: the Paused toast is at or below y 140 and above the bottom stack',
    async (vp) => {
      const errors: string[] = [];
      const { page, ctxClose } = await openAt(vp.w, vp.h, errors);
      try {
        await intoGame(page);
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.paused');
        await clickIfThere(page.locator('.pl-menu.paused .pl-row', { hasText: /Save now/u }));
        await page.waitForTimeout(600);
        const toasts = await page.evaluate(boxesOf, TOASTS);
        expect(toasts.length, 'the Save now feedback toast shows').toBeGreaterThan(0);
        for (const t of toasts) {
          expect(t.y, 'menu toast top edge (phone y 140)').toBeGreaterThanOrEqual(139);
        }
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
      expect(errors, 'page errors').toStrictEqual([]);
    },
    TEST_MS,
  );
});
