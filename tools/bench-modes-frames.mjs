// The frame loop and the windows of the GL probe of `tools/bench-modes.mjs` (`bench-modes-probe.mjs` says how the parts work in the page).

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** In the page: records the long tasks and the frames. */
export function installFrames() {
  new PerformanceObserver((l) => {
    const { c } = globalThis.__bmp;
    if (c.rec) {
      for (const e of l.getEntries()) {
        c.long += e.duration;
      }
    }
  }).observe({ type: 'longtask' });
  const tick = (/** @type {number} */ t) => {
    const { c, shot, bucket } = globalThis.__bmp;
    if (c.rec && c.last > 0) {
      c.frames.push(t - c.last);
    }
    // the frame before this one drew into a canvas: it counts at its own time
    if (shot.size > 0 && c.rec && c.last > 0) {
      if (c.dlast > 0) {
        c.drawn.push(c.last - c.dlast);
      }
      c.dlast = c.last;
      c.nd += 1;
      for (const g of shot) {
        bucket(g).drawn += 1;
      }
    }
    shot.clear();
    c.last = t;
    c.fn += 1;
    globalThis.__bmGpu.poll();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** In the page: sets `__bmRead`, what the window counted over the live contexts. */
export function installReader() {
  globalThis.__bmRead = () => {
    const { c } = globalThis.__bmp;
    const live = [...c.ctx].filter((g) => !g.isContextLost() && 'isConnected' in g.canvas && g.canvas.isConnected);
    return {
      frames: c.frames,
      calls: c.calls,
      tris: c.tris,
      long: c.long,
      contexts: live.length,
      pixels: live.map((g) => g.drawingBufferWidth * g.drawingBufferHeight),
      shown: live.map((g) => 'offsetWidth' in g.canvas && g.canvas.offsetWidth > 0),
      by: live.map((g) => {
        const b = c.by.get(g);
        return {
          w: g.drawingBufferWidth,
          h: g.drawingBufferHeight,
          calls: b?.calls ?? 0,
          tris: b?.tris ?? 0,
          drawn: b?.drawn ?? 0,
        };
      }),
      drawn: c.drawn,
      nd: c.nd,
      gpu: [...c.gpu.values()],
      timer: c.timer,
      disjoint: c.disjoint,
    };
  };
}

/** In the page: sets `__bm`, which starts and stops a window. */
export function installWindow() {
  globalThis.__bm = {
    start: () => {
      const { c, shot } = globalThis.__bmp;
      Object.assign(c, { calls: 0, tris: 0, frames: [], long: 0, last: 0, by: new Map() });
      Object.assign(c, { drawn: [], dlast: 0, nd: 0, win: c.win + 1, gpu: new Map(), disjoint: 0 });
      shot.clear();
      c.rec = true;
    },
    stop: async () => {
      const { c } = globalThis.__bmp;
      c.rec = false;
      // (the last frames' GPU times come back a frame or two later)
      for (let i = 0; i < 30 && c.pend.length > 0; i += 1) {
        await new Promise((resolve) => {
          requestAnimationFrame(resolve);
        });
      }
      return globalThis.__bmRead();
    },
  };
}
