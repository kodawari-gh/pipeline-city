// Screen 04 (New game) of `tools/menu-matrix.mjs`: ticket #37, SPEC §5.4. Run at every viewport, with and without an autosave.
import { check, checkNoPageError } from './menu-matrix-check.mjs';
import { RED, outDir } from './menu-matrix-config.mjs';
import { bodyText, colourOf, fits, openMenu, settle } from './menu-matrix-page.mjs';

/** @typedef {import('playwright-core').Page} Page */

/** Opens the screen, checks its hero button and its warning, and gives the hero. */
const heroOf = async (/** @type {Page} */ page, /** @type {string} */ tag, /** @type {boolean} */ withSave) => {
  await page.getByRole('button', { name: /^New game/u }).click();
  const hero = page.getByRole('button', { name: withSave ? /^Replace save and start/u : /^Start$/u });
  await settle(hero);
  check((await hero.count()) === 1, `${tag}: the hero reads ${withSave ? '"Replace save and start"' : '"Start"'}`);
  const colour = await colourOf(page, withSave ? 'Replace save and start' : 'Start');
  check(
    withSave ? colour === RED : colour !== RED,
    `${tag}: the hero label is ${withSave ? 'red' : 'not red'} (${String(colour)})`,
  );
  const body = await bodyText(page);
  check(
    withSave === /Overwrites your autosave: Level \d+ · \$[\d,]+/u.test(body),
    `${tag}: the warn meta names the autosave only when a save exists`,
  );
  return hero;
};

const backAndAgain = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  await page.getByRole('button', { name: /^← Back/u }).click();
  await page.waitForTimeout(300);
  check(await page.getByRole('button', { name: /^New game/u }).isVisible(), `${tag}: Back returns to the main menu`);
  await page.getByRole('button', { name: /^New game/u }).click();
};

export async function newGameScreen(
  /** @type {import('playwright-core').Browser} */ browser,
  /** @type {import('./menu-matrix-page.mjs').Viewport} */ vp,
  /** @type {boolean} */ withSave,
) {
  const { ctx, page, errors } = await openMenu(browser, vp, withSave);
  const tag = `${vp.name} ${vp.w}x${vp.h} 04 ${withSave ? 'with save' : 'no save'}`;
  const hero = await heroOf(page, tag, withSave);
  await fits(page, tag);
  await page.screenshot({ path: `${outDir}/04-new-game-${withSave ? 'save' : 'nosave'}-${vp.name}.png` });
  if (!withSave) {
    await backAndAgain(page, tag);
  }
  // two clicks reach the game: the hero starts it, and no second question appears
  await hero.first().click();
  await page.waitForTimeout(400);
  const asked = /Replace and start|Discard and start|This (?:replaces|discards)/u.test(await bodyText(page));
  check(!asked, `${tag}: the hero starts the game with no second confirm`);
  checkNoPageError(errors, tag);
  await ctx.close();
}
