// Stored settings made safe, the preset they are, and what auto-adjust takes away from them.
import {
  BRIGHT_MAX,
  BRIGHT_MIN,
  CHOICES,
  DEFAULTS,
  PRESET_NAMES,
  PRESETS,
  SCALE_MAX,
  SCALE_MIN,
} from './graphicsOptions';
import type { Choice, Graphics, Preset, PresetOptions } from './graphicsTypes';

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isPresetKey = (k: string): k is keyof PresetOptions => k in PRESETS.high;
const isChoice = (k: string): k is Choice => k in CHOICES;
const isGraphicsKey = (k: string): k is keyof Graphics => k in DEFAULTS;
export const presetKeys: readonly (keyof PresetOptions)[] = Object.keys(PRESETS.high).filter((k) => isPresetKey(k));

/** The touch default from before tiers: Low's values (scale 0.75, shadows 0), 30 fps, and no lamp keys. */
export function isOldTouchDefault(raw: unknown): boolean {
  const o: Record<string, unknown> = isRecord(raw) ? raw : {};
  if (o['lights'] !== undefined || o['lightShadows'] !== undefined) {
    return false;
  }
  const want: Record<string, number> = { ...PRESETS.low, fps: 30, brightness: 1 };
  delete want['lights'];
  delete want['lightShadows'];
  return Object.keys(want).every((k) => o[k] === want[k]);
}

/** The preset these settings are, or null: the player's own mix (the panel says Custom). */
export function presetOf(g: Graphics): Preset | null {
  for (const [id] of PRESET_NAMES) {
    if (presetKeys.every((k) => g[k] === PRESETS[id][k])) {
      return id;
    }
  }
  return null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(v * 20) / 20));

/** An old save has no lamp keys: takes them from the preset its other keys match, so low stays low and medium stays medium. */
function fillLampKeys(raw: unknown, out: Graphics): void {
  const p = isOldTouchDefault(raw)
    ? PRESET_NAMES[0]
    : PRESET_NAMES.find(([id]) =>
        presetKeys.every((k) => k === 'lights' || k === 'lightShadows' || out[k] === PRESETS[id][k]),
      );
  if (p) {
    out.lights = PRESETS[p[0]].lights;
    out.lightShadows = PRESETS[p[0]].lightShadows;
  }
}

/** Stored settings made safe: a value that is missing, or one no longer on offer, falls back to the default. */
export function parseGraphics(raw: unknown, base: Graphics = DEFAULTS): Graphics {
  const o: Record<string, unknown> = isRecord(raw) ? raw : {},
    out = { ...base };
  for (const k of Object.keys(CHOICES).filter((key) => isChoice(key))) {
    const found = CHOICES[k].find(([v]) => v === o[k]);
    if (found) {
      [out[k]] = found;
    }
  }
  if (typeof o['scale'] === 'number' && Number.isFinite(o['scale'])) {
    out.scale = clamp(o['scale'], SCALE_MIN, SCALE_MAX);
  }
  if (o['lights'] === undefined && o['lightShadows'] === undefined) {
    fillLampKeys(raw, out);
  }
  if (typeof o['brightness'] === 'number' && Number.isFinite(o['brightness'])) {
    out.brightness = clamp(o['brightness'], BRIGHT_MIN, BRIGHT_MAX);
  }
  if (typeof o['auto'] === 'boolean') {
    out.auto = o['auto'];
  }
  return out;
}

/**
 * Auto-adjust's steps, each cheaper than the last: 1 drops the ambient occlusion, 2 also drops the bloom and the multisampling and calms the live dies,
 * 3 also draws at 3/4 of the pixels (the resolution is the last to go). The GPU steps come first. 4 drops the sun and lamp shadows (CPU and GPU), and 5
 * caps the frame limit at 30 (CPU-bound phones). A step only lowers: an option already below it stays where the player put it; a limit of 0 (none) becomes 30.
 */
export function lowered(g: Graphics, step: number): Graphics {
  if (step <= 0) {
    return g;
  }
  const out = { ...g, ao: 0 };
  if (step >= 2) {
    out.bloom = 0;
    out.msaa = 0;
    out.live = 0;
  }
  if (step >= 3) {
    out.scale = Math.min(out.scale, 0.75); // the resolution goes last: effects first
  }
  if (step >= 4) {
    out.shadows = 0;
    out.lightShadows = 0;
  }
  if (step >= 5) {
    out.fps = out.fps !== 0 && out.fps <= 30 ? out.fps : 30;
  }
  return out;
}
export const AUTO_STEPS = 5;

/** The next step that changes the picture (a step on options already low gains nothing), or null: nothing is left to take away. */
export function nextStep(g: Graphics, step: number): number | null {
  const now = lowered(g, step);
  for (let s = step + 1; s <= AUTO_STEPS; s++) {
    const next = lowered(g, s);
    if (
      Object.keys(next)
        .filter((k) => isGraphicsKey(k))
        .some((k) => next[k] !== now[k])
    ) {
      return s;
    }
  }
  return null;
}
