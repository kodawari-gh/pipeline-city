// The Almanac as an edge tab in the browser (ticket #74; ADR 0001; SPEC 4.11, 6.4, rules 5 to 7; ACCEPTANCE 4).
//   - the open panel touches a screen edge, and sits in the window at 1920 x 1080, 390 x 844, 360 x 800, 412 x 915, 844 x 390;
//   - no two visible controls of the panel overlap (a control inside a control is not an overlap);
//   - no control outside the scrolling list is cut off by the window; no page scroll;
//   - no glass or shadow on the panel, and its backing is the in-game shade (--c-shade-86);
//   - the panel still opens from the dock and closes with its Close control (behaviour kept).
// Gated: runs only with T44_BROWSER=1 (like layout.menu.browser.test.ts). The harness is layout.harness.ts.
// Screenshots at the five sizes (dev and prod) are not a test: they are checked by eye (tools/shot.mjs).
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, Locator, Page } from 'playwright-core';
import * as layoutRects from './layoutRects';
import * as harness from './layout.harness';

declare const process: { stderr: { write: (text: string) => boolean } };
const TEST_MS = 60_000 + harness.BOOT_MS + 6 * harness.STEP_MS;
const FIVE = [
  { w: 1920, h: 1080 },
  { w: 390, h: 844 },
  { w: 360, h: 800 },
  { w: 412, h: 915 },
  { w: 844, h: 390 },
];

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

/** Runs in the page: every visible button of the Almanac panel, with how it sits in its list. */
function almanacControls(): {
  name: string;
  box: { x: number; y: number; r: number; b: number };
  inList: boolean;
  nested: boolean;
  scrolledOut: boolean;
}[] {
  const els = [...document.querySelectorAll('.almanac button')].filter((e) => {
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility === 'visible' && r.width > 0 && r.height > 0;
  });
  return els.map((e, i) => {
    const r = e.getBoundingClientRect();
    const scroller = e.closest('.alm-main, .alm-list');
    const inList = Boolean(scroller);
    // a row scrolled out of its list is clipped by the list: it is not on screen, so it cannot overlap
    const sr = scroller?.getBoundingClientRect();
    const scrolledOut =
      sr !== undefined &&
      (r.bottom <= sr.top + 0.5 || r.top >= sr.bottom - 0.5 || r.right <= sr.left + 0.5 || r.left >= sr.right - 0.5);
    const nested = els.some((o, j) => j !== i && o.contains(e));
    const name = [e.textContent.trim().slice(0, 24), e.getAttribute('aria-label') ?? ''].find((s) => s !== '') ?? '?';
    return {
      name,
      box: { x: r.left, y: r.top, r: r.right, b: r.bottom },
      inList,
      nested,
      scrolledOut,
    };
  });
}

/** Runs in the page: the computed look of the Almanac panel and its backing, and the in-game shade. */
function almanacLook(): {
  backdrop: string;
  shadow: string;
  text: string;
  image: string;
  border: string;
  radius: string;
  panelBg: string;
  shade: string;
  backBg: string;
} {
  const panel = document.querySelector('.almanac');
  const back = document.querySelector('.almanac-back');
  if (!panel || !back) {
    throw new Error('the Almanac panel or its backing is missing');
  }
  const cs = getComputedStyle(panel);
  const probe = document.createElement('i');
  probe.style.background = 'var(--c-shade-86)';
  document.body.append(probe);
  const shade = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return {
    backdrop: cs.backdropFilter,
    shadow: cs.boxShadow,
    text: cs.textShadow,
    image: cs.backgroundImage,
    border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
    radius: cs.borderTopLeftRadius,
    panelBg: cs.backgroundColor,
    shade,
    backBg: getComputedStyle(back).backgroundColor,
  };
}

/** True when the box reaches an edge of a window of this size. */
function touchesAnEdge(p: layoutRects.Box, w: number, h: number): boolean {
  return p.x <= 1 || p.y <= 1 || p.r >= w - 1 || p.b >= h - 1;
}

/** The names of every pair of controls whose boxes overlap. */
function overlapPairs(controls: { name: string; box: layoutRects.Box }[]): string[] {
  const pairs: string[] = [];
  for (const [i, a] of controls.entries()) {
    for (const c of controls.slice(i + 1)) {
      if (layoutRects.overlaps(a.box, c.box)) {
        pairs.push(`${a.name} / ${c.name}`);
      }
    }
  }
  return pairs;
}

async function clickIfThere(locator: Locator): Promise<void> {
  if ((await locator.count()) > 0) {
    await locator.first().click();
  }
}

/** Starts a campaign game and gets past the welcome card to the bare HUD (as layout.menu.browser.test.ts does). */
async function intoGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^New game/u }).click();
  await page.waitForSelector('.pl-menu.newgame .pl-row.hero');
  await page.click('.pl-menu.newgame .pl-row.hero');
  await page.waitForSelector('header.hud', { timeout: harness.BOOT_MS });
  await page.waitForTimeout(1500);
  await clickIfThere(page.locator('button', { hasText: /^Skip$/u }));
  await page
    .waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, {
      timeout: harness.STEP_MS,
    })
    .catch(() => {
      /* no-op */
    });
}

/** Opens the Almanac from the dock and waits for its panel. */
async function openAlmanac(page: Page): Promise<void> {
  await page
    .locator('button', { hasText: /Almanac/u })
    .first()
    .click();
  await page.waitForSelector('.almanac-back .almanac');
  await page.waitForTimeout(800);
}

/** A booted main menu on a window of this size. */
async function openAt(w: number, h: number) {
  assert.exists(browser);
  assert.exists(dev);
  return harness.openBooted(browser, dev, w, h, []);
}

describe.skipIf(!harness.GATE)('the Almanac edge tab in the browser (ticket #74)', () => {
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
    '$w x $h: the open Almanac touches a screen edge and stays in the window',
    async (vp) => {
      const { page, ctxClose } = await openAt(vp.w, vp.h);
      try {
        await intoGame(page);
        await openAlmanac(page);
        const [p] = await page.evaluate(boxesOf, '.almanac');
        assert.exists(p, 'the Almanac panel is visible');
        expect(touchesAnEdge(p, vp.w, vp.h), `the panel ${JSON.stringify(p)} touches no screen edge`).toBe(true);
        expect(layoutRects.outsideViewport(p, vp.w, vp.h), 'the panel reaches past the window').toBe(false);
        await expect(
          page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          'no horizontal page scroll',
        ).resolves.toBe(true);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );

  it.each(FIVE)(
    '$w x $h: no overlapping or clipped control in the Almanac',
    async (vp) => {
      const { page, ctxClose } = await openAt(vp.w, vp.h);
      try {
        await intoGame(page);
        await openAlmanac(page);
        // every visible button of the panel; a button inside another button (a chip in a tile) is not an overlap
        const controls = await page.evaluate(almanacControls);
        const flat = controls.filter((c) => [c.nested, c.scrolledOut].every((hidden) => !hidden));
        expect(overlapPairs(flat), 'overlapping controls').toStrictEqual([]);
        // a control outside the scrolling list must be on screen; inside it the list scrolls
        const fixed = flat.filter((c) => !c.inList);
        const cut = fixed.filter((c) => layoutRects.outsideViewport(c.box, vp.w, vp.h)).map((c) => c.name);
        expect(cut, 'controls cut off by the window').toStrictEqual([]);
        await expect(
          page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1),
          'no vertical page scroll',
        ).resolves.toBe(true);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );

  it(
    '1920 x 1080: no glass, no shadow, and the backing is the in-game shade',
    async () => {
      const { page, ctxClose } = await openAt(1920, 1080);
      try {
        await intoGame(page);
        await openAlmanac(page);
        const look = await page.evaluate(almanacLook);
        expect(['none', ''], 'backdrop-filter').toContain(look.backdrop);
        expect(look.shadow, 'box-shadow').toBe('none');
        expect(look.text, 'text-shadow').toBe('none');
        expect(look.image, 'gradient or image behind the panel').toBe('none');
        expect(look.radius, 'radius on the panel').toBe('0px');
        expect(look.panelBg, 'the panel backing').toBe(look.shade);
        expect(['rgba(0, 0, 0, 0)', look.shade], 'the backing behind the 3D view').toContain(look.backBg);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );

  it(
    '1920 x 1080: the Almanac opens from the dock and closes with its Close control',
    async () => {
      const { page, ctxClose } = await openAt(1920, 1080);
      try {
        await intoGame(page);
        await openAlmanac(page);
        await page.locator('.almanac-back .alm-head .close').first().click();
        await expect
          .poll(async () => page.locator('.almanac-back .almanac').count(), {
            timeout: harness.STEP_MS,
          })
          .toBe(0);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );
});
