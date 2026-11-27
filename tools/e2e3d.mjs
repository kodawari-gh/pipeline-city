// `node tools/e2e3d.mjs [chromium|firefox|webkit] [--baseline dir] [--url http://localhost:5173] [--lowpower]`: drives the 3D game (`?3d`) with the real pointer and checks
// the interaction (install a part from the inventory, lift it to the shelf, plug and eject a key, pull a cable and plug it back), prints the frame rate and
// the GL renderer, and with `--baseline dir` compares the room, board and CPU views with the shots saved there (the first run saves them; a mean
// difference over 2 % fails). Keep the baselines outside the repo. Needs the dev server (`npm run dev`) and, for firefox / webkit,
// `npx playwright-core install firefox webkit`. Exits 1 when a check fails.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, firefox, webkit } from 'playwright-core';
import {
  aimAtTpm,
  buyPart,
  fly,
  frameRate,
  gameRenderer,
  meanDifference,
  pressPower,
  readState,
  screenOf,
} from './e2e3d-page.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ x: number, y: number }} Point */
/** @typedef {Parameters<typeof fly>[0]} View */

const args = process.argv.slice(2);
/**
 * @param {string} n
 * @param {string} d
 * @returns {string}
 */
const flag = (n, d) => {
  const i = args.indexOf(`--${n}`);
  if (i === -1) {
    return d;
  }
  return args[i + 1] ?? d;
};
const which = ['firefox', 'webkit'].find((b) => args.includes(b)) ?? 'chromium';
const lowPower = args.includes('--lowpower'); // the integrated GPU, where there is one
const url = flag('url', 'http://localhost:5173') + (lowPower ? '/?3d&lowpower' : '/?3d');
const baseline = flag('baseline', '');
/** @type {View[]} */
const VIEWS = ['flyToRoom', 'flyToBoard', 'flyToCpu'];
/** @type {string[]} */
const failed = [];

/**
 * @param {string} name
 * @param {boolean} ok
 */
function check(name, ok) {
  console.log(ok ? 'ok  ' : 'FAIL', name);
  if (!ok) {
    failed.push(name);
  }
}

async function launch() {
  if (which === 'firefox') {
    return firefox.launch({ headless: true });
  }
  if (which === 'webkit') {
    return webkit.launch({ headless: true });
  }
  return chromium.launch({
    headless: true,
    channel: 'chrome',
    args: [
      '--enable-gpu',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      ...(lowPower ? ['--force_low_power_gpu'] : []),
    ],
  });
}

/** @param {Page} p */
async function startSandbox(p) {
  await p.goto(url);
  await p.waitForTimeout(1500);
  await p.click('text=Sandbox');
  await p.click('button:has-text("Start")');
  await p.waitForFunction(() => Boolean(globalThis.__board), null, { timeout: 30_000 });
  await p.waitForTimeout(2500);
}

/**
 * @param {Page} p
 * @param {View} name
 */
async function view(p, name) {
  await p.evaluate(fly, name);
  await p.waitForTimeout(2500);
}

/** @param {{ x: number, y: number, width: number, height: number }} box */
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/**
 * Drags with the real pointer; `hold` waits over the target before the release.
 * @param {Page} p
 * @param {{ from: Point, to: Point, hold?: number }} stroke
 */
async function drag(p, { from, to, hold = 0 }) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.waitForTimeout(50);
  await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await p.mouse.move(to.x, to.y, { steps: 6 });
  if (hold > 0) {
    await p.waitForTimeout(hold);
  }
  await p.mouse.up();
  await p.waitForTimeout(1200);
}

/**
 * Compares a view's shot with the one saved in the baseline folder; the first run saves it.
 * @param {Page} p
 * @param {View} v
 */
async function compareView(p, v) {
  await view(p, v);
  const png = await p.screenshot();
  const f = path.resolve(baseline, `${which}-${v}.png`);
  if (!existsSync(f)) {
    writeFileSync(f, png);
    console.log('saved baseline', f);
    return;
  }
  const diff = await p.evaluate(meanDifference, [readFileSync(f).toString('base64'), png.toString('base64')]);
  check(`${v} matches its baseline (${(diff * 100).toFixed(2)} % off)`, diff < 0.02);
}

/** @param {Page} p */
async function compareShots(p) {
  mkdirSync(baseline, { recursive: true });
  for (const v of VIEWS) {
    await compareView(p, v);
  }
}

/** @param {Page} p */
async function toggleShelf(p) {
  await p.click('.invbtn:has-text("Inventory")').catch(() => {
    /* no button: the checks that follow say what fails */
  });
}

/** @param {Page} p */
async function hasModule(p) {
  const s = await p.evaluate(readState);
  return s.devices.some((d) => d.kind === 'tpm');
}

/** @param {Page} p */
async function installFromInventory(p) {
  await p.evaluate(buyPart, 'tpm1');
  await view(p, 'flyToBoard');
  await toggleShelf(p);
  await p.waitForTimeout(600);
  const tile = await p.$('[data-inv][title*="Secure module" i]');
  const box = await tile?.boundingBox();
  const sock = await p.evaluate(screenOf, 'tpm0');
  if (box && sock) {
    await drag(p, { from: centre(box), to: sock });
  }
  check('a part dragged from the inventory installs on its socket', await hasModule(p));
}

/** @param {Page} p */
async function liftToShelf(p) {
  // the part is lifted from higher up, clear of the shelf
  await p.evaluate(aimAtTpm);
  await p.waitForTimeout(1500);
  const s = await p.evaluate(readState);
  const dev = s.devices.find((d) => d.kind === 'tpm')?.id;
  const from = dev === undefined ? null : await p.evaluate(screenOf, dev);
  const inv = await p.$('.inv');
  const shelf = await inv?.boundingBox();
  if (from && shelf) {
    await drag(p, { from, to: centre(shelf) });
  }
  check('an installed part dragged to the shelf is unmounted', !(await hasModule(p)));
}

/** @param {Page} p */
async function plugAndEject(p) {
  // (the shelf is shut first: it covers the key tray)
  await toggleShelf(p);
  await view(p, 'flyToRoom');
  const { key } = await p.evaluate(readState);
  if (key === null) {
    return;
  }
  const kp = await p.evaluate(screenOf, `key:${key}`);
  const usb = await p.evaluate(screenOf, 'usb');
  if (kp && usb) {
    await drag(p, { from: kp, to: usb });
  }
  const inPort = await p.evaluate(readState);
  check('a key dragged to the USB port plugs in', inPort.plugged === key);
  const pk = await p.evaluate(screenOf, `key:${key}`);
  if (pk) {
    await drag(p, { from: pk, to: { x: 800, y: 700 } });
  }
  const out = await p.evaluate(readState);
  check('the plugged key dragged away ejects', out.plugged === null);
}

/** @param {Page} p */
async function atxConnected(p) {
  const s = await p.evaluate(readState);
  return s.cables.find((c) => c.id === 'atx')?.connected;
}

/** @param {Page} p */
async function pullAndPlugCable(p) {
  // (the PSU's leads only move while the machine is off: a plugged key starts it)
  const { powered } = await p.evaluate(readState);
  if (powered) {
    await p.evaluate(pressPower);
    await p.waitForTimeout(1500);
  }
  await view(p, 'flyToBoard');
  const plug = await p.evaluate(screenOf, 'cable.atx');
  const socket = await p.evaluate(screenOf, 'atx');
  if (!plug || !socket) {
    return;
  }
  // pulled past its latch and let go away from its socket: the plug falls on its cable and stays there
  await drag(p, { from: plug, to: { x: 60, y: 450 } });
  await p.waitForTimeout(3000);
  check('a cable pulled out and dropped off its socket stays out', (await atxConnected(p)) === false);
  // picked up again and let go on its socket: it slides in
  const again = await p.evaluate(screenOf, 'cable.atx');
  if (again) {
    await drag(p, { from: again, to: socket, hold: 400 });
  }
  check('a loose cable dropped on its socket plugs in', (await atxConnected(p)) === true);
}

async function main() {
  const browser = await launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await context.newPage();
  /** @type {string[]} */
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errs.push(`console: ${m.text()}`);
    }
  });
  await startSandbox(p);
  console.log(which, await p.evaluate(gameRenderer));
  console.log('FPS', await p.evaluate(frameRate));
  // the shots first, from the machine as it starts
  if (baseline !== '') {
    await compareShots(p);
  }
  // 1. install from the inventory, 2. lift it to the shelf, 3. keys, 4. a cable
  await installFromInventory(p);
  await liftToShelf(p);
  await plugAndEject(p);
  await pullAndPlugCable(p);
  check('no page errors', errs.length === 0);
  if (errs.length > 0) {
    console.log(errs.slice(0, 4).join('\n'));
  }
  await browser.close();
  process.exit(failed.length > 0 ? 1 : 0);
}

// (last: the constants above must exist when it runs)
await main();
