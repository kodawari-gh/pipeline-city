// The checks of the Gallery screen (08), ACCEPTANCE §3 "08 Gallery". The rail lists every category (Router last), each count is the real one
// (the rail's title, the section's heading and the stepper agree), the stepper, Spin and Reset work, the K1 brackets clear the panels and
// sit inside the stage, and no navy covers more than 2 % of the screenshot (SPEC §5.8, ACCEPTANCE §2 "Cyan per screen").
// `tools/menu-matrix.mjs` runs them at the four HUD viewports.
import { readFileSync } from 'node:fs';
import { check } from './menu-matrix-check.mjs';
import { openAnyway, settle } from './menu-matrix-page.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ l: number, t: number, r: number, b: number }} Rect */

/** A new page on the Gallery, opened from the main menu, and its page errors. */
export async function openGallery(
  /** @type {import('playwright-core').Browser} */ browser,
  /** @type {import('./menu-matrix-page.mjs').Viewport} */ vp,
) {
  const { ctx, page, errors } = await openAnyway(browser, vp);
  await page.getByRole('button', { name: /^Gallery/u }).click();
  await page.waitForSelector('.gallery .bld-tile', { timeout: 20_000 });
  await page.waitForTimeout(900);
  return { ctx, page, errors };
}

/** The counts of the shown category: its heading, its tiles, its rail entry and the stepper's text. */
const countsOf = async (/** @type {Page} */ page) =>
  page.evaluate(() => {
    const sec = document.querySelector('.bld-parts section');
    const tab = document.querySelector('.gal-spine .gal-row[aria-current=true]')?.getAttribute('title') ?? '';
    return {
      heading: Number(sec?.querySelector('.bld-sub span')?.textContent),
      tiles: sec?.querySelectorAll('.bld-tile').length ?? 0,
      rail: Number(/\((?<count>\d+)\)$/u.exec(tab)?.groups?.count),
      pos: document.querySelector('.gal-pos')?.textContent ?? '',
    };
  });

/** The first category whose counts disagree, or null. */
const wrongCount = async (/** @type {Page} */ page, /** @type {string[]} */ kinds) => {
  for (const [i, kind] of kinds.entries()) {
    await page.locator('.gal-spine .gal-row').nth(i).click();
    const r = await countsOf(page);
    if (r.heading !== r.tiles || r.rail !== r.tiles || !r.pos.endsWith(`of ${r.tiles}`)) {
      return `${kind} ${JSON.stringify(r)}`;
    }
  }
  return null;
};

/** Every category: its heading count, its rail count and the stepper's "of N" agree with the tiles shown. */
export async function categories(/** @type {Page} */ page, /** @type {string} */ tag) {
  const kinds = await page
    .locator('.gal-spine .gal-row')
    .evaluateAll((ts) => ts.map((t) => t.getAttribute('title').replace(/ \(\d+\)$/u, '')));
  check(
    kinds.includes('Router') && kinds.includes('Case') && kinds.includes('Motherboard'),
    `${tag}: the rail has every category, Router included (${kinds.length})`,
  );
  const bad = await wrongCount(page, kinds);
  check(bad === null, `${tag}: every category's count is the real count${bad === null ? '' : ` (${bad})`}`);
}

/** Next moves to part 2 and Previous back (the first category has more than one part). */
const stepper = async (/** @type {Page} */ page, /** @type {string} */ tag) => {
  const pos = page.locator('.gal-pos');
  const first = await pos.textContent();
  await page.getByRole('button', { name: 'Next part' }).click();
  const second = await pos.textContent();
  await page.getByRole('button', { name: 'Previous part' }).click();
  const back = await pos.textContent();
  check(
    first !== second && back === first,
    `${tag}: the stepper moves through the category (${first.trim()} -> ${second.trim()} -> ${back.trim()})`,
  );
};

/** The stepper moves, Spin toggles its pressed state and Reset runs. */
export async function controls(/** @type {Page} */ page, /** @type {string} */ tag) {
  await stepper(page, tag);
  const spin = page.getByRole('button', { name: 'Spin' });
  const before = await spin.getAttribute('aria-pressed');
  await spin.click();
  const after = await spin.getAttribute('aria-pressed');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  check(before !== after, `${tag}: Spin toggles (${String(before)} -> ${String(after)}) and Reset runs`);
}

/** Settings opens the one Settings screen. True when it opened. Escape then closes it. */
export async function settingsAndEscape(/** @type {Page} */ page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const opened = await settle(page.getByRole('dialog', { name: 'Settings' }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  return opened;
}

/** The boxes of the brackets, the stage and the panels (null when the element is not there). */
const geometry = async (/** @type {Page} */ page) =>
  page.evaluate(() => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- a page function must be self-contained
    const box = (/** @type {string} */ q) => {
      const e = document.querySelector(q);
      if (!e) {
        return null;
      }
      const r = e.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    return {
      frame: box('.gal-brackets'),
      stage: box('.gal-main'),
      panels: ['.bld-bin', '.bld-read', '.gal-side', '.bld-foot'].map((q) => box(q)),
    };
  });

const within = (/** @type {Rect} */ f, /** @type {Rect} */ stage) =>
  f.l >= stage.l - 1 && f.r <= stage.r + 1 && f.t >= stage.t - 1 && f.b <= stage.b + 1;

const overlap = (/** @type {Rect} */ f, /** @type {Rect} */ p) => f.l < p.r && p.l < f.r && f.t < p.b && p.t < f.b;

/** The brackets: inside the stage, clear of the shelf, the summary, the right column and the foot. */
export async function brackets(/** @type {Page} */ page, /** @type {string} */ tag) {
  const { frame, stage, panels } = await geometry(page);
  const inside = frame !== null && stage !== null && within(frame, stage);
  const clash = panels.filter((p) => p !== null && frame !== null && overlap(frame, p)).length;
  check(
    inside && clash === 0 && frame.r - frame.l > 200 && frame.b - frame.t > 150,
    `${tag}: the brackets sit in the stage and clear every panel (${clash} overlaps)`,
  );
}

/** The share of the pixels of a PNG with B - R > 6 and luminance below 0.06 (the navy rule of §5.7). */
const navyShare = async (/** @type {Page} */ page, /** @type {string} */ base64) =>
  page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- a page function must be self-contained
    const lin = (/** @type {number} */ v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    let navy = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [red, green, blue] = [d[i], d[i + 1], d[i + 2]];
      const dark = () => 0.2126 * lin(red / 255) + 0.7152 * lin(green / 255) + 0.0722 * lin(blue / 255) < 0.06;
      if (blue - red > 6 && dark()) {
        navy += 1;
      }
    }
    return navy / (d.length / 4);
  }, base64);

/** No navy (ACCEPTANCE §3 "08 Gallery"): takes the screenshot to `png` and reads it. */
export async function noNavy(/** @type {Page} */ page, /** @type {string} */ tag, /** @type {string} */ png) {
  await page.screenshot({ path: png });
  const share = await navyShare(page, readFileSync(png).toString('base64'));
  check(share <= 0.02, `${tag}: no navy over 2 % of the screenshot (${(share * 100).toFixed(2)} %)`);
}
