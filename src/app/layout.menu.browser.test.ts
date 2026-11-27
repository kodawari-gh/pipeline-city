// Round 5 layout checks in the browser (ticket #47; SPEC 4.10, 5.7, 5.8, 6.4 step 5a, 6.5, 9; ACCEPTANCE 07, 08, 10).
//   - no toast covers a Paused row, and no Paused row is outside the window (360 x 800, 390 x 844, 844 x 390);
//   - Gallery: Back, Spin, Reset, Settings and the stepper are fully on screen at those sizes, with no page scroll;
//   - Gallery stage: every pixel outside the K1 bracket box is within +-2 of 17,17,19 at all five sizes;
//   - Build rail at 1366 x 768 and UI size 150 %: every category, RTR included, is reachable (the rail scrolls, the selected tag is in view);
//   - Build at 844 x 390, parts row open: the rail and the bar stay visible and the machine keeps 40 % of the width.
// Gated: runs only with T44_BROWSER=1 (like layout.browser.test.ts). The harness is layout.harness.ts.
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, Locator, Page } from 'playwright-core';
import * as layoutRects from './layoutRects';
import * as harness from './layout.harness';

declare const process: { stderr: { write: (text: string) => boolean } };
const TEST_MS = 60_000 + harness.BOOT_MS + 10 * harness.STEP_MS;
const PHONE_SMALL = { w: 360, h: 800 };
const PHONE = { w: 390, h: 844 };
const LANDSCAPE = { w: 844, h: 390 };
const PHONES = [PHONE_SMALL, PHONE, LANDSCAPE];
const FIVE = [{ w: 1920, h: 1080 }, PHONE, PHONE_SMALL, { w: 412, h: 915 }, LANDSCAPE];
const NO_BOX: layoutRects.Box = { x: 0, y: 0, r: 0, b: 0 };
const CATEGORIES = [
  'ALL',
  'CS',
  'MB',
  'CPU',
  'CL',
  'FAN',
  'RAD',
  'MEM',
  'PSU',
  'SSD',
  'VRM',
  'RSK',
  'NET',
  'GPU',
  'AI',
  'SEC',
  'OS',
  'RTR',
  'ISP',
];

let dev: harness.Dev | null = null;
let browser: Browser | null = null;

/** A booted main menu on a window of this size. */
async function openAt(w: number, h: number, uiScale?: number) {
  assert.exists(browser);
  assert.exists(dev);
  return harness.openBooted(browser, dev, w, h, [], uiScale);
}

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

/** The box of the first visible match, or an empty box at the origin. */
async function firstBoxOrNone(page: Page, sel: string): Promise<layoutRects.Box> {
  const [box] = await page.evaluate(boxesOf, sel);
  return box ?? NO_BOX;
}

/** Runs in the page: the Paused rows that are outside the window and cannot scroll into view. */
function lostPausedRows(): number {
  return [...document.querySelectorAll('.pl-menu.paused .pl-row')].filter((row) => {
    const r = row.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= window.innerHeight) {
      return false;
    }
    for (let e = row.parentElement; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (/(?:auto|scroll)/u.test(cs.overflowY) && e.scrollHeight > e.clientHeight) {
        return false;
      }
    }
    return true;
  }).length;
}

/** Runs in the page: the boxes of the pinned Gallery controls, and the scroll size of the page. */
function pinnedControls(): {
  out: { name: string; box: layoutRects.Box | null }[];
  sw: number;
  sh: number;
} {
  const out: { name: string; box: layoutRects.Box | null }[] = [];
  const buttons = [...document.querySelectorAll('.gallery button')];
  for (const name of ['Close', 'Spin', 'Reset', 'Settings', 'Previous', 'Next']) {
    const re = new RegExp(`\\b${name}\\b`, 'iu');
    const el = buttons.find((e) => {
      // oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText is the visible label; textContent has the hidden text too
      const visibleText = e instanceof HTMLElement ? e.innerText : '';
      return re.test(`${visibleText} ${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`);
    });
    const r = el?.getBoundingClientRect();
    out.push({ name, box: r ? { x: r.left, y: r.top, r: r.right, b: r.bottom } : null });
  }
  return {
    out,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
  };
}

/** Runs in the page: the pixels of a screenshot, outside `box`, that are off 17,17,19 by more than 2. */
async function offPixels({ b64, box }: { b64: string; box: layoutRects.Box }) {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  if (!g) {
    throw new Error('no 2d context');
  }
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const k = img.width / window.innerWidth;
  let n = 0;
  let worst = 0;
  let at = '';
  for (let y = 0; y < c.height; y += 2) {
    for (let x = 0; x < c.width; x += 2) {
      const cx = x / k,
        cy = y / k;
      if (cx >= box.x && cx <= box.r && cy >= box.y && cy <= box.b) {
        continue;
      }
      const i = (y * c.width + x) * 4;
      const [red, green, blue] = [Number(d[i]), Number(d[i + 1]), Number(d[i + 2])];
      const off = Math.max(Math.abs(red - 17), Math.abs(green - 17), Math.abs(blue - 19));
      if (off > 2) {
        n++;
        if (off > worst) {
          worst = off;
          at = `${Math.round(cx)},${Math.round(cy)} = ${red},${green},${blue}`;
        }
      }
    }
  }
  return { n, worst, at };
}

/** Runs in the page: the tag text of every Build rail tab. */
function railTags(): string[] {
  return [...document.querySelectorAll('.build .bld-rail [role="tab"] .bld-tag')].map((e) => e.textContent ?? '');
}

/** The bytes of a screenshot: a Node Buffer, which this project has no type for. */
interface Bytes {
  toString: (encoding: 'base64') => string;
}
const isBytes = (value: unknown): value is Bytes => typeof value === 'object' && value !== null && 'toString' in value;

/** Clicks the first match when there is one. */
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
    .waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, {
      timeout: harness.STEP_MS,
    })
    .catch(() => {
      /* no-op */
    });
}

describe.skipIf(!harness.GATE)('round 5 layout checks in the browser (ticket #47)', () => {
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

  it.each(PHONES)(
    '$w x $h: no toast covers a Paused row, and every row is on screen',
    async (vp) => {
      const { page, ctxClose } = await openAt(vp.w, vp.h);
      try {
        await intoGame(page);
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.paused');
        // menu feedback: "Save now" raises a "saved" toast at the menu position
        await clickIfThere(page.locator('.pl-menu.paused .pl-row', { hasText: /Save now/u }));
        await page.waitForTimeout(600);
        const rows = await page.evaluate(boxesOf, '.pl-menu.paused .pl-row');
        const toasts = await page.evaluate(boxesOf, '.toast, .toasts > *, .notice');
        expect(rows.length).toBeGreaterThan(0);
        const hits = toasts.filter((t) => rows.some((r) => layoutRects.overlaps(t, r)));
        expect(hits, 'a toast overlaps a Paused row').toStrictEqual([]);
        // a row below the fold is fine when it scrolls into view (SPEC 6.5: the content column scrolls)
        const lost = await page.evaluate(lostPausedRows);
        expect(lost, 'a Paused row is outside the window and cannot scroll into view').toBe(0);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );

  it.each(PHONES)(
    '$w x $h: Gallery pinned controls are fully on screen',
    async (vp) => {
      const { page, ctxClose } = await openAt(vp.w, vp.h);
      try {
        await page.getByRole('button', { name: /^Gallery/u }).click();
        await page.waitForSelector('.gallery .bld-tile');
        await page.waitForTimeout(2000);
        const pinned = await page.evaluate(pinnedControls);
        for (const p of pinned.out) {
          assert.exists(p.box, `${p.name} exists`);
          expect(layoutRects.outsideViewport(p.box, vp.w, vp.h), `${p.name} is fully on screen`).toBe(false);
        }
        expect([pinned.sw <= vp.w, pinned.sh <= vp.h], 'no page scroll').toStrictEqual([true, true]);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );

  it.each(FIVE)(
    '$w x $h: the Gallery stage outside the part is 17,17,19 within 2',
    async (vp) => {
      const { page, ctxClose } = await openAt(vp.w, vp.h);
      try {
        await page.getByRole('button', { name: /^Gallery/u }).click();
        await page.waitForSelector('.gallery .bld-tile');
        await page.waitForTimeout(2500);
        // hide the UI, keep the stage; the part sits inside the K1 bracket box, so only pixels outside that box are judged
        const bracket = await firstBoxOrNone(page, '.gal-brackets');
        await page.addStyleTag({
          content:
            '.gallery * { visibility: hidden !important; } .gallery .showcase-host canvas { visibility: visible !important; }',
        });
        const png: unknown = await page.screenshot();
        assert(isBytes(png), 'the screenshot has bytes');
        const bad = await page.evaluate(offPixels, { b64: png.toString('base64'), box: bracket });
        expect(bad.n, `pixels off 17,17,19 by more than 2 (worst ${bad.worst} at ${bad.at})`).toBe(0);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );

  it(
    '1366 x 768 at UI size 150 %: every Build rail category, RTR included, is reachable',
    async () => {
      const { page, ctxClose } = await openAt(1366, 768, 1.5);
      try {
        await page.getByRole('button', { name: /^Build my PC/u }).click();
        await page.waitForSelector('.build.mode .bld-rail [role="tab"]');
        await page.waitForTimeout(1500);
        const tags = await page.evaluate(railTags);
        expect(layoutRects.missingNames(CATEGORIES, tags), 'categories missing from the rail').toStrictEqual([]);
        // pick RTR: scroll it into view the way a player does, then click it
        const rtr = page.locator('.build .bld-rail [role="tab"]', {
          has: page.locator('.bld-tag', { hasText: /^RTR$/u }),
        });
        await rtr.scrollIntoViewIfNeeded();
        await rtr.click();
        await expect.poll(async () => rtr.getAttribute('aria-selected')).toBe('true');
        const [rail] = await page.evaluate(boxesOf, '.build .bld-rail');
        const [sel] = await page.evaluate(boxesOf, '.build .bld-rail [role="tab"][aria-selected="true"]');
        assert.exists(sel, 'the selected tag is visible');
        assert.exists(rail, 'the rail is visible');
        expect(layoutRects.containedIn(sel, rail), 'the selected tag is inside the rail box (in view)').toBe(true);
        await expect(
          page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight),
          'no page scroll',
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
    '844 x 390: the parts row open keeps the rail and the bar visible, and the machine 40 % of the width',
    async () => {
      const { page, ctxClose } = await openAt(844, 390);
      try {
        await page.getByRole('button', { name: /^Build my PC/u }).click();
        await page.waitForSelector('.build.mode .bld-rail [role="tab"]');
        await page.waitForTimeout(1500);
        await page.locator('.build .bld-foot [role="tab"]', { hasText: /^Parts$/u }).click();
        await page.waitForSelector('.build[data-shelf="open"]');
        await page.waitForTimeout(800);
        const [rail] = await page.evaluate(boxesOf, '.build .bld-rail');
        const [bar] = await page.evaluate(boxesOf, '.build .bld-foot');
        assert.exists(rail, 'the rail is visible');
        assert.exists(bar, 'the bar is visible');
        expect(
          [layoutRects.outsideViewport(rail, 844, 390), layoutRects.outsideViewport(bar, 844, 390)],
          'rail or bar is cut by the window',
        ).toStrictEqual([false, false]);
        const tabs = await page.evaluate(boxesOf, '.build .bld-bin, .build .bld-inst.open');
        expect(layoutRects.freeWidth(844, tabs) / 844, 'the machine share of the width').toBeGreaterThanOrEqual(0.4);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
    },
    TEST_MS,
  );
});
