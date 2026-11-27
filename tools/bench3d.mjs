// `npm run bench:3d -- [out.json] [--lowpower] [--size 1920x1080] [--dpr 1] [--only a,b] [--preset High] [--scale 1] [--baseline old.json] [--top 6] [--no-profile] [--no-vsync-off] [--gpu <regex>] [--need-timers]`:
// plays the game with the real pointer on the real GPU and measures what a player feels: the idle views, the flights, the side door, the hover, a cable pulled
// and plugged, a part lifted, the running machine. Each scenario prints its frame times; out.json keeps, per scenario, the time of each part of the frame
// (`cpu`), the GPU time of each pass (`gpu`, with EXT_disjoint_timer_query), how many times the scene and the shadow maps were drawn per frame, the draw
// calls, the machine rebuilds, the long tasks and the hottest functions of a CPU profile. Compare two runs with `--baseline old.json`. It starts its own dev
// server on PORT (5197), so no hot update changes the code under it; `window.__board` exists only there. Nothing here is a pass or a fail: it reports,
// except that `--gpu <regex>` throws if the GL renderer string does not match, `--need-timers` throws if EXT_disjoint_timer_query_webgl2 is missing, and
// `room night hover` (skipped on a portrait screen, where the overview does not hold the case) throws on a missed hover, a moved key, a drawn shadow map or an off outline, and any scenario throws on a recording with no frames, no draw calls, or no GPU pass times when `--need-timers` is set.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BASELINE, H, OUT, PRESET_NAME, W } from './bench3d-config.mjs';
import { applySettings, openGame, prepare } from './bench3d-page.mjs';
import { compare, head } from './bench3d-report.mjs';
import { runScenarios } from './bench3d-run.mjs';
import { launch, serve, stop } from './bench3d-server.mjs';
import { sceneSize } from './bench3d-size.mjs';
import { stageOf } from './bench3d-stage.mjs';

/** The size of the scene at the board and in the room. @param {import('playwright-core').Page} page */
const sceneSizes = async (page) => {
  const { go } = stageOf(page);
  await go('flyToBoard');
  const board = await page.evaluate(sceneSize);
  await go('flyToRoom');
  const room = await page.evaluate(sceneSize);
  return { board, room };
};

/** The whole run in one browser: the scenarios, the scene sizes, the saved report. @param {import('playwright-core').Browser} browser */
const bench = async (browser) => {
  const { page, errors } = await openGame(browser);
  const { cdp, gl } = await prepare(page);
  await applySettings(page);
  const when = new Date().toISOString();
  console.log(head());
  const scenarios = await runScenarios(page, cdp);
  const scene = await sceneSizes(page);
  console.log('scene', JSON.stringify(scene));
  if (errors.length > 0) {
    console.log('page errors:', errors.slice(0, 4).join(' | '));
  }
  const size = `${W}x${H}`;
  const report = { when, renderer: '3d', gl, size, preset: PRESET_NAME, scene, scenarios, errors };
  if (OUT !== '') {
    writeFileSync(path.resolve(OUT), JSON.stringify(report, null, 1));
    console.log('saved', path.resolve(OUT));
  }
  if (BASELINE !== '' && existsSync(BASELINE)) {
    compare(BASELINE, scenarios);
  }
};

const server = await serve();
const browser = await launch();
try {
  await bench(browser);
} finally {
  await stop(browser, server);
}
process.exit();
