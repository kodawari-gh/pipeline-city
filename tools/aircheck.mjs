// `node tools/aircheck.mjs [--combos 0:0,1:0,1:1,2:0,2:1,2:2,3:0,3:1,3:2,3:3] [--shots <dir>]` (the defaults)
// The airflow lens (docs/render/air.md) on each case:board pair of Build my PC, in a headless Chrome on the real GPU, with the dev server (`window.__build`, `window.__air`).
// Each machine is a basic one with a fan on every mount, switched on (`B.game.powerButton()`: the stage never steps its game, so the fans spin by the snapshot's `powered`),
// the lens on. After a few seconds it checks that the flow is solved, that air comes in, that particles fill the case, that the air goes on outside as jets and room air is
// drawn in (the halo), that no particle has a position, a temperature or an alpha that is not a number, that a power supply with a fan is a heat part of the air, that every
// case fan publishes its speed (`fanBank`), that a frame of the lens costs under 3 ms, and that the page logged no error.
// Prints one line per pair, then `N machines, M with problems` (exit code 1 when there are problems). Takes about 2 minutes for ten pairs.
// Options: --combos case:board pairs to run; --shots a folder to save a picture of each pair in (`air-<case><board>.png`; keep it outside the repo).
// Env: PORT (default 5245; it starts vite when nothing answers). Software GL (SwiftShader, llvmpipe) stops the run.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { buildMachine, glName, lensOn, measureAir } from './aircheck-page.mjs';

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
/** What a pair must show: the least particles of air in the case (the lens makes 260 at the High setting, 104 at Off, an eighth of them the halo), and the most milliseconds a frame of the lens may take. */
const MIN_AIR = 180,
  MAX_MS = 3;
if (SHOTS !== '') {
  mkdirSync(SHOTS, { recursive: true });
}

/**
 * What a pair does not show that it must.
 * @param {Awaited<ReturnType<typeof measureAir>>} r
 * @param {string[]} errs the page's errors during the pair
 */
function problemsOf(r, errs) {
  /** @type {[boolean, string][]} */
  const checks = [
    [!r.ready, 'the flow was not solved'],
    [!(r.inflow > 0), 'no air comes in'],
    [r.air < MIN_AIR, `only ${r.air} particles of air (at least ${MIN_AIR})`],
    [r.exhaust === 0, 'no air goes on outside as a jet'],
    [r.intake === 0, 'no room air is drawn in toward an intake'],
    [r.nan > 0, `${r.nan} particles with a value that is not a number`],
    [r.psuFan && !r.psuPart, 'the supply has a fan but is no heat part of the air'],
    [r.fans === 0, 'the plan has no fan'],
    [r.weak.length > 0, `fans that publish no speed: ${r.weak.join(', ')}`],
    [r.cost > MAX_MS, `a frame of the lens takes ${r.cost.toFixed(1)} ms (at most ${MAX_MS})`],
  ];
  const consoleLines = [...new Set(errs)].slice(0, 3).map((e) => `console: ${e}`);
  return [...checks.filter(([failed]) => failed).map(([, text]) => text), ...consoleLines];
}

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
    const said = await p.evaluate(buildMachine, [c, b]);
    const r = await p.evaluate(measureAir);
    const name = `case${String(c)}:board${String(b)}`;
    if (SHOTS !== '') {
      await p.screenshot({ path: path.join(SHOTS, `air-${String(c)}${String(b)}.png`) });
    }
    const bad = problemsOf(r, errs);
    // (`said`: the parts the stage answered for, a refusal or a warning such as "burns out": the machine is still built)
    const supply = r.psuFan ? ' (+ supply)' : '';
    const heard = said.length > 0 ? `  (the stage said something of: ${said.join(', ')})` : '';
    console.log(
      `${bad.length > 0 ? 'PROBLEM' : 'ok     '} ${name}  air ${r.air}, jets ${r.exhaust}, drawn in ${r.intake}, fans ${r.fans}${supply}, ${r.cost.toFixed(2)} ms${heard}`,
    );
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
