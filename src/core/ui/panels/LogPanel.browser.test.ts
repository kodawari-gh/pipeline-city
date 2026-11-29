// The Log panel in the browser (ticket #75; ADR 0001; SPEC §1 rules 5 to 7, §4.11). Five sizes, as layout.browser.test.ts does:
// 1920 x 1080, 390 x 844, 360 x 800, 412 x 915 and 844 x 390. On each size the Log is opened from the HUD dock (Job log).
//   - no two controls overlap, no control is clipped or outside the window, the page does not scroll, no page error;
//   - the panel is a flat edge tab: it touches a screen edge, has no border, no radius, no shadow, no blur, no gradient, no text shadow.
// Gated: runs only with T44_BROWSER=1 (like layout.browser.test.ts). The harness is layout.harness.ts.
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright-core';
import * as layoutRects from '@/app/layoutRects';
import * as harness from '@/app/layout.harness';

const TEST_MS = 60_000 + harness.BOOT_MS + 6 * harness.STEP_MS;
const SCREEN_MS = 2000;
const VIEWPORTS = [
  { w: 1920, h: 1080 },
  { w: 390, h: 844 },
  { w: 360, h: 800 },
  { w: 412, h: 915 },
  { w: 844, h: 390 },
];

let dev: harness.Dev | null = null;
let browser: Browser | null = null;

/** What the page holds for the Log: the boxed controls, the clipped lists, the page size, and the Log's box and look. */
interface Snap {
  controls: layoutRects.Control[];
  clippedLists: string[];
  sw: number;
  sh: number;
  log: {
    x: number;
    y: number;
    r: number;
    b: number;
    border: string[];
    radius: string;
    shadow: string;
    blur: string;
    textShadow: string;
    bgImage: string;
  } | null;
}

/** Runs in the page (serialised, so it takes no outside names). */
function snapshot(): Snap {
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- snapshot runs in the page alone, so its helpers stay inside it
  const box = (e: Element): layoutRects.Box => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, r: r.right, b: r.bottom };
  };
  const visible = [...document.querySelectorAll('button, [role="tab"], input, select, textarea, a[href]')].filter(
    (e) => {
      if (e.closest('[inert], [aria-hidden="true"]')) {
        return false;
      }
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility !== 'visible') {
        return false;
      }
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    },
  );
  const modal = document.querySelector('.joblog[aria-modal="true"]');
  const checked = modal ? visible.filter((e) => modal.contains(e)) : visible;
  const ids = new Map<Element, number>();
  for (const [i, e] of checked.entries()) {
    ids.set(e, i);
  }
  const controls: layoutRects.Control[] = checked.map((e, i) => {
    const ancestors: number[] = [];
    const clips: { box: layoutRects.Box; scrolls: boolean }[] = [];
    let scrollerAbove = false;
    for (let a = e.parentElement; a; a = a.parentElement) {
      const id = ids.get(a);
      if (id !== undefined) {
        ancestors.push(id);
      }
      const cs = getComputedStyle(a);
      const axes = [cs.overflowX, cs.overflowY];
      if (scrollerAbove || !axes.some((v) => v !== 'visible')) {
        continue;
      }
      const scrolls = axes.some((v) => v === 'auto' || v === 'scroll');
      clips.push({ box: box(a), scrolls });
      if (scrolls) {
        scrollerAbove = true;
      }
    }
    // oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText is the visible label; textContent has the hidden text too
    const visibleText = e instanceof HTMLElement ? e.innerText : '';
    const text = ([visibleText, e.getAttribute('aria-label') ?? ''].find((t) => t !== '') ?? '')
      .trim()
      .replaceAll(/\s+/gu, ' ')
      .slice(0, 32);
    return { id: i, label: text === '' ? e.tagName.toLowerCase() : text, box: box(e), ancestors, clips };
  });
  const clippedLists: string[] = [];
  for (const e of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(e);
    if (
      cs.display === 'none' ||
      (cs.overflowY !== 'hidden' && cs.overflowY !== 'clip') ||
      e.clientHeight <= 1 ||
      e.clientWidth <= 1
    ) {
      continue;
    }
    if (e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0) {
      const [first = ''] = (e.getAttribute('class') ?? '').split(' ');
      clippedLists.push(`${e.tagName.toLowerCase()}.${first === '' ? '-' : first}`);
    }
  }
  const log = document.querySelector('.joblog');
  let logLook: Snap['log'] = null;
  if (log) {
    const cs = getComputedStyle(log);
    const r = log.getBoundingClientRect();
    logLook = {
      x: r.left,
      y: r.top,
      r: r.right,
      b: r.bottom,
      border: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth],
      radius: cs.borderTopLeftRadius,
      shadow: cs.boxShadow,
      blur: cs.backdropFilter,
      textShadow: cs.textShadow,
      bgImage: cs.backgroundImage,
    };
  }
  return {
    controls,
    clippedLists,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    log: logLook,
  };
}

/** Starts a campaign game, gets past the welcome card, and opens the Job log from the dock. */
async function openLog(page: Page): Promise<void> {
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
  await page.click('[data-hud="joblog"]');
  await page.waitForSelector('.joblog[aria-modal="true"]');
}

/** The layout problems of one snapshot on a w x h window: overlaps, clipped controls, page scroll, cut lists, page errors. */
function snapshotProblems(snap: Snap, { w, h }: { w: number; h: number }, errors: string[]): string[] {
  const label = `${w} x ${h} job log`;
  const scroll = layoutRects.pageOverflows({ w: snap.sw, h: snap.sh }, { w, h })
    ? [`the page scrolls (${snap.sw} x ${snap.sh})`]
    : [];
  return [
    ...layoutRects.overlappingControls(snap.controls).map(([a, b]) => `"${a}" overlaps "${b}"`),
    ...snap.controls.flatMap((c) => layoutRects.controlProblems(c, w, h)),
    ...scroll,
    ...snap.clippedLists.map((l) => `${l} cuts off its content with no scroll`),
    ...errors.map((e) => `page error ${e}`),
  ].map((p) => `${label}: ${p}`);
}

/** A booted main menu on a window of this size; `errors` collects the page errors. */
async function openAt(w: number, h: number, errors: string[]) {
  assert.exists(browser);
  assert.exists(dev);
  return harness.openBooted(browser, dev, { w, h, errors });
}

describe.skipIf(!harness.GATE)('the Log panel in the browser (ticket #75)', () => {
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

  it.each(VIEWPORTS)(
    '$w x $h: the Log fits, with no overlap or clipped control, and is a flat edge tab',
    async (vp) => {
      const errors: string[] = [];
      const { page, ctxClose } = await openAt(vp.w, vp.h, errors);
      try {
        await openLog(page);
        await page.waitForTimeout(SCREEN_MS);
        const snap = await page.evaluate(snapshot);
        expect(snapshotProblems(snap, vp, errors)).toStrictEqual([]);

        const { log } = snap;
        assert.exists(log, 'the Log card is on the page');
        const touches = Math.min(log.x, log.y, vp.w - log.r, vp.h - log.b) <= 1;
        expect(touches, `the Log touches a screen edge (box ${JSON.stringify(log)})`).toBe(true);
        expect(
          log.border.every((w) => w === '0px'),
          'the Log has no border',
        ).toBe(true);
        expect(log.radius, 'the Log has no radius').toBe('0px');
        expect(log.shadow, 'the Log has no box shadow').toBe('none');
        expect(log.blur, 'the Log has no backdrop blur').toBe('none');
        expect(log.textShadow, 'the Log has no text shadow').toBe('none');
        expect(log.bgImage, 'the Log has no gradient').toBe('none');
      } finally {
        await ctxClose();
      }
    },
    TEST_MS,
  );
});
