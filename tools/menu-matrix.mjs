// `node tools/menu-matrix.mjs [outDir] [--prod]`: the main menu flows (SPEC screens 02 and 03, and the keys of §10) at five viewports: the 1920 x 1080
// reference, the phone references 390 x 844, 360 x 800 and 412 x 915, and the landscape phone 844 x 390 (the phone layout). For each one it:
//   - waits for the loading screen (03) and then the booted menu (02), and saves a screenshot of each in outDir (default: the scratchpad, not the repo);
//   - fails on a page error, on two rows or buttons that overlap, on a control outside the viewport, or on a page wider than the window;
//   - moves focus with the arrow keys, and checks that a mouse move right after a key press does not move the chip for one second.
//   - for the HUD of a campaign game (ticket #39, SPEC §5.12) at 1920 x 1080, 1366 x 768, 390 x 844 and 844 x 390: the speed rail, pause,
//     the menu, the Lens branch and the power bill, with real clicks and keys. The board is 3D, so that part runs on the GPU (shot.mjs's
//     flags) and fails on a software renderer.
// Starts the dev server (PORT, default 5199) when it is not running. Software GL is not needed for the menu: it draws no 3D.
// --prod: builds the game (`vite build`) and runs the checks on the optimized build, served by `vite preview` on PORT. A server already on PORT
//   stops the run (it may be the dev server). Screens 04 and 05 are skipped (their save fixture imports the game source). The default outDir is
//   menu-matrix-prod, so the dev screenshots stay. The Gallery screenshots are gallery-<viewport>.png in both modes (ticket #42).
// Exit code 0 when every check passes; 1 otherwise. Prints one line per check.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox } from 'playwright-core';
import { check, checkNoPageError, failures } from './menu-matrix-check.mjs';
import { FIREFOX, outDir, PORT, PROD, url } from './menu-matrix-config.mjs';
import { brackets, categories, controls, noNavy, openGallery, settingsAndEscape } from './menu-matrix-gallery.mjs';
import { hudScreen } from './menu-matrix-hud.mjs';
import { sweep } from './menu-matrix-sweep.mjs';

/** @typedef {import('playwright-core').Browser} Browser */
/** @typedef {import('./menu-matrix-page.mjs').Viewport} Viewport */

// The HUD of a campaign game (ticket #39, SPEC §5.12). Real clicks and keys. The phone layout is the one below 48em (ui.css, Hud.tsx's
// `phoneLayout`): one top tab, the speed steps on a tap, the power bill and the machine status in the menu, and the Lens branch on the dock.
const HUD_VIEWPORTS = [
  { w: 1920, h: 1080, name: 'desktop' },
  { w: 1366, h: 768, name: 'laptop' },
  { w: 390, h: 844, name: 'phone' },
  { w: 844, h: 390, name: 'landscape' },
];
const GPU_ARGS = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];

/** `vite build`. A build that fails ends the run. */
const build = async () => {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' });
  await once(child, 'exit');
  if (child.exitCode !== 0) {
    console.log('the build failed');
    process.exit(1);
  }
};

const listening = async () => {
  try {
    await fetch(url);
    return true;
  } catch {
    return false;
  }
};

const up = async () => {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
};

/** The server this run started, or null when it reuses the one on PORT. */
const serve = async () => {
  // A server on PORT is reused only when it is the game (2xx) and this is not --prod (it may be the dev server). Anything else on PORT stops the run.
  if (await listening()) {
    if (PROD || !(await up())) {
      console.log(`port ${PORT} is in use by another server: stop it or set PORT`);
      process.exit(2);
    }
    return null;
  }
  const server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', ...(PROD ? ['preview'] : []), '--port', String(PORT), '--strictPort'],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 100 && !(await up()); i += 1) {
    await sleep(300);
  }
  return server;
};

/** Chrome (CHROME_PATH or the installed one) with these flags, or Firefox with --firefox. */
const launch = async (/** @type {string[]} */ args) => {
  if (FIREFOX) {
    return firefox.launch({ headless: true, firefoxUserPrefs: { 'webgl.force-enabled': true } });
  }
  const chromePath = process.env.CHROME_PATH ?? '';
  return chromium.launch({
    headless: true,
    ...(chromePath === '' ? { channel: 'chrome' } : { executablePath: chromePath }),
    args,
  });
};

/** The Gallery (ticket #42) in its own context, with its checks and its screenshot. */
const galleryScreen = async (/** @type {Browser} */ browser, /** @type {Viewport} */ vp) => {
  const tag = `gallery ${vp.name} ${vp.w}x${vp.h}`;
  const { ctx, page, errors } = await openGallery(browser, vp);
  await categories(page, tag);
  await controls(page, tag);
  // Settings opens the one Settings screen; Escape closes it and the Gallery stays
  const opened = await settingsAndEscape(page);
  check(opened && (await page.locator('.gallery').isVisible()), `${tag}: Settings opens and Escape keeps the Gallery`);
  await brackets(page, tag);
  await noNavy(page, tag, `${outDir}/gallery-${vp.name}.png`);
  checkNoPageError(errors, tag);
  await ctx.close();
};

/** The menu sweep, then the HUD and the Gallery. */
const run = async (/** @type {Browser} */ browser) => {
  await sweep(browser);
  // the HUD runs the game (3D): its own browser with the GPU flags of shot.mjs. A software renderer fails its first check.
  const gpu = await launch(GPU_ARGS);
  try {
    for (const vp of HUD_VIEWPORTS) {
      await hudScreen(gpu, vp);
      await galleryScreen(gpu, vp);
    }
  } finally {
    await gpu.close();
  }
};

mkdirSync(outDir, { recursive: true });
// --prod: the optimized build (what players run). It has no `window.__board`, and the checks wait for the canvas instead.
if (PROD) {
  await build();
}
const server = await serve();
console.log(`info ${PROD ? 'production build (vite preview)' : 'dev server'} at ${url}`);
const stop = () => {
  try {
    server?.kill();
  } catch {
    // gone
  }
};
process.on('exit', stop);

const browser = await launch([]);
try {
  await run(browser);
} finally {
  await browser.close();
}

const failed = failures();
console.log(failed > 0 ? `${failed} check(s) failed` : 'all menu checks passed');
stop();
process.exit(failed > 0 ? 1 : 0);
