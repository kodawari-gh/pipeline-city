// What the menu screens of `tools/menu-matrix.mjs` share: the booted menu in a new context (with the save fixture or without it), the
// layout checks and the colour of a text.
import { check } from './menu-matrix-check.mjs';
import { SAVE_AT_KEY, SAVE_KEY, url } from './menu-matrix-config.mjs';

/** @typedef {import('playwright-core').Browser} Browser */
/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ w: number, h: number, name: string }} Viewport */
/** @typedef {{ t: string, x: number, y: number, r: number, b: number }} Box */

// The save comes from the dev server (the game module is imported in the page), so the script needs no fixture file.
/** @type {unknown} */
let fixture = null;

export async function loadFixture(/** @type {Browser} */ browser) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(url);
  fixture = await p.evaluate(async () => {
    const m = await import('/src/worker/game/game.ts');
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- the JSON round trip gives the save as the game stores it
    return /** @type {unknown} */ (JSON.parse(JSON.stringify(new m.Game({ seed: 7 }).toSave())));
  });
  await ctx.close();
}

/** The save fixture as a save file holds it. */
export const fixtureText = () => JSON.stringify(fixture);

/** What the player reads on the page. */
export const bodyText = async (/** @type {Page} */ page) =>
  // oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText: a title is upper case by CSS, and a label and its value have no space between them in the text content
  page.evaluate(() => document.body.innerText);

/** Waits up to 5 s for the first of these. True when it showed. */
export const settle = async (/** @type {import('playwright-core').Locator} */ locator) => {
  try {
    await locator.first().waitFor({ timeout: 5000 });
    return true;
  } catch {
    return false; // the check that follows reports it
  }
};

/** Waits up to 8 s for the element to show. True when it did. */
export const visible = async (/** @type {Page} */ page, /** @type {string} */ selector) => {
  try {
    await page.locator(selector).first().waitFor({ state: 'visible', timeout: 8000 });
    return true;
  } catch {
    return false;
  }
};

/** A new page of the context that collects its page errors. */
export const watched = async (/** @type {import('playwright-core').BrowserContext} */ ctx) => {
  const page = await ctx.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
  });
  return { page, errors };
};

const booted = async (/** @type {Page} */ page) => {
  await page.waitForSelector('.pl-row', { timeout: 30_000 });
  // (the menu rows stay disabled until the loader finishes: "after loading"). A boot that does not finish fails the run here, with the reason.
  try {
    await page.waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, {
      timeout: 90_000,
    });
  } catch (error) {
    const [first] = String(error instanceof Error ? error.message : error).split('\n');
    throw new Error(`the boot did not finish: menu rows still disabled after 90 s (${url}). ${first}`, {
      cause: error,
    });
  }
  await page.waitForTimeout(900);
};

export async function openMenu(
  /** @type {Browser} */ browser,
  /** @type {Viewport} */ vp,
  /** @type {boolean} */ withSave,
) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  if (withSave) {
    await ctx.addInitScript(
      (/** @type {{ key: string, atKey: string, save: string, at: number }} */ { key, atKey, save, at }) => {
        localStorage.setItem(key, save);
        localStorage.setItem(atKey, String(at));
      },
      { key: SAVE_KEY, atKey: SAVE_AT_KEY, save: fixtureText(), at: Date.now() - 2 * 3600e3 },
    );
  }
  const { page, errors } = await watched(ctx);
  await page.goto(url);
  await booted(page);
  return { ctx, page, errors };
}

/** As openMenu with no save, for the HUD and the Gallery: rows that stay disabled do not stop the run. */
export async function openAnyway(/** @type {Browser} */ browser, /** @type {Viewport} */ vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const { page, errors } = await watched(ctx);
  await page.goto(url);
  await page.waitForSelector('.pl-row', { timeout: 30_000 });
  try {
    await page.waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, {
      timeout: 90_000,
    });
  } catch {
    // a row that stays disabled shows in the checks that follow
  }
  return { ctx, page, errors };
}

/** The first two boxes that lie over each other, or null. */
export const overlapOf = (/** @type {Box[]} */ boxes) => {
  for (const [i, a] of boxes.entries()) {
    const c = boxes.slice(i + 1).find((o) => a.x < o.r - 0.5 && o.x < a.r - 0.5 && a.y < o.b - 0.5 && o.y < a.b - 0.5);
    if (c) {
      return `${a.t} / ${c.t}`;
    }
  }
  return null;
};

/** Nothing outside the viewport, no page scroll, no two buttons over each other. */
export async function fits(/** @type {Page} */ page, /** @type {string} */ label) {
  const geo = await page.evaluate(() => {
    // (a screen over the menu leaves the menu inert and hidden: its buttons are not on the page the player sees)
    const boxes = [...document.querySelectorAll('button')]
      .filter((e) => e.getClientRects().length > 0 && !e.closest('[inert]'))
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { t: e.textContent.trim().slice(0, 24), x: r.left, y: r.top, r: r.right, b: r.bottom };
      });
    return { boxes, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth };
  });
  const outside = geo.boxes.filter((b) => b.x < -1 || b.y < -1 || b.r > geo.vw + 1 || b.b > geo.vh + 1);
  check(
    outside.length === 0,
    `${label}: no button outside the viewport${outside.length > 0 ? ` (${outside.map((b) => b.t).join(', ')})` : ''}`,
  );
  check(geo.sw <= geo.vw + 1, `${label}: no horizontal page scroll (${geo.sw} <= ${geo.vw})`);
  const overlap = overlapOf(geo.boxes);
  check(overlap === null, `${label}: buttons do not overlap${overlap === null ? '' : ` (${overlap})`}`);
}

/** The colour of the text leaf that starts with `start` (what the player reads). */
export const colourOf = async (/** @type {Page} */ page, /** @type {string} */ start) =>
  page.evaluate((t) => {
    const leaf = [...document.querySelectorAll('body *')].find(
      (e) => e.childElementCount === 0 && (e.textContent ?? '').trim().startsWith(t),
    );
    return leaf ? getComputedStyle(leaf).color : null;
  }, start);
