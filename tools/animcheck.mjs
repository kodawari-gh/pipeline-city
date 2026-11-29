// `node tools/animcheck.mjs [--combos 0:0,1:0,1:1,2:0,2:1,2:2,3:0,3:1,3:2,3:3] [--kinds psu,cpu,cooler,ram,display,storage,gpu,nic,fan] [--phases build,remove,undo,swap] [--speed 4] [--out <log>]` (the defaults)
// Plays Build my PC's jobs (fit, remove, Undo, swaps) on each case and board tier (`case:board`) in a headless Chrome on the real GPU, with the dev server (`window.__build`).
// After every job it checks that the job ended, that no part is left displaced, turned or hidden (the machine is built again from the game: each part's world position
// and rotation, the RAM latches and the CPU lever must match), that the side panel does what its kind does, and that no part is refused when it fits.
// Phases: build = one part of each kind goes in; remove and undo = each part comes out and goes back; fans = a tower heatsink with a fan on each end, a fan on every
// case mount, the monitor, a liquid loop with a radiator; swap = case and board swapped on a built machine.
// Prints one line per job, then a summary (`N jobs, M with problems`) and the distinct console warnings. Takes 10 to 30 minutes for four combos.
// Options: --combos case:board pairs to run; --kinds part kinds for the build phase; --phases phases to run (add `fans` after `build`: it needs the CPU the build phase fits); --speed animation speed;
// --out log file (default: animcheck.log in the temp folder). A quick run: `--combos 2:2 --kinds psu,cpu --phases build,fans`. Do not add or remove files under the repo while it runs: the dev server reloads the page.
// Env: PORT (default 5245; it starts vite when nothing answers). Software GL (SwiftShader, llvmpipe) stops the run.
// (The jobs: `animcheck-phases.mjs`. What runs in the page: `animcheck-page.mjs`, `animcheck-poses.mjs`.)
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { installWaits, installWatch, rendererName } from './animcheck-page.mjs';
import { playCombo, playSwaps } from './animcheck-phases.mjs';
import { installDiff, installPoses } from './animcheck-poses.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url))
  .replaceAll('\\', '/')
  .replace(/\/$/u, '');
const args = process.argv.slice(2);
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : (args[i + 1] ?? '');
};
const OUT = flag('out', path.join(tmpdir(), 'animcheck.log'));
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5245 : envPort);
const url = `http://localhost:${PORT}/`;
/** A `case:board` pair of tiers. @param {string} s @returns {[number, number]} */
const pair = (s) => {
  const [c = Number.NaN, b = Number.NaN] = s.split(':').map(Number);
  return [c, b];
};
const COMBOS = flag('combos', '0:0,1:0,1:1,2:0,2:1,2:2,3:0,3:1,3:2,3:3')
  .split(',')
  .map((s) => pair(s));
const KINDS = flag('kinds', 'psu,cpu,cooler,ram,display,storage,gpu,nic,fan').split(',');
const PHASES = flag('phases', 'build,remove,undo,swap').split(',');
const SPEED = Number(flag('speed', '4'));

/** One line to the console and to the log file. @param {string} s */
function log(s) {
  console.log(s);
  appendFileSync(OUT, `${s}\n`);
}

/** Does the dev server answer? */
async function up() {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

/** Starts vite when nothing answers, and stops it when the tool ends. Null: a server was up. */
async function serve() {
  if (await up()) {
    return null;
  }
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    cwd: REPO,
    stdio: 'ignore',
  });
  process.on('exit', () => {
    server.kill(); // (false when it is gone already)
  });
  for (let i = 0; i < 100 && !(await up()); i += 1) {
    await sleep(300);
  }
  return server;
}

/** Opens the build stage in a new page and sets up the helpers there. @param {import('playwright-core').Browser} browser */
async function openStage(browser) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      errors.push(`${m.type()}: ${m.text().slice(0, 240)}`);
    }
  });
  page.on('pageerror', (e) => {
    errors.push(`pageerror: ${String(e).slice(0, 240)}`);
  });
  await page.goto(url);
  await page.click('text=Build my PC');
  await page.waitForFunction(() => globalThis.__build !== undefined, null, { timeout: 60_000 });
  const gl = await page.evaluate(rendererName);
  if (/swiftshader|llvmpipe/iu.test(gl)) {
    log(`software GL: ${gl}`);
    process.exit(1);
  }
  log(`GL ${gl}`);
  await page.waitForTimeout(3000);
  await page.evaluate(installWaits, SPEED);
  await page.evaluate(installWatch);
  await page.evaluate(installPoses);
  await page.evaluate(installDiff);
  return { page, errors };
}

/** The last lines of the log: the jobs with problems and the console's. @param {number} jobs @param {string[]} problems @param {string[]} errors */
function summary(jobs, problems, errors) {
  log(`\n${jobs} jobs, ${problems.length} with problems`);
  for (const m of problems) {
    log(`  ${m}`);
  }
  const uniq = [...new Set(errors)];
  log(`${uniq.length} distinct console errors/warnings`);
  for (const e of uniq.slice(0, 20)) {
    log(`  ${e}`);
  }
}

writeFileSync(OUT, '');
const server = await serve();
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
try {
  const { page, errors } = await openStage(browser);
  /** @type {import('./animcheck-phases.mjs').Run} */
  const run = { page, log, kinds: KINDS, phases: PHASES, jobs: 0, problems: [] };
  for (const combo of COMBOS) {
    await playCombo(run, combo);
  }
  if (PHASES.includes('swap')) {
    await playSwaps(run);
  }
  summary(run.jobs, run.problems, errors);
} finally {
  await browser.close();
  server?.kill();
}
