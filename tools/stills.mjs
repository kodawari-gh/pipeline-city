// `npm run stills`: the shop's part pictures as 3D stills. It opens the game's page in a headless Chrome on the real GPU (the dev server),
// builds each part the gallery shows (and each router and plan from its 2D art) (`galleryGroups`, `buildShowcaseModel`), renders it in the showcase's studio on a clear ground
// (`renderStill`, core/render/three/viewer.ts) and writes `public/stills/`: `<id>.webp` and `manifest.json` (the size, each id's hash).
// `thumbOf` (board/render/thumbs.ts) serves them; an OS (software) keeps its drawn art. Routers and plans are baked from the board's 2D art.
// Bake again after a change to a part's model: the tiles do not follow the code on their own (`stills.test.ts` checks the list only).
//   --only a,b    render only these ids again; the others' files stay
//   --size WxH    the pictures' size (480x336: a tile's 120 x 84 at 4x)
//   env: PORT (5199), CHROME_PATH, SOFTWARE=1 (allow software GL)
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { installStill } from './stills-page.mjs';

/** @typedef {{ w: number, h: number }} Size */
/** @typedef {{ only: string[], size: Size }} Options */
/** @typedef {{ w?: number, h?: number, stills?: Record<string, string> }} Manifest */
/** @typedef {import('playwright-core').Page} Page */

const QUALITY = 0.9;
const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'public/stills');

/** @returns {Options} */
function options() {
  const args = process.argv.slice(2);
  /**
   * @param {string} name
   * @param {string} fallback
   */
  const flag = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? fallback : (args[i + 1] ?? '');
  };
  const [w = Number.NaN, h = Number.NaN] = flag('size', '480x336').split('x').map(Number);
  return { only: flag('only', '').split(',').filter(Boolean), size: { w, h } };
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
 * The manifest of the stills that are there; `null` when there is none.
 * @returns {Manifest | null}
 */
function readManifest() {
  const file = path.join(out, 'manifest.json');
  if (!existsSync(file)) {
    return null;
  }
  /** @type {unknown} */
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  return typeof parsed === 'object' && parsed !== null ? parsed : null;
}

async function launch() {
  const chromePath = process.env.CHROME_PATH;
  return chromium.launch({
    headless: true,
    ...(chromePath === undefined || chromePath === '' ? { channel: 'chrome' } : { executablePath: chromePath }),
    args:
      (process.env.SOFTWARE ?? '') === ''
        ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
        : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });
}

/**
 * Stops on software GL, unless it is allowed.
 * @param {Page} page
 */
async function checkRenderer(page) {
  const gl = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const e = g?.getExtension('WEBGL_debug_renderer_info');
    return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  console.log('GL renderer:', gl);
  if (/swiftshader|llvmpipe|software/iu.test(gl) && (process.env.SOFTWARE ?? '') === '') {
    console.log('The browser fell back to software GL: stopping (SOFTWARE=1 to allow it).');
    process.exitCode = 2;
    throw new Error('software GL');
  }
}

/**
 * @param {import('playwright-core').Browser} browser
 * @param {string} url
 */
async function openMenu(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    console.log('[page]', e.message);
  });
  // (the menu's page: its fonts are the ones the parts' labels draw with; a fresh server first optimizes its dependencies)
  await page.goto(url);
  await page.waitForSelector('text=Sandbox', { timeout: 120_000 });
  await checkRenderer(page);
  return page;
}

/**
 * Renders each still into `out` and notes its hash. Returns the bytes written.
 * @param {Page} page
 * @param {{ todo: string[], size: Size }} job
 * @param {Map<string, string>} stills
 */
async function take(page, { todo, size }, stills) {
  let bytes = 0;
  for (const id of todo) {
    const t = Date.now();
    const data = await page.evaluate(async (shot) => globalThis.__still(shot), {
      id,
      w: size.w,
      h: size.h,
      quality: QUALITY,
    });
    if (data?.startsWith('data:image/webp') !== true) {
      console.log(`${id}: no still`);
      stills.delete(id);
      continue;
    }
    const buf = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    writeFileSync(path.join(out, `${id}.webp`), buf);
    stills.set(id, createHash('sha1').update(buf).digest('hex').slice(0, 8));
    bytes += buf.length;
    console.log(`${id}: ${(buf.length / 1024).toFixed(0)} KB, ${Date.now() - t} ms`);
  }
  return bytes;
}

/**
 * Removes the parts the gallery no longer has (their files too) and writes the manifest. Returns the number of stills in it.
 * @param {readonly string[]} ids
 * @param {Size} size
 * @param {Map<string, string>} stills
 */
function save(ids, size, stills) {
  for (const id of stills.keys()) {
    if (!ids.includes(id)) {
      stills.delete(id);
    }
  }
  for (const f of readdirSync(out)) {
    if (f.endsWith('.webp') && !stills.has(f.slice(0, -5))) {
      rmSync(path.join(out, f));
    }
  }
  const sorted = Object.fromEntries([...stills.keys()].toSorted().map((k) => [k, stills.get(k)]));
  writeFileSync(
    path.join(out, 'manifest.json'),
    `${JSON.stringify({ w: size.w, h: size.h, stills: sorted }, null, 1)}\n`,
  );
  return stills.size;
}

/**
 * Takes the stills the options ask for.
 * @param {Page} page
 * @param {Options} opts
 * @param {Record<string, string>} kept the hashes of the stills that stay
 */
async function bake(page, { only, size }, kept) {
  const ids = await page.evaluate(installStill);
  const todo = only.length > 0 ? ids.filter((id) => only.includes(id)) : ids;
  const unknown = only.filter((id) => !ids.includes(id));
  if (unknown.length > 0) {
    console.log('not in the still list:', unknown.join(' '));
  }
  mkdirSync(out, { recursive: true });
  const stills = new Map(Object.entries(kept));
  const bytes = await take(page, { todo, size }, stills);
  const listed = save(ids, size, stills);
  console.log(`${todo.length} stills, ${(bytes / 1024 / 1024).toFixed(2)} MB written; ${listed} in the manifest`);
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

  const old = readManifest();
  // the others stay only when this run takes some ids, at the size they have
  const same = opts.only.length > 0 && old?.w === opts.size.w && old.h === opts.size.h;
  const browser = await launch();
  try {
    await bake(await openMenu(browser, url), opts, (same ? old.stills : undefined) ?? {});
  } finally {
    await browser.close();
    stop();
  }
}

// (last: the constants above must exist when it runs)
await main();
