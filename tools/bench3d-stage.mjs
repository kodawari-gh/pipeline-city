// What the scenarios of `tools/bench3d.mjs` do to the game: the camera, the pointer, and the page functions that read or set its state.
import { H, W } from './bench3d-config.mjs';

/** @typedef {'flyToRoom' | 'flyToBoard' | 'flyToCpu'} View */
/** @typedef {{ x: number; y: number }} Point */
/** @typedef {ReturnType<typeof stageOf>} Stage */

/** In the page: the id of the first drive or memory module. */
export async function partId() {
  const { snapshot } = await import('/src/app/store.ts');
  const s = snapshot.value;
  if (!s) {
    throw new Error('no snapshot');
  }
  return s.devices.find((d) => d.kind === 'storage' || d.kind === 'ram')?.id ?? null;
}

/** In the page: the keys in the tray and in the socket. */
export async function keyCount() {
  const { snapshot } = await import('/src/app/store.ts');
  const s = snapshot.value;
  if (!s) {
    throw new Error('no snapshot');
  }
  return s.tray.length + (s.plugged ? 1 : 0);
}

/** In the page: plugs the first key and presses the power button, if the machine does not run. */
export async function startRunning() {
  const S = await import('/src/app/store.ts');
  const s = S.snapshot.value;
  if (!s) {
    throw new Error('no snapshot');
  }
  const [key] = s.tray;
  if (key && !s.plugged) {
    S.plugKey(key.id);
  }
  if (!s.powered) {
    S.powerButton();
  }
}

/** In the page: what the pointer is on. */
export async function hoverId() {
  const { hover } = await import('/src/app/hover.ts');
  return hover.value?.id;
}

/** In the page: true when the hover outline is drawn. */
export function outlineOn() {
  return globalThis.__board?.parts().post?.outline?.enabled === true;
}

/** In the page: pauses the sim, and gives back its speed. */
export async function pause() {
  const S = await import('/src/app/store.ts');
  const speed = S.speed.value;
  S.setSpeed(0);
  return speed;
}

/** In the page: runs the sim at `speed`. @param {import('@/worker/protocol').Speed} speed */
export async function resume(speed) {
  const S = await import('/src/app/store.ts');
  S.setSpeed(speed);
}

/** A path across the screen, top to bottom, `k` from 0 to 1. @returns {Point} */
export const zigzag = (/** @type {number} */ k) => ({
  x: W * (0.15 + 0.7 * Math.abs(((k * 3) % 2) - 1)),
  y: H * (0.2 + 0.6 * k),
});

/** Two turns around `o`. */
export const circle =
  (/** @type {Point} */ o, /** @type {number} */ r) =>
  /** @returns {Point} */
  (/** @type {number} */ k) => ({ x: o.x + r * Math.cos(k * Math.PI * 4), y: o.y + r * Math.sin(k * Math.PI * 4) });

/** The camera and the pointer on `page`. @param {import('playwright-core').Page} page */
export function stageOf(page) {
  const wait = async (/** @type {number} */ ms) => page.waitForTimeout(ms);
  const fly = async (/** @type {View} */ view) => {
    await page.evaluate((v) => globalThis.__board?.[v]?.(), view);
  };
  const clearPointer = async () => page.mouse.move(W / 2, 4);
  return {
    page,
    wait,
    fly,
    clearPointer,
    /** Where the thing `id` is on the screen, or null. */
    at: async (/** @type {string} */ id) => page.evaluate((key) => globalThis.__board?.screenOf(key) ?? null, id),
    /** Holds the room's clock at `h` (null: the game's own hour again). */
    hour: async (/** @type {number | null} */ h) =>
      page.evaluate(async (value) => {
        const { roomDebug } = await import('/src/features/room/render/shell/room.ts');
        roomDebug.hour = value;
      }, h),
    /** Sets the view and lets it settle, the art bake and the pointer rest, so a scenario starts clean. */
    go: async (/** @type {View} */ view, /** @type {number} */ ms = 3000) => {
      await clearPointer();
      await fly(view);
      await wait(ms);
    },
    /** The pointer on a path for `ms`, at a real mouse's rate. */
    trace: async (/** @type {number} */ ms, /** @type {(k: number) => Point} */ path) => {
      const t0 = Date.now();
      for (let t = 0; t < ms; t = Date.now() - t0) {
        const { x, y } = path(t / ms);
        await page.mouse.move(x, y);
        await wait(8);
      }
    },
  };
}
