// `npm run buildstills`: the pictures of the Start list in Build my PC (Budget, Gaming, Workstation, Full rig; Empty puts nothing on the stage, so it has none).
// It opens Build my PC in a headless Chrome on the real GPU (the dev server), plays each start on the real stage and takes `BuildStage.capture` (the whole
// case from the stage's start view, its side panel off) into `public/stills/builds/`: `<key>.webp` and `manifest.json` (the size, each picture's hash and
// the recipe it was taken from, `recipeOf`).
// `buildstills.test.ts` fails when a recipe has changed since (a preset's parts, a tier, the catalogue): bake again. A change to a part's model is not seen by it.
//   --only a,b    take only these keys again; the others stay
//   --size WxH    the pictures' size (default 320x240, the 4:3 of a row's thumbnail, drawn at about 4x)
//   --view WxH    the browser window (default 1600x900, drawn at 2x)
//   --out dir     write there instead of public/stills/builds (to look at them first)
//   env: PORT (5199), CHROME_PATH, SOFTWARE=1 (allow software GL)
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { installStart } from './buildstills-page.mjs';

/** @typedef {{ w: number, h: number }} Size */
/** @typedef {{ only: string[], size: Size, view: Size, out: string }} Options */
/** @typedef {{ w?: number, h?: number, stills?: Record<string, string>, recipes?: Record<string, string> }} Manifest */
/** @typedef {{ stills: Map<string, string>, recipes: Map<string, string> }} Pictures */
/** @typedef {import('playwright-core').Page} Page */

const QUALITY = 0.88;
const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * The word after `--name` ('' when it is the last word); `null` when the flag is absent.
 * @param {string[]} args
 * @param {string} name
 */
function flag(args, name) {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : (args[i + 1] ?? '');
}

/**
 * @param {string} text `WxH`
 * @returns {Size}
 */
const sizeOf = (text) => {
  const [w = Number.NaN, h = Number.NaN] = text.split('x').map(Number);
  return { w, h };
};

/** @returns {Options} */
function options() {
  const args = process.argv.slice(2);
  const out = flag(args, 'out');
  return {
    only: (flag(args, 'only') ?? '').split(',').filter(Boolean),
    size: sizeOf(flag(args, 'size') ?? '320x240'),
    view: sizeOf(flag(args, 'view') ?? '1600x900'),
    out: out === null || out === '' ? path.join(root, 'public/stills/builds') : path.resolve(out),
  };
}

/** @param {string} url */
async function answers(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * The dev server when none answers yet; `null` otherwise.
 * @param {string} url
 * @param {number} port
 */
async function startServer(url, port) {
  if (await answers(url)) {
    return null;
  }
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], {
    stdio: 'ignore',
    cwd: root,
  });
  for (let i = 0; i < 100 && !(await answers(url)); i++) {
    await sleep(300);
  }
  return server;
}

/**
 * The manifest of the pictures that are there; `null` when there is none.
 * @param {string} out
 * @returns {Manifest | null}
 */
function readManifest(out) {
  const file = path.join(out, 'manifest.json');
  if (!existsSync(file)) {
    return null;
  }
  /** @type {unknown} */
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  return typeof parsed === 'object' && parsed !== null ? parsed : null;
}

/** @param {boolean} software */
async function launch(software) {
  const chromePath = process.env.CHROME_PATH;
  return chromium.launch({
    headless: true,
    ...(chromePath !== undefined && chromePath !== '' ? { executablePath: chromePath } : { channel: 'chrome' }),
    args: software
      ? ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
      : ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  });
}

/**
 * Stops on software GL, unless it is allowed.
 * @param {Page} page
 * @param {boolean} software
 */
async function checkRenderer(page, software) {
  const gl = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const e = g?.getExtension('WEBGL_debug_renderer_info');
    return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  console.log('GL renderer:', gl);
  if (/swiftshader|llvmpipe|software/iu.test(gl) && !software) {
    console.log('The browser fell back to software GL: stopping (SOFTWARE=1 to allow it).');
    process.exitCode = 2;
    throw new Error('software GL');
  }
}

/**
 * Opens Build my PC, with its stage steady.
 * @param {import('playwright-core').Browser} browser
 * @param {string} url
 * @param {Size} view
 */
async function openStage(browser, url, view) {
  const software = (process.env.SOFTWARE ?? '') !== '';
  const context = await browser.newContext({ viewport: { width: view.w, height: view.h }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    console.log('[page]', e.message);
  });
  await page.goto(url);
  await page.waitForSelector('text=Build my PC', { timeout: 120_000 });
  await checkRenderer(page, software);
  await page.click('text=Build my PC');
  await page.waitForSelector('.bld-foot', { timeout: 120_000 });
  // (the stage's first picture: its programs link, the parts' art comes in)
  await page.waitForTimeout(4000);
  return page;
}

/**
 * Takes each start's picture into `out` and notes its hash and recipe. Returns the bytes written.
 * @param {Page} page
 * @param {{ todo: string[], out: string }} job
 * @param {Pictures} pictures
 */
async function take(page, { todo, out }, { stills, recipes }) {
  let bytes = 0;
  for (const key of todo) {
    const t = Date.now();
    const r = await page.evaluate(async (k) => globalThis.__start(k), key);
    if (r.data?.startsWith('data:image/webp') !== true) {
      console.log(`${key}: no picture`);
      stills.delete(key);
      recipes.delete(key);
      continue;
    }
    const buf = Buffer.from(r.data.slice(r.data.indexOf(',') + 1), 'base64');
    writeFileSync(path.join(out, `${key}.webp`), buf);
    stills.set(key, createHash('sha1').update(buf).digest('hex').slice(0, 8));
    recipes.set(key, r.recipe);
    bytes += buf.length;
    console.log(`${key}: ${(buf.length / 1024).toFixed(0)} KB, recipe ${r.recipe}, ${Date.now() - t} ms`);
  }
  return bytes;
}

/** @param {Map<string, string>} map */
const sorted = (map) => Object.fromEntries([...map.keys()].toSorted().map((k) => [k, map.get(k)]));

/**
 * Removes the starts that are gone (their files too) and writes the manifest.
 * @param {Options} opts
 * @param {readonly string[]} keys
 * @param {Pictures} pictures
 */
function save({ out, size }, keys, { stills, recipes }) {
  for (const k of stills.keys()) {
    if (!keys.includes(k)) {
      stills.delete(k);
      recipes.delete(k);
    }
  }
  for (const f of readdirSync(out)) {
    if (f.endsWith('.webp') && !stills.has(f.slice(0, -5))) {
      rmSync(path.join(out, f));
    }
  }
  const manifest = { w: size.w, h: size.h, stills: sorted(stills), recipes: sorted(recipes) };
  writeFileSync(path.join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
}

/**
 * Takes the pictures the options ask for.
 * @param {Page} page
 * @param {Options} opts
 */
async function bake(page, opts) {
  const { only, size, out } = opts;
  const old = readManifest(out);
  const keys = await page.evaluate(installStart, { w: size.w, h: size.h, quality: QUALITY });
  const todo = only.length > 0 ? keys.filter((k) => only.includes(k)) : keys;
  const unknown = only.filter((k) => !keys.includes(k));
  if (unknown.length > 0) {
    console.log('not a start:', unknown.join(' '), '(the keys are', `${keys.join(' ')})`);
  }
  mkdirSync(out, { recursive: true });
  // the others stay only when this run takes some keys, at the size they have
  const kept = only.length > 0 && old?.w === size.w && old.h === size.h ? old : null;
  const pictures = {
    stills: new Map(Object.entries(kept?.stills ?? {})),
    recipes: new Map(Object.entries(kept?.recipes ?? {})),
  };
  const bytes = await take(page, { todo, out }, pictures);
  save(opts, keys, pictures);
  console.log(`${todo.length} pictures, ${(bytes / 1024).toFixed(0)} KB written to ${out}`);
}

async function main() {
  const opts = options();
  const envPort = process.env.PORT;
  const port = Number(envPort !== undefined && envPort !== '' ? envPort : 5199);
  const url = `http://localhost:${port}/`;
  const server = await startServer(url, port);
  const stop = () => {
    try {
      server?.kill();
    } catch {
      /* gone */
    }
  };
  process.on('exit', stop);

  const browser = await launch((process.env.SOFTWARE ?? '') !== '');
  try {
    await bake(await openStage(browser, url, opts.view), opts);
  } finally {
    await browser.close();
    stop();
  }
}

// (last: the constants above must exist when it runs)
await main();
