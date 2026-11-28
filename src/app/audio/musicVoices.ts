// The music's state and its voices: what plays, and the sink calls that bring the keyed and the data layers to their targets.
// `music.ts` takes the inputs; `musicSync.ts` picks the set that plays.
import type { MusicFeed, MusicSink } from './music';
import type { Scene } from './director';
import { MIX } from './mixTokens';
import * as tables from './musicTables';

export interface MusicState {
  readonly sink: MusicSink;
  unlocked: boolean;
  scene: Scene | null;
  /** The save's key token; null before the first snapshot. */
  key: string | null;
  phase: string | undefined;
  preloaded: boolean;
  /** The keys decoded now. */
  readonly decoded: Set<string>;
  /** What plays now: 'menu', a key token, or null (nothing yet). */
  set: string | null;
  /** The pitch class of the key that plays now (null: the menu or nothing), and of the key the save wants. */
  setPc: number | null;
  targetPc: number | null;
  /** The last key change came from a level-up note: it walks the fifths. */
  stepped: boolean;
  /** Each playing id, with the gain (dB) last sent for it (null: started, no gain sent yet). */
  readonly active: Map<string, number | null>;
  /** The last low-pass cutoff sent per playing id (absent: open). Reset when the voice starts. */
  readonly hzOf: Map<string, number>;
  /** The data layers whose file was asked for (decode on first use, once per id). */
  readonly requested: Set<string>;
  feed: MusicFeed;
  speed: tables.SpeedMix;
  /** The clock is stopped (speed 0: Pause or Hold). */
  stopped: boolean;
  /** The tab is hidden: state changes are recorded, no sound is sent (`onHidden`). */
  hidden: boolean;
  /** The calls queued at the hide were dropped (the engine): the return sends every layer call again. */
  lost: boolean;
  /** Set for one instant pass on return: every call runs at once with no fade (`fx`, `fq`). */
  instant: boolean;
}

export const newState = (sink: MusicSink): MusicState => ({
  sink,
  unlocked: false,
  scene: null,
  key: null,
  phase: undefined,
  preloaded: false,
  decoded: new Set(),
  set: null,
  setPc: null,
  targetPc: null,
  stepped: false,
  active: new Map(),
  hzOf: new Map(),
  requested: new Set(),
  feed: { flowing: false, saturated: false, stress: 0, debt: false },
  speed: tables.NEUTRAL_SPEED,
  stopped: false,
  hidden: false,
  lost: false,
  instant: false,
});

/** A fade time for a sink call: none on the instant pass. */
export const fx = (st: MusicState, ms: number): number => (st.instant ? 0 : ms);
/** A quantise for a sink call: at once on the instant pass. */
export const fq = (st: MusicState, q: tables.Quant): tables.Quant => (st.instant ? 'now' : q);
/** A beat offset for a sink call: none on the instant pass. */
const fb = (st: MusicState, beats: number): number => (st.instant ? 0 : beats);

/** How one pass over the voices sends its calls. */
export interface Pass {
  fadeMs: number;
  /** The quantise point (default: the bar). */
  q?: tables.Quant;
  /** The record is not trusted (the engine dropped calls): every call goes out again. */
  force?: boolean;
  /** The beats after the quantise point. */
  beats?: number;
}

const round1 = (x: number): number => Math.round(x * 10) / 10;

/** A linear gain as dB (20 log10). Layer targets are linear multipliers on their token (music-spec.json §8). */
const linearDb = (x: number): number => 20 * Math.log10(x);

/** Drops the record of a voice. */
function forget(st: MusicState, id: string): void {
  st.active.delete(id);
  st.hzOf.delete(id);
}

export function stopAll(st: MusicState, { fadeMs, q = 'bar', beats = 0 }: Pass): void {
  for (const id of st.active.keys()) {
    st.sink.stopMusic(id, fx(st, fadeMs), fq(st, q), fb(st, beats));
  }
  st.active.clear();
  st.hzOf.clear();
}

/** A low-pass on a playing voice. Sent only when the cutoff changes (`force`: sent again, the record is not trusted). */
function setLowpass(st: MusicState, voice: { id: string; hz: number }, pass: Pass): void {
  const { id, hz } = voice;
  const { fadeMs, q = 'bar', force = false } = pass;
  if (!st.active.has(id) || (!force && (st.hzOf.get(id) ?? tables.OPEN_HZ) === hz)) {
    return;
  }
  st.hzOf.set(id, hz);
  st.sink.setMusicLowpass?.(id, hz, fx(st, fadeMs), fq(st, q));
}

/** One keyed layer at its target `to`: stopped at 0; else started if silent, filtered (pluck) and given its gain. */
function setLayer(st: MusicState, layer: { l: tables.Layer; to: number }, pass: Pass): void {
  const { l, to } = layer;
  const { fadeMs, q = 'bar', force = false, beats = 0 } = pass;
  const id = `music_${l}_${st.set}`;
  // `force`: the record is not trusted (the engine dropped calls), so the call goes out again. The engine keeps a stem that plays.
  if (force) {
    forget(st, id);
  }
  const on = st.active.has(id);
  if (to === 0) {
    if (on || force) {
      st.sink.stopMusic(id, fx(st, Math.min(fadeMs, tables.TIMING.exitFadeMs)), fq(st, 'beat'));
      forget(st, id);
    }
    return;
  }
  if (!on) {
    st.sink.startMusic(id, fx(st, fadeMs), fq(st, q), fb(st, beats));
    st.active.set(id, null);
    st.hzOf.delete(id);
  }
  if (l === 'pluck') {
    const hz = st.stopped ? MIX.pause.musicHold.lowpassHz : tables.OPEN_HZ;
    setLowpass(st, { id, hz }, { fadeMs: tables.TIMING.pauseFadeMs, q, force });
  }
  const dip = l === 'pluck' && st.stopped ? MIX.pause.musicHold.pluckDb : 0;
  const db = round1(MIX.music.layerGainDb[l] + linearDb(to) + (l === 'bass' ? st.speed.bassDb : 0) + dip);
  if (st.active.get(id) !== db) {
    st.sink.setMusicGain(id, db, fx(st, fadeMs), fq(st, q));
    st.active.set(id, db);
  }
}

/**
 * The keyed layers follow the phase, the clock and (bass) the speed: entries start on `q`, exits stop on the beat or within fadeMs.
 * The target is a linear multiplier on the token (music-spec.md §4 and §8): dB = token + 20 log10(target), plus the speed's bass
 * offset. The bed is muffled while a bill is unpaid, over `TIMING.debtFadeMs`. While the clock is stopped the pluck is dimmed by
 * `pause.musicHold.pluckDb` and low-passed.
 */
export function setLayers(st: MusicState, pass: Pass): void {
  if (st.set === null || st.set === 'menu') {
    return;
  }
  const targets = { ...tables.layerTargets(st.phase, st.stopped) };
  if (!st.speed.bass) {
    targets.bass = 0;
  }
  for (const l of tables.LAYERS) {
    setLayer(st, { l, to: targets[l] }, pass);
  }
  const { q = 'bar', force = false } = pass;
  const hz = st.feed.debt ? tables.FILTER.debt : tables.OPEN_HZ;
  setLowpass(st, { id: `music_bed_${st.set}`, hz }, { fadeMs: tables.TIMING.debtFadeMs, q, force });
}

/** What a data layer should do: play or not, its gain (dB) and its low-pass (Hz). */
interface DataVoice {
  id: string;
  on: boolean;
  db: number;
  hz: number;
}

function stopData(st: MusicState, id: string, force: boolean): void {
  if (!st.active.has(id) && !force) {
    return;
  }
  // A pause stops it over the pause fade (1 s) on the next beat; a feed that stops asking stops it over a bar.
  if (st.stopped) {
    st.sink.stopMusic(id, fx(st, tables.TIMING.pauseFadeMs), fq(st, 'beat'));
  } else {
    st.sink.stopMusic(id, fx(st, tables.BAR_MS), fq(st, 'bar'));
  }
  forget(st, id);
}

/**
 * One data layer: on starts it on the bar (asking for its file first, so it decodes on first use); off stops it over a bar (over 1 s on the beat while paused).
 * A gain change ramps over `fadeMs`.
 */
function setData(st: MusicState, { id, on, db, hz }: DataVoice, { fadeMs, force = false }: Pass): void {
  if (force) {
    forget(st, id);
  }
  if (!on) {
    stopData(st, id, force);
    return;
  }
  if (!st.requested.has(id)) {
    st.requested.add(id);
    st.sink.preloadMusic(id);
  }
  if (!st.active.has(id)) {
    st.sink.startMusic(id, fx(st, tables.BAR_MS), fq(st, 'bar'));
    st.active.set(id, null);
    st.hzOf.delete(id);
  }
  if (st.active.get(id) !== db) {
    st.sink.setMusicGain(id, db, fx(st, fadeMs), fq(st, 'bar'));
    st.active.set(id, db);
  }
  setLowpass(st, { id, hz }, { fadeMs, q: 'bar', force });
}

/** The shimmer (on while data flows, +2 dB and a 4 kHz low-pass when saturated) and the stress (a linear stress^1.5 on its token dB). */
export function setDataLayers(st: MusicState, pass: Pass): void {
  if (st.set === null || st.set === 'menu') {
    return;
  }
  const { feed, stopped } = st;
  const sat = feed.saturated;
  const shimmerDb = MIX.music.layerGainDb.shimmer + st.speed.shimmerDb + (sat ? tables.SATURATED_DB : 0);
  const shimmer = {
    id: `music_shimmer_${st.set}`,
    on: feed.flowing && !stopped,
    db: round1(shimmerDb),
    hz: sat ? tables.FILTER.saturated : tables.OPEN_HZ,
  };
  setData(st, shimmer, pass);
  // The stress target is a linear multiplier on the token (music-spec.json stress.gain): dB = token + 20 log10(stress^1.5).
  const stressDb = feed.stress > 0 ? round1(MIX.music.layerGainDb.stress + linearDb(feed.stress ** 1.5)) : 0;
  const stress = {
    id: `music_stress_${st.set}`,
    on: feed.stress > 0 && !stopped,
    db: stressDb,
    hz: tables.OPEN_HZ,
  };
  setData(st, stress, pass);
}

/** The keyed and the data layers together. */
export function refresh(st: MusicState, pass: Pass): void {
  setLayers(st, pass);
  setDataLayers(st, pass);
}
