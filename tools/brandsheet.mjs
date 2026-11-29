// `npm run brands [-- <id>...] [--out <dir>]`: draws the brand design sheets (tools/brands/sheet.ts, from the brand modules in
// src/core/render/brands/) in a headless Chrome through the dev server and saves them: docs/brands/<id>.png per brand and roster.png.
//   <id>...    only these sheets (`roster` for the overview); default: all of them
//   --out dir  save there instead of docs/brands/ (a scratch folder while iterating)
//   env: PORT (5199)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const oi = args.indexOf('--out'),
  out = path.resolve(oi === -1 ? 'docs/brands' : args[oi + 1]);
const ids = args.filter((a, i) => !a.startsWith('--') && (oi === -1 || i !== oi + 1));
const ALL = [
  'roster',
  'axiom',
  'ocula',
  'synapta',
  'sigil',
  'kaiju',
  'kura',
  'raiden',
  'fujin',
  'kitsune',
  'relay',
  'hako',
  'hikari',
  'pipeline',
];
const want = ids.length > 0 ? ids : ALL;
mkdirSync(out, { recursive: true });

const envPort = process.env.PORT;
const PORT = Number(envPort === undefined || envPort === '' ? 5199 : envPort),
  base = `http://localhost:${PORT}/`;
const up = async () => {
  try {
    const res = await fetch(base);
    return res.ok;
  } catch {
    return false;
  }
};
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

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => {
    console.log('page error:', e.message);
  });
  for (const id of want) {
    await p.goto(`${base}tools/brands/sheet.html?id=${id}`);
    await p.waitForSelector('body[data-done]', { timeout: 30_000 });
    const url = await p.evaluate(() => {
      const canvas = document.querySelector('#c');
      if (!(canvas instanceof HTMLCanvasElement)) {
        throw new TypeError('no #c canvas on the sheet');
      }
      return canvas.toDataURL('image/png');
    });
    const file = path.resolve(out, `${id}.png`);
    const data = url.slice(url.indexOf(',') + 1);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log('saved', file);
  }
} finally {
  await browser.close();
  process.exit(0);
}
