// The GL counter of `tools/bench-groups.mjs`, in the page before the game: it counts every WebGL draw (as bench-modes' probe does).
// Playwright sends each function's source alone, so each one holds all it needs; they share the page's global `__glc`, typed with the other
// dev hooks. No installer reads that global while it installs, so their order does not matter.

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** @typedef {WebGLRenderingContext | WebGL2RenderingContext} Gl */
/** @typedef {{ calls: number; tris: number }} Count */
/**
 * What the window counted: `n` animation frames, `nd` of them drew into a canvas; `three`: the Three.js renderer's context.
 * @typedef {Count & { rec: boolean; n: number; nd: number; last: number; ctx: Set<Gl>; by: Map<Gl, Count>; three: unknown }} Counts
 */
/** @typedef {{ frames: number; drawn: number; all: Count; three: Count; others: Count; contexts: number }} GlWindow */
/**
 * @typedef {object} GlCounter
 * @property {Counts} c
 * @property {WeakMap<Gl, boolean>} off a context with a framebuffer bound
 * @property {Set<Gl>} shot the contexts that drew into their canvas in this frame
 * @property {() => void} start
 * @property {() => GlWindow} stop
 */

/** In the page: sets `__glc`. */
export function installGlCounter() {
  /** @type {Counts} */
  const c = { calls: 0, tris: 0, rec: false, n: 0, nd: 0, last: 0, ctx: new Set(), by: new Map(), three: null };
  /** @type {Set<Gl>} */
  const shot = new Set();
  globalThis.__glc = {
    c,
    off: new WeakMap(),
    shot,
    start: () => {
      Object.assign(c, { calls: 0, tris: 0, n: 0, nd: 0, last: 0, by: new Map() });
      shot.clear();
      c.rec = true;
    },
    stop: () => {
      c.rec = false;
      const three = { calls: 0, tris: 0 };
      const others = { calls: 0, tris: 0 };
      for (const [g, b] of c.by) {
        const sum = g === c.three ? three : others;
        sum.calls += b.calls;
        sum.tris += b.tris;
      }
      return { frames: c.n, drawn: c.nd, all: { calls: c.calls, tris: c.tris }, three, others, contexts: c.ctx.size };
    },
  };
}

/** In the page: wraps the draw calls of both WebGL prototypes. */
export function installGlDraws() {
  // `n`: the vertices of each instance, `inst`: the instances
  const count = (/** @type {Gl} */ g, /** @type {{ mode: number; n: number; inst: number }} */ { mode, n, inst }) => {
    const { c } = globalThis.__glc;
    if (!c.rec) {
      return;
    }
    // (TRIANGLES; TRIANGLE_STRIP and TRIANGLE_FAN)
    let each = mode === 4 ? n / 3 : 0;
    if (mode === 5 || mode === 6) {
      each = n - 2;
    }
    const k = each * inst;
    const b = c.by.get(g) ?? { calls: 0, tris: 0 };
    c.by.set(g, b);
    c.calls += 1;
    c.tris += k;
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
          const { c, off, shot } = globalThis.__glc;
          c.ctx.add(this);
          count(this, { mode: Number(a[0]), n: Number(a[countAt]), inst: Number(a[instAt] ?? 1) });
          if (off.get(this) !== true && 'isConnected' in this.canvas && this.canvas.isConnected) {
            shot.add(this);
          }
          return /** @type {unknown} */ (Reflect.apply(draw, this, a));
        };
        Reflect.set(P, name, counted);
      }
    }
  }
}

/** In the page: notes which contexts have a framebuffer bound. */
export function installGlTargets() {
  for (const G of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const P = G.prototype;
    /** @type {unknown} */
    const bind = Reflect.get(P, 'bindFramebuffer');
    if (typeof bind === 'function') {
      // (FRAMEBUFFER or DRAW_FRAMEBUFFER: where the draws go)
      /** @this {Gl} @param {number} target @param {unknown} fb */
      const tracked = function tracked(target, fb) {
        if (target === 0x8d_40 || target === 0x8c_a9) {
          globalThis.__glc.off.set(this, Boolean(fb));
        }
        Reflect.apply(bind, this, [target, fb]);
      };
      Reflect.set(P, 'bindFramebuffer', tracked);
    }
  }
}

/** In the page: counts the animation frames. */
export function installGlTicks() {
  // a frame "drew" when a context drew into its own canvas on the page (no framebuffer bound): a pass into a target alone is not one
  const tick = (/** @type {number} */ t) => {
    const { c, shot } = globalThis.__glc;
    if (c.rec && c.last > 0) {
      c.n += 1;
      if (shot.size > 0) {
        c.nd += 1;
      }
    }
    shot.clear();
    c.last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The counter's installers, for `addInitScript`. */
export const GL_PROBE = [installGlCounter, installGlDraws, installGlTargets, installGlTicks];
