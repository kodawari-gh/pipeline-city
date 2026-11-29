// The one-shot music sounds of the audio engine (engine.ts): the fault stinger on the grid, and the music notes (ticket #65).
// Both are refused while the tab is hidden; a file not decoded yet is skipped and loads for next time.
import * as tokens from './mixTokens';
import * as volume from './volume';
import type * as musicTrack from './music';
import type * as musicNotes from './musicNotes';
import { live, whenEnded } from './engineGraph';
import { audioPath, load, ready, noteFile } from './engineLoad';
import { quantTime } from './engineGrid';
import { duck } from './engineCue';

/** Fault stingers playing or queued: a hidden tab stops the ones not yet started. */
const stingers = new Set<{ src: AudioBufferSourceNode; at: number }>();
/** The notes started or queued and not yet ended, by token. A stop or the end takes one off. */
const notesInFlight = new Map<number, { src: AudioBufferSourceNode; gain: GainNode; at: number }>();

/** The decoded note file `id`, when the graph plays. Not decoded yet: null, and the file loads. */
function noteBuffer(id: string): AudioBuffer | null {
  const g = live.graph;
  if (!g || live.hidden || g.ctx.state !== 'running') {
    return null;
  }
  const buf = ready.get(audioPath(noteFile(id)));
  if (!buf) {
    void load(noteFile(id));
    return null;
  }
  return buf;
}

/**
 * A one-shot stem (the fault stinger) on the grid: `quantTime` gives its start. Refused while hidden, and not started
 * before the tab hides again (`setHidden`). Not decoded yet: skipped, and its file loads for next time.
 */
export function playStinger(id: string, q: musicTrack.Quant, gainDb: number = tokens.MIX.music.cueGainDb.fault): void {
  const g = live.graph;
  const buf = noteBuffer(id);
  if (!g || !buf) {
    return;
  }
  const { ctx } = g;
  const at = quantTime(g, q);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const gain = ctx.createGain();
  gain.gain.value = volume.dB(gainDb);
  src.connect(gain).connect(g.musicDuck);
  const rec = { src, at };
  stingers.add(rec);
  whenEnded(src, () => {
    stingers.delete(rec);
    gain.disconnect();
  });
  src.start(Math.max(at, ctx.currentTime));
}

/** Play one note now (or after `delayS`), then duck the music bus by its class. Refused while hidden; not decoded yet: skipped and loaded. */
export function playMusicNote(id: string, o: musicNotes.NoteOpts): void {
  const g = live.graph;
  const buf = noteBuffer(id);
  if (!g || !buf) {
    return;
  }
  const { ctx } = g;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const gain = ctx.createGain();
  gain.gain.value = volume.dB(o.gainDb);
  src.connect(gain).connect(g.noteBus);
  const at = ctx.currentTime + Math.max(0, o.delayS);
  notesInFlight.set(o.token, { src, gain, at });
  whenEnded(src, () => {
    notesInFlight.delete(o.token);
    gain.disconnect();
  });
  src.start(at);
  duck(tokens.MIX.ducking.cueDuckDb[o.duckClass], at);
}

/** Fade a note out and stop it (a stolen note). A note not started yet stays silent. Unknown or ended tokens do nothing. */
export function stopMusicNote(token: number): void {
  const g = live.graph;
  const r = notesInFlight.get(token);
  if (!g || !r) {
    return;
  }
  notesInFlight.delete(token);
  const t = g.ctx.currentTime;
  r.gain.gain.setTargetAtTime(0, t, 0.005);
  r.src.stop(t + 0.03);
}

/** The tab hides: the stingers and notes that start after `now` stop (the ones already playing ring out). */
export function dropQueuedNotes(now: number): void {
  for (const s of stingers) {
    if (s.at > now) {
      s.src.stop();
    }
  }
  stingers.clear();
  for (const [token, r] of notesInFlight) {
    if (r.at > now) {
      r.src.stop();
      notesInFlight.delete(token);
    }
  }
}
