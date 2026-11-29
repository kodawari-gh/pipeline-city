// `npm run bench:boot [-- --runs 1 --cpu 1 --size 1600x900 --enc gzip --dist <dir> --no-prewarm --json out.json]`: the boot of the optimized game as a visitor meets it, in numbers
// (docs/render/load.md "Boot, 2026-11-18"; BOOT-06). It builds the game into a temp folder (`--dist` uses a build you made: `vite build --outDir <dir>`), serves it as a real host
// does (gzip or brotli, an ETag, a 10 minute cache) and loads it twice in a headless Chrome on the real GPU (ANGLE/D3D11; it stops on SwiftShader, as tools/shot.mjs does):
// in a fresh profile (cold: nothing cached) and again in the same profile (warm: the HTTP cache and Chrome's shader cache). It prints the table of the doc, the time of each stage,
// and the lists behind the numbers: the programs linked at or after the first draw with their defines, the driver calls that waited, the main-thread tasks over 100 ms.
//   --runs n       n fresh profiles, each loaded cold and then warm; a cell shows the middle run and [the lowest to the highest]
//   --cpu n        Chrome's CPU throttle (4 is a slow laptop); the page gets 400 s to boot, not 150 s
//   --enc e        gzip (default), br or none: how the host squeezes text
//   --no-prewarm   do not start Chrome's GPU process before the cold load. A visitor's browser has one; starting it is the first long task of a cold run (about 1.1 s)
//   --json file    keep the raw captures
//   env: CHROME_PATH (default: the installed Chrome), SOFTWARE=1 (allow software GL: the times then mean nothing)
// The exit code is 1 when a visit is no measurement (the boot failed or did not end, or a stage the table reads was renamed): see `problems` in tools/bench-boot-report.mjs.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { build, serve } from './bench-boot-host.mjs';
import { bootEnded, collectBoot, holdContext, probeScript } from './bench-boot-probe.mjs';
import { describeVisit, lists, problems, SLOW_MS, stageTable, table } from './bench-boot-report.mjs';

/** @typedef {import('./bench-boot-visit.mjs').Capture} Capture */
/** @typedef {import('./bench-boot-visit.mjs').Visit} Visit */
/** @typedef {import('playwright-core').BrowserContext} BrowserContext */
/** @typedef {{ raw: Capture, errors: string[] }} Loaded */
/**
 * @typedef {object} Results
 * @property {Visit[]} cold
 * @property {Visit[]} warm
 * @property {{ cold: Capture, warm: Capture }[]} kept the raw captures, for `--json`
 * @property {string[]} notes
 * @property {string} renderer
 * @property {number} code the exit code
 */

const args = process.argv.slice(2);
/**
 * The value after `--name`; `fallback` when the option is not there.
 * @param {string} name
 * @param {string} fallback
 */
function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : (args[i + 1] ?? '');
}
const options = {
  runs: Number(flag('runs', '1')),
  cpu: Number(flag('cpu', '1')),
  enc: flag('enc', 'gzip'),
  size: flag('size', '1600x900'),
  prewarm: !args.includes('--no-prewarm'),
};
const [width = 0, height = 0] = options.size.split('x').map(Number);
const known =
  options.runs >= 1 && options.cpu >= 1 && ['gzip', 'br', 'none'].includes(options.enc) && width > 0 && height > 0;
if (!known) {
  console.log('Bad option: see the head of tools/bench-boot.mjs.');
  process.exit(1);
}
const software = Boolean(process.env.SOFTWARE);

/**
 * One load of the page in `ctx`: the capture, once the boot screen is done (or has failed, or the limit has passed).
 * @param {BrowserContext} ctx
 * @param {string} url
 * @returns {Promise<Loaded>}
 */
async function visit(ctx, url) {
  const page = await ctx.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
  });
  if (options.cpu > 1) {
    const session = await ctx.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: options.cpu });
  }
  await page.addInitScript({ content: probeScript(SLOW_MS) });
  await page.goto(url, { waitUntil: 'commit' });
  try {
    await page.waitForFunction(bootEnded, null, { timeout: options.cpu > 1 ? 400_000 : 150_000, polling: 100 });
  } catch {
    // a boot that did not end: `problems` says so
  }
  // (what follows the end of the boot: a program linked at the first draw of a late model, a task of the first frames)
  await page.waitForTimeout(1500);
  const raw = await page.evaluate(collectBoot);
  await page.close();
  return { raw, errors };
}

/** @param {string} profile the folder of a fresh profile */
async function openProfile(profile) {
  const chrome = process.env.CHROME_PATH ?? '';
  return chromium.launchPersistentContext(profile, {
    headless: true,
    ...(chrome === '' ? { channel: 'chrome' } : { executablePath: chrome }),
    args: software
      ? ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
      : ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
    viewport: { width, height },
  });
}

/**
 * One fresh profile: a cold load, then a warm one. No loads when the browser draws in software.
 * @param {string} work
 * @param {string} url
 */
async function runProfile(work, url) {
  const ctx = await openProfile(mkdtempSync(path.join(work, 'profile-')));
  try {
    // the first page of the profile starts the browser's GPU process and holds a context, so the process stays up for both loads
    const first = ctx.pages()[0] ?? (await ctx.newPage());
    const renderer = await first.evaluate(holdContext);
    if (/swiftshader|llvmpipe|software/iu.test(renderer) && !software) {
      console.log(`The browser fell back to software GL (${renderer}): stopping (SOFTWARE=1 to allow it).`);
      return { renderer, loads: null };
    }
    if (options.prewarm) {
      await first.waitForTimeout(2500);
    }
    const cold = await visit(ctx, url),
      warm = await visit(ctx, url);
    return { renderer, loads: { cold, warm } };
  } finally {
    await ctx.close();
  }
}

/**
 * Adds one load to the table's visits. Returns a note for each thing wrong with it.
 * @param {Visit[]} list the cold or the warm visits
 * @param {string} label which load, for a note
 * @param {Loaded} loaded
 */
function addVisit(list, label, loaded) {
  const d = describeVisit(loaded.raw);
  list.push(d);
  const errors = loaded.errors.length > 0 ? [`page errors: ${loaded.errors.slice(0, 3).join(' | ')}`] : [];
  return [...problems(d), ...errors].map((note) => `${label}: ${note}`);
}

/**
 * Every run against the host at `url`.
 * @param {string} work
 * @param {string} url
 * @param {Results} results
 */
async function measure(work, url, results) {
  for (let run = 1; run <= options.runs; run++) {
    const { renderer, loads } = await runProfile(work, url);
    results.renderer = renderer;
    if (loads === null) {
      results.code = 2;
      break;
    }
    results.notes.push(
      ...addVisit(results.cold, `run ${run}, cold`, loads.cold),
      ...addVisit(results.warm, `run ${run}, warm`, loads.warm),
    );
    results.kept.push({ cold: loads.cold.raw, warm: loads.warm.raw });
    console.log(`Run ${run} of ${options.runs} done.`);
  }
}

/**
 * Builds the game (unless `--dist`), serves it and runs.
 * @param {string} work the temp folder
 * @param {Results} results
 */
async function bench(work, results) {
  const given = flag('dist', '');
  const dist = given === '' ? path.join(work, 'dist') : path.resolve(given);
  if (given === '') {
    await build(dist);
  }
  const host = await serve(dist, options.enc);
  try {
    await measure(work, host.url, results);
  } finally {
    host.close();
  }
}

/** @param {string} work */
function clear(work) {
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Chrome still holds its profile: the system clears the temp folder
  }
}

/**
 * Prints the table and the lists, writes `--json`, and sets the exit code from the notes.
 * @param {Results} results
 */
function report(results) {
  const { cold, warm, renderer, notes } = results;
  const { enc, size, cpu, runs, prewarm } = options;
  const warmed = prewarm ? ', the GPU process up before the cold load' : '';
  console.log(
    `\nBoot of the optimized build: ${enc}, Chrome on ${renderer}, ${size}, CPU x${cpu}, ${runs} run${runs > 1 ? 's' : ''}${warmed}.\n`,
  );
  console.log(table(cold, warm));
  console.log(`\nStages: the time each was first shown, and how long it lasted.\n\n${stageTable(cold, warm)}`);
  console.log(`\n${lists('Cold', cold)}\n\n${lists('Warm', warm)}`);
  if (notes.length > 0) {
    console.log(`\nNot a measurement, or a warning:\n${notes.map((n) => `  ${n}`).join('\n')}`);
    results.code = notes.some((n) => !n.includes('page errors')) ? 1 : results.code;
  }
  const json = flag('json', '');
  if (json !== '') {
    writeFileSync(path.resolve(json), JSON.stringify({ options, renderer, runs: results.kept }, null, 1));
  }
}

/** @type {Results} */
const results = { cold: [], warm: [], kept: [], notes: [], renderer: '', code: 0 };
const work = mkdtempSync(path.join(tmpdir(), 'bench-boot-'));
try {
  await bench(work, results);
} finally {
  clear(work);
}
if (results.code === 0 && results.cold.length > 0) {
  report(results);
}
await new Promise((resolve) => {
  process.stdout.write('', resolve);
});
process.exit(results.code);
