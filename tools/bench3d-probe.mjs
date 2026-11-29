// The in-page probe of `tools/bench3d.mjs`: it times the frame's parts without changing them (the wraps are in `bench3d-timers.mjs`).
// Playwright sends each installer's source alone, so each one holds all it needs; they share the page's global `__b3`, and the tool reads
// the run through `__probe` (both typed with the other dev hooks).
import { installCpu, installGpu, installPasses, installPost, installRenders } from './bench3d-timers.mjs';

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/**
 * @typedef {object} Recording what one measured window saw
 * @property {number[]} frames the time between two frames, in ms
 * @property {Record<string, number>} cpu the main thread's ms in each part
 * @property {Record<string, number>} gpu the GPU's ms in each pass
 * @property {number} scenes how many times the scene was drawn
 * @property {number} shadows how many shadow maps were drawn
 * @property {number} drawn the frames the post chain drew
 * @property {number} calls
 * @property {number} tris
 * @property {number} rebuilds how many times the machine was rebuilt
 * @property {number[]} long the long tasks, in ms
 * @property {number} programs
 */
/** @typedef {(call: () => unknown, args: unknown[]) => unknown} Around what runs in place of a wrapped method */
/**
 * @typedef {object} Probe3d
 * @property {BoardHook} board
 * @property {Recording | null} rec null: no window is open
 * @property {number} prev the time of the frame before
 * @property {object | null} lastMachine
 * @property {{ q: WebGLQuery; label: string; rec: Recording } | null} open the GPU timer query that runs
 * @property {(map: Record<string, number>, key: string, value: number) => void} add
 * @property {(target: object, name: string, around: Around) => void} wrap replaces a method with `around` it
 * @property {(label?: string) => void} mark ends the GPU query; with a label, in a window, starts the next
 * @property {() => void} poll reads the GPU queries that are done
 */
/** @typedef {{ start: () => void; stop: () => Promise<Recording | null> }} ProbeApi */

/** In the page: sets `__b3`, and records the long tasks. */
export function installState() {
  const board = globalThis.__board;
  if (!board) {
    throw new Error('window.__board is missing');
  }
  // (a long run has no input: the frame limit for a player who is away must not time it)
  setInterval(() => {
    globalThis.dispatchEvent(new Event('pointermove'));
  }, 5000);
  globalThis.__b3 = {
    board,
    rec: null,
    prev: 0,
    lastMachine: board.three ? board.parts().machine : null,
    open: null,
    add: (map, key, value) => {
      map[key] = (map[key] ?? 0) + value;
    },
    wrap: (target, name, around) => {
      /** @type {unknown} */
      const method = Reflect.get(target, name);
      if (typeof method !== 'function') {
        throw new TypeError(`${name} is not a method`);
      }
      /** @this {unknown} @param {...unknown} args */
      const wrapped = function wrapped(...args) {
        return around(() => Reflect.apply(method, this, args), args);
      };
      Reflect.set(target, name, wrapped);
    },
    mark: () => {
      // (no GPU timers: `installGpu` replaces it)
    },
    poll: () => {
      // (no GPU timers: `installGpu` replaces it)
    },
  };
  new PerformanceObserver((l) => {
    const { rec } = globalThis.__b3;
    if (rec) {
      for (const e of l.getEntries()) {
        rec.long.push(Math.round(e.duration));
      }
    }
  }).observe({ type: 'longtask' });
}

/** In the page: records the frames and the machine rebuilds. */
export function installTick() {
  const tick = (/** @type {number} */ t) => {
    const state = globalThis.__b3;
    const { rec, board } = state;
    if (rec) {
      if (state.prev > 0) {
        rec.frames.push(t - state.prev);
      }
      const machine = board.three ? board.parts().machine : null;
      if (machine !== state.lastMachine) {
        state.lastMachine = machine;
        rec.rebuilds += 1;
      }
    }
    state.prev = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** In the page: sets `__probe`, which starts and stops a window. */
export function installApi() {
  globalThis.__probe = {
    start: () => {
      const state = globalThis.__b3;
      const counts = { scenes: 0, shadows: 0, drawn: 0, calls: 0, tris: 0, rebuilds: 0, programs: 0 };
      state.rec = { frames: [], cpu: {}, gpu: {}, long: [], ...counts };
      state.prev = 0;
    },
    stop: async () => {
      const state = globalThis.__b3;
      const { rec } = state;
      state.mark();
      state.rec = null;
      // (the last frames' GPU times come back a frame or two later)
      for (let i = 0; i < 12; i += 1) {
        await new Promise((resolve) => {
          requestAnimationFrame(resolve);
        });
        state.poll();
      }
      return rec;
    },
  };
}

/** In the page: true when the GPU can time its passes. */
export function gpuTimers() {
  const { board } = globalThis.__b3;
  return board.three && Boolean(board.renderer.getContext().getExtension('EXT_disjoint_timer_query_webgl2'));
}

/** Puts the probe in the running game. @param {import('playwright-core').Page} page */
export async function installProbe(page) {
  const wraps = [installCpu, installGpu, installPasses, installRenders, installPost];
  for (const step of [installState, ...wraps, installTick, installApi]) {
    await page.evaluate(step);
  }
}
