// The Web Audio engine: buses, ducking, the file loader, and playCue. Main thread only.
// The AudioContext opens on the first pointer, key or touch event (no sound and no console error before it).
// Files decode with an OfflineAudioContext, so loading needs no gesture. A cue whose file is not decoded yet is skipped, never delayed.
// The parts: engineGraph (the graph), engineLoad (the files), engineCue (the cues and ducks), engineGrid (the music grid),
// engineMusic (the stems), engineNotes (the stingers and notes) and engineLoops (the room and hum loops).
import * as tokens from './mixTokens';
import * as musicTrack from './music';
import { buildGraph, fadeTo, live } from './engineGraph';
import { ready } from './engineLoad';
import { playCue, pool, setKeyPc } from './engineCue';
import { dropMusicQueue } from './engineGrid';
import { musicSink } from './engineMusic';
import { dropQueuedNotes, playMusicNote, playStinger, stopMusicNote } from './engineNotes';
import { duckHum, setHum, startLoop, stopLoop, syncLoops, wireLoops } from './engineLoops';

export { applyMix } from './engineGraph';
export { load, preload } from './engineLoad';
export { loadAll, playCue, setBeatClock, setKeyPc, startLoading } from './engineCue';
export { startLoop, stopLoop } from './engineLoops';

/** The music duck of the open graph (null before the gesture). */
// oxlint-disable-next-line import/no-mutable-exports -- the tests read the duck of the graph the gesture opened
export let musicDuck: GainNode | null = null;
let suspendTimer: ReturnType<typeof setTimeout> | null = null;

// Test probe (ticket #67, `tools/audio-check.mjs`): read-only counts. Filled only when the page set `window.__audioProbe` before
// this module ran (the check's init script does). A normal game sets nothing here.
const isProbe = (p: unknown): p is Record<string, () => number> => typeof p === 'object' && p !== null;
const probe: unknown = Reflect.get(globalThis, '__audioProbe');
/** A refused resume or suspend (the browser's autoplay rule, a closed context): the next gesture or tab change tries again. */
const quietly = async (call: Promise<void> | undefined): Promise<void> => {
  try {
    await call;
  } catch {
    // Nothing to do.
  }
};
/** The key of a decoded stem path: `.../music_bass_7.ogg` -> `7`. */
const stemKey = (p: string): string =>
  p
    .replace(/\.ogg$/u, '')
    .split('_')
    .pop() ?? '';
if (isProbe(probe)) {
  probe['voices'] = () => pool.list.length;
  probe['stemKeys'] = () =>
    new Set(
      [...ready.keys()]
        .filter((p) => p.includes('/music/stems/') && !p.includes(musicTrack.MENU_ID))
        .map((p) => stemKey(p)),
    ).size;
}

/** Open the graph: the loops get their level and dip, and the music duck is kept for the tests. */
function openGraph(): ReturnType<typeof buildGraph> {
  const g = buildGraph(wireLoops);
  musicDuck = g?.musicDuck ?? null;
  return g;
}

/** Open the context on the first gesture. Until then nothing plays. `onOpen` (the director's unlock) runs after the loops follow. */
export function unlockOnGesture(onOpen?: () => void): void {
  const go = (): void => {
    for (const e of tokens.MIX.unlock.events) {
      globalThis.removeEventListener(e, go, true);
    }
    live.graph ??= openGraph();
    if (!live.hidden) {
      void quietly(live.graph?.ctx.resume());
    }
    syncLoops();
    onOpen?.();
  };
  for (const e of tokens.MIX.unlock.events) {
    globalThis.addEventListener(e, go, true);
  }
}

/** The tab hides: the queued cues, stingers, notes and music calls drop, master fades out, and the context suspends later. */
function hide(g: NonNullable<typeof live.graph>): boolean {
  const now = g.ctx.currentTime;
  for (const [v, when] of g.queued) {
    if (when > now) {
      v.stop();
    }
  }
  g.queued.clear();
  dropQueuedNotes(now);
  const droppedMusic = dropMusicQueue();
  fadeTo(g, 0, tokens.MIX.hiddenTab.fadeOutMs);
  suspendTimer ??= setTimeout(() => {
    suspendTimer = null;
    void quietly(g.ctx.suspend());
  }, tokens.MIX.hiddenTab.suspendAfterMs);
  return droppedMusic;
}

/**
 * The tab hid or came back (index.ts, on `visibilitychange`). Hidden: queued cues, queued music calls and stingers are dropped,
 * new cues are refused, master fades out (`hiddenTab.fadeOutMs`) and the context suspends after `suspendAfterMs`. Visible: the
 * context resumes and the fade comes back (`fadeInMs`). Only the tab does this; the game clock, a Pause and a Hold never reach here.
 * Returns true when queued music calls were dropped (the music sends its layer calls again on return).
 */
export function setHidden(hidden: boolean): boolean {
  live.hidden = hidden;
  const g = live.graph;
  if (!g) {
    return false;
  }
  if (hidden) {
    return hide(g);
  }
  if (suspendTimer !== null) {
    clearTimeout(suspendTimer);
  }
  suspendTimer = null;
  void quietly(g.ctx.resume());
  fadeTo(g, 1, tokens.MIX.hiddenTab.fadeInMs);
  return false;
}

/** What the director drives (director.ts `CueSink`, the ambience calls of `AmbienceSink`, the music calls of `MusicSink`). */
export const engineSink = {
  playCue,
  setKeyPc,
  startLoop,
  stopLoop,
  setHum,
  duckHum,
  ...musicSink,
  playStinger,
  playNote: playMusicNote,
  stopNote: stopMusicNote,
};
