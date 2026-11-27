// `node tools/powercheck.mjs [--combos 0:0,1:0,1:1,2:0,2:1,2:2,3:0,3:1,3:2,3:3] [--shots <dir>]` (the defaults)
// The power lens (docs/render/power.md) on each case:board pair of Build my PC, in a headless Chrome on the real GPU, with the dev server (`window.__build`, `window.__power`).
// Each machine is a basic one with a fan on every mount, a graphics card, a SATA drive and an M.2 drive, switched on (`B.game.powerButton()`: the stage never steps its game),
// the lens on. After a few seconds it checks that the shape is built, that every point of every line is a number, that every cable that carries power (and every drive's lead) has
// a line and a ring on its socket, that nothing is drawn as missing or open while every cable is in, that the words are there (WALL, SUPPLY, the parts' draws, the scale), that the three roles show (the plates, the parts), that
// the parts glow (the lens reached the skins), and that a frame of the lens costs under 1 ms. Then it switches the machine off, pulls the 24-pin, the 8-pin and the card's lead
// out, and checks that each has its ring open, its lines drawn as missing and its warning words. Last, it checks that the page logged no error.
// Prints one line per pair, then `N machines, M with problems` (exit code 1 when there are problems). Takes about 1 minute for ten pairs.
// Options: --combos case:board pairs to run; --shots a folder to save two pictures of each pair in (`power-<case><board>.png`, and `power-<case><board>-out.png` with the cables
// out; keep it outside the repo). Env: PORT (default 5245; it starts vite when nothing answers). Software GL (SwiftShader, llvmpipe) stops the run.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { glName } from './aircheck-page.mjs';
import { factsOf, PULLED, pulledProblems, summaryOf, wiredProblems } from './powercheck-facts.mjs';
import { buildMachine, lensOn, pullCables, readLens } from './powercheck-page.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url))
  .replaceAll('\\', '/')
  .replace(/\/$/u, '');
const args = process.argv.slice(2);
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : (args[i + 1] ?? '');
};
const COMBOS = flag('combos', '0:0,1:0,1:1,2:0,2:1,2:2,3:0,3:1,3:2,3:3')
  .split(',')
  .map((s) => s.split(':').map(Number));
const SHOTS = flag('shots', '');
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5245 : envPort),
  url = `http://localhost:${PORT}/`;
if (SHOTS !== '') {
  mkdirSync(SHOTS, { recursive: true });
}

async function up() {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Saves a picture of the page in the `--shots` folder, if there is one.
 * @param {import('playwright-core').Page} page
 * @param {string} file
 */
async function shoot(page, file) {
  if (SHOTS !== '') {
    await page.screenshot({ path: path.join(SHOTS, file) });
  }
}

/** What the lens shows now. Null: it built nothing. @param {import('playwright-core').Page} page */
async function look(page) {
  const lens = await page.evaluate(readLens);
  return lens === null ? null : factsOf(lens);
}

/**
 * One machine, with every cable in and then with the pulled ones out: its numbers, what the stage said and its problems.
 * @param {import('playwright-core').Page} page
 * @param {(number | undefined)[]} pair case and board
 */
async function checkPair(page, [c, b]) {
  // ---- the machine, switched on, every cable in
  const said = await page.evaluate(buildMachine, [c, b]);
  const a = await look(page);
  await shoot(page, `power-${String(c)}${String(b)}.png`);
  const bad = a === null ? ['the lens built nothing (no shape or no draw)'] : wiredProblems(a);
  // ---- the cables out
  if (a !== null) {
    await page.evaluate(pullCables, PULLED);
    const out = await look(page);
    await shoot(page, `power-${String(c)}${String(b)}-out.png`);
    bad.push(...(out === null ? ['the lens built nothing once the cables were out'] : pulledProblems(out)));
  }
  return { a, said, bad };
}

/** @type {import('node:child_process').ChildProcess | null} */
let server = null;
if (!(await up())) {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    cwd: REPO,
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
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
/** @type {string[]} */
const problems = [];
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 800 } });
  const p = await context.newPage();
  /** @type {string[]} */
  const errs = [];
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errs.push(m.text().slice(0, 240));
    }
  });
  p.on('pageerror', (e) => {
    errs.push(`pageerror: ${String(e).slice(0, 240)}`);
  });
  await p.goto(url);
  await p.click('text=Build my PC');
  await p.waitForFunction(() => Boolean(globalThis.__build), null, { timeout: 60_000 });
  const gl = await p.evaluate(glName);
  if (/swiftshader|llvmpipe/iu.test(gl)) {
    console.log(`software GL: ${gl}`);
    process.exit(1);
  }
  console.log(`GL ${gl}`);
  await p.waitForTimeout(3000);
  await p.evaluate(lensOn);
  for (const [c, b] of COMBOS) {
    errs.length = 0;
    const { a, said, bad } = await checkPair(p, [c, b]);
    const name = `case${String(c)}:board${String(b)}`;
    bad.push(...[...new Set(errs)].slice(0, 3).map((e) => `console: ${e}`));
    // (`said`: the parts the stage answered for, a refusal or a warning such as "burns out": the machine is still built)
    const shown = a === null ? 'nothing built' : summaryOf(a);
    const heard = said.length > 0 ? `  (the stage said something of: ${said.join(', ')})` : '';
    console.log(`${bad.length > 0 ? 'PROBLEM' : 'ok     '} ${name}  ${shown}${heard}`);
    for (const m of bad) {
      console.log(`         ${m}`);
      problems.push(`${name}: ${m}`);
    }
  }
  console.log(`\n${COMBOS.length} machines, ${problems.length} with problems`);
} finally {
  await browser.close();
  if (server) {
    server.kill();
  }
}
process.exit(problems.length > 0 ? 1 : 0);
