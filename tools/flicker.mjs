// `node tools/flicker.mjs [--preset Low|Medium|High] [--frames N] [--window x,y,w,h] [--control x,y,w,h] [--keep first.png] [--map range.png]`
// (`--control`: a rect of plain wall, default 1520,0,80,410; its still, pan and shimmer numbers are the floor of the method: a pan that shimmers there is the method, not the scene.)
// (`--map`: a grey picture of the still frames' luma range per pixel, times 4: white is where the still picture flickers; and `range-pan.png`,
// white where a pixel shimmers under the pan. `--turns N`: the turns that count as shimmer, default 8. `--settle ms`: default 15000.)
//   (c) shimmer: the same pan frames; the share of pixels whose luma turns N times or more. Plain motion turns a pixel once and does not count.
// Measures flicker of the 3D night scene. It opens the sandbox with the assembled machine as tools/shot-case.mjs does, sets the room to night (hour 23),
// sets the graphics preset in the real panel (auto-adjust off) and captures frames of the picture (the top bar is left out).
//   (a) still: the camera does not move. Share of pixels whose luma range over the frames is above 24/255. Full frame.
//   (b) pan: the view moves about 2 px per frame (`__board.jumpRaw`). Pan numbers include motion: the window (the city) and the rest (room and case)
//       are reported apart, and the shift is not compensated. Read the pan line as an upper bound, not as flicker alone.
// The luma is Rec. 709 on the 8-bit sRGB values (tools/flicker-pictures.mjs; the PNG decoder is tools/png-decode.mjs).
// Dev server only (PORT, default 5231, --strictPort; CHROME_PATH optional). Frames stay in memory; `--keep` saves the first still frame.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { panBy } from './flicker-page.mjs';
import { lumaRange, rangeMap, share, THRESH, turns } from './flicker-pictures.mjs';
import { worldIsUp } from './shot-case-page.mjs';
import { rendererName, savedGraphics, setHour } from './shot-page.mjs';

const args = process.argv.slice(2);
/** The value after `--name`; `d` when the flag is absent; undefined when no value follows it. */
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
};
/** The value of a flag that must have one. */
const text = (/** @type {string} */ n, /** @type {string} */ d) => {
  const value = flag(n, d);
  if (value === undefined) {
    throw new Error(`--${n} needs a value`);
  }
  return value;
};
const PRESET = flag('preset', 'High') ?? '';
if (!['Low', 'Medium', 'High'].includes(PRESET)) {
  throw new Error('--preset Low|Medium|High');
}
const FRAMES = Number(flag('frames', '30'));
// the city window (the sky and the towers above the lamp), in measured-rect pixels: x,y,w,h. The lamp and the room lie outside it.
const WIN = text('window', '205,0,650,290').split(',').map(Number);
// the control rect (clip pixels): the bare wall at the right of the room view, no lamp, no shelf, no thin geometry
const CTL = text('control', '1520,0,80,410').split(',').map(Number);
const KEEP = flag('keep', '') ?? '',
  MAP = flag('map', '') ?? '';
// the wait after the preset is set, before the first frame (ms): the night's lamps and the new render size must settle first
// (3 s was too short: at Low the lamps still ramped and the frame still changed size, which read as 6 % flicker; 15 s reads 0.3 %)
const SETTLE = Number(flag('settle', '15000'));
const W = 1600,
  H = 900,
  TOP = 90; // the viewport; the HUD bar is left out of the measured rect
const CLIP = { x: 0, y: TOP, width: W, height: H - TOP };
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5231 : envPort),
  url = `http://localhost:${PORT}/`;
// a pixel that turns this many times under the pan shimmers (a passing edge turns it once, a thin line twice). At 2 px per frame over 30 frames a
// striped pattern turns a pixel 120 / period times, so 8 leaves out patterns coarser than 15 px (book spines) and keeps fine ones (ribs, grilles)
const TURNS = Number(flag('turns', '8'));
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
const stop = () => {
  try {
    server?.kill();
  } catch {
    /* gone */
  }
};
process.on('exit', stop);

/**
 * True for a pixel inside the rect x,y,w,h (clip pixels).
 * @param {number[]} rect
 */
function inRect([x0 = Number.NaN, y0 = Number.NaN, w = Number.NaN, h = Number.NaN]) {
  return (/** @type {number} */ x, /** @type {number} */ y) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
}

const gpu = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
const browser = await chromium.launch({
  headless: true,
  ...(chrome === '' ? { channel: 'chrome' } : { executablePath: chrome }),
  args: gpu,
});
try {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const p = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url);
  await p.waitForSelector('text=Build my PC', { timeout: 180_000 });
  const renderer = await p.evaluate(rendererName);
  console.log('GL renderer:', renderer);
  if (/swiftshader|llvmpipe|software/iu.test(renderer) && (process.env.SOFTWARE ?? '') === '') {
    console.log('The browser fell back to software GL: stopping.');
    process.exitCode = 2;
    throw new Error('software GL');
  }

  // the sandbox with the assembled machine (as tools/shot-case.mjs)
  await p.click('text=New game');
  await p.waitForSelector('#ng-title', { timeout: 20_000 });
  await p.click('.ng-back >> text=Sandbox');
  await p.click('text=Assembled machine');
  await p.click('.ng-back button.primary');
  await p.waitForSelector('header.hud', { timeout: 60_000 });
  await p.waitForFunction(worldIsUp, null, { timeout: 60_000 });
  await p.waitForTimeout(4000);
  // night: the room's hour (as tools/shot.mjs --hour)
  await p.evaluate(setHour, 23);

  // the graphics preset, in the real panel, auto-adjust off
  await p.click('[aria-label=Menu]');
  await p.click('role=menuitem[name=/Settings/]');
  await p.click(`.pl-menu.settings [role=radiogroup][aria-label=Preset] >> role=radio[name="${PRESET}"i]`);
  await p.click('.pl-menu.settings [role=tab][id=st-tab-display]');
  await p.click('.pl-menu.settings [role=radiogroup][aria-label=Auto-adjust] >> text=Off');
  await p.click('.pl-menu.settings .pl-back');
  const g = await p.evaluate(savedGraphics, 'pipeline-city.graphics');
  const t = await p.evaluate(savedGraphics, 'pipeline-city.graphics.tier');
  const autoOff = typeof g === 'object' && g !== null && 'auto' in g && g.auto === false;
  const manual = typeof t === 'object' && t !== null && 'mode' in t && t.mode === 'manual';
  if (!autoOff || !manual) {
    console.log(`The preset ${PRESET} did not take (saved: ${JSON.stringify(g)}).`);
    process.exitCode = 3;
    throw new Error('preset');
  }
  await p.waitForTimeout(SETTLE);

  // (a) still camera
  /** @type {Buffer[]} */
  const still = [];
  for (let i = 0; i < FRAMES; i++) {
    still.push(await p.screenshot({ clip: CLIP }));
    await p.waitForTimeout(50);
  }
  const [first] = still;
  if (KEEP !== '') {
    if (first === undefined) {
      throw new Error('--keep needs a frame');
    }
    writeFileSync(path.resolve(KEEP), first);
    console.log('saved', path.resolve(KEEP));
  }
  const rs = lumaRange(still);
  if (MAP !== '') {
    writeFileSync(path.resolve(MAP), rangeMap(rs));
    console.log('saved', path.resolve(MAP));
  }
  const pctStill = share(rs, () => true);
  console.log(
    `still  ${PRESET} night, full frame: ${pctStill.toFixed(2)}% of pixels move more than ${THRESH}/255 over ${FRAMES} frames`,
  );

  // (b) slow pan, about 2 px per frame
  /** @type {Buffer[]} */
  const pan = [];
  for (let i = 0; i < FRAMES; i++) {
    pan.push(await p.screenshot({ clip: CLIP }));
    await p.evaluate(panBy, 2);
    await p.waitForTimeout(50);
  }
  const rp = lumaRange(pan);
  const inWin = inRect(WIN);
  const outWin = (/** @type {number} */ x, /** @type {number} */ y) => !inWin(x, y);
  const pctWin = share(rp, inWin),
    pctRest = share(rp, outWin);
  console.log(
    `pan    ${PRESET} night, 2 px/frame (includes motion): window ${pctWin.toFixed(2)}%, rest ${pctRest.toFixed(2)}% (${WIN.join(',')} is the window, in clip pixels)`,
  );
  const rt = turns(pan, TURNS);
  console.log(
    `shimmer ${PRESET} night, same pan (pixels that turn ${TURNS} times or more; motion alone does not count): window ${share(rt, inWin).toFixed(2)}%, rest ${share(rt, outWin).toFixed(2)}%`,
  );
  // the control: a rect of plain wall (no light, no thin geometry); its shimmer is the floor of the method and should sit near its still number
  const inCtl = inRect(CTL);
  console.log(
    `control ${PRESET} night, plain wall (${CTL.join(',')}): still ${share(rs, inCtl).toFixed(2)}%, pan ${share(rp, inCtl).toFixed(2)}%, shimmer ${share(rt, inCtl).toFixed(2)}%`,
  );
  if (MAP !== '') {
    const at = path.resolve(`${MAP.replace(/\.png$/iu, '')}-pan.png`);
    writeFileSync(at, rangeMap(rt));
    console.log('saved', at);
  }
  if (errors.length > 0) {
    console.log(`(page errors: ${errors.slice(0, 3).join(' | ')})`);
  }
} finally {
  try {
    await browser.close();
  } catch {
    /* gone */
  }
  stop();
}
process.exit();
