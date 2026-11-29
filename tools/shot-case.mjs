// `node tools/shot-case.mjs <out.png> (--part <name> | --id <hover id>) [--preset Low|Medium|High|Ultra] [--size 1600x900] [--yaw 30] [--pitch 20] [--fill 0.5]
//                                     [--on] [--hour 0-23]`, or `node tools/shot-case.mjs --list` (every hover id, sorted, no picture)
// A close-up inside the case: opens the sandbox with the assembled machine (the maxed rig: the 3D room, as bench-modes' `game-max`), sets the graphics
// preset in the real panel (auto-adjust off, as shot.mjs does), frames one object from its own box and saves a screenshot. Dev server only (PORT,
// default 5199; CHROME_PATH optional).
//   --part <name>   a part of the maxed machine, by spec id, kind or slot, else by hover id (`cable.` + name too):
//                   cpu, cooler, ram (the first DIMM), nic, psu, fan (the first fan), storage (the first filled cage bay; the maxed rig has none, so the
//                   first M.2 drive), nvme (the M.2 drives, spec nvme2), tpm (the TPM socket: the maxed rig has no TPM part), board (the whole
//                   motherboard), case (the whole case from outside), pcmains and cable.pcmains (the wall cord, a long thin cable: the shot shows its
//                   case end). gpu: the maxed machine has no graphics card (the tool says so and stops). Example: `--part nvme`.
//   --id <hover id> exactly that object's box, from any id `--list` prints: room objects such as monitor, router, lamp, mail, or a cable
//                   (`cable.lan`). Example: `--id monitor`. The list has no id for the mug, keyboard or chair.
//   --list          print every distinct hover id of the scene (`userData.id`), sorted, and exit. Example: `--list`.
//   --yaw, --pitch  the view's turn and look-down, in degrees (`0.5r` for radians). Defaults: --id 30 and 20; --part 0 and 0.1 radians.
//   --fill f        the share of the view's height the object's largest side takes (0.5 for --id, 0.6 for --part). Example: `--fill 0.4`.
//   --on            switch the machine on (the store's power button), then wait 8 s. Example: `--on --hour 23 --part ram`.
//   --hour h        pin the room's hour, as shot.mjs does (`roomDebug.hour`).
// The camera: `__board.frameSpec` / `__board.frameId` (dev hook, board3d.ts) set the view with `jumpRaw`, which skips the room clamp (`inRoom`) that
// snaps any `flyTo`, `jump` or `lookAt` view back to the room's overview. The script prints `goal()` and `view()` before and after, and checks that the
// view is the one it asked for and that it moved off the overview.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { frameFirst, goalAndView, hoverIds, jumpTo, pressPower, worldIsUp } from './shot-case-page.mjs';
import { checkViews } from './shot-case-views.mjs';
import { rendererName, savedGraphics, setHour } from './shot-page.mjs';

/** @typedef {import('playwright-core').Browser} Browser */
/** @typedef {import('playwright-core').Page} Page */

const args = process.argv.slice(2);
const BOOLS = new Set(['--on', '--list']);
/**
 * The word after `--n`: `d` when the flag is not there, undefined when no word follows it.
 * @param {string} n
 * @param {string} d
 */
function flag(n, d) {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
}
// the positional argument: the first word that is not a flag or a flag's value
/** @type {string[]} */
const pos = [];
for (let i = 0; i < args.length; i++) {
  const word = args[i] ?? '';
  if (word.startsWith('--')) {
    if (!BOOLS.has(word)) {
      i++;
    }
  } else {
    pos.push(word);
  }
}
const out = path.resolve(pos[0] ?? 'case.png');
const LIST = args.includes('--list'),
  ON = args.includes('--on');
// the --part names that are not a spec, kind or hover id of their own (the sandbox's first filled cage bay, its M.2 spec, its TPM socket)
/** @type {Record<string, string[]>} */
const ALIAS = {
  storage: ['sata0', 'sata1', 'sata2', 'sata3', 'sata4', 'sata5', 'sata6', 'sata7', 'storage'],
  nvme: ['nvme2'],
  tpm: ['tpm0'],
};
const PART = flag('part', '') ?? '',
  ID = flag('id', '') ?? '';
if (!LIST && PART === '' && ID === '') {
  throw new Error('--part <name>, --id <hover id> or --list (see the header)');
}
const PRESET = flag('preset', 'Low') ?? '';
if (!['Low', 'Medium', 'High', 'Ultra'].includes(PRESET)) {
  throw new Error('--preset Low|Medium|High|Ultra');
}
const HOUR = flag('hour', '');
if (HOUR === undefined || (HOUR !== '' && !(Number(HOUR) >= 0 && Number(HOUR) < 24))) {
  throw new Error('--hour 0-23');
}
const size = flag('size', '1600x900') ?? '1600x900';
const [W = Number.NaN, H = Number.NaN] = size.split('x').map(Number);
/**
 * An angle in radians. The flag takes degrees, or radians with a trailing r (`--pitch 0.1r`).
 * @param {string} n
 * @param {number} dRad the default, in radians
 */
function angle(n, dRad) {
  if (!args.includes(`--${n}`)) {
    return dRad;
  }
  const s = flag(n, '');
  if (s === undefined) {
    throw new TypeError(`--${n} needs a value`);
  }
  return s.endsWith('r') ? Number(s.slice(0, -1)) : (Number(s) * Math.PI) / 180;
}
const YAW = angle('yaw', ID === '' ? 0 : (30 * Math.PI) / 180),
  PITCH = angle('pitch', ID === '' ? 0.1 : (20 * Math.PI) / 180);
const FILL = Number(flag('fill', ID === '' ? '0.6' : '0.5') ?? Number.NaN);
const pose = flag('pose', '') ?? '';
const POSE = pose === '' ? null : pose.split(',').map(Number);
if (POSE !== null && (POSE.length !== 6 || POSE.some((n) => !Number.isFinite(n)))) {
  throw new Error('--pose x,y,z,yaw,pitch,height');
}
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5199 : envPort),
  url = `http://localhost:${PORT}/`;
mkdirSync(path.dirname(out), { recursive: true });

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
 * The game's first page, in a new context of `browser`. Stops with exit code 2 when the browser draws in software.
 * @param {Browser} browser
 * @param {string[]} errors gets the page's errors
 */
async function openGame(browser, errors) {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const p = await context.newPage();
  p.on('pageerror', (e) => {
    errors.push(e.message);
  });
  await p.goto(url);
  await p.waitForSelector('text=Build my PC', { timeout: 180_000 });
  const renderer = await p.evaluate(rendererName);
  console.log('GL renderer:', renderer);
  if (/swiftshader|llvmpipe|software/iu.test(renderer) && (process.env.SOFTWARE ?? '') === '') {
    console.log('The browser fell back to software GL: stopping.');
    process.exitCode = 2;
    throw new Error('software GL');
  }
  return p;
}

/**
 * The sandbox with the assembled machine (bench-modes' `game-max` path).
 * @param {Page} p
 */
async function openSandbox(p) {
  await p.click('text=New game');
  await p.waitForSelector('#ng-title', { timeout: 20_000 });
  await p.click('.ng-back >> text=Sandbox');
  await p.click('text=Assembled machine');
  await p.click('.ng-back button.primary');
  await p.waitForSelector('header.hud', { timeout: 60_000 });
  await p.waitForFunction(worldIsUp, null, { timeout: 60_000 });
  await p.waitForTimeout(4000); // (the flight in from the room, the programs' link)
}

/**
 * The graphics preset, in the real panel, auto-adjust off (shot.mjs's steps). Stops with exit code 3 when it did not take.
 * @param {Page} p
 */
async function setPreset(p) {
  await p.click('[aria-label=Menu]');
  await p.click('role=menuitem[name=/Settings/]');
  await p.click(`.pl-menu.settings [role=radiogroup][aria-label=Preset] >> role=radio[name="${PRESET}"i]`);
  await p.click('.pl-menu.settings [role=tab][id=st-tab-display]');
  await p.click('.pl-menu.settings [role=radiogroup][aria-label=Auto-adjust] >> text=Off');
  await p.click('.pl-menu.settings .pl-back');
  const graphics = await p.evaluate(savedGraphics, 'pipeline-city.graphics');
  const tier = await p.evaluate(savedGraphics, 'pipeline-city.graphics.tier');
  const autoOff = typeof graphics === 'object' && graphics !== null && 'auto' in graphics && graphics.auto === false;
  const manual = typeof tier === 'object' && tier !== null && 'mode' in tier && tier.mode === 'manual';
  if (!autoOff || !manual) {
    console.log(`The preset ${PRESET} did not take (saved: ${JSON.stringify(graphics)}).`);
    process.exitCode = 3;
    throw new Error('preset');
  }
  await p.waitForTimeout(3000); // (a preset change rebuilds the machine; its programs link)
}

/**
 * `--list`: every hover id of the scene.
 * @param {Page} p
 */
async function listIds(p) {
  const ids = await p.evaluate(hoverIds);
  console.log(`${ids.length} hover ids:`);
  console.log(ids.join('\n'));
}

/**
 * `--on` switches the machine on (the store's power button) and lets it boot. `--hour` pins the room's hour (as shot.mjs does).
 * @param {Page} p
 */
async function setScene(p) {
  if (ON) {
    await p.evaluate(pressPower);
    await p.waitForTimeout(8000);
  }
  if (HOUR !== '') {
    await p.evaluate(setHour, Number(HOUR));
  }
}

/**
 * Sets the close-up through the hook, and returns the view it asked for. `--pose`: an exact view (layout x, y, z; yaw and pitch in
 * radians), unclamped. `--part`: the device with that spec, kind or slot first (a device in the sandbox), then the hover id (and the
 * cable of that id). `--id`: exactly that hover id.
 * @param {Page} p
 */
async function frame(p) {
  if (POSE !== null) {
    return p.evaluate(jumpTo, POSE);
  }
  const names = ALIAS[PART] ?? [PART];
  const asked = await p.evaluate(frameFirst, {
    specs: ID === '' ? names : [],
    ids: ID === '' ? [...names, ...names.map((n) => `cable.${n}`)] : [ID],
    framing: { yaw: YAW, pitch: PITCH, fill: FILL },
  });
  if (asked === null) {
    const target = ID === '' ? PART : ID;
    throw new Error(
      `no object with the hover id or device spec/kind "${target}" in the sandbox machine (run with --list)`,
    );
  }
  return asked;
}

/**
 * The close-up: the view before, the framing, the view after the frames have run, then the picture.
 * @param {Page} p
 * @param {string[]} errors the page's errors
 */
async function closeUp(p, errors) {
  const before = await p.evaluate(goalAndView);
  const asked = await frame(p);
  await p.waitForTimeout(2500);
  checkViews(asked, before, await p.evaluate(goalAndView));

  await p.screenshot({ path: out });
  const target = ID === '' ? PART : ID;
  const hour = HOUR === '' ? '' : `, hour ${HOUR}`;
  const failed = errors.length > 0 ? ` (page errors: ${errors.slice(0, 3).join(' | ')})` : '';
  console.log(`saved ${out} (${target}, ${PRESET}, ${W}x${H}${ON ? ', on' : ''}${hour})${failed}`);
}

const chrome = process.env.CHROME_PATH ?? '';
const browser = await chromium.launch({
  headless: true,
  ...(chrome === '' ? { channel: 'chrome' } : { executablePath: chrome }),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
try {
  /** @type {string[]} */
  const errors = [];
  const p = await openGame(browser, errors);
  await openSandbox(p);
  await setPreset(p);
  if (LIST) {
    await listIds(p);
  } else {
    await setScene(p);
    await closeUp(p, errors);
  }
} finally {
  try {
    await browser.close();
  } catch {
    // the browser is gone
  }
  stop();
}
