// The group probe of `tools/bench-groups.mjs`, in the page after the game starts: it files each Three.js draw by its group.
// Playwright sends each function's source alone, so each one holds all it needs. `installState` sets the page's global `__bg`; the other
// installers each set one `__bg*` helper (`bench-groups-held.mjs`, `-classify`, `-collect`), typed with the other dev hooks.

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */
import * as classes from './bench-groups-classify.mjs';
import { installBoxes, installTopDraws, installWindow } from './bench-groups-collect.mjs';
import * as held from './bench-groups-held.mjs';

/** @typedef {{ sec: string; grp: string; det: string; calls: number; tris: number }} Row what one group drew */
/** @typedef {Row & { object: import('./bench-groups-collect.mjs').Drawn }} Single what one object drew */
/**
 * @typedef {object} Groups
 * @property {boolean} rec
 * @property {Map<string, Row>} rows
 * @property {Map<string, Single>} objs
 * @property {Map<object, string>} lightNames
 * @property {import('three').Object3D[]} stack the scenes being rendered
 * @property {string} phase which part of the frame is drawing
 * @property {import('three').Object3D | null} shadowScene
 * @property {import('./bench-groups-held.mjs').Held | null} held what the frame's parts are now
 */

/** In the page: sets `__bg`, empty, once the 3D world is up. */
export function installState() {
  /** @type {unknown} */
  const found = Reflect.get(globalThis, '__bg');
  if (found !== undefined) {
    return 'installed';
  }
  const board = globalThis.__board;
  if (board?.three !== true) {
    return 'absent';
  }
  globalThis.__glc.c.three = board.renderer.getContext();
  globalThis.__bg = {
    rec: false,
    rows: new Map(),
    objs: new Map(),
    lightNames: new Map(),
    stack: [],
    phase: 'other',
    shadowScene: null,
    held: null,
  };
  return 'new';
}

/** In the page: wraps three class methods, to know which phase of the frame is drawing. */
export function installPhases() {
  const phased = (/** @type {object} */ obj, /** @type {string} */ name, /** @type {string} */ phase) => {
    /** @type {unknown} */
    const proto = Object.getPrototypeOf(obj);
    if (!(proto instanceof Object)) {
      return;
    }
    /** @type {unknown} */
    const method = Reflect.get(proto, name);
    if (typeof method !== 'function' || Reflect.get(method, '__bg') === true) {
      return;
    }
    /** @this {unknown} @param {...unknown} x */
    const wrapped = function wrapped(...x) {
      const G = globalThis.__bg;
      const was = G.phase;
      G.phase = phase;
      try {
        return /** @type {unknown} */ (Reflect.apply(method, this, x));
      } finally {
        G.phase = was;
      }
    };
    Reflect.set(wrapped, '__bg', true);
    Reflect.set(proto, name, wrapped);
  };
  const parts = globalThis.__board?.parts();
  if (parts?.room) {
    phased(parts.room, 'drawOutside', 'city');
  }
  if (parts?.post) {
    phased(parts.post, 'render', 'post');
    phased(parts.post, 'meter', 'post');
  }
  if (parts?.probe) {
    phased(parts.probe, 'step', 'probe');
  }
}

/** In the page: wraps the renderer's scene and shadow renders. They pass straight through when nothing records. */
export function installRenderWraps() {
  const board = globalThis.__board;
  if (!board) {
    return;
  }
  const { renderer, scene } = board;
  const G = globalThis.__bg;
  const render = renderer.render.bind(renderer);
  renderer.render = (s, camera) => {
    if (s === scene && G.rec) {
      G.held = globalThis.__bgRefresh();
    }
    G.stack.push(s);
    try {
      render(s, camera);
    } finally {
      G.stack.pop();
    }
  };
  const { shadowMap } = renderer;
  const shadows = shadowMap.render.bind(shadowMap);
  shadowMap.render = (lights, s, camera) => {
    const was = G.shadowScene;
    G.shadowScene = s;
    try {
      shadows(lights, s, camera);
    } finally {
      G.shadowScene = was;
    }
  };
}

/** In the page: wraps `renderBufferDirect`: each call is one object drawn. */
export function installDrawWrap() {
  const board = globalThis.__board;
  if (!board) {
    return;
  }
  const { renderer } = board;
  const G = globalThis.__bg;
  const add = (
    /** @type {import('./bench-groups-classify.mjs').Class} */ [sec, grp, det],
    /** @type {{ calls: number; tris: number }} */ { calls, tris },
    /** @type {import('three').Object3D} */ object,
  ) => {
    const k = `${sec}\u0001${grp}\u0001${det}`;
    const row = G.rows.get(k) ?? { sec, grp, det, calls: 0, tris: 0 };
    row.calls += calls;
    row.tris += tris;
    G.rows.set(k, row);
    if (sec !== 'shadow' && sec !== 'post') {
      const key = object.uuid + k;
      const single = G.objs.get(key) ?? { object, sec, grp, det, calls: 0, tris: 0 };
      single.calls += calls;
      single.tris += tris;
      G.objs.set(key, single);
    }
  };
  const draw = renderer.renderBufferDirect.bind(renderer);
  renderer.renderBufferDirect = (...args) => {
    const info = renderer.info.render;
    const before = { calls: info.calls, tris: info.triangles };
    draw(...args);
    const cost = { calls: info.calls - before.calls, tris: info.triangles - before.tris };
    if (G.rec && (cost.calls !== 0 || cost.tris !== 0)) {
      const { 1: drawnIn, 3: material, 4: object } = args;
      // (a shadow pass has no scene: the scene it draws is the shadow map's)
      /** @type {unknown} */
      const ofScene = drawnIn;
      add(globalThis.__bgClassify(object, material, ofScene === null), cost, object);
    }
  };
}

const STEPS = [
  held.installPartTops,
  held.installRoomTops,
  held.installHeld,
  held.installNames,
  classes.installOver,
  classes.installTaggedClass,
  classes.installMachineClass,
  classes.installSceneClass,
  classes.installPassClass,
  classes.installClassify,
  installBoxes,
  installTopDraws,
  installWindow,
  installPhases,
  installRenderWraps,
  installDrawWrap,
];

/** Installs the probe in the running game; false: the 3D world is not up. @param {import('playwright-core').Page} page */
export async function installGroups(page) {
  const state = await page.evaluate(installState);
  if (state === 'new') {
    for (const step of STEPS) {
      await page.evaluate(step);
    }
  }
  return state !== 'absent';
}
