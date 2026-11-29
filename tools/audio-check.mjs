// `node tools/audio-check.mjs [--no-build] [--png <out.png>]`: the audio engine on the compiled game (`vite build`, then `vite preview`, as
// `tools/shot.mjs --prod` does), in a headless Chrome on the real GPU (ANGLE/D3D11; it stops on SwiftShader). It checks structure, not sound:
//   - decode lengths: each ambience loop equals its manifest count (`samples`); each music stem is at least its padded length (loop + 2 x loopPadSamples)
//   - no sound before the first gesture: no AudioContext and no source start before a click
//   - unlock: the context runs after the first gesture, and sources start then
//   - 64x spam: install and cable cues called in a burst through the cue board (`?debug`, the real playCue path, 15 ms cadence, not the
//     game clock): the voice count (`window.__audioProbe.voices`, filled by engine.ts) never above 24; the master peak (a tap on the output) under 1.0
//   - no console error and no page error
// Not in this check (ticket #67): loop seams (offline: `tools/loop-seams.mjs`); memory across three level-ups (vitest: music.levelKey.test.ts).
// The decoded stem keys at boot are printed as INFO only.
// The manifest counts are read from src/app/audio/mixTokens.ts (generated; plain JSON inside a TS const).
// The checks are in tools/audio-check-checks.mjs, the page code in tools/audio-check-page.mjs, the server in tools/audio-check-server.mjs.
// env: PORT (5198), CHROME_PATH (default: the installed Chrome)
// exit: 0 all checks pass; 1 a check failed; 2 software GL or no renderer; 3 build, server or port problem
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { checkDecodes, checkGesture, checkSpam, instrumentedPage, settleDecodes } from './audio-check-checks.mjs';
import { decodesSeen, stemKeys } from './audio-check-page.mjs';
import { serveBuild } from './audio-check-server.mjs';
import { rendererName } from './shot-page.mjs';

const args = process.argv.slice(2);
/** The value after `--name`; `d` when the flag is absent; undefined when no value follows it. */
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
};
const envPort = process.env.PORT ?? '';
const PORT = Number(envPort === '' ? 5198 : envPort);
const url = `http://localhost:${PORT}/`;
const png = flag('png', '') ?? '';

// ---- the manifest counts ----
const tokens = readFileSync(path.resolve(import.meta.dirname, '../src/app/audio/mixTokens.ts'), 'utf8');
const at = (/** @type {string} */ key) => {
  const i = tokens.indexOf(`"${key}": {`);
  if (i === -1) {
    throw new Error(`no ${key} in mixTokens.ts`);
  }
  return i;
};
const field = (/** @type {string} */ name, /** @type {number} */ from) => {
  const m = new RegExp(`"${name}": (\\d+)`, 'u').exec(tokens.slice(from));
  if (m === null) {
    throw new Error(`no ${name} after ${String(from)}`);
  }
  return Number(m[1]);
};
const amb = {
  amb_room_city_loop: field('samples', at('amb_room_city_loop')),
  amb_machine_hum_loop: field('samples', at('amb_machine_hum_loop')),
};
const MUSIC = at('music');
const counts = {
  amb,
  loop: field('loopSamples', MUSIC),
  menuLoop: field('menuLoopSamples', MUSIC),
  pad: field('loopPadSamples', MUSIC),
};

const stop = await serveBuild({ port: PORT, url, skipBuild: args.includes('--no-build') });

const chrome = process.env.CHROME_PATH ?? '';
const gpu = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
const browser = await chromium.launch({
  headless: true,
  ...(chrome === '' ? { channel: 'chrome' } : { executablePath: chrome }),
  args: gpu,
});

/** @typedef {{ name: string, detail: string, ok?: boolean, info?: boolean }} Result */
/** @type {Result[]} */
const results = [];
/** @type {import('./audio-check-checks.mjs').Check} */
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
};
/** True while nothing set an exit code. */
const noExitCode = () => (process.exitCode ?? 0) === 0 || process.exitCode === '';

try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  const p = await instrumentedPage(context, errors);
  p.on('console', (m) => {
    if (m.text().includes('ambience loop length differs')) {
      warnings.push(m.text().slice(0, 200));
    }
  });
  await p.goto(url);
  const renderer = await p.evaluate(rendererName);
  console.log('GL renderer:', renderer);
  if (/swiftshader|llvmpipe|software/iu.test(renderer)) {
    console.log('The browser fell back to software GL: stopping.');
    process.exitCode = 2;
    throw new Error('software GL');
  }
  await p.waitForSelector('.pl-menu.mainmenu .pl-spine', { timeout: 150_000 });

  // decodes run before any gesture (OfflineAudioContext): wait until they stop
  await settleDecodes(p);
  await checkGesture(p, check);
  checkDecodes(await p.evaluate(decodesSeen), counts, check);
  const keysBoot = await p.evaluate(stemKeys);
  results.push({ info: true, name: 'stem keys decoded at boot', detail: String(keysBoot) });

  // ---- 64x spam: a second page ----
  await checkSpam(await instrumentedPage(context, errors), url, check);

  check('no console or page error', errors.length === 0, errors.length > 0 ? errors.slice(0, 3).join(' | ') : 'none');
  if (warnings.length > 0) {
    check('ambience length warning', false, warnings.join(' | '));
  }

  if (png !== '') {
    await p.screenshot({ path: path.resolve(png) });
  }
} catch (error) {
  if (noExitCode()) {
    process.exitCode = 1;
  }
  check('run completed', false, error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
  stop();
}

/** @param {Result} r */
function tag(r) {
  if (r.info === true) {
    return 'INFO';
  }
  return r.ok === true ? 'PASS' : 'FAIL';
}
for (const r of results) {
  console.log(`${tag(r)}  ${r.name}: ${r.detail}`);
}
const checks = results.filter((r) => r.info !== true);
if (checks.some((r) => r.ok !== true) && noExitCode()) {
  process.exitCode = 1;
}
console.log(
  'Not in this check: loop seams (tools/loop-seams.mjs); memory across three level-ups (music.levelKey.test.ts).',
);
process.exit(process.exitCode ?? (checks.every((r) => r.ok === true) ? 0 : 1));
