// Scene coverage (ACCEPTANCE §5, ticket #47) for the HUD, Build my PC and the Gallery at five viewports. It reads the DOM, not pixels:
// a grid of points covers the viewport, and `elementFromPoint` gives the element on top of each point (it skips pointer-events: none).
// A point is obstructed when that element is a painted part of the scene: a panel, a control, a text. The 3D stage, the menu behind
// and bare wrappers do not count. The coverage is the share of points that are not obstructed.
// Usage: node tools/scene-coverage.mjs [--prod]
//   --prod  build the optimized game (`npx vite build`), serve it with `vite preview` (port 5300) and check that; else the dev server (5199).
//   env: PORT (5199 dev, 5300 with --prod), CHROME_PATH
// Gates: HUD >= 88 desktop, >= 80 phone and landscape; Build >= 75 everywhere; Gallery >= 85 desktop. The Gallery phone figure is not in
// the package, so it is printed, not gated. Exit code 1 when a gate fails or a page error shows.
// The pure part (the figures, the judgement, the grid and the share) is unit-tested in tools/scene-coverage.test.ts.
import { launch, SCENES, startServer } from './scene-coverage-browser.mjs';
import { obstructedFlags } from './scene-coverage-page.mjs';

/** @typedef {'hud' | 'build' | 'gallery'} Screen */
/** @typedef {{ w: number, h: number, name: string, phone: boolean }} Viewport */
/** @typedef {{ vp: Viewport, screen: Screen }} Shot */
/** @typedef {import('./scene-coverage-browser.mjs').Target} Target */
/** @typedef {import('playwright-core').Page} Page */

/** @type {Screen[]} */
export const SCREENS = ['hud', 'build', 'gallery'];
/** @type {Record<Screen, { desktop: number, phone?: number }>} */
export const FIGURES = {
  hud: { desktop: 88, phone: 80 },
  build: { desktop: 75, phone: 75 },
  gallery: { desktop: 85 },
};
/**
 * The scene root each screen is measured in (the element that holds the screen's panels).
 * @type {Record<Screen, string>}
 */
export const ROOTS = { hud: '#hud', build: '.build.mode', gallery: '.gallery' };

/**
 * @param {string} name
 * @returns {name is Screen}
 */
const isScreen = (name) => Object.hasOwn(FIGURES, name);

/**
 * The gate for a screen: the desktop figure, or the phone figure for a phone or landscape layout.
 * @param {string} screen
 */
export function figureFor(screen, phone = false) {
  if (!isScreen(screen)) {
    throw new Error(`unknown screen "${screen}"`);
  }
  const f = FIGURES[screen];
  if (!phone) {
    return f.desktop;
  }
  if (f.phone === undefined) {
    throw new Error(`no phone figure for ${screen}`);
  }
  return f.phone;
}

/**
 * Pass when the share is at the gate or above.
 * @param {string} screen
 * @param {number} share
 */
export function judge(screen, share, phone = false) {
  const gate = figureFor(screen, phone);
  return { gate, ok: share >= gate };
}

/**
 * Points on a grid over a w x h viewport: `cols` across, rows by the aspect ratio. Returns [x, y] pairs in CSS pixels.
 * @param {number} w
 * @param {number} h
 */
export function gridPoints(w, h, cols = 80) {
  const rows = Math.max(1, Math.round((cols * h) / w));
  /** @type {[number, number][]} */
  const pts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pts.push([((c + 0.5) * w) / cols, ((r + 0.5) * h) / rows]);
    }
  }
  return pts;
}

/**
 * The coverage in % (one decimal) from one flag per point: true when the point is obstructed.
 * @param {boolean[]} obstructed
 */
export function shareOf(obstructed) {
  if (obstructed.length === 0) {
    throw new Error('no points');
  }
  const hit = obstructed.filter(Boolean).length;
  return Math.round(1000 * (1 - hit / obstructed.length)) / 10;
}

// ---- the browser part -------------------------------------------------------------------------------------------------

/** @type {Viewport[]} */
const VIEWPORTS = [
  { w: 1920, h: 1080, name: 'desktop', phone: false },
  { w: 390, h: 844, name: 'phone', phone: true },
  { w: 360, h: 800, name: 'phone-small', phone: true },
  { w: 412, h: 915, name: 'phone-large', phone: true },
  { w: 844, h: 390, name: 'landscape', phone: true },
];

/**
 * Opens the screen and measures its coverage.
 * @param {Page} page
 * @param {Target} target
 * @param {Shot} shot
 */
async function coverage(page, target, { vp, screen }) {
  await SCENES[screen](page, target);
  const points = gridPoints(vp.w, vp.h);
  const flags = await page.evaluate(obstructedFlags, { points, rootSel: ROOTS[screen] });
  if (flags === null) {
    throw new Error(`no ${ROOTS[screen]} on the page`);
  }
  return shareOf(flags);
}

/**
 * One screen at one viewport, in its own browser context: the report line and the failures.
 * @param {import('playwright-core').Browser} browser
 * @param {Target} target
 * @param {Shot} shot
 */
async function measure(browser, target, shot) {
  const { vp, screen } = shot;
  const tag = `${screen} ${vp.name} ${vp.w}x${vp.h}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message.slice(0, 200));
  });
  page.setDefaultTimeout(60_000);
  /** @type {string[]} */
  const failures = [];
  let row = '';
  try {
    const share = await coverage(page, target, shot);
    // the phone Gallery figure is not in the package: it is measured and printed, not gated
    const gate = screen === 'gallery' && vp.phone ? null : figureFor(screen, vp.phone);
    const ok = gate === null || share >= gate;
    const wanted = gate === null ? 'no gate' : `gate ${gate} %`;
    const pageError = errors.length > 0 ? ` PAGE ERROR ${errors.join(' | ')}` : '';
    row = `${ok ? 'ok  ' : 'FAIL'} ${tag}: coverage ${share} % (${wanted})${pageError}`;
    if (!ok) {
      failures.push(`${tag} ${share} % below ${gate} %`);
    }
  } catch (error) {
    const message = error instanceof Error && error.message !== '' ? error.message : String(error);
    const [reason = ''] = message.split('\n');
    row = `FAIL ${tag}: ${reason}`;
    failures.push(`${tag}: ${reason}`);
  }
  if (errors.length > 0) {
    failures.push(`${tag}: page error ${errors.join(' | ')}`);
  }
  await ctx.close();
  return { row, failures };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const prod = args.has('--prod');
  const envPort = process.env.PORT;
  const defaultPort = prod ? 5300 : 5199;
  const port = Number(envPort !== undefined && envPort !== '' ? envPort : defaultPort);
  const target = { url: `http://localhost:${port}/`, prod };

  // this run stops the server it starts
  const server = await startServer(target, port);
  const stop = () => {
    try {
      server?.kill();
    } catch {
      /* gone */
    }
  };
  process.on('exit', stop);

  const browser = await launch(args.has('--firefox'));
  /** @type {string[]} */
  const rows = [];
  /** @type {string[]} */
  const failures = [];
  try {
    for (const vp of VIEWPORTS) {
      for (const screen of SCREENS) {
        const result = await measure(browser, target, { vp, screen });
        rows.push(result.row);
        failures.push(...result.failures);
      }
    }
  } finally {
    await browser.close();
    stop();
  }
  for (const r of rows) {
    console.log(r);
  }
  if (failures.length > 0) {
    console.error(`${failures.length} failure(s):\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log('all scene coverage gates pass');
}

// (last: the constants above must exist when it runs)
if (process.argv[1]?.replaceAll('\\', '/').endsWith('/scene-coverage.mjs') === true) {
  await main();
}
