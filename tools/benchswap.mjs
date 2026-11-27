// `npm run bench:swap -- [out.json] [--preset High|Low] [--size 1600x900] [--top 14] [--no-profile]`: opens Build my PC in a headless Chrome on the real GPU and plays
// the swaps a player makes: a RAM stick out and back, a graphics card out, the 24-pin unplugged and plugged. For each step it reports the wall time, the machine builds
// (`BuildStage.cost`: full builds, their ms, builds skipped), the longest frame gap, the render programs, geometries and textures after it, the JS heap, and the hottest
// functions of a CPU profile over the whole run. Nothing here passes or fails: it reports (docs/render/load.md "Swap cost"). Dev server only (`window.__build`).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { STEPS, installGap, installSteps, swapStep } from './bench-swap-page.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('playwright-core').CDPSession} CDPSession */
/** @typedef {{ id: number, callFrame: { functionName: string, url: string, lineNumber: number } }} ProfileNode */
/** @typedef {{ nodes: ProfileNode[], samples?: number[], timeDeltas?: number[] }} Profile the parts of a CDP CPU profile the report reads */

const args = process.argv.slice(2);

/**
 * The word after `--n`; the fallback when the flag is absent; `undefined` when it is the last word.
 * @param {string} n
 * @param {string} d
 */
function flag(n, d) {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
}

const out = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'));
const size = flag('size', '1600x900') ?? '1600x900';
const [W = Number.NaN, H = Number.NaN] = size.split('x').map(Number);
const envPort = process.env.PORT;
const PORT = Number(envPort !== undefined && envPort !== '' ? envPort : 5241);
const url = `http://localhost:${PORT}/`;
const TOP = Number(flag('top', '14'));

async function up() {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

/** The dev server when none answers yet; `null` otherwise. */
async function startServer() {
  if (await up()) {
    return null;
  }
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await up()); i++) {
    await sleep(300);
  }
  return server;
}

async function launch() {
  const chromePath = process.env.CHROME_PATH;
  return chromium.launch({
    headless: true,
    ...(chromePath !== undefined && chromePath !== '' ? { executablePath: chromePath } : { channel: 'chrome' }),
    args: [
      '--enable-gpu',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--enable-precise-memory-info',
    ],
  });
}

/**
 * The self time of each function of the profile, in ms, the hottest first.
 * @param {Profile} profile
 * @returns {[string, number][]}
 */
function hottest({ nodes, samples = [], timeDeltas = [] }) {
  /** @type {Map<string, number>} */
  const self = new Map();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const [i, id] of samples.entries()) {
    const frame = byId.get(id)?.callFrame;
    if (frame === undefined) {
      throw new Error(`the profile has no node ${id}`);
    }
    const k = `${frame.functionName || '(anon)'} ${frame.url.split('/').at(-1)}:${frame.lineNumber + 1}`;
    self.set(k, (self.get(k) ?? 0) + (timeDeltas[i] ?? 0) / 1000);
  }
  return [...self].toSorted((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v)]);
}

/**
 * Stops on software GL. Returns the renderer's name.
 * @param {Page} page
 */
async function checkRenderer(page) {
  const gl = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const e = g?.getExtension('WEBGL_debug_renderer_info');
    return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  console.log('GL renderer:', gl);
  if (/swiftshader|llvmpipe|software/iu.test(gl)) {
    throw new Error('software GL');
  }
  return gl;
}

/**
 * Picks the preset `--preset` names, if any (the real graphics panel, as tools/bench3d.mjs does).
 * @param {Page} page
 */
async function pickPreset(page) {
  const name = flag('preset', '');
  if (name === undefined || name === '') {
    return;
  }
  await page
    .evaluate(async (n) => {
      /** @type {{ setPreset(id: string): void }} (the name goes through as typed) */
      const g = await import('/src/app/graphics.ts');
      g.setPreset(n);
    }, name)
    .catch(() => {
      /* the picture stays as it is */
    });
}

/**
 * Opens Build my PC, with its stage steady and the frame-gap probe on.
 * @param {Page} page
 */
async function openStage(page) {
  await page.click('text=Build my PC');
  await page.waitForSelector('.bld-read', { timeout: 30_000 });
  await page.waitForFunction(() => Boolean(globalThis.__build), null, { timeout: 30_000 });
  await page.waitForTimeout(4000);
  await page.evaluate(installGap);
  await page.evaluate(installSteps);
}

/**
 * Starts the CPU profiler, unless `--no-profile`. Returns the session that stops it.
 * @param {Page} page
 */
async function startProfile(page) {
  const cdp = await page.context().newCDPSession(page);
  if (args.includes('--no-profile')) {
    return null;
  }
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  return cdp;
}

/** @param {Page} page */
async function playSteps(page) {
  const rows = [];
  for (const name of STEPS) {
    const r = await page.evaluate(swapStep, name);
    rows.push({ name, ...r });
    console.log(
      name.padEnd(15) +
        Object.entries(r)
          .map(([k, v]) => `${k} ${v}`)
          .join('   '),
    );
  }
  return rows;
}

/**
 * Stops the profiler and prints the hottest functions.
 * @param {CDPSession | null} cdp
 */
async function report(cdp) {
  if (cdp === null) {
    return [];
  }
  const { profile } = await cdp.send('Profiler.stop');
  const top = hottest(profile)
    .filter(([k]) => !/^\((?:idle|program|garbage collector)\)/u.test(k))
    .slice(0, TOP);
  for (const [k, v] of top) {
    console.log(`   ${String(v).padStart(6)} ms  ${k}`);
  }
  return top;
}

/** @param {import('playwright-core').Browser} browser */
async function bench(browser) {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(1500);
  const gl = await checkRenderer(page);
  await pickPreset(page);
  await openStage(page);
  const cdp = await startProfile(page);
  const rows = await playSteps(page);
  const top = await report(cdp);
  if (errors.length > 0) {
    console.log('page errors:', errors.slice(0, 3));
  }
  if (out !== undefined && out !== '') {
    mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    writeFileSync(path.resolve(out), JSON.stringify({ gl, rows, top }, null, 1));
  }
}

async function main() {
  const server = await startServer();
  const stop = () => {
    try {
      server?.kill();
    } catch {
      /* gone */
    }
  };
  process.on('exit', stop);
  const browser = await launch();
  try {
    await bench(browser);
  } finally {
    await browser.close();
    stop();
  }
}

// (last: the constants above must exist when it runs)
await main();
