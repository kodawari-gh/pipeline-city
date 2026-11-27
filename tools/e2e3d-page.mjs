// What `tools/e2e3d.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/** The parts of the game's state the checks read. */
export async function readState() {
  const { snapshot } = await import('/src/app/store.ts');
  const s = snapshot.value;
  if (s === null) {
    throw new Error('the game has no snapshot yet');
  }
  return {
    devices: s.devices.map((d) => ({ id: d.id, kind: d.kind })),
    key: s.tray[0]?.id ?? null,
    plugged: s.plugged?.id ?? null,
    powered: s.powered,
    cables: s.cables.map((c) => ({ id: c.id, connected: c.connected })),
  };
}

/** @param {string} id */
export async function buyPart(id) {
  const { purchase } = await import('/src/app/store.ts');
  purchase(id);
}

export async function pressPower() {
  const { powerButton } = await import('/src/app/store.ts');
  powerButton();
}

/** @param {string} id */
export function screenOf(id) {
  return globalThis.__board?.screenOf(id) ?? null;
}

/** @param {'flyToRoom' | 'flyToBoard' | 'flyToCpu'} name */
export function fly(name) {
  const board = globalThis.__board;
  if (board?.[name] === undefined) {
    throw new Error(`the board hook has no ${name}`);
  }
  board[name]();
}

/** Aims the camera above the secure module, clear of the shelf. */
export async function aimAtTpm() {
  const { LAYOUT_TIER } = await import('/src/features/board/render/layout/layout.ts');
  const { tpmRect } = await import('/src/core/render/accelart.ts');
  const t = tpmRect(LAYOUT_TIER);
  if (t === null) {
    throw new Error('this layout has no secure module');
  }
  globalThis.__board?.camera.set({ x: t.x + t.w / 2, y: t.y + t.h / 2 + 500, z: 0.5 });
}

/** The renderer of the game's own context (which GPU it got), not of a new one. */
export function gameRenderer() {
  const g = globalThis.__board?.renderer.getContext();
  if (g === undefined) {
    throw new Error('the game has no renderer');
  }
  const e = g.getExtension('WEBGL_debug_renderer_info');
  return String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER));
}

/**
 * Frames per second over two seconds, to one decimal.
 * @returns {Promise<number>}
 */
export async function frameRate() {
  return new Promise((resolve) => {
    let n = 0;
    const t0 = performance.now();
    /** @param {number} t */
    const tick = (t) => {
      n++;
      if (t - t0 < 2000) {
        requestAnimationFrame(tick);
      } else {
        resolve(Math.round((n / (t - t0)) * 10_000) / 10);
      }
    };
    requestAnimationFrame(tick);
  });
}

/**
 * The mean difference of two PNG shots (base64), from 0 (the same) to 1; the second is drawn at the first's size.
 * @param {string[]} shots
 */
export async function meanDifference(shots) {
  /** @param {string} data */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `meanDifference` alone
  const load = async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    return img;
  };
  const [x, y] = await Promise.all(shots.map(async (s) => load(s)));
  if (x === undefined || y === undefined) {
    throw new Error('two shots are needed');
  }
  const { width, height } = x;
  /** @param {HTMLImageElement} img */
  const pixels = (img) => {
    const k = document.createElement('canvas');
    k.width = width;
    k.height = height;
    const g = k.getContext('2d');
    if (g === null) {
      throw new Error('no 2d context');
    }
    g.drawImage(img, 0, 0, width, height);
    return g.getImageData(0, 0, width, height).data;
  };
  const a = pixels(x),
    b = pixels(y);
  let s = 0;
  for (let i = 0; i < a.length; i += 4) {
    s +=
      Math.abs((a[i] ?? 0) - (b[i] ?? 0)) +
      Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0)) +
      Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0));
  }
  return s / (a.length / 4) / 765;
}
