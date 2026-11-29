// What a start applies: the stored graphics and tier record, made safe and brought up to today's.
import { DEFAULTS, PRESETS } from './graphicsOptions';
import { isOldTouchDefault, isRecord, parseGraphics, presetKeys, presetOf } from './graphicsParse';
import { device, isTier, tierGraphics, TIERS } from './graphicsTier';
import type { DeviceInfo, Graphics, PresetOptions, Tier, TierRecord } from './graphicsTypes';

const MAX_UP_MS = 3 * 24 * 3600 * 1000;

/** Renderer string and screen size: a change means another GPU or screen. */
export const fingerprint = (d: DeviceInfo): string => `${d.renderer}|${d.width}x${d.height}`;

/** A stored tier record made safe, or null. */
export function parseTierRecord(raw: unknown): TierRecord | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { mode, tier, reason, maxUp, maxUpAt, maxUpFp } = raw;
  if ((mode !== 'auto' && mode !== 'manual') || !isTier(tier)) {
    return null;
  }
  const rec: TierRecord = { mode, tier, reason: typeof reason === 'string' ? reason : '' };
  if (isTier(maxUp)) {
    rec.maxUp = maxUp;
    if (typeof maxUpAt === 'number' && Number.isFinite(maxUpAt)) {
      rec.maxUpAt = maxUpAt;
    }
    if (typeof maxUpFp === 'string') {
      rec.maxUpFp = maxUpFp;
    }
  }
  return rec;
}

/** What `resolveStart` needs from the clock and the device. */
export interface StartEnv {
  now: number;
  fp: () => string;
}

/** The record without a `maxUp` that is too old or from another device. An old record with no date or device is taken as set now. */
function freshMaxUp(rec: TierRecord, env: StartEnv): TierRecord {
  if (rec.maxUp === undefined) {
    return rec;
  }
  const { maxUp, maxUpAt, maxUpFp, ...rest } = rec;
  if (maxUpAt !== undefined && env.now - maxUpAt > MAX_UP_MS) {
    return rest;
  }
  const fp = env.fp();
  if (maxUpFp !== undefined && maxUpFp !== fp) {
    return rest;
  }
  return { ...rest, maxUp, maxUpAt: maxUpAt ?? env.now, maxUpFp: maxUpFp ?? fp };
}

/** Low's scale and sun shadows before save v4, when Low was 0.6 and 1. A save at that Low moves to the new Low (save v4). */
const OLD_LOW = { scale: 0.6, shadows: 1 } as const;

/**
 * A save at the old Low (before v4) with its scale and shadows moved to the new Low's. Any other save comes back as it is: a v4 save, or a
 * picture that is not the old Low. An old save with no lamp keys still matches, as those keys come from the preset later.
 */
function movedOldLow(saved: unknown): unknown {
  if (!isRecord(saved)) {
    return saved;
  }
  if (typeof saved['v'] === 'number' && saved['v'] >= 4) {
    return saved;
  }
  if (saved['scale'] !== OLD_LOW.scale || saved['shadows'] !== OLD_LOW.shadows) {
    return saved;
  }
  const same = (k: keyof PresetOptions): boolean =>
    saved[k] === PRESETS.low[k] || (saved[k] === undefined && (k === 'lights' || k === 'lightShadows'));
  if (!presetKeys.every((k) => k === 'scale' || k === 'shadows' || same(k))) {
    return saved;
  }
  return { ...saved, scale: PRESETS.low.scale, shadows: PRESETS.low.shadows };
}

/** The graphics and the tier record of a start. */
interface Start {
  g: Graphics;
  rec: TierRecord;
}

/** Brings the graphics `g` of an older save up to today's. */
function upgradeSaved(saved: object, g: Graphics, stored: TierRecord | null): void {
  const savedV = 'v' in saved ? saved.v : undefined;
  const before = (n: number): boolean => typeof savedV !== 'number' || savedV < n;
  // saves from before auto-adjust became opt-in (v1 and older) carry its old default: the player never chose it
  if (before(2)) {
    g.auto = false;
  }
  // Low drew at 30 fps before v3 and runs at 60 now: an old Low save with 30 moves to 60. A v3 save at 30 is the player's choice
  if (before(3) && g.fps === 30 && (stored ? stored.tier === 'low' : presetOf(g) === 'low')) {
    g.fps = 60;
  }
}

/** The start of a graphics save with no tier record (an old save). */
function oldSaveStart(saved: unknown, base: Graphics): Start {
  if (isOldTouchDefault(saved)) {
    // never the player's choice: Low's cap, and auto
    return { g: tierGraphics('low', base), rec: { mode: 'auto', tier: 'low', reason: 'phone default' } };
  }
  const p = presetOf(base);
  return {
    g: base,
    rec: { mode: 'manual', tier: p === 'low' || p === 'medium' ? p : 'high', reason: 'saved settings' },
  };
}

/** The start of a stored tier record. */
function recordStart(stored: TierRecord, base: Graphics, env: StartEnv): Start {
  // auto never starts above a tier it stepped down from, until that note expires
  const kept = freshMaxUp(stored, env);
  const rec =
    kept.mode === 'auto' && kept.maxUp !== undefined && TIERS.indexOf(kept.tier) > TIERS.indexOf(kept.maxUp)
      ? { ...kept, tier: kept.maxUp }
      : kept;
  return { g: rec.mode === 'auto' ? tierGraphics(rec.tier, base) : base, rec };
}

/** What a start reads besides the stored values. */
export interface StartInput {
  /** The page's query (`?tier=low|medium|high` is a bench override for this session: manual, never saved). */
  search: string;
  detect: () => { tier: Tier; reason: string };
  /** The clock and the device; this machine's by default. */
  env?: StartEnv;
}

/**
 * The settings of a start. `saved`: the stored graphics, `rec`: the stored tier record. A graphics save with no tier record is an old save: the
 * player's own, so manual. With nothing stored, auto mode applies the detected tier.
 */
export function resolveStart(saved: unknown, rec: unknown, input: StartInput): Start {
  const env = input.env ?? { now: Date.now(), fp: () => fingerprint(device()) };
  const hasSave = saved !== null && typeof saved === 'object',
    stored = parseTierRecord(rec);
  // an old Low save (before v4) takes the new Low's scale and shadows first, so the checks below see the new Low
  const base = parseGraphics(movedOldLow(saved));
  if (hasSave) {
    upgradeSaved(saved, base, stored);
  }
  let out: Start;
  if (stored) {
    out = recordStart(stored, base, env);
  } else if (hasSave) {
    out = oldSaveStart(saved, base);
  } else {
    const d = input.detect();
    out = { g: tierGraphics(d.tier, DEFAULTS), rec: { mode: 'auto', ...d } };
  }
  const q = new URLSearchParams(input.search).get('tier');
  if (isTier(q)) {
    out = { g: tierGraphics(q, out.g), rec: { mode: 'manual', tier: q, reason: `?tier=${q}` } };
  }
  return out;
}

export const KEY = 'pipeline-city.graphics';
export const SAVE_VERSION = 4;
export const TIER_KEY = 'pipeline-city.graphics.tier';

/**
 * `resolveStart` on the stored values. A `maxUp` that got its date or device now is saved at once: else an old record is dated "now" on every load
 * and never expires.
 */
export function loadStart(store: Pick<Storage, 'getItem' | 'setItem'>, input: StartInput): Start {
  const read = (k: string): unknown => {
    try {
      return JSON.parse(store.getItem(k) ?? 'null');
    } catch {
      return null;
    }
  };
  const raw = read(TIER_KEY),
    before = parseTierRecord(raw);
  const s = resolveStart(read(KEY), raw, input);
  // only the stored record plus the missing date and device, not what `resolveStart` changed in memory
  if (
    before?.maxUp !== undefined &&
    s.rec.maxUp !== undefined &&
    (before.maxUpAt === undefined || before.maxUpFp === undefined)
  ) {
    const dated = { ...before, maxUpAt: s.rec.maxUpAt, maxUpFp: s.rec.maxUpFp };
    try {
      store.setItem(TIER_KEY, JSON.stringify(dated));
    } catch {
      /* storage blocked or full: ignore */
    }
  }
  return s;
}
