// The Settings screen of `tools/menu-matrix.mjs` (ticket #38, SPEC §5.6): one screen for the picture and the interface. Tab moves to the
// rail, ← → move between tabs, ↓ to a row, ↑ ↓ between rows, ← → change a value. Peek hides it while held (mouse, keyboard, touch). Back
// and Esc return to the menu. The frame readout is never red.
import { check, checkNoPageError } from './menu-matrix-check.mjs';
import { RED, outDir } from './menu-matrix-config.mjs';
import { fits, openMenu, settle } from './menu-matrix-page.mjs';

/** @typedef {import('playwright-core').Page} Page */

const focused = async (/** @type {Page} */ page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return {
      role: el?.getAttribute('role'),
      text: (el?.textContent ?? '').trim(),
      row: el instanceof HTMLElement ? el.dataset.row : undefined,
      now: el?.getAttribute('aria-valuenow'),
    };
  });

const peeking = async (/** @type {Page} */ page) =>
  page.evaluate(() => document.querySelector('.pl-menu.settings')?.classList.contains('peek') ?? false);

const openSettings = async (/** @type {Page} */ page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await settle(dialog);
  return dialog;
};

/** The keys: from the rail to a tab, to a row, along its value and to the next row. */
const keys = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  let f = await focused(page);
  check(f.role === 'tab' && f.text.includes('Quality'), `${tag}: the rail takes the focus on Quality (${f.text})`);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(80);
  const selected = await page.evaluate(
    () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim() ?? '',
  );
  check(selected.includes('Display'), `${tag}: ArrowRight moves to the next tab (${selected})`);
  await page.keyboard.press('ArrowDown');
  f = await focused(page);
  check(f.row === '0', `${tag}: ArrowDown moves from the rail to the first row`);
  // Display, row 0: Render scale is a slider, so ArrowRight raises it
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(80);
  const f2 = await focused(page);
  check(
    Number(f2.now) > Number(f.now),
    `${tag}: ArrowRight raises the render scale (${String(f.now)} -> ${String(f2.now)})`,
  );
  await page.keyboard.press('ArrowDown');
  f = await focused(page);
  check(f.row === '1', `${tag}: ArrowDown moves to the next row`);
};

/** Holds, reads whether the screen is hidden, lets go, and checks that it was hidden and is back. */
const peek = async (
  /** @type {Page} */ page,
  /** @type {{ down: () => Promise<unknown>, up: () => Promise<unknown> }} */ hold,
  /** @type {string} */ what,
) => {
  await hold.down();
  await page.waitForTimeout(80);
  const held = await peeking(page);
  await hold.up();
  await page.waitForTimeout(80);
  check(held && !(await peeking(page)), what);
};

const touch = (/** @type {Page} */ page) => ({
  down: async () =>
    page.evaluate(() =>
      document
        .querySelector('.st-peek')
        ?.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerType: 'touch', bubbles: true })),
    ),
  up: async () =>
    page.evaluate(() => globalThis.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch' }))),
});

/** Peek: the mouse, the keyboard and a touch each hide the screen while held and show it on release. */
const peeks = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const button = page.locator('.st-peek');
  await button.scrollIntoViewIfNeeded(); // (the list scrolls on a short screen)
  const box = await button.boundingBox();
  if (!box) {
    throw new TypeError('the Peek button has no box');
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const mouse = { down: async () => page.mouse.down(), up: async () => page.mouse.up() };
  await peek(page, mouse, `${tag}: Peek hides the screen while the mouse is held`);
  await button.focus();
  const space = { down: async () => page.keyboard.down(' '), up: async () => page.keyboard.up(' ') };
  await peek(page, space, `${tag}: Peek hides the screen while Space is held`);
  await peek(page, touch(page), `${tag}: Peek hides the screen under a touch`);
};

/** No alarm colour on the frame readout. */
const readout = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  await page.getByRole('tab', { name: /Quality/u }).click();
  await page.waitForTimeout(80);
  const colour = await page.evaluate(() => {
    const el = document.querySelector('.st-now');
    return el ? getComputedStyle(el).color : null;
  });
  check(colour !== null && colour !== RED, `${tag}: the frame readout is shown and not red (${String(colour)})`);
};

/** Back and Esc each close the screen. */
const leave = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await page.getByRole('button', { name: /^← Back/u }).click();
  await page.waitForTimeout(200);
  check(!(await dialog.isVisible()), `${tag}: Back closes the screen`);
  check(
    await page.getByRole('button', { name: 'Settings', exact: true }).isVisible(),
    `${tag}: Back returns to the main menu`,
  );
  await openSettings(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(!(await dialog.isVisible()), `${tag}: Esc closes the screen`);
};

export async function settingsScreen(
  /** @type {import('playwright-core').Browser} */ browser,
  /** @type {import('./menu-matrix-page.mjs').Viewport} */ vp,
) {
  const { ctx, page, errors } = await openMenu(browser, vp, false);
  const tag = `${vp.name} ${vp.w}x${vp.h} settings`;
  const dialog = await openSettings(page);
  check(await dialog.isVisible(), `${tag}: opens from the main menu`);
  await keys(page, tag);
  await peeks(page, tag);
  await readout(page, tag);
  await fits(page, tag);
  await page.screenshot({ path: `${outDir}/06-settings-${vp.name}.png` });
  await leave(page, tag);
  checkNoPageError(errors, tag);
  await ctx.close();
}
