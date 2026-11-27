// `node tools/bench-groups.mjs [out.json] [--device razr-fold-folded] [--preset low] [--views idle,zoom] [--ms 3500] [--throttle 1] [--top 20]`:
// where the draw calls and triangles of one frame go, by group. It opens a sandbox game with the assembled machine (the 3D room, as bench-modes' `game-max`),
// sets the graphics preset (auto-adjust off, no frame limit), and for each view (`idle`: it waits `--ms`; `zoom`: the wheel zooms in and out, as bench-modes)
// counts every draw the Three.js renderer makes and files it by what it draws. It prints a table and writes the JSON. It reports; nothing passes or fails.
//
// How it counts (no game code changes, nothing runs unless this tool runs): the dev hook `window.__board` (`board3d.ts`) gives the renderer, the scene and
// `parts()`. The tool wraps `renderer.render`, `renderer.renderBufferDirect` and `renderer.shadowMap.render` in the page, and three class methods
// (`Room3D.drawOutside`, `Post.render`/`meter`, `Probe.step`) to know which phase of the frame is drawing. Each `renderBufferDirect` is one object drawn: its
// `renderer.info.render` calls and triangles before and after are the cost. The object's ancestors name its group. Every WebGL draw on every context
// is counted too (as bench-modes does), so what the groups do not hold shows as "other overhead". Dev server only (`window.__board` is dev-only).
//
// Sections (the first column of the table):
//   machine   the case, board, CPU, cooler, RAM, fans, heatsinks, GPU/NPU/NIC/TPM cards, NVMe and SATA drives, PSU, cables and plugs, key stand, and the
//             screws/rivets (instanced meshes with no part over them). A part that has an id answers for itself; what has none is the case (under the
//             case's roots), the cables (under the wires group) or the board.
//   room      the monitor, the window (the city's quad and glass), lamps, the tagged props (blind, key tray, router, ...), and "room static": the merged
//             walls, floor, desk, furniture and clutter (`mergeStatic` makes them one mesh per material cell, so they are not split further; see `topDraws`)
//   scene     other children of the scene (particles, lens, hand, ...), by the part that owns them
//   shadow    the shadow passes of the room's lights (by light, from the map it draws into)
//   post      the screen passes: scene copy, AO, outline, bloom, eye, finish, and the exposure meter
//   city      lane B: the city's own scene in its target, its sun shadow, its glow
//   mirror    the room drawn again into the window's glass
//   probe     the light probe's cube faces
//   other     draws of the three canvas the groups did not see, and every other WebGL context (Pixi bakes, the dies' art, other canvases)
// `lights` in the JSON counts the scene's lights: a light draws nothing, its cost is in the shadow passes and in each lit material's shader.
// Numbers are per animation frame (the window's draws over its animation frames, as bench-modes' calls column, so they compare with it); `perDrawn` is
// per frame that drew into the canvas. `topDraws`: the heaviest single draws, with their world box, to place a merged mesh.
// Devices: razr-fold-folded is the razr fold's cover screen, 485x997 CSS at DPR 2.225. env: PORT (5197), CHROME_PATH.
// The parts: `bench-groups-config.mjs` (flags, devices, presets), `-gl-probe` (the GL counter), `-probe`, `-held`, `-classify` and
// `-collect` (the group probe in the page), `-report` (the numbers and the tables).
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import * as config from './bench-groups-config.mjs';
import { GL_PROBE } from './bench-groups-gl-probe.mjs';
import { installGroups } from './bench-groups-probe.mjs';
import { printView, viewOf } from './bench-groups-report.mjs';

const { W, H, DPR, DEVICE, PRESET, PORT, URL_BASE } = config;

async function up() {
  try {
    const res = await fetch(URL_BASE);
    return res.ok;
  } catch {
    return false;
  }
}

/** The dev server, if none answers yet (null: one was already up). */
async function serve() {
  if (await up()) {
    return null;
  }
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await up()); i += 1) {
    await sleep(300);
  }
  return server;
}

async function launch() {
  const executablePath = process.env.CHROME_PATH ?? '';
  const where = executablePath === '' ? { channel: 'chrome' } : { executablePath };
  const gpu = [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
  ];
  return chromium.launch({ headless: true, ...where, args: gpu });
}

/** The game's first screen, with the stored settings and the GL counter in place. @param {import('playwright-core').Browser} browser */
async function openPage(browser) {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DPR,
    hasTouch: config.TOUCH,
    isMobile: config.TOUCH,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    console.log('page error:', e.message.slice(0, 200));
  });
  await page.addInitScript((graphics) => {
    const stored = { ...graphics, fps: 0, brightness: 1, auto: false, v: 2 };
    localStorage.setItem('pipeline-city.graphics', JSON.stringify(stored));
  }, config.GRAPHICS);
  for (const install of GL_PROBE) {
    await page.addInitScript(install);
  }
  await page.goto(URL_BASE);
  await page.waitForSelector('text=Build my PC', { timeout: 180_000 });
  if (config.THROTTLE > 1) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: config.THROTTLE });
  }
  return page;
}

/** The GPU's name, with a note when it is a software one. @param {import('playwright-core').Page} page */
async function glRenderer(page) {
  const renderer = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const e = g?.getExtension('WEBGL_debug_renderer_info');
    if (!g || !e) {
      return 'unknown';
    }
    return String(g.getParameter(e.UNMASKED_RENDERER_WEBGL));
  });
  if (/swiftshader|llvmpipe|software/iu.test(renderer)) {
    console.log(`note: software GL (${renderer}); the counts hold, the times would not`);
  }
  return renderer;
}

/** The preset, as the panel sets it, with auto-adjust and the frame limit off. @param {import('playwright-core').Page} page */
async function setPreset(page) {
  return page.evaluate(async (name) => {
    const G = await import('/src/app/graphics.ts');
    G.setPreset(name);
    G.setGraphic('auto', false);
    G.setGraphic('fps', 0);
    return { preset: G.presetOf(G.effective.peek()), low: G.isLow(G.effective.peek()) };
  }, PRESET);
}

/** A sandbox game with the assembled machine, in the 3D room, with the probe in it. @param {import('playwright-core').Page} page */
async function startSandbox(page) {
  await setPreset(page);
  await page.click('text=New game');
  await page.waitForSelector('#ng-title', { timeout: 20_000 });
  await page.click('.ng-back >> text=Sandbox');
  await page.click('text=Assembled machine');
  await page.click('.ng-back button.primary');
  await page.waitForSelector('header.hud', { timeout: 60_000 });
  await page.waitForFunction(() => Boolean(globalThis.__board?.three), null, { timeout: 60_000 });
  const got = await setPreset(page);
  if (got.preset !== PRESET) {
    throw new Error(`the preset did not take: ${JSON.stringify(got)}`);
  }
  await page.waitForTimeout(8000); // (the flight in from the room, the shaders, the light probe's bounces)
  if (!(await installGroups(page))) {
    throw new Error('the group probe did not install (window.__board.three missing?)');
  }
  await page.waitForTimeout(3000);
}

/** What one window of one view counts. @param {import('playwright-core').Page} page @param {string} view */
async function measure(page, view) {
  await page.evaluate(() => {
    globalThis.__glc.start();
    globalThis.__bgWindow.start();
  });
  if (view === 'zoom') {
    await page.mouse.move(W / 2, H / 2);
    for (let i = 0; i < 60; i += 1) {
      await page.mouse.wheel(0, i < 30 ? -80 : 80);
      await page.waitForTimeout(40);
    }
  } else {
    await page.waitForTimeout(config.MS);
  }
  return page.evaluate((top) => ({ gl: globalThis.__glc.stop(), g: globalThis.__bgWindow.stop(top) }), config.TOP);
}

const server = await serve();
const browser = await launch();

async function stop() {
  try {
    await browser.close();
  } catch {
    /* gone */
  }
  try {
    server?.kill();
  } catch {
    /* gone */
  }
}

try {
  const page = await openPage(browser);
  const renderer = await glRenderer(page);
  await startSandbox(page);

  console.log(`${W}x${H} @${DPR}x (${DEVICE}), preset ${PRESET}, GL ${renderer}`);
  /** @type {Record<string, import('./bench-groups-report.mjs').View>} */
  const results = {};
  for (const view of config.VIEWS) {
    results[view] = viewOf(await measure(page, view));
    printView(view, results[view]);
  }
  if (config.OUT !== undefined && config.OUT !== '') {
    const report = {
      when: new Date().toISOString(),
      device: DEVICE,
      size: `${W}x${H}@${DPR}`,
      preset: PRESET,
      ms: config.MS,
      throttle: config.THROTTLE,
      glRenderer: renderer,
      unit: 'per animation frame',
      views: results,
    };
    writeFileSync(config.OUT, JSON.stringify(report, null, 1));
    console.log('\nwrote', config.OUT);
  }
} finally {
  await stop();
}
