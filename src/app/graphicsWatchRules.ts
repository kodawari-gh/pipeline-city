// What the auto-adjust watches (`TierWatch`, `SlowWatch`) judge a frame by.
import { PRESETS } from './graphicsOptions';
import { presetKeys } from './graphicsParse';
import type { Graphics, PresetOptions } from './graphicsTypes';

/** Under this share of the frame limit a frame counts as slow, so a loop held to 30 is not read as a weak GPU. */
export const SLOW_SHARE = 0.8;
export const SLOW_FPS = 30,
  SETTLE_MS = 5000,
  HITCH_S = 0.15;

/** Low's frame limit before it moved to 60 (save v3): the auto-adjust watches still judge Low by it. */
const LOW_WATCH_FPS = 30;

/**
 * Is `g` Low: the Low preset's picture (AO, bloom, MSAA, textures, filtering, live, particles), at any light count, scale or sun shadows?
 * (the light count, the lamps' shadows, the scale and the sun's shadows aside: the Low tier and Low saves old and new differ there).
 * Widening isLow on purpose also makes watchFps judge custom Low-like pictures (Low's picture at another light count, scale or sun shadows)
 * at Low's 30 fps thresholds.
 */
const LOW_FREE = new Set<keyof PresetOptions>(['lights', 'lightShadows', 'scale', 'shadows']);
export const isLow = (g: Graphics): boolean => presetKeys.every((k) => LOW_FREE.has(k) || g[k] === PRESETS.low[k]);

/** The fps the auto-adjust watches judge by. A Low at 60 is judged as at 30, the thresholds it had, so phones switch tiers as before. Other limits: as is. */
export function watchFps(g: Graphics, limit: number): number {
  return isLow(g) && (!limit || limit >= 60) ? LOW_WATCH_FPS : limit;
}

/** Does the away limit hold the loop below the player's own `fps` (0: none)? Those frames say nothing to `TierWatch`. */
export const awayHeld = (limit: number, fps: number): boolean => (fps ? limit < fps : limit > 0);
