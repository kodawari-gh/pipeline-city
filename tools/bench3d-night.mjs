// The scenario `room night hover` of `tools/bench3d.mjs`. (`bench3d-views.mjs` says what a scenario holds.)
// The owner's report (2026-11-12): the room at night, the case's side panel under the pointer (its outline on), the city in the window.
// `npm run bench:4k` runs it as he saw it: a 4K screen at 150 % (2560 x 1355 CSS px at dpr 1.5, a 3840 x 2032 canvas), Medium at 100 % scale,
// and pins the GPU with `--gpu 'RTX 5080'` plus `--need-timers`, so a run on another GPU or without GPU timers throws.
// The sim is paused while it runs (a sandbox key moves shadow casters). A moved key, a lit shadow map, a missed hover, an off outline or
// an empty recording throws.
import { H, W } from './bench3d-config.mjs';
import { hoverId, keyCount, outlineOn, pause, resume } from './bench3d-stage.mjs';

/** @typedef {import('./bench3d-stage.mjs').Stage} Stage */
/**
 * What `pre` saw, for the report and for `check`.
 * @typedef {{ hover: string; outline: boolean; speed: import('@/worker/protocol').Speed; keys: number }} Night
 */

/** Sets the night and puts the pointer on the case. Null: the case is on the screen; 'skip': it cannot be. */
const aim = async (/** @type {Stage} */ { page, go, wait, at, hour }, /** @type {Night} */ night) => {
  await go('flyToRoom', 1500);
  await hour(23);
  await wait(2500);
  const c = await at('case.side');
  if (!c) {
    // a phone in portrait: the overview stays in the room and holds the window and the desk, the case is off the right edge
    if (H > W) {
      console.log(`room night hover: skipped, the case is off the screen at ${W}x${H}`);
      await hour(null);
      return 'skip';
    }
    throw new Error('room night hover: case.side is not on screen');
  }
  await page.mouse.move(c.x, c.y);
  await wait(1000);
  const id = await page.evaluate(hoverId);
  if (id !== 'case.side') {
    throw new Error(`room night hover: the pointer is on ${id ?? 'nothing'}, not case.side`);
  }
  night.hover = id;
  return null;
};

const prepare = async (/** @type {Stage} */ stage, /** @type {Night} */ night) => {
  if ((await aim(stage, night)) === 'skip') {
    return 'skip';
  }
  const { page, wait } = stage;
  night.outline = await page.evaluate(outlineOn);
  console.log(`hover: ${night.hover}   outline: ${night.outline}`);
  if (!night.outline) {
    throw new Error('room night hover: the hover outline is off');
  }
  // pause the sim for the measured window; the old speed comes back in post
  night.speed = await page.evaluate(pause);
  await wait(300);
  night.keys = await page.evaluate(keyCount);
  return 'ready';
};

/** @returns {import('./bench3d-views.mjs').Scenario} */
export function nightScenario(/** @type {Stage} */ stage) {
  const { page, wait, hour } = stage;
  /** @type {Night} */
  const night = { hover: '', outline: false, speed: 0, keys: 0 };
  return [
    'room night hover',
    {
      pre: async () => prepare(stage, night),
      run: async () => wait(3500),
      post: async () => {
        await hour(null);
        await page.evaluate(resume, night.speed);
      },
      meta: () => ({ hover: night.hover, outline: night.outline }),
      check: async (r) => {
        const keys = await page.evaluate(keyCount);
        if (keys !== night.keys) {
          throw new Error(
            `room night hover: the key count changed during the run (${night.keys} before, ${keys} after)`,
          );
        }
        if (r.shadows > 0) {
          throw new Error(`room night hover: the shadow maps were drawn (${r.shadows} per frame, expected 0)`);
        }
      },
    },
  ];
}
