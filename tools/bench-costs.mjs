// `node tools/bench-costs.mjs [out.json] [--device razr-fold-folded] [--throttle 4] [--ms 3000] [--mode game-max|game] [--cases base,shadows,lights-all,hide-city,hide-machine,hide-both,hide-machine-lights]`:
// what each debug toggle costs at Low, on one device. Each case is a fresh page on the dev server (PORT 5196) with `?debug`, so the overlay's
// hide buttons exist and every case pays the same overlay cost. The page starts at Low (`setTier('low')`, frame limit off). A case changes one thing:
// `shadows`: the sun's shadow at Medium's level (2), set with `setGraphic`; `lights-all`: the lamp cap All (0); `hide-city` / `hide-machine`: the
// overlay's own buttons; `hide-machine-lights`: the machine's two PointLights off (dev only, through `__board.parts().machine`). Each case then
// waits 2.5 s, and the frames are measured for `--ms`.
// Columns: fps, p50, p95, max (ms) and % over 16.7 ms, over the drawn frames (the frames that draw into a canvas on the page, as in bench-modes),
// and n (drawn frames counted). Writes JSON to out.json (default /tmp/bench-costs.json). It reports; nothing here passes or fails.
// `game-max` (default): a sandbox with the assembled machine, so the machine hide has something to hide. `game`: a new campaign.
// The throttle default (4) follows the phone runs of bench-modes: read the frame times as CPU cost. Only the probe of `bench-costs-page.mjs`
// is added to the page.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import {
  allLights,
  lowTier,
  machineLightsOff,
  mediumShadows,
  probeDraws,
  probeFrames,
  rendererName,
  showPanel,
  startPokes,
  startRecord,
  stopPokes,
  stopRecord,
} from './bench-costs-page.mjs';
import { firstLine, log, step } from './bench-step.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('playwright-core').BrowserContext} Context */

const args = process.argv.slice(2);
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
};
const out =
  args.find((a, i) => a.endsWith('.json') && !(args[i - 1] ?? '').startsWith('--')) ?? '/tmp/bench-costs.json';
// the device: razr-fold-folded from bench-modes.mjs (485x997 CSS px, the cover screen; DPR 2.225 is an ASSUMPTION: `pixelRatio` caps dpr at 2, so 2 or more gives the same canvas)
const W = 485,
  H = 997,
  DPR = 2.225;
const DEVICE = 'razr-fold-folded';
const THROTTLE = Number(flag('throttle', '4'));
const MS = Number(flag('ms', '3000'));
const MODE = flag('mode', 'game-max');
if (MODE !== 'game' && MODE !== 'game-max') {
  throw new Error('--mode: game or game-max');
}
const ALL = ['base', 'shadows', 'lights-all', 'hide-city', 'hide-machine', 'hide-both', 'hide-machine-lights'];
const CASES = (flag('cases', ALL.join(',')) ?? '').split(',');
if (CASES.some((c) => !ALL.includes(c))) {
  throw new Error(`--cases: one of ${ALL.join(', ')}`);
}
const BUDGET = 1000 / 60;
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5196 : envPort),
  url = `http://localhost:${PORT}/?debug=1&tier=low`;

// the limits (ms): the first page load (cold Vite and SwiftShader may be slow), the menu clicks, the HUD
const BOOT = 90_000,
  CLICK = 30_000,
  HUD = 60_000;

async function up() {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}
/** @type {import('node:child_process').ChildProcess | null} */
let server = null;
if (!(await up())) {
  log(`starting vite on ${PORT}`);
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await up()); i++) {
    await sleep(300);
  }
  if (!(await up())) {
    throw new Error(`vite did not answer on ${url} in 30 s`);
  }
}
// the ANGLE flag is Windows-only (the owner's PC). On Linux, forcing d3d11 makes the GPU process fall back to swiftshader-webgl, so it is left out.
const ANGLE = process.platform === 'win32' ? ['--use-angle=d3d11'] : [];
const browser = await step('launch chrome', 30_000, async () =>
  chromium.launch({
    headless: true,
    channel: 'chrome',
    args: [
      '--enable-gpu',
      ...ANGLE,
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--disable-frame-rate-limit',
      '--disable-gpu-vsync',
    ],
  }),
);
log(`chrome flags: ${ANGLE.length > 0 ? ANGLE.join(' ') : '(no ANGLE flag)'} on ${process.platform}`);

async function stop() {
  try {
    await browser.close();
    server?.kill();
  } catch {
    /* gone */
  }
}

/** A fresh context and page with the probe, which logs the page's errors. */
async function openPage() {
  const ctx = await step('new browser context', CLICK, async () =>
    browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true }),
  );
  const p = await step('new page', CLICK, async () => ctx.newPage());
  await p.addInitScript(probeDraws);
  await p.addInitScript(probeFrames);
  p.on('pageerror', (e) => {
    log(`page error: ${e.message.slice(0, 200)}`);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') {
      log(`page console error: ${m.text().slice(0, 200)}`);
    }
  });
  p.on('crash', () => {
    log('page CRASHED (the renderer died; the page cannot finish)');
  });
  return { ctx, p };
}

/** Loads the menu, slows the CPU, sets Low and keeps the game awake. @param {Context} ctx @param {Page} p */
async function load(ctx, p) {
  await step('goto', BOOT, async () => p.goto(url, { waitUntil: 'domcontentloaded', timeout: BOOT }));
  await step('menu visible ("Build my PC")', BOOT, async () =>
    p.waitForSelector('text=Build my PC', { timeout: BOOT }),
  );
  const gl = await step('WebGL renderer', CLICK, async () => p.evaluate(rendererName));
  log(`GL renderer: ${gl}`);
  const cdp = await ctx.newCDPSession(p);
  if (THROTTLE > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  }
  // Low, as the tier is: the frame limit off, so the frame time shows the headroom (as bench-modes does)
  await step('set tier low', CLICK, async () => p.evaluate(lowTier));
  await step('pointer pokes', CLICK, async () => p.evaluate(startPokes));
}

/** From the menu into the game. @param {Page} p */
async function startGame(p) {
  // the panel covers the menu's New game button: hidden for the menu clicks, shown again before the case
  await step('hide debug panel (menu)', CLICK, async () => p.evaluate(showPanel, false));
  await step('New game', CLICK, async () => p.click('text=New game', { timeout: CLICK }));
  await step('new-game screen (#ng-title)', CLICK, async () => p.waitForSelector('#ng-title', { timeout: CLICK }));
  if (MODE === 'game-max') {
    await step('Sandbox', CLICK, async () => p.click('.ng-back >> text=Sandbox', { timeout: CLICK }));
    await step('Assembled machine', CLICK, async () => p.click('text=Assembled machine', { timeout: CLICK }));
  } else {
    await step('No, I know the game', CLICK, async () => p.click('text=No, I know the game', { timeout: CLICK }));
  }
  // (bench-modes clicks Start with a plain click; here the click does not wait for a navigation that never comes, the HUD wait below does)
  await step('Start', CLICK, async () =>
    // oxlint-disable-next-line typescript/no-deprecated -- the option still ends the click's wait for a navigation, and no other option does
    p.click('.ng-back button.primary', { noWaitAfter: true, timeout: CLICK }),
  );
  await step('hud (header.hud)', HUD, async () => p.waitForSelector('header.hud', { timeout: HUD }));
  await step('flight in from the room', 10_000, async () => p.waitForTimeout(4000)); // (the flight in from the room)
  await step('show debug panel (case)', CLICK, async () => p.evaluate(showPanel, true));
}

/** The case's change, made in the page before the measure (`base` changes nothing). @param {Page} p @param {string} name */
async function apply(p, name) {
  const press = async (/** @type {string} */ button) => {
    await p.getByRole('button', { name: button, exact: true }).click({ timeout: CLICK });
  };
  if (name === 'shadows') {
    await p.evaluate(mediumShadows);
  }
  if (name === 'lights-all') {
    await p.evaluate(allLights);
  }
  if (name === 'hide-city' || name === 'hide-both') {
    await press('Hide city');
  }
  if (name === 'hide-machine' || name === 'hide-both') {
    await press('Hide machine');
  }
  if (name === 'hide-machine-lights') {
    await p.evaluate(machineLightsOff);
  }
}

/** One case on its own page: the frame intervals of the drawn frames, in ms. @param {string} name */
async function runCase(name) {
  const { ctx, p } = await openPage();
  await load(ctx, p);
  await startGame(p);
  await step(`case change: ${name}`, CLICK, async () => apply(p, name));
  await step('settle', 10_000, async () => p.waitForTimeout(2500)); // settle after the change
  const s = await step('measure', MS + CLICK, async () => {
    await p.evaluate(startRecord);
    await p.waitForTimeout(MS);
    return p.evaluate(stopRecord);
  });
  await step('close page', CLICK, async () => p.evaluate(stopPokes));
  await ctx.close();
  return s.drawn;
}

const pct = (/** @type {number[]} */ a, /** @type {number} */ k) =>
  a[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0;
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

/** @param {string} name @param {number[]} drawn */
function rowOf(name, drawn) {
  const d = drawn.toSorted((a, b) => a - b);
  let sum = 0;
  for (const x of d) {
    sum += x;
  }
  const mean = sum / Math.max(1, d.length);
  return {
    case: name,
    n: d.length,
    fps: r1(d.length > 0 ? 1000 / mean : 0),
    p50: r1(pct(d, 0.5)),
    p95: r1(pct(d, 0.95)),
    max: r1(d.at(-1) ?? 0),
    over16: r1((100 * d.filter((x) => x > BUDGET).length) / Math.max(1, d.length)),
  };
}

/** One line of the table. @param {(string | number)[]} cells the case, fps, p50, p95, max, over the budget and n */
function line(cells) {
  const widths = [0, 7, 8, 8, 8, 10, 7];
  return cells.map((v, i) => (i === 0 ? String(v).padEnd(13) : String(v).padStart(widths[i] ?? 0))).join('');
}

/** @type {ReturnType<typeof rowOf>[]} */
const rows = [];
try {
  console.log(`${DEVICE} ${W}x${H} @${DPR}x, Low, CPU /${THROTTLE}, ${MODE}, ${MS} ms per case (drawn frames)`);
  console.log(line(['case', 'fps', 'p50', 'p95', 'max', `>${BUDGET.toFixed(1)}ms`, 'n']));
  // one game for all cases would carry state between them, so each case gets its own page
  for (const name of CASES) {
    log(`case ${name}`);
    const row = rowOf(name, await runCase(name));
    rows.push(row);
    console.log(line([name, row.fps, row.p50, row.p95, row.max, `${row.over16}%`, row.n]));
  }
  const report = {
    when: new Date().toISOString(),
    device: DEVICE,
    size: `${W}x${H}@${DPR}`,
    tier: 'low',
    mode: MODE,
    throttle: THROTTLE,
    ms: MS,
    budgetMs: r1(BUDGET),
    rows,
  };
  writeFileSync(out, JSON.stringify(report, null, 1));
  console.log(`wrote ${out}`);
} catch (error) {
  console.error(`bench-costs stopped: ${firstLine(error)}`);
  process.exitCode = 1;
} finally {
  await stop();
}
