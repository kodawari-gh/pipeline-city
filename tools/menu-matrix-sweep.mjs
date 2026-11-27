// The menu sweep of `tools/menu-matrix.mjs`: at each viewport the loading screen (03) and the booted menu (02), its layout and its keys
// (SPEC §10), then the screens 04, 05 and Settings.
import { check, checkNoPageError } from './menu-matrix-check.mjs';
import { outDir, PROD, url, VIEWPORTS } from './menu-matrix-config.mjs';
import { loadScreen } from './menu-matrix-load.mjs';
import { newGameScreen } from './menu-matrix-newgame.mjs';
import { loadFixture, overlapOf, watched } from './menu-matrix-page.mjs';
import { settingsScreen } from './menu-matrix-settings.mjs';

/** @typedef {import('playwright-core').Browser} Browser */
/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('./menu-matrix-page.mjs').Viewport} Viewport */

/** Screens 03 and 02: the menu while the world loads, then booted. Leaves their screenshots. */
const boot = async (/** @type {Page} */ page, /** @type {Viewport} */ vp) => {
  await page.goto(url);
  // 03: the menu shows over the boot screen while the world loads; Build my PC and Gallery are disabled
  await page.waitForSelector('.pl-menu', { timeout: 30_000 });
  const loading = await page.evaluate(() => document.querySelector('.pl-menu')?.classList.contains('loading') ?? false);
  if (loading) {
    await page.waitForTimeout(800); // the menu's 0.6 s fade-in
    await page.screenshot({ path: `${outDir}/03-loading-${vp.name}.png` });
  }
  console.log(
    `info ${vp.name} ${vp.w}x${vp.h}: loading screen ${loading ? 'seen (03)' : 'not seen (booted before the first poll)'}`,
  );

  // 02: booted, the rows enabled
  try {
    await page.waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, {
      timeout: 90_000,
    });
  } catch {
    // a row that stays disabled shows in the checks that follow
  }
  await page.waitForTimeout(900); // the menu's fade-in
  await page.screenshot({ path: `${outDir}/02-menu-${vp.name}.png` });
};

/** No control outside the viewport, no page scroll, and rows and utility lines do not overlap. */
const layout = async (/** @type {Page} */ page, /** @type {string} */ label) => {
  const geo = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.pl-row, .pl-util, .pl-title, .pl-hints, .pl-tp')].map((e) => {
      const r = e.getBoundingClientRect();
      return { t: e.className || e.tagName, x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
    });
    return { boxes, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth };
  });
  const outside = geo.boxes.filter((b) => b.x < -1 || b.y < -1 || b.r > geo.vw + 1 || b.b > geo.vh + 1);
  check(
    outside.length === 0,
    `${label}: no control outside the viewport${outside.length > 0 ? ` (${outside.map((b) => b.t).join(', ')})` : ''}`,
  );
  check(geo.sw <= geo.vw + 1, `${label}: no horizontal page scroll (${geo.sw} <= ${geo.vw})`);
  const overlap = overlapOf(geo.boxes.filter((b) => /pl-row|pl-util\b|pl-utils/u.test(b.t)));
  check(overlap === null, `${label}: rows do not overlap${overlap === null ? '' : ` (${overlap})`}`);
};

const focusedGroup = async (/** @type {Page} */ page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el instanceof HTMLElement ? (el.dataset.group ?? null) : null;
  });

/** ↓ moves the chip to the next row; a mouse move at once does not move it back; after one second it may. */
const arrows = async (/** @type {Page} */ page, /** @type {string} */ label) => {
  await page.focus('.pl-row');
  const before = await focusedGroup(page);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  const afterKey = await focusedGroup(page);
  check(
    before !== null && afterKey !== before,
    `${label}: ArrowDown moves focus (${String(before)} -> ${String(afterKey)})`,
  );
  const hoverTarget = await page.locator('.pl-row').first().boundingBox();
  if (hoverTarget) {
    await page.mouse.move(hoverTarget.x + 4, hoverTarget.y + 4);
  }
  await page.waitForTimeout(100);
  // the chip is `pl-chip`: on a row, or on the utility tag (whose group is the one after the last row)
  const chipNow = await page.evaluate(() => {
    const row = document.querySelector('.pl-row.pl-chip');
    if (row instanceof HTMLElement) {
      return row.dataset.group ?? null;
    }
    return document.querySelector('.pl-util-tag.pl-chip') ? String(document.querySelectorAll('.pl-row').length) : null;
  });
  check(
    chipNow === afterKey,
    `${label}: mouse does not steal focus within 1 s of a key (chip ${String(chipNow)}, focus ${String(afterKey)})`,
  );
};

/** The text-control rule (SPEC §10): the focused utility button is underlined in cyan, and the chip sits on the utility line. */
const utility = async (/** @type {Page} */ page, /** @type {string} */ label) => {
  for (let k = 0; k < 6; k += 1) {
    if (await page.evaluate(() => document.activeElement?.classList.contains('pl-util') ?? false)) {
      break;
    }
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(50);
  }
  const util = await page.evaluate(() => {
    const el = document.activeElement;
    return {
      isUtil: Boolean(el?.classList.contains('pl-util')),
      underline: el ? getComputedStyle(el).textDecorationLine : '',
      chip: Boolean(document.querySelector('.pl-util-tag.pl-chip')),
    };
  });
  check(
    util.isUtil && util.underline.includes('underline') && util.chip,
    `${label}: focused utility is underlined and the chip is on the utility line (focus on utility ${String(util.isUtil)}, underline "${util.underline}", chip ${String(util.chip)})`,
  );
};

/** Screens 03 and 02 in their own context, with their checks. */
const menuScreen = async (/** @type {Browser} */ browser, /** @type {Viewport} */ vp) => {
  const label = `${vp.name} ${vp.w}x${vp.h}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const { page, errors } = await watched(ctx);
  await boot(page, vp);
  await layout(page, label);
  await arrows(page, label);
  await utility(page, label);
  checkNoPageError(errors, label);
  await ctx.close();
};

/** True when the save fixture loaded. */
const hasFixture = async (/** @type {Browser} */ browser) => {
  // (the fixture imports the game from the source, so a production build, which has none, skips the save screens)
  if (PROD) {
    return false;
  }
  try {
    await loadFixture(browser);
    return true;
  } catch {
    return false;
  }
};

/** Screens 04 and 05, each with a save and without one. */
const saveScreens = async (/** @type {Browser} */ browser, /** @type {Viewport} */ vp) => {
  await newGameScreen(browser, vp, true);
  await newGameScreen(browser, vp, false);
  await loadScreen(browser, vp, true);
  await loadScreen(browser, vp, false);
};

export async function sweep(/** @type {Browser} */ browser) {
  const saved = await hasFixture(browser);
  // HUD_ONLY=1: skip the menu sweep (the HUD section still runs), for a quick run of the HUD checks
  const skip = (process.env.HUD_ONLY ?? '') !== '';
  for (const vp of skip ? [] : VIEWPORTS) {
    await menuScreen(browser, vp);
    if (saved) {
      await saveScreens(browser, vp);
    } else {
      console.log(`info ${vp.name} ${vp.w}x${vp.h}: no save fixture (dev source only): screens 04 and 05 skipped`);
    }
    await settingsScreen(browser, vp);
  }
}
