// The room and hum loops of the audio engine (engine.ts): the director's wish for each loop, its fades, the hum's level, rate
// and pause dip. Nothing plays before the graph opens (the gesture); a loop waits for its file.
import * as tokens from './mixTokens';
import * as volume from './volume';
import * as ambienceLoops from './ambience';
import { live, whenEnded } from './engineGraph';
import { audioPath, load, loopPath, ready } from './engineLoad';

/** One playing copy of a loop: its own fade (a fade-out and a new start can overlap), then the loop's level. */
interface Voice {
  src: AudioBufferSourceNode;
  fade: GainNode;
}
/** A room or hum loop. `want` is the director's wish; nothing plays before the graph opens (the gesture). */
interface Loop {
  want: boolean;
  /** The fade times (ms) of the director's last start and stop. A start that waits for the gesture or a load uses them. */
  fadeInMs: number;
  fadeOutMs: number;
  /** The level (dB) and rate `setHum` last asked for; applied when the graph opens. */
  gainDb: number;
  rate: number;
  /** The pause dip (dB) `duckHum` last asked for; applied when the graph opens. */
  dipDb: number;
  /** Level, then dip, then the ambience duck. */
  level: GainNode | null;
  dip: GainNode | null;
  voice: Voice | null;
}
const HUM: ambienceLoops.LoopId = 'amb_machine_hum_loop';
const loops = new Map<ambienceLoops.LoopId, Loop>(
  ambienceLoops.LOOP_IDS.map((id): [ambienceLoops.LoopId, Loop] => [
    id,
    { want: false, fadeInMs: 0, fadeOutMs: 0, gainDb: 0, rate: 1, dipDb: 0, level: null, dip: null, voice: null },
  ]),
);
/** Loops whose decoded length differs from the manifest count: one warning each. */
const warnedLength = new Set<string>();

/** A new graph opens: each loop gets its level and dip, into the ambience duck, at the level last asked for. */
export function wireLoops(ctx: AudioContext, ambDuck: GainNode): void {
  for (const l of loops.values()) {
    l.level = ctx.createGain();
    l.level.gain.value = volume.dB(l.gainDb);
    l.dip = ctx.createGain();
    l.dip.gain.value = volume.dB(l.dipDb);
    l.level.connect(l.dip);
    l.dip.connect(ambDuck);
  }
}

/** Start or fade out a loop now that its wish (or the graph) changed. */
function syncLoop(id: ambienceLoops.LoopId): void {
  const l = loops.get(id);
  if (!l) {
    return;
  }
  if (l.want) {
    startVoice(id);
  } else {
    stopVoice(id);
  }
}

/** The graph opened: every loop follows its wish. */
export function syncLoops(): void {
  for (const id of ambienceLoops.LOOP_IDS) {
    syncLoop(id);
  }
}

/** The loop's file loads: it starts if it is still wanted and not playing. */
async function startWhenLoaded(id: ambienceLoops.LoopId, l: Loop): Promise<void> {
  await load(loopPath(id));
  if (l.want && !l.voice) {
    startVoice(id);
  }
}

/** The decoded loop, checked against the manifest's sample count (one warning per file when it differs). */
function loopBuffer(id: ambienceLoops.LoopId, buf: AudioBuffer): number {
  const tok = tokens.MIX.ambience[id];
  const path = audioPath(loopPath(id));
  if (buf.length !== tok.samples && !warnedLength.has(path)) {
    warnedLength.add(path);
    // oxlint-disable-next-line no-console -- a loop that differs from the manifest is a build fault: the game still plays it
    console.warn('ambience loop length differs from the manifest', path, buf.length, 'expected', tok.samples);
  }
  return tok.samples;
}

/** Start one copy of a loop: it fades in over its token time, and ends on the manifest sample count. Waits for the file. */
function startVoice(id: ambienceLoops.LoopId): void {
  const l = loops.get(id);
  const g = live.graph;
  if (!l || !g || !l.want || l.voice || !l.level) {
    return;
  }
  const buf = ready.get(audioPath(loopPath(id)));
  if (!buf) {
    void startWhenLoaded(id, l);
    return;
  }
  // The loop ends on the manifest's sample count (not the decoded length, which a decoder may trim).
  const samples = loopBuffer(id, buf);
  const { ctx } = g;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = 0;
  src.loopEnd = samples / tokens.MIX.sampleRate;
  src.playbackRate.value = l.rate;
  const fade = ctx.createGain();
  fade.gain.setValueAtTime(0, now);
  fade.gain.linearRampToValueAtTime(1, now + l.fadeInMs / 1000);
  src.connect(fade).connect(l.level);
  whenEnded(src, () => {
    src.disconnect();
    fade.disconnect();
  });
  src.start(now);
  l.voice = { src, fade };
}

/** Fade the loop's copy out over its token time, then stop it. A new start while it fades makes a new copy. */
function stopVoice(id: ambienceLoops.LoopId): void {
  const l = loops.get(id);
  const v = l?.voice;
  if (!l || !v) {
    return;
  }
  l.voice = null;
  const g = live.graph;
  if (!g) {
    return;
  }
  const now = g.ctx.currentTime;
  const fadeS = l.fadeOutMs / 1000;
  v.fade.gain.cancelScheduledValues(now);
  v.fade.gain.setValueAtTime(v.fade.gain.value, now);
  v.fade.gain.linearRampToValueAtTime(0, now + fadeS);
  v.src.stop(now + fadeS + 0.05);
}

/** The director's wish for a loop: play it, fading in over `fadeInMs`. Before the gesture it waits; the graph's open starts it. */
export function startLoop(id: ambienceLoops.LoopId, fadeInMs: number): void {
  const l = loops.get(id);
  if (!l) {
    return;
  }
  l.fadeInMs = fadeInMs;
  if (l.want) {
    return;
  }
  l.want = true;
  syncLoop(id);
}

/** Fade a loop out over `fadeOutMs`, then stop it. */
export function stopLoop(id: ambienceLoops.LoopId, fadeOutMs: number): void {
  const l = loops.get(id);
  if (!l) {
    return;
  }
  l.fadeOutMs = fadeOutMs;
  if (!l.want) {
    return;
  }
  l.want = false;
  syncLoop(id);
}

/** The hum's level and rate, each ramped over `smoothMs` (a time constant of smoothMs / 3). */
export function setHum(gainDb: number, rate: number, smoothMs: number): void {
  const l = loops.get(HUM);
  if (!l) {
    return;
  }
  l.gainDb = gainDb;
  l.rate = rate;
  const g = live.graph;
  if (!g || !l.level) {
    return;
  }
  const t = g.ctx.currentTime;
  const tau = smoothMs / 3000;
  l.level.gain.setTargetAtTime(volume.dB(gainDb), t, tau);
  if (l.voice) {
    l.voice.src.playbackRate.setTargetAtTime(rate, t, tau);
  }
}

/** The hum's pause dip: `gainDb` (0 or less) over `fadeMs` (a time constant of fadeMs / 3). */
export function duckHum(gainDb: number, fadeMs: number): void {
  const l = loops.get(HUM);
  if (!l) {
    return;
  }
  l.dipDb = gainDb;
  const g = live.graph;
  if (!g || !l.dip) {
    return;
  }
  l.dip.gain.setTargetAtTime(volume.dB(gainDb), g.ctx.currentTime, fadeMs / 3000);
}
