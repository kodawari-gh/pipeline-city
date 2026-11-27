// The menu and the lenses of the HUD, for `tools/menu-matrix-hud.mjs`. On a phone the machine status, the power bill, the network, the OS and
// the slow motion are menu rows, and the lenses are a branch of the dock. On the desktop the rows are not there and the lens buttons are on
// the dock.
import { check } from './menu-matrix-check.mjs';
import { outDir } from './menu-matrix-config.mjs';
import { fits, settle, visible } from './menu-matrix-page.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('./menu-matrix-page.mjs').Viewport} Viewport */

const tagOf = (/** @type {Viewport} */ vp) => `hud ${vp.name} ${vp.w}x${vp.h}`;

const menuClosed = async (/** @type {Page} */ page) => (await page.locator('.pl-menu.paused').count()) === 0;

/** Opens the menu and Tools (Paused, SPEC §5.10: these rows sit under Tools, so Tools opens first), and checks the rows. */
const toolsRows = async (/** @type {Page} */ page, /** @type {string} */ tag, /** @type {boolean} */ phone) => {
  await page.click('[aria-label="Menu"]');
  await page.waitForSelector('.pl-menu.paused', { timeout: 5000 });
  await page.locator('.pl-util', { hasText: 'Tools' }).click();
  const rows = [
    ['.menu-info', 'the machine status is'],
    ['.pl-sub-item:has-text("Zoom slow")', 'Zoom slow is'],
    ['.pl-sub-item[title^="Power bill"]', 'the power bill is'],
  ];
  for (const [selector, what] of rows) {
    check(
      (await page.locator(`.pl-sub ${selector}`).count()) === (phone ? 1 : 0),
      `${tag}: ${what} ${phone ? 'a Tools row' : 'not a Tools row'}`,
    );
  }
};

/** The power bill opens its card from the menu (the menu closes); Escape closes the card. */
const billCard = async (/** @type {Page} */ page, /** @type {Viewport} */ vp) => {
  const tag = tagOf(vp);
  await page.click('.pl-sub-item[title^="Power bill"]');
  await settle(page.locator('#bill-pop'));
  check(
    (await visible(page, '#bill-pop')) && (await menuClosed(page)),
    `${tag}: the power bill row opens its card and the menu closes`,
  );
  await fits(page, `${tag} bill`);
  await page.screenshot({ path: `${outDir}/hud-${vp.name}-bill.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.locator('#bill-pop').count()) === 0, `${tag}: Escape closes the power bill card`);
};

export async function menu(/** @type {Page} */ page, /** @type {Viewport} */ vp, /** @type {boolean} */ phone) {
  const tag = tagOf(vp);
  await toolsRows(page, tag, phone);
  await page.screenshot({ path: `${outDir}/hud-${vp.name}-menu.png` });
  if (phone) {
    await billCard(page, vp);
    return;
  }
  // Escape closes the Tools list first, then the menu
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check(await menuClosed(page), `${tag}: Escape closes the menu`);
}

/** Clicks, then waits for the HUD to settle. */
const tap = async (/** @type {Page} */ page, /** @type {string} */ selector) => {
  await page.locator(selector).click();
  await page.waitForTimeout(150);
};

const branchClosed = async (/** @type {Page} */ page) => (await page.locator('.lens-branch.open').count()) === 0;

/** The branch opens from the one Lens button, shows both lenses, and Escape closes it. */
const branch = async (/** @type {Page} */ page, /** @type {Viewport} */ vp) => {
  const tag = tagOf(vp);
  check(
    (await page.locator('.lens-toggle').isVisible()) && !(await visible(page, '[data-hud="lens"]')),
    `${tag}: the dock has one Lens button, the lenses are in its branch`,
  );
  await tap(page, '.lens-toggle');
  check((await page.locator('.lens-branch.open').count()) === 1, `${tag}: the Lens button opens its branch`);
  check(
    (await page.locator('.lens-pop [data-hud="lens"]').isVisible()) &&
      (await page.locator('.lens-pop [data-hud="airflow"]').isVisible()),
    `${tag}: the branch shows Power and Airflow`,
  );
  await page.screenshot({ path: `${outDir}/hud-${vp.name}-lens.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check(await branchClosed(page), `${tag}: Escape closes the branch`);
  check(
    await page.evaluate(() => document.activeElement?.classList.contains('lens-toggle') ?? false),
    `${tag}: Escape gives the focus back to the Lens button`,
  );
};

/** A click outside and a pick close the branch; the Lens button reads the lens that is on. */
const picks = async (/** @type {Page} */ page, /** @type {Viewport} */ vp) => {
  const tag = tagOf(vp);
  const toggleText = async () => {
    const text = await page.locator('.lens-toggle').textContent();
    return text.trim();
  };
  await tap(page, '.lens-toggle');
  await page.mouse.click(vp.w / 2, vp.h * 0.3);
  await page.waitForTimeout(150);
  check(await branchClosed(page), `${tag}: a click outside closes the branch`);
  await tap(page, '.lens-toggle');
  await tap(page, '.lens-pop [data-hud="lens"]');
  check(await branchClosed(page), `${tag}: a pick closes the branch`);
  const on = await toggleText();
  check(
    on.endsWith('Power') && (await page.getAttribute('[data-hud="lens"]', 'aria-pressed')) === 'true',
    `${tag}: the Lens button reads the lens on (Power)`,
  );
  await tap(page, '.lens-toggle');
  await tap(page, '.lens-pop [data-hud="lens"]');
  const off = await toggleText();
  check(off.endsWith('Lens'), `${tag}: the Lens button reads Lens when no lens is on`);
};

/** The desktop dock: the Power lens button, and the P key. */
const dock = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const pressed = async () => page.getAttribute('[data-hud="lens"]', 'aria-pressed');
  check(
    !(await visible(page, '.lens-toggle')) && (await visible(page, '[data-hud="lens"]')),
    `${tag}: the Power lens button is on the dock`,
  );
  await page.click('[data-hud="lens"]');
  await page.waitForTimeout(150);
  check((await pressed()) === 'true', `${tag}: a click turns the Power lens on`);
  await page.keyboard.press('p');
  await page.waitForTimeout(150);
  check((await pressed()) === 'false', `${tag}: the P key turns it off`);
};

/** The phone has the Lens branch on the dock (Escape, a click outside and a pick close it); the desktop has the buttons on the dock. */
export async function lenses(/** @type {Page} */ page, /** @type {Viewport} */ vp, /** @type {boolean} */ phone) {
  if (!phone) {
    await dock(page, tagOf(vp));
    return;
  }
  await branch(page, vp);
  await picks(page, vp);
}
