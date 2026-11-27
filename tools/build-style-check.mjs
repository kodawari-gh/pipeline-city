// `node tools/build-style-check.mjs [--prod] [--json]`: walks every element on "Build my PC" at five viewports and lists the ones that break
// SPEC §1 rules 5 and 6: border width > 0, radius > 4 px, box-shadow, text-shadow, backdrop-filter, filter, or a gradient background-image.
// A chip (class contains "chip" or "key", or the element sets data-chip) may have a radius up to 4 px. Exit: 0 when the list is empty, 1 when not,
// 2 on software GL. Dev server by default; `--prod` builds and serves the optimized game. Env: PORT (5199), CHROME_PATH.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox } from 'playwright-core';

const args = new Set(process.argv.slice(2));
const PROD = args.has('--prod');
const FIREFOX = args.has('--firefox'); // Firefox (WebGL forced on, as shot.mjs) instead of Chrome
const envPort = process.env.PORT;
const PORT = Number(envPort === undefined || envPort === '' ? 5199 : envPort);
const chromePath = process.env.CHROME_PATH ?? '';
const url = `http://localhost:${PORT}/`;
const SIZES = [
  [1920, 1080],
  [390, 844],
  [360, 800],
  [412, 915],
  [844, 390],
];
if (PROD) {
  const b = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' });
  /** @type {Promise<number | null>} */
  const exited = new Promise((resolve) => {
    b.on('exit', resolve);
  });
  const exit = await exited;
  if (exit !== null && exit !== 0) {
    console.log('the build failed');
    process.exit(1);
  }
}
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
const browser = FIREFOX
  ? await firefox.launch({ headless: true, firefoxUserPrefs: { 'webgl.force-enabled': true } })
  : await chromium.launch({
      headless: true,
      ...(chromePath === '' ? { channel: 'chrome' } : { executablePath: chromePath }),
      args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
    });
const SIDES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
/** The computed style properties the rules read. */
const PROPS = [
  ...SIDES.flatMap((s) => [`border-${s}-width`, `border-${s}-style`]),
  ...CORNERS.map((c) => `border-${c}-radius`),
  'box-shadow',
  'text-shadow',
  'backdrop-filter',
  'filter',
  'background-image',
];
/** Page side: the name and computed style of every shown element inside .build. */
const walk = (/** @type {string[]} */ props) =>
  [...document.querySelectorAll('.build, .build *')].flatMap((e) => {
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    if (cs.display === 'none' || e.closest('canvas') !== null || (r.width === 0 && r.height === 0)) {
      return [];
    }
    const classes = e instanceof HTMLElement ? e.className : '';
    const suffix = classes === '' ? '' : `.${classes.trim().split(/\s+/u).join('.')}`;
    const style = Object.fromEntries(props.map((k) => [k, cs.getPropertyValue(k)]));
    return [{ name: `${e.tagName.toLowerCase()}${suffix}`, style }];
  });
/** The border and radius breaks of one style. */
function boxBreaks(/** @type {(k: string) => string} */ css) {
  // a computed length carries its unit ("1px"): only parseFloat reads it
  const px = (/** @type {string} */ k) => {
    // oxlint-disable-next-line unicorn/prefer-number-coercion -- Number("1px") is NaN
    const v = Number.parseFloat(css(k));
    return Number.isNaN(v) ? 0 : v;
  };
  const why = SIDES.filter((s) => px(`border-${s}-width`) > 0 && css(`border-${s}-style`) !== 'none').map(
    (s) => `border-${s} ${css(`border-${s}-width`)}`,
  );
  const radii = CORNERS.map((c) => px(`border-${c}-radius`));
  const rad = Math.max(...radii);
  if (rad > 4) {
    why.push(`radius ${rad}`);
  }
  return why;
}
/** The shadow, filter and gradient breaks of one style. */
function effectBreaks(/** @type {(k: string) => string} */ css) {
  const why = [];
  if (css('box-shadow') !== 'none') {
    why.push(`box-shadow ${css('box-shadow').slice(0, 40)}`);
  }
  if (css('text-shadow') !== 'none') {
    why.push('text-shadow');
  }
  if (css('backdrop-filter') !== '' && css('backdrop-filter') !== 'none') {
    why.push(`backdrop-filter ${css('backdrop-filter')}`);
  }
  if (css('filter') !== 'none') {
    why.push(`filter ${css('filter').slice(0, 30)}`);
  }
  if (css('background-image').includes('gradient')) {
    why.push('gradient');
  }
  return why;
}
/** @type {Map<string, Set<string>>} each break, and the sizes it shows at */
const all = new Map();
/** Adds the breaks the page shows now, at this size. */
async function collect(/** @type {import('playwright-core').Page} */ p, /** @type {string} */ size) {
  for (const { name, style } of await p.evaluate(walk, PROPS)) {
    const css = (/** @type {string} */ k) => style[k] ?? '';
    const why = [...boxBreaks(css), ...effectBreaks(css)];
    if (why.length > 0) {
      const key = `${name} :: ${why.join(', ')}`;
      const sizes = all.get(key) ?? new Set();
      all.set(key, sizes.add(size));
    }
  }
}
let gl = false;
try {
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    await p.goto(url);
    // The menu rows (Build my PC among them) stay disabled until the 3D world boots: wait for that, capped at 120 s.
    await p.waitForSelector('.pl-row', { timeout: 60_000 });
    await p.waitForFunction(() => document.querySelectorAll('.pl-row:disabled').length === 0, null, {
      timeout: 120_000,
    });
    await p.waitForTimeout(1500);
    const rend = await p.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      const e = g?.getExtension('WEBGL_debug_renderer_info');
      return g && e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    });
    if (/swiftshader|llvmpipe|software/iu.test(rend)) {
      console.log('software GL: stopping');
      gl = true;
      break;
    }
    await p.click('text=Build my PC');
    await p.waitForSelector('.bld-foot', { timeout: 20_000 });
    await p.waitForTimeout(3000);
    const tabs = p.locator('.bld-panes [role=tab]:visible');
    const n = await tabs.count().catch(() => 0);
    if (n > 0) {
      for (let i = 0; i < n; i++) {
        await tabs.nth(i).click();
        await p.waitForTimeout(300);
        await collect(p, `${w}x${h}`);
      }
    } else {
      await collect(p, `${w}x${h}`);
      await p
        .locator('.bld-mtog')
        .first()
        .click()
        .catch(() => {
          // a layout with no such toggle: the walk below still runs
        });
      await p.waitForTimeout(400);
    }
    await collect(p, `${w}x${h}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}
for (const [k, v] of all) {
  console.log(`${k}  [${[...v].join(' ')}]`);
}
console.log(`${all.size} distinct break(s)`);
const failed = all.size > 0 ? 1 : 0;
process.exit(gl ? 2 : failed);
