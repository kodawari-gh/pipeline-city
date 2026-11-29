// The checks of tools/paused-check.mjs on one open Paused screen, with their pass and fail count.

/** @typedef {{ w: number, h: number, name: string }} Viewport */
/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('playwright-core').BrowserContext} BrowserContext */

let failed = 0;
/** The number of checks that failed so far. */
export const failures = () => failed;
/**
 * @param {boolean} ok
 * @param {string} what
 */
export const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) {
    failed++;
  }
};

/**
 * The Paused layer's rows, labels and focus.
 * @param {Page} page
 * @param {string} tag
 */
export async function checkContent(page, tag) {
  const layers = await page.locator('.pl-menu.paused').count();
  check(layers === 1, `${tag}: the Paused layer is on screen`);
  const status = await page.locator('[role="status"]').allTextContents();
  check(status.includes('Paused. Clock stopped.'), `${tag}: the status reads "Paused. Clock stopped."`);
  const rows = await page.locator('.pl-spine .pl-row').allTextContents();
  check(
    rows.length === 5 && (rows[0] ?? '').startsWith('Resume'),
    `${tag}: five spine rows, Resume first (${rows.map((t) => t.split('\n')[0]).join(', ')})`,
  );
  const util = await page.locator('.pl-util').allTextContents();
  check(util.length === 3, `${tag}: three utility labels (${util.join(', ')})`);
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  check(focused.startsWith('Resume'), `${tag}: Resume has focus (focus: "${focused.slice(0, 24)}")`);
}

/**
 * The boxes of the title, spine and hints.
 * @param {Page} page
 * @param {Viewport} vp
 * @param {string} tag
 */
export async function checkGeometry(page, vp, tag) {
  const geo = await page.evaluate(() => {
    const [title, spine, hints] = ['.pl-title', '.pl-spine', '.pl-hints'].map((sel) =>
      document.querySelector(`.pl-menu.paused ${sel}`)?.getBoundingClientRect(),
    );
    // the HUD tabs that lie over the title's columns: the title must start below each of them
    const tabs = title
      ? [...document.querySelectorAll('header.hud > *')]
          .map((e) => e.getBoundingClientRect())
          .filter((b) => b.left < title.right && b.right > title.left)
      : [];
    return {
      titleBottom: title?.bottom ?? 0,
      titleTop: title?.top ?? 0,
      hudBottom: Math.max(0, ...tabs.map((b) => b.bottom)),
      spineTop: spine?.top ?? 0,
      spineBottom: spine?.bottom ?? 0,
      hintsBottom: hints?.bottom ?? 0,
      vh: innerHeight,
      overflowX: document.documentElement.scrollWidth > innerWidth,
    };
  });
  console.log(
    `info ${tag}: title bottom ${geo.titleBottom.toFixed(0)}, spine ${geo.spineTop.toFixed(0)}-${geo.spineBottom.toFixed(0)}, hints bottom ${geo.hintsBottom.toFixed(0)}, window ${geo.vh}`,
  );
  check(geo.titleBottom <= geo.spineTop, `${tag}: the title sits above the spine`);
  if (vp.name === 'laptop' || vp.name === 'landscape') {
    check(
      geo.titleTop >= geo.hudBottom,
      `${tag}: the title starts below the HUD tabs over it (title top ${geo.titleTop.toFixed(0)}, HUD bottom ${geo.hudBottom.toFixed(0)})`,
    );
  }
  // at 844 x 390 the column scrolls (SPEC 6.5), so the spine may run past the window: the scroll is checked in the landscape block
  if (vp.name !== 'landscape') {
    check(geo.spineBottom <= geo.vh && geo.hintsBottom <= geo.vh, `${tag}: the spine and hints lie inside the window`);
  }
  check(!geo.overflowX, `${tag}: the page is not wider than the window`);
}

/**
 * The utility row against the inventory bar.
 * @param {Page} page
 * @param {string} tag
 */
export async function checkDock(page, tag) {
  const dock = await page.evaluate(() => {
    const util = document.querySelector('.pl-util-row')?.getBoundingClientRect();
    const el = document.querySelector('.invbar');
    const cs = el ? getComputedStyle(el) : null;
    const d = el?.getBoundingClientRect();
    const shown =
      cs !== null &&
      cs.display !== 'none' &&
      cs.visibility !== 'hidden' &&
      d !== undefined &&
      d.width > 0 &&
      d.height > 0;
    const hit =
      util !== undefined &&
      d !== undefined &&
      util.left < d.right &&
      util.right > d.left &&
      util.top < d.bottom &&
      util.bottom > d.top;
    return { onScreen: util !== undefined, present: el !== null, shown, hit };
  });
  console.log(`info ${tag}: the inventory bar is ${dock.shown ? 'shown' : 'hidden while Paused'}`);
  check(dock.present, `${tag}: .invbar is in the page`);
  check(dock.onScreen, `${tag}: the utility row is on screen`);
  check(!(dock.shown && dock.hit), `${tag}: the utility row does not overlap the inventory bar`);
}

/**
 * SPEC 6.5: the content column scrolls on a short screen; the first and last spine rows must both be reached by scroll.
 * @param {Page} page
 * @param {string} tag
 */
export async function checkColumn(page, tag) {
  const col = await page.evaluate(() => {
    const stack = document.querySelector('.pl-menu.paused .pl-stack');
    const rows = [...document.querySelectorAll('.pl-menu.paused .pl-spine .pl-row')];
    if (!stack) {
      return { scrollable: false, firstVisible: false, lastVisible: false, rows: 0 };
    }
    const scrollable =
      ['auto', 'scroll'].includes(getComputedStyle(stack).overflowY) && stack.scrollHeight > stack.clientHeight;
    // the first row at the top of the column, then the last row at the bottom
    const [firstVisible, lastVisible] = [0, -1].map((at) => {
      stack.scrollTop = at === 0 ? 0 : stack.scrollHeight;
      const b = rows.at(at)?.getBoundingClientRect();
      return b !== undefined && b.top >= 0 && b.bottom <= innerHeight;
    });
    stack.scrollTop = 0;
    return { scrollable, firstVisible, lastVisible, rows: rows.length };
  });
  check(col.scrollable, `${tag}: the content column scrolls (SPEC 6.5)`);
  check(
    col.rows === 5 && col.firstVisible === true,
    `${tag}: the first spine row is in the window at the top of the column`,
  );
  check(
    col.lastVisible === true,
    `${tag}: the last spine row is in the window when the column is scrolled to the bottom`,
  );
}

/**
 * Touch targets: a coarse pointer (CDP emulation) gives each spine row and utility label at least 48 px (SPEC §10).
 * Emulation.setEmulatedMedia leaves pointer and hover unchanged in this Chrome; touch emulation makes both media queries coarse.
 * @param {BrowserContext} ctx
 * @param {Page} page
 * @param {string} tag
 */
export async function checkTouch(ctx, page, tag) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.waitForTimeout(400);
  const touch = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.pl-menu.paused .pl-spine .pl-row, .pl-menu.paused .pl-util')];
    const heights = els.map((el) => el.getBoundingClientRect().height);
    const small = els
      .map((el, i) => ({ label: (el.textContent ?? '').trim().split('\n')[0]?.slice(0, 28) ?? '', h: heights[i] ?? 0 }))
      .filter((t) => t.h < 48);
    return {
      coarse: matchMedia('(pointer: coarse)').matches,
      count: els.length,
      small,
      min: heights.length > 0 ? Math.min(...heights) : 0,
    };
  });
  check(touch.coarse, `${tag}: the coarse pointer emulation applies`);
  console.log(`info ${tag}: ${touch.count} touch targets, shortest ${touch.min.toFixed(1)} px`);
  const short = touch.small.map((t) => `${t.label} ${t.h.toFixed(0)} px`).join(', ');
  check(
    touch.count > 0 && touch.small.length === 0,
    `${tag}: every row and utility label is 48 px tall or more${short === '' ? '' : ` (short: ${short})`}`,
  );
}
