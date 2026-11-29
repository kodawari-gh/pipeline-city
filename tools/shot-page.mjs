// What `tools/shot.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/** The GPU that a new WebGL2 context draws on. */
export function rendererName() {
  const g = document.createElement('canvas').getContext('webgl2');
  const e = g?.getExtension('WEBGL_debug_renderer_info') ?? null;
  return g === null || e === null ? 'unknown' : String(g.getParameter(e.UNMASKED_RENDERER_WEBGL));
}

export function hasBoard() {
  return globalThis.__board !== undefined;
}

/** True when the game's picture takes the pointer: the view's first frame of the game framed the room. */
export function roomTakesPointer() {
  const board = globalThis.__board;
  return board !== undefined && board.renderer.domElement.style.pointerEvents !== 'none';
}

/** @param {number} hour */
export async function setHour(hour) {
  const { roomDebug } = await import('/src/features/room/render/shell/room.ts');
  roomDebug.hour = hour;
}

/**
 * A graphics setting as the game saved it.
 * @param {string} key
 */
export function savedGraphics(key) {
  /** @type {unknown} */
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
  return saved;
}

/** @param {'flyToCpu' | 'flyToBoard' | 'flyToRoom'} name */
export function flyTo(name) {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  board[name]?.();
}

/** @param {{ x: number, y: number, z: number }} at */
export function setCamera(at) {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  board.camera.set(at);
}

/** @param {{ x: number, y: number, z: number, yaw: number, pitch: number, height: number }} at */
export function lookAt(at) {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  board.lookAt(at);
}

/**
 * Counts animation frames for 3 s: the mean frame rate (to one decimal) and the slowest frame.
 * @returns {Promise<{ fps: number, worstMs: number }>}
 */
export async function frameStats() {
  return new Promise((resolve) => {
    let n = 0,
      worst = 0;
    const t0 = performance.now();
    let prev = t0;
    /** @param {number} t */
    const tick = (t) => {
      n++;
      worst = Math.max(worst, t - prev);
      prev = t;
      if (t - t0 < 3000) {
        requestAnimationFrame(tick);
      } else {
        resolve({ fps: Math.round((n / (t - t0)) * 10_000) / 10, worstMs: Math.round(worst) });
      }
    };
    requestAnimationFrame(tick);
  });
}

export function hideHud() {
  const hud = document.querySelector('#hud');
  if (!(hud instanceof HTMLElement)) {
    throw new TypeError('the page has no HUD');
  }
  hud.style.visibility = 'hidden';
}
