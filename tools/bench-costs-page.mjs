// What `tools/bench-costs.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/**
 * In the page, before the game: marks each draw with the default framebuffer bound into a canvas on the page (`__costHit`).
 * `probeFrames` reads the mark and clears it, once per frame.
 */
export function probeDraws() {
  /** @type {WeakMap<object, boolean>} */
  const off = new WeakMap();
  for (const G of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const P = G.prototype;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      /** @type {unknown} */
      const draw = Reflect.get(P, name);
      if (typeof draw === 'function') {
        /** @this {WebGLRenderingContext} @param {...unknown} a */
        const marked = function marked(...a) {
          if (off.get(this) !== true && 'isConnected' in this.canvas && this.canvas.isConnected) {
            globalThis.__costHit = true;
          }
          return /** @type {unknown} */ (Reflect.apply(draw, this, a));
        };
        Reflect.set(P, name, marked);
      }
    }
    /** @type {unknown} */
    const bind = Reflect.get(P, 'bindFramebuffer');
    if (typeof bind === 'function') {
      /** @this {WebGLRenderingContext} @param {number} target @param {unknown} fb */
      const tracked = function tracked(target, fb) {
        // (FRAMEBUFFER and DRAW_FRAMEBUFFER)
        if (target === 0x8d_40 || target === 0x8c_a9) {
          off.set(this, Boolean(fb));
        }
        Reflect.apply(bind, this, [target, fb]); // (it returns nothing)
      };
      Reflect.set(P, 'bindFramebuffer', tracked);
    }
  }
}

/** In the page, before the game: records the frame intervals, and the drawn ones, between `__cost.start()` and `__cost.stop()`. */
export function probeFrames() {
  /** @type {{ rec: boolean; last: number; all: number[]; drawn: number[]; dlast: number }} */
  const c = { rec: false, last: 0, all: [], drawn: [], dlast: 0 };
  const tick = (/** @type {number} */ t) => {
    if (c.rec && c.last > 0) {
      c.all.push(t - c.last);
    }
    if (globalThis.__costHit === true && c.rec && c.last > 0) {
      if (c.dlast > 0) {
        c.drawn.push(c.last - c.dlast);
      }
      c.dlast = c.last;
    }
    globalThis.__costHit = false;
    c.last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  globalThis.__cost = {
    start: () => {
      c.all = [];
      c.drawn = [];
      c.dlast = 0;
      c.last = 0;
      globalThis.__costHit = false;
      c.rec = true;
    },
    stop: () => {
      c.rec = false;
      return { all: c.all, drawn: c.drawn };
    },
  };
}

/** The WebGL renderer's name, as Chrome reports it. */
export function rendererName() {
  const g = document.createElement('canvas').getContext('webgl2');
  if (g === null) {
    return 'no WebGL2';
  }
  const info = g.getExtension('WEBGL_debug_renderer_info');
  return String(g.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : g.RENDERER));
}

/** The tier Low, with the frame limit off. */
export async function lowTier() {
  const { setGraphic, setTier } = await import('/src/app/graphics.ts');
  setTier('low');
  setGraphic('fps', 0);
}

/** The sun's shadow at Medium's level. */
export async function mediumShadows() {
  const { setGraphic } = await import('/src/app/graphics.ts');
  setGraphic('shadows', 2);
}

/** The lamp cap All. */
export async function allLights() {
  const { setGraphic } = await import('/src/app/graphics.ts');
  setGraphic('lights', 0);
}

/** The machine's two PointLights (its RGB and the spill through the glass) off, through the board's parts (dev only). */
export function machineLightsOff() {
  const machine = globalThis.__board?.parts().machine;
  if (!machine) {
    throw new Error('the page has no machine');
  }
  machine.rgb.visible = false;
  machine.spill.visible = false;
}

/** Moves the pointer every 2 s, so the game does not go idle. */
export function startPokes() {
  globalThis.__bmPoke = setInterval(() => {
    globalThis.dispatchEvent(new Event('pointermove'));
  }, 2000);
}

/** Ends `startPokes`. */
export function stopPokes() {
  clearInterval(globalThis.__bmPoke);
}

/**
 * Shows or hides the ?debug panel. Found by its Hide city button: that button's parent is the panel. False: no such button.
 * @param {boolean} shown
 */
export function showPanel(shown) {
  const hide = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Hide city');
  hide?.parentElement?.parentElement?.style.setProperty('display', shown ? '' : 'none');
  return hide !== undefined;
}

/** Starts the frame record. */
export function startRecord() {
  if (globalThis.__cost === undefined) {
    throw new Error('the page has no frame probe');
  }
  globalThis.__cost.start();
}

/** Ends the frame record and returns it. */
export function stopRecord() {
  if (globalThis.__cost === undefined) {
    throw new Error('the page has no frame probe');
  }
  return globalThis.__cost.stop();
}
