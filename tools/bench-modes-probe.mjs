// The GL probe of `tools/bench-modes.mjs`, in the page before the game: it counts the GL work and the frames (`bench-modes-frames.mjs`).
// Playwright sends each function's source alone, so each one holds all it needs. They share the page's globals `__bmp` (the counts),
// `__bmGpu` (the GPU timer) and `__bmRead` (the reader of a window), typed with the other dev hooks. No installer calls another one's
// global while it installs, so their order does not matter.

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */
import { installFrames, installReader, installWindow } from './bench-modes-frames.mjs';

/** @typedef {WebGLRenderingContext | WebGL2RenderingContext} Gl */
/** @typedef {{ calls: number; tris: number; drawn: number }} Bucket the work of one context */
/** @typedef {{ TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }} TimerExt */
/** @typedef {{ g: WebGL2RenderingContext; q: WebGLQuery; ext: TimerExt; at: [number, number] }} Pending a GPU query not read yet */
/**
 * What a window of frames counted. `drawn`: the intervals of the frames that drew into a canvas, `nd`: their count; `gpu`: the GPU ms of
 * each animation frame, by frame number `fn`, for window `win`.
 * @typedef {object} Counts
 * @property {number} calls
 * @property {number} tris
 * @property {Set<Gl>} ctx
 * @property {number[]} frames
 * @property {boolean} rec
 * @property {number} last
 * @property {number} long
 * @property {Map<Gl, Bucket>} by
 * @property {number[]} drawn
 * @property {number} dlast
 * @property {number} nd
 * @property {number} fn
 * @property {number} win
 * @property {Map<number, number>} gpu
 * @property {Pending[]} pend
 * @property {boolean} timer
 * @property {number} disjoint
 */
/**
 * @typedef {object} Probe
 * @property {Counts} c
 * @property {WeakMap<Gl, boolean>} off a context with a framebuffer bound
 * @property {Set<Gl>} shot the contexts that drew into their canvas in this frame
 * @property {(g: Gl) => Bucket} bucket
 */
/** @typedef {{ work: (g: Gl) => void; poll: () => void }} GpuTimer */
/**
 * What a window recorded.
 * @typedef {Pick<Counts, 'frames' | 'calls' | 'tris' | 'long' | 'drawn' | 'nd' | 'timer' | 'disjoint'> & {
 *   contexts: number; pixels: number[]; shown: boolean[]; by: (Bucket & { w: number; h: number })[]; gpu: number[] }} Sample
 */

/** In the page: sets `__bmp`. */
export function installCounts() {
  /** @type {Counts} */
  const c = {
    calls: 0,
    tris: 0,
    ctx: new Set(),
    frames: [],
    rec: false,
    last: 0,
    long: 0,
    by: new Map(),
    drawn: [],
    dlast: 0,
    nd: 0,
    fn: 0,
    win: 0,
    gpu: new Map(),
    pend: [],
    timer: false,
    disjoint: 0,
  };
  globalThis.__bmp = {
    c,
    off: new WeakMap(),
    shot: new Set(),
    bucket: (g) => {
      const b = c.by.get(g) ?? { calls: 0, tris: 0, drawn: 0 };
      c.by.set(g, b);
      return b;
    },
  };
}

/** In the page: sets `__bmGpu.work`, the GPU time of the GL work. */
export function installGpuTimer() {
  /** @type {WeakMap<Gl, { ext: TimerExt; open: boolean } | null>} */
  const timers = new WeakMap();
  const timer = (/** @type {WebGL2RenderingContext} */ g) => {
    if (!timers.has(g)) {
      /** @type {unknown} */
      const found = g.getExtension('EXT_disjoint_timer_query_webgl2');
      const ext =
        typeof found === 'object' && found !== null && 'TIME_ELAPSED_EXT' in found && 'GPU_DISJOINT_EXT' in found
          ? { TIME_ELAPSED_EXT: Number(found.TIME_ELAPSED_EXT), GPU_DISJOINT_EXT: Number(found.GPU_DISJOINT_EXT) }
          : null;
      timers.set(g, ext ? { ext, open: false } : null);
      if (ext) {
        globalThis.__bmp.c.timer = true;
      }
    }
    return timers.get(g);
  };
  globalThis.__bmGpu = {
    ...globalThis.__bmGpu,
    // the GPU time: one query from a context's first GL work in a callback to the callback's end (queries cannot nest), filed under its frame
    work: (g) => {
      const { c, off, shot } = globalThis.__bmp;
      if (off.get(g) !== true && 'isConnected' in g.canvas && g.canvas.isConnected) {
        shot.add(g);
      }
      if (!c.rec || !(g instanceof WebGL2RenderingContext)) {
        return;
      }
      const s = timer(g);
      if (!s || s.open) {
        return;
      }
      const q = g.createQuery();
      /** @type {[number, number]} */
      const at = [c.win, c.fn];
      g.beginQuery(s.ext.TIME_ELAPSED_EXT, q);
      s.open = true;
      queueMicrotask(() => {
        g.endQuery(s.ext.TIME_ELAPSED_EXT);
        s.open = false;
        c.pend.push({ g, q, ext: s.ext, at });
      });
    },
  };
}

/** In the page: sets `__bmGpu.poll`, which reads the finished GPU queries. */
export function installGpuPoll() {
  globalThis.__bmGpu = {
    ...globalThis.__bmGpu,
    poll: () => {
      const { c } = globalThis.__bmp;
      c.pend = c.pend.filter(({ g, q, ext, at }) => {
        const lost = g.isContextLost();
        if (!lost && g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE) !== true) {
          return true;
        }
        if (!lost) {
          if (g.getParameter(ext.GPU_DISJOINT_EXT) === true) {
            c.disjoint += 1;
          } else if (at[0] === c.win) {
            c.gpu.set(at[1], (c.gpu.get(at[1]) ?? 0) + Number(g.getQueryParameter(q, g.QUERY_RESULT)) / 1e6);
          }
        }
        g.deleteQuery(q);
        return false;
      });
    },
  };
}

/** In the page: wraps the draw calls of both WebGL prototypes. */
export function installDrawCounts() {
  // `n`: the vertices of each instance, `inst`: the instances
  const count = (/** @type {Gl} */ g, /** @type {{ mode: number; n: number; inst: number }} */ { mode, n, inst }) => {
    const { c, bucket } = globalThis.__bmp;
    if (!c.rec) {
      return;
    }
    c.calls += 1;
    // (TRIANGLES; TRIANGLE_STRIP and TRIANGLE_FAN)
    let each = mode === 4 ? n / 3 : 0;
    if (mode === 5 || mode === 6) {
      each = n - 2;
    }
    const k = each * inst;
    c.tris += k;
    const b = bucket(g);
    b.calls += 1;
    b.tris += k;
  };
  // each call's argument positions of its vertex count and its instance count (-1: not instanced)
  /** @type {[string, number, number][]} */
  const draws = [
    ['drawElements', 1, -1],
    ['drawArrays', 2, -1],
    ['drawElementsInstanced', 1, 4],
    ['drawArraysInstanced', 2, 3],
  ];
  for (const G of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const P = G.prototype;
    for (const [name, countAt, instAt] of draws) {
      /** @type {unknown} */
      const draw = Reflect.get(P, name);
      if (typeof draw === 'function') {
        /** @this {Gl} @param {...unknown} a */
        const counted = function counted(...a) {
          globalThis.__bmp.c.ctx.add(this);
          count(this, { mode: Number(a[0]), n: Number(a[countAt]), inst: Number(a[instAt] ?? 1) });
          globalThis.__bmGpu.work(this);
          return /** @type {unknown} */ (Reflect.apply(draw, this, a));
        };
        Reflect.set(P, name, counted);
      }
    }
  }
}

/** In the page: wraps the calls of both WebGL prototypes that touch a target without a draw. */
export function installTargetWatch() {
  for (const G of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const P = G.prototype;
    for (const name of ['clear', 'blitFramebuffer']) {
      /** @type {unknown} */
      const call = Reflect.get(P, name);
      if (typeof call === 'function') {
        /** @this {Gl} @param {...unknown} a */
        const watched = function watched(...a) {
          globalThis.__bmGpu.work(this);
          return /** @type {unknown} */ (Reflect.apply(call, this, a));
        };
        Reflect.set(P, name, watched);
      }
    }
    /** @type {unknown} */
    const bind = Reflect.get(P, 'bindFramebuffer');
    if (typeof bind === 'function') {
      // (FRAMEBUFFER or DRAW_FRAMEBUFFER: where the draws go)
      // a frame draws when a context draws into its own canvas on the page (no framebuffer bound): a pass into a target (shadow map, city, bloom) is not one
      /** @this {Gl} @param {number} target @param {unknown} fb */
      const tracked = function tracked(target, fb) {
        if (target === 0x8d_40 || target === 0x8c_a9) {
          globalThis.__bmp.off.set(this, Boolean(fb));
        }
        Reflect.apply(bind, this, [target, fb]);
      };
      Reflect.set(P, 'bindFramebuffer', tracked);
    }
  }
}

/** The probe's installers, for `addInitScript`. */
export const PROBE = [
  installCounts,
  installGpuTimer,
  installGpuPoll,
  installDrawCounts,
  installTargetWatch,
  installFrames,
  installReader,
  installWindow,
];
