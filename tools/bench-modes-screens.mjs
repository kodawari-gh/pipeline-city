// How `tools/bench-modes.mjs` opens a screen of the game in a new page, and the views it measures there.
import * as config from './bench-modes-config.mjs';
import { PROBE } from './bench-modes-probe.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ preset: string; mode: string; warm: boolean }} Screen `warm`: the server has served the game once */

/** In the page: a pointer move each 2 s. */
export function poke() {
  globalThis.__bmPoke = setInterval(() => {
    globalThis.dispatchEvent(new Event('pointermove'));
  }, 2000);
}

/** Before the page's code runs: the preset's stored graphics, the probe and the error log. @param {Page} page @param {string} preset */
async function prepare(page, preset) {
  // `default`: store nothing, so the first-start settings of this device class apply (their frame limit too: read the FPS against it)
  if (preset !== 'default') {
    await page.addInitScript((g) => {
      localStorage.setItem(
        'pipeline-city.graphics',
        JSON.stringify({ ...g, fps: 0, brightness: 1, auto: false, v: 2 }),
      );
    }, config.PRESETS.get(preset));
  }
  for (const install of PROBE) {
    await page.addInitScript(install);
  }
  page.on('pageerror', (e) => {
    console.log('page error:', e.message.slice(0, 200));
  });
}

/** Clicks from the main menu to the screen of `mode`. @param {Page} page @param {string} mode */
async function enter(page, mode) {
  if (mode === 'gallery') {
    await page.click('text=Gallery');
    await page.waitForSelector('.gallery', { timeout: 20_000 });
  }
  if (mode === 'build') {
    await page.click('text=Build my PC');
    await page.waitForSelector('.bld-read', { timeout: 30_000 });
  }
  if (mode.startsWith('game')) {
    await page.click('text=New game');
    await page.waitForSelector('#ng-title', { timeout: 20_000 });
    if (mode === 'game-max') {
      await page.click('.ng-back >> text=Sandbox');
      await page.click('text=Assembled machine');
    } else {
      await page.click('text=No, I know the game');
    }
    await page.click('.ng-back button.primary');
    await page.waitForSelector('header.hud', { timeout: 60_000 });
    await page.waitForTimeout(4000); // (the flight in from the room)
  }
}

/** `--tier`: sets that tier in the page. @param {Page} page */
async function setTier(page) {
  await page.evaluate(
    async ({ tier, keep }) => {
      const graphics = await import('/src/app/graphics.ts');
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the flag's text goes to the game as typed
      graphics.setTier(/** @type {import('/src/app/graphics.ts').Tier} */ (tier));
      if (!keep) {
        graphics.setGraphic('fps', 0);
      }
    },
    { tier: config.TIER, keep: config.KEEP },
  );
}

/**
 * Opens the game in `page` on the screen of `mode`, and lets it settle.
 * @param {import('playwright-core').BrowserContext} context @param {Page} page @param {Screen} screen
 */
export async function open(context, page, { preset, mode, warm }) {
  const url = config.URL_BASE;
  await prepare(page, preset);
  // the tier, not touch, picks the phone's settings
  const phoneDefault = config.PHONE && preset === 'default';
  await page.goto(phoneDefault ? `${url}${url.includes('?') ? '&' : '?'}tier=low` : url);
  await page.waitForSelector('text=Build my PC', { timeout: warm ? 60_000 : 180_000 });
  // (the CDP session is Chrome's: under `--firefox` the CPU slow-down is not set)
  if (config.THROTTLE > 1 && !config.FF) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: config.THROTTLE });
  }
  if (config.TIER !== '') {
    await setTier(page);
  }
  // (a pointer move each 2 s. Builds from before the no-input cap was dropped (e.g. 0305cab, AwayWatch) would hold the loop to 30 fps after 30 s with no input; the pokes keep old and new builds comparable)
  await page.evaluate(poke);
  await enter(page, mode);
  await page.waitForTimeout(4000);
}

/** The wheel zooms in, then out. @param {Page} page */
async function zoom(page) {
  await page.mouse.move(config.W / 2, config.H / 2);
  for (let i = 0; i < 60; i += 1) {
    await page.mouse.wheel(0, i < 30 ? -80 : 80);
    await page.waitForTimeout(40);
  }
}

/** Records one view of the open screen. @param {Page} page @param {string} view */
export async function record(page, view) {
  // (late: stop the pokes, wait 40 s with no input, then measure; the pokes start again after)
  if (view === 'late') {
    await page.evaluate(() => {
      clearInterval(globalThis.__bmPoke);
    });
    await page.waitForTimeout(40_000);
  }
  await page.evaluate(() => globalThis.__bm?.start());
  await (view === 'zoom' ? zoom(page) : page.waitForTimeout(config.MS));
  const sample = await page.evaluate(async () => globalThis.__bm?.stop());
  if (sample === undefined) {
    throw new Error('the page has no probe');
  }
  if (view === 'late') {
    await page.evaluate(poke);
  }
  return sample;
}
