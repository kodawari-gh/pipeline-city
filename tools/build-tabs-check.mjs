// `node tools/build-tabs-check.mjs <outDir> [--prod]`: opens "Build my PC" at the four viewports of the browser check (parent #29, which #41 builds
// under): 1920x1080 desk, 390x844 and 360x800 phones, 844x390 landscape phone. Each one gets the layout checks a person would see: no page errors, no
// page scroll across the width, the layout the viewport picks, the summary, the lens, the bottom bar and the panels inside the screen, and no two of them
// overlapping. A phone also picks a part and checks its card is on screen. A phone checks each pane (Parts, Machine, Run); the desk checks the machine list shut and open. A screenshot per state goes to outDir.
// Exit: 0 when every check passes, 1 when a check fails, 2 when the browser draws on software GL (nothing checked). Dev server by default; `--prod`
// builds and serves the optimized game (`vite preview`). Like tools/shot.mjs it draws on the real GPU. Env: PORT (5199), CHROME_PATH.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { facts } from './build-tabs-facts.mjs';

/** @typedef {{ name: string, w: number, h: number, phone: boolean }} Size */

const args = process.argv.slice(2);
const outDir = path.resolve(args.find((a) => !a.startsWith('--')) ?? 'build-tabs');
const PROD = args.includes('--prod');
const MODE = PROD ? 'prod' : 'dev';
const PORT = Number(process.env.PORT !== undefined && process.env.PORT !== '' ? process.env.PORT : 5199);
const url = `http://localhost:${PORT}/`;
const SIZES = [
  { name: 'desk', w: 1920, h: 1080, phone: false },
  { name: 'phone', w: 390, h: 844, phone: true },
  { name: 'phone-small', w: 360, h: 800, phone: true },
  { name: 'landscape', w: 844, h: 390, phone: true },
];
// the Build pieces that must not overlap each other (a piece inside another one is not a pair)
const CHROME = [
  '.bld-read',
  '.bld-lens',
  '.bld-hint',
  '.bld-panes',
  '.bld-run',
  '.bld-tools',
  '.bld-views',
  '.bld-bin',
  '.bld-inst',
  '.bld-mtog',
];
mkdirSync(outDir, { recursive: true });

if (PROD) {
  const b = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' });
  /** @type {Promise<number | null>} */
  const exited = new Promise((resolve) => {
    b.on('exit', resolve);
  });
  const status = await exited;
  if (status !== null && status !== 0) {
    console.log('the build failed');
    process.exit(1);
  }
}
/** @type {import('node:child_process').ChildProcess | null} */
let server = null;
const up = async () => {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
};
if (!(await up())) {
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', ...(PROD ? ['preview'] : []), '--port', String(PORT), '--strictPort'],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 100 && !(await up()); i++) {
    await sleep(300);
  }
}
const stop = () => {
  try {
    server?.kill();
  } catch {
    /* gone */
  }
};
process.on('exit', stop);

const chromePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(chromePath !== undefined && chromePath !== '' ? { executablePath: chromePath } : { channel: 'chrome' }),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
/** @type {string[]} */
const problems = [];
/**
 * @param {string} where
 * @param {string} what
 */
const fail = (where, what) => {
  problems.push(`${where}: ${what}`);
  console.log(`FAIL ${where}: ${what}`);
};
/**
 * One state of the screen: its facts, a screenshot, and a failure for each broken check.
 * @param {import('playwright-core').Page} p
 * @param {Size} s
 * @param {string} label
 */
async function checkState(p, s, label) {
  const where = `${s.name} ${label}`;
  const f = await p.evaluate(facts, CHROME);
  const file = path.resolve(outDir, `build-${s.name}-${label}-${MODE}.png`);
  await p.screenshot({ path: file });
  const tabs = f.paneTabsShown ? 'shown' : 'hidden';
  const layout = String(f.layout);
  console.log(
    `[${where}] layout ${layout}, machine ${String(f.machine)}, overflowX ${f.overflowX}, pane tabs ${tabs}; saved ${file}`,
  );
  const wanted = s.phone ? 'phone' : 'desk';
  if (f.layout !== wanted) {
    fail(where, `the layout is ${layout}, the viewport wants ${wanted}`);
  }
  if (f.overflowX > 0) {
    fail(where, `the page scrolls sideways by ${f.overflowX}px`);
  }
  if (f.paneTabsShown !== s.phone) {
    fail(where, `the pane tabs are ${tabs}`);
  }
  if (f.overlaps.length > 0) {
    fail(where, `pieces overlap: ${[...new Set(f.overlaps)].join('; ')}`);
  }
  if (f.offscreen.length > 0) {
    fail(where, `pieces leave the screen: ${[...new Set(f.offscreen)].join(', ')}`);
  }
  if (f.overlaps.length > 0 || f.offscreen.length > 0) {
    console.log(f.boxes.join('\n'));
  }
}

/**
 * A phone: pick a part (dev builds expose the stage as `window.__build`) and fail when its card leaves the screen.
 * @param {import('playwright-core').Page} p
 * @param {Size} s
 */
async function cardCheck(p, s) {
  const picked = await p.evaluate(() => {
    const b = globalThis.__build;
    const d = b?.board.devices[0];
    if (b === undefined || d === undefined) {
      return b === undefined ? 'nostage' : 'none';
    }
    b.select(d.id);
    return 'ok';
  });
  if (picked === 'nostage') {
    console.log(`[${s.name}] no window.__build (a prod build): the part card is not checked`);
    return;
  }
  if (picked === 'none') {
    fail(`${s.name} part card`, 'there is no part to pick, so no card to check');
    return;
  }
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const e = document.querySelector('.bld-card');
    if (!e) {
      return null;
    }
    const b = e.getBoundingClientRect();
    return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: innerWidth, h: innerHeight };
  });
  await p.screenshot({ path: path.resolve(outDir, `build-${s.name}-card-${MODE}.png`) });
  if (!r) {
    fail(`${s.name} part card`, 'a part is picked but no card is drawn');
  } else if (r.x < -0.5 || r.y < -0.5 || r.r > r.w + 0.5 || r.b > r.h + 0.5) {
    fail(
      `${s.name} part card`,
      `the card is outside the screen: ${Math.round(r.x)},${Math.round(r.y)} to ${Math.round(r.r)},${Math.round(r.b)} in ${r.w}x${r.h}`,
    );
  }
  await p.evaluate(() => {
    globalThis.__build?.select(null);
  });
}

/**
 * Opens "Build my PC" and checks each state of the screen.
 * @param {import('playwright-core').Page} p
 * @param {Size} s
 */
async function checkBuild(p, s) {
  await p.click('text=Build my PC');
  await p.waitForSelector('.bld-foot', { timeout: 20_000 });
  await p.waitForTimeout(4000);
  if (s.phone) {
    await cardCheck(p, s);
    // a phone shows one pane at a time: each one is a state of its own
    const tabs = p.locator('.bld-panes [role=tab]');
    const n = await tabs.count();
    for (let i = 0; i < n; i++) {
      await tabs.nth(i).click();
      await p.waitForTimeout(400);
      const text = await tabs.nth(i).textContent();
      await checkState(p, s, String(text).trim().toLowerCase());
    }
    return;
  }
  // name each state by the page's own data-machine value (the desk may start open or shut)
  const before = String(await p.getAttribute('.build', 'data-machine'));
  await checkState(p, s, `machine-${before}`);
  await p.locator('.bld-mtog').first().click();
  await p.waitForTimeout(400);
  const after = String(await p.getAttribute('.build', 'data-machine'));
  if (after === before) {
    fail(s.name, `the machine toggle did not change data-machine (${before})`);
  }
  await checkState(p, s, `machine-${after}`);
}

/**
 * One viewport in its own browser context. `true` when the browser draws on software GL (nothing checked).
 * @param {Size} s
 */
async function checkSize(s) {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h } });
  const p = await ctx.newPage();
  /** @type {string[]} */
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
  });
  let software = false;
  try {
    await p.goto(url);
    await p.waitForTimeout(1500);
    const renderer = await p.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      const e = g?.getExtension('WEBGL_debug_renderer_info');
      return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    });
    console.log(`[${s.name} ${s.w}x${s.h}] GL renderer: ${renderer}`);
    if (/swiftshader|llvmpipe|software/iu.test(renderer)) {
      console.log('The browser fell back to software GL: stopping.');
      software = true;
    } else {
      await checkBuild(p, s);
    }
  } catch (error) {
    const [reason = ''] = (error instanceof Error ? error.message : String(error)).split('\n');
    fail(s.name, `the checks could not run: ${reason}`);
  }
  if (errors.length > 0) {
    fail(s.name, `page errors: ${errors.slice(0, 3).join(' | ')}`);
  }
  await ctx.close();
  return software;
}

let glFailed = false;
try {
  for (const s of SIZES) {
    glFailed = await checkSize(s);
    if (glFailed) {
      break;
    }
  }
} finally {
  await browser.close();
}
stop();
console.log(problems.length > 0 ? `${problems.length} check(s) failed` : 'all checks passed');
const failed = problems.length > 0 ? 1 : 0;
process.exit(glFailed ? 2 : failed);
