// The HUD of a campaign game for `tools/menu-matrix.mjs` (ticket #39, SPEC §5.12). Real clicks and keys. The phone layout is the one below
// 48em (ui.css, Hud.tsx's `phoneLayout`): one top tab, the speed steps on a tap, the power bill and the machine status in the menu, and the
// Lens branch on the dock. This part starts the game and checks the bar, the pause and the speed.
import { check, checkNoPageError } from './menu-matrix-check.mjs';
import { outDir } from './menu-matrix-config.mjs';
import { lenses, menu } from './menu-matrix-hud-menu.mjs';
import { fits, openAnyway, visible } from './menu-matrix-page.mjs';

/** @typedef {import('playwright-core').Page} Page */

/** True when the GPU draws (a software renderer fails the check). */
const gpuDraws = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const renderer = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const e = g?.getExtension('WEBGL_debug_renderer_info');
    return e ? String(g?.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  const software = /swiftshader|llvmpipe|software/iu.test(renderer);
  check(!software, `${tag}: the GPU draws the board (renderer ${renderer})`);
  return !software;
};

/** The welcome card holds the clock and dims the board: its own Skip ends it, so the HUD is live. */
const skipTutorial = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  await page.evaluate(async () => {
    for (let i = 0; i < 80; i += 1) {
      const skip = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Skip');
      if (skip) {
        skip.click();
        return;
      }
      const dialog = document.querySelector('button.dlg');
      if (dialog instanceof HTMLElement) {
        dialog.click();
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
    }
  });
  try {
    await page.waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, { timeout: 15_000 });
  } catch {
    // the check that follows reports it
  }
  check(
    (await page.locator('.modal-back.dlg-back').count()) === 0,
    `${tag}: the tutorial card is skipped (the clock runs)`,
  );
};

/** A campaign game: New game, Campaign, Start (the same two clicks as the new-game screen says). */
const startCampaign = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  await page.getByRole('button', { name: /^New game/u }).click();
  await page.locator('.pl-val', { hasText: /^Campaign$/u }).click();
  await page.getByRole('button', { name: /^Start$/u }).click();
  await page.waitForSelector('header.hud', { timeout: 60_000 });
  // the first frame frames the room again (shot.mjs waits for the same): a click before it would hit the room, not the HUD
  await page.waitForFunction(() => globalThis.__board?.renderer.domElement.style.pointerEvents !== 'none', null, {
    timeout: 60_000,
  });
  await page.waitForTimeout(2500);
  await skipTutorial(page, tag);
};

/** The controls of the bar and the rail. The HUD mounts after the skip: each control gets a little time before it counts as missing. */
const bar = async (/** @type {Page} */ page, /** @type {string} */ tag, /** @type {boolean} */ phone) => {
  check(await visible(page, '[aria-label="Menu"]'), `${tag}: the Menu button is on the bar`);
  check(await visible(page, '.speedctl .pp'), `${tag}: the pause button is on the bar`);
  check(await visible(page, '[data-hud="money"]'), `${tag}: the money is on the bar`);
  check(await visible(page, '.hud-center .lvl'), `${tag}: the level is on the bar`);
  if (phone) {
    check(!(await visible(page, '.hud-sys')), `${tag}: the machine status is not on the top tab (it is in the menu)`);
    check(
      !(await visible(page, '[data-hud="bill"]')),
      `${tag}: the power bill chip is not on the top tab (it is in the menu)`,
    );
    check((await page.locator('.speedctl .zs').count()) === 0, `${tag}: the slow-motion button is not on the rail`);
  } else {
    check(await visible(page, '.speedctl .zs'), `${tag}: the slow-motion button is on the rail`);
    check(await visible(page, '[data-hud="bill"]'), `${tag}: the power bill chip is on the bar`);
  }
};

/** Pause: a click on the button, then Space (PauseKey) both toggle it. */
const pause = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const label = async () => page.locator('.speedctl .pp').getAttribute('aria-label');
  const before = await label();
  await page.click('.speedctl .pp');
  await page.waitForTimeout(150);
  const after = await label();
  check(after !== before, `${tag}: the pause button toggles (${String(before)} -> ${String(after)})`);
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  check((await label()) === before, `${tag}: Space toggles the pause back (${String(await label())})`);
};

const speedOn = async (/** @type {Page} */ page) =>
  page.evaluate(() => document.querySelector('.speeds button.on')?.textContent.trim() ?? '');

/** A phone tap steps to the next speed. */
const speedTap = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const before = await speedOn(page);
  await page.locator('.speeds').click();
  await page.waitForTimeout(150);
  const after = await speedOn(page);
  check(
    before !== '' && after !== '' && before !== after,
    `${tag}: a tap on the speed steps to the next one (${before} -> ${after})`,
  );
};

/** The desktop rail runs the speed it is clicked on, and closes. */
const speedRail = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const rail = page.locator('.speeds');
  await rail.hover();
  const buttons = rail.locator('button');
  const last = buttons.nth((await buttons.count()) - 1);
  const text = await last.textContent();
  const lastLabel = text.trim();
  await last.click();
  await page.waitForTimeout(150);
  check((await speedOn(page)) === lastLabel, `${tag}: the rail runs the speed clicked (${lastLabel})`);
  check((await page.locator('.speedctl.open').count()) === 0, `${tag}: picking a speed closes the rail`);
};

export async function hudScreen(
  /** @type {import('playwright-core').Browser} */ browser,
  /** @type {import('./menu-matrix-page.mjs').Viewport} */ vp,
) {
  const tag = `hud ${vp.name} ${vp.w}x${vp.h}`;
  const phone = vp.w <= 768; // (48em)
  const { ctx, page, errors } = await openAnyway(browser, vp);
  if (!(await gpuDraws(page, tag))) {
    await ctx.close();
    return;
  }
  await startCampaign(page, tag);
  await bar(page, tag, phone);
  await fits(page, tag);
  await page.screenshot({ path: `${outDir}/hud-${vp.name}-game.png` });
  await pause(page, tag);
  await (phone ? speedTap(page, tag) : speedRail(page, tag));
  await menu(page, vp, phone);
  await lenses(page, vp, phone);
  await fits(page, `${tag} lens`);
  checkNoPageError(errors, tag);
  await ctx.close();
}
