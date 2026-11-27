// `npm run jobsheet -- <out.png> <job> [--preset level,ram,storage,gpus,npus] [--focus slot] [--view yaw,pitch,fill] [--speed n] [--cols n] [--crop x,y,w,h] [--max n] [--keep]`
// One command, one picture: runs a Build my PC job (`remove:<slot>` or `fit:<spec>:<slot>`, e.g. `fit:cpu2:cpu0`, `remove:vrm-sink0.fan0`) in a headless Chrome
// on the real GPU, records it with the CDP screencast, picks the middle frame of each step (at most --max, default 16) and writes ONE contact sheet
// labelled with the steps. The page reads and the sheet is composed in the page: no Python, no per-frame files. Reuses a running dev server (PORT 5245)
// and leaves it running with --keep, so the next run skips the 5 s start. About 15 s for a whole swap at --speed 2.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { glName } from './aircheck-page.mjs';
import { aimAt, buildPreset, composeSheet, jobIsDone, stageIsUp, startJob, watchSteps } from './jobsheet-page.mjs';

const args = process.argv.slice(2);
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : (args[i + 1] ?? '');
};
const pos = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'));
const out = path.resolve(pos[0] ?? 'jobsheet.png'),
  JOB = pos[1] ?? 'remove:vrm-sink0.fan0';
const FOCUS = flag('focus', (JOB.startsWith('fit:') ? JOB.split(':')[2] : JOB.split(':')[1]) ?? ''),
  VIEW = flag('view', '0.35,0.55,6'),
  SPEED = Number(flag('speed', '2'));
const COLS = Number(flag('cols', '4')),
  MAX = Number(flag('max', '16')),
  CROP = flag('crop', '0,0,1600,900').split(',').map(Number);
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5245 : envPort),
  url = `http://localhost:${PORT}/`;
mkdirSync(path.dirname(out), { recursive: true });

/** @typedef {{ data: string, at: number }} Frame one picture of the screencast, and when it came */
/** @typedef {{ s: string, at: number }} Step a step's name, and when it started */

/**
 * The frame nearest to a time; undefined when there is none.
 * @param {Frame[]} frames
 * @param {number} at
 */
function nearest(frames, at) {
  let [best] = frames;
  for (const f of frames) {
    if (best !== undefined && Math.abs(f.at - at) < Math.abs(best.at - at)) {
      best = f;
    }
  }
  return best;
}

/**
 * At most `max` of the list, spread evenly from its first to its last.
 * @template T
 * @param {T[]} list
 * @param {number} max
 */
function thin(list, max) {
  return list.length > max
    ? Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / (max - 1))])
    : list;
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
    stdio: 'ignore',
    detached: args.includes('--keep'),
  });
  if (args.includes('--keep')) {
    server.unref();
  }
  for (let i = 0; i < 100 && !(await up()); i++) {
    await sleep(150);
  }
}
const t0 = Date.now();
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } }),
    p = await ctx.newPage();
  p.on('console', (m) => {
    if (m.type() === 'error') {
      console.log('console:', m.text());
    }
  });
  await p.goto(url);
  await p.click('text=Build my PC');
  await p.waitForFunction(stageIsUp, null, { timeout: 30_000 });
  const gl = await p.evaluate(glName);
  if (/swiftshader|llvmpipe/iu.test(gl) && (process.env.SOFTWARE ?? '') === '') {
    console.log('software GL:', gl);
    process.exit(1);
  }
  // `--preset level,ram,storage,gpus,npus`: play the job on that ready-made machine (as `buildPreset` makes it: level 0 is a Mini, 0.3 a Micro, 0.65 a Mid, 1 a Full tower) instead of the maxed one
  const preset = flag('preset', '');
  if (preset !== '') {
    const [level, ram, storage, gpus, npus] = preset.split(',').map(Number);
    await p.evaluate(buildPreset, { name: 'x', level, ram, storage, gpus, npus });
    await p.waitForTimeout(2500);
  }
  // (the machine stands once the first frames draw: aim the camera at the focus part)
  await p.evaluate(aimAt, [FOCUS, VIEW]);
  const cdp = await ctx.newCDPSession(p);
  /** @type {Frame[]} */
  const shots = [];
  const ack = async (/** @type {number} */ sessionId) => {
    try {
      await cdp.send('Page.screencastFrameAck', { sessionId });
    } catch {
      /* the screencast has stopped */
    }
  };
  cdp.on('Page.screencastFrame', (f) => {
    void ack(f.sessionId);
    shots.push({ data: f.data, at: Date.now() });
  });
  /** @type {Step[]} */
  const steps = [];
  await p.exposeFunction('__step', (/** @type {string} */ s, /** @type {number} */ at) => {
    steps.push({ s, at });
  });
  await p.evaluate(watchSteps, SPEED);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, everyNthFrame: 1 });
  await p.evaluate(startJob, JOB);
  await p.waitForFunction(jobIsDone, null, { timeout: 300_000, polling: 100 }).catch(() => {
    /* a job that never ends still gets its sheet */
  });
  await cdp.send('Page.stopScreencast');
  // the middle frame of each step, thinned evenly to --max
  const spans = steps
    .filter((step) => step.s !== '')
    .map((step) => ({ s: step.s, a: step.at, b: (steps[steps.indexOf(step) + 1] ?? { at: Date.now() }).at }));
  const middles = spans.flatMap((w) => {
    const f = nearest(shots, (w.a + w.b) / 2);
    return f === undefined ? [] : [{ s: w.s, data: f.data }];
  });
  const pick = thin(middles, MAX);
  const png = await p.evaluate(composeSheet, { pick, cols: COLS, crop: CROP });
  writeFileSync(out, Buffer.from(png, 'base64'));
  console.log(
    `${out}: ${pick.length} steps of ${spans.length}, ${shots.length} frames, GL ${gl}, ${((Date.now() - t0) / 1000).toFixed(1)} s`,
  );
} finally {
  await browser.close();
  if (server && !args.includes('--keep')) {
    server.kill();
  }
}
