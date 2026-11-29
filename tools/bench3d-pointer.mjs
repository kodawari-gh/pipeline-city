// The scenarios of `tools/bench3d.mjs` that work with the pointer: the hover, the zoom, the orbit, a cable, a part and a panel.
// (`bench3d-views.mjs` says what a scenario holds.)
import { H, W } from './bench3d-config.mjs';
import { circle, partId, zigzag } from './bench3d-stage.mjs';

/** @typedef {import('./bench3d-stage.mjs').Stage} Stage */
/** @typedef {import('./bench3d-views.mjs').Scenario} Scenario */

/** @returns {Scenario[]} */
const hoverScenarios = (/** @type {Stage} */ { page, go, wait, at, trace }) => {
  const rest = async () => {
    await go('flyToBoard');
    const c = (await at('cable.atx')) ?? { x: W / 2, y: H / 2 };
    await page.mouse.move(c.x, c.y);
    await wait(500);
  };
  return [
    ['hover held', { pre: rest, run: async () => wait(3000) }],
    ['hover sweep', { pre: async () => go('flyToBoard'), run: async () => trace(4000, zigzag) }],
  ];
};

/** @returns {Scenario[]} */
const cameraScenarios = (/** @type {Stage} */ { page, go, wait, trace }) => {
  const centre = async () => {
    await go('flyToBoard');
    await page.mouse.move(W / 2, H / 2);
  };
  const zoom = async () => {
    for (let i = 0; i < 90; i += 1) {
      await page.mouse.wheel(0, i < 45 ? -60 : 60);
      await wait(40);
    }
  };
  const orbit = async () => {
    await page.mouse.move(W / 2, H / 2);
    await page.mouse.down({ button: 'right' });
    await trace(3000, circle({ x: W / 2, y: H / 2 }, 240));
    await page.mouse.up({ button: 'right' });
  };
  return [
    ['zoom in and out', { pre: centre, run: zoom }],
    ['orbit', { pre: async () => go('flyToRoom'), run: orbit, post: async () => go('flyToRoom', 1500) }],
  ];
};

/** @returns {Scenario[]} */
const cableScenarios = (/** @type {Stage} */ { page, go, wait, at, trace }) => {
  const pull = async () => {
    const c = await at('cable.atx');
    if (!c) {
      return;
    }
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await wait(50);
    await trace(3000, circle({ x: W * 0.45, y: H * 0.5 }, 260));
    // let go away from the socket: the plug falls on its cable and comes to rest
    await page.mouse.move(60, 450, { steps: 6 });
    await page.mouse.up();
    await wait(3500);
  };
  const plug = async () => {
    const c = await at('cable.atx');
    const s = await at('atx');
    if (!c || !s) {
      return;
    }
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await wait(50);
    await page.mouse.move(s.x, s.y, { steps: 20 });
    await wait(300);
    await page.mouse.up();
    await wait(2000);
  };
  return [
    ['cable pull', { pre: async () => go('flyToBoard'), run: pull }],
    ['cable plug', { run: plug }],
  ];
};

/** @returns {Scenario[]} */
const partScenarios = (/** @type {Stage} */ { page, go, wait, at, trace }) => {
  const lift = async () => {
    const id = await page.evaluate(partId);
    const c = id === null ? null : await at(id);
    if (!c) {
      return;
    }
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await wait(50);
    await trace(2500, circle({ x: c.x, y: c.y }, 120));
    await page.mouse.move(c.x, c.y, { steps: 6 });
    await page.mouse.up();
    await wait(1500);
  };
  const open = async () => {
    await page.click('[aria-label=Menu]');
    await page.click('role=menuitem[name=/Settings/]');
    await wait(2500);
  };
  return [
    ['part lift', { pre: async () => go('flyToBoard'), run: lift }],
    [
      'panel open',
      { pre: async () => go('flyToRoom'), run: open, post: async () => page.click('.pl-menu.settings .pl-back') },
    ],
  ];
};

export const pointerScenarios = (/** @type {Stage} */ stage) => [
  ...hoverScenarios(stage),
  ...cameraScenarios(stage),
  ...cableScenarios(stage),
  ...partScenarios(stage),
];
