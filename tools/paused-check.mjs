// `node tools/paused-check.mjs [outDir]`: the Paused screen (ticket #40, SPEC §5.10) at the four HUD viewports of tools/menu-matrix.mjs:
// 1920 x 1080, 1366 x 768, 390 x 844 and 844 x 390. For each one it starts a campaign game (New game, Campaign, Start), skips the welcome
// card, opens Menu and checks:
//   - the GPU draws the board (no software renderer), and the page raises no error;
//   - the Paused layer (.pl-menu.paused) is on screen, with one role="status" line "Paused. Clock stopped." and the spine rows (Resume first);
//   - Resume has focus, and the title sits above the spine (no overlap);
//   - at 1366 x 768 and 844 x 390 the title starts below the HUD tabs that lie over it (rendered boxes);
//   - the spine and the hints lie inside the window, and the page is not wider than the window. At 844 x 390 the content column
//     scrolls (SPEC §6.5), so the check reads that the column scrolls and that the first and last spine rows are reached by scroll;
//   - at 844 x 390 the utility row does not overlap the inventory bar. The dock is hidden while Paused (SPEC §5.10): then the overlap check has
//     nothing to test and prints an info line that says so;
//   - with a coarse pointer (CDP emulation, guarded: the check fails when the emulation does not apply), every spine row and utility
//     label is at least 48 px tall (SPEC §10);
//   - Esc closes the Paused layer.
// It saves one screenshot per viewport in outDir (default: the system temp folder, not the repo).
// Starts the dev server (PORT, default 5199) when it is not running. Exit code 0 when every check passes; 1 otherwise.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { check, checkColumn, checkContent, checkDock, checkGeometry, checkTouch, failures } from './paused-parts.mjs';

const PORT = Number(process.env.PORT !== undefined && process.env.PORT !== '' ? process.env.PORT : 5199);
const url = `http://localhost:${PORT}/`;
const outDir = path.resolve(process.argv[2] ?? path.join(tmpdir(), 'pipeline-city-paused'));
mkdirSync(outDir, { recursive: true });

const HUD_VIEWPORTS = [
  { w: 1920, h: 1080, name: 'desktop' },
  { w: 1366, h: 768, name: 'laptop' },
  { w: 390, h: 844, name: 'phone' },
  { w: 844, h: 390, name: 'landscape' },
];
const GPU_ARGS = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];

/** @type {import('node:child_process').ChildProcess | null} */
let server = null;
const up = async () => {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
};
if (!(await up())) {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await up()); i++) {
    await sleep(300);
  }
}
const stopServer = () => {
  try {
    server?.kill();
  } catch {
    /* gone */
  }
};
process.on('exit', stopServer);

const chromePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(chromePath !== undefined && chromePath !== '' ? { executablePath: chromePath } : { channel: 'chrome' }),
  args: GPU_ARGS,
});

/**
 * Starts a campaign game, skips the welcome card and opens the menu.
 * @param {import('playwright-core').Page} page
 */
async function openPaused(page) {
  await page.getByRole('button', { name: /^New game/u }).click();
  await page.locator('.pl-val', { hasText: /^Campaign$/u }).click();
  await page.getByRole('button', { name: /^Start$/u }).click();
  await page.waitForSelector('header.hud', { timeout: 60_000 });
  await page.waitForFunction(
    () => !globalThis.__board || globalThis.__board.renderer.domElement.style.pointerEvents !== 'none',
    null,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(2500);
  // the welcome card holds the clock and blocks the HUD: its own Skip ends it (its buttons appear after the text: "Click to continue" moves on)
  await page.evaluate(async () => {
    for (let i = 0; i < 80; i++) {
      const skip = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Skip');
      if (skip) {
        skip.click();
        return;
      }
      const next = document.querySelector('button.dlg');
      if (next instanceof HTMLElement) {
        next.click();
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
    }
  });
  await page
    .waitForFunction(() => !document.querySelector('.modal-back.dlg-back'), null, { timeout: 15_000 })
    .catch(() => {
      /* the checks below report a card that stays */
    });
  // the menu opens: the Paused layer shows
  await page.click('[aria-label="Menu"]');
  await page.waitForSelector('.pl-menu.paused', { timeout: 5000 });
  await page.waitForTimeout(800);
}

/** @param {{ w: number, h: number, name: string }} vp */
async function pausedScreen(vp) {
  const tag = `paused ${vp.name} ${vp.w}x${vp.h}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
  });
  try {
    await page.goto(url);
    await page.waitForSelector('.pl-row', { timeout: 30_000 });
    await page
      .waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, { timeout: 90_000 })
      .catch(() => {
        /* the checks below report a menu that stays disabled */
      });
    const renderer = await page.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      const e = g?.getExtension('WEBGL_debug_renderer_info');
      return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    });
    const software = /swiftshader|llvmpipe|software/iu.test(renderer);
    check(!software, `${tag}: the GPU draws the board (renderer ${renderer})`);
    if (software) {
      return;
    }

    await openPaused(page);
    await checkContent(page, tag);
    await checkGeometry(page, vp, tag);
    if (vp.name === 'landscape') {
      await checkDock(page, tag);
      await checkColumn(page, tag);
    }
    await page.screenshot({ path: path.join(outDir, `paused-${vp.name}.png`) });
    await checkTouch(ctx, page, tag);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const left = await page.locator('.pl-menu.paused').count();
    check(left === 0, `${tag}: Esc closes the Paused layer`);
    check(errors.length === 0, `${tag}: no page error${errors.length > 0 ? ` (${errors[0]})` : ''}`);
  } finally {
    await ctx.close();
  }
}

try {
  for (const vp of HUD_VIEWPORTS) {
    await pausedScreen(vp);
  }
} finally {
  await browser.close();
}
console.log(failures() > 0 ? `${failures()} check(s) failed` : 'all paused checks passed');
stopServer();
process.exit(failures() > 0 ? 1 : 0);
