// Layout pass at five viewport sizes (ticket #47: "no overlap, no clipped control and no page error" on every screen, and "lists taller than
// the landscape screen scroll inside their own tab"). The sizes: 1920 x 1080, 390 x 844, 360 x 800, 412 x 915 and 844 x 390.
// The screens of one run: the main menu, New game, Settings, Build my PC, Gallery, the first frame of a campaign game (the HUD with its
// welcome card), the HUD after Skip, the Controls card (`?`) and the Paused menu (Esc).
// Gated: it runs only with T44_BROWSER=1 (the same gate as errors.browser.test.ts), because it starts a dev server and Chrome.
// Each screen is checked in the page: every visible button, tab, field and link is boxed; then the pure rules of layoutRects.ts decide:
//   - no two controls overlap (a control inside another control is not an overlap);
//   - no control is outside the window, or cut off by an ancestor that clips it without scrolling (a scrolling list is exempt);
//   - the page itself does not scroll sideways or down (the layout fits the window);
//   - no element clips its content without a scroll bar (overflow hidden with more content than its box);
//   - no page error was reported on the way.
// Waits are bounded: LOAD_MS (the dev server answers), BOOT_MS (the world builds), STEP_MS (every other action). A timeout names what the
// page said (page errors) instead of only the selector. Every server and port is the test's own, free at start (never a fixed one).
// The dev server and Chrome come from layout.harness.ts.
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type * as playwright from 'playwright-core';
import * as harness from './layout.harness';
import * as layoutRects from './layoutRects';

declare const process: { stderr: { write: (text: string) => boolean } };
const SCREEN_MS = 2000; // the fade-in of a screen before it is measured
const VIEWPORTS = [
  { w: 1920, h: 1080, name: 'desktop' },
  { w: 390, h: 844, name: 'phone' },
  { w: 360, h: 800, name: 'phone-small' },
  { w: 412, h: 915, name: 'phone-large' },
  { w: 844, h: 390, name: 'landscape' },
];
const TEST_MS = harness.LOAD_MS + harness.BOOT_MS + 12 * harness.STEP_MS;

let dev: harness.Dev | null = null;
let browser: playwright.Browser | null = null;

/** What one layout run found on a screen: the controls boxed in the page, and the elements that clip their content. */
interface Snap {
  controls: layoutRects.Control[];
  clippedLists: string[];
  sw: number;
  sh: number;
}

/**
 * Runs in the page (serialised, so it takes no outside names). Boxes every visible control with its ancestors and the ancestors that clip it,
 * and lists the elements whose content is cut off with no scroll bar.
 */
function snapshot(): Snap {
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets `snapshot` alone, so its helpers stay inside it
  const box = (e: Element): layoutRects.Box => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, r: r.right, b: r.bottom };
  };
  const sel = 'button, [role="tab"], input, select, textarea, a[href]';
  const visible = [...document.querySelectorAll(sel)].filter((e) => {
    if (e.closest('[inert], [aria-hidden="true"]')) {
      return false;
    }
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility !== 'visible') {
      return false;
    }
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  // An open dialog (aria-modal) sits over a scrim: the controls behind it are covered on purpose, so only the dialog's controls are checked.
  const modal = document.querySelector('[aria-modal="true"]');
  const checked = modal ? visible.filter((e) => modal.contains(e)) : visible;
  const ids = new Map<Element, number>();
  for (const [i, e] of checked.entries()) {
    ids.set(e, i);
  }
  const controls = checked.map((e, i) => {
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
      // the clips above a scrolling ancestor cut its box, not its content: the control scrolls within it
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
    const text = (visibleText === '' ? (e.getAttribute('aria-label') ?? '') : visibleText)
      .trim()
      .replaceAll(/\s+/gu, ' ')
      .slice(0, 32);
    return { id: i, label: text === '' ? e.tagName.toLowerCase() : text, box: box(e), ancestors, clips };
  });
  const clippedLists: string[] = [];
  for (const e of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(e);
    // (a 1 px box is a visually hidden helper, such as .sr-only: its text is cut on purpose)
    if (
      cs.display === 'none' ||
      (cs.overflowY !== 'hidden' && cs.overflowY !== 'clip') ||
      e.clientHeight <= 1 ||
      e.clientWidth <= 1
    ) {
      continue;
    }
    if (e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0) {
      // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- the className of an SVG element is not a string
      const [first = ''] = String(e.className).split(' ');
      clippedLists.push(`${e.tagName.toLowerCase()}.${first === '' ? '-' : first}`);
    }
  }
  return {
    controls,
    clippedLists,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
  };
}

/** The problems on the screen now: overlaps, controls outside or clipped, a page that scrolls, clipped lists and page errors so far. */
async function screenProblems(
  run: { page: playwright.Page; vp: { w: number; h: number }; errors: string[] },
  label: string,
): Promise<string[]> {
  const { page, vp, errors } = run;
  await page.waitForTimeout(SCREEN_MS);
  const snap = await page.evaluate(snapshot);
  const problems: string[] = [];
  for (const [a, b] of layoutRects.overlappingControls(snap.controls)) {
    problems.push(`${label}: "${a}" overlaps "${b}"`);
  }
  for (const c of snap.controls) {
    for (const p of layoutRects.controlProblems(c, vp.w, vp.h)) {
      problems.push(`${label}: ${p}`);
    }
  }
  if (layoutRects.pageOverflows({ w: snap.sw, h: snap.sh }, vp)) {
    problems.push(`${label}: the page scrolls (${snap.sw} x ${snap.sh} in ${vp.w} x ${vp.h})`);
  }
  for (const l of snap.clippedLists) {
    problems.push(`${label}: ${l} cuts off its content with no scroll`);
  }
  for (const e of errors) {
    problems.push(`${label}: page error ${e}`);
  }
  return problems;
}

/** Clicks the first match, when the page has one. */
async function clickIfThere(target: playwright.Locator): Promise<void> {
  if ((await target.count()) > 0) {
    await target.first().click();
  }
}

const firstLine = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).replace(/\n[\s\S]*/u, '');

describe.skipIf(!harness.GATE)('layout at five viewport sizes in the browser (ticket #47)', () => {
  beforeAll(async () => {
    dev = await harness.startServer();
  }, 120_000);
  beforeEach(async () => {
    process.stderr.write(`  running: ${String(expect.getState().currentTestName)}\n`);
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
    '$w x $h ($name): every screen fits, with no overlap, no clipped control and no page error',
    async (vp) => {
      const errors: string[] = [];
      const problems: string[] = [];
      assert.exists(browser);
      assert.exists(dev);
      const { page, ctxClose } = await harness.openBooted(browser, dev, { w: vp.w, h: vp.h, errors });
      const run = { page, vp, errors };
      const check = async (screen: string): Promise<void> => {
        problems.push(...(await screenProblems(run, `${vp.name} ${screen}`)));
      };
      try {
        // 01: the main menu
        await check('main menu');

        // 04: New game, then back to the menu (Esc closes the inner layer)
        await page.getByRole('button', { name: /^New game/u }).click();
        await page.waitForSelector('.pl-menu.newgame .pl-row.hero');
        await check('new game');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.newgame', { state: 'detached' });

        // 06: Settings, opened from the menu's utility line, then Escape
        await page.getByRole('button', { name: /^Settings/u }).click();
        await page.waitForSelector('.pl-menu.settings');
        await check('settings');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.settings', { state: 'detached' });

        // 07: Build my PC (a studio screen: its shelf, its bin and its foot)
        await page.getByRole('button', { name: /^Build my PC/u }).click();
        await page.waitForSelector('.build.mode');
        await check('build my pc');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.build.mode', { state: 'detached' });

        // 08: Gallery (the turntable, its shelf and its stepper)
        await page.getByRole('button', { name: /^Gallery/u }).click();
        await page.waitForSelector('.gallery .bld-tile');
        await check('gallery');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.gallery', { state: 'detached' });

        // 11 and 12: a campaign game, its first frame (the welcome card) and the HUD after Skip
        await page.getByRole('button', { name: /^New game/u }).click();
        await page.waitForSelector('.pl-menu.newgame .pl-row.hero');
        await page.click('.pl-menu.newgame .pl-row.hero');
        await page.waitForSelector('header.hud', { timeout: harness.BOOT_MS });
        await page.waitForSelector('[data-step="welcome"]', { timeout: harness.BOOT_MS }).catch(() => {
          /* no-op */
        });
        await check('first frame');
        await clickIfThere(page.locator('button', { hasText: /^Skip$/u }));
        await page
          .waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, {
            timeout: harness.STEP_MS,
          })
          .catch(() => {
            /* no-op */
          });
        await check('hud');

        // Controls: "?" opens the card, Escape closes it
        await page.keyboard.press('?');
        await page.waitForSelector('[aria-label="Controls"]');
        await check('controls');
        await page.keyboard.press('Escape');
        await page.waitForSelector('[aria-label="Controls"]', { state: 'detached' });

        // 10: Paused, opened by Esc in the game
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pl-menu.paused');
        await check('paused');
      } catch (error) {
        problems.push(`${vp.name}: the run stopped: ${firstLine(error)}`);
      } finally {
        await ctxClose().catch(() => {
          /* no-op */
        });
      }
      expect(problems.join('\n')).toBe('');
    },
    TEST_MS,
  );
});
