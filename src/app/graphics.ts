// Graphics settings: the presets, the player's own choices and what the renderers apply (docs/UI.md "Graphics panel"). Per viewer, so they sit in localStorage
// (in try/catch) and not in the save. The panel writes `graphics`; a renderer reads `effective`, which is `graphics` less what auto-adjust took away on a weak
// GPU. Each option's list of `CHOICES` runs from cheap to dear; what a level means in numbers sits with the code that uses it (`postpasses.ts`, `room3d/`, `chips3d.ts`).
import { computed, signal } from '@preact/signals';
import { must } from '../core/sim/must';
import { DEFAULTS, PRESETS } from './graphicsOptions';
import { lowered, parseGraphics } from './graphicsParse';
import { fingerprint, KEY, loadStart, SAVE_VERSION, TIER_KEY } from './graphicsStart';
import { detect, device, tierGraphics, tierName, TIERS } from './graphicsTier';
import type { Graphics, Preset, Tier, TierRecord } from './graphicsTypes';

export type { Choice, DeviceInfo, Graphics, Preset, PresetOptions, Tier, TierRecord } from './graphicsTypes';
export {
  BRIGHT_MAX,
  BRIGHT_MIN,
  CHOICES,
  DEFAULTS,
  PRESET_NAMES,
  PRESETS,
  SCALE_MAX,
  SCALE_MIN,
} from './graphicsOptions';
export { pickTier, readDeviceInfo, TIER_NAMES, tierGraphics } from './graphicsTier';
export { fingerprint, loadStart, parseTierRecord, resolveStart, type StartEnv } from './graphicsStart';
export { AUTO_STEPS, lowered, nextStep, parseGraphics, presetOf } from './graphicsParse';
export { FrameMeter, frameStats } from './graphicsFrameMeter';
export { FrameGate, loopLimit } from './graphicsFrameGate';
export { awayHeld, isLow, watchFps } from './graphicsWatchRules';
export { TierWatch } from './graphicsTierWatch';
export { SlowWatch } from './graphicsSlowWatch';

/** No storage (a worker or a test): nothing is kept. */
const noStore = {
  getItem: () => null,
  setItem: (): void => {
    // Nothing to keep.
  },
};
const start = loadStart(typeof localStorage === 'undefined' ? noStore : localStorage, {
  search: typeof location === 'undefined' ? '' : location.search,
  detect,
});

/** The player's settings. */
export const graphics = signal<Graphics>(start.g);
/** Auto or manual, the tier and why. Manual always wins: no auto step changes it. */
export const tierRecord = signal<TierRecord>(start.rec);
/** How far auto-adjust has lowered the picture this session. It is not saved: the next start tries the player's settings again. */
export const autoStep = signal(0);
/**
 * The `?debug` overlay's toggles (scale, post, sun shadow, lamp cap; 1 lamp is not a `lights` choice). They sit on top of `graphics` in `effective`
 * and are never written to it, so nothing can save them: not `commit`, not a panel change, not a tier step. Empty: none. Auto clears them.
 */
export const debugOverride = signal<Partial<Graphics>>({});
/** What the renderers apply. */
export const effective = computed(() => {
  const g = graphics.value.auto ? lowered(graphics.value, autoStep.value) : graphics.value;
  const o = debugOverride.value;
  return Object.keys(o).length > 0 ? { ...g, ...o } : g;
});

function commit(next: Graphics, rec: TierRecord) {
  graphics.value = next;
  tierRecord.value = rec;
  autoStep.value = 0;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...next, v: SAVE_VERSION }));
    localStorage.setItem(TIER_KEY, JSON.stringify(rec));
  } catch {
    /* storage blocked or full: ignore */
  }
}

/** The player chose: the mode is manual from now on. */
const manual = (): TierRecord => ({ ...tierRecord.value, mode: 'manual' });

/** Set one option. Auto-adjust starts over: the player has just chosen this picture. */
export function setGraphic<K extends keyof Graphics>(key: K, value: Graphics[K]): void {
  commit(parseGraphics({ ...graphics.value, [key]: value }), manual());
}
/** A preset keeps the frame limit. Low is the Low tier's picture (`tierGraphics`), at the player's own limit. */
export function setPreset(id: Preset): void {
  if (id === 'low') {
    commit({ ...tierGraphics('low', graphics.value), fps: graphics.value.fps }, manual());
  } else {
    commit({ ...graphics.value, ...PRESETS[id] }, manual());
  }
}
/** The player picks a tier: manual. */
export function setTier(tier: Tier): void {
  commit(tierGraphics(tier, graphics.value), { mode: 'manual', tier, reason: 'chosen' });
}
/** Back to detection. */
export function setAutoTier(d: { tier: Tier; reason: string } = detect()): void {
  commit(tierGraphics(d.tier, graphics.value), { mode: 'auto', ...d });
}
/** The panel's "Reset to defaults": the detected tier's picture, and the frame limit, the brightness and auto-adjust back at their defaults too (a preset leaves those three alone). */
export function resetGraphics(): void {
  const d = detect();
  commit(tierGraphics(d.tier, DEFAULTS), { mode: 'auto', ...d });
}

let stepped = false;
/** For tests: allow one more step. */
export function resetTierSteps(): void {
  stepped = false;
}

/**
 * `TierWatch` says step down or up. Only auto mode obeys, once per page load; up never goes above the detected tier + 1. The new tier's preset
 * applies and is saved, so the next start begins there. True: the tier changed.
 */
export function stepTier(dir: 'down' | 'up', detectedTier: Tier = detect().tier): boolean {
  const rec = tierRecord.peek();
  // (a debug toggle changes the frame time: a step read from it would be saved)
  if (rec.mode !== 'auto' || stepped || Object.keys(debugOverride.peek()).length > 0) {
    return false;
  }
  const at = TIERS.indexOf(rec.tier),
    top = rec.maxUp ? TIERS.indexOf(rec.maxUp) : 2;
  const to = dir === 'down' ? at - 1 : Math.min(at + 1, TIERS.indexOf(detectedTier) + 1, top);
  if (to < 0 || to === at) {
    return false;
  }
  stepped = true;
  const tier = must(TIERS[to], `graphics tier ${to}`);
  // a step down is remembered: auto does not go up past it on a later load
  const next: TierRecord = {
    mode: 'auto',
    tier,
    reason: `${dir === 'down' ? 'slow frames' : 'fast frames'}, was ${tierName(rec.tier)}`,
  };
  if (dir === 'down') {
    Object.assign(next, { maxUp: tier, maxUpAt: Date.now(), maxUpFp: fingerprint(device()) });
  } else if (rec.maxUp) {
    Object.assign(next, { maxUp: rec.maxUp, maxUpAt: rec.maxUpAt, maxUpFp: rec.maxUpFp });
  }
  commit(tierGraphics(tier, graphics.peek()), next);
  return true;
}

/** Forget auto-adjust's steps: the panel's Try again. They come back if the frames are still slow. */
export function retryPicture(): void {
  autoStep.value = 0;
}

/** Canvas pixels per CSS pixel at the render scale `scale`. */
export const pixelRatio = (scale: number): number => Math.min(window.devicePixelRatio || 1, 2) * scale;
