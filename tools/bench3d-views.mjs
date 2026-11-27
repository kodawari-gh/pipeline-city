// The scenarios of `tools/bench3d.mjs` that move the camera or the side door, and the ones with the machine running. Each scenario: `pre`
// sets the stage (not measured), `run` is measured, `post` undoes it (not measured). Optional: `meta()` adds fields to the report,
// `check(r)` throws on a dirty run; a `pre` that gives 'skip' leaves the scenario out.
import { startRunning } from './bench3d-stage.mjs';

/** @typedef {import('./bench3d-stage.mjs').Stage} Stage */
/** @typedef {import('./bench3d-stage.mjs').View} View */
/**
 * @typedef {object} Steps
 * @property {() => Promise<unknown>} [pre]
 * @property {() => Promise<unknown>} run
 * @property {() => Promise<unknown>} [post]
 * @property {() => { hover?: string; outline?: boolean }} [meta]
 * @property {(r: import('./bench3d-sum.mjs').Result) => Promise<unknown>} [check]
 */
/** @typedef {[string, Steps]} Scenario */

/** A view at rest. @returns {Scenario} */
const idle = (/** @type {Stage} */ { go, wait }, /** @type {string} */ name, /** @type {View} */ view) => [
  name,
  { pre: async () => go(view), run: async () => wait(3500) },
];

/** A flight from one view to the other. @returns {Scenario} */
const flight = (
  /** @type {Stage} */ { go, fly, wait },
  /** @type {string} */ name,
  /** @type {[View, View]} */ views,
) => [
  name,
  {
    pre: async () => go(views[0]),
    run: async () => {
      await fly(views[1]);
      await wait(3000);
    },
  },
];

/** The idle views and the flights between them. @returns {Scenario[]} */
export const viewScenarios = (/** @type {Stage} */ stage) => [
  idle(stage, 'room idle', 'flyToRoom'),
  idle(stage, 'board idle', 'flyToBoard'),
  idle(stage, 'cpu idle', 'flyToCpu'),
  flight(stage, 'fly room to board', ['flyToRoom', 'flyToBoard']),
  flight(stage, 'fly board to cpu', ['flyToBoard', 'flyToCpu']),
  flight(stage, 'fly cpu to room', ['flyToCpu', 'flyToRoom']),
];

/** The door by its key. @returns {Scenario[]} */
const keyDoor = (/** @type {Stage} */ { page, go, wait }) => {
  const press = async () => {
    await page.keyboard.press('o');
    await wait(2500);
  };
  return [
    ['door first open', { pre: async () => go('flyToRoom'), run: press }],
    ['door shut', { run: press }],
    ['door open again', { run: press, post: async () => page.keyboard.press('o') }],
  ];
};

/** The player's gesture: the pointer on the shut side panel, a click, the pointer stays there. @returns {Scenario[]} */
const clickDoor = (/** @type {Stage} */ { page, go, wait, at }) => {
  const click = async () => {
    await page.mouse.down();
    await page.mouse.up();
    await wait(2500);
  };
  const aim = async () => {
    await go('flyToRoom');
    const c = await at('case.side');
    if (c) {
      await page.mouse.move(c.x, c.y);
      await wait(500);
    }
  };
  return [
    ['door click', { pre: aim, run: click }],
    ['door click shut', { run: click, post: async () => go('flyToRoom', 1000) }],
  ];
};

export const doorScenarios = (/** @type {Stage} */ stage) => [...keyDoor(stage), ...clickDoor(stage)];

/** The three views with the machine on. @returns {Scenario[]} */
export const runningScenarios = (/** @type {Stage} */ stage) => {
  const { page, go, wait } = stage;
  const start = async () => {
    await page.evaluate(startRunning);
    await go('flyToRoom', 6000);
  };
  return [
    ['running room', { pre: start, run: async () => wait(3500) }],
    idle(stage, 'running board', 'flyToBoard'),
    idle(stage, 'running cpu', 'flyToCpu'),
  ];
};
