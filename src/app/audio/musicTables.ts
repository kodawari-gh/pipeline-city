// The Afterglow music's numbers and tables: fades, the speed mix, the layer targets of each phase, the keys and the beat grid.
// Numbers come from MIX (mix tokens). The phase table is music-spec.json `states`; the fade times are the ticket's (#61).
import { MIX } from './mixTokens';
import { keyName } from './keys';

export type Quant = 'bar' | 'beat' | 'now';
export type Layer = 'bed' | 'pluck' | 'bass' | 'pausebed';
/** The data layers (ticket #62): shimmer while data flows, stress under load. Each decodes on its first use. */
export type DataLayer = 'shimmer' | 'stress';

/** The menu loop's id: the file's name without `.ogg` (`music_menu_F`). */
export const MENU_ID = MIX.music.menu.file.replace(/^.*\//u, '').replace(/\.ogg$/u, '');
export const LAYERS: readonly Layer[] = ['bed', 'pluck', 'bass', 'pausebed'];
export const DATA_LAYERS: readonly DataLayer[] = ['shimmer', 'stress'];

/** Fades, in ms. The menu's 2 s and the 1.5 s return are the ticket's numbers; the rest follow music-spec.json (states, key_change, pause, speed). */
export const TIMING = {
  menuInMs: 2000,
  stateFadeMs: 2000,
  gameOutMs: 1500,
  keyChangeMs: 1400,
  exitFadeMs: 1000,
  /** A game speed change: the ramp of its gains (music-spec.json `speed.fade_s`). */
  speedFadeMs: 500,
  /** The bill's low-pass on the bed (music-spec.json `debt`: 1 s). */
  debtFadeMs: 1000,
  /** The pause crossfade (bed to pausebed) and the resume: MIX.pause.fadeMs. */
  pauseFadeMs: MIX.pause.fadeMs,
} as const;

/** Event notes per beat at speed 4, before merging (judgement: music-spec.json gives only the multiplier `density`). */
export const EVENT_NOTES_PER_BEAT = 4;

/** A cutoff with no filter (Hz): the Nyquist frequency of the file rate. */
export const OPEN_HZ = MIX.sampleRate / 2;
/** The low-pass cutoffs: the bed while a bill is unpaid, the shimmer while saturated (ticket #62). */
export const FILTER = { debt: 3000, saturated: 4000 } as const;
/** The shimmer's extra gain while the link is saturated (dB). */
export const SATURATED_DB = 2;

/** The game speed's mix (music-spec.json `speed.map`): bass on or off, bass and shimmer offsets (dB), and the event density. */
export interface SpeedMix {
  bass: boolean;
  bassDb: number;
  shimmerDb: number;
  /** Multiplier of the event-note cap: notes per beat before merging = density * EVENT_NOTES_PER_BEAT. The director reads it (not the music). */
  density: number;
}

/** The mix with no speed known (before the first `onSpeed`), at 0 (stopped), or at a speed the map does not list. */
export const NEUTRAL_SPEED: SpeedMix = { bass: true, bassDb: 0, shimmerDb: 0, density: 1 };

const FAST_MIX: SpeedMix = { bass: true, bassDb: 1, shimmerDb: 3, density: 3 };
const SPEED_MIXES: ReadonlyMap<number, SpeedMix> = new Map([
  [1, { bass: false, bassDb: 0, shimmerDb: -6, density: 1 }],
  [2, { bass: true, bassDb: -3, shimmerDb: -3, density: 1 }],
  [4, NEUTRAL_SPEED],
  [8, { bass: true, bassDb: 0, shimmerDb: 2, density: 2 }],
  [12, FAST_MIX],
  [16, FAST_MIX],
  [64, FAST_MIX],
]);

/** Speed changes density and brightness, never tempo (the stems are fixed 66 bpm). 1: no bass, dim shimmer; 2: bass and shimmer down 3 dB; 8 and up: brighter, denser. */
export function speedMix(speed: number | undefined): SpeedMix {
  return (speed === undefined ? undefined : SPEED_MIXES.get(speed)) ?? NEUTRAL_SPEED;
}

/** Phases before the machine has booted: the menu loop is preloaded from the first phase after these. */
export const PRE_BOOT: ReadonlySet<string> = new Set(['off', 'posting', 'mounting', 'loading']);

/** The game state of each phase (music-spec.json `states`). Phases not listed (error, and any other) play no keyed layer. */
type State = 'off' | 'boot' | 'idle' | 'running';
const PHASE_STATE: Readonly<Record<string, State>> = {
  off: 'off',
  posting: 'boot',
  mounting: 'boot',
  loading: 'boot',
  'booting-os': 'boot',
  'idle-os': 'idle',
  halted: 'idle',
  'waiting-for-key': 'idle',
  'done-remove-key': 'idle',
  running: 'running',
  'running-os': 'running',
  ingesting: 'running',
  flashing: 'running',
  writing: 'running',
};
const STATE_TARGETS: Readonly<Record<State, Readonly<Record<Layer, number>>>> = {
  off: { bed: 0.5, pluck: 0, bass: 0, pausebed: 0 },
  boot: { bed: 1, pluck: 0.5, bass: 0, pausebed: 0 },
  idle: { bed: 1, pluck: 0.6, bass: 0, pausebed: 0 },
  running: { bed: 1, pluck: 1, bass: 1, pausebed: 0 },
};
const SILENT: Readonly<Record<Layer, number>> = { bed: 0, pluck: 0, bass: 0, pausebed: 0 };
/** The error phase: the pausebed alone (no keyed layer of the state). */
const ERROR_TARGETS: Readonly<Record<Layer, number>> = { bed: 0, pluck: 0, bass: 0, pausebed: 1 };

/**
 * The layer targets of a phase. While the clock is stopped (`stopped`: Pause or Hold) the bed gives way to the pausebed,
 * and bass stays quiet; the pluck keeps its state target (it is dimmed in the mix, see `setLayers` in musicVoices.ts).
 */
export function layerTargets(phase: string | undefined, stopped = false): Readonly<Record<Layer, number>> {
  if (phase === 'error') {
    return ERROR_TARGETS;
  }
  const s = phase === undefined ? undefined : PHASE_STATE[phase];
  if (s === undefined) {
    return SILENT;
  }
  const t = STATE_TARGETS[s];
  if (!stopped) {
    return t;
  }
  return { bed: 0, pluck: t.pluck, bass: 0, pausebed: 1 };
}

/** The keys a game needs decoded: the current key and the next one (a fifth up, +7 semitones). */
export function keysInMemory(pc: number): string[] {
  return [keyName(pc), keyName((pc + MIX.transpose.stepSemitones) % 12)];
}

/** The number of fifths up (+7 semitones each) from one key to another, 0..11: the steps a level change walks. */
export const fifthsBetween = (from: number, to: number): number => ((((to - from) * 7) % 12) + 12) % 12;

/** Grid: one beat is the stem's length over 16 (4 beats a bar, 4 bars a loop). Derived from the file, so the tempo never drifts. */
const LOOP_S = MIX.music.loopSamples / MIX.sampleRate;
export const BAR_S = LOOP_S / 4;
export const BEAT_S = LOOP_S / 16;
/** One bar in ms. The data layers start, stop and fade over one bar (ticket #62). */
export const BAR_MS = BAR_S * 1000;

/** The first grid point `step` apart from `t0` at or after `t`. */
export function nextOnGrid(t: number, t0: number, step: number): number {
  return t0 + Math.ceil((t - t0) / step - 1e-9) * step;
}

/** Stems carry this many samples of wrap-around padding before and after the loop (music-spec.json loop_padding). */
export const PAD = MIX.music.loopPadSamples;
