// Screen 05 (Load confirm) of `tools/menu-matrix.mjs`: ticket #37, SPEC §5.5. Run at every viewport, with and without an autosave.
import { check, checkNoPageError } from './menu-matrix-check.mjs';
import { RED, outDir } from './menu-matrix-config.mjs';
import { bodyText, colourOf, fits, fixtureText, openMenu, settle } from './menu-matrix-page.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ x: number, y: number } | null | undefined} Point */

const pickFile = async (/** @type {Page} */ page, /** @type {string} */ name, /** @type {string} */ text) =>
  page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });

/** The question's text: its title, its two save lines and its key hints. */
const questionText = async (/** @type {Page} */ page, /** @type {string} */ tag, /** @type {boolean} */ withSave) => {
  const body = await bodyText(page);
  check(/load this\s*game\?/iu.test(body), `${tag}: title "Load this game?"`);
  check(
    withSave ? /SAVE\s*Level \d+ · \$/u.test(body) : /SAVE\s*none/u.test(body),
    `${tag}: SAVE line ${withSave ? 'shows the autosave' : 'reads "none"'}`,
  );
  check(/FILE\s*Level \d+ · \$/u.test(body), `${tag}: FILE line shows the file`);
  // (the key hints are hidden on a phone: the touch screen has no keys)
  const hintsShown = await page.evaluate(() => {
    const h = document.querySelector('.loadconfirm .pl-hints');
    return h !== null && getComputedStyle(h).display !== 'none';
  });
  check(
    !hintsShown || /choose\s*Enter confirm\s*Esc cancel/u.test(body),
    `${tag}: a displayed hint line has its text (shown ${hintsShown})`,
  );
};

const focusAndColour = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const focused = await page.evaluate(() => (document.activeElement?.textContent ?? '').trim());
  check(focused.startsWith('Cancel'), `${tag}: Cancel has focus (${focused})`);
  const colour = await colourOf(page, 'Replace save and load');
  check(colour === RED, `${tag}: the hero label is red (${String(colour)})`);
};

const atY = (/** @type {Point} */ p, /** @type {number} */ y) => Boolean(p) && Math.abs((p?.y ?? 0) - y) <= 2;

/** SPEC §5.5 positions, read as the top-left of each item, within 2 px. */
const positions = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const [save, cancel, wb] = await page.evaluate(() => {
    const leaf = [...document.querySelectorAll('body *')].find(
      (e) => e.childElementCount === 0 && (e.textContent ?? '').trim().startsWith('SAVE'),
    );
    const buttons = [...document.querySelectorAll('button')];
    const rows = ['Cancel', 'Replace save and load'].map((start) =>
      buttons.find((b) => b.textContent.trim().startsWith(start)),
    );
    return [leaf, ...rows].map((el) => {
      if (!el) {
        return null;
      }
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top };
    });
  });
  check(
    atY(save, 560) && Math.abs((save?.x ?? 0) - 165) <= 2,
    `${tag}: SAVE line at 165, 560 (${String(save?.x)}, ${String(save?.y)})`,
  );
  check(atY(cancel, 803), `${tag}: Cancel row at y 803 (${String(cancel?.y)})`);
  check(atY(wb, 864), `${tag}: Replace row at y 864 (${String(wb?.y)})`);
};

/** An unreadable file: no question, the toast names the problem. */
const unreadable = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  await page.getByRole('button', { name: /^Cancel/u }).click();
  await page.waitForTimeout(200);
  await pickFile(page, 'bad.json', 'not json');
  await page.waitForTimeout(300);
  const after = await bodyText(page);
  check(
    after.includes('not a Pipeline City save') && !/load this\s*game\?/iu.test(after),
    `${tag}: an unreadable file gives a toast and no question`,
  );
};

export async function loadScreen(
  /** @type {import('playwright-core').Browser} */ browser,
  /** @type {import('./menu-matrix-page.mjs').Viewport} */ vp,
  /** @type {boolean} */ withSave,
) {
  const { ctx, page, errors } = await openMenu(browser, vp, withSave);
  const tag = `${vp.name} ${vp.w}x${vp.h} 05 ${withSave ? 'with save' : 'no save'}`;
  await pickFile(page, 'save.json', fixtureText());
  const replace = page.getByRole('button', { name: /^Replace save and load/u });
  await settle(replace);
  await page.waitForTimeout(900); // the menu fades in
  check((await replace.count()) === 1, `${tag}: the Load confirm screen shows "Replace save and load"`);
  await questionText(page, tag, withSave);
  await focusAndColour(page, tag);
  if (vp.name === 'desktop') {
    await positions(page, tag);
  }
  await fits(page, tag);
  await page.screenshot({ path: `${outDir}/05-load-confirm-${withSave ? 'save' : 'nosave'}-${vp.name}.png` });
  if (withSave) {
    await unreadable(page, tag);
  }
  checkNoPageError(errors, tag);
  await ctx.close();
}
