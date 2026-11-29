// The browser side of `tools/scene-coverage.mjs`: the server, the browser and the way to each screen.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox } from 'playwright-core';

/** @typedef {{ url: string, prod: boolean }} Target */
/** @typedef {import('playwright-core').Page} Page */

/** @param {string} url */
async function answers(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

/** `vite build`; the run ends when it fails. */
async function buildGame() {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' });
  /** @type {Promise<number | null>} */
  const exited = new Promise((resolve) => {
    child.on('exit', resolve);
  });
  const status = await exited;
  if (status !== null && status !== 0) {
    console.error('the build failed');
    process.exit(1);
  }
}

/**
 * The dev server or the preview server must answer: this starts the one the run needs. `null` when one answers already.
 * @param {Target} target
 * @param {number} port
 */
export async function startServer({ url, prod }, port) {
  if (await answers(url)) {
    return null;
  }
  if (prod) {
    await buildGame();
  }
  const server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', ...(prod ? ['preview'] : []), '--port', String(port), '--strictPort'],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 100 && !(await answers(url)); i++) {
    await sleep(300);
  }
  if (!(await answers(url))) {
    console.error(`no server at ${url}`);
    server.kill();
    process.exit(1);
  }
  return server;
}

/**
 * Chrome on the real GPU, or Firefox with WebGL forced on (as shot.mjs).
 * @param {boolean} useFirefox
 */
export async function launch(useFirefox) {
  if (useFirefox) {
    return firefox.launch({ headless: true, firefoxUserPrefs: { 'webgl.force-enabled': true } });
  }
  const chromePath = process.env.CHROME_PATH;
  return chromium.launch({
    headless: true,
    ...(chromePath !== undefined && chromePath !== '' ? { executablePath: chromePath } : { channel: 'chrome' }),
    args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  });
}

/**
 * The menu, booted: every row enabled (the rows stay disabled "after loading").
 * @param {Page} page
 * @param {string} url
 */
async function openMenu(page, url) {
  await page.goto(url);
  await page.waitForSelector('.pl-row', { timeout: 60_000 });
  await page.waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, {
    timeout: 90_000,
  });
  await page.waitForTimeout(900);
}

/**
 * The picture is steady: the workshop has loaded (its "Loading" note is gone) and the screen has faded in.
 * @param {Page} page
 */
async function settled(page) {
  await page
    .waitForFunction(() => !document.body.textContent.includes('Loading the workshop'), null, { timeout: 120_000 })
    .catch(() => {
      /* the note stays: measure what is there */
    });
  await page.waitForTimeout(2500);
}

/**
 * Opens each screen; resolves when it should be steady. The HUD is measured after its welcome card is skipped.
 * @type {Record<'hud' | 'build' | 'gallery', (page: Page, target: Target) => Promise<void>>}
 */
export const SCENES = {
  async hud(page, { url, prod }) {
    await openMenu(page, url);
    await page.click('.pl-row:has-text("New game")');
    await page.click('.pl-val:has-text("Sandbox")');
    await page.click('button:has-text("Start")');
    // a production build has no dev hook: wait for the canvas
    await (prod
      ? page.waitForSelector('canvas', { timeout: 60_000 })
      : page.waitForFunction(() => Boolean(globalThis.__board), null, { timeout: 60_000 }));
    await page.waitForSelector('header.hud', { timeout: 60_000 }).catch(() => {
      /* no HUD header: the coverage shows it */
    });
    await page.waitForTimeout(prod ? 9000 : 4000);
    const skip = page.locator('button', { hasText: /^Skip$/u });
    if ((await skip.count()) > 0) {
      await skip.first().click();
      await page.waitForTimeout(1500);
    }
  },
  async build(page, { url }) {
    await openMenu(page, url);
    await page.click('.pl-row:has-text("Build my PC")');
    await page.waitForSelector('.bld-foot', { timeout: 60_000 });
    await settled(page);
  },
  async gallery(page, { url }) {
    await openMenu(page, url);
    await page.click('.pl-row:has-text("Gallery")');
    await page.waitForSelector('.gallery .bld-tile', { timeout: 60_000 });
    await settled(page);
  },
};
