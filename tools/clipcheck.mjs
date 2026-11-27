// `npm run clip:check -- [out.json] [--steps 24] [--min 0.04] [--kinds ram,cpu,...]`: opens Build my PC (dev server, real GPU not needed but used) and, for every part of the maxed
// machine, plays its removal path (`poseAt`, the same keys the stage plays) in small steps. At each step it measures how much of the moving part's bounding box lies inside the box of
// any other part, less what it already did at its seat (parts touch where they sit). A pair that grows past `--min` (a share of the smaller box) is a clip. Boxes are axis-aligned, so a
// slanted part can show a false hit: read each as a place to look at, then `npm run shot`. Nothing here passes or fails: it lists. (docs/render/load.md "Clipping")
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { buildPreset } from './jobsheet-page.mjs';

const args = process.argv.slice(2);
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : (args[i + 1] ?? '');
};
const out = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--')) ?? '';
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5245 : envPort),
  url = `http://localhost:${PORT}/`;
const STEPS = Number(flag('steps', '24')),
  MIN = Number(flag('min', '0.04')),
  KINDS = flag('kinds', '')
    .split(',')
    .filter((kind) => kind !== '');
const chrome = process.env.CHROME_PATH ?? '';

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
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await up()); i++) {
    await sleep(300);
  }
}
process.on('exit', () => {
  try {
    server?.kill();
  } catch {
    /* gone */
  }
});
const browser = await chromium.launch({
  headless: true,
  ...(chrome === '' ? { channel: 'chrome' } : { executablePath: chrome }),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await context.newPage();
  await p.goto(url);
  await p.waitForTimeout(1500);
  await p.click('text=Build my PC');
  await p.waitForSelector('.bld-read', { timeout: 30_000 });
  await p.waitForFunction(() => Boolean(globalThis.__build), null, { timeout: 30_000 });
  await p.waitForTimeout(3000);
  // `--preset level,ram,storage,gpus,npus`: check that machine (as `buildPreset` makes it) instead of the maxed one
  const preset = flag('preset', '');
  if (preset !== '') {
    const [level, ram, storage, gpus, npus] = preset.split(',').map(Number);
    await p.evaluate(buildPreset, { name: 'x', level, ram, storage, gpus, npus });
    await p.waitForTimeout(2500);
  }
  const rows = await p.evaluate(
    async (asked) => {
      const { measureClips } = await import('/tools/clipcheck-page.mjs');
      return measureClips(asked);
    },
    { steps: STEPS, min: MIN, kinds: KINDS },
  );
  for (const r of rows) {
    const clips = r.clips.slice(0, 5).map((c) => `${c.with} ${Math.round(c.share * 100)}% @${c.atPct}%`);
    console.log(`${r.part.padEnd(22)}${clips.join('   ')}`);
  }
  if (rows.length === 0) {
    console.log('no clips over the threshold');
  }
  if (out !== '') {
    mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    writeFileSync(path.resolve(out), JSON.stringify(rows, null, 1));
  }
} finally {
  await browser.close();
  try {
    server?.kill();
  } catch {
    /* gone */
  }
}
