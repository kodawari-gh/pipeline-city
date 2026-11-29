// The measured run of `tools/bench3d.mjs`: each scenario in its order, one after the other.
import { assertRecording } from './bench3d-check.mjs';
import { NEED_TIMERS, ONLY, PROFILE } from './bench3d-config.mjs';
import { nightScenario } from './bench3d-night.mjs';
import { pointerScenarios } from './bench3d-pointer.mjs';
import { hottest } from './bench3d-profile.mjs';
import { printHot, row } from './bench3d-report.mjs';
import { stageOf } from './bench3d-stage.mjs';
import { sum } from './bench3d-sum.mjs';
import { doorScenarios, runningScenarios, viewScenarios } from './bench3d-views.mjs';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {import('playwright-core').CDPSession} Session */
/** @typedef {import('./bench3d-views.mjs').Steps} Steps */
/** @typedef {import('./bench3d-sum.mjs').Result} Result */

/** The measured window of one scenario. @returns {Promise<Result>} */
const measure = async (/** @type {Page} */ page, /** @type {Session} */ cdp, /** @type {Steps} */ steps) => {
  if (PROFILE) {
    await cdp.send('Profiler.start');
  }
  await page.evaluate(() => {
    globalThis.__probe.start();
  });
  const t0 = Date.now();
  await steps.run();
  const ms = Date.now() - t0;
  const raw = await page.evaluate(async () => globalThis.__probe.stop());
  if (!raw) {
    throw new Error('the probe recorded nothing');
  }
  const stopped = PROFILE ? await cdp.send('Profiler.stop') : null;
  /** @type {Result} */
  const r = sum(raw, ms);
  if (stopped) {
    r.profile = hottest(stopped.profile);
  }
  return Object.assign(r, steps.meta?.());
};

const escape = async (/** @type {Page} */ page) => {
  try {
    await page.keyboard.press('Escape');
  } catch {
    // the page is gone
  }
};

/** Runs the scenarios `--only` asks for, prints a line for each, and gives their reports. @param {Page} page @param {Session} cdp */
export async function runScenarios(page, cdp) {
  const stage = stageOf(page);
  const scenarios = [
    ...viewScenarios(stage),
    ...doorScenarios(stage),
    ...pointerScenarios(stage),
    nightScenario(stage),
    ...runningScenarios(stage),
  ];
  /** @type {Record<string, Result>} */
  const done = {};
  for (const [name, steps] of scenarios) {
    if (ONLY.length > 0 && !ONLY.some((o) => name.includes(o))) {
      continue;
    }
    if ((await steps.pre?.()) === 'skip') {
      continue;
    }
    const r = await measure(page, cdp, steps);
    done[name] = r;
    console.log(row(name, r));
    printHot(r);
    // check while the sim is still as pre left it (paused, for room night hover); then undo
    assertRecording(r, { name, needTimers: NEED_TIMERS, needOutline: name === 'room night hover' });
    await steps.check?.(r);
    await steps.post?.();
    await escape(page);
  }
  return done;
}
