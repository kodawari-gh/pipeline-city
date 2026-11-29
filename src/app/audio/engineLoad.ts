// The file loader of the audio engine (engine.ts): fetch, then decode, one file at a time. A failed file warns once.
// Files decode with an OfflineAudioContext, so loading needs no gesture.
import * as tokens from './mixTokens';
import * as musicTrack from './music';
import type * as ambienceLoops from './ambience';

/** The decoded files, by engine path (`audio/sfx/x.ogg`). */
export const ready = new Map<string, AudioBuffer>();
const cache = new Map<string, Promise<AudioBuffer | null>>();
let decoder: OfflineAudioContext | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** A file path as the engine keys it: `audio/sfx/x.ogg` (keys.ts). `sfx/x.ogg` (relative to the audio folder) is the same file. */
export const audioPath = (path: string): string =>
  path.startsWith(tokens.MIX.basePath) ? path : `${tokens.MIX.basePath}${path}`;
/** A music stem: `music/stems/<id>.ogg`. */
export const stemFile = (id: string): string => `music/stems/${id}.ogg`;
/** The one-shot notes (the fault stinger): `music/notes/music_fault_<KEY>.ogg`. */
export const noteFile = (id: string): string => `music/notes/${id}.ogg`;
/** A room or hum loop: `ambience/<id>.ogg`. */
export const loopPath = (id: ambienceLoops.LoopId): string => `ambience/${id}.ogg`;

/** Fetch and decode one file. A failure logs one warning and gives null. */
async function fetchDecode(path: string): Promise<AudioBuffer | null> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}${path}`);
    if (!r.ok) {
      throw new Error(`HTTP ${r.status}`);
    }
    decoder ??= new OfflineAudioContext(1, 1, tokens.MIX.sampleRate);
    const buf = await decoder.decodeAudioData(await r.arrayBuffer());
    // A music stem is stitched once, here: each decode makes a new buffer, and the cache keeps it (music.ts `stitchStem`).
    if (path.includes('/music/stems/')) {
      const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
      musicTrack.stitchStem(
        channels,
        path.includes(`/${musicTrack.MENU_ID}.`) ? tokens.MIX.music.menuLoopSamples : tokens.MIX.music.loopSamples,
      );
    }
    ready.set(path, buf);
    return buf;
  } catch (error) {
    // oxlint-disable-next-line no-console -- a missing or broken audio file is a build fault: the game goes on without it
    console.warn('audio load failed', path, error);
    return null;
  }
}

/** One file at a time: fetch, then decode. A failed file logs one warning and is never tried again. */
// oxlint-disable-next-line typescript/promise-function-async -- every caller gets the one cached promise of the file
export function load(file: string): Promise<AudioBuffer | null> {
  const path = audioPath(file);
  let p = cache.get(path);
  if (!p) {
    const prev = queue;
    const next = (async () => {
      await prev;
      return fetchDecode(path);
    })();
    queue = next;
    p = next;
    cache.set(path, p);
  }
  return p;
}

/** Load these files in order, one at a time (the queue keeps the order). Resolves once each has loaded or failed. */
export async function preload(files: readonly string[]): Promise<void> {
  await Promise.all(files.map(async (f) => load(f)));
}

/** Forget a decoded file: the next `load` fetches it again. */
export function unloadPath(path: string): void {
  ready.delete(path);
  cache.delete(path);
}
