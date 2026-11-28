// The music voices of the audio engine (engine.ts, ticket #61): one looping stem per voice: src -> fade (the start and stop
// ramps) -> level (the layer gain) -> low-pass (the filters of ticket #62, open by default) -> music duck. Each call waits for
// its grid point (engineGrid.ts).
import * as tokens from './mixTokens';
import * as volume from './volume';
import * as musicTrack from './music';
import { live } from './engineGraph';
import { audioPath, load, ready, stemFile, noteFile, unloadPath } from './engineLoad';
import { grid, quantTime, queueMusic } from './engineGrid';

type Graph = NonNullable<typeof live.graph>;

interface MusicVoice {
  src: AudioBufferSourceNode;
  fade: GainNode;
  level: GainNode;
  lp: BiquadFilterNode;
}
const musicVoices = new Map<string, MusicVoice>();
/** A start whose file is not decoded yet (decode on first use): id -> its fade-in. It begins on the next bar once the file is in. */
const waitingStart = new Map<string, number>();
/** The last layer gain (dB) and low-pass (Hz) sent per id: a voice that starts late takes them at once. Cleared when it stops. */
const musicDb = new Map<string, number>();
const musicHz = new Map<string, number>();
const stemLoop = (id: string): number =>
  id === musicTrack.MENU_ID ? tokens.MIX.music.menuLoopSamples : tokens.MIX.music.loopSamples;

/** When a music call takes effect and how long it ramps: its fade (ms), its grid point and the beats after that point. */
interface MusicAt {
  readonly fadeMs: number;
  readonly q: musicTrack.Quant;
  readonly beats?: number | undefined;
}

/** A voice start: its id and fade-in (ms). */
interface Start {
  readonly id: string;
  readonly fadeInMs: number;
}

function startMusic(id: string, m: MusicAt): void {
  const g = live.graph;
  if (!g) {
    return;
  }
  const at = quantTime(g, m.q, m.beats);
  queueMusic(g, {
    id,
    at,
    run: () => {
      beginVoice(g, { id, fadeInMs: m.fadeMs }, at);
    },
  });
}

/** The file of a waiting start loads: unless it was stopped meanwhile or failed, the voice begins on the next bar. */
async function startWhenLoaded(g: Graph, s: Start): Promise<void> {
  const path = audioPath(stemFile(s.id));
  await load(stemFile(s.id));
  if (!waitingStart.has(s.id)) {
    return; // stopped while it loaded
  }
  waitingStart.delete(s.id);
  if (!ready.has(path)) {
    return;
  }
  const at = quantTime(g, 'bar');
  queueMusic(g, {
    id: s.id,
    at,
    run: () => {
      beginVoice(g, s, at);
    },
  });
}

/**
 * Start the voice at grid time `t` (a due call). A file not decoded yet is asked for, and the start waits for it: it then
 * begins on the next bar (decode on first use). A file that fails to load is dropped (`load` warns once).
 */
function beginVoice(g: Graph, { id, fadeInMs }: Start, t: number): void {
  if (musicVoices.has(id)) {
    return;
  }
  const buf = ready.get(audioPath(stemFile(id)));
  if (!buf) {
    waitingStart.set(id, fadeInMs);
    void startWhenLoaded(g, { id, fadeInMs });
    return;
  }
  const { ctx } = g;
  const t0 = grid.t0 ?? t;
  grid.t0 = t0;
  const loop = stemLoop(id);
  const loopSec = loop / tokens.MIX.sampleRate;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = musicTrack.PAD / tokens.MIX.sampleRate;
  src.loopEnd = (musicTrack.PAD + loop) / tokens.MIX.sampleRate;
  const fade = ctx.createGain();
  fade.gain.setValueAtTime(0, t);
  fade.gain.linearRampToValueAtTime(1, t + fadeInMs / 1000);
  const level = ctx.createGain();
  level.gain.value = 0;
  // A voice that starts late (it waited for its file) takes the gain and cutoff the controller last sent it.
  const db = musicDb.get(id);
  if (db !== undefined) {
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(volume.dB(db), t + fadeInMs / 1000);
  }
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = musicHz.get(id) ?? musicTrack.OPEN_HZ;
  src.connect(fade).connect(level).connect(lp).connect(g.musicDuck);
  // The phase: where the file's grid stands at `t`, so every stem stays on the one bar line.
  const phase = (((t - t0) % loopSec) + loopSec) % loopSec;
  src.start(t, musicTrack.PAD / tokens.MIX.sampleRate + phase);
  musicVoices.set(id, { src, fade, level, lp });
}

function stopMusic(id: string, m: MusicAt): void {
  const g = live.graph;
  if (!g) {
    return;
  }
  const at = quantTime(g, m.q, m.beats);
  queueMusic(g, {
    id,
    at,
    run: () => {
      endVoice(id, m.fadeMs, at);
    },
  });
}

/** Fade the voice out from grid time `t`, then stop it (a due call). A start still waiting for its file is dropped. */
function endVoice(id: string, fadeOutMs: number, t: number): void {
  waitingStart.delete(id);
  musicDb.delete(id);
  musicHz.delete(id);
  const v = musicVoices.get(id);
  if (!v) {
    return;
  }
  musicVoices.delete(id);
  const end = t + fadeOutMs / 1000;
  v.fade.gain.cancelScheduledValues(t);
  v.fade.gain.setValueAtTime(1, t);
  v.fade.gain.linearRampToValueAtTime(0, end);
  v.src.stop(end + 0.05);
}

function setMusicGain(id: string, gainDb: number, m: MusicAt): void {
  const g = live.graph;
  if (!g) {
    return;
  }
  const at = quantTime(g, m.q);
  queueMusic(g, {
    id,
    at,
    run: () => {
      musicDb.set(id, gainDb);
      rampParam(musicVoices.get(id)?.level.gain, volume.dB(gainDb), { fadeMs: m.fadeMs, t: at });
    },
  });
}

function setMusicLowpass(id: string, hz: number, m: MusicAt): void {
  const g = live.graph;
  if (!g) {
    return;
  }
  const at = quantTime(g, m.q);
  queueMusic(g, {
    id,
    at,
    run: () => {
      musicHz.set(id, hz);
      rampParam(musicVoices.get(id)?.lp.frequency, hz, { fadeMs: m.fadeMs, t: at });
    },
  });
}

/**
 * Ramp a voice's layer level or low-pass cutoff from grid time `t` (a due call). The value is kept first (`musicDb`, `musicHz`),
 * for a start that waits for its file. No voice: nothing ramps.
 */
function rampParam(p: AudioParam | undefined, target: number, { fadeMs, t }: { fadeMs: number; t: number }): void {
  if (!p) {
    return;
  }
  p.cancelScheduledValues(t);
  p.setValueAtTime(p.value, t);
  p.linearRampToValueAtTime(target, t + fadeMs / 1000);
}

/** The file paths of a key: its layer stems, its fault stinger and its level-up chord. */
const keyFilesOf = (key: string): string[] => [
  ...musicTrack.LAYERS.map((l) => stemFile(`music_${l}_${key}`)),
  noteFile(`music_fault_${key}`),
  noteFile(`music_levelup_${key}`),
];

/** Decode a key's stems, its fault stinger and its level-up chord (the controller keeps the current and the next key). */
function decodeKey(key: string): void {
  for (const f of keyFilesOf(key)) {
    void load(f);
  }
}

/** Free a key's stems: the map entries go, and a voice still playing keeps its own buffer. */
function releaseKey(key: string): void {
  for (const f of keyFilesOf(key)) {
    unloadPath(audioPath(f));
  }
}

/** True when all the key's layer stems are decoded: a key change waits for this (the old key holds until then). */
function keyReady(key: string): boolean {
  return musicTrack.LAYERS.every((l) => ready.has(audioPath(stemFile(`music_${l}_${key}`))));
}

type Sink = musicTrack.MusicSink;
type LowpassArgs = Parameters<NonNullable<Sink['setMusicLowpass']>>;

/** The music calls of the director's sink (music.ts `MusicSink`): the stems, their gains and filters, and the keys' files. */
export const musicSink = {
  startMusic: (...[id, fadeMs, q, beats]: Parameters<Sink['startMusic']>): void => {
    startMusic(id, { fadeMs, q, beats });
  },
  stopMusic: (...[id, fadeMs, q, beats]: Parameters<Sink['stopMusic']>): void => {
    stopMusic(id, { fadeMs, q, beats });
  },
  setMusicGain: (...[id, gainDb, fadeMs, q]: Parameters<Sink['setMusicGain']>): void => {
    setMusicGain(id, gainDb, { fadeMs, q });
  },
  setMusicLowpass: (...[id, hz, fadeMs, q]: LowpassArgs): void => {
    setMusicLowpass(id, hz, { fadeMs, q });
  },
  preloadMusic: (id: string): void => {
    void load(stemFile(id));
  },
  decodeKey,
  releaseKey,
  keyReady,
};
