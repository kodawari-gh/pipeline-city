// The page of `tools/bench3d.mjs`: opens the sandbox, puts the probe in, and sets the graphics through the real panel.
import { DPR, GAME_URL, GPU_RE, H, NEED_TIMERS, PRESET, SCALE, W } from './bench3d-config.mjs';
import { gpuTimers, installProbe } from './bench3d-probe.mjs';

/** @typedef {import('playwright-core').Page} Page */

const ready = () => Boolean(globalThis.__board);
const built = () => Boolean(globalThis.__board?.parts().machine);

const load = async (/** @type {Page} */ page, /** @type {number} */ timeout, /** @type {number} */ settle) => {
  await page.goto(GAME_URL);
  await page.waitForFunction(ready, null, { timeout });
  await page.waitForTimeout(settle);
};

/** A page with the sandbox running, and the errors it throws. @param {import('playwright-core').Browser} browser */
export async function openGame(browser) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('pipeline-city.graphics', JSON.stringify({ fps: 0 }));
  });
  // a cold server transforms every module on the first load and may reload the page for a new dependency: warm it, then start clean
  await load(page, 180_000, 2000);
  await load(page, 60_000, 1500);
  await page.click('text=Sandbox');
  await page.click('button:has-text("Start")');
  await page.waitForFunction(ready, null, { timeout: 30_000 });
  await page.waitForTimeout(3000);
  await page.waitForFunction(built, null, { timeout: 30_000 });
  return { page, errors };
}

/** In the page: the name of the GPU that draws. */
function glRenderer() {
  const g = globalThis.__board?.renderer.getContext() ?? document.createElement('canvas').getContext('webgl2');
  if (!g) {
    throw new Error('no WebGL2 context');
  }
  const e = g.getExtension('WEBGL_debug_renderer_info');
  return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
}

const checkGpu = (/** @type {string} */ gl) => {
  if (/swiftshader|llvmpipe|software/iu.test(gl)) {
    throw new Error('software GL');
  }
  // oxlint-disable-next-line require-unicode-regexp -- the user's own pattern: the u flag would refuse escapes it accepts today
  if (GPU_RE !== '' && !new RegExp(GPU_RE).test(gl)) {
    throw new Error(`--gpu ${GPU_RE} does not match the GL renderer: ${gl}`);
  }
};

/** Puts the probe and the profiler on the page, and checks the GPU. @param {Page} page */
export async function prepare(page) {
  await installProbe(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  const gl = await page.evaluate(glRenderer);
  console.log(`GL renderer: ${gl}`);
  checkGpu(gl);
  const timers = await page.evaluate(gpuTimers);
  console.log(`GPU timers: ${timers ? 'yes' : 'no'}   ${W} x ${H}`);
  if (NEED_TIMERS && !timers) {
    throw new Error('--need-timers: EXT_disjoint_timer_query_webgl2 is missing');
  }
  return { cdp, gl };
}

/** In the page: a render scale of the player's own. @param {number} scale */
async function setScale(scale) {
  const { setGraphic } = await import('/src/app/graphics.ts');
  setGraphic('scale', scale);
}

/** A chosen preset, through the real panel; auto-adjust off, so a slow frame does not change the picture under the numbers. @param {Page} page */
export async function applySettings(page) {
  await page.click('[aria-label=Menu]');
  await page.click('role=menuitem[name=/Settings/]');
  if (PRESET !== '') {
    await page.click(`.pl-menu.settings [role=radiogroup][aria-label=Preset] >> role=radio[name="${PRESET}"i]`);
  }
  await page.click('.pl-menu.settings [role=tab][id=st-tab-display]');
  await page.click('.pl-menu.settings [role=radiogroup][aria-label=Auto-adjust] >> text=Off');
  // a render scale of the player's own over the preset's (the owner plays Medium at 100 %)
  if (SCALE !== '') {
    await page.evaluate(setScale, Number(SCALE));
  }
  await page.click('.pl-menu.settings .pl-back');
  await page.waitForTimeout(800);
}
