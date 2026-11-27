// `npm run bench:modes -- [out.json] [--phone] [--throttle 4] [--presets low,medium,high] [--modes menu,gallery,build,game,game-max] [--ms 3500] [--views idle,zoom,late] [--keep-limit] [--query "citycuts=far,fleet"]`: frame cost of the
// screens that start the game (main menu, gallery, Build my PC) and of the game view (`game`: a new campaign, tutorial off; `game-max`: a sandbox with the
// assembled machine) at each graphics preset, idle and while the wheel zooms. It counts what every WebGL
// context draws (draw calls, triangles, pixels, contexts alive) by wrapping the GL calls, so it needs no dev hook. `FPS` counts every animation frame;
// `dFPS` (and `dp50`, `dp95`) counts only the frames that draw into a canvas on the page, so it reads against the frame limit (a pass into a target alone,
// as a shadow map or the city, is not one). `gpu`: GPU ms per drawn frame from EXT_disjoint_timer_query_webgl2, "n/a" where Chrome does not offer it; with
// the CPU slowed it also holds the GPU's waits for the slow CPU's commands, so read it at `--throttle 1`. `--phone`: a 412x915 screen at dpr 2.6
// with the CPU slowed by `--throttle` (default 4): the desktop GPU is far faster than a phone's, so read the draw counts and pixels as the GPU cost and
// the frame time as the CPU cost. `--firefox`: the same run in Firefox (playwright's firefox, headless, WebGL forced on, the frame rate not capped);
// the default is Chrome. Chrome's launch forces ANGLE d3d11 on Windows only: on Linux it is not forced (that flag made the GPU process fall back to
// SwiftShader on the box). Firefox never gets d3d11. It reports; nothing here passes or fails. Dev server on PORT (5196).
// `memory` (once per screen, after its settle): the JS heap (Chrome's `performance.memory`, after a gc) and the GPU memory ESTIMATED from the sizes
// of the live three.js scenes (dev only: `trackRender`): texture pixels x 4 bytes (x 1.33 with mips), compressed levels, and the geometry buffers.
// It is not the driver's number; the driver's counts come with it. Render targets that no scene holds (the post target) are not walked.
// (The flags: `bench-modes-config.mjs`. What runs in the page: `bench-modes-probe.mjs`, `bench-modes-memory.mjs`. The pages:
// `bench-modes-screens.mjs`. The table: `bench-modes-report.mjs`.)
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox } from 'playwright-core';
import * as config from './bench-modes-config.mjs';
import { memory } from './bench-modes-memory.mjs';
import { head, line, memoryLine, rowOf } from './bench-modes-report.mjs';
import { open, record } from './bench-modes-screens.mjs';

const { BUDGET, CPU, CPU_LABEL, DEVICE, DPR, FF, H, KEEP, OUT, PHONE, PORT, TIER, URL_BASE, VIEWS, W } = config;

/** Does the dev server answer? */
async function up() {
  try {
    const res = await fetch(URL_BASE);
    return res.ok;
  } catch {
    return false;
  }
}

/** Starts vite when nothing answers; null: a server runs already. */
async function serve() {
  if (await up()) {
    return null;
  }
  const vite = ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'];
  const server = spawn(process.execPath, vite, { stdio: 'ignore' });
  for (let i = 0; i < 100 && !(await up()); i += 1) {
    await sleep(300);
  }
  return server;
}

async function launch() {
  if (FF) {
    return firefox.launch({
      headless: true,
      firefoxUserPrefs: { 'webgl.force-enabled': true, 'layout.frame_rate': 0 },
    });
  }
  return chromium.launch({
    headless: true,
    channel: 'chrome',
    args: [
      '--enable-gpu',
      ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--disable-frame-rate-limit',
      '--disable-gpu-vsync',
      '--js-flags=--expose-gc',
    ],
  });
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

/** @type {import('./bench-modes-report.mjs').Row[]} */
const rows = [];
/** @type {(import('./bench-modes-report.mjs').PageMemory & { preset: string; mode: string })[]} */
const mems = [];
const gpu = { timer: false, disjoint: 0 };

/** Measures one screen at one preset. @param {import('./bench-modes-screens.mjs').Screen} screen */
async function measure(screen) {
  const { preset, mode } = screen;
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DPR,
    hasTouch: PHONE,
    isMobile: PHONE,
  });
  const page = await context.newPage();
  await open(context, page, screen);
  const mem = await memory(page);
  mems.push({ preset, mode, ...mem });
  console.log(memoryLine(screen, mem));
  // (the main menu does not zoom)
  for (const view of VIEWS.filter((v) => v !== 'zoom' || mode !== 'menu')) {
    const sample = await record(page, view);
    const row = rowOf({ preset, mode, view }, sample);
    gpu.timer ||= sample.timer;
    gpu.disjoint += sample.disjoint;
    rows.push(row);
    console.log(line(row));
  }
  await context.close();
}

function gpuNote() {
  if (!gpu.timer) {
    return 'GPU timer: n/a';
  }
  const dropped = gpu.disjoint > 0 ? ` (${gpu.disjoint} disjoint results dropped)` : '';
  const slowed = CPU > 1 ? `; CPU /${CPU}: the GPU ms hold its waits for the CPU, read them at --throttle 1` : '';
  return `GPU timer: EXT_disjoint_timer_query_webgl2${dropped}${slowed}`;
}

function write(/** @type {string} */ file) {
  const report = {
    when: new Date().toISOString(),
    device: DEVICE === '' ? 'desktop' : DEVICE,
    tier: TIER === '' ? null : TIER,
    keepLimit: KEEP,
    size: `${W}x${H}@${DPR}`,
    throttle: CPU,
    gpuTimer: gpu.timer,
    rows,
    memory: mems,
  };
  writeFileSync(file, JSON.stringify(report, null, 1));
}

try {
  const device = DEVICE === '' ? '' : ` (${DEVICE})`;
  const tier = TIER === '' ? '' : `, tier ${TIER}, frame limit ${KEEP ? 'kept' : 'off'}`;
  const budget = `over16: % of drawn frames over ${BUDGET.toFixed(1)} ms`;
  console.log(`${W}x${H} @${DPR}x${device}, CPU /${CPU_LABEL}${tier}; ${budget}`);
  console.log(head());
  let warm = false;
  for (const preset of config.PRESET_NAMES) {
    for (const mode of config.MODES) {
      await measure({ preset, mode, warm });
      warm = true;
    }
  }
  console.log(gpuNote());
  if (OUT !== undefined) {
    write(OUT);
  }
} finally {
  await stop();
}
