// `npm run shot -- <out.png> [--view cpu|board|x,y,z] [--clip hud] [--wait ms] [--size WxH] [--preset Low|Medium|High]`: starts (or reuses) the dev server, opens a sandbox game in a
// headless Chrome that draws on the real GPU (ANGLE/D3D11, never SwiftShader: software GL burns the CPU), moves the camera and saves a screenshot.
// It prints the WebGL renderer it got; if that says SwiftShader/llvmpipe it stops (SOFTWARE=1 allows it). Look at the picture after every render or UI change.
//   --view cpu            fly to the CPU die (the camera `flyToCpu`); `board` the whole board; `x,y,z` an exact camera view (board units, zoom)
//   --clip hud            only the top bar (the pause / speed / slow-motion controls)
//   --tap x,y             click this screen point ("x,y|x,y": one after the other), before --click, e.g. the power supply, then --click "Power on"
//   --dblclick x,y        double-click this screen point after the view is set (a part flies into view), then wait `--flight ms` (4500); "x,y|x,y" clicks one after the other
//   --preset name         a graphics preset, picked in the real panel with auto-adjust off (as tools/bench3d.mjs does); it stops if the preset did not take
//   --noui out2.png       also save the same frame with the HUD hidden (for tools/hud-coverage.mjs)
//   --prod                build first (`npm run build`) and shoot the optimized build through `vite preview` (what players run); the dev-only `window.__board`
//                         is absent there, so --view takes cpu or board (the F / B keys), not x,y,z
//   (default)             the Three.js renderer, the game's view; --view also takes `room` there
//   --hour h              (dev server, --3d) pin the room's hour (`roomDebug.hour`), e.g. 23 or 14.2
//   --query "a=b&c=d"     the page's query string, e.g. `citycuts=cadence,far` (the Low city's cuts by name, `outside/detail.ts`)
//   --firefox             the same shot in Firefox (playwright's, headless, WebGL forced on), to see a shader as Firefox compiles it
//   --look x,y,z,yaw,pitch,height (dev server, --3d) an exact 3D view (`window.__board.lookAt({ x, y, z, yaw, pitch, height })`); the room may move the eye to keep it inside.
//                         Measure the picture with `node tools/lum.mjs <png> x,y,w,h ...`
//   env: PORT (5199), CHROME_PATH (default: the installed Chrome), SOFTWARE=1
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox } from 'playwright-core';
import {
  flyTo,
  frameStats,
  hasBoard,
  hideHud,
  lookAt,
  rendererName,
  roomTakesPointer,
  savedGraphics,
  setCamera,
  setHour,
} from './shot-page.mjs';

const args = process.argv.slice(2);
/**
 * The value after `--name`; the fallback when the flag is absent.
 * @param {string} name
 */
const flag = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : (args[i + 1] ?? '');
};
/**
 * The screen point of "x,y".
 * @param {string} text
 * @returns {[number, number]}
 */
const point = (text) => {
  const [x = Number.NaN, y = Number.NaN] = text.split(',').map(Number);
  return [x, y];
};
/**
 * The screen points of "x,y|x,y".
 * @param {string} list
 */
const points = (list) =>
  list
    .split('|')
    .filter(Boolean)
    .map((at) => point(at));
const out = path.resolve(
  args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--')) ?? 'shot.png',
);
const [W = Number.NaN, H = Number.NaN] = flag('size', '1600x900').split('x').map(Number);
const portEnv = process.env.PORT ?? '';
const PORT = portEnv === '' ? 5199 : Number(portEnv);
const url = `http://localhost:${PORT}/`;
const chromePath = process.env.CHROME_PATH ?? '';
const software = (process.env.SOFTWARE ?? '') !== '';
mkdirSync(path.dirname(out), { recursive: true });

/**
 * @param {import('node:child_process').ChildProcess} child
 * @returns {Promise<number | null>}
 */
const exitCode = async (child) =>
  new Promise((resolve) => {
    child.on('exit', resolve);
  });
const PROD = args.includes('--prod');
if (PROD) {
  const code = await exitCode(
    spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' }),
  );
  if (code !== null && code !== 0) {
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

const gpu = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
const browser = args.includes('--firefox')
  ? await firefox.launch({ headless: true, firefoxUserPrefs: { 'webgl.force-enabled': true } })
  : await chromium.launch({
      headless: true,
      ...(chromePath === '' ? { channel: 'chrome' } : { executablePath: chromePath }),
      args: software ? ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] : gpu,
    });
try {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const p = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // --console: print the page's console errors and warnings too (a shader that fails to compile is only logged)
  if (args.includes('--console')) {
    p.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') {
        console.log(`[${m.type()}]`, m.text().slice(0, 2000));
      }
    });
  }
  const query = flag('query');
  await p.goto(query === '' ? url : `${url}?${query}`);
  await p.waitForTimeout(1500);
  const renderer = await p.evaluate(rendererName);
  console.log('GL renderer:', renderer);
  if (/swiftshader|llvmpipe|software/iu.test(renderer) && !software) {
    console.log('The browser fell back to software GL: stopping (SOFTWARE=1 to allow it).');
    process.exitCode = 2;
    throw new Error('software GL');
  }
  // --build: open "Build my PC" from the main menu instead of a game (then --click / --eval work on that screen)
  if (args.includes('--build')) {
    await p.click('text=Build my PC');
    await p.waitForSelector('.bld-foot', { timeout: 20_000 });
    await p.waitForTimeout(4000);
  }
  // --menu: stop on the main menu (no game), so --click "Settings" opens the Settings modal
  else if (args.includes('--menu')) {
    await p.waitForTimeout(1000);
  } else {
    // (the main menu has no Sandbox row: New game opens the dialog, whose Sandbox choice starts a sandbox game)
    await p.click('.pl-row:has-text("New game")');
    await p.click('.pl-val:has-text("Sandbox")');
    await p.click('button:has-text("Start")');
    if (PROD) {
      await p.waitForSelector('canvas', { timeout: 20_000 });
    } else {
      await p.waitForFunction(hasBoard, null, { timeout: 20_000 });
      // the view's first frame of the game frames the room again (`flyToRoom`): a flight asked before it would be lost
      await p.waitForFunction(roomTakesPointer, null, { timeout: 60_000 });
    }
  }
  // (the optimized build has no `window.__board` to wait for: its first frame frames the room again, so give it time before a flight is asked)
  await p.waitForTimeout(PROD ? 9000 : 2500);
  const hour = flag('hour');
  if (hour !== '') {
    await p.evaluate(setHour, Number(hour));
  }
  const preset = flag('preset');
  if (preset !== '') {
    await p.click('[aria-label=Menu]');
    await p.click('role=menuitem[name=/Settings/]');
    await p.click(`.pl-menu.settings [role=radiogroup][aria-label=Preset] >> role=radio[name="${preset}"i]`);
    await p.click('.pl-menu.settings [role=tab][id=st-tab-display]');
    await p.click('.pl-menu.settings [role=radiogroup][aria-label=Auto-adjust] >> text=Off');
    await p.click('.pl-menu.settings .pl-back');
    const g = await p.evaluate(savedGraphics, 'pipeline-city.graphics');
    const t = await p.evaluate(savedGraphics, 'pipeline-city.graphics.tier');
    // the preset's tier is saved as manual; `auto` false means the switch held
    const autoOff = typeof g === 'object' && g !== null && 'auto' in g && g.auto === false;
    const manual = typeof t === 'object' && t !== null && 'mode' in t && t.mode === 'manual';
    if (!autoOff || !manual) {
      console.log(
        `The preset ${preset} did not take (saved graphics: ${JSON.stringify(g)}, tier: ${JSON.stringify(t)}).`,
      );
      process.exitCode = 3;
      throw new Error('preset');
    }
    console.log('preset:', preset);
    await p.waitForTimeout(800);
  }
  const view = flag('view');
  if (PROD && (view === 'cpu' || view === 'board')) {
    await p.keyboard.press(view === 'cpu' ? 'f' : 'b');
  } else if (view === 'cpu') {
    await p.evaluate(flyTo, 'flyToCpu');
  } else if (view === 'board') {
    await p.evaluate(flyTo, 'flyToBoard');
  } else if (view === 'room') {
    await p.evaluate(flyTo, 'flyToRoom');
  } else if (view.includes(',')) {
    const [x = Number.NaN, y = Number.NaN, z = Number.NaN] = view.split(',').map(Number);
    await p.evaluate(setCamera, { x, y, z });
  }
  const look = flag('look');
  if (look !== '') {
    const [x = Number.NaN, y = Number.NaN, z = Number.NaN, ...turn] = look.split(',').map(Number);
    const [yaw = Number.NaN, pitch = Number.NaN, height = Number.NaN] = turn;
    await p.evaluate(lookAt, { x, y, z, yaw, pitch, height });
  }
  // a click on the picture must wait for the --view flight to land: during it, it hits the room, not the board
  if (view !== '' && (flag('tap') !== '' || flag('dblclick') !== '')) {
    await p.waitForTimeout(4000);
  }
  // --tap "x,y" (repeatable by "x,y|x,y"): click these screen points in order, e.g. the power supply, whose popup has the power button (then --click "Power on")
  for (const [x, y] of points(flag('tap'))) {
    await p.mouse.click(x, y);
    await p.waitForTimeout(600);
  }
  // --click "text" (repeatable by "a|b"): click these in order after the view is set, e.g. the menu and then its OS entry
  for (const t of flag('click').split('|').filter(Boolean)) {
    await p.click(t.startsWith('[') || t.includes('=') ? t : `text=${t}`);
    await p.waitForTimeout(400);
  }
  // --eval "js": run this in the page (dev server only: `await import('/src/app/store.ts')` is the live store, e.g. `.powerButton()` to switch the machine on);
  // what it returns is printed
  const code = flag('eval');
  if (code !== '') {
    /** @type {unknown} */
    const value = await p.evaluate(`(async () => { ${code} })()`);
    if (value !== undefined) {
      console.log('eval:', JSON.stringify(value));
    }
  }
  // --keys "a" (comma list): press these keys after the clicks, e.g. `a` for the airflow lens
  for (const k of flag('keys').split(',').filter(Boolean)) {
    await p.keyboard.press(k);
    await p.waitForTimeout(300);
  }
  // (a key may start a flight, e.g. `b`: the board)
  if (flag('keys') !== '' && flag('dblclick') !== '') {
    await p.waitForTimeout(4000);
  }
  // --hover "x,y": rest the pointer here (screen pixels), e.g. to see a part's outline
  const hover = flag('hover');
  if (hover !== '') {
    await p.mouse.move(...point(hover));
  }
  // --dblclick "x,y": double-click here (screen pixels) and wait `--flight` ms (4500) for the camera: a part flies into view (the prod build has no `window.__board.focusPart`)
  for (const [x, y] of points(flag('dblclick'))) {
    await p.mouse.dblclick(x, y);
    await p.waitForTimeout(Number(flag('flight', '4500')));
  }
  await p.waitForTimeout(Number(flag('wait', '2500')));
  // --fps: count animation frames for 3 s and print the mean frame rate and the slowest frame (the 3D target is 60 FPS)
  if (args.includes('--fps')) {
    const r = await p.evaluate(frameStats);
    console.log(`FPS ${r.fps} (slowest frame ${r.worstMs} ms)`);
  }
  const clip = flag('clip') === 'hud' ? { clip: { x: 0, y: 0, width: W, height: 90 } } : {};
  await p.screenshot({ path: out, ...clip });
  console.log('saved', out, errors.length > 0 ? `(page errors: ${errors.slice(0, 3).join(' | ')})` : '');
  // --noui <png>: the same run, UI hidden, for `node tools/hud-coverage.mjs <out.png> <png>`
  const noui = flag('noui');
  if (noui !== '') {
    await p.evaluate(hideHud);
    await p.waitForTimeout(400);
    await p.screenshot({ path: path.resolve(noui) });
    console.log('saved', path.resolve(noui));
  }
} finally {
  await browser.close();
}
// a dev server this run started keeps node alive: stop it, or the tool never returns
stop();
process.exit();
