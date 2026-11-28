// The Afterglow music director (ticket #61): the menu loop, and the game stems (bed, pluck, bass) by phase.
// Pure TS (no Web Audio): the director owns one and the engine is its sink (`engine.ts`), so tests drive it with a fake.
// The numbers are in `musicTables.ts`, the voices in `musicVoices.ts`, the set that plays in `musicSync.ts`.
import { keyName } from './keys';
import type { Scene } from './director';
import * as tables from './musicTables';
import * as voices from './musicVoices';
import { decodeKeys, resync, sync } from './musicSync';

/** The stress amount lives in stress.ts; re-exported here with the music that plays it. */
export { stressAmount } from './stress';
export {
  BAR_S,
  BEAT_S,
  EVENT_NOTES_PER_BEAT,
  keysInMemory,
  LAYERS,
  MENU_ID,
  NEUTRAL_SPEED,
  nextOnGrid,
  OPEN_HZ,
  PAD,
  speedMix,
  TIMING,
} from './musicTables';
export type { Quant } from './musicTables';

/** The sink the director drives (`engine.ts` is the real one). Ids: `music_menu_F`, `music_<layer>_<KEY>` or `music_fault_<KEY>`. */
// oxlint-disable max-params -- each call mirrors an engine function; an options object would change every caller and fake
export interface MusicSink {
  /** `beats`: the call takes effect this many beats after its quantise point (a key change steps one fifth per beat). */
  startMusic: (id: string, fadeInMs: number, quantise: tables.Quant, beats?: number) => void;
  stopMusic: (id: string, fadeOutMs: number, quantise: tables.Quant, beats?: number) => void;
  /** `gainDb` is the layer's token dB (MIX.music.layerGainDb) plus 20 log10 of its linear target, plus the speed, saturation and pause-dip offsets. */
  setMusicGain: (id: string, gainDb: number, fadeMs: number, quantise: tables.Quant) => void;
  /** A low-pass on one voice, `hz` (OPEN_HZ: none). Optional: a sink without it plays without the filters. */
  setMusicLowpass?: (id: string, hz: number, fadeMs: number, quantise: tables.Quant) => void;
  /** A one-shot stem (the fault stinger). Optional: a sink without it plays no stinger. */
  playStinger?: (id: string, quantise: tables.Quant, gainDb?: number) => void;
  /** A loop decode started before it is needed. */
  preloadMusic: (id: string) => void;
  /** The keyed stems of one key ('F', 'C', ...) decoded, or freed. */
  decodeKey: (key: string) => void;
  releaseKey: (key: string) => void;
  /** Whether a key's layer stems are all decoded. Optional: a sink without it is always ready. A key change holds until it is. */
  keyReady?: (key: string) => boolean;
}
// oxlint-enable max-params

/** What the snapshot says about the data and the machine (director.ts feeds it each snapshot). */
export interface MusicFeed {
  /** The link is up or saturated, a transfer runs or a job key ingests. */
  flowing: boolean;
  saturated: boolean;
  /** The stress amount, 0..1 (stress.ts `stressAmount`). */
  stress: number;
  /** A power bill is unpaid: the bed is muffled. */
  debt: boolean;
}

export interface Music {
  onScene: (scene: Scene) => void;
  /**
   * The save's level key, as a pitch class (0 = C). `stepped`: the level rose by one or more level-up notes, so the key walks
   * one fifth per beat to the target. Otherwise (a load, a new game, a sandbox level) it is one crossfade on the next beat.
   */
  onKey: (pc: number, stepped?: boolean) => void;
  /** The game's phase (`Phase`), or undefined when there is no game. */
  onPhase: (phase: string | undefined) => void;
  /** The data and stress inputs, each snapshot. */
  onFeed: (feed: MusicFeed) => void;
  /** The game speed (0 = stopped). Changes density and brightness only (`speedMix`). */
  onSpeed: (speed: number) => void;
  /** The clock is stopped (Pause or Hold): speed 0. */
  onStopped: (stopped: boolean) => void;
  /** A hard failure (burnt VRM, PSU trip, power cut): the fault stinger on the next beat. */
  onFault: () => void;
  /**
   * The tab hid or came back. Hidden: state changes are ignored and no sound is sent. Shown: the state is set at once.
   * `dropped` (on hide): the engine dropped the calls queued at the hide, so the return sends the layer calls again.
   */
  onHidden: (hidden: boolean, dropped?: boolean) => void;
  /** The first gesture: music may play from now on. */
  onUnlock: () => void;
}

/** The inputs that say what should play. */
const stateInputs = (st: voices.MusicState): Pick<Music, 'onScene' | 'onKey' | 'onPhase' | 'onFeed' | 'onUnlock'> => ({
  onScene(s) {
    st.scene = s;
    if (!st.hidden) {
      sync(st);
    }
  },
  onKey(pc, stepOn = false) {
    const k = keyName(pc);
    if (k === st.key) {
      return;
    }
    st.key = k;
    st.targetPc = pc;
    st.stepped = stepOn;
    // Decoding is loading, not sound: the keys follow the level even while hidden.
    decodeKeys(st, pc, stepOn);
    if (!st.hidden) {
      sync(st);
    }
  },
  onPhase(p) {
    st.phase = p;
    if (!st.preloaded && p !== undefined && !tables.PRE_BOOT.has(p)) {
      st.preloaded = true;
      st.sink.preloadMusic(tables.MENU_ID);
    }
    if (!st.hidden) {
      voices.refresh(st, { fadeMs: tables.TIMING.stateFadeMs });
    }
  },
  onFeed(f) {
    st.feed = f;
    // Each snapshot retries a key change that holds for its decode.
    if (!st.hidden) {
      sync(st);
      voices.refresh(st, { fadeMs: tables.BAR_MS });
    }
  },
  onUnlock() {
    st.unlocked = true;
    if (!st.hidden) {
      sync(st);
    }
  },
});

/** The clock, a failure and the tab. */
const clockInputs = (st: voices.MusicState): Pick<Music, 'onSpeed' | 'onStopped' | 'onFault' | 'onHidden'> => ({
  onSpeed(s) {
    st.speed = tables.speedMix(s);
    if (!st.hidden) {
      voices.refresh(st, { fadeMs: tables.TIMING.speedFadeMs });
    }
  },
  onStopped(s) {
    if (s === st.stopped) {
      return;
    }
    st.stopped = s;
    // Pause and resume: the bed and pausebed crossfade over 1 s, on the next beat (the tempo does not change).
    if (!st.hidden) {
      const pass: voices.Pass = { fadeMs: tables.TIMING.pauseFadeMs, q: 'beat' };
      voices.setLayers(st, pass);
      voices.setDataLayers(st, pass);
    }
  },
  onFault() {
    // The fault stinger in the key that plays now, on the next beat. Nothing with no keyed set (the menu, no game).
    if (st.hidden || st.set === null || st.set === 'menu') {
      return;
    }
    st.sink.playStinger?.(`music_fault_${st.set}`, 'beat');
  },
  onHidden(h, dropped = false) {
    if (h === st.hidden) {
      return;
    }
    st.hidden = h;
    if (h) {
      st.lost = dropped;
    } else {
      resync(st, st.lost);
      st.lost = false;
    }
  },
});

export function createMusic(sink: MusicSink): Music {
  const st = voices.newState(sink);
  return { ...stateInputs(st), ...clockInputs(st) };
}

/**
 * Stitch a decoded stem once, in place (IMPLEMENTATION §7.3): the last `n` samples before loopEnd fade into the pre-roll copy,
 * so the seam is stream-continuous. Stitching twice smears the seam: the engine calls this once per decode.
 */
export function stitchStem(channels: readonly Float32Array[], loopSamples: number, n = 480): void {
  const e0 = tables.PAD + loopSamples - n;
  for (const d of channels) {
    for (let i = 0; i < n; i++) {
      const a = i / n;
      // (the engine's stems hold the loop and its pre-roll: both samples exist)
      d[e0 + i] = (d[e0 + i] ?? 0) * (1 - a) + (d[tables.PAD - n + i] ?? 0) * a;
    }
  }
}
